import { describe, expect, it } from 'vitest';
import { acceptedAnswer, groupAnswers, normalise, sameAnswer } from '../../src/shared/matching';
import drafts from '../../content/review/drafts.json' with { type: 'json' };
import { BANK, type Prompt } from '../../src/shared/prompts';

const plain: Prompt = { id: 't', mode: 'match', text: 'x' };
const tv: Prompt = { ...plain, aliases: { tv: 'television', telly: 'television', castle: 'rook' } };
const hide = (id: string) => BANK.hide.find((p) => p.id === id)!;

describe('normalise', () => {
  it.each([
    ['  The  Phone! ', 'phone'],
    ['A dog', 'dog'],
    ['an Apple', 'apple'],
    ['Café', 'cafe'],
    ["I'm fine...", 'im fine'],
    ['T-shirt', 't shirt'],
    ['a', 'a'],
    ['the', 'the'],
    ['theatre', 'theatre'],
    ['', ''],
    ['   ', ''],
  ])('%j becomes %j', (raw, want) => expect(normalise(raw)).toBe(want));

  it('keeps answers that are only symbols or emoji apart from blank', () => {
    expect(normalise('🍕')).toBe('🍕');
    expect(normalise('???')).not.toBe('');
  });
  it('keeps vowel marks in scripts that need them', () => {
    expect(normalise('हिन्दी')).toBe('हिन्दी'.normalize('NFKC'));
    expect(sameAnswer('กิน', 'กน', plain)).toBe(false);
  });
});

describe('sameAnswer', () => {
  it.each([
    ['tv', 'Television'],
    ['the TV', 'telly'],
    ['TVs', 'television'],
    ['phone', 'phones'],
    ['box', 'boxes'],
    ['bus', 'buses'],
    ['excuse', 'excuses'],
    ['party', 'parties'],
    ['lie', 'lies'],
    ['phone charger', 'phone chargers'],
    ['laptop', 'lap top'],
    ['umbrella', 'umbrela'],
    ['weight', 'wieght'],
    ['weight', 'weigth'],
    ['bad breath', 'bad breth'],
  ])('%j equals %j', (a, b) => {
    expect(sameAnswer(a, b, tv)).toBe(true);
    expect(sameAnswer(b, a, tv)).toBe(true);
  });

  it.each([
    ['cat', 'car'],
    ['four', 'five'],
    ['weight', 'height2x'],
    ['umbrella', 'umbrlea2'],
    ['princess', 'prince'],
    ['glass', 'gla'],
    ['money', 'honest'],
    ['', ''],
    ['dog', ''],
    ['12345', '12346'],
  ])('%j differs from %j', (a, b) => {
    expect(sameAnswer(a, b, tv)).toBe(false);
    expect(sameAnswer(b, a, tv)).toBe(false);
  });

  it('allows a typo only when both words have 5 or more letters', () => {
    expect(sameAnswer('torch', 'torcch', plain)).toBe(true);
    expect(sameAnswer('corn', 'corm', plain)).toBe(false);
    expect(sameAnswer('corn', 'corns', plain)).toBe(true);
    expect(sameAnswer('coin', 'coinx', plain)).toBe(false);
  });

  it('never joins two known answers by typo', () => {
    const p: Prompt = { ...plain, aliases: { 'how heavy': 'weight', 'how tall': 'height' } };
    expect(sameAnswer('weight', 'height', p)).toBe(false);
    expect(sameAnswer('weight', 'height', plain)).toBe(true);
  });
});

describe('acceptedAnswer (Hide)', () => {
  it.each([
    ['h001', 'The Castle', 'rook'],
    ['h001', 'bishops', 'bishop'],
    ['h001', 'nkight', 'knight'],
    ['h001', 'dragon', null],
    ['h001', '', null],
    ['h002', 'Jupitr', 'jupiter'],
    ['h003', 'Weds', 'wednesday'],
    ['h005', 'june', 'june'],
    ['h005', 'july', 'july'],
    ['h005', 'mar', 'march'],
    ['h006', 'Pisces', 'pisces'],
    ['h006', 'aries', 'aries'],
    ['h007', '7', '7'],
    ['h007', 'Seven', '7'],
    ['h007', '10', null],
    ['h008', 'A', 'a'],
    ['h008', 'b', null],
    ['h010', 'the letter c', 'c'],
  ])('%s %j gives %j', (id, raw, want) => expect(acceptedAnswer(raw, hide(id))).toBe(want));

  it('accepts every listed answer and alias as itself', () => {
    for (const p of BANK.hide) {
      for (const a of p.accepted!) expect(acceptedAnswer(a, p)).toBe(a);
      for (const [k, v] of Object.entries(p.aliases!)) expect(acceptedAnswer(k, p)).toBe(v);
    }
  });
});

