import { GAMES, GROUPS, type GameId, type GroupId, type Mood, type NightLength } from './games/catalogue';
import { CHARADES_DEFAULTS } from './games/charades';
import { moduleOf } from './games/index';
import { ENOUGH } from './games/notes';
import { byId, enter, gameOf, nightOn, online, seated, type Context, type Durations, type Player, type RoomState } from './state';
import type { RoomView } from './view';

/** One game in the line-up. */
export interface Slot {
  game: GameId;
  /** Deep: turns each. */
  rounds?: 1 | 2 | 3;
  /** Charades: a second helping is played the other way. */
  style?: 'act' | 'headsup';
}

/** A moment for the recap. Names are copied, since people come and go. Never anything from Deep. */
export interface Highlight { title: string; text: string; who: { name: string; seat: number }[] }

/** Something true about an earlier game that a bonus question can ask. */
export interface Fact { text: string; answer: string }

/** A few words someone chose to keep from their own answer. Seen by nobody else until a question uses them. */
export interface Note { id: number; by: string; text: string }

export interface Night {
  on: boolean;
  mood: Mood | null;
  minutes: NightLength | null;
  lineup: Slot[];
  /** What was really played, for the recap. Skipped games are not on it. */
  played: GameId[];
  /** Bonus questions since the last game. */
  asked: number;
  /** The host has changed the line-up, so it is theirs now. */
  edited: boolean;
  /** Which game is on, or next. */
  at: number;
  /** Who set the night up. Their phone may sleep, but the night stays theirs. */
  leader: string | null;
  highlights: Highlight[];
  facts: (Fact & { from: number })[];
}

export interface Bonus {
  question: string;
  answer: string;
  /** The note it is about, if it is about one. */
  note?: number;
  picks: Record<string, string>;
}

export const noNight = (on: boolean): Night => ({ on, mood: null, minutes: null, lineup: [], played: [], asked: 0, edited: false, at: 0, leader: null, highlights: [], facts: [] });
/** The night is under way: past the lobby and not yet over. */
export const nightRunning = (s: RoomState): boolean => nightOn(s) && s.phase !== 'lobby' && s.phase !== 'recap';

/* ---------- The line-up ---------- */

/** Warm up, peak, wind down. Deep always comes last. */
const SHAPE: Record<GroupId, { warm: GameId; peak: GameId[] }> = {
  new: { warm: 'sameish', peak: ['charades', 'crackit'] },
  friends: { warm: 'charades', peak: ['sameish', 'crackit'] },
  close: { warm: 'sameish', peak: ['charades'] },
  couple: { warm: 'crackit', peak: ['charades'] },
  family: { warm: 'charades', peak: ['crackit', 'sameish'] },
  coworkers: { warm: 'sameish', peak: ['crackit', 'charades'] },
};
const ADDS: Record<Mood, GameId[]> = { loud: ['charades'], clever: ['sameish', 'crackit'], deep: [], surprise: [] };

/** Roughly how long a game takes with this many people. Talking is a guess, and the screen says "about". */
export function minutesOf(slot: Slot, players: number, group: GroupId): number {
  switch (slot.game) {
    case 'sameish': return 4;
    case 'charades': return players * 1.2;
    case 'crackit': return 8;
    case 'deep': return players * (slot.rounds ?? 1) * (GROUPS.find((g) => g.id === group)!.guess ? 1.5 : 1);
  }
}

const plays = (game: GameId, players: number): boolean => players >= GAMES[game].min && players <= GAMES[game].max;

