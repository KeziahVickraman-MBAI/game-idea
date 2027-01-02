import { describe, expect, it, vi } from 'vitest';
import { DURATIONS } from '../../src/shared/room';
import { SOCKET_LIFE } from '../../src/server/rooms';
import { Phone, serve, type Running } from './harness';

// The new games, with phones in one room on two servers that share only Redis.
const QUICK = { TEST_HOOKS: '1', TEST_DURATIONS: JSON.stringify({ modeCard: 150, countdown: 100, acting: 1200, turnOver: 400, handover: 1000, blink: 300, bonus: 700, bonusReveal: 300 }) };
const a = await serve(QUICK);
const b = await serve(QUICK);

let n = 0;
const freshCode = () => `X${'BCDFGHJK'[n % 8]}${'LMNPQRST'[Math.floor(n++ / 8)]}V`;
async function play(game: 'charades' | 'crackit', at: Running[]): Promise<{ code: string; phones: Phone[] }> {
  const code = freshCode();
  expect(await at[0]!.env.ROOMS.create(code)).toBe(true);
  const phones: Phone[] = [];
  for (const [i, server] of at.entries()) phones.push(await Phone.join(server, code, `P${i}`));
  phones[0]!.send({ type: 'set', game });
  phones[0]!.send({ type: 'start' });
  return { code, phones };
}
const all = (phones: Phone[], check: (p: Phone) => boolean) => Promise.all(phones.map((p) => p.until(() => check(p), 4000)));
const state = async (code: string) => (await a.store.load(code))!.state;

describe('crack it on two servers', () => {
  it('keeps every move when several people move at the same instant', async () => {
    const { code, phones } = await play('crackit', [a, b, a, b]);
    await all(phones, (p) => p.view!.phase === 'cracking');
    const { step, crack } = phones[0]!.view!;
    const { version, board } = crack!;
    // Three laps of everyone moving at once. None may be lost, and no thing may vanish or double.
    for (let lap = 1; lap <= 3; lap++) {
      for (const [i, p] of phones.entries()) {
        const now = p.view!.crack!.board;
        p.send({ type: 'crack.move', step, thing: board[i]!, to: (now.indexOf(board[i]!) + 2) % board.length });
      }
      await vi.waitFor(async () => expect((await state(code)).crack!.version).toBeGreaterThanOrEqual(version + lap * 3), { timeout: 4000, interval: 30 });
      await new Promise((r) => setTimeout(r, 150));
    }
    const end = (await state(code)).crack!;
    await all(phones, (p) => p.view!.crack!.version === end.version);
    for (const p of phones) expect(p.view!.crack!.board).toEqual(end.board);
    expect([...end.board].sort()).toEqual([...board].sort());
    expect(phones.flatMap((p) => p.errors)).toEqual([]);
  }, 20_000);

  it('gives up the seat and the clues of someone who leaves, even as their phone hangs up', async () => {
    for (let i = 0; i < 8; i++) {
      const { code, phones } = await play('crackit', [a, b, a]);
      await all(phones, (p) => p.view!.phase === 'cracking');
      const { you } = phones[2]!.view!;
      phones[2]!.send({ type: 'leave' });
      phones[2]!.ws.close();
      await vi.waitFor(async () => expect((await state(code)).players.map((p) => p.id)).not.toContain(you), { timeout: 2000, interval: 20 });
      const { crack } = await state(code);
      expect(new Set(Object.values(crack!.hands).flat()).size).toBe(crack!.puzzle.clues.length);
    }
  }, 30_000);
});

describe('charades on two servers', () => {
  it('runs the clock, and sends the word to one phone only', async () => {
    const { phones } = await play('charades', [a, b, a]);
    await all(phones, (p) => p.view!.phase === 'ready');
    const up = phones.find((p) => p.view!.charades!.performer === p.view!.you)!;
    up.send({ type: 'charades.begin', step: up.view!.step });
    await all(phones, (p) => p.view!.phase === 'acting');
    const { word } = up.view!.charades!;
    expect(word).toBeTruthy();
    for (const p of phones) if (p !== up) expect(JSON.stringify(p.messages)).not.toContain(word);
    await all(phones, (p) => p.view!.phase === 'turnOver');
  }, 20_000);
});

it('has no stretch where a phone is busy for longer than a connection swap can wait', () => {
  const d = DURATIONS;
  const longest = Math.max(d.guess + d.late, d.bluffAnswer + d.late, d.countdown + d.acting + d.late);
  expect(SOCKET_LIFE.hard - SOCKET_LIFE.easy).toBeGreaterThan(longest + 5000);
});

describe('a night on two servers', () => {
  it('moves on from a bonus question by itself when phones sleep, and keeps the words to one phone', async () => {
    const code = freshCode();
    expect(await a.env.ROOMS.create(code, { night: true })).toBe(true);
    const phones: Phone[] = [];
    for (const [i, server] of [a, b, a].entries()) phones.push(await Phone.join(server, code, `P${i}`));
    const host = phones[0]!;
    host.send({ type: 'set', group: 'close', mood: 'loud', minutes: 30 });
    await all(phones, (p) => p.view!.night!.lineup.length > 0);
    host.send({ type: 'lineup', slots: ['deep', 'charades'] });
    host.send({ type: 'start' });
    await all(phones, (p) => p.view!.phase === 'bridge');
    host.send({ type: 'start' });
    await all(phones, (p) => p.view!.phase === 'deepAsk');
    const speaker = phones.find((p) => p.view!.deep!.card !== undefined)!;
    speaker.send({ type: 'deep.answer', step: speaker.view!.step, card: speaker.view!.deep!.card! });
    await all(phones, (p) => p.view!.phase === 'deepGuess');
    speaker.send({ type: 'deep.talk', step: speaker.view!.step });
    await all(phones, (p) => p.view!.phase === 'deepTalk');
    speaker.send({ type: 'deep.done', step: speaker.view!.step, keep: 'zqshed' });
    await speaker.until(() => speaker.view!.notes.length === 1, 4000);
    host.send({ type: 'stop' });
    await all(phones, (p) => p.view!.phase === 'final');
    for (const p of phones) expect(JSON.stringify(p.view).includes('zqshed'), 'only on its own phone').toBe(p === speaker);
    host.send({ type: 'night.next', step: host.view!.step });
    await all(phones, (p) => p.view!.phase === 'bonus');
    phones.find((p) => p !== host)!.ws.close();
    // Nobody picks. Its time runs out, the answer shows, and then the bridge waits for the host.
    await host.until(() => host.view!.phase === 'bridge', 6000);
    expect(JSON.stringify(await state(code))).not.toContain('zqshed');
  });
});