describe('groupAnswers', () => {
  const entry = (id: string, text: string) => ({ id, text });

  it('does not depend on the order answers arrive, even for typo chains', () => {
    const list = [entry('a', 'planet'), entry('b', 'planety'), entry('c', 'planetyy'), entry('d', 'dog')];
    const shape = (l: typeof list) =>
      groupAnswers(l, plain).map((g) => g.map((e) => e.id).sort().join('')).sort();
    expect(shape(list)).toEqual(['abc', 'd']);
    expect(shape([...list].reverse())).toEqual(['abc', 'd']);
    expect(shape([list[2]!, list[0]!, list[3]!, list[1]!])).toEqual(['abc', 'd']);
  });
  it('leaves blanks out', () => {
    expect(groupAnswers([entry('a', ' '), entry('b', 'x')], plain)).toHaveLength(1);
  });
});

describe('prompt files', () => {
  it('have unique ids, the right mode, and normalised aliases that end on a final answer', () => {
    const all = Object.values(BANK).flat();
    expect(new Set(all.map((p) => p.id)).size).toBe(all.length);
    for (const [mode, list] of Object.entries(BANK)) {
      for (const p of list) {
        expect(p.mode).toBe(mode);
        for (const [k, v] of Object.entries(p.aliases ?? {})) {
          expect(normalise(k), `${p.id} ${k}`).toBe(k);
          expect(normalise(v), `${p.id} ${v}`).toBe(v);
          expect(p.aliases![v], `${p.id} ${k} chains`).toBeUndefined();
          if (p.accepted) expect(p.accepted).toContain(v);
        }
      }
    }
  });
  it('keeps drafts out of the game, but ready to move in', () => {
    const live = Object.values(BANK).flat();
    const waiting = Object.values(drafts).flat() as unknown as Prompt[];
    expect(new Set([...live, ...waiting].map((p) => p.id)).size).toBe(live.length + waiting.length);
    expect(live.filter((p) => waiting.some((d) => d.text === p.text))).toEqual([]);
    for (const d of waiting) {
      for (const a of d.accepted ?? []) expect(acceptedAnswer(a, d), `${d.id} ${a}`).toBe(a);
      for (const [k, v] of Object.entries(d.aliases ?? {})) expect(d.accepted, `${d.id} ${k}`).toContain(v);
    }
  });
  it('matches the approved list in BUILD.md', () => {
    // Anything beyond that list must carry the day a person approved it.
    const given = (list: Prompt[]) => list.filter((p) => !(p as { approved?: string }).approved).length;
    expect([BANK.match, BANK.hide, BANK.bluff].map(given)).toEqual([12, 10, 10]);
  });
});

describe('an answer between two known ones', () => {
  const prompt = BANK.match.find((p) => p.id === 'm001')!;
  const group = (...list: string[]) => groupAnswers(list.map((text) => ({ text })), prompt).map((g) => g.map((e) => e.text).sort()).sort();
  it('never joins them, whatever order they arrive in', () => {
    for (const order of [['height', 'weight', 'eight'], ['eight', 'height', 'weight'], ['weight', 'eight', 'height']]) expect(group(...order)).toEqual([['eight'], ['height'], ['weight']]);
    expect(group('eight', 'height', 'eight', 'weight')).toEqual([['eight', 'eight'], ['height'], ['weight']]);
  });
  it('still joins a typo of just one', () => expect(group('weight', 'weigth', 'height')).toEqual([['height'], ['weight', 'weigth']]));
});

describe('a Hide typo near two accepted answers', () => {
  const days = BANK.hide.find((p) => p.accepted!.includes('tuesday'))!;
  it.each([['Tursday', 'thursday'], ['sonday', 'sunday'], ['tuesdy', 'tuesday'], ['mondy', 'monday']])('reads %s as %s', (typed, meant) => expect(acceptedAnswer(typed, days)).toBe(meant));
});
