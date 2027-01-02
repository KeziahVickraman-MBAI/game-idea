import * as v from 'valibot';
import type { Word } from '../prompts';
import type { Intent, RoomError } from '../protocol';
import { byId, enter, seated, shuffle, type Context, type Player, type RoomState } from '../state';
import type { CharadesView, RoomView } from '../view';
import type { Pack } from './catalogue';
import { draw } from './draw';
import type { GameModule } from './module';

export interface CharadesOptions { style: 'act' | 'headsup'; teams: boolean; pack: Pack | 'all' }
export const CHARADES_DEFAULTS: CharadesOptions = { style: 'act', teams: false, pack: 'all' };

interface Shown { id: string; text: string; got: boolean }
interface Turn { player: string; words: Shown[] }

export interface CharadesState extends CharadesOptions {
  /** The two sides, if there are any. The first is never the smaller one. */
  sides: [string[], string[]] | null;
  /** Turns still to come. The first is the one on now. */
  order: string[];
  done: Turn[];
  /** Words in this turn. The last one is on screen while the clock runs. */
  words: Shown[];
}

/** Words that would make a turn one to remember, and so the target for a group with no teams. */
const PAR = 3;
/** Two teams need two people each. */
export const TEAMS_FROM = 4;

const step = v.pipe(v.number(), v.integer(), v.minValue(0));
const card = v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(500));
export const charadesIntents = [
  v.strictObject({ type: v.literal('charades.begin'), step }),
  /** Got it, or pass. `card` is the word it is about. */
  v.strictObject({ type: v.literal('charades.mark'), step, card, got: v.boolean() }),
  /** Puts a wrong tap right once the turn is over. */
  v.strictObject({ type: v.literal('charades.fix'), step, card, got: v.boolean() }),
  /** The performer sits this one out, or the host moves past a phone that is away. */
  v.strictObject({ type: v.literal('charades.skip'), step }),
  v.strictObject({ type: v.literal('charades.next'), step }),
] as const;

const performerOf = (c: CharadesState): string => c.order[0]!;
const wordsGot = (words: Shown[]): number => words.filter((w) => w.got).length;

function start(s: RoomState, ctx: Context): void {
  const options = s.options?.charades ?? CHARADES_DEFAULTS;
  const here = shuffle(seated(s).map((p) => p.id), ctx.rng);
  const teams = options.teams && here.length >= TEAMS_FROM;
  const sides: CharadesState['sides'] = teams ? [here.filter((_, i) => i % 2 === 0), here.filter((_, i) => i % 2 === 1)] : null;
  // Dealing alternately also makes the turns alternate.
  s.charades = { ...CHARADES_DEFAULTS, ...options, teams, sides, order: here, done: [], words: [] };
  enter(s, 'ready', null, ctx);
}

/** Shows the next word. False when there is none this turn has not had. */
function deal(s: RoomState, c: CharadesState, ctx: Context): boolean {
  const inPack = ctx.bank.charades.filter((w: Word) => c.pack === 'all' || w.pack === c.pack);
  const word = draw(s, inPack.length ? inPack : ctx.bank.charades, c.words.map((w) => w.id), ctx.rng);
  if (word) c.words.push({ id: word.id, text: word.text, got: false });
  return word !== null;
}

function endTurn(s: RoomState, c: CharadesState, ctx: Context): void {
  enter(s, 'turnOver', ctx.durations.turnOver, ctx);
  c.done.push({ player: c.order.shift()!, words: c.words });
  c.words = [];
}

function nextTurn(s: RoomState, c: CharadesState, ctx: Context): void {
  enter(s, c.order.length ? 'ready' : 'final', null, ctx);
}

