import { evictDurableObject, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { env, exports } from 'cloudflare:workers';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CLOSE, type ClientMessage, type ServerMessage } from '../../src/shared/protocol';
import type { RoomState } from '../../src/shared/room';
import type { RoomView } from '../../src/shared/view';
import type { Room } from '../../src/worker/room';

const ORIGIN = 'https://game.test';
let n = 0;
const LETTERS = 'BCDFGHJKLM';
const freshCode = () => `X${LETTERS[Math.floor(n / 100) % 10]}${LETTERS[Math.floor(n / 10) % 10]}${LETTERS[n++ % 10]}`;
const stub = (code: string) => env.ROOMS.getByName(code);

class Phone {
  messages: ServerMessage[] = [];
  closed: number | null = null;
  token: string | null = null;
  private constructor(readonly ws: WebSocket) {
    ws.addEventListener('message', (e) => {
      const m = JSON.parse(e.data as string) as ServerMessage;
      if (m.type === 'welcome') this.token = m.token;
      this.messages.push(m);
    });
    ws.addEventListener('close', (e) => { this.closed = e.code; });
    ws.accept();
  }
  static async open(code: string, headers: Record<string, string> = {}): Promise<Phone> {
    const res = await exports.default.fetch(new Request(`${ORIGIN}/api/rooms/${code}/ws`, {
      headers: { Upgrade: 'websocket', Origin: ORIGIN, ...headers },
    }));
    expect(res.status).toBe(101);
    return new Phone(res.webSocket!);
  }
  static async join(code: string, name: string): Promise<Phone> {
    const p = await Phone.open(code);
    p.send({ type: 'join', name, returning: false });
    await p.until(() => p.view !== undefined);
    return p;
  }
  send(m: ClientMessage) { this.ws.send(JSON.stringify(m)); }
  get view(): RoomView | undefined {
    const last = this.messages.findLast((m) => m.type === 'view');
    return last?.type === 'view' ? last.view : undefined;
  }
  get errors() { return this.messages.flatMap((m) => (m.type === 'error' ? [m.error] : [])); }
  until(check: () => boolean) { return vi.waitFor(() => { if (!check()) throw new Error(`waiting: ${JSON.stringify(this.messages.at(-1))}`); }, 2000); }
}

const room = async (players = 3) => {
  const code = freshCode();
  expect(await stub(code).create(code)).toBe(true);
  const phones: Phone[] = [];
  for (let i = 0; i < players; i++) phones.push(await Phone.join(code, `P${i}`));
  return { code, phones };
};
const peek = (code: string) => runInDurableObject(stub(code), (_: Room, ctx) => ctx.storage.kv.get<RoomState>('room'));

afterEach(() => vi.useRealTimers());

describe('Room Durable Object', () => {
  it('claims a code once', async () => {
    const code = freshCode();
    expect(await stub(code).create(code)).toBe(true);
    expect(await stub(code).create(code)).toBe(false);
  });
  it('closes with "gone" when no room has the code', async () => {
    const p = await Phone.open(freshCode());
    await p.until(() => p.closed === CLOSE.gone);
  });
  it('runs on alarms and saves each step', async () => {
    const { code, phones } = await room();
    phones[0]!.send({ type: 'start' });
    await phones[0]!.until(() => phones[0]!.view!.phase === 'modeCard');
    await vi.waitFor(async () => {
      await runDurableObjectAlarm(stub(code));
      expect((await peek(code))!.phase).toBe('answering');
    }, { timeout: 5000, interval: 200 });
  });
  it('keeps the game and the seats through eviction', async () => {
    const { code, phones } = await room();
    phones[0]!.send({ type: 'start' });
    await phones[1]!.until(() => phones[1]!.view!.phase !== 'lobby');
    await evictDurableObject(stub(code));
    const again = await Phone.open(code);
    again.send({ type: 'hello', token: phones[1]!.token });
    await again.until(() => again.view?.you === phones[1]!.view!.you);
    expect(again.view!.phase).not.toBe('lobby');
    expect(again.view!.players).toHaveLength(3);
  });
  it('moves the seat to the newest tab without marking the player offline', async () => {
    const { code, phones } = await room();
    const tab = await Phone.open(code);
    tab.send({ type: 'hello', token: phones[2]!.token });
    await tab.until(() => tab.view !== undefined);
    await phones[2]!.until(() => phones[2]!.closed === CLOSE.replaced);
    await new Promise((r) => setTimeout(r, 50));
    expect((await peek(code))!.players.every((p) => p.connected)).toBe(true);
  });
  it('asks a wrong token to join instead of letting it in', async () => {
    const { code } = await room();
    const p = await Phone.open(code);
    p.send({ type: 'hello', token: 'nope' });
    await p.until(() => p.messages.some((m) => m.type === 'needJoin'));
    p.send({ type: 'start' });
    await p.until(() => p.messages.filter((m) => m.type === 'needJoin').length === 2);
    expect((await peek(code))!.phase).toBe('lobby');
  });
  it('marks a closed socket as away', async () => {
    const { code, phones } = await room();
    phones[2]!.ws.close(1000);
    await phones[0]!.until(() => phones[0]!.view!.players.filter((p) => p.connected).length === 2);
    expect((await peek(code))!.players[2]!.connected).toBe(false);
  });
  it('closes a removed player\'s socket', async () => {
    const { phones } = await room();
    phones[0]!.send({ type: 'kick', playerId: phones[2]!.view!.you });
    await phones[2]!.until(() => phones[2]!.closed === CLOSE.kicked);
  });
  it('deletes everything 24 hours after the last activity', async () => {
    const { code, phones } = await room();
    await runInDurableObject(stub(code), (instance: Room, ctx) => {
      const state = ctx.storage.kv.get<RoomState>('room')!;
      state.lastActivity = Date.now() - 24 * 3_600_000;
      (instance as unknown as { state: RoomState }).state = state;
      void ctx.storage.setAlarm(Date.now() + 60_000);
    });
    await runDurableObjectAlarm(stub(code));
    await phones[0]!.until(() => phones[0]!.closed === CLOSE.gone);
    expect(await peek(code)).toBeUndefined();
    expect(await stub(code).create(code)).toBe(true);
  });
});

