export const MAX_ANSWER = 40;
export const MAX_NAME = 16;

// Characters that render as nothing but are not format or control characters.
const BLANKS = /\u115F|\u1160|\u17B4|\u17B5|\u2800|\u3164|\uFFA0/gu;
const graphemes = new Intl.Segmenter('en', { granularity: 'grapheme' });

/** Makes player text safe to show: no control, invisible or direction-changing characters. */
export function cleanText(raw: string): string {
  const text = raw
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, ' ')
    .replace(/(?![\u200C\u200D])\p{Cf}/gu, '')
    .replace(/[\p{Cs}\p{Co}]/gu, '')
    .replace(BLANKS, ' ')
    .replace(/(\p{M}{3})\p{M}+/gu, '$1')
    .replace(/\s+/gu, ' ')
    .trim();
  // Joiners are kept for emoji and some scripts, but mean nothing alone.
  return /[^\p{M}\p{Cf}\s]/u.test(text) ? text : '';
}

export const textLength = (text: string): number => [...text].length;

export function cleanName(raw: string): string {
  const parts = [...graphemes.segment(cleanText(raw))].map((s) => s.segment);
  return parts.slice(0, MAX_NAME).join('').slice(0, 64).trim();
}

export function uniqueName(name: string, taken: string[]): string {
  const used = new Set(taken.map((t) => t.toLowerCase()));
  if (!used.has(name.toLowerCase())) return name;
  for (let n = 2; ; n++) {
    const suffix = ` ${n}`;
    const room = MAX_NAME - suffix.length;
    const stem = [...graphemes.segment(name)].map((s) => s.segment).slice(0, room).join('').trim();
    if (!used.has((stem + suffix).toLowerCase())) return stem + suffix;
  }
}
