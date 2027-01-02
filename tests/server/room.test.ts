import { readFileSync } from 'node:fs';
import { request } from 'node:http';
import { Redis } from 'ioredis';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { CLOSE } from '../../src/shared/protocol';
import { readVars } from '../../src/server/env';
import type { RoomRecord } from '../../src/server/store';
import { fetchApp, Phone as Client, redisUrl, serve, testEnv } from './harness';

const ORIGIN = 'https://game.test';
let n = 0;
const LETTERS = 'BCDFGHJKLM';
const freshCode = () => `X${LETTERS[Math.floor(n / 100) % 10]}${LETTERS[Math.floor(n / 10) % 10]}${LETTERS[n++ % 10]}`;
const app = await serve();
/** With nothing set, as it ships. */
const { env } = await testEnv();
const create = (code: string) => app.env.ROOMS.create(code);
const Phone = {
  open: (code: string) => Client.open(app, code),
  join: (code: string, name: string) => Client.join(app, code, name),
};
const redis = new Redis(redisUrl());
afterAll(() => redis.disconnect());
/** Changes what is stored behind the server's back, as a newer version, and tells it. */
async function tamper(code: string, change: (state: RoomRecord['state']) => void): Promise<void> {
  const rec = (await app.store.load(code))!;
  change(rec.state);
  rec.v += 1;
  await redis.hset(`room:${code}`, 'v', rec.v, 'data', JSON.stringify(rec));
  await redis.publish(`room:${code}`, JSON.stringify(rec));
}

const room = async (players = 3) => {
  const code = freshCode();
  expect(await create(code)).toBe(true);
  const phones: Client[] = [];
  for (let i = 0; i < players; i++) phones.push(await Phone.join(code, `P${i}`));
  return { code, phones };
};
const peek = async (code: string) => (await app.store.load(code))?.state;

afterEach(() => vi.useRealTimers());

describe('a room', () => {
  it('claims a code once', async () => {
    const code = freshCode();
    expect(await create(code)).toBe(true);
    expect(await create(code)).toBe(false);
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
      expect((await peek(code))!.phase).toBe('answering');
    }, { timeout: 5000, interval: 200 });
  });
  it('keeps the game and the seats through eviction', async () => {
    const { code, phones } = await room();
    phones[0]!.send({ type: 'start' });
    await phones[1]!.until(() => phones[1]!.view!.phase !== 'lobby');
    // The first server is told to stop. Another one, which has never seen this room, takes over.
    const other = await serve();
    app.env.ROOMS.shutdown();
    await phones[1]!.until(() => phones[1]!.closed === 1012);
    const again = await Client.open(other, code);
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
    await tamper(code, (state) => { state.lastActivity = Date.now() - 24 * 3_600_000; });
    await phones[0]!.until(() => phones[0]!.closed === CLOSE.gone);
    // Redis deletes the record by itself, at the time set when it was last saved.
    const { code: quiet } = await room(1);
    const left = (await redis.pttl(`room:${quiet}`)) / 3_600_000;
    expect(left).toBeGreaterThan(23.9);
    expect(left).toBeLessThanOrEqual(24);
    expect(await create(code)).toBe(true);
  });
});

