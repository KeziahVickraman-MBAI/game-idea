import type { GameId, GroupId } from './games/catalogue';
import type { CharadesOptions, CharadesState } from './games/charades';
import type { CrackState } from './games/crackit';
import type { DeepState } from './games/deep';
import type { Bonus, Night, Note } from './night';
import type { Mode, Prompt, Content } from './prompts';
import type { Answers, Guesses, RoundSummary } from './scoring';

export const MAX_PLAYERS = 8;

export type SameishPhase = 'modeCard' | 'answering' | 'guessing' | 'reveal' | 'scores';
/** `final` shows one game's results. Everything else not listed above belongs to the shell. */
export type CharadesPhase = 'ready' | 'countdown' | 'acting' | 'turnOver';
export type CrackPhase = 'puzzleCard' | 'cracking' | 'cracked';
export type DeepPhase = 'deepAsk' | 'deepGuess' | 'deepTalk' | 'deepShow' | 'deepVote' | 'deepLevel';
/** Between games: what's next, a question about earlier, and the end of the night. */
export type NightPhase = 'bridge' | 'bonus' | 'bonusReveal' | 'recap';
export type Phase = 'lobby' | 'final' | NightPhase | SameishPhase | CharadesPhase | CrackPhase | DeepPhase;

export const DURATIONS = {
  modeCard: 3000,
  /** A code nobody has used goes back in the pool after this. */
  unused: 30 * 60_000,
  answer: 12_000,
  bluffAnswer: 25_000,
  guess: 30_000,
  scores: 5000,
  /** How long a finished reveal waits for the host. */
  revealIdle: 20_000,
  afterMerge: 10_000,
  /** Answers are taken this long after the clock hits zero. */
  late: 1000,
  /** Phones send unsent typing when the clock hits zero. From just before then, wait for all of it. */
  lastCall: 250,
  handover: 10_000,
  /** A player who dropped this recently still holds up an early finish. */
  blink: 5000,
  expire: 24 * 3_600_000,
  countdown: 3000,
  acting: 45_000,
  turnOver: 15_000,
  /** The first puzzle. Each one after gets this much more. */
  puzzle: 120_000,
  puzzleMore: 60_000,
  /** When a phone has been away this long, others get copies of its clues. */
  copyClues: 15_000,
  deepLevel: 4000,
  /** How long before the host may move on without someone who is here but not looking. */
  slow: 15_000,
  slowDeep: 60_000,
  /** The same, for guests, once the host has chosen to answer. Long, because talking looks the same as being gone. */
  slowTalk: 300_000,
  deepVote: 60_000,
  bonus: 30_000,
  bonusReveal: 12_000,
  /** A forgotten room that holds something private someone typed goes much sooner than `expire`. */
  expirePrivate: 2 * 3_600_000,
  /** Starting again within this long of the final screen is "straight away". */
  again: 10 * 60_000,
};
export type Durations = typeof DURATIONS;

export interface Player {
  id: string;
  /** Secret. Proves a browser owns this seat. Never leaves the server except to its owner. */
  token: string;
  name: string;
  seat: number;
  connected: boolean;
  connectedSince: number;
  disconnectedAt: number;
  left: boolean;
  /** Plays against someone on their own. Never host, never counted as a person. */
  bot?: true;
}

/** One round of Sameish. */
export interface Round {
  mode: Mode;
  double: boolean;
  prompt: Prompt;
  /** Connected when the round began, in reveal order. This is `n`. */
  participants: string[];
  answers: Answers;
  circle: string[];
  guesses: Guesses;
  merges: [string, string][];
  result: RoundSummary | null;
}

export interface RoomState {
  code: string;
  lastActivity: number;
  phase: Phase;
  /** Goes up each time a phase begins, so a late tap can be told from a fresh one. */
  step?: number;
  startedAt: number;
  endsAt: number | null;
  paused: { elapsed: number; remaining: number | null } | null;
  hostId: string | null;
  /** How many players this game needs to keep going. Missing in rooms saved before small games existed. */
  needs?: number;
  players: Player[];
  /** Who opened the room, and whether they stepped out before there were enough people to play. */
  founderId: string | null;
  founderAway: boolean;
  /** What this room has already been counted for, so each happens once. */
  counted: { opened?: true; finished?: true; replayed?: true };
  /** When the last game ran its full course. Null if it was cut short. */
  completedAt: number | null;
  /** Words, questions and prompts this room has seen, in the order it saw them. */
  usedPrompts: string[];

  /** The game that is on, or was last on. Rooms saved before there were others were all Sameish. */
  game?: GameId;
  /** What the host chose, by game. */
  options?: { charades?: CharadesOptions; group?: GroupId; /** Of Deep. */ rounds?: 1 | 2 | 3 };
  /** Set while this room is for a whole night. */
  night?: Night;
  bonus?: Bonus;
  /** Words people chose to keep for a later question. */
  notes?: Note[];
  /** Sameish. Which rounds this game has, if not the usual seven. */
  modes?: Mode[];
  /** Sameish. Its rounds so far. */
  rounds: Round[];
  charades?: CharadesState;
  crack?: CrackState;
  deep?: DeepState;
}

export interface Context {
  now: number;
  rng: () => number;
  durations: Durations;
  bank: Content;
}

/** Whether this room is for a whole night. */
export const nightOn = (s: RoomState): boolean => s.night?.on === true;
export const gameOf = (s: RoomState): GameId => s.game ?? 'sameish';
/** The people here. Bots never count. */
export const online = (s: RoomState): Player[] => s.players.filter((p) => p.connected && !p.left && !p.bot);
/** Everyone with a seat, whether or not their phone is awake. */
export const seated = (s: RoomState): Player[] => s.players.filter((p) => !p.left && !p.bot);
export const byId = (s: RoomState, id: string): Player | undefined => s.players.find((p) => p.id === id);

export function enter(s: RoomState, phase: Phase, length: number | null, ctx: Context): void {
  s.phase = phase;
  s.step = (s.step ?? 0) + 1;
  s.startedAt = ctx.now;
  s.endsAt = length === null ? null : ctx.now + length;
}

export function shuffle<T>(list: readonly T[], rng: () => number): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}