export function buildLineup(group: GroupId, mood: Mood, minutes: NightLength, players: number): Slot[] {
  const can = (g: GameId) => plays(g, players);
  const shape = SHAPE[group];
  const peak = shape.peak.filter(can);
  const adds = ADDS[mood].filter(can);
  const deep: Slot = { game: 'deep', rounds: 1 };
  const cost = (slots: readonly Slot[]) => slots.reduce((t, x) => t + minutesOf(x, players, group), 0);
  const room = minutes * 1.1;
  const quickest = (games: readonly GameId[]) => [...games].sort((a, b) => minutesOf({ game: a }, players, group) - minutesOf({ game: b }, players, group))[0];

  let first: GameId = can(shape.warm) ? shape.warm : peak[0] ?? 'crackit';
  // A big group and a short night: open with whatever is quickest.
  if (cost([{ game: first }, deep]) > room) first = quickest([first, ...peak, ...adds]) ?? first;
  // Still too long, so a game this group is not usually given, if the mood allows it.
  if (!adds.length && cost([{ game: first }, deep]) > minutes * 1.25) first = quickest((['sameish', 'crackit', 'charades'] as const).filter(can)) ?? first;
  const games: GameId[] = [first];
  const fits = (g: GameId) => cost([...games.map((game) => ({ game })), { game: g }, deep]) <= room;
  const add = (g: GameId) => { if (games.at(-1) !== g && fits(g)) games.push(g); };

  // The mood comes first. If there is no time for it as well, it takes the opening.
  if (adds.length && !games.some((g) => adds.includes(g))) {
    const want = adds.find(fits);
    if (want) games.push(want);
    else games[0] = quickest(adds)!;
  }
  const deeper = (to: 2 | 3) => { if (deep.rounds! < to && cost([...games.map((game) => ({ game })), { ...deep, rounds: to }]) <= room) deep.rounds = to; };
  if (mood === 'deep') { deeper(2); deeper(3); }
  for (const g of [...adds, ...peak]) if (!games.includes(g)) add(g);
  deeper(2);
  // A surprise is a game this group is not usually given. So is a half-empty night's spare time.
  const unusual = (['crackit', 'charades', 'sameish'] as const).filter((g) => can(g) && !games.includes(g));
  const length = () => cost([...games.map((game) => ({ game })), { ...deep, rounds: 3 }]);
  for (const g of unusual) if (mood === 'surprise' || length() < minutes * 0.6) add(g);
  // Time left over goes to second helpings, never the same game twice running.
  const again = [...new Set([...adds, ...peak, first, ...games])];
  // Twice over, because a game can only go in again once something else has been between.
  for (const g of [...again, ...again]) if (games.filter((x) => x === g).length < 2) add(g);
  deeper(3);
  return [...games.map((game, i): Slot => (game === 'charades' ? { game, style: games.indexOf(game) === i ? 'act' : 'headsup' } : { game })), deep];
}

/** Makes the line-up again if it is still ours to make. */
export function refreshLineup(s: RoomState): void {
  const n = s.night;
  if (!n?.on || s.phase !== 'lobby' || n.edited) return;
  const group = s.options?.group;
  n.lineup = group && n.mood && n.minutes ? buildLineup(group, n.mood, n.minutes, Math.max(2, seated(s).length)) : [];
}

/** Takes the host's own choice of games. */
export function setLineup(s: RoomState, games: readonly GameId[]): void {
  const n = s.night!;
  // Deep stays as long as it was, even if it was taken out and put back.
  const fresh = (): Slot[] => buildLineup(s.options!.group!, n.mood!, n.minutes!, Math.max(2, seated(s).length));
  const rounds = (n.lineup.find((x) => x.game === 'deep') ?? (s.options?.group && n.mood && n.minutes ? fresh().at(-1) : undefined))?.rounds ?? 1;
  n.lineup = games.map((game, i): Slot => (game === 'deep' ? { game, rounds } : game === 'charades' ? { game, style: games.indexOf(game) === i ? 'act' : 'headsup' } : { game }));
  n.edited = true;
}

/* ---------- Moving through it ---------- */

/** Clears away the last game, so none of it shows on, or leaks into, the next. */
export function clearGames(s: RoomState): void {
  s.players = s.players.filter((p) => !p.left && !p.bot);
  s.rounds = [];
  delete s.modes;
  delete s.charades;
  delete s.crack;
  delete s.deep;
}

/** To the next game this group can play, or to the recap if there is none. */
export function toBridge(s: RoomState, ctx: Context): void {
  const n = s.night!;
  clearGames(s);
  while (n.at < n.lineup.length && !plays(n.lineup[n.at]!.game, seated(s).length)) n.at++;
  const slot = n.lineup[n.at];
  if (!slot) return toRecap(s, ctx);
  s.game = slot.game;
  s.options = {
    ...s.options,
    ...(slot.rounds ? { rounds: slot.rounds } : {}),
    ...(slot.style ? { charades: { ...CHARADES_DEFAULTS, ...s.options?.charades, style: slot.style } } : {}),
  };
  enter(s, 'bridge', null, ctx);
}

