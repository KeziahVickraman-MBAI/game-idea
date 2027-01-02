import type { Mode } from './prompts';
import { CHARADES_DEFAULTS, type CharadesOptions } from './games/charades';
import type { CrackResult } from './games/crackit';
import { DEEP_ROUNDS } from './games/deep';
import { inGame, moduleOf } from './games/index';
import { nightView, type BonusView, type Highlight, type NightView } from './night';
import { needed } from './room';
import type { Award, Ranked, RoundSummary } from './scoring';
import { PACKS, type GameId, type GroupId, type Pack } from './games/catalogue';
import { CONTENT } from './prompts';
import { gameOf, type Phase, type RoomState } from './state';

export interface PlayerView {
  id: string;
  name: string;
  seat: number;
  connected: boolean;
  left: boolean;
  bot?: true;
  score: number;
}

export interface RoundView {
  index: number;
  total: number;
  mode: Mode;
  double: boolean;
  /** Missing during the mode card, so nobody gets a head start. */
  text?: string;
  participants: string[];
  /** Who still has something to do: everyone when answering, only those in the Bluff circle when guessing. */
  active: string[];
  lockedIn: string[];
  yourAnswer?: string;
  guessItems?: { slot: number; text: string; guess: string | null }[];
  result?: RoundSummary;
  canUndo?: boolean;
}

export interface CharadesView {
  style: 'act' | 'headsup';
  /** Whose turn it is, or was while its words are shown. */
  performer: string;
  next: string | null;
  turn: number;
  total: number;
  score: number;
  target: number;
  teams?: { players: string[]; score: number; turns: number }[];
  /** At the end: the winning team, or null for a tie. */
  winner?: number | null;
  /** Words got so far this turn. */
  got?: number;
  /** Only ever on the phone that shows the word. */
  card?: number;
  word?: string;
  /** Once the turn is over. */
  words?: { text: string; got: boolean }[];
  /** At the end, best first. */
  turns?: { player: string; got: number }[];
}

export interface CrackView {
  /** Which puzzle, from 0. */
  level: number;
  total: number;
  size: number;
  /** Left to right, as numbers in THINGS. Empty until the puzzle opens. */
  board: number[];
  version: number;
  moved: { by: string; thing: number } | null;
  ready: string[];
  wrong: number;
  /** Wrong tries left. */
  spare: number;
  results: CrackResult[];
  /** Only ever your own. */
  clues?: { text: string; about: number[] }[];
  /** Once the puzzle is over. */
  answer?: number[];
}

export interface DeepView {
  round: number;
  rounds: number;
  level: 1 | 2 | 3;
  /** Who has the question. Empty between rounds. */
  spotlight: string;
  next: string | null;
  /** There are guesses for the speaker to show. */
  guessing: boolean;
  /** The level went back to 1 because someone new is here. */
  fresh?: true;
  /** The spotlight's alone until they choose to answer. */
  question?: string;
  card?: number;
  guessed?: string[];
  yourGuess?: string;
  guesses?: { by: string; text: string }[];
  /** The speaker may keep a few words for later. Nobody else is told. */
  canKeep?: true;
  /** How many have voted. Never who, and never how. */
  voted?: number;
  yourVote?: boolean;
  moved?: boolean;
}

export interface RoomView {
  code: string;
  game: GameId;
  step: number;
  options: { charades: CharadesOptions; group: GroupId | null; rounds: 1 | 2 | 3 };
  /** Word packs with enough approved words to be worth choosing. */
  packs: Pack[];
  phase: Phase;
  /** Server clock when this was sent. Clients time everything against it. */
  now: number;
  startedAt: number;
  endsAt: number | null;
  paused: boolean;
  /** Players this game needs to keep going. */
  needs: number;
  you: string;
  hostId: string | null;
  players: PlayerView[];
  round?: RoundView;
  /** Set when this room is for a whole night. */
  night: NightView | null;
  /** Your own kept words, which you can take back. */
  notes: { id: number; text: string }[];
  bonus?: BonusView;
  recap?: { items: Highlight[]; games: GameId[] };
  charades?: CharadesView;
  crack?: CrackView;
  deep?: DeepView;
  final?: { ranking: Ranked[]; awards: Award[] };
}

/** Roughly three turns' worth. Under that, a pack would mostly repeat itself. */
const PACK_MIN = 15;
const PACKS_READY = PACKS.map((p) => p.id).filter((id) => CONTENT.charades.filter((w) => w.pack === id).length >= PACK_MIN);

/** Everything one player may know. Nothing else about a room is ever sent. */
export function viewFor(s: RoomState, playerId: string, now: number): RoomView {
  const game = moduleOf(s);
  return {
    code: s.code,
    game: gameOf(s),
    step: s.step ?? 0,
    options: { charades: s.options?.charades ?? CHARADES_DEFAULTS, group: s.options?.group ?? null, rounds: s.options?.rounds ?? DEEP_ROUNDS },
    packs: PACKS_READY,
    phase: s.phase,
    now,
    startedAt: s.paused ? now - s.paused.elapsed : s.startedAt,
    endsAt: s.endsAt,
    paused: s.paused !== null,
    needs: needed(s),
    you: playerId,
    hostId: s.hostId,
    players: s.players.map((p) => ({
      id: p.id, name: p.name, seat: p.seat, connected: p.connected, left: p.left, score: game.score(s, p.id), ...(p.bot ? { bot: true as const } : {}),
    })),
    ...nightView(s, playerId),
    ...(inGame(s) || s.phase === 'final' ? game.view(s, playerId) : {}),
  };
}
