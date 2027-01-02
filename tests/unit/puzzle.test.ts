import { describe, expect, it } from 'vitest';
import { clueText, deal, holds, makePuzzle, SIZES, solutions, THINGS, type Clue } from '../../src/shared/games/puzzle';

const rngFrom = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

/** The slow, obvious way: try every order. Kept apart from the solver, so it can catch the solver out. */
function bruteForce(size: number, clues: readonly Clue[]): number[][] {
  const out: number[][] = [];
  const go = (left: number[], order: number[]) => {
    if (!left.length) { if (clues.every((c) => holds(c, order))) out.push(order); return; }
    for (const x of left) go(left.filter((y) => y !== x), [...order, x]);
  };
  go(Array.from({ length: size }, (_, i) => i), []);
  return out;
}

describe('the solver', () => {
  it('reads each kind of clue the way a person would', () => {
    const order = [2, 0, 3, 1, 4]; // left to right
    const yes: Clue[] = [
      { kind: 'left', a: 2, b: 4 }, { kind: 'next', a: 3, b: 0 }, { kind: 'apart', a: 2, b: 3 }, { kind: 'gap', a: 0, b: 1, n: 1 },
      { kind: 'end', a: 4 }, { kind: 'notEnd', a: 3 }, { kind: 'notAt', a: 0, n: 0 }, { kind: 'at', a: 0, n: 1 }, { kind: 'between', a: 3, b: 4, c: 0 },
    ];
    const no: Clue[] = [
      { kind: 'left', a: 4, b: 2 }, { kind: 'next', a: 2, b: 3 }, { kind: 'apart', a: 0, b: 3 }, { kind: 'gap', a: 0, b: 1, n: 2 },
      { kind: 'end', a: 3 }, { kind: 'notEnd', a: 2 }, { kind: 'notAt', a: 0, n: 1 }, { kind: 'at', a: 0, n: 0 }, { kind: 'between', a: 2, b: 4, c: 0 },
    ];
    expect(yes.map((c) => holds(c, order))).toEqual(yes.map(() => true));
    expect(no.map((c) => holds(c, order))).toEqual(no.map(() => false));
  });
  it('agrees with trying every order by hand', () => {
    const rng = rngFrom(5);
    for (let i = 0; i < 150; i++) {
      const { clues, size } = makePuzzle(2 + (i % 7), 5 + (i % 3), rng);
      const some = clues.filter(() => rng() < 0.7);
      expect(solutions(size, some)).toBe(bruteForce(size, some).length);
    }
  });
});

describe.each([2, 3, 4, 5, 6, 7, 8])('1,000 puzzles for %i players', (players) => {
  it.each(SIZES)('with %i objects all have one answer, and need every player', (size) => {
    const rng = rngFrom(players * 100 + size);
    const ids = Array.from({ length: players }, (_, i) => `p${i}`);
    let most = 0;
    for (let i = 0; i < 1000; i++) {
      const p = makePuzzle(players, size, rng);
      expect(p.solution).toHaveLength(size);
      expect(p.clues.every((c) => holds(c, p.solution))).toBe(true);
      expect(solutions(size, p.clues)).toBe(1);
      const hands = deal(p.clues.length, ids, rng);
      expect(Object.values(hands).flat().sort((a, b) => a - b)).toEqual(p.clues.map((_, n) => n));
      for (const id of ids) {
        expect(hands[id]!.length).toBeGreaterThan(0);
        expect(solutions(size, p.clues.filter((_, n) => !hands[id]!.includes(n)))).toBeGreaterThan(1);
      }
      // Starting on the answer would be no puzzle.
      expect(p.board).not.toEqual(p.solution);
      expect([...p.board].sort()).toEqual([...p.solution].sort());
      expect(new Set(p.things).size).toBe(size);
      most = Math.max(most, ...Object.values(hands).map((h) => h.length));
    }
    // More than this on one phone is a wall of text.
    expect(most).toBeLessThanOrEqual(5);
  }, 120_000);
});

it('writes clues in plain words, with colour and name', () => {
  const name = (i: number) => THINGS[i]!.name;
  expect(clueText({ kind: 'left', a: 0, b: 1 }, name, 5)).toBe('Red is somewhere left of blue');
  expect(clueText({ kind: 'at', a: 0, n: 0 }, name, 5)).toBe('Red is 1st from the left');
  expect(clueText({ kind: 'gap', a: 0, b: 1, n: 1 }, name, 5)).toBe('There is exactly one thing between red and blue');
  expect(new Set(THINGS.map((t) => t.shape)).size).toBe(THINGS.length);
  expect(new Set(THINGS.map((t) => t.name)).size).toBe(THINGS.length);
});
