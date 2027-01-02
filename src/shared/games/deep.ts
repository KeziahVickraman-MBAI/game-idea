import * as v from 'valibot';
import { cleanText, MAX_ANSWER, textLength } from '../clean';
import type { Question } from '../prompts';
import type { Intent, RoomError } from '../protocol';
import { byId, enter, seated, shuffle, type Context, type Durations, type Player, type RoomState } from '../state';
import type { DeepView, RoomView } from '../view';
import { GROUPS, type Group } from './catalogue';
import { canKeep, keep } from './notes';
import { draw } from './draw';
import type { GameModule } from './module';

export type Level = 1 | 2 | 3;

/**
 * Nothing here may say who passed, who swapped or who was not ready for more. Passing looks the same
 * as any other way a turn ends, and votes are deleted in the same step that counts them.
 */
export interface DeepState {
  /** The furthest this group may go. */
  cap: Level;
  /** Whether others guess before the answer. */
  guess: boolean;
  rounds: number;
  /** From 1. */
  round: number;
  level: Level;
  /** Turns left this round. The first is in the spotlight. */
  order: string[];
  question: { id: string; text: string; level?: 1 | 2 | 3 } | null;
  /** Which question this turn is on. Only the spotlight is told, as it would give a swap away. */
  card: number;
  guesses: Record<string, string>;
  votes?: Record<string, boolean>;
  /** How the last vote went. */
  moved?: boolean;
  /** Someone new arrived, so the level went back to 1. */
  fresh?: boolean;
}

/** With nobody saying who is here, play it as if they had just met. */
const groupOf = (s: RoomState): Group => GROUPS.find((g) => g.id === s.options?.group) ?? GROUPS[0];
export const DEEP_ROUNDS = 2;

const step = v.pipe(v.number(), v.integer(), v.minValue(0));
const card = v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(5000));
export const shortText = v.pipe(v.string(), v.maxLength(400), v.check((t) => textLength(t) <= MAX_ANSWER, 'too long'));
export const deepIntents = [
  v.strictObject({ type: v.literal('deep.answer'), step, card }),
  v.strictObject({ type: v.literal('deep.swap'), step, card }),
  v.strictObject({ type: v.literal('deep.pass'), step, card }),
  v.strictObject({ type: v.literal('deep.guess'), step, text: shortText }),
  /** The speaker starts without waiting for more guesses. */
  v.strictObject({ type: v.literal('deep.talk'), step }),
  v.strictObject({ type: v.literal('deep.show'), step }),
  /** The speaker has finished. `keep` is what they chose to let a later question use. */
  v.strictObject({ type: v.literal('deep.done'), step, keep: v.optional(shortText) }),
  v.strictObject({ type: v.literal('deep.vote'), step, yes: v.boolean() }),
  /** The host moves past a phone that is away. */
  v.strictObject({ type: v.literal('deep.skip'), step }),
] as const;

const spotlight = (d: DeepState): string => d.order[0]!;
const listeners = (s: RoomState, d: DeepState): Player[] => seated(s).filter((p) => p.id !== spotlight(d));

function pickQuestion(s: RoomState, d: DeepState, ctx: Context): void {
  const now = d.question ? [d.question.id] : [];
  const level = ctx.bank.deep.filter((q: Question) => q.level === d.level);
  const q = draw(s, level, now, ctx.rng) ?? level[0]!;
  d.question = { id: q.id, text: q.text, level: q.level };
  d.card++;
}

function ask(s: RoomState, d: DeepState, ctx: Context): void {
  d.guesses = {};
  d.card = 0;
  d.question = null;
  pickQuestion(s, d, ctx);
  enter(s, 'deepAsk', null, ctx);
}

function beginRound(s: RoomState, d: DeepState, ctx: Context): void {
  d.round++;
  d.order = shuffle(seated(s).map((p) => p.id), ctx.rng);
  ask(s, d, ctx);
}

function start(s: RoomState, ctx: Context): void {
  const group = groupOf(s);
  s.deep = { cap: group.cap, guess: group.guess, rounds: s.options?.rounds ?? DEEP_ROUNDS, round: 0, level: 1, order: [], question: null, card: 0, guesses: {} };
  beginRound(s, s.deep, ctx);
}

