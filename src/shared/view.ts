import type { Mode } from './prompts';
import { moduleOf } from './games/index';
import { needed } from './room';
import type { Award, Ranked, RoundSummary } from './scoring';
import type { Phase, RoomState } from './state';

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

export interface RoomView {
  code: string;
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
  final?: { ranking: Ranked[]; awards: Award[] };
}

/** Everything one player may know. Nothing else about a room is ever sent. */
export function viewFor(s: RoomState, playerId: string, now: number): RoomView {
  const game = moduleOf(s);
  return {
    code: s.code,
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
    ...(s.phase === 'lobby' ? {} : game.view(s, playerId)),
  };
}
