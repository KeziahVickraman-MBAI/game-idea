import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import charades from '../../content/review/charades.json' with { type: 'json' };
import deep from '../../content/review/deep.json' with { type: 'json' };
import drafts from '../../content/review/drafts.json' with { type: 'json' };
import { decide, KINDS, waiting, type Kind } from '../../scripts/review.mjs';
import { PACKS } from '../../src/shared/games/catalogue';
import { CONTENT } from '../../src/shared/prompts';

interface Row { id: string; text: string; status?: string; approved?: string }
const all: Record<Kind, Row[]> = { ...(drafts as unknown as Record<'match' | 'hide' | 'bluff', Row[]>), charades, deep };

describe('the drafts', () => {
  it('reach the launch targets once approved', () => {
    const size = (k: Kind) => CONTENT[k].length + all[k].filter((d) => d.status !== 'rejected').length;
    expect(size('charades') + all.charades.filter((d) => d.status === 'rejected').length).toBeGreaterThanOrEqual(300);
    for (const level of [1, 2, 3]) expect([...CONTENT.deep, ...deep].filter((q) => q.level === level).length).toBeGreaterThanOrEqual(60);
    for (const p of PACKS) expect([...CONTENT.charades, ...charades].filter((w) => w.pack === p.id).length, p.id).toBeGreaterThanOrEqual(15);
  });
  it('say they are drafts, and share no id or wording with each other or the game', () => {
    for (const kind of KINDS) {
      for (const d of all[kind]) expect(['draft', 'rejected'], d.id).toContain(d.status);
      const both = [...(CONTENT[kind] as Row[]), ...all[kind]];
      expect(new Set(both.map((x) => x.id)).size, kind).toBe(both.length);
      expect(new Set(both.map((x) => x.text.toLowerCase())).size, kind).toBe(both.length);
    }
  });
  it('are short enough for a phone', () => {
    for (const w of charades) expect(w.text.length, w.text).toBeLessThanOrEqual(42);
    for (const q of deep) expect(q.text.length, q.text).toBeLessThanOrEqual(100);
  });
  it('everything in the game came from the spec or from a person saying yes', () => {
    const given = (kind: Kind) => (CONTENT[kind] as Row[]).filter((p) => !p.approved).length;
    expect([given('charades'), given('deep')]).toEqual([10, 15]);
  });
});

describe('approving', () => {
  const dir = mkdtempSync(join(tmpdir(), 'review-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  // Made-up content, so this still works when every real draft has been dealt with.
  const made = (kind: Kind) => [1, 2, 3].map((n) => ({ id: `${kind}${n}`, status: 'draft', text: `${kind} ${n}`, ...(kind === 'match' ? { also: { phone: ['mobile', 'cell'] } } : {}) }));
  const write = (file: string, data: unknown) => writeFileSync(join(dir, file), JSON.stringify(data));
  mkdirSync(join(dir, 'review'));
  for (const kind of KINDS) write(`${kind}.json`, [{ id: `${kind}0`, text: 'already here' }]);
  write('review/drafts.json', { match: made('match'), hide: made('hide'), bluff: made('bluff') });
  write('review/charades.json', made('charades'));
  write('review/deep.json', made('deep'));
  const live = (kind: Kind) => JSON.parse(readFileSync(join(dir, `${kind}.json`), 'utf8')) as Row[];
  it.each(KINDS)('moves a %s draft into the game, or sets it aside, and touches nothing else', (kind) => {
    const before = waiting(dir);
    const [yes, no] = before.filter((d) => d.kind === kind) as Row[] as [Row, Row];
    const size = live(kind).length;
    decide(dir, kind, yes.id, true, '2027-01-02');
    decide(dir, kind, no.id, false, '2027-01-02');
    expect(live(kind)).toHaveLength(size + 1);
    const added = live(kind).at(-1)!;
    expect(added).toMatchObject({ id: yes.id, text: yes.text, approved: '2027-01-02' });
    expect(added.status).toBeUndefined();
    if (kind === 'match') expect(added).toMatchObject({ aliases: { mobile: 'phone', cell: 'phone' } });
    expect(waiting(dir)).toEqual(before.filter((d) => d.id !== yes.id && d.id !== no.id));
    expect(() => decide(dir, kind, yes.id, true, '2027-01-02')).toThrow();
  });
});
