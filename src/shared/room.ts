import { cleanName, uniqueName } from './clean';
import { GAMES, type GameId } from './games/catalogue';
import { CHARADES_DEFAULTS } from './games/charades';
import { inGame, moduleOf } from './games/index';
import {
  bonusStep, bonusWake, clearGames, forget, goodbye, nightRunning, noNight, onward, pick, refreshLineup, remember, setLineup, toBridge, toRecap,
} from './night';
import type { Intent, RoomError } from './protocol';
import { byId, enter, gameOf, MAX_PLAYERS, nightOn, online, seated, type Context, type Durations, type Player, type RoomState } from './state';

export { ROUND_MODES } from './games/sameish';
export { DURATIONS, MAX_PLAYERS } from './state';
export type { Context, Durations, Phase, Player, RoomState, Round } from './state';

export const MIN_PLAYERS = GAMES.sameish.min;

export type RoomEvent =
  | { type: 'join'; id: string; token: string; name: string; returning: boolean }
  | { type: 'connect'; id: string }
  /** `at` is when the phone was last heard from, if that was earlier. */
  | { type: 'disconnect'; id: string; at?: number }
  | { type: 'intent'; id: string; intent: Intent }
  | { type: 'tick' };

export interface Reduced { state: RoomState; changed: boolean; metrics: string[]; error?: RoomError }

/** What the home page asked for. Nothing means a room for Sameish, as it always did. */
export interface RoomPlan { night?: boolean; game?: GameId }

export function createRoom(code: string, now: number, plan: RoomPlan = {}): RoomState {
  return {
    ...(plan.night ? { night: noNight(true) } : {}), ...(plan.game ? { game: plan.game } : {}),
    code, lastActivity: now, phase: 'lobby', startedAt: now, endsAt: null, paused: null,
    hostId: null, players: [], rounds: [], usedPrompts: [], founderId: null, founderAway: false, counted: {}, completedAt: null,
  };
}

export const needed = (s: RoomState): number => s.needs ?? MIN_PLAYERS;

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
  if (s.phase === 'final' && old.phase !== 'final') {
    remember(s);
    moduleOf(s).close?.(s);
  }
  if (event.type !== 'tick') refreshLineup(s);
  if (s.phase === 'recap' && old.phase !== 'recap') metrics.push('nights_finished');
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
      // Phones sleep during a long night. It is still theirs to run.
      if (nightRunning(s) && s.night!.leader === p.id) s.hostId = p.id;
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
  if (seated().length >= MAX_PLAYERS && bot) remove(s, bot, ctx);
  if (seated().length >= MAX_PLAYERS) {
    const gone = seated().filter((p) => !p.connected).sort((a, b) => a.disconnectedAt - b.disconnectedAt)[0];
    if (inGame(s) || nightRunning(s) || !gone) return 'full';
    remove(s, gone, ctx);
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
  if (inGame(s)) moduleOf(s).joined?.(s, s.players.at(-1)!, ctx);
}

/** Players who have scored stay on the board. Anyone else disappears. */
function remove(s: RoomState, p: Player, ctx: Context) {
  // Gone first, so nothing that follows can deal them back in.
  Object.assign(p, { left: true, connected: false });
  if (inGame(s)) moduleOf(s).left?.(s, p, ctx);
  // Only a game that is on, or its results, still has a board to stay on.
  if (!((inGame(s) || s.phase === 'final') && moduleOf(s).played(s, p.id))) s.players = s.players.filter((x) => x !== p);
  goodbye(s, p.id, ctx);
  if (s.founderId === p.id) s.founderId = null;
  if (s.hostId === p.id) s.hostId = longestConnected(s)?.id ?? null;
}

const longestConnected = (s: RoomState): Player | undefined =>
  online(s).sort((a, b) => a.connectedSince - b.connectedSince)[0];

