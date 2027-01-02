import { readFileSync } from 'node:fs';
import { Redis } from 'ioredis';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { CLOSE } from '../../src/shared/protocol';
import { createRoom, DURATIONS } from '../../src/shared/room';
import { connect } from '../../src/server/env';
import { SOCKET_LIFE } from '../../src/server/rooms';
import { Phone, redisUrl, serve, testEnv, type Running } from './harness';

// On Vercel, phones in one room can sit on different servers that share only Redis.
const QUICK = { TEST_HOOKS: '1', TEST_DURATIONS: JSON.stringify({ modeCard: 150, scores: 150, handover: 1000, blink: 300 }) };
const a = await serve(QUICK);
const b = await serve(QUICK);
const redis = new Redis(redisUrl());
afterAll(() => redis.disconnect());

let n = 0;
const freshCode = () => `Z${'BCDFGHJK'[n % 8]}${'LMNPQRST'[Math.floor(n++ / 8)]}V`;
async function split(at: Running[]): Promise<{ code: string; phones: Phone[] }> {
  const code = freshCode();
  expect(await at[0]!.env.ROOMS.create(code)).toBe(true);
  const phones: Phone[] = [];
  for (const [i, server] of at.entries()) phones.push(await Phone.join(server, code, `P${i}`));
  return { code, phones };
}
const all = (phones: Phone[], check: (p: Phone) => boolean, timeout = 3000) => Promise.all(phones.map((p) => p.until(() => check(p), timeout)));
const state = async (code: string) => (await a.store.load(code))!.state;
/** A server that stops dead: no goodbye, and its sockets just go quiet. */
function crash(s: Running): void {
  s.store.close();
  s.env.ROOMS.shutdown();
}

