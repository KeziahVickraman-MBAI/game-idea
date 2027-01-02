import { shuffle } from '../state';

/** Each thing has its own colour, shape and name, so no clue depends on seeing colour. */
export const THINGS = [
  { name: 'red', shape: 'circle' }, { name: 'blue', shape: 'square' }, { name: 'green', shape: 'triangle' }, { name: 'yellow', shape: 'star' },
  { name: 'purple', shape: 'diamond' }, { name: 'orange', shape: 'hexagon' }, { name: 'pink', shape: 'heart' }, { name: 'white', shape: 'moon' },
] as const;
/** How many things each of the three puzzles has. */
export const SIZES = [5, 6, 7] as const;

/** Things are numbered within the puzzle. `n` is a slot from the left, or how many lie between. */
export type Clue =
  | { kind: 'left' | 'next' | 'apart'; a: number; b: number }
  | { kind: 'gap'; a: number; b: number; n: number }
  | { kind: 'end' | 'notEnd'; a: number }
  | { kind: 'at' | 'notAt'; a: number; n: number }
  | { kind: 'between'; a: number; b: number; c: number };

export interface Puzzle {
  size: number;
  /** Which of THINGS are used. Everything else counts within this list. */
  things: number[];
  /** Left to right. */
  solution: number[];
  clues: Clue[];
  /** The order the board starts in. */
  board: number[];
}

function fits(c: Clue, at: ArrayLike<number>, size: number): boolean {
  const a = at[c.a]!;
  switch (c.kind) {
    case 'left': return a < at[c.b]!;
    case 'next': return Math.abs(a - at[c.b]!) === 1;
    case 'apart': return Math.abs(a - at[c.b]!) !== 1;
    case 'gap': return Math.abs(a - at[c.b]!) === c.n + 1;
    case 'end': return a === 0 || a === size - 1;
    case 'notEnd': return a !== 0 && a !== size - 1;
    case 'at': return a === c.n;
    case 'notAt': return a !== c.n;
    case 'between': return (at[c.b]! < a) !== (at[c.c]! < a);
  }
}

/** Whether a clue is true of an order, read left to right. */
export function holds(c: Clue, order: readonly number[]): boolean {
  const at: number[] = [];
  order.forEach((thing, slot) => { at[thing] = slot; });
  return fits(c, at, order.length);
}

/** Every order of `size` things, as the slot each thing is in. At most 5,040 of them. */
function everyOrder(size: number): number[][] {
  let all: number[][] = [[]];
  for (let thing = 0; thing < size; thing++) {
    all = all.flatMap((o) => Array.from({ length: size }, (_, slot) => slot).filter((slot) => !o.includes(slot)).map((slot) => [...o, slot]));
  }
  return all;
}

/** One bit per order: set where the clue is true. Worked out once per clue, so a puzzle takes a millisecond. */
type Mask = Int32Array;
const ready = new Map<number, { all: number[][]; masks: Map<string, Mask> }>();

function maskOf(c: Clue, size: number): Mask {
  let known = ready.get(size);
  if (!known) ready.set(size, known = { all: everyOrder(size), masks: new Map() });
  const key = JSON.stringify(c);
  let mask = known.masks.get(key);
  if (!mask) {
    mask = new Int32Array(Math.ceil(known.all.length / 32));
    for (const [i, at] of known.all.entries()) if (fits(c, at, size)) mask[i >> 5]! |= 1 << (i & 31);
    known.masks.set(key, mask);
  }
  return mask;
}

const FACTORIAL = [1, 1, 2, 6, 24, 120, 720, 5040];

