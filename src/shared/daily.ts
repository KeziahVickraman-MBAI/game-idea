import { BRAND } from './brand';
import { acceptedAnswer, canonical } from './matching';
import type { Mode, Prompt, PromptBank } from './prompts';

/** Below this many answers a prompt shows no percentage, count or score. */
export const MIN_CROWD = 30;
/** An answer's wording is public only once this many people gave it. */
export const MIN_PUBLIC = 5;
export const PROFILE_DAYS = 10;
export const KEEP_LINK_DAYS = 90;
const DAY_MS = 24 * 3_600_000;

export const dayOf = (now: number): string => new Date(now).toISOString().slice(0, 10);
export const addDays = (day: string, n: number): string => dayOf(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS);
export const nextMidnight = (now: number): number => (Math.floor(now / DAY_MS) + 1) * DAY_MS;

export function isDay(raw: string): boolean {
  if (!/^[12]\d{3}-\d\d-\d\d$/.test(raw)) return false;
  const t = Date.parse(`${raw}T00:00:00Z`);
  return !Number.isNaN(t) && dayOf(t) === raw;
}

export const dayLabel = (day: string): string =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/**
 * Three Match and two Hide, walking through the approved list in order.
 * Neighbouring days never share a prompt while the bank has 6 Match and 4 Hide.
 */
export function promptsFor(day: string, bank: PromptBank): Prompt[] {
  const n = Math.floor(Date.parse(`${day}T00:00:00Z`) / DAY_MS);
  const m = (i: number) => bank.match[(n * 3 + i) % bank.match.length]!;
  const h = (i: number) => bank.hide[(n * 2 + i) % bank.hide.length]!;
  return [m(0), h(0), m(1), h(1), m(2)];
}

/**
 * Gives a word and its plural the same key. The key is never shown, so it only has to be
 * consistent: "excuse" and "excuses" both become "excus".
 */
function foldPlural(w: string): string {
  if (w === 'axe') return 'ax';
  if (w.length < 4 || w === 'news') return w;
  if (/^(?:gas|lens)es$/.test(w)) return w === 'gases' ? 'gas' : 'len';
  if (/(?:menu|guru|emu|tutu|haiku|tofu)s$/.test(w)) return w.slice(0, -1);
  if (w.length > 4 && /[^aeiou]ies?$/.test(w)) return w.replace(/ies?$/, 'y');
  if (/zz(?:es)?$/.test(w)) return w.replace(/z(?:es)?$/, '');
  if (/(?:x|ch|sh|ss)es$|(?:x|ch)e$/.test(w)) return w.replace(/es?$/, '');
  if (w.length > 4 && /(?:[^aeiouh]|ch)oes$|[^aeiouh]oe$/.test(w)) return w.replace(/es?$/, '');
  if (/[^aeo]uses?$/.test(w)) return w.replace(/es?$/, '');
  return /[^su]s$/.test(w) ? w.slice(0, -1) : w;
}

/** The key an answer is counted under, for a wording that has already been normalised. */
export const foldKey = (text: string): string => text.split(' ').map(foldPlural).join(' ');

export interface DailyKey { key: string; variant: string; valid: boolean }

/**
 * The bucket an answer is counted in. Totals grow one answer at a time, so this must not
 * depend on what others wrote. That rules out typo matching for Match, unlike party mode.
 */
export function dailyKey(prompt: Prompt, raw: string): DailyKey | null {
  const variant = canonical(raw, prompt);
  if (variant === '') return null;
  if (prompt.mode === 'hide') {
    const accepted = acceptedAnswer(raw, prompt);
    return accepted ? { key: accepted, variant: accepted, valid: true } : { key: variant, variant, valid: false };
  }
  return { key: foldKey(variant), variant, valid: true };
}

export interface Standing { valid: boolean; /** People who gave this answer, you included. */ same: number; answers: number }

export const share = (s: Standing): number => Math.round((100 * s.same) / s.answers);

/** Match pays the share who agreed. Hide pays the share who did not. Null means too few answers. */
export function dailyScore(mode: Mode, s: Standing): number | null {
  if (s.answers < MIN_CROWD) return null;
  if (!s.valid) return 0;
  return mode === 'hide' ? 100 - share(s) : share(s);
}

export function firstLine(players: number, closed: boolean): string {
  if (closed) return `${players} ${players === 1 ? 'person' : 'people'} answered that day. That’s too few for percentages.`;
  return players <= 1 ? 'You’re the first to answer today.' : `You’re one of the first ${players} to answer.`;
}

const modeName = { match: 'Match', hide: 'Hide', bluff: 'Bluff' } as const;

/** Scores only. No prompts and no answers, so it spoils nothing. */
export function shareText(day: string, rounds: { mode: Mode; score: number | null }[], closed: boolean, origin: string): string {
  const link = `${origin}/daily`;
  if (rounds.some((r) => r.score === null)) return `I answered the ${BRAND} daily, ${dayLabel(day)}\n${link}`;
  const total = rounds.reduce((t, r) => t + r.score!, 0);
  return [
    `${BRAND} daily, ${dayLabel(day)}`,
    `${total} out of ${rounds.length * 100}${closed ? '' : ' so far'}`,
    rounds.map((r) => `${modeName[r.mode]} ${r.score}`).join(', '),
    link,
  ].join('\n');
}

export interface PastAnswer { day: string; mode: Mode; text: string; valid: boolean; same: number; answers: number }
export interface Profile { title: string; facts: string[] }

const mean = (list: number[]): number => list.reduce((a, b) => a + b, 0) / list.length;

/** A light read of a player's own answers. Says nothing about the crowd unless there was one. */
export function buildProfile(past: PastAnswer[]): Profile | null {
  if (new Set(past.map((p) => p.day)).size < PROFILE_DAYS) return null;
  const facts: string[] = [];
  const words = mean(past.map((p) => p.text.trim().split(/\s+/).length));
  facts.push(`You answer in about ${words < 1.5 ? 'one word' : `${Math.round(words)} words`}.`);
  const hides = past.filter((p) => p.mode === 'hide');
  if (hides.length) facts.push(`${Math.round((100 * hides.filter((p) => p.valid).length) / hides.length)}% of your Hide answers were on the list.`);

  const shares = past.filter((p) => p.mode === 'match' && p.answers >= MIN_CROWD).map(share);
  if (shares.length < 10) return { title: 'Still a mystery', facts: [...facts, 'Not enough people have played on your days to compare you with anyone yet.'] };
  const average = Math.round(mean(shares));
  facts.unshift(`On Match, ${average}% of players gave your answer on average.`);
  return { title: average >= 25 ? 'In step with the crowd' : average <= 8 ? 'Off on your own' : 'A foot in each camp', facts };
}
