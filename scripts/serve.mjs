// Runs the built app on this computer, with its own Redis. Usage: serve.mjs <port> [flags]
//   --dev        for playing: keeps its database in .data, and phones on the same wifi can join
//   --ads        switches ads on, with made-up ids
//   --real-time  keeps the real timers
// Without --dev it is a test server: test hooks on, an empty throwaway database, and two copies of
// the app taking turns. Phones in one room land on different copies, as they will on Vercel.
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { connect, createServer } from 'node:net';
import { networkInterfaces, tmpdir } from 'node:os';
import { join } from 'node:path';
import { Redis } from 'ioredis';
import { RedisMemoryServer } from 'redis-memory-server';
import { startLocal } from '../dist/server/local.js';
import { migrate } from './migrate.mjs';

const port = Number(process.argv[2]);
const has = (flag) => process.argv.includes(flag);
const dev = has('--dev');
const dir = dev ? '.data' : mkdtempSync(join(tmpdir(), 'sameish-'));
mkdirSync(dir, { recursive: true });
const redis = new RedisMemoryServer();
const vars = {
  TURSO_DATABASE_URL: `file:${join(dir, 'game.db')}`,
  REDIS_URL: `redis://127.0.0.1:${await redis.getPort()}`,
};
if (!dev) {
  vars.TEST_HOOKS = '1';
  if (!has('--real-time')) {
    vars.TEST_DURATIONS = JSON.stringify({ modeCard: 700, scores: 900, handover: 2000, blink: 1500, countdown: 500, acting: 7000, copyClues: 3000, deepLevel: 1200, bonusReveal: 6000 });
  }
  if (process.env.SOCKET_LIFE) vars.TEST_SOCKET_LIFE = process.env.SOCKET_LIFE;
}
if (has('--ads')) {
  Object.assign(vars, {
    ADS_ENABLED: 'true', ADSENSE_CLIENT: 'ca-pub-0000000000000000',
    ADSENSE_SLOT_RESULTS: '1000000001', ADSENSE_SLOT_ARCHIVE: '1000000002', ADSENSE_SLOT_HOME: '1000000003',
  });
}
await migrate(vars.TURSO_DATABASE_URL);

const apps = Array.from({ length: dev ? 1 : 2 }, () => startLocal(vars));
const stops = [];
if (dev) {
  await new Promise((resolve) => apps[0].server.listen(port, '0.0.0.0', resolve));
  const lan = Object.values(networkInterfaces()).flat().filter((a) => a.family === 'IPv4' && !a.internal);
  console.log(`\nPlay at http://localhost:${port}`);
  for (const a of lan) console.log(`Phones on this wifi: http://${a.address}:${port}`);
} else {
  const ports = await Promise.all(apps.map((a) => new Promise((resolve) => {
    a.server.listen(0, '127.0.0.1', () => resolve(a.server.address().port));
  })));
  let turn = 0;
  const open = new Set();
  const front = createServer((from) => {
    const to = connect(ports[turn++ % ports.length], '127.0.0.1');
    for (const s of [from, to]) {
      open.add(s);
      s.on('error', () => { from.destroy(); to.destroy(); });
      s.on('close', () => { open.delete(s); from.destroy(); to.destroy(); });
    }
    from.pipe(to).pipe(from);
  });
  await new Promise((resolve) => front.listen(port, resolve));
  stops.push(() => { front.close(); for (const s of open) s.destroy(); });
}

/** How many commands the run cost, counting those inside scripts. Upstash's free plan has a monthly limit. */
async function countRedis() {
  const db = new Redis(vars.REDIS_URL);
  const stats = [...(await db.info('commandstats')).matchAll(/cmdstat_([\w|]+):calls=(\d+)/g)].map(([, name, n]) => [name, Number(n)]);
  db.disconnect();
  const sum = (list) => list.reduce((t, [, n]) => t + n, 0);
  const sent = stats.filter(([name]) => ['eval', 'hget', 'subscribe', 'unsubscribe', 'hdel'].includes(name));
  console.log(`redis commands: ${sum(stats)} in all`, Object.fromEntries(stats), `direct at most ${sum(sent)}`);
}

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  if (process.env.COUNT_REDIS) await countRedis();
  for (const s of stops) s();
  for (const a of apps) a.stop();
  await redis.stop();
  if (!dev) rmSync(dir, { recursive: true, force: true });
  process.exit(0);
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
