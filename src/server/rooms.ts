import type { WebSocket } from 'ws';
import { inGame, isBusy } from '../shared/games/index';
import { CONTENT } from '../shared/prompts';
import { CLOSE, parseMessage, PING, PONG, type RoomError, type ServerMessage } from '../shared/protocol';
import { gameOf } from '../shared/state';
import { nightRunning } from '../shared/night';
import { createRoom, endOfLife, expired, MAX_PLAYERS, nextWake, reduce, type Durations, type RoomEvent, type RoomPlan } from '../shared/room';
import { viewFor } from '../shared/view';
import type { RoomRecord, Store } from './store';

/** Clients ping every 5s. Two missed pings mean the phone is gone, even if TCP has not noticed. */
const SILENT = 12_000;
const CHECK_EVERY = 5000;
/** Another server's news of its phones can be one check older than our own. */
const SILENT_ELSEWHERE = SILENT + CHECK_EVERY;
const MAX_SOCKETS = 24;
const TRIES = 20;

/** Vercel cuts every connection at `maxDuration` in vercel.json. Ask phones to swap sockets well before. */
export interface SocketLife {
  /** From this age, swap as soon as nobody is typing or guessing. */
  easy: number;
  /** From this age, swap now. */
  hard: number;
}
export const SOCKET_LIFE: SocketLife = { easy: 200_000, hard: 260_000 };

export interface RoomOptions {
  store: Store;
  durations: Durations;
  life: SocketLife;
  count: (names: string[]) => void;
}

interface Connection {
  id: string;
  playerId: string | null;
  born: number;
  /** For the join form: how long this visitor has been idle. */
  openedAt: number;
  heard: number;
  asked: boolean;
  tokens: number;
  spentAt: number;
}

interface Step { event: RoomEvent; seat?: { playerId: string; id: string }; accepted?: () => void }