/** However a turn ended, this is all that happens. */
function endTurn(s: RoomState, d: DeepState, ctx: Context): void {
  // If someone new came during a deeper question, the next one is where that needs saying.
  if ((d.question?.level ?? 1) === 1) delete d.fresh;
  d.guesses = {};
  d.question = null;
  d.order.shift();
  if (d.order.length) return ask(s, d, ctx);
  if (d.round >= d.rounds) return enter(s, 'final', null, ctx);
  if (d.level >= d.cap) return beginRound(s, d, ctx);
  d.votes = {};
  enter(s, 'deepVote', ctx.durations.deepVote, ctx);
}

const TALKING = ['deepTalk', 'deepShow'];

function intent(s: RoomState, me: Player, i: Intent, ctx: Context): RoomError | undefined {
  const d = s.deep;
  if (!d) return 'wrongPhase';
  if ('step' in i && i.step !== s.step) return 'stale';
  const mine = spotlight(d) === me.id;

  switch (i.type) {
    case 'deep.answer':
    case 'deep.swap':
    case 'deep.pass':
      if (s.phase !== 'deepAsk') return 'wrongPhase';
      if (!mine) return 'notYours';
      if (i.card !== d.card) return 'stale';
      if (i.type === 'deep.swap') pickQuestion(s, d, ctx);
      else if (i.type === 'deep.pass') endTurn(s, d, ctx);
      else enter(s, d.guess ? 'deepGuess' : 'deepTalk', null, ctx);
      return;
    case 'deep.guess': {
      if (s.phase !== 'deepGuess') return 'wrongPhase';
      if (mine) return 'notYours';
      const text = cleanText(i.text);
      if (text) d.guesses[me.id] = text;
      else delete d.guesses[me.id];
      return;
    }
    case 'deep.talk':
      if (s.phase !== 'deepGuess') return 'wrongPhase';
      if (!mine) return 'notYours';
      enter(s, 'deepTalk', null, ctx);
      return;
    case 'deep.show':
      if (s.phase !== 'deepTalk' || !Object.keys(d.guesses).length) return 'wrongPhase';
      if (!mine) return 'notYours';
      enter(s, 'deepShow', null, ctx);
      return;
    case 'deep.done':
      if (!TALKING.includes(s.phase)) return 'wrongPhase';
      if (!mine) return 'notYours';
      if (i.keep) keep(s, me.id, cleanText(i.keep));
      endTurn(s, d, ctx);
      return;
    case 'deep.vote':
      if (s.phase !== 'deepVote') return 'wrongPhase';
      d.votes![me.id] = i.yes;
      return;
    case 'deep.skip':
      if (s.hostId !== me.id) {
        // If it is the host everyone is waiting for, anyone can say so. A host whose phone drops is replaced soon enough.
        if (spotlight(d) !== s.hostId) return 'notHost';
        if (!byId(s, s.hostId)?.connected) return 'invalid';
        // Once they have chosen to answer, they may be talking, or waiting for a slow guess.
        if (s.phase !== 'deepAsk' && ctx.now < s.startedAt + ctx.durations.slowTalk) return 'invalid';
      }
      if (s.phase === 'deepVote' || s.phase === 'deepLevel') return 'wrongPhase';
      if (byId(s, spotlight(d))?.connected && ctx.now < s.startedAt + ctx.durations.slowDeep) return 'invalid';
      endTurn(s, d, ctx);
      return;
    default:
      return 'invalid';
  }
}

/** People this phase still waits for. A phone that stays away is let go of after `grace`. */
function waiting(s: RoomState, d: DeepState): Player[] {
  if (s.phase === 'deepGuess') return listeners(s, d).filter((p) => d.guesses[p.id] === undefined);
  if (s.phase === 'deepVote') return seated(s).filter((p) => d.votes![p.id] === undefined);
  return [];
}
const grace = (s: RoomState, d: Durations): number => (s.phase === 'deepVote' ? d.handover : d.blink);