function intent(s: RoomState, me: Player, i: Intent, ctx: Context): RoomError | undefined {
  const c = s.charades;
  if (!c) return 'wrongPhase';
  const host = s.hostId === me.id;
  if ('step' in i && i.step !== s.step) return 'stale';

  switch (i.type) {
    case 'charades.begin':
      if (s.phase !== 'ready') return 'wrongPhase';
      if (me.id !== performerOf(c)) return 'notYours';
      enter(s, 'countdown', ctx.durations.countdown, ctx);
      return;
    case 'charades.mark': {
      if (s.phase !== 'acting') return 'wrongPhase';
      if (me.id !== performerOf(c)) return 'notYours';
      if (i.card !== c.words.length - 1) return 'stale';
      c.words.at(-1)!.got = i.got;
      if (!deal(s, c, ctx)) endTurn(s, c, ctx);
      return;
    }
    case 'charades.fix': {
      if (s.phase !== 'turnOver') return 'wrongPhase';
      const last = c.done.at(-1)!;
      if (me.id !== last.player && !host) return 'notYours';
      const word = last.words[i.card];
      if (!word) return 'invalid';
      word.got = i.got;
      s.endsAt = Math.max(s.endsAt ?? 0, ctx.now + ctx.durations.turnOver);
      return;
    }
    case 'charades.skip': {
      if (s.phase !== 'ready') return 'wrongPhase';
      const performer = performerOf(c);
      if (me.id !== performer) {
        // If it is the host everyone is waiting for, anyone can say so. A host whose phone drops is replaced soon enough.
        if (!host && performer !== s.hostId) return 'notYours';
        if (!host && !byId(s, performer)?.connected) return 'invalid';
        if (byId(s, performer)?.connected && ctx.now < s.startedAt + ctx.durations.slow) return 'invalid';
      }
      c.order.shift();
      nextTurn(s, c, ctx);
      return;
    }
    case 'charades.next':
      if (s.phase !== 'turnOver') return 'wrongPhase';
      if (!host && me.id !== c.done.at(-1)?.player) return 'notYours';
      nextTurn(s, c, ctx);
      return;
    default:
      return 'invalid';
  }
}

function advance(s: RoomState, ctx: Context): void {
  const c = s.charades!;
  if (s.phase === 'countdown') {
    enter(s, 'acting', ctx.durations.acting, ctx);
    if (!deal(s, c, ctx)) endTurn(s, c, ctx);
  } else if (s.phase === 'acting') endTurn(s, c, ctx);
  else if (s.phase === 'turnOver') nextTurn(s, c, ctx);
}

/** What one person has got so far, including the turn that is on. */
function gotBy(s: RoomState, c: CharadesState, id: string): number {
  const live = s.phase === 'acting' && performerOf(c) === id ? wordsGot(c.words) : 0;
  return live + c.done.filter((t) => t.player === id).reduce((n, t) => n + wordsGot(t.words), 0);
}

function view(s: RoomState, me: string): Partial<RoomView> {
  const c = s.charades;
  if (!c) return {};
  const over = s.phase === 'turnOver';
  const last = c.done.at(-1);
  const total = c.done.length + c.order.length;
  const everyone = [...new Set([...c.done.map((t) => t.player), ...c.order])];
  const sum = (ids: string[]) => ids.reduce((n, id) => n + gotBy(s, c, id), 0);
  const out: CharadesView = {
    style: c.style,
    performer: (over || s.phase === 'final' ? last?.player : c.order[0]) ?? '',
    next: c.order[over ? 0 : 1] ?? null,
    turn: Math.min(total, c.done.length + (over || s.phase === 'final' ? 0 : 1)),
    total,
    score: sum(everyone),
    target: total * PAR,
  };
  if (c.sides) {
    const scores = c.sides.map(sum);
    const turns = c.sides.map((ids) => c.done.filter((t) => ids.includes(t.player)).length);
    const known = new Set(s.players.map((p) => p.id));
    out.teams = c.sides.map((players, i) => ({ players: players.filter((id) => known.has(id)), score: scores[i]!, turns: turns[i]! }));
    // Sides can have different numbers of turns, so what counts is words per turn.
    const rate = scores.map((n, i) => n * (turns[1 - i] || 1));
    if (s.phase === 'final') out.winner = rate[0] === rate[1] ? null : rate[0]! > rate[1]! ? 0 : 1;
  }
  if (s.phase === 'acting') {
    out.got = wordsGot(c.words);
    // The one phone that needs the word. In Heads up that is the guesser's, which faces the others.
    if (me === performerOf(c)) {
      out.card = c.words.length - 1;
      out.word = c.words.at(-1)!.text;
    }
  }
  if (over && last) out.words = last.words.map(({ text, got }) => ({ text, got }));
  if (s.phase === 'final') out.turns = c.done.map((t) => ({ player: t.player, got: wordsGot(t.words) })).sort((a, b) => b.got - a.got);
  return { charades: out };
}

