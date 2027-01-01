import { describe, expect, it } from 'vitest';
import type { Prompt } from '../../src/shared/prompts';
import {
  awards, guessTargets, rank, scoreBluff, scoreHide, scoreMatch, type RoundSummary,
} from '../../src/shared/scoring';

const match: Prompt = { id: 'm', mode: 'match', text: 'x' };
const hide: Prompt = {
  id: 'h', mode: 'hide', text: 'x', accepted: ['king', 'queen', 'rook', 'bishop', 'knight', 'pawn'], aliases: { castle: 'rook' },
};
const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);
const answers = (...texts: (string | null)[]) =>
  Object.fromEntries(texts.flatMap((t, i) => (t === null ? [] : [[`p${i}`, t]])));

describe('scoreMatch', () => {
  it.each([3, 4, 5, 6, 7, 8])('%i players all the same score 100 each', (n) => {
    const r = scoreMatch(ids(n), answers(...Array<string>(n).fill('Phone')), match, [], 1);
    expect(r.points).toEqual(Object.fromEntries(ids(n).map((p) => [p, 100])));
  });
  it.each([3, 4, 5, 6, 7, 8])('%i players all different score 0', (n) => {
    const words = ['cat', 'dog', 'sky', 'tea', 'sun', 'map', 'hat', 'jam'].slice(0, n);
    const r = scoreMatch(ids(n), answers(...words), match, [], 1);
    expect(Object.values(r.points)).toEqual(Array(n).fill(0));
  });
  it.each([3, 4, 5, 6, 7, 8])('%i players with one matching pair', (n) => {
    const words = ['cat', 'cats', 'sky', 'tea', 'sun', 'map', 'hat', 'jam'].slice(0, n);
    const r = scoreMatch(ids(n), answers(...words), match, [], 1);
    expect(r.points.p0).toBe(Math.round(100 / (n - 1)));
    expect(r.points.p1).toBe(Math.round(100 / (n - 1)));
    expect(r.points.p2).toBe(0);
  });
  it('counts blank players in n but gives them 0', () => {
    const r = scoreMatch(ids(4), answers('cat', 'cat', '  ', null), match, [], 1);
    expect(r.points).toEqual({ p0: 33, p1: 33, p2: 0, p3: 0 });
    expect(r.noAnswer).toEqual(['p2', 'p3']);
  });
  it('orders groups smallest first', () => {
    const r = scoreMatch(ids(6), answers('a1', 'b1', 'b1', 'c1', 'c1', 'c1'), match, [], 1);
    expect(r.groups.map((g) => g.members.length)).toEqual([1, 2, 3]);
  });
  it('merges, chains merges, and undoes them', () => {
    const a = answers('sofa', 'couch', 'settee', 'lamp');
    expect(scoreMatch(ids(4), a, match, [], 1).points.p0).toBe(0);
    const one = scoreMatch(ids(4), a, match, [['p0', 'p1']], 1);
    expect(one.points).toEqual({ p0: 33, p1: 33, p2: 0, p3: 0 });
    const two = scoreMatch(ids(4), a, match, [['p0', 'p1'], ['p2', 'p1']], 1);
    expect(two.points).toEqual({ p0: 67, p1: 67, p2: 67, p3: 0 });
    expect(scoreMatch(ids(4), a, match, [['p0', 'p1']], 1)).toEqual(one);
  });
  it('doubles', () => {
    expect(scoreMatch(ids(3), answers('a1', 'a1', 'b1'), match, [], 2).points).toEqual({ p0: 100, p1: 100, p2: 0 });
  });
});

describe('invisible answers', () => {
  it('count as no answer', () => {
    expect(scoreMatch(ids(3), answers('\u200B', '\u200B', 'cat'), match, [], 1).noAnswer).toEqual(['p0', 'p1']);
  });
});

describe('scoreHide', () => {
  it('pays 100 for valid and unique only', () => {
    const r = scoreHide(ids(6), answers('king', 'rook', 'Castle', 'dragon', 'queeen', null), hide, 1);
    expect(r.points).toEqual({ p0: 100, p1: 0, p2: 0, p3: 0, p4: 100, p5: 0 });
    expect(Object.fromEntries(r.cards.map((c) => [c.playerId, c.status]))).toEqual({
      p0: 'safe', p1: 'crash', p2: 'crash', p3: 'invalid', p4: 'safe',
    });
  });
  it('does not treat two identical invalid answers as a crash', () => {
    const r = scoreHide(ids(3), answers('dragon', 'dragon', 'king'), hide, 1);
    expect(r.cards.filter((c) => c.status === 'invalid')).toHaveLength(2);
  });
  it.each([3, 4, 5, 6, 7, 8])('%i players all crashing score 0', (n) => {
    const r = scoreHide(ids(n), answers(...Array<string>(n).fill('king')), hide, 1);
    expect(Object.values(r.points)).toEqual(Array(n).fill(0));
  });
  it('doubles', () => expect(scoreHide(ids(3), answers('king'), hide, 2).points.p0).toBe(200));
});

describe('guessTargets', () => {
  it.each([3, 4, 5, 6, 7, 8])('%i players get equal guesses and equal chances to fool', (n) => {
    const circle = ids(n);
    const seen: Record<string, number> = {};
    for (const p of circle) {
      const t = guessTargets(circle, p);
      expect(t).toHaveLength(Math.min(3, n - 1));
      expect(t).not.toContain(p);
      expect(new Set(t).size).toBe(t.length);
      for (const x of t) seen[x] = (seen[x] ?? 0) + 1;
    }
    expect(Object.values(seen)).toEqual(Array(n).fill(Math.min(3, n - 1)));
  });
  it('gives nothing to someone outside the circle', () => expect(guessTargets(ids(3), 'zz')).toEqual([]));
});

