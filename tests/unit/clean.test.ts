import { describe, expect, it } from 'vitest';
import { cleanName, cleanText, uniqueName } from '../../src/shared/clean';

describe('cleanText', () => {
  it.each([
    ['  hi   there ', 'hi there'],
    ['a\u0000b\u001bc\nd', 'a b c d'],
    ['\u200B\u200B', ''],
    ['\u2066\u202Eevil\u202C', 'evil'],
    ['\u00AD\uFEFF', ''],
    ['\u3164', ''],
    ['\u2800', ''],
    ['👩‍👩‍👧', '👩‍👩‍👧'],
    ['\u200D', ''],
  ])('%j becomes %j', (a, b) => expect(cleanText(a)).toBe(b));
  it('limits stacked accents', () => {
    expect([...cleanText('e' + '\u0336'.repeat(50))].length).toBeLessThanOrEqual(4);
  });
  it('leaves markup as plain characters', () => expect(cleanText('<b>x</b>')).toBe('<b>x</b>'));
});

describe('names', () => {
  it('cuts to 16 characters without splitting an emoji', () => {
    expect(cleanName('abcdefghijklmnopqrstuvwxyz')).toBe('abcdefghijklmnop');
    expect(cleanName('abcdefghijklmno👩‍👩‍👧')).toBe('abcdefghijklmno👩‍👩‍👧');
  });
  it('adds a number to duplicates, ignoring case, and still fits', () => {
    expect(uniqueName('Ana', [])).toBe('Ana');
    expect(uniqueName('ana', ['Ana'])).toBe('ana 2');
    expect(uniqueName('Ana', ['Ana', 'ana 2'])).toBe('Ana 3');
    expect(uniqueName('abcdefghijklmnop', ['abcdefghijklmnop'])).toBe('abcdefghijklmn 2');
  });
});
