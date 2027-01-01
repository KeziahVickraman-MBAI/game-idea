import type { RoundSummary } from './scoring';

/**
 * One moment of a reveal. The server uses the total to time auto-advance; clients play
 * the beats against the shared clock, so a refreshed phone rejoins at the right moment.
 */
export interface Beat {
  at: number;
  kind: 'card' | 'gather' | 'hold' | 'land' | 'flip' | 'crash' | 'answer' | 'guesses' | 'author' | 'done';
  index: number;
}

export function revealBeats(r: RoundSummary): Beat[] {
  const beats: Beat[] = [];
  let at = 500;
  const add = (kind: Beat['kind'], index: number, length: number) => {
    beats.push({ at, kind, index });
    at += length;
  };
  if (r.mode === 'match') {
    const cards = r.groups.reduce((n, g) => n + g.members.length, 0);
    for (let i = 0; i < cards; i++) add('card', i, 450);
    if (cards) add('gather', 0, 800);
    r.groups.forEach((_, i) => {
      // A drumroll before the biggest group lands.
      if (i === r.groups.length - 1 && i > 0 && r.groups[i]!.members.length > 1) add('hold', i, 950);
      add('land', i, 800);
    });
  } else if (r.mode === 'hide') {
    const seen = new Set<string>();
    r.cards.forEach((c, i) => {
      const crash = c.answer !== null && seen.has(c.answer);
      if (c.answer !== null) seen.add(c.answer);
      add('flip', i, crash ? 650 : 1000);
      if (crash) add('crash', i, 1100);
    });
  } else {
    // Eight answers at full length would drag, so bigger games move a little faster.
    const pace = r.items.length > 5 ? 0.8 : 1;
    r.items.forEach((item, i) => {
      add('answer', i, 1400 * pace);
      if (!r.skipped && item.guesses.length) add('guesses', i, 1500 * pace);
      add('author', i, 2000 * pace);
    });
  }
  beats.push({ at, kind: 'done', index: 0 });
  return beats;
}

export const revealLength = (r: RoundSummary): number => revealBeats(r).at(-1)!.at;