describe('one room on two servers', () => {
  it('plays a whole game with every phone in step', async () => {
    const { phones } = await split([a, b, a, b]);
    await all(phones, (p) => p.view!.players.length === 4);
    phones[0]!.send({ type: 'start' });
    for (let r = 0; r < 7; r++) {
      await all(phones, (p) => p.view!.phase === 'answering' && p.view!.round!.index === r);
      for (const [i, p] of phones.entries()) p.send({ type: 'answer', round: r, text: `word ${i}` });
      await all(phones, (p) => ['guessing', 'reveal'].includes(p.view!.phase));
      if (phones[0]!.view!.phase === 'guessing') {
        for (const p of phones) for (const g of p.view!.round!.guessItems!) p.send({ type: 'guess', round: r, slot: g.slot, playerId: phones.find((x) => x !== p)!.view!.you });
      }
      await all(phones, (p) => p.view!.phase === 'reveal');
      phones[0]!.send({ type: 'next', round: r });
    }
    await all(phones, (p) => p.view!.phase === 'final');
    expect(new Set(phones.map((p) => JSON.stringify(p.view!.final!.ranking))).size).toBe(1);
    expect(phones.flatMap((p) => p.errors)).toEqual([]);
  }, 30_000);

  it('keeps every answer when all of them land at once', async () => {
    const { code, phones } = await split([a, b, a, b, a, b, a, b]);
    phones[0]!.send({ type: 'start' });
    await all(phones, (p) => p.view!.phase === 'answering');
    for (const [i, p] of phones.entries()) p.send({ type: 'answer', round: 0, text: `word ${i}` });
    await all(phones, (p) => p.view!.phase === 'reveal');
    expect(Object.keys((await state(code)).rounds[0]!.answers)).toHaveLength(8);
    expect(phones.flatMap((p) => p.errors)).toEqual([]);
  });

  it('seats eight people who join at the same instant, and no more', async () => {
    const { code } = await split([a]);
    const rush = await Promise.all(Array.from({ length: 9 }, (_, i) => Phone.open(i % 2 ? a : b, code)));
    for (const p of rush) p.send({ type: 'join', name: 'Sam', returning: false });
    await vi.waitFor(() => expect(rush.filter((p) => p.token).length + rush.filter((p) => p.errors.includes('full')).length).toBe(9), 4000);
    const { players } = await state(code);
    expect(players).toHaveLength(8);
    expect(new Set(players.map((p) => p.seat)).size).toBe(8);
    expect(new Set(players.map((p) => p.name)).size).toBe(8);
  });

  it('gives one code to one room, however many ask', async () => {
    const code = freshCode();
    const won = await Promise.all(Array.from({ length: 10 }, (_, i) => (i % 2 ? a : b).env.ROOMS.create(code)));
    expect(won.filter(Boolean)).toHaveLength(1);
  });

  it('moves a seat to a new tab on the other server without anyone seeing them leave', async () => {
    const { phones, code } = await split([a, a, b]);
    const seen = phones[0]!.messages.length;
    const tab = await Phone.back(b, code, phones[1]!.token);
    await tab.until(() => tab.view?.you === phones[1]!.view!.you);
    await phones[1]!.until(() => phones[1]!.closed === CLOSE.replaced);
    await new Promise((r) => setTimeout(r, 100));
    const after = phones[0]!.messages.slice(seen).flatMap((m) => (m.type === 'view' ? [m.view] : []));
    expect(after.length).toBeGreaterThan(0);
    expect(after.every((v) => v.players.every((p) => p.connected))).toBe(true);
  });

  it('removes a player whose phone is on the other server', async () => {
    const { phones } = await split([a, b, a]);
    phones[0]!.send({ type: 'kick', playerId: phones[1]!.view!.you });
    await phones[1]!.until(() => phones[1]!.closed === CLOSE.kicked);
    await all([phones[0]!, phones[2]!], (p) => p.view!.players.length === 2);
  });

  it('carries on when a server dies without a word, and drops only the phones that stay away', async () => {
    const dying = await serve(QUICK);
    const { code, phones } = await split([dying, a, b, a, dying]);
    const beat = setInterval(() => { for (const p of phones) if (p.ws.readyState === 1) p.ws.send('ping'); }, 3000);
    for (const p of phones) p.ws.removeAllListeners('message').on('message', (d) => { if (String(d) !== 'pong') p.messages.push(JSON.parse(String(d))); });
    crash(dying);
    const back = await Phone.back(b, code, (await state(code)).players[4]!.token);
    const again = setInterval(() => back.ws.send('ping'), 3000);
    back.ws.removeAllListeners('message').on('message', (d) => { if (String(d) !== 'pong') back.messages.push(JSON.parse(String(d))); });
    // The host never returns. Someone still here must take over.
    await phones[1]!.until(() => !phones[1]!.view!.players[0]!.connected, 30_000);
    await phones[1]!.until(() => phones[1]!.view!.hostId !== phones[0]!.view!.you, 5000);
    expect(phones[1]!.view!.players.map((p) => p.connected)).toEqual([false, true, true, true, true]);
    clearInterval(beat);
    clearInterval(again);
  }, 45_000);

  it('lets go of a phone that goes silent while its socket stays open', async () => {
    const { phones } = await split([a, b, b, a]);
    for (const p of phones) p.ws.removeAllListeners('message').on('message', (d) => { if (String(d) !== 'pong') p.messages.push(JSON.parse(String(d))); });
    const beat = setInterval(() => { for (const p of phones.slice(1)) p.ws.send('ping'); }, 3000);
    await phones[0]!.until(() => phones[0]!.closed === 1001, 20_000);
    await phones[1]!.until(() => phones[1]!.view!.players.filter((p) => p.connected).length === 3);
    clearInterval(beat);
  }, 25_000);

  it('does not trust who a dead server said was here', async () => {
    const dying = await serve(QUICK);
    const { code, phones } = await split([dying, dying, dying]);
    const { token } = phones[0]!;
    crash(dying);
    // Nobody was connected for a minute. Then one phone wakes up.
    const rec = (await a.store.load(code))!;
    for (const s of Object.values(rec.seats)) s.at -= 60_000;
    await redis.hset(`room:${code}`, 'data', JSON.stringify(rec));
    await redis.del(`lease:${code}`);
    const back = await Phone.back(a, code, token);
    await back.until(() => back.view !== undefined);
    expect(back.view!.players.map((p) => p.connected)).toEqual([true, false, false]);
  });

  it('catches up even if Redis never delivers the news', async () => {
    const { code, phones } = await split([a, b, a]);
    await b.store.unlisten(code);
    phones[0]!.send({ type: 'start' });
    await phones[1]!.until(() => phones[1]!.view!.phase !== 'lobby', 7000);
  }, 10_000);
});

describe('when Redis stumbles', () => {
  it('brings back a player another server wrongly gave up on', async () => {
    const { code, phones } = await split([a, b, a]);
    const rec = (await a.store.load(code))!;
    Object.assign(rec.state.players[0]!, { connected: false, disconnectedAt: Date.now() });
    expect(await b.store.save(code, rec.v, { ...rec, v: rec.v + 1 }, Date.now() + 60_000)).toBe(true);
    await phones[1]!.until(() => !phones[1]!.view!.players[0]!.connected);
    await phones[1]!.until(() => phones[1]!.view!.players[0]!.connected, 7000);
  }, 10_000);
  it('tells phones to try again, not that the room is gone, when it cannot be read', async () => {
    const { code, phones } = await split([a]);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(b.store, 'load').mockRejectedValueOnce(new Error('timeout'));
    const early = await Phone.open(b, code);
    await early.until(() => early.closed !== null);
    expect(early.closed).toBe(1013);
    log.mockRestore();
    const retry = await Phone.back(b, code, phones[0]!.token);
    await retry.until(() => retry.view !== undefined);
  });
  it('seats a player once when the reply to a save is lost', async () => {
    const { code } = await split([a]);
    const real = a.store.save.bind(a.store);
    vi.spyOn(a.store, 'save').mockImplementationOnce(async (...args) => { await real(...args); return false; });
    const late = await Phone.join(a, code, 'Late');
    expect(late.token).not.toBeNull();
    expect((await state(code)).players).toHaveLength(2);
  });
});

