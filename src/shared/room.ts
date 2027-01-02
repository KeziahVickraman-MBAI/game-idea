import { BOT_NAMES, botAnswer } from './bots';
import { cleanName, cleanText, uniqueName } from './clean';
import type { Mode, Prompt, PromptBank } from './prompts';
import type { Intent, RoomError } from './protocol';
import { revealLength } from './reveal';
import {
  guessTargets, MIN_BLUFF, scoreBluff, scoreHide, scoreMatch, type Answers, type Guesses, type RoundSummary,
} from './scoring';

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 8;
export const ROUND_MODES: readonly Mode[] = ['match', 'hide', 'match', 'bluff', 'match', 'hide', 'bluff'];
/** What a game started with fewer than 3 plays instead, while there are too few to guess who wrote what. */
const SMALL_MODES: readonly Mode[] = ['match', 'hide', 'match', 'hide', 'match', 'hide', 'match'];

export type Phase = 'lobby' | 'modeCard' | 'answering' | 'guessing' | 'reveal' | 'scores' | 'final';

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
  startedAt: number;
  endsAt: number | null;
  paused: { elapsed: number; remaining: number } | null;
  hostId: string | null;
  /** How many players this game needs to keep going. Missing in rooms saved before small games existed. */
  needs?: number;
  players: Player[];
  rounds: Round[];
  usedPrompts: string[];
  /** What this room has already been counted for, so each happens once. */
  /** Who opened the room, and whether they stepped out before there were enough people to play. */
  founderId: string | null;
  founderAway: boolean;
  counted: { opened?: true; finished?: true; replayed?: true };
  /** When the last game ran its full course. Null if it was cut short. */
  completedAt: number | null;
}

export type RoomEvent =
  | { type: 'join'; id: string; token: string; name: string; returning: boolean }
  | { type: 'connect'; id: string }
  /** `at` is when the phone was last heard from, if that was earlier. */
  | { type: 'disconnect'; id: string; at?: number }
  | { type: 'intent'; id: string; intent: Intent }
  | { type: 'tick' };

export interface Context {
  now: number;
  rng: () => number;
  durations: Durations;
  bank: PromptBank;
}

export interface Reduced { state: RoomState; changed: boolean; metrics: string[]; error?: RoomError }

export function createRoom(code: string, now: number): RoomState {
  return {
    code, lastActivity: now, phase: 'lobby', startedAt: now, endsAt: null, paused: null,
    hostId: null, players: [], rounds: [], usedPrompts: [], founderId: null, founderAway: false, counted: {}, completedAt: null,
  };
}

export const needed = (s: RoomState): number => s.needs ?? MIN_PLAYERS;
const isSmall = (s: RoomState): boolean => needed(s) < MIN_PLAYERS;
const inGame = (s: RoomState): boolean => s.phase !== 'lobby' && s.phase !== 'final';
/** The people here. Bots never count. */
const online = (s: RoomState): Player[] => s.players.filter((p) => p.connected && !p.left && !p.bot);
const byId = (s: RoomState, id: string): Player | undefined => s.players.find((p) => p.id === id);
const current = (s: RoomState): Round | undefined => s.rounds.at(-1);

/** The only way room state changes. Returns a new state and never touches the old one. */
export function reduce(old: RoomState, event: RoomEvent, ctx: Context): Reduced {
  const s = structuredClone(old);
  const metrics: string[] = [];
  const error = apply(s, event, ctx, metrics);
  if (error) return { state: old, changed: false, metrics: [], error };
  // Reconnecting is not activity, or a forgotten tab would keep a room forever.
  if (event.type === 'join' || event.type === 'intent') s.lastActivity = ctx.now;
  // One event can trigger several steps, such as a resume that also ends the phase.
  let steps = 0;
  while (steps < 20 && settle(s, ctx, metrics)) steps++;
  return { state: s, changed: event.type !== 'tick' || steps > 0, metrics };
}

function apply(s: RoomState, event: RoomEvent, ctx: Context, metrics: string[]): RoomError | undefined {
  switch (event.type) {
    case 'tick':
      return;
    case 'join':
      return join(s, event, ctx, metrics);
    case 'connect': {
      const p = byId(s, event.id);
      if (!p || p.left) return 'invalid';
      if (!p.connected) Object.assign(p, { connected: true, connectedSince: ctx.now });
      // Most likely back from sharing the link, so the lobby is theirs again.
      if (s.phase === 'lobby' && s.founderId === p.id && s.founderAway) s.hostId = p.id;
      if (s.founderId === p.id) s.founderAway = false;
      return;
    }
    case 'disconnect': {
      const p = byId(s, event.id);
      if (p?.connected && p.id === s.founderId) s.founderAway = s.hostId === p.id && s.phase === 'lobby' && online(s).length <= MIN_PLAYERS;
      if (p?.connected) Object.assign(p, { connected: false, disconnectedAt: Math.min(event.at ?? ctx.now, ctx.now) });
      return;
    }
    case 'intent':
      return intent(s, event.id, event.intent, ctx, metrics);
  }
}

