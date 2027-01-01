import { describe, expect, it } from 'vitest';
import {
  addDays, buildProfile, dailyKey, dailyScore, dayOf, firstLine, isDay, nextMidnight, promptsFor, shareText, type PastAnswer,
} from '../../src/shared/daily';
import { BANK } from '../../src/shared/prompts';
import { isClean } from '../../src/shared/wordfilter';

const at = (iso: string) => Date.parse(iso);
const match = BANK.match.find((p) => p.id === 'm002')!;
const hide = BANK.hide.find((p) => p.id === 'h001')!;

describe('days', () => {
  it('change at 00:00 UTC', () => {
    expect(dayOf(at('2027-01-04T23:59:59.999Z'))).toBe('2027-01-04');
    expect(dayOf(at('2027-01-05T00:00:00.000Z'))).toBe('2027-01-05');
    expect(nextMidnight(at('2027-01-04T23:59:59Z'))).toBe(at('2027-01-05T00:00:00Z'));
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
  });
  it.each(['2027-02-30', '2027-1-4', 'x', '', "2027-01-04'--", '0000-00-00'])('refuses %j', (d) => expect(isDay(d)).toBe(false));
  it('accepts a real one', () => expect(isDay('2027-01-04')).toBe(true));
});

describe('promptsFor', () => {
  it('gives 3 Match and 2 Hide, all different, the same every time', () => {
    for (let i = 0; i < 60; i++) {
      const day = addDays('2027-01-01', i);
      const five = promptsFor(day, BANK);
      expect(five.map((p) => p.mode).sort()).toEqual(['hide', 'hide', 'match', 'match', 'match']);
      expect(new Set(five.map((p) => p.id)).size).toBe(5);
      expect(promptsFor(day, BANK)).toEqual(five);
    }
  });
  it('never repeats a prompt from the day before', () => {
    for (let i = 0; i < 60; i++) {
      const today = promptsFor(addDays('2027-01-01', i), BANK).map((p) => p.id);
      const next = promptsFor(addDays('2027-01-01', i + 1), BANK).map((p) => p.id);
      expect(today.filter((id) => next.includes(id))).toEqual([]);
    }
  });
});

describe('dailyKey', () => {
  it.each([['Phone', 'phone'], ['my phones', 'phone'], ['red shoes', 'red shoe'], ['Cell Phone', 'phone'], ['boxes', 'box'], ['parties', 'party'], ['bus', 'bus'], ['glass', 'glass']])(
    '%j counts as %j', (raw, key) => expect(dailyKey(match, raw)?.key).toBe(key),
  );
  it.each([
    'pizza pizzas', 'potato potatoes', 'tomato tomatoes', 'banana bananas', 'camera cameras', 'sofa sofas', 'taxi taxis', 'menu menus', 'bus buses', 'movie movies',
    'headache headaches', 'moustache moustaches', 'axe axes', 'niche niches', 'canoe canoes', 'echo echoes', 'quiz quizzes', 'buzz buzzes', 'lens lenses', 'gas gases', 'selfie selfies', 'excuse excuses', 'house houses', 'shoe shoes', 'box boxes', 'party parties', 'hero heroes', 'pie pies', 'virus viruses', 'key keys', 'glass glasses',
  ])('counts both of %j together', (pair) => {
    const [one, many] = pair.split(' ') as [string, string];
    expect(dailyKey(match, many)!.key).toBe(dailyKey(match, one)!.key);
  });
  it('keeps different words apart', () => {
    for (const [a, b] of [['car', 'care'], ['win', 'wine'], ['tap', 'tape'], ['bus', 'bush'], ['hat', 'hate'], ['news', 'new']] as const) expect(dailyKey(match, a)!.key).not.toBe(dailyKey(match, b)!.key);
  });
  it('keeps the wording people used for display', () => expect(dailyKey(match, 'Scissors')).toEqual({ key: 'scissor', variant: 'scissors', valid: true }));
  it('uses the accepted answer for Hide and marks the rest invalid', () => {
    expect(dailyKey(hide, 'Castle')).toEqual({ key: 'rook', variant: 'rook', valid: true });
    expect(dailyKey(hide, 'dragon')).toEqual({ key: 'dragon', variant: 'dragon', valid: false });
  });
  it('treats blank as no answer', () => expect(dailyKey(match, ' \u200B')).toBeNull());
});