function intent(s: RoomState, id: string, i: Intent, ctx: Context, metrics: string[]): RoomError | undefined {
  const me = byId(s, id);
  if (!me || me.left) return 'invalid';
  const host = s.hostId === id;

  switch (i.type) {
    case 'set': {
      if (!host) return 'notHost';
      const running = nightRunning(s);
      if (inGame(s) || (running && s.phase !== 'bridge')) return 'wrongPhase';
      const { game, night, mood, minutes, style, teams, pack, group, rounds } = i;
      // Once the night is going, only how the next game is played is still open.
      if (running && (game ?? night ?? mood ?? minutes ?? group) !== undefined) return 'wrongPhase';
      if (s.phase === 'final' || s.phase === 'recap') toLobby(s, ctx);
      if (game) s.game = game;
      if (night !== undefined) s.night = { ...(s.night ?? noNight(night)), on: night };
      if (s.night && (mood || minutes || group)) Object.assign(s.night, defined({ mood, minutes }), { edited: false });
      s.options = { ...s.options, ...defined({ group, rounds }), charades: { ...CHARADES_DEFAULTS, ...s.options?.charades, ...defined({ style, teams, pack }) } };
      return;
    }

    case 'lineup':
      if (!host) return 'notHost';
      if (s.phase !== 'lobby' || !nightOn(s)) return 'wrongPhase';
      setLineup(s, i.slots);
      return;

    case 'start': {
      if (!host) return 'notHost';
      // A double tap on "Start the night" must not start the first game as well.
      if (i.step !== undefined && i.step !== (s.step ?? 0)) return 'stale';
      if (inGame(s) || (nightOn(s) && s.phase !== 'lobby' && s.phase !== 'bridge')) return 'wrongPhase';
      if (nightOn(s) && s.phase === 'lobby') {
        if (online(s).length < 2 || !s.night!.lineup.length) return 'needPlayers';
        Object.assign(s.night!, { at: 0, leader: id, played: [], asked: 0, highlights: [], facts: [] });
        metrics.push('nights_started');
        toBridge(s, ctx);
        return;
      }
      const { min } = GAMES[gameOf(s)];
      // Only Sameish has a smaller version, with bots for company.
      if (online(s).length < min && !(i.anyway && gameOf(s) === 'sameish' && !nightOn(s))) return 'needPlayers';
      s.needs = Math.min(min, online(s).length);
      s.players = s.players.filter((p) => !p.left && !p.bot);
      if (gameOf(s) !== 'sameish' || nightOn(s)) metrics.push(`${nightOn(s) ? 'night_' : ''}${gameOf(s)}_started`);
      moduleOf(s).start(s, ctx, metrics);
      return;
    }

    case 'night.next':
      if (!host) return 'notHost';
      if (i.step !== s.step) return 'stale';
      if (!nightOn(s) || !['final', 'bonus', 'bonusReveal'].includes(s.phase)) return 'wrongPhase';
      onward(s, ctx);
      return;

    case 'night.skip':
      if (!host) return 'notHost';
      if (i.step !== s.step) return 'stale';
      if (s.phase !== 'bridge') return 'wrongPhase';
      s.night!.at++;
      toBridge(s, ctx);
      return;

    case 'night.end':
      if (!host) return 'notHost';
      if (i.step !== s.step) return 'stale';
      if (s.phase !== 'bridge' && !(s.phase === 'final' && nightOn(s))) return 'wrongPhase';
      if (s.phase === 'final') s.night!.at++;
      toRecap(s, ctx);
      return;

    case 'bonus.pick':
      if (i.step !== s.step) return 'stale';
      if (s.phase !== 'bonus') return 'wrongPhase';
      return pick(s, me, i.player) ? undefined : 'invalid';

    case 'note.forget':
      return forget(s, id, i.note, ctx) ? undefined : 'invalid';

    case 'lobby':
      if (!host) return 'notHost';
      if (s.phase !== 'recap' && (s.phase !== 'final' || nightOn(s))) return 'wrongPhase';
      toLobby(s, ctx);
      return;

    case 'stop':
      if (!host) return 'notHost';
      if (!inGame(s)) return 'wrongPhase';
      moduleOf(s).stopped?.(s);
      s.paused = null;
      enter(s, 'final', null, ctx);
      return;

    case 'kick': {
      if (!host) return 'notHost';
      if (inGame(s)) return 'wrongPhase';
      const target = byId(s, i.playerId);
      if (!target || target === me) return 'invalid';
      // Asked because they were away. They may have just come back.
      if (i.away && target.connected) return 'invalid';
      remove(s, target, ctx);
      return;
    }

    case 'leave':
      remove(s, me, ctx);
      return;

    case 'end':
      if (!host) return 'notHost';
      if (!s.paused) return 'wrongPhase';
      s.paused = null;
      enter(s, 'final', null, ctx);
      return;

    default:
      return moduleOf(s).intent(s, me, i, ctx);
  }
}