function join(s: RoomState, e: RoomEvent & { type: 'join' }, ctx: Context, metrics: string[]): RoomError | undefined {
  const name = cleanName(e.name);
  if (!name) return 'badName';
  const seated = () => s.players.filter((p) => !p.left);
  // Bots make way for people.
  const bot = seated().find((p) => p.bot);
  if (seated().length >= MAX_PLAYERS && bot) remove(s, bot);
  if (seated().length >= MAX_PLAYERS) {
    const gone = seated().filter((p) => !p.connected).sort((a, b) => a.disconnectedAt - b.disconnectedAt)[0];
    if (inGame(s) || !gone) return 'full';
    remove(s, gone);
  }
  const taken = new Set(seated().map((p) => p.seat));
  const seat = Array.from({ length: MAX_PLAYERS }, (_, i) => i).find((i) => !taken.has(i))!;
  if (!s.counted.opened && e.returning) metrics.push('guests_who_hosted');
  if (!s.counted.opened) s.founderId = e.id;
  s.counted.opened = true;
  s.players.push({
    id: e.id, token: e.token, name: uniqueName(name, s.players.map((p) => p.name)), seat,
    connected: true, connectedSince: ctx.now, disconnectedAt: 0, left: false,
  });
  s.hostId ??= e.id;
}

/** Players who have scored stay on the board. Anyone else disappears. */
function remove(s: RoomState, p: Player) {
  if (s.phase !== 'lobby' && s.rounds.some((r) => r.participants.includes(p.id))) {
    Object.assign(p, { left: true, connected: false });
  } else {
    s.players = s.players.filter((x) => x !== p);
  }
  if (s.founderId === p.id) s.founderId = null;
  if (s.hostId === p.id) s.hostId = longestConnected(s)?.id ?? null;
}

const longestConnected = (s: RoomState): Player | undefined =>
  online(s).sort((a, b) => a.connectedSince - b.connectedSince)[0];

function intent(s: RoomState, id: string, i: Intent, ctx: Context, metrics: string[]): RoomError | undefined {
  const me = byId(s, id);
  if (!me || me.left) return 'invalid';
  const host = s.hostId === id;
  const r = current(s);
  if ('round' in i && i.round !== s.rounds.length - 1) return 'stale';

  switch (i.type) {
    case 'start':
      if (!host) return 'notHost';
      if (inGame(s)) return 'wrongPhase';
      if (online(s).length < MIN_PLAYERS && !i.anyway) return 'needPlayers';
      s.needs = Math.min(MIN_PLAYERS, online(s).length);
      // Small games are mostly someone trying it out, so they stay out of the numbers that judge it.
      metrics.push(isSmall(s) ? 'small_games_started' : 'games_started');
      if (s.phase === 'final' && !isSmall(s)) metrics.push('games_replayed');
      if (!isSmall(s) && !s.counted.replayed && s.completedAt !== null && ctx.now - s.completedAt <= ctx.durations.again && sameGroup(s)) {
        s.counted.replayed = true;
        metrics.push('groups_replayed');
      }
      s.completedAt = null;
      s.players = s.players.filter((p) => !p.left && !p.bot);
      if (s.needs === 1) addBots(s, ctx);
      s.rounds = [];
      beginRound(s, ctx);
      return;

    case 'answer': {
      if (s.phase !== 'answering' || !r) return 'wrongPhase';
      if (s.paused) return 'paused';
      if (!r.participants.includes(id)) return 'invalid';
      const text = cleanText(i.text);
      if (text) r.answers[id] = text;
      else delete r.answers[id];
      return;
    }

    case 'guess': {
      if (s.phase !== 'guessing' || !r) return 'wrongPhase';
      if (s.paused) return 'paused';
      if (i.playerId === id || !r.participants.includes(i.playerId)) return 'invalid';
      if (i.slot >= guessTargets(r.circle, id).length) return 'invalid';
      (r.guesses[id] ??= {})[i.slot] = i.playerId;
      return;
    }

    case 'next':
      if (!host) return 'notHost';
      if (s.phase !== 'reveal') return 'wrongPhase';
      if (s.paused) return 'paused';
      enter(s, 'scores', ctx.durations.scores, ctx);
      return;

    case 'merge':
    case 'undo': {
      if (!host) return 'notHost';
      if (s.phase !== 'reveal' || r?.result?.mode !== 'match') return 'wrongPhase';
      if (s.paused) return 'paused';
      if (i.type === 'undo') {
        if (!r.merges.pop()) return 'invalid';
      } else {
        const find = (p: string) => r.result?.mode === 'match' && r.result.groups.find((g) => g.members.some((m) => m.playerId === p));
        const a = find(i.a);
        const b = find(i.b);
        if (!a || !b || a === b) return 'invalid';
        r.merges.push([i.a, i.b]);
      }
      r.result = score(r);
      s.endsAt = Math.max(s.endsAt ?? 0, ctx.now + ctx.durations.afterMerge);
      return;
    }

    case 'kick': {
      if (!host) return 'notHost';
      if (inGame(s)) return 'wrongPhase';
      const target = byId(s, i.playerId);
      if (!target || target === me) return 'invalid';
      remove(s, target);
      return;
    }

    case 'leave':
      remove(s, me);
      return;

    case 'end':
      if (!host) return 'notHost';
      if (!s.paused) return 'wrongPhase';
      s.paused = null;
      enter(s, 'final', null, ctx);
      return;
  }
}

