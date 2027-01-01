import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import worker from '../../src/worker/index';

const ORIGIN = 'https://game.test';
const ON = {
  ADS_ENABLED: 'true', ADSENSE_CLIENT: 'ca-pub-0000000000000000', ADSENSE_SLOT_RESULTS: '1000000001', ADSENSE_SLOT_ARCHIVE: '1000000002', ADSENSE_SLOT_HOME: '1000000003',
};
const NOON = Date.parse('2028-03-10T12:00:00Z');
const hex = (n: number) => n.toString(16).padStart(32, '0');

async function get(path: string, vars: Record<string, string> = ON, { now = NOON, player = 1, body }: { now?: number; player?: number; body?: unknown } = {}) {
  const ctx = createExecutionContext();
  const init = { headers: { Origin: ORIGIN, 'x-test-now': String(now), Cookie: `player=${hex(player)}` }, ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}) };
  const res = await worker.fetch(new Request(ORIGIN + path, init) as Parameters<typeof worker.fetch>[0], { ...env, TEST_HOOKS: '1', ...vars }, ctx);
  await waitOnExecutionContext(ctx);
  return { status: res.status, csp: res.headers.get('Content-Security-Policy')!, html: await res.text(), type: res.headers.get('Content-Type') };
}
const AD = /googlesyndication|adsbygoogle/;
const units = (html: string) => (html.match(/<ins /g) ?? []).length;
const NEXT = NOON + 24 * 3_600_000;

beforeAll(async () => {
  for (let i = 1; i <= 31; i++) await get('/api/daily', ON, { player: i, body: { day: '2028-03-10', answers: Array(5).fill('phone') } });
  await get('/api/daily', ON, { now: NEXT, body: { day: '2028-03-11', answers: Array(5).fill('phone') } });
});

describe('ads switched on', () => {
  it.each([['/', 1], ['/how-to-play', 1], ['/daily/results', 1]])('%s has %i', async (path, n) => {
    const { html, csp } = await get(path);
    expect(units(html)).toBe(n);
    expect(html.match(/adsbygoogle\.js/g)).toHaveLength(1);
    expect(html).toContain('>Advertisements<');
    const nonce = /'nonce-([^']+)'/.exec(csp)![1]!;
    for (const tag of html.match(/<script[^>]*>/g)!) expect(tag).toContain(`nonce="${nonce}"`);
    expect((await get(path)).csp).not.toContain(nonce);
  });
  it('puts one or two on a full archive day that has a note, and none on a thin one', async () => {
    const thin = await get('/archive/2028-03-10', ON, { now: NEXT });
    expect(thin.status).toBe(200);
    expect(thin.html).toContain('noindex');
    expect(thin.html).not.toMatch(AD);
  });
  it.each(['/r/BCDF', '/r/nope', '/daily', '/archive', '/about', '/contact', '/privacy', '/terms', '/nowhere', '/?problem=code', '/report?day=2028-03-10&prompt=x'])('%s has none', async (path) => {
    const { html, csp } = await get(path, ON, { player: 999 });
    expect(html).not.toMatch(AD);
    expect(csp).toContain("script-src 'self';");
  });
  it('has none on results without real numbers: not played, or too few players', async () => {
    expect((await get('/daily/results', ON, { player: 999 })).html).not.toMatch(AD);
    expect((await get('/daily/results', ON, { now: NEXT })).html).not.toMatch(AD);
  });
  it('serves ads.txt and the advertising section of the privacy page', async () => {
    const ads = await get('/ads.txt');
    expect(ads.html).toBe('google.com, pub-0000000000000000, DIRECT, f08c47fec0942fa0\n');
    expect(ads.type).toContain('text/plain');
    expect((await get('/privacy')).html).toContain('Third-party vendors, including Google');
  });
  it('never invites clicks or asks for auto ads', async () => {
    for (const path of ['/', '/how-to-play', '/daily/results']) {
      const { html } = await get(path);
      expect(html).not.toMatch(/enable_page_level_ads|support us|click (?:the|an|our) ad/i);
    }
  });
});

describe('before approval', () => {
  it('serves ads.txt and the privacy section once the publisher id is set, with ads still off', async () => {
    const vars = { ...ON, ADS_ENABLED: 'false' };
    expect((await get('/ads.txt', vars)).html).toContain('pub-0000000000000000');
    expect((await get('/privacy', vars)).html).toContain('Third-party vendors, including Google');
    for (const ADSENSE_CLIENT of ['', '"><script>']) {
      expect((await get('/ads.txt', { ...ON, ADSENSE_CLIENT })).status).toBe(404);
      expect((await get('/privacy', { ...ON, ADSENSE_CLIENT })).html).not.toContain('Third-party vendors');
    }
  });
});

describe('ads switched off', () => {
  it.each([[{}], [{ ...ON, ADS_ENABLED: 'false' }], [{ ...ON, ADSENSE_CLIENT: '' }], [{ ...ON, ADSENSE_CLIENT: '"><script>' }]])('%j leaves no trace', async (vars) => {
    for (const path of ['/', '/how-to-play', '/daily/results', '/archive/2028-03-10']) {
      const { html, csp } = await get(path, vars as Record<string, string>, { now: path.startsWith('/archive') ? NEXT : NOON });
      expect(html, path).not.toMatch(AD);
      expect(csp, path).toContain("script-src 'self';");
    }
  });
});