export const charades: GameModule = {
  id: 'charades',
  phases: ['ready', 'countdown', 'acting', 'turnOver'],
  busy: ['countdown', 'acting'],
  // Phones sleep while people watch the actor. Only the performer's matters, and the clock handles that.
  pauses: false,
  start,
  intent,
  cutoff: (s, d) => (s.endsAt === null ? null : s.endsAt + (s.phase === 'acting' ? d.late : 0)),
  early: () => false,
  advance,
  wake: () => [],
  joined(s, p) {
    const c = s.charades!;
    c.order.push(p.id);
    if (c.sides) c.sides[c.sides[0].length > c.sides[1].length ? 1 : 0].push(p.id);
  },
  left(s, p, ctx) {
    const c = s.charades!;
    const performing = performerOf(c) === p.id && s.phase !== 'turnOver';
    if (performing && s.phase === 'acting') endTurn(s, c, ctx);
    else c.order = c.order.filter((id) => id !== p.id);
    // Someone who never had a turn isn't on a side any more. Someone who did still counts for theirs.
    if (c.sides && !c.done.some((t) => t.player === p.id)) c.sides = [c.sides[0].filter((id) => id !== p.id), c.sides[1].filter((id) => id !== p.id)];
    // A side with nobody left can't play, so the rest carry on together.
    const here = (id: string) => id !== p.id && byId(s, id)?.left === false;
    if (c.sides && c.order.length && c.sides.some((side) => !side.some(here))) Object.assign(c, { sides: null, teams: false });
    if (performing && s.phase !== 'turnOver') nextTurn(s, c, ctx);
  },
  played: (s, id) => s.charades?.done.some((t) => t.player === id) ?? false,
  view,
  stopped(s) {
    const c = s.charades!;
    // Words already guessed still count. A turn with none was never really taken.
    if (s.phase === 'acting' && wordsGot(c.words)) c.done.push({ player: c.order.shift()!, words: c.words });
  },
  highlights(s) {
    const best = s.charades!.done.map((t) => ({ who: t.player, got: wordsGot(t.words) })).sort((a, b) => b.got - a.got)[0];
    if (!best?.got) return [];
    const tied = s.charades!.done.filter((t) => wordsGot(t.words) === best.got).map((t) => t.player);
    return [{ title: 'Best charades run', text: `${best.got} ${best.got === 1 ? 'word' : 'words'} in one turn`, who: tied.length > 3 ? [] : tied, rank: best.got }];
  },
  facts(s) {
    const c = s.charades!;
    const verb = c.style === 'act' ? 'acted out' : 'guessed';
    // One word somebody got, and whose turn it was. Words that came up in two turns would have two right answers.
    const turns = (text: string) => c.done.filter((t) => t.words.some((w) => w.text === text)).length;
    return c.done.flatMap((t) => t.words.filter((w) => w.got && turns(w.text) === 1).slice(0, 1).map((w) => ({ text: `Who ${verb} “${w.text}”?`, answer: t.player })));
  },
  score: (s, id) => (s.charades ? gotBy(s, s.charades, id) : 0),
};
