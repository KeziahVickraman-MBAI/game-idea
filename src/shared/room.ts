import { cleanName, uniqueName } from './clean';
import { GAMES } from './games/catalogue';
import { CHARADES_DEFAULTS } from './games/charades';
import { inGame, moduleOf } from './games/index';
import type { Intent, RoomError } from './protocol';
import { byId, enter, gameOf, MAX_PLAYERS, online, seated, type Context, type Durations, type Player, type RoomState } from './state';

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

export function createRoom(code: string, now: number): RoomState {
  return {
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
  if (s.phase === 'final' && old.phase !== 'final') moduleOf(s).close?.(s);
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
  if (seated().length >= MAX_PLAYERS && bot) remove(s, bot, ctx);
  if (seated().length >= MAX_PLAYERS) {
    const gone = seated().filter((p) => !p.connected).sort((a, b) => a.disconnectedAt - b.disconnectedAt)[0];
    if (inGame(s) || !gone) return 'full';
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
  if (inGame(s)) moduleOf(s).left?.(s, p, ctx);
  if (s.phase !== 'lobby' && moduleOf(s).played(s, p.id)) {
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

  switch (i.type) {
    case 'set':
      if (!host) return 'notHost';
      if (inGame(s)) return 'wrongPhase';
      if (i.game && i.game !== gameOf(s)) {
        // Another game's results have no place on the next one's screens.
        s.game = i.game;
        if (s.phase === 'final') toLobby(s, ctx);
      }
      s.options = { ...s.options, ...defined({ group: i.group, rounds: i.rounds }), charades: { ...CHARADES_DEFAULTS, ...s.options?.charades, ...defined({ style: i.style, teams: i.teams, pack: i.pack }) } };
      return;

    case 'start': {
      if (!host) return 'notHost';
      if (inGame(s)) return 'wrongPhase';
      const { min } = GAMES[gameOf(s)];
      // Only Sameish has a smaller version, with bots for company.
      if (online(s).length < min && !(i.anyway && gameOf(s) === 'sameish')) return 'needPlayers';
      s.needs = Math.min(min, online(s).length);
      s.players = s.players.filter((p) => !p.left && !p.bot);
      moduleOf(s).start(s, ctx, metrics);
      return;
    }

    case 'lobby':
      if (!host) return 'notHost';
      if (s.phase !== 'final') return 'wrongPhase';
      toLobby(s, ctx);
      return;

    case 'stop':
      if (!host) return 'notHost';
      if (!inGame(s)) return 'wrongPhase';
      s.paused = null;
      enter(s, 'final', null, ctx);
      return;

    case 'kick': {
      if (!host) return 'notHost';
      if (inGame(s)) return 'wrongPhase';
      const target = byId(s, i.playerId);
      if (!target || target === me) return 'invalid';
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
  s.players = s.players.filter((p) => !p.left && !p.bot);
  s.rounds = [];
  delete s.charades;
  delete s.crack;
  delete s.deep;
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
  if (!inGame(s)) return false;

  // Somebody's phone may be asleep, but somebody has to be there.
  if (!moduleOf(s).pauses && seated(s).length < GAMES[gameOf(s)].min) {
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
  if (inGame(s) && !s.paused) {
    const cut = moduleOf(s).cutoff(s, d);
    if (cut !== null) times.push(cut);
    times.push(...moduleOf(s).wake(s, d, now));
  }
  return Math.min(...times);
}

/** When the room is deleted, unless someone does something first. */
export const endOfLife = (s: RoomState, d: Durations): number =>
  s.lastActivity + (moduleOf(s).holdsText?.(s) ? Math.min(d.expirePrivate, d.expire) : s.players.length || s.rounds.length ? d.expire : d.unused);
export const expired = (s: RoomState, now: number, d: Durations): boolean => now >= endOfLife(s, d);
