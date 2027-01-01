import { acceptedAnswer, groupAnswers, normalise, sameAnswer } from './matching';
import type { Prompt } from './prompts';

export type Points = Record<string, number>;
export type Answers = Record<string, string>;
/** guesser id -> slot (position in guessTargets) -> guessed player id */
export type Guesses = Record<string, Record<number, string>>;

export interface MatchGroup {
  /** Id of the group's first player. Stable enough to name the group in a merge. */
  id: string;
  label: string;
  members: { playerId: string; text: string }[];
}
export interface HideCard {
  playerId: string;
  text: string;
  answer: string | null;
  status: 'safe' | 'crash' | 'invalid';
}
export interface BluffItem {
  authorId: string;
  text: string;
  guesses: { by: string; guess: string; correct: boolean }[];
}

interface Base {
  points: Points;
  noAnswer: string[];
}
export interface MatchSummary extends Base { mode: 'match'; groups: MatchGroup[] }
export interface HideSummary extends Base { mode: 'hide'; cards: HideCard[] }
export interface BluffSummary extends Base {
  mode: 'bluff';
  skipped: boolean;
  items: BluffItem[];
  fooled: Record<string, number>;
}
export type RoundSummary = MatchSummary | HideSummary | BluffSummary;

/** Fewest Bluff answers that make a fair guessing round. */
export const MIN_BLUFF = 3;

const has = (answers: Answers, id: string): boolean => normalise(answers[id] ?? '') !== '';
const zero = (players: string[]): Points => Object.fromEntries(players.map((p) => [p, 0]));

function commonest(texts: string[]): string {
  const count = new Map<string, number>();
  for (const t of texts) count.set(normalise(t), (count.get(normalise(t)) ?? 0) + 1);
  const best = Math.max(...count.values());
  return texts.find((t) => count.get(normalise(t)) === best) ?? '';
}

/**
 * `players` is everyone connected at the start of the round, in a fixed order.
 * Each merge names two players whose groups the host joined.
 */
export function scoreMatch(
  players: string[], answers: Answers, prompt: Prompt, merges: [string, string][], multiplier: number,
): MatchSummary {
  const entries = players.filter((p) => has(answers, p)).map((p) => ({ playerId: p, text: answers[p]! }));
  let groups = groupAnswers(entries, prompt);
  for (const [a, b] of merges) {
    const ga = groups.find((g) => g.some((e) => e.playerId === a));
    const gb = groups.find((g) => g.some((e) => e.playerId === b));
    if (!ga || !gb || ga === gb) continue;
    groups = [...groups.filter((g) => g !== ga && g !== gb), [...ga, ...gb]];
  }
  const order = (id: string) => players.indexOf(id);
  for (const g of groups) g.sort((x, y) => order(x.playerId) - order(y.playerId));
  groups.sort((x, y) => x.length - y.length || order(x[0]!.playerId) - order(y[0]!.playerId));

  const points = zero(players);
  for (const g of groups) {
    const each = players.length > 1 ? Math.round((100 * (g.length - 1)) / (players.length - 1)) : 0;
    for (const e of g) points[e.playerId] = each * multiplier;
  }
  return {
    mode: 'match',
    points,
    noAnswer: players.filter((p) => !has(answers, p)),
    groups: groups.map((g) => ({ id: g[0]!.playerId, label: commonest(g.map((e) => e.text)), members: g })),
  };
}

export function scoreHide(players: string[], answers: Answers, prompt: Prompt, multiplier: number): HideSummary {
  const cards = players.filter((p) => has(answers, p)).map((p) => {
    return { playerId: p, text: answers[p]!, answer: acceptedAnswer(answers[p]!, prompt) };
  });
  const points = zero(players);
  return {
    mode: 'hide',
    points,
    noAnswer: players.filter((p) => !has(answers, p)),
    cards: cards.map((c): HideCard => {
      if (c.answer === null) return { ...c, status: 'invalid' };
      if (cards.some((d) => d !== c && d.answer === c.answer)) return { ...c, status: 'crash' };
      points[c.playerId] = 100 * multiplier;
      return { ...c, status: 'safe' };
    }),
  };
}

/** Whose answers a player guesses: the next min(3, n - 1) around the circle. */
export function guessTargets(circle: string[], playerId: string): string[] {
  const at = circle.indexOf(playerId);
  if (at < 0) return [];
  const n = circle.length;
  return Array.from({ length: Math.min(3, n - 1) }, (_, i) => circle[(at + 1 + i) % n]!);
}