/** The status a raw upgrade request gets, before any socket opens. */
const upgrade = (path: string, headers: Record<string, string>) => new Promise<{ status: number }>((resolve, reject) => {
  const req = request(app.origin + path, { headers: { Connection: 'Upgrade', 'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==', 'Sec-WebSocket-Version': '13', ...headers } });
  req.on('response', (res) => { res.resume(); resolve({ status: res.statusCode! }); });
  req.on('upgrade', (res, socket) => { socket.destroy(); resolve({ status: res.statusCode! }); });
  req.on('error', reject);
  req.end();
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
    const idlers: Client[] = [];
    for (let i = 0; i < 30; i++) idlers.push(await Phone.open(code));
    await idlers[0]!.until(() => idlers[0]!.closed === 1013);
    const late = await Phone.join(code, 'Late');
    expect(late.view!.players).toHaveLength(3);
    const back = await Phone.open(code);
    back.send({ type: 'hello', token: phones[1]!.token });
    await back.until(() => back.view?.you === phones[1]!.view!.you);
    expect([...phones, ...idlers, late, back].filter((p) => p.ws.readyState === 1).length).toBeLessThanOrEqual(24);
  });
  it('keeps its alarm even if a step throws', async () => {
    const { code, phones } = await room(3);
    phones[0]!.send({ type: 'start' });
    await phones[0]!.until(() => phones[0]!.view!.phase === 'modeCard');
    const rounds = (await peek(code))!.rounds;
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    // No rounds while answering is impossible, and throws inside the rules.
    await tamper(code, (state) => { Object.assign(state, { rounds: null, phase: 'answering' }); }).catch(() => {});
    await vi.waitFor(() => expect(log).toHaveBeenCalled(), 8000);
    log.mockRestore();
    await tamper(code, (state) => { Object.assign(state, { rounds, phase: 'modeCard', endsAt: Date.now() - 1 }); });
    // It still has a clock: a broken step did not stop the next one.
    await vi.waitFor(async () => expect((await peek(code))!.phase).not.toBe('modeCard'), 8000);
  }, 20_000);
  it('refuses other sites, missing origins, bad codes and plain requests', async () => {
    const go = (path: string, headers: Record<string, string>) => upgrade(path, headers);
    const up = { Upgrade: 'websocket' };
    expect((await go('/api/rooms/BCDF/ws', { ...up, Origin: 'https://evil.test' })).status).toBe(403);
    expect((await go('/api/rooms/BCDF/ws', up)).status).toBe(403);
    expect((await go('/api/rooms/AAAA/ws', { ...up, Origin: app.origin })).status).toBe(404);
    expect((await fetchApp(new Request(`${ORIGIN}/api/rooms/BCDF/ws`, { headers: { Origin: ORIGIN } }), env)).status).toBe(426);
    expect((await fetchApp(new Request(`${ORIGIN}/rooms`, { method: 'POST', headers: { Origin: 'https://evil.test' } }), env)).status).toBe(403);
  });
});

describe('pages', () => {
  it('creates a room and counts it', async () => {
    const res = await fetchApp(new Request(`${ORIGIN}/rooms`, { method: 'POST', headers: { Origin: ORIGIN }, redirect: 'manual' }), env);
    expect(res.status).toBe(303);
    expect(res.headers.get('Location')).toMatch(/^\/r\/[BCDFGHJKLMNPQRSTVWXZ]{4}$/);
    await vi.waitFor(async () => {
      const row = await env.DB.prepare("SELECT count FROM metric WHERE name = 'rooms_created'").first<{ count: number }>();
      expect(row!.count).toBeGreaterThan(0);
    });
  });
  it('limits room creation per address', async () => {
    const make = () => fetchApp(new Request(`${ORIGIN}/rooms`, { method: 'POST', headers: { Origin: ORIGIN, 'x-client-ip': '203.0.113.9' }, redirect: 'manual' }), env);
    const got: (string | null)[] = [];
    for (let i = 0; i < 14; i++) got.push((await make()).headers.get('Location'));
    expect(got[0]).toMatch(/^\/r\//);
    expect(got.at(-1)).toBe('/?problem=busy');
  });
  it('never has test hooks on in the shipped config', () => {
    expect(env.TEST_HOOKS).toBeUndefined();
    expect(readFileSync('vercel.json', 'utf8')).not.toContain('TEST_');
    // Even if someone sets it in the dashboard.
    expect(readVars({ VERCEL: '1', TEST_HOOKS: '1', TEST_DURATIONS: '{}' })).not.toHaveProperty('TEST_HOOKS');
    expect(env.ADS_ENABLED).toBe('false');
  });
  it('sends a policy on the game page that allows only our own scripts', async () => {
    const res = await fetchApp(new Request(`${ORIGIN}/r/BCDF`), env);
    expect(res.headers.get('Content-Security-Policy')).toContain("script-src 'self';");
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });
});

describe('what a new room is for', () => {
  const open = async (body?: string) => {
    const res = await fetch(`${app.origin}/rooms`, { method: 'POST', redirect: 'manual', headers: { Origin: app.origin, ...(body === undefined ? {} : { 'Content-Type': 'application/x-www-form-urlencoded' }) }, ...(body === undefined ? {} : { body }) });
    expect(res.status).toBe(303);
    const { state } = (await app.store.load(res.headers.get('Location')!.slice(3)))!;
    return { night: !!state.night?.on, game: state.game ?? 'sameish' };
  };
  it('a night, one game, or Sameish when nothing sensible is said', async () => {
    expect(await open('night=1')).toEqual({ night: true, game: 'sameish' });
    expect(await open('game=deep')).toEqual({ night: false, game: 'deep' });
    expect(await open()).toEqual({ night: false, game: 'sameish' });
    expect(await open('game=poker&night=')).toEqual({ night: false, game: 'sameish' });
  });
});