function bits(x: number): number {
  x -= (x >> 1) & 0x55555555;
  x = (x & 0x33333333) + ((x >> 2) & 0x33333333);
  return (((x + (x >> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

/** How many orders fit all these clues. */
export function solutions(size: number, clues: readonly Clue[]): number {
  if (!clues.length) return FACTORIAL[size]!;
  const masks = clues.map((c) => maskOf(c, size));
  let count = 0;
  for (let i = 0; i < masks[0]!.length; i++) {
    let word = -1;
    for (const m of masks) word &= m[i]!;
    count += bits(word);
  }
  return count;
}

/** Every clue that is true of this order, with how much each gives away. */
function trueClues(order: readonly number[]): { clue: Clue; tells: number }[] {
  const size = order.length;
  const out: { clue: Clue; tells: number }[] = [];
  const add = (clue: Clue, tells: number) => { if (holds(clue, order)) out.push({ clue, tells }); };
  for (let a = 0; a < size; a++) {
    add({ kind: 'end', a }, 3);
    add({ kind: 'notEnd', a }, 1);
    for (let n = 0; n < size; n++) {
      add({ kind: 'at', a, n }, 5);
      add({ kind: 'notAt', a, n }, 1);
    }
    for (let b = 0; b < size; b++) {
      if (a === b) continue;
      add({ kind: 'left', a, b }, 2);
      if (a > b) continue;
      add({ kind: 'next', a, b }, 3);
      add({ kind: 'apart', a, b }, 1);
      for (const n of [1, 2]) add({ kind: 'gap', a, b, n }, 4);
      for (let c = 0; c < size; c++) if (c !== a && c !== b) add({ kind: 'between', a: c, b: a, c: b }, 2);
    }
  }
  return out;
}

const TRIES = 400;
/** Clues per person that are still easy to read out. */
const MOST_EACH = 3;

/**
 * Makes a puzzle that is fair for this many players. The clues have exactly one answer, and every
 * single clue is needed. So however they are dealt, each player holds something nobody can do without.
 */
export function makePuzzle(players: number, size: number, rng: () => number): Puzzle {
  const fewest = Math.max(players, size - 1);
  const most = Math.max(players, Math.min(size + 2, players * MOST_EACH));
  for (let i = 0; i < TRIES; i++) {
    const solution = shuffle(Array.from({ length: size }, (_, n) => n), rng);
    // Big groups need many clues that each say little. Small ones get clues that say more.
    const vague = Math.min(1, fewest / size - 0.5);
    const pool = trueClues(solution).map(({ clue, tells }) => ({ clue, order: rng() * (1 - vague) + (tells / 5) * vague * (0.6 + rng()) }))
      .sort((x, y) => x.order - y.order).map((x) => x.clue);
    let left = solutions(size, []);
    const picked: Clue[] = [];
    for (const clue of pool) {
      if (left === 1) break;
      const next = solutions(size, [...picked, clue]);
      if (next < left) { picked.push(clue); left = next; }
    }
    // Drop whatever the rest already say.
    let clues = picked;
    for (const clue of shuffle(picked, rng)) {
      const without = clues.filter((c) => c !== clue);
      if (without.length >= fewest - 1 && solutions(size, without) === 1) clues = without;
    }
    if (clues.length < fewest || clues.length > most || clues.some((c) => solutions(size, clues.filter((x) => x !== c)) === 1)) continue;
    const things = shuffle(THINGS.map((_, n) => n), rng).slice(0, size);
    let board = shuffle(solution, rng);
    while (board.every((t, n) => t === solution[n])) board = shuffle(solution, rng);
    return { size, things, solution, clues: shuffle(clues, rng), board };
  }
  throw new Error(`no fair puzzle for ${players} players and ${size} things`);
}

/** Shares clues out as evenly as they go. Returns clue numbers by player. */
export function deal(clues: number, ids: readonly string[], rng: () => number): Record<string, number[]> {
  const hands: Record<string, number[]> = Object.fromEntries(ids.map((id) => [id, []]));
  const order = shuffle(ids, rng);
  for (let i = 0; i < clues; i++) hands[order[i % order.length]!]!.push(i);
  return hands;
}

const NTH = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th'];

/** A clue as someone would say it out loud. */
export function clueText(c: Clue, name: (thing: number) => string, size: number): string {
  const text = ((): string => {
    const a = name(c.a);
    switch (c.kind) {
      case 'left': return `${a} is somewhere left of ${name(c.b)}`;
      case 'next': return `${a} is right next to ${name(c.b)}`;
      case 'apart': return `${a} is not next to ${name(c.b)}`;
      case 'gap': return `there ${c.n === 1 ? 'is exactly one thing' : 'are exactly two things'} between ${a} and ${name(c.b)}`;
      case 'end': return `${a} is at one end`;
      case 'notEnd': return `${a} is not at either end`;
      case 'at': return c.n === size - 1 ? `${a} is last on the right` : `${a} is ${NTH[c.n]} from the left`;
      case 'notAt': return c.n === size - 1 ? `${a} is not last on the right` : `${a} is not ${NTH[c.n]} from the left`;
      case 'between': return `${a} is somewhere between ${name(c.b)} and ${name(c.c)}`;
    }
  })();
  return text.charAt(0).toUpperCase() + text.slice(1);
}
