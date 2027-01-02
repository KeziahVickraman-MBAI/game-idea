import type { Mode } from './prompts';
import { isDone, needed, ROUND_MODES, type Phase, type RoomState } from './room';
import { awards, guessTargets, rank, type Award, type Ranked, type RoundSummary } from './scoring';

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
  const scored = s.phase === 'reveal' ? s.rounds.slice(0, -1) : s.rounds;
  const score = (id: string) => scored.reduce((sum, r) => sum + (r.result?.points[id] ?? 0), 0);
  const view: RoomView = {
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
      id: p.id, name: p.name, seat: p.seat, connected: p.connected, left: p.left, score: score(p.id), ...(p.bot ? { bot: true as const } : {}),
    })),
  };

  const r = s.rounds.at(-1);
  if (s.phase === 'final') {
    const played = new Set(s.rounds.filter((x) => x.result).flatMap((x) => x.participants));
    const ids = s.players.map((p) => p.id).filter((id) => played.has(id));
    view.final = {
      ranking: rank(Object.fromEntries(ids.map((id) => [id, score(id)]))),
      awards: awards(s.rounds.flatMap((x) => (x.result ? [x.result] : []))),
    };
  } else if (r && s.phase !== 'lobby') {
    const input = s.phase === 'answering' || s.phase === 'guessing';
    const seats = s.players.map((p) => p.id).filter((id) => r.participants.includes(id));
    const active = s.phase === 'guessing' ? seats.filter((id) => r.circle.includes(id)) : seats;
    view.round = {
      index: s.rounds.length - 1,
      total: ROUND_MODES.length,
      mode: r.mode,
      double: r.double,
      participants: seats,
      active,
      // Seat order, so neither list hints at who sits where in the Bluff circle.
      lockedIn: input ? active.filter((id) => isDone(s, r, id)) : [],
    };
    if (s.phase !== 'modeCard') view.round.text = r.prompt.text;
    if (r.answers[playerId] !== undefined) view.round.yourAnswer = r.answers[playerId];
    if (s.phase === 'guessing') {
      view.round.guessItems = guessTargets(r.circle, playerId).map((author, slot) => ({
        slot, text: r.answers[author] ?? '', guess: r.guesses[playerId]?.[slot] ?? null,
      }));
    }
    if (r.result && (s.phase === 'reveal' || s.phase === 'scores')) {
      view.round.result = r.result;
      view.round.canUndo = r.merges.length > 0;
    }
  }
  return view;
}
