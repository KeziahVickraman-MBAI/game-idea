// Thousands of random taps, naps, leaves and joins through whole nights, checking every phone after each one.
import { expect, it } from 'vitest';
import { parseMessage, type Intent } from '../../src/shared/protocol';
import { createRoom, DURATIONS, nextWake, endOfLife } from '../../src/shared/room';
import { inGame } from '../../src/shared/games/index';
import { CONTENT, type Content } from '../../src/shared/prompts';
import { Sim } from './sim';
const bank =  { ...CONTENT, charades: Array.from({ length: 400 }, (_, i) => ({ id: 'w' + i, pack: 'animals', text: `WORD${i}#` })), deep: Array.from({ length: 300 }, (_, i) => ({ id: 'q' + i, level: 1 + i % 3, text: `QUES${i}#` })) } as Content;
const HOSTONLY = ['set', 'lineup', 'start', 'night.next', 'night.skip', 'night.end', 'lobby', 'stop', 'kick', 'end', 'next', 'merge', 'undo', 'crack.next', 'deep.skip'];
const cov: Record<string, number> = {}; const fails: Record<string, { n: number; first: string }> = {};
function run(seed: number, size: number) {
  const s = new Sim(0, seed * 7919 + 13); s.bank = bank;
  let x = seed * 48271 + 11; const R = () => (x = (x * 16807) % 2147483647) / 2147483647; const r = (n: number) => Math.floor(R() * n); const P = <T,>(a: readonly T[]): T => a[r(a.length)]!;
  s.state = createRoom('BCDF', s.now, { night: true });
  let nid = 0, mark = 0; const ids: string[] = []; const trace: string[] = []; const notes = new Map<string, string>();
  const fail = (k: string) => { (fails[k] ??= { n: 0, first: `seed ${seed} size ${size} phase ${s.phase}: ${trace.slice(-8).join(' | ')}` }).n++; };
  const join = () => { const id = 'p' + nid++; if (!s.join(id, 'N' + id)) ids.push(id); };
  for (let i = 0; i < size; i++) join();
  s.do('p0', { type: 'set', group: P(['friends', 'close', 'couple', 'new']), mood: P(['loud', 'clever', 'deep', 'surprise']), minutes: P([15, 30, 45]) } as Intent);
  if (R() < .7) s.do('p0', { type: 'lineup', slots: Array.from({ length: 6 }, () => P(['deep', 'charades', 'crackit', 'sameish', 'deep'])) } as Intent);
  const check = () => {
    const st = s.state; cov[st.phase] = (cov[st.phase] ?? 0) + 1;
    const on = st.players.filter((p) => p.connected && !p.left);
    const h = st.players.find((p) => p.id === st.hostId);
    if (on.length && (!h || h.left)) fail('host absent');
    if (on.length && h && !h.connected && s.now > h.disconnectedAt + 10_000) fail('host offline too long');
    const raw = JSON.stringify(st);
    for (const [m, by] of notes) {
      const kept = st.notes?.some((n) => n.text === m);
      if (raw.includes(m) && !kept && st.phase !== 'bonusReveal') fail('note text lingers');
      if (raw.includes(m) && (['recap', 'lobby'].includes(st.phase) || !st.players.some((p) => p.id === by))) fail('note after end/leave');
      if (raw.includes(m) && endOfLife(st, DURATIONS) - st.lastActivity > DURATIONS.expirePrivate) fail('note text in record with 24h life, ' + st.phase);
    }
    for (const p of st.players.filter((p) => !p.left)) {
      const v = s.view(p.id); const j = JSON.stringify(v);
      if (/token/.test(j)) fail('token');
      const c = st.charades;
      if (c && st.phase === 'acting' && c.order[0] !== p.id && j.includes('WORD')) fail('word leak');
      if (c && ['ready', 'countdown'].includes(st.phase) && j.includes('WORD')) fail('word early');
      if (st.deep && st.phase === 'deepAsk' && st.deep.order[0] !== p.id && /QUES/.test(j)) fail('question leak');
      if (!st.deep && /QUES/.test(j)) fail('question outside');
      if (['deepAsk', 'deepGuess', 'deepTalk', 'deepVote', 'deepLevel'].includes(st.phase)) for (const g of j.match(/GUESS\d+_p\d+/g) ?? []) if (!g.endsWith('_' + p.id)) fail('guess leak');
      if (st.phase !== 'deepShow' && /GUESS/.test(raw) && !['deepGuess', 'deepTalk'].includes(st.phase)) fail('guess lingers');
      if (v.crack?.clues) { const mine = st.crack!.hands[p.id] ?? []; if (v.crack.clues.length !== mine.length) fail('clue leak'); }
      for (const [m, by] of notes) if (j.includes(m) && by !== p.id && !['bonus', 'bonusReveal'].includes(st.phase)) fail('note leak');
      if (st.phase === 'bonus' && v.bonus && ('answer' in v.bonus || 'picks' in v.bonus)) fail('bonus answer');
      if (st.phase === 'answering') for (const a of j.match(/ANS\d+_p\d+/g) ?? []) if (!a.endsWith('_' + p.id)) fail('answer leak');
      // dangling ids a phone could look up
      const known = new Set(v.players.map((q) => q.id));
      for (const t of v.charades?.teams ?? []) if (t.players.some((q) => !known.has(q))) fail('teams lists unknown id');
      if (v.charades && v.charades.performer && !known.has(v.charades.performer)) fail('performer unknown');
      if (v.charades?.turns?.some((t) => !known.has(t.player))) fail('turns unknown');
      if (v.crack?.moved && !known.has(v.crack.moved.by)) fail('moved.by unknown');
      if (v.deep?.spotlight && !known.has(v.deep.spotlight)) fail('spotlight unknown');
      if (v.deep && !v.deep.spotlight && !['deepVote', 'deepLevel'].includes(st.phase)) fail('no spotlight');
    }
    if (st.phase === 'cracking' && !st.paused && st.crack) {
      for (let n = 0; n < st.crack.puzzle.clues.length; n++) {
        const holders = st.players.filter((p) => !p.left && st.crack!.hands[p.id]?.includes(n));
        if (!holders.length) fail('clue lost');
        else if (!holders.some((p) => p.connected || s.now < p.disconnectedAt + 15_000)) fail('clue held only by phones away >15s');
      }
    }
    if (on.length && inGame(st) && !st.paused && st.phase.startsWith('deep') === false && nextWake(st, DURATIONS, s.now) >= endOfLife(st, DURATIONS) && st.phase !== 'ready' && st.phase !== 'bridge') fail('no timer ' + st.phase);
  };
  const act = (id: string): Intent | null => {
    const v = s.view(id); const step = v.step - (R() < .08 ? 1 : 0); const host = v.hostId === id;
    const q = R();
    if (q < .004) return { type: 'leave' };
    if (q < .01) return { type: 'stop' };
    if (q < .02) return { type: 'kick', playerId: P(ids) };
    if (q < .03 && v.notes.length) return { type: 'note.forget', note: P(v.notes).id };
    if (q < .06) return P([{ type: 'start', step }, { type: 'night.next', step }, { type: 'night.skip', step }, { type: 'end' }, { type: 'lobby' }, { type: 'set', teams: R() < .5, style: 'headsup' }, { type: 'deep.skip', step }, { type: 'charades.skip', step }, { type: 'deep.done', step }, { type: 'deep.show', step }, { type: 'deep.vote', step, yes: true }, { type: 'bonus.pick', step, player: P(ids) }, { type: 'crack.ready', step, board: 0, on: true }, { type: 'crack.check', step, board: v.crack?.version ?? 0 }] as Intent[]);
    switch (v.phase) {
      case 'lobby': return host ? { type: 'start', step } : null;
      case 'bridge': return host ? (R() < .9 ? { type: 'start', step } : { type: 'night.skip', step }) : null;
      case 'final': case 'bonusReveal': return host ? { type: 'night.next', step } : null;
      case 'bonus': return { type: 'bonus.pick', step, player: P(v.bonus!.options) };
      case 'recap': return host && R() < .3 ? { type: 'lobby' } : null;
      case 'answering': return { type: 'answer', round: v.round!.index, text: R() < .5 ? 'tea' : `ANS${mark++}_${id}` };
      case 'guessing': return v.round!.guessItems?.length ? { type: 'guess', round: v.round!.index, slot: r(3), playerId: P(ids) } : null;
      case 'reveal': return host ? { type: 'next', round: v.round!.index } : null;
      case 'ready': return v.charades!.performer === id ? { type: R() < .9 ? 'charades.begin' : 'charades.skip', step } : null;
      case 'acting': return v.charades!.card === undefined ? { type: 'charades.mark', step, card: 0, got: true } : { type: 'charades.mark', step, card: v.charades!.card, got: R() < .6 };
      case 'turnOver': return R() < .5 ? { type: 'charades.fix', step, card: r(3), got: R() < .5 } : { type: 'charades.next', step };
      case 'cracking': return R() < .4 ? { type: 'crack.move', step, thing: P(v.crack!.board), to: r(7) } : { type: 'crack.ready', step, board: v.crack!.version, on: R() < .95 };
      case 'cracked': return { type: 'crack.next', step };
      case 'deepAsk': return v.deep!.card === undefined ? null : { type: P(['deep.answer', 'deep.answer', 'deep.answer', 'deep.swap', 'deep.pass'] as const), step, card: v.deep!.card };
      case 'deepGuess': return v.deep!.spotlight === id ? (R() < .1 ? { type: 'deep.talk', step } : null) : { type: 'deep.guess', step, text: `GUESS${mark++}_${id}` };
      case 'deepTalk': case 'deepShow': { if (v.deep!.spotlight !== id) return null; if (v.phase === 'deepTalk' && v.deep!.guessing && R() < .6) return { type: 'deep.show', step }; const k = `NOTE${mark++}_`; if (v.deep!.canKeep && R() < .6) { notes.set(k, id); return { type: 'deep.done', step, keep: k }; } return { type: 'deep.done', step }; }
      case 'deepVote': return { type: 'deep.vote', step, yes: R() < .9 };
      default: return null;
    }
  };
  try {
    for (let k = 0; k < 700; k++) {
      const seated = s.state.players.filter((p) => !p.left); const q = R();
      if (q < .012 || seated.length < 2) { if (ids.length < 40) { trace.push('join'); join(); } }
      else if (q < .03) { const p = P(seated); trace.push('drop ' + p.id); s.drop(p.id); }
      else if (q < .07) { const p = P(seated); if (!p.connected) { trace.push('conn ' + p.id); s.connect(p.id); } }
      else if (q < .25) { const ms = P([100, 1000, 3000, 6000, 16000, 46000]); trace.push('wait ' + ms); s.wait(ms); }
      else if (q < .26) { s.now -= 800; s.send({ type: 'tick' }); s.now += 800; }
      else {
        const p = P(seated); if (!p.connected) continue; const i = act(p.id); if (!i) continue;
        if (!parseMessage(JSON.stringify(i))) continue;
        const was = s.state.hostId, before = s.state;
        const e = s.do(p.id, i); trace.push(`${p.id} ${JSON.stringify(i)}=${e ?? 'ok'}`);
        // The one exception: anyone may move on when it is the host who is being waited for.
        const hostAwaited = i.type === 'deep.skip' && before.deep?.order[0] === was;
        if (!e && HOSTONLY.includes(i.type) && was !== p.id && !hostAwaited) fail('nonhost did ' + i.type);
        // ... and then only after a wait, while the host's phone is still on.
        if (!e && (hostAwaited || (i.type === 'charades.skip' && before.charades!.order[0] === was)) && was !== p.id) {
          cov['guest moved on'] = (cov['guest moved on'] ?? 0) + 1;
          if (!before.players.find((q) => q.id === was)!.connected || s.now < before.startedAt + (i.type === 'charades.skip' ? 15_000 : before.phase === 'deepAsk' ? 60_000 : 300_000)) fail('guest rushed the host: ' + i.type);
        }
        if (!e && i.type === 'crack.check' && was !== p.id && (before.crack!.ready.includes(was!) || before.crack!.ready.length * 2 <= before.players.filter((q) => !q.left).length)) fail('guests checked without most people');
        if (!e && i.type === 'charades.skip' && ![was, before.charades!.order[0]].includes(p.id) && before.charades!.order[0] !== was) fail('nonhost skipped a turn');
        if (e && before !== s.state) fail('error changed state');
        if (!e) cov['ok:' + i.type] = (cov['ok:' + i.type] ?? 0) + 1;
        if (R() < .1) { check(); const ph = s.phase; const e2 = s.do(p.id, i); if (!e2 && ph !== s.phase) fail(`double ${i.type} moved ${before.phase}->${ph}->${s.phase}`); }
      }
      check();
    }
  } catch (e) { fail('THROW ' + (e as Error).stack!.split('\n').slice(0, 3).join(' ')); }
}
it.each([2, 3, 5, 8])('survives random nights starting with %i people', (n) => {
  const runs = Number(process.env.FUZZ ?? 12);
  for (let i = 1; i <= runs; i++) run(i * 10 + n, n);
  expect(fails).toEqual({});
}, 900_000);
it('got everywhere', () => {
  if (process.env.FUZZ) process.stdout.write(`${JSON.stringify(cov)}\n`);
  for (const phase of ['bridge', 'bonus', 'bonusReveal', 'recap', 'acting', 'cracking', 'deepShow', 'deepVote', 'guessing']) expect(cov[phase], phase).toBeGreaterThan(0);
});