describe('hostile input', () => {
  it.each([
    'not json', '[]', 'null', '{}', '{"type":"nope"}', '{"type":"start","extra":1}', '{"type":"answer","round":0}',
    '{"type":"answer","round":-1,"text":"x"}', '{"type":"answer","round":0,"text":{"a":1}}',
    `{"type":"answer","round":0,"text":"${'x'.repeat(41)}"}`, '{"type":"guess","round":0,"slot":99,"playerId":"x"}',
    '{"type":"__proto__"}', 'x'.repeat(5000),
  ])('refuses %.50s', async (raw) => {
    const { code, phones } = await room(1);
    const before = await peek(code);
    phones[0]!.ws.send(raw);
    await phones[0]!.until(() => phones[0]!.errors.includes('invalid'));
    expect((await peek(code))!.phase).toBe(before!.phase);
  });
  it('cuts off a flood', async () => {
    const { phones } = await room(1);
    for (let i = 0; i < 60; i++) phones[0]!.send({ type: 'start' });
    await phones[0]!.until(() => phones[0]!.closed === CLOSE.abuse);
  });
  it('drops the oldest idle visitor at the socket limit, so idlers cannot lock players out', async () => {
    const { code, phones } = await room(2);
    const idlers: Phone[] = [];
    for (let i = 0; i < 30; i++) idlers.push(await Phone.open(code));
    await idlers[0]!.until(() => idlers[0]!.closed === 1013);
    const late = await Phone.join(code, 'Late');
    expect(late.view!.players).toHaveLength(3);
    const back = await Phone.open(code);
    back.send({ type: 'hello', token: phones[1]!.token });
    await back.until(() => back.view?.you === phones[1]!.view!.you);
    expect(await runInDurableObject(stub(code), (_: Room, ctx) => ctx.getWebSockets().filter((w) => w.readyState === 1).length)).toBeLessThanOrEqual(24);
  });
  it('keeps its alarm even if a step throws', async () => {
    const { code } = await room(3);
    await runInDurableObject(stub(code), (instance: Room) => {
      (instance as unknown as { state: { rounds: unknown } }).state.rounds = null;
      (instance as unknown as { state: { phase: string } }).state.phase = 'answering';
    });
    await runDurableObjectAlarm(stub(code));
    expect(await runInDurableObject(stub(code), (_: Room, ctx) => ctx.storage.getAlarm())).toBeGreaterThan(Date.now());
  });
  it('refuses other sites, missing origins, bad codes and plain requests', async () => {
    const go = (path: string, headers: Record<string, string>) => exports.default.fetch(new Request(ORIGIN + path, { headers }));
    const up = { Upgrade: 'websocket' };
    expect((await go('/api/rooms/BCDF/ws', { ...up, Origin: 'https://evil.test' })).status).toBe(403);
    expect((await go('/api/rooms/BCDF/ws', up)).status).toBe(403);
    expect((await go('/api/rooms/AAAA/ws', { ...up, Origin: ORIGIN })).status).toBe(404);
    expect((await go('/api/rooms/BCDF/ws', { Origin: ORIGIN })).status).toBe(426);
    expect((await exports.default.fetch(new Request(`${ORIGIN}/rooms`, { method: 'POST', headers: { Origin: 'https://evil.test' } }))).status).toBe(403);
  });
});

describe('pages', () => {
  it('creates a room and counts it', async () => {
    const res = await exports.default.fetch(new Request(`${ORIGIN}/rooms`, { method: 'POST', headers: { Origin: ORIGIN }, redirect: 'manual' }));
    expect(res.status).toBe(303);
    expect(res.headers.get('Location')).toMatch(/^\/r\/[BCDFGHJKLMNPQRSTVWXZ]{4}$/);
    await vi.waitFor(async () => {
      const row = await env.DB.prepare("SELECT count FROM metric WHERE name = 'rooms_created'").first<{ count: number }>();
      expect(row!.count).toBeGreaterThan(0);
    });
  });
  it('limits room creation per address', async () => {
    const make = () => exports.default.fetch(new Request(`${ORIGIN}/rooms`, { method: 'POST', headers: { Origin: ORIGIN, 'CF-Connecting-IP': '203.0.113.9' }, redirect: 'manual' }));
    const got: (string | null)[] = [];
    for (let i = 0; i < 14; i++) got.push((await make()).headers.get('Location'));
    expect(got[0]).toMatch(/^\/r\//);
    expect(got.at(-1)).toBe('/?problem=busy');
  });
  it('never has test hooks on in the shipped config', () => {
    expect(env.TEST_HOOKS).toBeUndefined();
    expect(env.ADS_ENABLED).toBe('false');
  });
  it('sends a policy on the game page that allows only our own scripts', async () => {
    const res = await exports.default.fetch(new Request(`${ORIGIN}/r/BCDF`));
    expect(res.headers.get('Content-Security-Policy')).toContain("script-src 'self';");
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });
});
