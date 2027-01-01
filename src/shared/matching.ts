import { cleanText } from './clean';
import type { Prompt } from './prompts';

/** Lowercase, trim, strip accents and punctuation, and drop a leading a/an/the. */
export function normalise(raw: string): string {
  const base = cleanText(raw).normalize('NFKC').toLowerCase().trim();
  const clean = base
    .normalize('NFD')
    // Only Latin, Greek and Cyrillic marks are accents. Elsewhere they can be vowels.
    .replace(/([\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}])\p{M}+/gu, '$1')
    .normalize('NFC')
    .replace(/['’‘`´]/gu, '')
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ')
    .trim();
  if (clean === '') return base; // emoji or symbols only
  return clean.replace(/^(?:a|an|the) (?=.)/, '');
}

/** The singular forms a word could have. Kept loose: both sides are compared. */
function singulars(word: string): string[] {
  if (word.length < 3 || !word.endsWith('s') || word.endsWith('ss')) return [];
  const out = [word.slice(0, -1)];
  if (/(?:s|x|z|ch|sh|o)es$/.test(word)) out.push(word.slice(0, -2));
  if (/[^aeiou]ies$/.test(word) && word.length > 4) out.push(`${word.slice(0, -3)}y`);
  return out;
}

const pluralEqual = (a: string, b: string): boolean =>
  a === b || singulars(a).includes(b) || singulars(b).includes(a);

/** One insertion, deletion, substitution or swap of neighbours. */
function oneEdit(a: string, b: string): boolean {
  if (a.length > b.length) [a, b] = [b, a];
  if (b.length - a.length > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length !== b.length) return a.slice(i) === b.slice(i + 1);
  if (a.slice(i + 1) === b.slice(i + 1)) return true;
  return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
}

const isWord = (w: string): boolean => /^[\p{L}\p{M}]{5,}$/u.test(w);

const cache = new WeakMap<Prompt, Set<string>>();
function known(prompt: Prompt): Set<string> {
  let set = cache.get(prompt);
  if (!set) {
    const aliases = prompt.aliases ?? {};
    set = new Set([...(prompt.accepted ?? []), ...Object.keys(aliases), ...Object.values(aliases)]);
    cache.set(prompt, set);
  }
  return set;
}

/** Normalise, then swap an alias for the answer it stands for. */
export function canonical(raw: string, prompt: Prompt): string {
  const key = normalise(raw);
  const aliases = prompt.aliases ?? {};
  for (const form of [key, ...singulars(key)]) {
    if (known(prompt).has(form)) return Object.hasOwn(aliases, form) ? aliases[form]! : form;
  }
  return key;
}

function sameCanonical(a: string, b: string, prompt: Prompt): boolean {
  if (a === '' || b === '') return false;
  if (a === b || a.replaceAll(' ', '') === b.replaceAll(' ', '')) return true;
  const as = a.split(' ');
  const bs = b.split(' ');
  if (as.length !== bs.length) return false;
  const typosAllowed = !(known(prompt).has(a) && known(prompt).has(b));
  let typos = 0;
  for (let i = 0; i < as.length; i++) {
    const x = as[i]!;
    const y = bs[i]!;
    if (pluralEqual(x, y)) continue;
    if (!typosAllowed || ++typos > 1 || !isWord(x) || !isWord(y) || !oneEdit(x, y)) return false;
  }
  return true;
}

export function sameAnswer(a: string, b: string, prompt: Prompt): boolean {
  return sameCanonical(canonical(a, prompt), canonical(b, prompt), prompt);
}

/** The accepted answer a Hide reply stands for, or null if it is not valid. */
export function acceptedAnswer(raw: string, prompt: Prompt): string | null {
  const key = canonical(raw, prompt);
  const accepted = prompt.accepted ?? [];
  if (key === '') return null;
  if (accepted.includes(key)) return key;
  // Two can be one typo away. A slip rarely hits the first letter, and a missing letter is likelier
  // than a wrong one, so "tursday" is thursday rather than tuesday.
  const doubt = (a: string) => (a[0] === key[0] ? 0 : 2) + (a.length === key.length ? 1 : 0);
  const near = accepted.filter((a) => sameCanonical(key, a, prompt)).sort((a, b) => doubt(a) - doubt(b))[0];
  if (near !== undefined) return near;
  // A typo of an alias ("scorpin" for "scorpion") counts too.
  const alias = Object.keys(prompt.aliases ?? {}).find((a) => sameCanonical(key, a, prompt));
  return alias === undefined ? null : prompt.aliases![alias]!;
}

/**
 * Groups equal answers. "One typo apart" is not transitive, so groups are connected
 * components. An answer that sits between two known ones joins neither, or it would glue them
 * together. Known answers go first, so the result is the same whatever order they arrive in.
 */
export function groupAnswers<T extends { text: string }>(entries: T[], prompt: Prompt): T[][] {
  const keys = entries.map((e) => canonical(e.text, prompt));
  const isKnown = (i: number) => known(prompt).has(keys[i]!);
  const order = keys.map((_, i) => i).filter((i) => keys[i] !== '')
    .sort((a, b) => Number(isKnown(b)) - Number(isKnown(a)) || (keys[a]! < keys[b]! ? -1 : keys[a]! > keys[b]! ? 1 : a - b));
  const groups: number[][] = [];
  order.forEach((i) => {
    const key = keys[i]!;
    let hits = groups.filter((g) => g.some((j) => sameCanonical(key, keys[j]!, prompt)));
    const anchors = hits.flat().filter(isKnown);
    if (anchors.some((a) => !sameCanonical(keys[a]!, keys[anchors[0]!]!, prompt))) hits = hits.filter((g) => g.some((j) => keys[j] === key));
    const merged = [...hits.flat(), i].sort((a, b) => a - b);
    for (const hit of hits) groups.splice(groups.indexOf(hit), 1);
    groups.push(merged);
  });
  return groups.sort((a, b) => a[0]! - b[0]!).map((g) => g.map((i) => entries[i]!));
}