export function scoreBluff(
  players: string[], answers: Answers, circle: string[], guesses: Guesses, multiplier: number,
): BluffSummary {
  const points = zero(players);
  const fooled = zero(circle);
  const skipped = circle.length < MIN_BLUFF;
  const items: BluffItem[] = circle.map((id) => ({ authorId: id, text: answers[id] ?? '', guesses: [] }));
  const noPrompt: Prompt = { id: '', mode: 'bluff', text: '' };
  if (!skipped) {
    for (const by of circle) {
      guessTargets(circle, by).forEach((author, slot) => {
        const guess = guesses[by]?.[slot];
        if (guess === undefined || guess === by || !players.includes(guess)) return;
        // If two people wrote the same thing, naming either of them is right.
        const correct =
          guess === author || (circle.includes(guess) && sameAnswer(answers[guess] ?? '', answers[author] ?? '', noPrompt));
        const winner = correct ? by : author;
        points[winner] = (points[winner] ?? 0) + 50 * multiplier;
        if (!correct) fooled[author] = (fooled[author] ?? 0) + 1;
        items[circle.indexOf(author)]!.guesses.push({ by, guess, correct });
      });
    }
  }
  return { mode: 'bluff', points, noAnswer: players.filter((p) => !circle.includes(p)), skipped, items, fooled };
}

export interface Ranked { id: string; score: number; rank: number }

/** Ties share a rank, and the next rank is skipped (1, 2, 2, 4). */
export function rank(scores: Points): Ranked[] {
  const list = Object.entries(scores).map(([id, score]) => ({ id, score }));
  list.sort((a, b) => b.score - a.score);
  return list.map((e) => ({ ...e, rank: 1 + list.filter((o) => o.score > e.score).length }));
}

export interface Award { kind: 'inSync' | 'hardToRead' | 'loneWolf'; players: string[]; value: number }

/** At most three awards, all from real play. One without a clear holder is left out. */
export function awards(rounds: RoundSummary[]): Award[] {
  const out: Award[] = [];
  const matchRounds = rounds.filter((r) => r.mode === 'match');

  const pairs = new Map<string, { players: string[]; value: number }>();
  const matched = new Map<string, { rounds: number; value: number }>();
  for (const r of matchRounds) {
    for (const g of r.groups) {
      g.members.forEach((m, i) => {
        const seen = matched.get(m.playerId) ?? { rounds: 0, value: 0 };
        matched.set(m.playerId, { rounds: seen.rounds + 1, value: seen.value + g.members.length - 1 });
        for (const other of g.members.slice(i + 1)) {
          const players = [m.playerId, other.playerId].sort();
          const key = players.join('|');
          pairs.set(key, { players, value: (pairs.get(key)?.value ?? 0) + 1 });
        }
      });
    }
  }
  const bestPair = Math.max(0, ...[...pairs.values()].map((p) => p.value));
  const topPairs = [...pairs.values()].filter((p) => p.value === bestPair);
  const synced = [...new Set(topPairs.flatMap((p) => p.players))].sort();
  // Three who all matched each other can share it. Separate tied pairs, or the whole table, cannot.
  const together = topPairs.length === (synced.length * (synced.length - 1)) / 2;
  if (bestPair >= 2 && together && synced.length <= 3 && synced.length < matched.size) {
    out.push({ kind: 'inSync', players: synced, value: bestPair });
  }

  const fooled: Points = {};
  for (const r of rounds) {
    if (r.mode !== 'bluff') continue;
    for (const [id, n] of Object.entries(r.fooled)) fooled[id] = (fooled[id] ?? 0) + n;
  }
  const mostFooled = Math.max(0, ...Object.values(fooled));
  const foxes = Object.keys(fooled).filter((id) => fooled[id] === mostFooled);
  if (mostFooled >= 2 && foxes.length <= 2) out.push({ kind: 'hardToRead', players: foxes, value: mostFooled });

  // Only people who answered every Match round, so joining late cannot win it.
  const steady = [...matched].filter(([, m]) => m.rounds === matchRounds.length);
  if (matchRounds.length >= 2 && steady.length >= 3) {
    const fewest = Math.min(...steady.map(([, m]) => m.value));
    const most = Math.max(...steady.map(([, m]) => m.value));
    const wolves = steady.filter(([, m]) => m.value === fewest).map(([id]) => id);
    if (fewest < most && wolves.length <= 2) out.push({ kind: 'loneWolf', players: wolves, value: fewest });
  }
  return out;
}
