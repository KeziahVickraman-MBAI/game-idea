import { describe, expect, it } from 'vitest';
import { adsFor } from '../../src/worker/ads';
import type { Env } from '../../src/worker/env';
import { archiveDay } from '../../src/worker/pages/daily';
import { BANK } from '../../src/shared/prompts';

const on = { ADS_ENABLED: 'true', ADSENSE_CLIENT: 'ca-pub-0000000000000000', ADSENSE_SLOT_ARCHIVE: '1000000002', ADSENSE_SLOT_HOME: '', ADSENSE_SLOT_RESULTS: '' } as Env;
const day = (players: number) => ({ day: '2028-03-10', players, prompts: [] });
const results = BANK.match.slice(0, 5).map((prompt) => ({ prompt, answers: 40, popular: [{ key: 'x', label: 'x', count: 20 }], mine: null }));

describe('archive ads', () => {
  it('sit between sections of a full day with a note', () => {
    const html = archiveDay(day(40), results, 'A note by a person.', 'https://x.test', adsFor(on, 'archive')).text;
    expect(html.match(/<ins /g)).toHaveLength(2);
    const order = [...html.matchAll(/<section class="result|<ins /g)].map((m) => m[0][1] === 'i' ? 'ad' : 'r').join(' ');
    expect(order).toBe('r r ad r r ad r');
    expect(html).not.toContain('noindex');
  });
  it('do not appear without a note or a crowd, or without a slot id', () => {
    expect(archiveDay(day(40), results, undefined, 'https://x.test', adsFor(on, 'archive')).text).not.toContain('<ins ');
    expect(archiveDay(day(10), results, 'Note', 'https://x.test', adsFor(on, 'archive')).text).not.toContain('<ins ');
    const skipped = results.map((r) => ({ ...r, answers: 29, popular: [] }));
    const quiet = archiveDay(day(40), skipped, 'Note', 'https://x.test', adsFor(on, 'archive')).text;
    expect(quiet).not.toContain('<ins ');
    expect(quiet).toContain('noindex');
    expect(adsFor(on, 'home')).toBeNull();
    expect(adsFor({ ...on, ADS_ENABLED: 'TRUE ' } as Env, 'archive')).toBeNull();
  });
});
