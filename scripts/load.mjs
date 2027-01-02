// Plays 50 whole games at once against a local test server. Usage: npm run load [-- rooms players]
// The test server turns off per-address limits, because every player here shares one address.
import { spawn } from 'node:child_process';

const ROOMS = Number(process.argv[2] ?? 50);
const PLAYERS = Number(process.argv[3] ?? 5);
const PORT = 8798;
const BASE = `http://localhost:${PORT}`;
const server = spawn('node', ['scripts/serve.mjs', String(PORT)], { stdio: 'inherit', env: { ...process.env, COUNT_REDIS: '1' } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const problems = [];
const waits = [];

async function up() {
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(BASE)).ok) return; } catch { /* not yet */ }
    await sleep(300);
  }
  throw new Error('server did not start');
}

class Player {
  view = null;
  constructor(code, name) {
    this.name = name;
    this.done = new Promise((resolve) => { this.finish = resolve; });
    this.joined = new Promise((resolve) => { this.seated = resolve; });
    this.ws = new WebSocket(`ws://localhost:${PORT}/api/rooms/${code}/ws`, { headers: { Origin: BASE } });
    this.ws.onopen = () => {
      this.send({ type: 'hello', token: null });
      // Real phones do this too. The server lets go of anyone silent for 20s.
      this.beat = setInterval(() => this.ws.send('ping'), 5000);
    };
    this.ws.onmessage = (e) => { if (e.data !== 'pong') this.hear(JSON.parse(e.data)); };
    this.ws.onclose = (e) => {
      clearInterval(this.beat);
      if (!this.over) { problems.push(`${code} ${name} closed ${e.code}`); this.finish(); this.seated(); } };
  }
  send(m) { this.sent = performance.now(); this.ws.send(JSON.stringify(m)); }
  hear(m) {
    if (m.type === 'needJoin') return this.send({ type: 'join', name: this.name, returning: false });
    if (m.type === 'error') return problems.push(`${this.name}: ${m.error}`);
    if (m.type !== 'view') return;
    if (this.sent) { waits.push(performance.now() - this.sent); this.sent = 0; }
    this.view = m.view;
    this.seated();
    const { phase, round, you, hostId } = m.view;
    const step = `${phase}-${round?.index}`;
    if (phase === 'final') { this.finish(); return; }
    if (step === this.step) return;
    this.step = step;
    if (phase === 'answering') setTimeout(() => this.send({ type: 'answer', round: round.index, text: ['king', 'june', 'phone', 'leo'][Math.floor(Math.random() * 4)] }), Math.random() * 1500);
    if (phase === 'guessing') round.guessItems.forEach((g, i) => setTimeout(() => this.send({ type: 'guess', round: round.index, slot: g.slot, playerId: round.participants.find((p) => p !== you) }), 200 + i * 300));
    if (phase === 'reveal' && hostId === you) setTimeout(() => this.send({ type: 'next', round: round.index }), 1000);
  }
}

let failed = true;
try {
  await up();
  const began = performance.now();
  const rooms = await Promise.all(Array.from({ length: ROOMS }, async () => {
    const res = await fetch(`${BASE}/rooms`, { method: 'POST', headers: { Origin: BASE }, redirect: 'manual' });
    const code = res.headers.get('location').slice(3);
    const players = [new Player(code, 'P0')];
    await players[0].joined;
    for (let i = 1; i < PLAYERS; i++) players.push(new Player(code, `P${i}`));
    await Promise.all(players.map((p) => p.joined));
    return players;
  }));
  console.log(`${ROOMS} rooms, ${ROOMS * PLAYERS} players connected in ${Math.round(performance.now() - began)}ms`);
  for (const players of rooms) players[0].send({ type: 'start' });
  const late = sleep(240_000).then(() => 'timeout');
  if ((await Promise.race([Promise.all(rooms.flat().map((p) => p.done)), late])) === 'timeout') problems.push('timed out');
  const finished = rooms.filter((r) => r.every((p) => p.view?.phase === 'final')).length;
  const agree = rooms.filter((r) => new Set(r.map((p) => JSON.stringify(p.view?.final?.ranking ?? null))).size === 1 && r[0].view?.final).length;
  for (const p of rooms.flat()) { p.over = true; p.ws.close(); }
  waits.sort((a, b) => a - b);
  const at = (q) => Math.round(waits[Math.floor(waits.length * q)]);
  console.log(`finished ${finished}/${ROOMS}, same ranking on every phone ${agree}/${ROOMS}, in ${Math.round((performance.now() - began) / 1000)}s`);
  console.log(`action to updated screen: median ${at(0.5)}ms, 95% ${at(0.95)}ms, worst ${Math.round(waits.at(-1))}ms over ${waits.length} actions`);
  console.log(`problems: ${problems.length}`, problems.slice(0, 5));
  failed = finished !== ROOMS || agree !== ROOMS || problems.length > 0;
} catch (e) {
  console.error(e);
}
server.kill('SIGTERM');
await new Promise((r) => server.on('exit', r));
process.exit(failed ? 1 : 0);