describe('scoreBluff', () => {
  const three = answers('one', 'two', 'three');
  it('pays 50 per right guess and 50 per player fooled', () => {
    // circle p0>p1>p2: p0 guesses p1,p2; p1 guesses p2,p0; p2 guesses p0,p1
    const r = scoreBluff(ids(3), three, ids(3), {
      p0: { 0: 'p1', 1: 'p2' }, p1: { 0: 'p0', 1: 'p2' }, p2: { 0: 'p0', 1: 'p0' },
    }, 1);
    expect(r.skipped).toBe(false);
    expect(r.points).toEqual({ p0: 100 + 50, p1: 50, p2: 50 + 50 });
    expect(r.fooled).toEqual({ p0: 1, p1: 1, p2: 1 });
  });
  it('skipped guesses score nothing and fool nobody', () => {
    const r = scoreBluff(ids(3), three, ids(3), { p0: { 0: 'p2' } }, 1);
    expect(r.points).toEqual({ p0: 0, p1: 50, p2: 0 });
  });
  it.each([3, 4, 5, 6, 7, 8])('%i players all guessing right', (n) => {
    const a = answers(...['aa', 'bb', 'cc', 'dd', 'ee', 'ff', 'gg', 'hh'].slice(0, n));
    const g = Object.fromEntries(ids(n).map((p) => [p, { ...guessTargets(ids(n), p) }]));
    const r = scoreBluff(ids(n), a, ids(n), g, 1);
    expect(Object.values(r.points)).toEqual(Array(n).fill(50 * Math.min(3, n - 1)));
  });
  it('skips scoring when fewer than 3 answered', () => {
    const r = scoreBluff(ids(4), answers('one', 'two'), ['p0', 'p1'], { p0: { 0: 'p1' } }, 2);
    expect(r.skipped).toBe(true);
    expect(Object.values(r.points)).toEqual([0, 0, 0, 0]);
    expect(r.items.map((i) => i.text).sort()).toEqual(['one', 'two']);
  });
  it('ignores a guess naming yourself or a stranger, even if you wrote the same thing', () => {
    const r = scoreBluff(ids(3), answers('nap', 'nap', 'run'), ids(3), { p0: { 0: 'p0', 1: 'zz' } }, 1);
    expect(r.points).toEqual({ p0: 0, p1: 0, p2: 0 });
  });
  it('accepts either author when two people wrote the same thing', () => {
    const r = scoreBluff(ids(3), answers('Nap', 'nap!', 'run'), ids(3), { p2: { 0: 'p1', 1: 'p0' } }, 1);
    expect(r.points).toEqual({ p0: 0, p1: 0, p2: 100 });
  });
  it('doubles', () => {
    const r = scoreBluff(ids(3), three, ids(3), { p0: { 0: 'p1', 1: 'p1' } }, 2);
    expect(r.points).toEqual({ p0: 100, p1: 0, p2: 100 });
  });
});

describe('rank', () => {
  it('shares a rank on ties and skips the next one', () => {
    expect(rank({ a: 50, b: 90, c: 50, d: 10 })).toEqual([
      { id: 'b', score: 90, rank: 1 }, { id: 'a', score: 50, rank: 2 }, { id: 'c', score: 50, rank: 2 }, { id: 'd', score: 10, rank: 4 },
    ]);
  });
  it('handles everyone tied', () => expect(rank({ a: 0, b: 0, c: 0 }).map((r) => r.rank)).toEqual([1, 1, 1]));
});

describe('awards', () => {
  const m = (...t: (string | null)[]): RoundSummary => scoreMatch(ids(t.length), answers(...t), match, [], 1);
  it('finds the most in sync pair, the lone wolf and the best bluffer', () => {
    const bluff = scoreBluff(ids(4), answers('aa', 'bb', 'cc', 'dd'), ids(4), { p0: { 0: 'p2' }, p3: { 1: 'p2' } }, 1);
    const got = awards([m('cat', 'cat', 'dog', 'dog'), m('tea', 'tea', 'tea', 'pie'), m('sky', 'sky', 'sea', 'mud'), bluff]);
    expect(got).toContainEqual({ kind: 'inSync', players: ['p0', 'p1'], value: 3 });
    expect(got).toContainEqual({ kind: 'hardToRead', players: ['p1'], value: 2 });
    expect(got).toContainEqual({ kind: 'loneWolf', players: ['p3'], value: 1 });
  });
  it('gives nothing without enough data', () => {
    expect(awards([])).toEqual([]);
    expect(awards([m('cat', 'cat', 'dog')])).toEqual([]);
  });
  it('lets three people who all matched each other share the in sync award', () => {
    const got = awards([m('cat', 'cat', 'cat', 'dog', 'sky'), m('tea', 'tea', 'tea', 'pie', 'jam')]);
    expect(got).toContainEqual({ kind: 'inSync', players: ['p0', 'p1', 'p2'], value: 2 });
    expect(got).toContainEqual({ kind: 'loneWolf', players: ['p3', 'p4'], value: 0 });
  });
  it('skips in sync when the tie is between separate pairs, or is everyone', () => {
    const split = awards([m('cat', 'cat', 'dog', 'dog'), m('tea', 'tea', 'pie', 'pie')]);
    expect(split.some((a) => a.kind === 'inSync')).toBe(false);
    const all = awards([m('cat', 'cat', 'cat'), m('tea', 'tea', 'tea')]);
    expect(all.some((a) => a.kind === 'inSync')).toBe(false);
  });
  it('gives no lone wolf when everyone matched equally', () => {
    expect(awards([m('a1', 'a1', 'a1'), m('b1', 'b1', 'b1')]).some((a) => a.kind === 'loneWolf')).toBe(false);
  });
});