/** Back to choosing, with the same people. Whoever left is gone for good. */
function toLobby(s: RoomState, ctx: Context) {
  clearGames(s);
  delete s.bonus;
  delete s.notes;
  if (s.night) s.night = { ...s.night, at: 0, leader: null, played: [], asked: 0, highlights: [], facts: [] };
  enter(s, 'lobby', null, ctx);
}

/** Only the keys that were sent. */
const defined = <T extends object>(o: T): { [K in keyof T]?: Exclude<T[K], undefined> } =>
  Object.fromEntries(Object.entries(o).filter(([, x]) => x !== undefined)) as { [K in keyof T]?: Exclude<T[K], undefined> };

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
  if (bonusStep(s, ctx)) return true;
  if (!inGame(s)) return false;

  // Somebody's phone may be asleep, but somebody has to be there.
  if (!moduleOf(s).pauses && seated(s).length < GAMES[gameOf(s)].min) {
    moduleOf(s).stopped?.(s);
    enter(s, 'final', null, ctx);
    return true;
  }
  const enough = !moduleOf(s).pauses || online(s).length >= needed(s);
  if (!enough && !s.paused) {
    s.paused = { elapsed: now - s.startedAt, remaining: s.endsAt === null ? null : s.endsAt - now };
    s.endsAt = null;
    return true;
  }
  if (enough && s.paused) {
    s.startedAt = now - s.paused.elapsed;
    s.endsAt = s.paused.remaining === null ? null : now + s.paused.remaining;
    s.paused = null;
    return true;
  }
  if (s.paused) return false;

  const game = moduleOf(s);
  if (game.chore?.(s, ctx)) return true;
  const cut = game.cutoff(s, d);
  if ((cut === null || now < cut) && !game.early(s, ctx)) return false;
  game.advance(s, ctx, metrics);
  return true;
}

/** When the room next needs to act. Servers with a phone in the room set their timer to this. */
export function nextWake(s: RoomState, d: Durations, now: number): number {
  const times = [endOfLife(s, d)];
  const host = s.hostId ? byId(s, s.hostId) : undefined;
  if (host && !host.connected && online(s).length) times.push(host.disconnectedAt + d.handover);
  times.push(...bonusWake(s, d, now));
  if (inGame(s) && !s.paused) {
    const cut = moduleOf(s).cutoff(s, d);
    if (cut !== null) times.push(cut);
    times.push(...moduleOf(s).wake(s, d, now));
  }
  return Math.min(...times);
}

/** When the room is deleted, unless someone does something first. */
export const endOfLife = (s: RoomState, d: Durations): number =>
  s.lastActivity + (s.notes?.length || s.bonus?.note !== undefined || moduleOf(s).holdsText?.(s) ? Math.min(d.expirePrivate, d.expire) : s.players.length || s.rounds.length ? d.expire : d.unused);
export const expired = (s: RoomState, now: number, d: Durations): boolean => now >= endOfLife(s, d);
