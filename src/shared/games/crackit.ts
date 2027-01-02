import * as v from 'valibot';
import type { Intent, RoomError } from '../protocol';
import { byId, enter, online, seated, type Context, type Durations, type Player, type RoomState } from '../state';
import type { CrackView, RoomView } from '../view';
import type { GameModule } from './module';
import { clueText, deal, makePuzzle, SIZES, THINGS, type Clue, type Puzzle } from './puzzle';

export type CrackResult = 'solved' | 'wrong' | 'time';

export interface CrackState {
  puzzle: Puzzle;
  /** Clue numbers by person. */
  hands: Record<string, number[]>;
  /** Left to right, as numbers in THINGS. */
  board: number[];
  /** Goes up with every change, so nobody is ready for a board they have not seen. */
  version: number;
  moved: { by: string; thing: number } | null;
  ready: string[];
  /** When the host may check the row without whoever has not tapped ready. */
  readyAt?: number;
  wrong: number;
  results: CrackResult[];
}

/** Wrong tries a puzzle survives. */
export const SPARE = 2;

const step = v.pipe(v.number(), v.integer(), v.minValue(0));
const small = v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(THINGS.length - 1));
export const crackIntents = [
  v.strictObject({ type: v.literal('crack.move'), step, thing: small, to: small }),
  v.strictObject({ type: v.literal('crack.ready'), step, board: step, on: v.boolean() }),
  /** The host, when somebody has wandered off without tapping ready. */
  v.strictObject({ type: v.literal('crack.check'), step, board: step }),
  v.strictObject({ type: v.literal('crack.next'), step }),
] as const;

const real = (p: Puzzle, n: number): number => p.things[n]!;

function begin(s: RoomState, results: CrackResult[], ctx: Context): void {
  const ids = seated(s).map((p) => p.id);
  const puzzle = makePuzzle(ids.length, SIZES[results.length]!, ctx.rng);
  s.crack = {
    puzzle, results, hands: deal(puzzle.clues.length, ids, ctx.rng),
    board: puzzle.board.map((n) => real(puzzle, n)), version: (s.crack?.version ?? 0) + 1, moved: null, ready: [], wrong: 0,
  };
  enter(s, 'puzzleCard', ctx.durations.modeCard, ctx);
}

/** Hands these clues to others, the emptiest hand first. */
function share(s: RoomState, c: CrackState, clues: readonly number[], from: string): void {
  const others = seated(s).filter((p) => p.id !== from);
  const to = others.some((p) => p.connected) ? others.filter((p) => p.connected) : others;
  for (const clue of clues) {
    const held = (id: string) => c.hands[id] ?? [];
    if (!to.length || to.some((p) => held(p.id).includes(clue))) continue;
    const { id } = to.reduce((a, b) => (held(b.id).length < held(a.id).length ? b : a));
    c.hands[id] = [...held(id), clue];
  }
}

function intent(s: RoomState, me: Player, i: Intent, ctx: Context): RoomError | undefined {
  const c = s.crack;
  if (!c) return 'wrongPhase';
  if ('step' in i && i.step !== s.step) return 'stale';
  if (s.paused) return 'paused';

  switch (i.type) {
    case 'crack.move': {
      if (s.phase !== 'cracking') return 'wrongPhase';
      const from = c.board.indexOf(i.thing);
      if (from < 0 || i.to >= c.board.length) return 'invalid';
      if (from === i.to) return;
      c.board.splice(i.to, 0, ...c.board.splice(from, 1));
      c.version++;
      c.moved = { by: me.id, thing: i.thing };
      c.ready = [];
      return;
    }
    case 'crack.ready':
      if (s.phase !== 'cracking') return 'wrongPhase';
      if (i.board !== c.version) return 'stale';
      c.ready = c.ready.filter((id) => id !== me.id);
      if (i.on) c.ready.push(me.id);
      c.readyAt = ctx.now;
      return;
    case 'crack.check':
      // If it is the host who has wandered off, most of the others can go ahead. One person never can.
      if (s.hostId !== me.id && (c.ready.includes(s.hostId ?? '') || c.ready.length * 2 <= seated(s).length)) return 'notHost';
      if (s.phase !== 'cracking') return 'wrongPhase';
      if (i.board !== c.version) return 'stale';
      // At least half agree, and nobody has changed their mind for a while.
      if (!c.ready.includes(me.id) || c.ready.length * 2 < seated(s).length || ctx.now < (c.readyAt ?? 0) + ctx.durations.slow) return 'invalid';
      check(s, c, ctx);
      return;
    case 'crack.next':
      if (s.hostId !== me.id) return 'notHost';
      if (s.phase !== 'cracked') return 'wrongPhase';
      onward(s, c, ctx);
      return;
    default:
      return 'invalid';
  }
}

function onward(s: RoomState, c: CrackState, ctx: Context): void {
  if (c.results.length < SIZES.length) begin(s, c.results, ctx);
  else enter(s, 'final', null, ctx);
}

/** People the group is waiting on. A phone that is away stops counting after a blink. */
const unready = (s: RoomState, c: CrackState): Player[] => seated(s).filter((p) => !c.ready.includes(p.id));

