import { DurableObject } from 'cloudflare:workers';
import { BANK } from '../shared/prompts';
import { CLOSE, parseMessage, PING, PONG, type ServerMessage } from '../shared/protocol';
import { createRoom, expired, MAX_PLAYERS, nextWake, reduce, type RoomEvent, type RoomState } from '../shared/room';
import { viewFor } from '../shared/view';
import { durations, type Env } from './env';
import { count } from './metrics';

const KEY = 'room';
/** Clients ping every 5s. Two missed pings mean the phone is gone, even if TCP has not noticed. */
const SILENT = 12_000;
const CHECK_EVERY = 5000;
const MAX_SOCKETS = 24;

interface Attachment { playerId: string | null; openedAt: number }

const randomId = (bytes: number): string =>
  [...crypto.getRandomValues(new Uint8Array(bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');

const random = (): number => crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32;

/** One per room. All rules live in shared/room.ts; this only stores, schedules and broadcasts. */
export class Room extends DurableObject<Env> {
  private state: RoomState | null;
  private budgets = new WeakMap<WebSocket, { tokens: number; at: number }>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.state = ctx.storage.kv.get<RoomState>(KEY) ?? null;
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
  }

  /** Claims this code. False if a live room already has it. */
  async create(code: string): Promise<boolean> {
    if (this.live()) return false;
    this.state = createRoom(code, Date.now());
    this.save();
    return true;
  }

  override async fetch(): Promise<Response> {
    const { 0: client, 1: server } = new WebSocketPair();
    if (!this.live()) {
      server.accept();
      server.close(CLOSE.gone, 'gone');
    } else {
      this.makeSpace();
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({ playerId: null, openedAt: Date.now() } satisfies Attachment);
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (!this.withinBudget(ws)) return ws.close(CLOSE.abuse, 'slow down');
    if (!this.live()) return ws.close(CLOSE.gone, 'gone');
    const msg = parseMessage(raw);
    if (!msg) return this.send(ws, { type: 'error', error: 'invalid' });
    this.reconcile();
    const { playerId } = this.attachment(ws);

    if (msg.type === 'hello') {
      const mine = msg.token && this.state!.players.find((p) => p.token === msg.token && !p.left);
      if (!mine) return this.needJoin(ws);
      this.seat(ws, mine.id);
      this.dispatch({ type: 'connect', id: mine.id });
      return;
    }
    if (msg.type === 'join') {
      if (playerId) return this.send(ws, { type: 'error', error: 'invalid' });
      const id = randomId(6);
      const token = randomId(16);
      const error = this.dispatch({ type: 'join', id, token, name: msg.name, returning: msg.returning }, () => {
        this.seat(ws, id);
        this.send(ws, { type: 'welcome', token });
      });
      if (error) this.send(ws, { type: 'error', error });
      return;
    }
    if (!playerId) return this.needJoin(ws);
    const error = this.dispatch({ type: 'intent', id: playerId, intent: msg });
    if (error) this.send(ws, { type: 'error', error });
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    this.dropped(ws);
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    this.dropped(ws);
  }

  override async alarm(): Promise<void> {
    if (!this.state) return;
    const now = Date.now();
    if (expired(this.state, now, durations(this.env))) {
      for (const ws of this.ctx.getWebSockets()) ws.close(CLOSE.gone, 'gone');
      this.state = null;
      await this.ctx.storage.deleteAll();
      return;
    }
    try {
      this.check(now);
    } catch (e) {
      // A throw here would end in a room with no timer. Count it and keep the clock running.
      console.error('alarm failed', e instanceof Error ? e.name : 'unknown');
      this.ctx.waitUntil(count(this.env, ['error_alarm']));
      await this.ctx.storage.setAlarm(now + 5000);
    }
  }

  /** Lets go of phones that fell silent, then moves the game on if a deadline has passed. */
  private check(now: number): void {
    for (const ws of this.open()) {
      const heard = this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0;
      const { playerId, openedAt } = this.attachment(ws);
      const last = Math.max(heard, openedAt);
      if (now - last < SILENT) continue;
      // An idle visitor on the join form may stay. A silent player has lost signal.
      if (!playerId) continue;
      this.unseat(ws, 1001, 'silent');
      this.dispatch({ type: 'disconnect', id: playerId, at: last });
    }
    this.reconcile();
    this.dispatch({ type: 'tick' });
    this.schedule();
  }

  private live(): boolean {
    return this.state !== null && !expired(this.state, Date.now(), durations(this.env));
  }

  private attachment(ws: WebSocket): Attachment {
    return (ws.deserializeAttachment() as Attachment | null) ?? { playerId: null, openedAt: 0 };
  }

  private open(): WebSocket[] {
    return this.ctx.getWebSockets().filter((ws) => ws.readyState === WebSocket.OPEN);
  }

  /** At the limit, the visitor who has sat on the join form longest goes. Players never do. */
  private makeSpace(): void {
    const open = this.open();
    if (open.length < MAX_SOCKETS) return;
    const idle = open.filter((ws) => !this.attachment(ws).playerId);
    idle.sort((a, b) => this.attachment(a).openedAt - this.attachment(b).openedAt);
    idle[0]?.close(1013, 'busy');
  }

  private unseat(ws: WebSocket, code: number, reason: string): void {
    ws.serializeAttachment({ playerId: null, openedAt: Date.now() } satisfies Attachment);
    ws.close(code, reason);
  }

  /** Binds a socket to a player. The newest tab wins. */
  private seat(ws: WebSocket, playerId: string): void {
    for (const other of this.open()) {
      if (other !== ws && this.attachment(other).playerId === playerId) this.unseat(other, CLOSE.replaced, 'replaced');
    }
    ws.serializeAttachment({ playerId, openedAt: Date.now() } satisfies Attachment);
  }

  private dropped(ws: WebSocket): void {
    const { playerId } = this.attachment(ws);
    if (!playerId || !this.live()) return;
    if (this.open().some((o) => o !== ws && this.attachment(o).playerId === playerId)) return;
    this.dispatch({ type: 'disconnect', id: playerId });
  }

  /** Real sockets are the truth about who is here. Covers restarts that fire no close event. */
  private reconcile(): void {
    const here = new Set(this.open().map((ws) => this.attachment(ws).playerId));
    for (const p of this.state?.players ?? []) {
      if (p.connected && !here.has(p.id)) this.dispatch({ type: 'disconnect', id: p.id });
    }
  }

  private dispatch(event: RoomEvent, onAccepted?: () => void) {
    const result = reduce(this.state!, event, {
      now: Date.now(), rng: random, durations: durations(this.env), bank: BANK,
    });
    if (result.error) return result.error;
    if (!result.changed) return;
    this.state = result.state;
    this.save();
    onAccepted?.();
    this.broadcast();
    if (result.metrics.length) this.ctx.waitUntil(count(this.env, result.metrics));
    return;
  }

  private save(): void {
    this.ctx.storage.kv.put(KEY, this.state);
    this.schedule();
  }

  private schedule(): void {
    if (!this.state) return;
    const now = Date.now();
    const seated = this.open().some((ws) => this.attachment(ws).playerId);
    const checkup = seated ? now + CHECK_EVERY : Infinity;
    void this.ctx.storage.setAlarm(Math.max(now, Math.min(nextWake(this.state, durations(this.env), now), checkup)));
  }

  private broadcast(): void {
    const s = this.state!;
    for (const ws of this.open()) {
      const { playerId } = this.attachment(ws);
      if (!playerId) continue;
      if (s.players.some((p) => p.id === playerId && !p.left)) {
        this.send(ws, { type: 'view', view: viewFor(s, playerId, Date.now()) });
      } else {
        this.unseat(ws, CLOSE.kicked, 'removed');
      }
    }
  }

  private needJoin(ws: WebSocket): void {
    const s = this.state!;
    const seated = s.players.filter((p) => !p.left);
    const playing = s.phase !== 'lobby' && s.phase !== 'final';
    const full = seated.length >= MAX_PLAYERS && (playing || seated.every((p) => p.connected));
    this.send(ws, { type: 'needJoin', full, playing, players: seated.filter((p) => p.connected).length });
  }

  private send(ws: WebSocket, msg: ServerMessage): void {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      // The socket died between the check and the send. Its close event handles the rest.
    }
  }

  /** 10 messages a second, bursts of 30. Real play is far below this. */
  private withinBudget(ws: WebSocket): boolean {
    const now = Date.now();
    const b = this.budgets.get(ws) ?? { tokens: 30, at: now };
    const tokens = Math.min(30, b.tokens + ((now - b.at) / 1000) * 10) - 1;
    this.budgets.set(ws, { tokens, at: now });
    return tokens >= 0;
  }
}