function addBots(s: RoomState, ctx: Context) {
  for (const [i, name] of BOT_NAMES.entries()) {
    const taken = new Set(s.players.map((p) => p.seat));
    const seat = Array.from({ length: MAX_PLAYERS }, (_, n) => n).find((n) => !taken.has(n));
    if (seat === undefined) return;
    s.players.push({
      // No token, and people's ids are hex, so nobody can sit in a bot's seat.
      id: `bot${i}`, token: '', name: uniqueName(name, s.players.map((p) => p.name)), seat,
      connected: true, connectedSince: ctx.now, disconnectedAt: 0, left: false, bot: true,
    });
  }
}

/** More than half of the people here also played the last game. */
function sameGroup(s: RoomState): boolean {
  const here = online(s);
  return here.filter((p) => s.rounds.some((r) => r.participants.includes(p.id))).length * 2 > here.length;
}

function enter(s: RoomState, phase: Phase, length: number | null, ctx: Context) {
  s.phase = phase;
  s.startedAt = ctx.now;
  s.endsAt = length === null ? null : ctx.now + length;
}

/** Applies at most one thing that has become true. Returns whether anything changed. */
function settle(s: RoomState, ctx: Context, metrics: string[]): boolean {
  const { now, durations: d } = ctx;
  const host = s.hostId ? byId(s, s.hostId) : undefined;
  if (!host || (!host.connected && now >= host.disconnectedAt + d.handover)) {
    const heir = longestConnected(s);
    if (heir) {
      s.hostId = heir.id;
      return true;
    }
  }
  if (!inGame(s)) return false;

  const enough = online(s).length >= needed(s);
  if (!enough && !s.paused) {
    s.paused = { elapsed: now - s.startedAt, remaining: (s.endsAt ?? now) - now };
    s.endsAt = null;
    return true;
  }
  if (enough && s.paused) {
    s.startedAt = now - s.paused.elapsed;
    s.endsAt = now + s.paused.remaining;
    s.paused = null;
    return true;
  }
  if (s.paused) return false;

  const cut = cutoff(s, d);
  if ((cut === null || now < cut) && !everyoneDone(s, now, d)) return false;
  advance(s, ctx, metrics);
  return true;
}

const takesInput = (s: RoomState): boolean => s.phase === 'answering' || s.phase === 'guessing';

const cutoff = (s: RoomState, d: Durations): number | null =>
  s.endsAt === null ? null : s.endsAt + (takesInput(s) ? d.late : 0);

/** People we are still waiting for in an input phase. */
function missing(s: RoomState): Player[] {
  const r = current(s);
  if (!r || !takesInput(s)) return [];
  const ids = s.phase === 'answering' ? r.participants : r.circle;
  return ids.filter((id) => !isDone(s, r, id)).map((id) => byId(s, id)).filter((p): p is Player => !!p && !p.left);
}

export function isDone(s: RoomState, r: Round, id: string): boolean {
  if (s.phase === 'answering') return r.answers[id] !== undefined;
  return Object.keys(r.guesses[id] ?? {}).length >= guessTargets(r.circle, id).length;
}

const everyoneDone = (s: RoomState, now: number, d: Durations): boolean =>
  takesInput(s) && now < s.endsAt! - d.lastCall && !missing(s).some((p) => p.connected || now < p.disconnectedAt + d.blink);