const everyoneReady = (s: RoomState, c: CrackState, now: number, d: Durations): boolean =>
  s.phase === 'cracking' && c.ready.length > 0 && !unready(s, c).some((p) => p.connected || now < p.disconnectedAt + d.blink);

function advance(s: RoomState, ctx: Context): void {
  const c = s.crack!;
  if (s.phase === 'puzzleCard') {
    enter(s, 'cracking', ctx.durations.puzzle + ctx.durations.puzzleMore * c.results.length, ctx);
  } else if (s.phase === 'cracked') onward(s, c, ctx);
  else if (everyoneReady(s, c, ctx.now, ctx.durations)) check(s, c, ctx);
  else finish(s, c, 'time', ctx);
}

function check(s: RoomState, c: CrackState, ctx: Context): void {
  const right = c.board.every((thing, slot) => thing === real(c.puzzle, c.puzzle.solution[slot]!));
  c.ready = [];
  if (!right) {
    c.wrong++;
    c.version++;
    c.moved = null;
  }
  if (right || c.wrong > SPARE) finish(s, c, right ? 'solved' : 'wrong', ctx);
}

function finish(s: RoomState, c: CrackState, result: CrackResult, ctx: Context): void {
  c.results.push(result);
  enter(s, 'cracked', ctx.durations.revealIdle, ctx);
}

function clueView(c: CrackState, clue: Clue): { text: string; about: number[] } {
  const about = [clue.a, ...('b' in clue ? [clue.b] : []), ...('c' in clue ? [clue.c] : [])].map((n) => real(c.puzzle, n));
  return { text: clueText(clue, (n) => THINGS[real(c.puzzle, n)]!.name, c.puzzle.size), about };
}

function view(s: RoomState, me: string): Partial<RoomView> {
  const c = s.crack;
  if (!c) return {};
  const over = s.phase === 'cracked' || s.phase === 'final';
  const open = s.phase === 'cracking';
  const out: CrackView = {
    level: Math.max(0, over ? c.results.length - 1 : c.results.length),
    total: SIZES.length,
    size: c.puzzle.size,
    board: s.phase === 'puzzleCard' ? [] : c.board,
    version: c.version,
    moved: open ? c.moved : null,
    ready: open ? s.players.map((p) => p.id).filter((id) => c.ready.includes(id)) : [],
    wrong: c.wrong,
    spare: SPARE - c.wrong,
    results: c.results,
  };
  if (open) out.clues = (c.hands[me] ?? []).map((n) => clueView(c, c.puzzle.clues[n]!));
  if (s.phase === 'cracked') out.answer = c.puzzle.solution.map((n) => real(c.puzzle, n));
  return { crack: out };
}

const COPY_AFTER = (p: Player, d: Durations): number => p.disconnectedAt + d.copyClues;

/** People whose clues nobody awake has. */
const silent = (s: RoomState, c: CrackState): Player[] =>
  (s.phase === 'cracking' && online(s).length ? seated(s).filter((p) => !p.connected && c.hands[p.id]?.some((clue) => !online(s).some((q) => c.hands[q.id]?.includes(clue)))) : []);

export const crackit: GameModule = {
  id: 'crackit',
  phases: ['puzzleCard', 'cracking', 'cracked'],
  // Messages wait while a connection is swapped, so a puzzle never has to hold one up.
  busy: [],
  pauses: true,
  start: (s, ctx) => begin(s, [], ctx),
  intent,
  chore(s, ctx) {
    const c = s.crack!;
    const due = silent(s, c).find((p) => ctx.now >= COPY_AFTER(p, ctx.durations));
    if (!due) return false;
    share(s, c, c.hands[due.id]!, due.id);
    return true;
  },
  cutoff: (s) => s.endsAt,
  early: (s, ctx) => everyoneReady(s, s.crack!, ctx.now, ctx.durations),
  advance,
  wake(s, d, now) {
    const c = s.crack!;
    const times = silent(s, c).map((p) => COPY_AFTER(p, d));
    const waiting = unready(s, c);
    if (s.phase === 'cracking' && c.ready.length && waiting.length && !waiting.some((p) => p.connected)) {
      const giveUp = Math.max(...waiting.map((p) => p.disconnectedAt + d.blink));
      if (giveUp > now) times.push(giveUp);
    }
    return times;
  },
  left(s, p) {
    const c = s.crack!;
    const clues = c.hands[p.id] ?? [];
    delete c.hands[p.id];
    c.ready = c.ready.filter((id) => id !== p.id);
    c.moved = null;
    share(s, c, clues, p.id);
    // Time to read out what they were just dealt, before anything is checked.
    if (clues.length && s.phase === 'cracking') {
      c.ready = [];
      c.version++;
    }
  },
  played: (s, id) => id in (s.crack?.hands ?? {}) && byId(s, id) !== undefined,
  view,
  highlights(s) {
    const { results } = s.crack!;
    const solved = results.filter((r) => r === 'solved').length;
    return solved ? [{ title: 'Crack It', text: solved === SIZES.length ? 'Cracked all three' : `${solved} of ${SIZES.length} cracked`, who: [], rank: solved }] : [];
  },
  score: () => 0,
};