/** The end. Everything kept for later goes here, used or not. */
export function toRecap(s: RoomState, ctx: Context): void {
  clearGames(s);
  delete s.bonus;
  delete s.notes;
  s.night!.facts = [];
  enter(s, 'recap', null, ctx);
}

/** Banks what is worth remembering as a game ends, before the game clears itself away. */
export function remember(s: RoomState): void {
  const n = s.night;
  if (!n?.on) return;
  const faces = (ids: readonly string[]) => ids.flatMap((id) => { const p = byId(s, id); return p ? [{ name: p.name, seat: p.seat }] : []; });
  n.played.push(gameOf(s));
  n.asked = 0;
  for (const h of moduleOf(s).highlights?.(s) ?? []) {
    const fresh = { title: h.title, text: h.text, who: faces(h.who) };
    const old = n.highlights.findIndex((x) => x.title === h.title);
    // Two helpings of a game make one line. The better one stays.
    if (old < 0) n.highlights.push(Object.assign(fresh, { rank: h.rank }));
    else if (h.rank > ((n.highlights[old] as { rank?: number }).rank ?? 0)) n.highlights[old] = Object.assign(fresh, { rank: h.rank });
  }
  for (const f of moduleOf(s).facts?.(s) ?? []) {
    // The same question from an earlier game, with another answer, would have two right ones now.
    const same = n.facts.filter((x) => x.text === f.text);
    n.facts = n.facts.filter((x) => x.text !== f.text);
    // It stays, with no answer, so a third game cannot bring it back. Questions without one are never asked.
    n.facts.push({ ...f, answer: same.every((x) => x.answer === f.answer) ? f.answer : '', from: n.at });
  }
}

/** One between games. After the last, one more, since there are no games left to put it between. */
const MOST = { between: 1, closing: 2 };

/** After a game, and after each bonus question, answered or skipped. */
export function onward(s: RoomState, ctx: Context): void {
  const n = s.night!;
  const from = s.phase;
  if (from === 'final') {
    n.at++;
    clearGames(s);
  }
  // Used once, and then it is gone, even if the host skipped it.
  if (s.bonus?.note !== undefined) s.notes = s.notes?.filter((x) => x.id !== s.bonus!.note);
  delete s.bonus;
  const most = n.at >= n.lineup.length ? MOST.closing : MOST.between;
  if (n.asked < most && nextBonus(s, ctx)) return enter(s, 'bonus', ctx.durations.bonus, ctx);
  toBridge(s, ctx);
}

function nextBonus(s: RoomState, ctx: Context): boolean {
  const n = s.night!;
  n.asked++;
  const here = seated(s).map((p) => p.id);
  if (here.length < ENOUGH) return false;
  const note = (s.notes ?? []).find((x) => here.includes(x.by));
  if (note) {
    s.bonus = { question: `Somebody here said “${note.text}”. Who was it?`, answer: note.by, note: note.id, picks: {} };
    return true;
  }
  // Not about the game they just finished. That would be memory, not a callback.
  const open = n.facts.filter((f) => f.from < n.at - 1 && here.includes(f.answer));
  const fact = open[Math.floor(ctx.rng() * open.length)];
  if (!fact) return false;
  n.facts = n.facts.filter((f) => f !== fact);
  s.bonus = { question: fact.text, answer: fact.answer, picks: {} };
  return true;
}

export function pick(s: RoomState, me: Player, choice: string): boolean {
  if (!s.bonus || !seated(s).some((p) => p.id === choice)) return false;
  s.bonus.picks[me.id] = choice;
  return true;
}

/** Deletes a note for good. If its question is on screen, that goes too. */
export function forget(s: RoomState, by: string, id: number, ctx: Context): boolean {
  if (!s.notes?.some((x) => x.id === id && x.by === by)) return false;
  s.notes = s.notes.filter((x) => x.id !== id);
  if (s.bonus?.note === id) onward(s, ctx);
  return true;
}

