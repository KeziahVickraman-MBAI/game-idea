import { describe, expect, it } from 'vitest';
import { revealBeats } from '../../src/shared/reveal';
import type { MatchSummary } from '../../src/shared/scoring';

const match = (...sizes: number[]): MatchSummary => ({
  mode: 'match', noAnswer: [], points: {},
  groups: sizes.map((n, g) => ({ id: `g${g}`, label: `a${g}`, members: Array.from({ length: n }, (_, i) => ({ playerId: `${g}-${i}`, text: 'x' })) })),
} as MatchSummary);

describe('the Match reveal', () => {
  it('holds its breath once, right before the biggest group lands', () => {
    const beats = revealBeats(match(1, 2, 4));
    const kinds = beats.map((b) => b.kind);
    expect(kinds.filter((k) => k === 'hold')).toHaveLength(1);
    expect(kinds.slice(-3)).toEqual(['hold', 'land', 'done']);
    const at = (i: number) => beats.at(i)!.at;
    expect(at(-2) - at(-3)).toBeGreaterThanOrEqual(900);
  });
  it('builds no tension over a lone group or when nobody matched', () => {
    for (const r of [match(5), match(1, 1, 1)]) expect(revealBeats(r).some((b) => b.kind === 'hold')).toBe(false);
  });
});