function advance(s: RoomState, ctx: Context): void {
  const d = s.deep!;
  if (s.phase === 'deepGuess') enter(s, 'deepTalk', null, ctx);
  else if (s.phase === 'deepVote') {
    // Silence counts as "not yet". Nobody is ever taken deeper than they agreed to.
    d.moved = seated(s).every((p) => d.votes![p.id] === true);
    if (d.moved) d.level++;
    delete d.votes;
    enter(s, 'deepLevel', ctx.durations.deepLevel, ctx);
  } else if (s.phase === 'deepLevel') {
    delete d.moved;
    beginRound(s, d, ctx);
  }
}

function view(s: RoomState, me: string): Partial<RoomView> {
  const d = s.deep;
  if (!d) return {};
  const between = s.phase === 'deepVote' || s.phase === 'deepLevel';
  const mine = !between && spotlight(d) === me;
  const seats = s.players.map((p) => p.id);
  // Someone who joins during a deeper question doesn't change it. The next one is light again.
  const open = d.question && s.phase !== 'deepAsk' && !between ? d.question.level ?? d.level : d.level;
  const out: DeepView = {
    round: d.round, rounds: d.rounds, level: open,
    spotlight: between ? '' : spotlight(d),
    next: d.order[1] ?? null,
    guessing: s.phase === 'deepTalk' && Object.keys(d.guesses).length > 0,
    ...(d.fresh && open === 1 ? { fresh: true } : {}),
  };
  if (d.question && (mine || s.phase !== 'deepAsk')) out.question = d.question.text;
  if (mine && s.phase === 'deepAsk') out.card = d.card;
  if (mine && canKeep(s)) out.canKeep = true;
  if (s.phase === 'deepGuess') {
    out.guessed = seats.filter((id) => d.guesses[id] !== undefined);
    if (d.guesses[me] !== undefined) out.yourGuess = d.guesses[me];
  }
  if (s.phase === 'deepShow') out.guesses = seats.filter((id) => d.guesses[id] !== undefined).map((by) => ({ by, text: d.guesses[by]! }));
  if (s.phase === 'deepVote') {
    // A number, never names. If one person never taps, "who" would say who kept the group where it is.
    out.voted = Object.keys(d.votes!).length;
    if (d.votes![me] !== undefined) out.yourVote = d.votes![me];
  }
  if (d.moved !== undefined) out.moved = d.moved;
  return { deep: out };
}

export const deep: GameModule = {
  id: 'deep',
  phases: ['deepAsk', 'deepGuess', 'deepTalk', 'deepShow', 'deepVote', 'deepLevel'],
  busy: [],
  // People put their phones down to talk. That is the point.
  pauses: false,
  start,
  intent,
  cutoff: (s) => s.endsAt,
  early(s, ctx) {
    if (s.phase !== 'deepGuess' && s.phase !== 'deepVote') return false;
    return !waiting(s, s.deep!).some((p) => p.connected || ctx.now < p.disconnectedAt + grace(s, ctx.durations));
  },
  advance,
  wake(s, d, now) {
    const left = waiting(s, s.deep!);
    if (!left.length || left.some((p) => p.connected)) return [];
    const giveUp = Math.max(...left.map((p) => p.disconnectedAt + grace(s, d)));
    return giveUp > now ? [giveUp] : [];
  },
  joined(s, p, ctx) {
    const d = s.deep!;
    d.order.push(p.id);
    if (d.level === 1 && !d.votes) return;
    // They agreed to nothing yet.
    if (d.level > 1) d.fresh = true;
    d.level = 1;
    if (s.phase === 'deepAsk') {
      d.question = null;
      pickQuestion(s, d, ctx);
    }
  },
  left(s, p, ctx) {
    const d = s.deep!;
    delete d.guesses[p.id];
    if (d.votes) delete d.votes[p.id];
    const speaking = spotlight(d) === p.id;
    if (speaking && s.phase !== 'deepVote' && s.phase !== 'deepLevel') return endTurn(s, d, ctx);
    d.order = d.order.filter((id) => id !== p.id);
  },
  played: () => false,
  view,
  score: () => 0,
  close(s) { delete s.deep; },
  holdsText: (s) => Object.keys(s.deep?.guesses ?? {}).length > 0,
};