const randomId = (bytes: number): string =>
  [...crypto.getRandomValues(new Uint8Array(bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');

const random = (): number => crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32;

/** The rooms this server holds sockets for. Other servers may hold sockets for the same rooms. */
export class Rooms {
  private readonly live = new Map<string, LiveRoom>();
  constructor(private readonly options: RoomOptions) {}

  /** Claims this code. False if a live room already has it. */
  async create(code: string, plan: RoomPlan = {}): Promise<boolean> {
    const { store, durations } = this.options;
    const now = Date.now();
    const old = await store.load(code);
    if (old && !expired(old.state, now, durations)) return false;
    const state = createRoom(code, now, plan);
    // Starting from the clock keeps versions rising when a code is used again.
    return store.save(code, old?.v ?? null, { v: Math.max(now, (old?.v ?? 0) + 1), state, seats: {} }, endOfLife(state, durations));
  }

  open(code: string, ws: WebSocket): void {
    let room = this.live.get(code);
    if (!room) {
      room = new LiveRoom(code, this.options, () => this.live.delete(code));
      this.live.set(code, room);
    }
    room.open(ws);
  }

  /** This server is going away. Seats are kept, so phones come back to them on another one. */
  shutdown(): void {
    for (const room of this.live.values()) room.shutdown();
  }
}

/**
 * One room as this server sees it. All rules live in shared/room.ts. This keeps a copy of the
 * shared record, writes to it with compare-and-set, and runs the clock for it. Every server
 * with a phone in the room does the same, and whoever saves first wins.
 */
class LiveRoom {
  private rec: RoomRecord | null = null;
  private readonly sockets = new Map<WebSocket, Connection>();
  /** One thing at a time, so messages apply in the order they came. */
  private queue: Promise<void>;
  private timer: NodeJS.Timeout | undefined;
  private checked = 0;
  private retryAt = 0;
  private stopped = false;
  /** The shared record could not be read. That is not the same as there being no room. */
  private unread = false;

  constructor(private readonly code: string, private readonly o: RoomOptions, private readonly onEmpty: () => void) {
    this.queue = this.begin().catch((e: unknown) => {
      this.unread = this.rec === null;
      this.failed('room load failed', e);
    });
  }

  private async begin(): Promise<void> {
    // Listening first means no change can slip in between.
    await this.o.store.listen(this.code, (rec) => this.run(async () => { this.adopt(rec); }));
    this.rec = await this.o.store.load(this.code);
    // Whoever this record says is here may have been lost with another server.
    if (this.rec) await this.check();
  }

  private run(job: () => Promise<void>, onError: (e: unknown) => void = (e) => this.failed('room step failed', e)): void {
    this.queue = this.queue.then(job).catch(onError).then(() => this.schedule());
  }

  private failed(what: string, e: unknown): void {
    // On the way out, losing Redis is expected and nobody is left to tell.
    if (this.stopped) return;
    // The name only. Messages can carry what a player typed.
    console.error(what, e instanceof Error ? e.name : 'unknown');
  }

  open(ws: WebSocket): void {
    this.makeSpace();
    const now = Date.now();
    const c: Connection = { id: randomId(6), playerId: null, born: now, openedAt: now, heard: now, asked: false, tokens: 30, spentAt: now };
    this.sockets.set(ws, c);
    ws.on('message', (data, binary) => {
      if (ws.readyState !== ws.OPEN) return;
      c.heard = Date.now();
      if (!this.withinBudget(c)) return ws.close(CLOSE.abuse, 'slow down');
      const raw = binary ? null : String(data);
      if (raw === PING) return this.raw(ws, PONG);
      this.run(() => this.hear(ws, c, raw), (e) => {
        this.failed('message failed', e);
        // The phone reconnects and asks for the truth.
        ws.close(1011, 'try again');
      });
    });
    ws.on('error', () => { /* A close always follows. */ });
    ws.on('close', () => {
      this.sockets.delete(ws);
      const { playerId } = c;
      if (playerId && !this.stopped) this.run(() => this.disconnect(playerId, c.id));
      this.run(async () => this.release());
    });
    this.run(async () => {
      if (!this.alive() && ws.readyState === ws.OPEN) this.turnAway(ws);
    });
  }

  /** Phones give up on a room that is gone, and try again at one we failed to read. */
  private turnAway(ws: WebSocket): void {
    if (this.unread) ws.close(1013, 'try again');
    else ws.close(CLOSE.gone, 'gone');
  }

  shutdown(): void {
    this.stopped = true;
    clearTimeout(this.timer);
    for (const [ws, c] of this.sockets) {
      c.playerId = null;
      ws.close(1012, 'restarting');
    }
  }

  private release(): void {
    if (this.sockets.size) return;
    this.stopped = true;
    clearTimeout(this.timer);
    this.onEmpty();
    this.o.store.unlisten(this.code).catch((e: unknown) => this.failed('unlisten failed', e));
  }

  private async hear(ws: WebSocket, c: Connection, raw: string | null): Promise<void> {
    const msg = raw === null ? null : parseMessage(raw);
    // Phones hang up straight after saying they are leaving. They still meant it.
    if (ws.readyState !== ws.OPEN && msg?.type !== 'leave') return;
    if (!this.alive()) return this.turnAway(ws);
    if (!msg) return this.send(ws, { type: 'error', error: 'invalid' });

    if (msg.type === 'hello') {
      // The seat may have been taken on another server a moment ago.
      await this.refresh();
      const mine = msg.token ? this.rec?.state.players.find((p) => p.token === msg.token && !p.left) : undefined;
      if (!mine) return this.needJoin(ws);
      if (c.playerId && c.playerId !== mine.id) return this.send(ws, { type: 'error', error: 'invalid' });
      const error = await this.commit(() => ({
        event: { type: 'connect', id: mine.id }, seat: { playerId: mine.id, id: c.id }, accepted: () => { c.playerId = mine.id; },
      }));
      if (error) this.needJoin(ws);
      return;
    }
    if (msg.type === 'join') {
      if (c.playerId) return this.send(ws, { type: 'error', error: 'invalid' });
      const id = randomId(6);
      const token = randomId(16);
      const error = await this.commit(() => ({
        event: { type: 'join', id, token, name: msg.name, returning: msg.returning },
        seat: { playerId: id, id: c.id },
        accepted: () => {
          c.playerId = id;
          this.send(ws, { type: 'welcome', token });
        },
      }));
      if (error) this.send(ws, { type: 'error', error });
      return;
    }
    const { playerId } = c;
    if (!playerId) return this.needJoin(ws);
    const error = await this.commit(({ seats }) => (seats[playerId]?.id === c.id ? { event: { type: 'intent', id: playerId, intent: msg } } : null));
    if (error) this.send(ws, { type: 'error', error });
  }

  /** Runs one event against the newest record and saves the result. Starts over if another server got in first. */
  private async commit(step: (rec: RoomRecord) => Step | null): Promise<RoomError | undefined> {
    for (let i = 0; i < TRIES; i++) {
      const { rec } = this;
      const next = rec && step(rec);
      if (!rec || !next) return;
      const now = Date.now();
      const result = reduce(rec.state, next.event, { now, rng: random, durations: this.o.durations, bank: CONTENT });
      if (result.error) {
        // Our copy may be a moment behind, so refuse only what the newest record refuses.
        if (await this.refresh()) continue;
        return result.error;
      }
      if (!result.changed) return;
      const seats = next.seat ? { ...rec.seats, [next.seat.playerId]: { id: next.seat.id, at: now } } : { ...rec.seats };
      for (const id of Object.keys(seats)) if (!result.state.players.some((p) => p.id === id && !p.left)) delete seats[id];
      const saved: RoomRecord = { v: rec.v + 1, by: randomId(6), state: result.state, seats };
      const won = await this.o.store.save(this.code, rec.v, saved, endOfLife(saved.state, this.o.durations));
      if (!won) await this.refresh();
      // A save whose reply got lost is sent again, and then looks refused. It was still ours.
      if (won || this.rec?.by === saved.by) {
        next.accepted?.();
        if (won) this.adopt(saved);
        else this.show(saved);
        if (result.metrics.length) this.o.count(result.metrics);
        return;
      }
      // Someone else is busy here too. A short, uneven wait lets one of us through.
      if (i > 2) await new Promise((r) => setTimeout(r, Math.random() * 20));
    }
    throw new Error('room too busy');
  }

  /** Reads the shared record again. Returns whether it had moved on. */
  private async refresh(): Promise<boolean> {
    const fresh = await this.o.store.load(this.code);
    if (!fresh) {
      const had = this.rec !== null;
      this.rec = null;
      return had;
    }
    return this.adopt(fresh);
  }

  /** Takes a newer record as the truth and shows it to our phones. */
  private adopt(rec: RoomRecord): boolean {
    if (this.rec && rec.v <= this.rec.v) return false;
    this.rec = rec;
    this.show(rec);
    return true;
  }

  private show(rec: RoomRecord): void {
    for (const [ws, c] of this.openSockets()) {
      if (!c.playerId) continue;
      if (!rec.state.players.some((p) => p.id === c.playerId && !p.left)) this.unseat(ws, c, CLOSE.kicked, 'removed');
      else if (rec.seats[c.playerId]?.id !== c.id) this.unseat(ws, c, CLOSE.replaced, 'replaced');
      else this.send(ws, { type: 'view', view: viewFor(rec.state, c.playerId, Date.now()) });
    }
  }

  private async disconnect(playerId: string, connection: string, at?: number): Promise<void> {
    await this.commit(({ seats, state }) => (
      seats[playerId]?.id === connection && state.players.some((p) => p.id === playerId && p.connected)
        ? { event: { type: 'disconnect', id: playerId, ...(at === undefined ? {} : { at }) } } : null));
  }

  private async wake(): Promise<void> {
    if (!this.alive()) await this.refresh();
    if (!this.alive()) {
      for (const [ws, c] of this.openSockets()) this.unseat(ws, c, CLOSE.gone, 'gone');
      return;
    }
    try {
      if (Date.now() >= this.checked + CHECK_EVERY) await this.check();
      await this.commit(() => ({ event: { type: 'tick' } }));
    } catch (e) {
      this.clockFailed(e);
    }
  }

  /** Lets go of phones that fell silent, here or on a server that is gone. */
  private async check(): Promise<void> {
    const now = Date.now();
    this.checked = now;
    const heard = new Map<string, number>();
    for (const [ws, c] of this.openSockets()) {
      // An idle visitor on the join form may stay. A silent player has lost signal.
      const { playerId } = c;
      if (!playerId) continue;
      if (now - c.heard >= SILENT) {
        this.unseat(ws, c, 1001, 'silent');
        await this.disconnect(playerId, c.id, c.heard);
      } else {
        heard.set(c.id, c.heard);
        this.askToSwap(ws, c, now);
      }
    }
    const shared = await this.o.store.lease(this.code, heard);
    // Heals a missed message from another server.
    if (shared.v !== this.rec?.v) await this.refresh();
    if (!this.rec) return;
    for (const p of this.rec.state.players.filter((x) => x.connected)) {
      const seat = this.rec.seats[p.id];
      if (!seat || heard.has(seat.id)) continue;
      const last = Math.max(seat.at, shared.heard.get(seat.id) ?? 0);
      if (now - last >= SILENT_ELSEWHERE) await this.disconnect(p.id, seat.id, last);
    }
    // Another server may have given up on a phone that we can still hear.
    for (const [, c] of this.openSockets()) {
      const { playerId } = c;
      if (!playerId || !heard.has(c.id)) continue;
      await this.commit(({ seats, state }) => (
        seats[playerId]?.id === c.id && state.players.some((p) => p.id === playerId && !p.left && !p.connected)
          ? { event: { type: 'connect', id: playerId } } : null));
    }
    const seated = new Set(Object.values(this.rec?.seats ?? {}).map((s) => s.id));
    const old = [...shared.heard.keys()].filter((id) => !seated.has(id));
    if (old.length > 30) await this.o.store.forget(this.code, old);
  }

  /** The new socket takes the seat before the old one goes, so nobody is seen to leave. */
  private askToSwap(ws: WebSocket, c: Connection, now: number): void {
    const age = now - c.born;
    const busy = this.rec !== null && isBusy(this.rec.state);
    if (c.asked || age < (busy ? this.o.life.hard : this.o.life.easy)) return;
    c.asked = true;
    this.send(ws, { type: 'swap' });
  }

  private alive(): boolean {
    return this.rec !== null && !expired(this.rec.state, Date.now(), this.o.durations);
  }

  private openSockets(): [WebSocket, Connection][] {
    return [...this.sockets].filter(([ws]) => ws.readyState === ws.OPEN);
  }

  /** At the limit, the visitor who has sat on the join form longest goes. Players never do. */
  private makeSpace(): void {
    const open = this.openSockets();
    if (open.length < MAX_SOCKETS) return;
    const idle = open.filter(([, c]) => !c.playerId).sort(([, a], [, b]) => a.openedAt - b.openedAt);
    idle[0]?.[0].close(1013, 'busy');
  }

  private unseat(ws: WebSocket, c: Connection, code: number, reason: string): void {
    c.playerId = null;
    c.openedAt = Date.now();
    ws.close(code, reason);
  }

  private schedule(): void {
    clearTimeout(this.timer);
    if (this.stopped || !this.rec) return;
    const now = Date.now();
    let due: number;
    try {
      due = nextWake(this.rec.state, this.o.durations, now);
      if (this.openSockets().some(([, c]) => c.playerId)) due = Math.min(due, this.checked + CHECK_EVERY);
    } catch (e) {
      this.clockFailed(e);
      due = this.retryAt;
    }
    this.timer = setTimeout(() => this.run(() => this.wake()), Math.max(0, due - now, this.retryAt - now));
  }

  /** A broken step must not leave a room with no clock. Count it and try again soon. */
  private clockFailed(e: unknown): void {
    this.failed('clock failed', e);
    this.o.count(['error_alarm']);
    this.retryAt = Date.now() + CHECK_EVERY;
  }

  private needJoin(ws: WebSocket): void {
    const s = this.rec?.state;
    if (!s) return ws.close(CLOSE.gone, 'gone');
    const seated = s.players.filter((p) => !p.left && !p.bot);
    const playing = inGame(s);
    const full = seated.length >= MAX_PLAYERS && (playing || nightRunning(s) || seated.every((p) => p.connected));
    this.send(ws, { type: 'needJoin', full, playing, players: seated.filter((p) => p.connected).length, game: gameOf(s) });
  }

  private send(ws: WebSocket, msg: ServerMessage): void {
    this.raw(ws, JSON.stringify(msg));
  }

  private raw(ws: WebSocket, text: string): void {
    // A socket that dies mid-send reports it through its close event.
    if (ws.readyState === ws.OPEN) ws.send(text, () => {});
  }

  /** 10 messages a second, bursts of 30. Real play is far below this. */
  private withinBudget(c: Connection): boolean {
    const now = Date.now();
    c.tokens = Math.min(30, c.tokens + ((now - c.spentAt) / 1000) * 10) - 1;
    c.spentAt = now;
    return c.tokens >= 0;
  }
}
