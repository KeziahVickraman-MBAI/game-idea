import { BOT_NAMES, botAnswer } from '../bots';
import { cleanText, uniqueName } from '../clean';
import type { Mode, Prompt } from '../prompts';
import type { Intent, RoomError } from '../protocol';
import { revealLength } from '../reveal';
import type { Fact } from '../night';
import { awards, guessTargets, MIN_BLUFF, rank, scoreBluff, scoreHide, scoreMatch, type RoundSummary } from '../scoring';
import { byId, enter, MAX_PLAYERS, nightOn, online, shuffle, type Context, type Durations, type Player, type RoomState, type Round } from '../state';
import type { RoomView } from '../view';
import { GAMES } from './catalogue';
import type { GameModule } from './module';

export const ROUND_MODES: readonly Mode[] = ['match', 'hide', 'match', 'bluff', 'match', 'hide', 'bluff'];
/** The shorter game inside a night. */
export const NIGHT_MODES: readonly Mode[] = ['match', 'hide', 'bluff', 'match'];
/** What a game started with fewer than 3 plays instead, while there are too few to guess who wrote what. */
const SMALL_MODES: readonly Mode[] = ['match', 'hide', 'match', 'hide', 'match', 'hide', 'match'];

const MIN = GAMES.sameish.min;
const isSmall = (s: RoomState): boolean => (s.needs ?? MIN) < MIN;
const current = (s: RoomState): Round | undefined => s.rounds.at(-1);
/** Which rounds this game has. Rooms saved before there was a choice all had seven. */
const roundsOf = (s: RoomState): readonly Mode[] => s.modes ?? ROUND_MODES;
const takesInput = (s: RoomState): boolean => s.phase === 'answering' || s.phase === 'guessing';

function start(s: RoomState, ctx: Context, metrics: string[]): void {
  if (nightOn(s)) {
    // A game inside a night says nothing about whether groups play Sameish again, so it is counted apart.
    s.modes = [...NIGHT_MODES];
    s.rounds = [];
    return beginRound(s, ctx);
  }
  delete s.modes;
  // Small games are mostly someone trying it out, so they stay out of the numbers that judge it.
  metrics.push(isSmall(s) ? 'small_games_started' : 'games_started');
  if (s.phase === 'final' && !isSmall(s)) metrics.push('games_replayed');
  if (!isSmall(s) && !s.counted.replayed && s.completedAt !== null && ctx.now - s.completedAt <= ctx.durations.again && sameGroup(s)) {
    s.counted.replayed = true;
    metrics.push('groups_replayed');
  }
  s.completedAt = null;
  if (s.needs === 1) addBots(s, ctx);
  s.rounds = [];
  beginRound(s, ctx);
}