describe('dailyScore', () => {
  it('pays Match by the share who agreed', () => {
    expect(dailyScore('match', { valid: true, same: 21, answers: 50 })).toBe(42);
    expect(dailyScore('match', { valid: true, same: 50, answers: 50 })).toBe(100);
  });
  it('pays Hide by rarity, and nothing for an invalid answer', () => {
    expect(dailyScore('hide', { valid: true, same: 2, answers: 50 })).toBe(96);
    expect(dailyScore('hide', { valid: false, same: 1, answers: 50 })).toBe(0);
  });
  it('gives no score below 30 answers', () => {
    expect(dailyScore('match', { valid: true, same: 29, answers: 29 })).toBeNull();
    expect(dailyScore('match', { valid: true, same: 15, answers: 30 })).toBe(50);
  });
});

describe('words', () => {
  it('says how early you are, without inventing a crowd', () => {
    expect(firstLine(1, false)).toBe('You’re the first to answer today.');
    expect(firstLine(12, false)).toBe('You’re one of the first 12 to answer.');
    expect(firstLine(12, true)).toBe('12 people answered that day. That’s too few for percentages.');
  });
  it('shares scores and no answers', () => {
    const text = shareText('2027-01-04', [{ mode: 'match', score: 42 }, { mode: 'hide', score: 96 }], false, 'https://x.test');
    expect(text).toBe('Sameish daily, 4 January 2027\n138 out of 200 so far\nMatch 42, Hide 96\nhttps://x.test/daily');
    expect(shareText('2027-01-04', [{ mode: 'match', score: null }], false, 'https://x.test')).toBe(
      'I answered the Sameish daily, 4 January 2027\nhttps://x.test/daily',
    );
  });
  it('filters slurs and swearing, including simple disguises, but not innocent words', () => {
    for (const bad of ['fuck', 'F.u.c.k', 'fuuuck', 'sh1t', 'a shitty day', 'f u c k']) expect(isClean(bad), bad).toBe(false);
    for (const ok of ['phone', 'scunthorpe', 'assassin', 'class', 'cocktail', 'grape', 'shiitake', 'peacock', 'therapist', 'dickens', 'analysis', 'hello']) expect(isClean(ok), ok).toBe(true);
  });
  it('catches disguises that only show in the raw text, joined words and look-alike letters', () => {
    for (const bad of ['bitches', 'trannies', 'pussies', 'raped', 'raping', 'whoring', 'pedophilia', 'bullshit', 'dumbass', 'cocksucker', 'call 5550109', 'call 020 7946 0000', '555 000 1234', '1-800-000-1234', '07700 900123 or 1,000', 'sh!t', 'f@ggot', 'n!gger', 'f*ck', 'sh*t', 'f**k', 'f ck', 'fuckyou', 'whatthefuck', 'kill yourself', 'go hang yourself', 'kys', 'fu\u0441k', 'n gger'])
      expect(isClean(bad), bad).toBe(false);
    for (const ok of ['rapper', 'rapping', 'mixed spices', '$10,000', '1,000,000', 'grapes', 'ponies', 'spicy food', 'spicy wings', 'spiced rum', 'cumin', 'door knob', 'cocky people', 'rock climbing', 'my ex', 'be yourself', 'wi-fi', "i'm fine", 'café', 'телефон', 'snigger', 'niger', 'a duck', 'the o.c.', 'push it', 'sh', 'kill time', 'mr bean'])
      expect(isClean(ok), ok).toBe(true);
  });
});

describe('buildProfile', () => {
  const past = (n: number, over: Partial<PastAnswer> = {}): PastAnswer[] =>
    Array.from({ length: n }, (_, i) => ({ day: addDays('2027-01-01', Math.floor(i / 5)), mode: i % 5 < 3 ? 'match' : 'hide', text: 'two words', valid: true, same: 20, answers: 40, ...over }));
  it('waits for 10 days', () => {
    expect(buildProfile(past(45))).toBeNull();
    expect(buildProfile(past(50))).not.toBeNull();
  });
  it('describes only what the answers show', () => {
    expect(buildProfile(past(50))!.title).toBe('In step with the crowd');
    expect(buildProfile(past(50, { same: 1 }))!.title).toBe('Off on your own');
  });
  it('makes no claim about the crowd without enough crowd', () => {
    const p = buildProfile(past(50, { answers: 12 }))!;
    expect(p.title).toBe('Still a mystery');
    expect(p.facts.some((f) => /%.*(people|players|crowd)/.test(f))).toBe(false);
    expect(p.facts.join(' ')).toContain('2 words');
  });
});