/** Someone gave up their seat for good. */
export function goodbye(s: RoomState, id: string, ctx: Context): void {
  if (s.notes) s.notes = s.notes.filter((x) => x.by !== id);
  if (s.night?.leader === id) s.night.leader = null;
  if (s.bonus) {
    delete s.bonus.picks[id];
    // If only the speaker's leaving ended a question about kept words, that would name them.
    if (s.bonus.answer === id || (s.phase === 'bonus' && s.bonus.note !== undefined)) onward(s, ctx);
  }
  if (s.phase === 'bridge' && !plays(gameOf(s), seated(s).length)) toBridge(s, ctx);
}

/* ---------- The clock for bonus questions ---------- */

const undecided = (s: RoomState): Player[] => seated(s).filter((p) => s.bonus!.picks[p.id] === undefined);

/** Ends a bonus question when its time is up or everyone here has picked. */
export function bonusStep(s: RoomState, ctx: Context): boolean {
  if (s.phase !== 'bonus' && s.phase !== 'bonusReveal') return false;
  const done = s.phase === 'bonus' && online(s).length > 0 && !undecided(s).some((p) => p.connected || ctx.now < p.disconnectedAt + ctx.durations.blink);
  if (ctx.now < s.endsAt! && !done) return false;
  if (s.phase === 'bonusReveal') {
    onward(s, ctx);
    return true;
  }
  // Used once, and then it is gone.
  if (s.bonus!.note !== undefined) s.notes = s.notes!.filter((x) => x.id !== s.bonus!.note);
  enter(s, 'bonusReveal', ctx.durations.bonusReveal, ctx);
  return true;
}

export function bonusWake(s: RoomState, d: Durations, now: number): number[] {
  if (s.phase !== 'bonus' && s.phase !== 'bonusReveal') return [];
  const times = [s.endsAt!];
  const left = s.phase === 'bonus' ? undecided(s) : [];
  if (left.length && online(s).length && !left.some((p) => p.connected)) {
    const giveUp = Math.max(...left.map((p) => p.disconnectedAt + d.blink));
    if (giveUp > now) times.push(giveUp);
  }
  return times;
}

/* ---------- What phones see ---------- */

export interface NightView {
  mood: Mood | null;
  minutes: NightLength | null;
  lineup: Slot[];
  at: number;
  /** Roughly how long the line-up takes. */
  about: number;
}
export interface BonusView {
  question: string;
  options: string[];
  picked: string[];
  yourPick?: string;
  /** It is about your own words, and you can still take them back. */
  yours?: true;
  /** Once it is over. */
  answer?: string[];
  picks?: { by: string; pick: string }[];
}

export function nightView(s: RoomState, me: string): Pick<RoomView, 'night' | 'notes'> & Partial<RoomView> {
  const n = s.night;
  const out: Pick<RoomView, 'night' | 'notes'> & Partial<RoomView> = {
    night: null,
    notes: (s.notes ?? []).filter((x) => x.by === me).map(({ id, text }) => ({ id, text })),
  };
  if (!n?.on) return out;
  const players = Math.max(2, seated(s).length);
  const about = n.lineup.reduce((t, x) => t + minutesOf(x, players, s.options?.group ?? 'new'), 0);
  out.night = { mood: n.mood, minutes: n.minutes, lineup: n.lineup, at: n.at, about: Math.round(about) };
  const b = s.bonus;
  if (b && (s.phase === 'bonus' || s.phase === 'bonusReveal')) {
    const over = s.phase === 'bonusReveal';
    out.bonus = {
      question: b.question,
      options: seated(s).map((p) => p.id),
      picked: seated(s).map((p) => p.id).filter((id) => b.picks[id] !== undefined),
      ...(b.picks[me] === undefined ? {} : { yourPick: b.picks[me] }),
      ...(b.note !== undefined && b.answer === me && !over ? { yours: true as const } : {}),
      ...(over ? { answer: [b.answer], picks: seated(s).flatMap((p) => (b.picks[p.id] === undefined ? [] : [{ by: p.id, pick: b.picks[p.id]! }])) } : {}),
    };
  }
  if (s.phase === 'recap') out.recap = { items: n.highlights.map(({ title, text, who }) => ({ title, text, who })), games: n.played };
  return out;
}