function intent(s: RoomState, me: Player, i: Intent, ctx: Context): RoomError | undefined {
  const { id } = me;
  const host = s.hostId === id;
  const r = current(s);
  if ('round' in i && i.round !== s.rounds.length - 1) return 'stale';

  switch (i.type) {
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

    default:
      return 'invalid';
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

/** People we are still waiting for in an input phase. */
function missing(s: RoomState): Player[] {
  const r = current(s);
  if (!r || !takesInput(s)) return [];
  const ids = s.phase === 'answering' ? r.participants : r.circle;
  return ids.filter((id) => !isDone(s, r, id)).map((id) => byId(s, id)).filter((p): p is Player => !!p && !p.left);
}

function isDone(s: RoomState, r: Round, id: string): boolean {
  if (s.phase === 'answering') return r.answers[id] !== undefined;
  return Object.keys(r.guesses[id] ?? {}).length >= guessTargets(r.circle, id).length;
}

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
      if (s.rounds.length < roundsOf(s).length) beginRound(s, ctx);
      else {
        enter(s, 'final', null, ctx);
        if (isSmall(s) || nightOn(s)) break;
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
  const mode = (isSmall(s) && people.length < MIN_BLUFF ? SMALL_MODES : roundsOf(s))[index]!;
  // Bluff is about the people in the room, so bots sit it out.
  const participants = shuffle((mode === 'bluff' ? people : dealt).map((p) => p.id), ctx.rng);
  const prompt = choosePrompt(s, mode, participants.length, ctx);
  s.usedPrompts.push(prompt.id);
  s.rounds.push({
    mode, prompt, participants, double: index === roundsOf(s).length - 1,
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


function view(s: RoomState, me: string): Partial<RoomView> {
  const r = current(s);
  if (s.phase === 'final') {
    const ids = s.players.map((p) => p.id).filter((id) => s.rounds.some((x) => x.result && x.participants.includes(id)));
    return {
      final: {
        ranking: rank(Object.fromEntries(ids.map((id) => [id, points(s, id)]))),
        awards: awards(s.rounds.flatMap((x) => (x.result ? [x.result] : []))),
      },
    };
  }
  if (!r) return {};
  const seats = s.players.map((p) => p.id).filter((id) => r.participants.includes(id));
  const active = s.phase === 'guessing' ? seats.filter((id) => r.circle.includes(id)) : seats;
  const round: NonNullable<RoomView['round']> = {
    index: s.rounds.length - 1,
    total: roundsOf(s).length,
    mode: r.mode,
    double: r.double,
    participants: seats,
    active,
    // Seat order, so neither list hints at who sits where in the Bluff circle.
    lockedIn: takesInput(s) ? active.filter((id) => isDone(s, r, id)) : [],
  };
  if (s.phase !== 'modeCard') round.text = r.prompt.text;
  if (r.answers[me] !== undefined) round.yourAnswer = r.answers[me];
  if (s.phase === 'guessing') {
    round.guessItems = guessTargets(r.circle, me).map((author, slot) => ({
      slot, text: r.answers[author] ?? '', guess: r.guesses[me]?.[slot] ?? null,
    }));
  }
  if (r.result && (s.phase === 'reveal' || s.phase === 'scores')) {
    round.result = r.result;
    round.canUndo = r.merges.length > 0;
  }
  return { round };
}

/** This round's points stay out until its reveal is over. */
function points(s: RoomState, id: string): number {
  const scored = s.phase === 'reveal' ? s.rounds.slice(0, -1) : s.rounds;
  return scored.reduce((sum, r) => sum + (r.result?.points[id] ?? 0), 0);
}

/** Whose answer each person shared most, when there is one clear winner. */
function facts(s: RoomState): Fact[] {
  const shared = new Map<string, Map<string, number>>();
  for (const r of s.rounds) {
    if (r.result?.mode !== 'match') continue;
    for (const g of r.result.groups) {
      for (const a of g.members) for (const b of g.members) {
        if (a.playerId === b.playerId) continue;
        const mine = shared.get(a.playerId) ?? new Map<string, number>();
        shared.set(a.playerId, mine.set(b.playerId, (mine.get(b.playerId) ?? 0) + 1));
      }
    }
  }
  return [...shared].flatMap(([id, others]) => {
    const [top, second] = [...others].sort((x, y) => y[1] - x[1]);
    const name = byId(s, id)?.name;
    return name && top && top[1] >= 2 && top[1] > (second?.[1] ?? 0) ? [{ text: `Who matched with ${name} ${top[1] === 2 ? 'twice' : `${top[1]} times`}?`, answer: top[0] }] : [];
  });
}

export const sameish: GameModule = {
  id: 'sameish',
  phases: ['modeCard', 'answering', 'guessing', 'reveal', 'scores'],
  busy: ['answering', 'guessing'],
  pauses: true,
  start,
  intent,
  cutoff: (s, d) => (s.endsAt === null ? null : s.endsAt + (takesInput(s) ? d.late : 0)),
  early: (s, { now, durations: d }) =>
    takesInput(s) && now < s.endsAt! - d.lastCall && !missing(s).some((p) => p.connected || now < p.disconnectedAt + d.blink),
  advance,
  wake(s, d: Durations, now) {
    const waiting = missing(s);
    if (!waiting.length || waiting.some((p) => p.connected)) return [];
    const giveUp = Math.max(...waiting.map((p) => p.disconnectedAt + d.blink));
    // After last call nobody can end the round early, so waking for it would spin.
    return giveUp > now && giveUp < s.endsAt! - d.lastCall ? [giveUp] : [];
  },
  played: (s, id) => s.rounds.some((r) => r.participants.includes(id)),
  view,
  highlights: (s) => awards(s.rounds.flatMap((r) => (r.result ? [r.result] : []))).filter((a) => a.kind === 'inSync')
    .map((a) => ({ title: 'Most in sync', text: `Matched ${a.value} ${a.value === 1 ? 'time' : 'times'}`, who: a.players, rank: a.value })),
  facts,
  score: points,
};