function advance(s: RoomState, ctx: Context, metrics: string[]) {
  const d = ctx.durations;
  const r = current(s)!;
  switch (s.phase) {
    case 'modeCard':
      for (const p of s.players) if (p.bot && r.participants.includes(p.id)) r.answers[p.id] = botAnswer(r.prompt, ctx.rng);
      enter(s, 'answering', r.mode === 'bluff' ? d.bluffAnswer : d.answer, ctx);
      break;
    case 'answering':
      if (r.mode === 'bluff') r.circle = shuffle(r.participants.filter((id) => r.answers[id] !== undefined), ctx.rng);
      if (r.circle.length >= MIN_BLUFF) enter(s, 'guessing', d.guess, ctx);
      else reveal(s, r, ctx);
      break;
    case 'guessing':
      reveal(s, r, ctx);
      break;
    case 'reveal':
      enter(s, 'scores', d.scores, ctx);
      break;
    case 'scores':
      if (s.rounds.length < ROUND_MODES.length) beginRound(s, ctx);
      else {
        enter(s, 'final', null, ctx);
        if (isSmall(s)) break;
        metrics.push('games_finished');
        s.completedAt = ctx.now;
        if (!s.counted.finished) metrics.push('rooms_finished');
        s.counted.finished = true;
      }
      break;
    default:
      break;
  }
}

function reveal(s: RoomState, r: Round, ctx: Context) {
  r.result = score(r);
  enter(s, 'reveal', revealLength(r.result) + ctx.durations.revealIdle, ctx);
}

function score(r: Round): RoundSummary {
  const times = r.double ? 2 : 1;
  if (r.mode === 'match') return scoreMatch(r.participants, r.answers, r.prompt, r.merges, times);
  if (r.mode === 'hide') return scoreHide(r.participants, r.answers, r.prompt, times);
  return scoreBluff(r.participants, r.answers, r.circle, r.guesses, times);
}

/** Deals in everyone here, plus anyone who dropped moments ago: a refresh should not cost a round. */
function beginRound(s: RoomState, ctx: Context) {
  const index = s.rounds.length;
  const dealt = s.players.filter((p) => !p.left && (p.connected || ctx.now - p.disconnectedAt < ctx.durations.blink));
  const people = dealt.filter((p) => !p.bot);
  const mode = (isSmall(s) && people.length < MIN_BLUFF ? SMALL_MODES : ROUND_MODES)[index]!;
  // Bluff is about the people in the room, so bots sit it out.
  const participants = shuffle((mode === 'bluff' ? people : dealt).map((p) => p.id), ctx.rng);
  const prompt = choosePrompt(s, mode, participants.length, ctx);
  s.usedPrompts.push(prompt.id);
  s.rounds.push({
    mode, prompt, participants, double: index === ROUND_MODES.length - 1,
    answers: {}, circle: [], guesses: {}, merges: [], result: null,
  });
  enter(s, 'modeCard', ctx.durations.modeCard, ctx);
}

function choosePrompt(s: RoomState, mode: Mode, players: number, ctx: Context): Prompt {
  // A Hide list shorter than this leaves too few places to hide. Better to repeat one that fits.
  const roomy = ctx.bank[mode].filter((p) => mode !== 'hide' || (p.accepted?.length ?? 0) >= players * 1.25);
  const all = roomy.length >= 2 ? roomy : ctx.bank[mode];
  let pool = all.filter((p) => !s.usedPrompts.includes(p.id));
  if (!pool.length) {
    // Every prompt has been seen. Start over, but not with one from this game.
    const thisGame = new Set(s.rounds.map((r) => r.prompt.id));
    s.usedPrompts = s.usedPrompts.filter((id) => !all.some((p) => p.id === id) || thisGame.has(id));
    pool = all.filter((p) => !thisGame.has(p.id));
  }
  if (mode === 'hide') {
    const misfit = (p: Prompt) => {
      const ratio = (p.accepted?.length ?? 0) / players;
      return ratio < 1.5 ? 1.5 - ratio : Math.max(0, ratio - 3);
    };
    const best = Math.min(...pool.map(misfit));
    pool = pool.filter((p) => misfit(p) === best);
  }
  return pool[Math.floor(ctx.rng() * pool.length)]!;
}

function shuffle<T>(list: T[], rng: () => number): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** When the room next needs to act. Servers with a phone in the room set their timer to this. */
export function nextWake(s: RoomState, d: Durations, now: number): number {
  const times = [endOfLife(s, d)];
  const host = s.hostId ? byId(s, s.hostId) : undefined;
  if (host && !host.connected && online(s).length) times.push(host.disconnectedAt + d.handover);
  if (inGame(s) && !s.paused) {
    const cut = cutoff(s, d);
    if (cut !== null) times.push(cut);
    const waiting = missing(s);
    if (waiting.length && !waiting.some((p) => p.connected)) {
      const giveUp = Math.max(...waiting.map((p) => p.disconnectedAt + d.blink));
      // After last call nobody can end the round early, so waking for it would spin.
      if (giveUp > now && giveUp < s.endsAt! - d.lastCall) times.push(giveUp);
    }
  }
  return Math.min(...times);
}

/** When the room is deleted, unless someone does something first. */
export const endOfLife = (s: RoomState, d: Durations): number => s.lastActivity + (s.players.length || s.rounds.length ? d.expire : d.unused);
export const expired = (s: RoomState, now: number, d: Durations): boolean => now >= endOfLife(s, d);