describe('the time limit on connections', () => {
  it('asks phones to swap well before the host cuts them, while nobody is typing', async () => {
    const limit = (JSON.parse(readFileSync('vercel.json', 'utf8')) as { functions: Record<string, { maxDuration: number }> }).functions['api/server.js']!.maxDuration * 1000;
    expect(SOCKET_LIFE.hard).toBeLessThanOrEqual(limit - 30_000);
    // Longer than any stretch of typing or guessing, so the gentle moment always comes first.
    expect(SOCKET_LIFE.hard - SOCKET_LIFE.easy).toBeGreaterThan(DURATIONS.guess + DURATIONS.late + 5000);
  });
  it('sends the request once per socket', async () => {
    const short = await serve({ ...QUICK, TEST_SOCKET_LIFE: '{"easy":1,"hard":2}' });
    const { phones } = await split([short, short, short]);
    for (const p of phones) await p.until(() => p.swaps === 1, 7000);
    await new Promise((r) => setTimeout(r, 5500));
    expect(phones.map((p) => p.swaps)).toEqual([1, 1, 1]);
  }, 20_000);
});

describe('the store', () => {
  const rec = (code: string, v: number) => ({ v, state: createRoom(code, Date.now()), seats: {} });
  const later = () => Date.now() + 60_000;
  it('saves only over the version it read', async () => {
    const code = freshCode();
    expect(await a.store.save(code, 5, rec(code, 6), later())).toBe(false);
    expect(await a.store.save(code, null, rec(code, 1), later())).toBe(true);
    expect(await b.store.save(code, null, rec(code, 2), later())).toBe(false);
    const race = await Promise.all([a, b, a, b].map((s) => s.store.save(code, 1, rec(code, 2), later())));
    expect(race.filter(Boolean)).toHaveLength(1);
  });
  it('forgets a room when its time is up', async () => {
    const code = freshCode();
    await a.store.save(code, null, rec(code, 1), Date.now() + 100);
    await vi.waitFor(async () => expect(await a.store.load(code)).toBeNull());
  });
  it('counts a limit across servers and forgets the address after a minute', async () => {
    const [x, y] = [a.store.limiter('t', 3), b.store.limiter('t', 3)];
    const got = [];
    for (const l of [x, y, x, y]) got.push((await l.limit({ key: '203.0.113.1' })).success);
    expect(got).toEqual([true, true, true, false]);
    expect(await redis.pttl('limit:t:203.0.113.1')).toBeGreaterThan(50_000);
  });
});

describe('behind Vercel', () => {
  it('finds Redis under either name Upstash uses, and says what is missing', async () => {
    const noDb = (() => ({})) as unknown as Parameters<typeof connect>[1];
    for (const name of ['REDIS_URL', 'KV_URL']) {
      const { store } = connect({ TURSO_DATABASE_URL: 'https://x', [name]: redisUrl() }, noDb);
      expect(await store.load('NONE')).toBeNull();
      store.close();
    }
    expect(() => connect({ TURSO_DATABASE_URL: 'https://x' }, noDb)).toThrow('Missing REDIS_URL.');
  });
  it('uses the public address for links, cookies and limits', async () => {
    const v = await serve({}, { proxied: true });
    const headers = { Host: 'play.example', 'X-Forwarded-Proto': 'https', 'X-Forwarded-For': '203.0.113.200' };
    const { request } = await import('node:http');
    const go = (path: string, method = 'GET', extra = {}) => new Promise<{ status: number; headers: Record<string, unknown>; body: string }>((resolve, reject) => {
      const req = request(v.origin + path, { method, headers: { ...headers, ...extra } }, (res) => {
        let body = '';
        res.on('data', (d) => { body += d; }).on('end', () => resolve({ status: res.statusCode!, headers: res.headers, body }));
      });
      req.on('error', reject).end();
    });
    const home = await go('/');
    expect(home.body).toContain('<link rel="canonical" href="https://play.example/">');
    expect(home.headers['content-security-policy']).toContain('wss://play.example');
    expect(String((await go('/api/daily')).headers['set-cookie'])).toContain('; Secure');
    const made: string[] = [];
    for (let i = 0; i < 12; i++) made.push(String((await go('/rooms', 'POST', { Origin: 'https://play.example', 'X-Client-IP': `10.0.0.${i}` })).headers.location));
    expect(made.filter((l) => l.startsWith('/r/'))).toHaveLength(10);
    expect((await go('/rooms', 'POST', { Origin: 'https://play.example', 'X-Forwarded-For': '203.0.113.201' })).headers.location).toMatch(/^\/r\//);
  });
  it('runs the clean-up only for someone with the secret', async () => {
    const { env } = await testEnv();
    const { fetchApp } = await import('./harness');
    const ask = (auth: string | null, secret: string) => fetchApp(new Request('https://game.test/api/cron', { headers: auth === null ? {} : { Authorization: auth } }), { ...env, CRON_SECRET: secret });
    for (const [auth, secret] of [[null, 'x'], ['Bearer y', 'x'], ['Bearer ', ''], ['Bearer undefined', ''], [null, '']] as const) expect((await ask(auth, secret)).status).toBe(401);
    expect((await ask('Bearer x', 'x')).status).toBe(204);
  });
});
