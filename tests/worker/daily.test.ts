import { createExecutionContext, createScheduledController, waitOnExecutionContext } from 'cloudflare:test';
import { env, exports } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import worker from '../../src/worker/index';

const ORIGIN = 'https://game.test';
const NOON = Date.parse('2027-03-10T12:00:00Z');
const DAY = '2027-03-10';
const H = 3_600_000;
const hex = (n: number) => n.toString(16).padStart(32, '0');
let ip = 0;

/** Calls the Worker with test hooks on, so each test owns its own clock. */
async function call(path: string, { now = NOON, player, method = 'GET', body, form, origin = ORIGIN, limit }: {
  now?: number; player?: number | string; method?: string; body?: unknown; form?: Record<string, string>; origin?: string; limit?: string;
} = {}): Promise<Response> {
  const headers: Record<string, string> = { Origin: origin, 'x-test-now': String(now), 'CF-Connecting-IP': limit ?? `198.51.100.${ip++ % 250}` };
  if (limit) headers['x-test-limit'] = '1';
  if (player !== undefined) headers.Cookie = `player=${typeof player === 'number' ? hex(player) : player}`;
  const ctx = createExecutionContext();
  const res = await worker.fetch(
    new Request(ORIGIN + path, { method: body || form ? 'POST' : method, headers, redirect: 'manual', ...(body ? { body: JSON.stringify(body) } : form ? { body: new URLSearchParams(form) } : {}) }) as Parameters<typeof worker.fetch>[0],
    { ...env, TEST_HOOKS: '1' }, ctx,
  );
  await waitOnExecutionContext(ctx);
  return res;
}
const today = async (now = NOON) => (await (await call('/api/daily', { now })).json()) as { day: string; prompts: { id: string; mode: string; text: string }[] };
const five = (x: string) => [x, x, x, x, x];
const submit = (player: number | string | undefined, answers: string[], now = NOON, day = new Date(now).toISOString().slice(0, 10)) =>
  call('/api/daily', { now, ...(player === undefined ? {} : { player }), body: { day, answers } });
const results = async (player: number, now = NOON, q = '') => (await call(`/daily/results${q}`, { player, now })).text();
const crowd = async (from: number, to: number, text: (i: number) => string, now = NOON) => {
  for (let i = from; i < to; i++) expect((await submit(i, five(text(i)), now)).status).toBe(200);
};

beforeEach(async () => {
  for (const t of ['daily_day', 'daily_play', 'daily_answer', 'daily_tally', 'daily_total', 'hidden_answer', 'report', 'metric']) await env.DB.exec(`DELETE FROM ${t}`);
});

describe('playing', () => {
  it('serves the same five prompts to everyone and never the accepted answers', async () => {
    const a = await call('/api/daily');
    const text = await a.text();
    expect(text).not.toContain('accepted');
    expect(text).not.toContain('aliases');
    expect(JSON.parse(text).prompts.map((p: { mode: string }) => p.mode)).toEqual(['match', 'hide', 'match', 'hide', 'match']);
    expect(await (await call('/api/daily')).json()).toEqual(JSON.parse(text));
  });
  it('takes one attempt per browser, and a repeat changes nothing', async () => {
    expect(await (await submit(1, five('phone'))).json()).toEqual({ ok: true });
    expect((await submit(1, five('other'))).status).toBe(200);
    const rows = await env.DB.prepare('SELECT COUNT(*) AS n FROM daily_answer').first<{ n: number }>();
    expect(rows!.n).toBe(5);
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM daily_tally WHERE key = 'other'").first<{ n: number }>())!.n).toBe(0);
    expect((await call('/daily', { player: 1 })).headers.get('Location')).toBe('/daily/results');
    expect((await call('/daily', { player: 2 })).status).toBe(200);
  });
  it('holds under ten simultaneous submissions', async () => {
    await Promise.all(Array.from({ length: 10 }, () => submit(1, five('phone'))));
    expect((await env.DB.prepare('SELECT players FROM daily_day WHERE day = ?').bind(DAY).first<{ players: number }>())!.players).toBe(1);
    expect((await env.DB.prepare('SELECT MAX(answers) AS n FROM daily_total').first<{ n: number }>())!.n).toBe(1);
  });
  it('gives a new browser a private cookie', async () => {
    const res = await submit(undefined, five('phone'));
    expect(res.headers.get('Set-Cookie')).toMatch(/^player=[0-9a-f]{32}; .*HttpOnly.*SameSite=Lax.*Secure/);
  });
  it('gives the id with the prompts, so a resend after lost signal counts once', async () => {
    const id = /player=([0-9a-f]{32})/.exec((await call('/api/daily')).headers.get('Set-Cookie')!)![1]!;
    await submit(id, five('phone'));
    await submit(id, five('phone'));
    expect((await env.DB.prepare('SELECT players FROM daily_day').first<{ players: number }>())!.players).toBe(1);
    expect((await call('/api/daily', { player: id })).headers.get('Set-Cookie')).toBeNull();
  });
  it('ignores a made-up cookie', async () => {
    const res = await submit("x'; DROP TABLE", five('phone'));
    expect(res.headers.get('Set-Cookie')).toMatch(/^player=[0-9a-f]{32};/);
  });
  it('counts skipped prompts as no answer', async () => {
    await submit(1, ['phone', '', '', '', '']);
    expect((await env.DB.prepare('SELECT SUM(answers) AS n FROM daily_total').first<{ n: number }>())!.n).toBe(1);
    expect((await submit(2, five(' '))).status).toBe(400);
  });
  it.each([
    {}, { day: DAY }, { day: DAY, answers: ['a'] }, { day: DAY, answers: [1, 2, 3, 4, 5] }, { day: DAY, answers: five('x'.repeat(41)) },
    { day: DAY, answers: five('a'), player: 'me' },
  ])('refuses bad input %#', async (body) => expect((await call('/api/daily', { player: 1, body })).status).toBe(400));
  it('refuses other sites and floods', async () => {
    expect((await call('/api/daily', { player: 1, origin: 'https://evil.test', body: { day: DAY, answers: five('a') } })).status).toBe(403);
    const codes: number[] = [];
    for (let i = 0; i < 25; i++) codes.push((await call('/api/daily', { player: 1, limit: '203.0.113.50', body: { day: DAY, answers: five('a') } })).status);
    expect(codes.at(-1)).toBe(429);
  });
});

describe('rollover', () => {
  const LATE = Date.parse('2027-03-10T23:59:59.900Z');
  it('changes prompts at midnight UTC and lets everyone play again', async () => {
    await submit(1, five('phone'), LATE);
    const before = await today(LATE);
    const after = await today(LATE + 200);
    expect([before.day, after.day]).toEqual([DAY, '2027-03-11']);
    expect(after.prompts.map((p) => p.id)).not.toEqual(before.prompts.map((p) => p.id));
    expect((await call('/daily', { player: 1, now: LATE + 200 })).status).toBe(200);
    expect((await submit(1, five('keys'), LATE + 200)).status).toBe(200);
  });
  it('refuses answers for a day that has closed', async () => {
    const res = await submit(1, five('phone'), LATE + 200, DAY);
    expect(res.status).toBe(409);
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM daily_play').first<{ n: number }>())!.n).toBe(0);
  });
  it('tells someone whose reply was lost at midnight that it counted', async () => {
    await submit(1, five('phone'), LATE);
    const again = await submit(1, five('phone'), LATE + 200, DAY);
    expect([again.status, await again.json()]).toEqual([200, { ok: true, day: DAY }]);
    expect((await env.DB.prepare('SELECT SUM(players) AS n FROM daily_day').first<{ n: number }>())!.n).toBe(1);
  });
  it('calls results "so far" until the day closes, then final', async () => {
    await crowd(1, 32, () => 'phone');
    expect(await results(1)).toContain('so far');
    const next = NOON + 13 * H;
    const final = await results(1, next, `?day=${DAY}`);
    expect(final).not.toContain('so far');
    expect(final).toContain('Final');
    await submit(1, five('phone'), next);
    expect(await results(1, next)).toContain(`/daily/results?day=${DAY}`);
  });
  it('keeps a day\'s prompts even if the bank changes later', async () => {
    await submit(1, five('phone'));
    await env.DB.prepare('UPDATE daily_day SET prompts = replace(prompts, \'"text":"Name\', \'"text":"ZZ Name\') WHERE day = ?').bind(DAY).run();
    expect((await today()).prompts[0]!.text).toMatch(/^ZZ/);
  });
});

describe('thresholds, checked on the raw page', () => {
  it('below 30 answers shows no percentage or count of agreement', async () => {
    await crowd(1, 30, () => 'phone');
    const html = await results(1);
    expect(html).toContain('one of the first 29 to answer');
    expect(html).not.toMatch(/\d+%/);
    expect(html).not.toContain('<progress');
    expect(html).not.toMatch(/out of 500/);
  });
  it('at 30 shows real percentages and a score', async () => {
    await crowd(1, 31, (i) => (i <= 15 ? 'phone' : 'keys'));
    const html = await results(1);
    expect(html).toContain('50%');
    expect(html).toContain('out of 500');
  });
  it('shows an answer publicly only from 5 people', async () => {
    await crowd(1, 31, (i) => (i <= 4 ? 'zebra' : i <= 9 ? 'giraffe' : 'phone'));
    const html = await results(30);
    expect(html).not.toContain('zebra');
    expect(html).toContain('giraffe');
    expect(await results(1)).toContain('zebra');
  });
  it('filters words and hides what the owner has hidden', async () => {
    await crowd(1, 31, (i) => (i <= 10 ? 'shit' : i <= 20 ? 'badger' : 'phone'));
    expect(await results(30)).not.toContain('shit');
    expect(await results(30)).toContain('badger');
    await env.DB.prepare("INSERT INTO hidden_answer (key) VALUES ('badger')").run();
    expect(await results(30)).not.toContain('badger');
  });
  it('hides wordings whose disguise is lost when symbols are stripped', async () => {
    await crowd(1, 31, (i) => (i <= 10 ? 'sh!t' : i <= 20 ? 'f@ggot' : 'phone'));
    const html = await results(30);
    expect(html).toContain('phone');
    expect(html).not.toMatch(/sh t|f ggot/);
    // Only the owner writes to the list of answers hidden everywhere.
    expect(await env.DB.prepare('SELECT 1 FROM hidden_answer').first()).toBeNull();
  });
  it('cannot be used to hide an honest answer', async () => {
    await crowd(1, 31, () => 'phone');
    for (const [i, trick] of ['phone @$$', 'a*phone', 'a $$ phone'].entries()) await submit(60 + i, five(trick));
    expect(await results(1)).toContain('>phone<');
    const nextDay = NOON + 24 * H;
    await submit(70, five('phone @$$'), nextDay);
    expect(await (await call(`/archive/${DAY}`, { now: nextDay })).text()).toContain('>phone<');
  });
  it('explains a day with enough people but too few answers on one prompt', async () => {
    for (let i = 1; i <= 32; i++) await submit(i, ['phone', 'phone', 'phone', 'phone', i <= 20 ? 'phone' : '']);
    const open = await results(1);
    expect(open).toContain('32 people have played');
    expect(open).not.toContain('one of the first');
    expect(open).toContain('100%');
    expect(await results(1, NOON + 24 * H, `?day=${DAY}`)).not.toContain('too few for percentages');
  });
  it('offers yesterday\'s final result before today is played, only to those who have one', async () => {
    await submit(1, five('phone'));
    const next = NOON + 24 * H;
    expect(await results(1, next)).toContain(`/daily/results?day=${DAY}`);
    expect(await results(2, next)).not.toContain(`/daily/results?day=${DAY}`);
    const api = async (player: number) => ((await (await call('/api/daily', { player, now: next })).json()) as { yesterday: string | null }).yesterday;
    expect([await api(1), await api(2)]).toEqual([DAY, null]);
  });
  it('keeps an answer hidden when another wording of it becomes the common one', async () => {
    await env.DB.prepare("INSERT INTO hidden_answer (key) VALUES ('Badgers')").run();
    await crowd(1, 31, (i) => (i <= 12 ? 'badger' : i <= 18 ? 'badgers' : 'phone'));
    const html = await results(30);
    expect(html).toContain('phone');
    expect(html).not.toContain('badger');
  });
  it('escapes what players type', async () => {
    await submit(1, five('<img src=x onerror=1>'));
    const html = await results(1);
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;img');
  });
});

describe('archive', () => {
  it('has an honest empty state, and no page for today, the future, or a day nobody played', async () => {
    expect(await (await call('/archive')).text()).toContain('No finished days yet');
    await submit(1, five('phone'));
    expect(await (await call('/archive')).text()).toContain('No finished days yet');
    for (const d of [DAY, '2027-03-09', '2030-01-01', '2027-02-30', 'x']) expect((await call(`/archive/${d}`)).status, d).toBe(404);
  });
  it('keeps thin days out of search and the sitemap', async () => {
    await crowd(1, 4, () => 'phone');
    const next = NOON + 24 * H;
    const html = await (await call(`/archive/${DAY}`, { now: next })).text();
    expect(html).toContain('noindex');
    expect(html).not.toMatch(/\d+%/);
    expect(await (await call('/sitemap.xml', { now: next })).text()).not.toContain(DAY);
    expect(await (await call('/archive', { now: next })).text()).toContain(`/archive/${DAY}`);
  });
  it('keeps the index out of search while every day is thin', async () => {
    await crowd(1, 4, () => 'phone');
    expect(await (await call('/archive', { now: NOON + 24 * H })).text()).toContain('noindex');
  });
  it('shows a full day without anyone\'s private answers', async () => {
    await crowd(1, 40, (i) => (i === 1 ? 'only me' : 'phone'));
    const html = await (await call(`/archive/${DAY}`, { now: NOON + 24 * H, player: 1 })).text();
    expect(html).toContain('97%');
    expect(html).not.toContain('only me');
  });
});

describe('reports', () => {
  it('records a report about a public answer only', async () => {
    await crowd(1, 31, () => 'phone');
    const prompt = (await today()).prompts[0]!.id;
    const page = await (await call(`/report?day=${DAY}&prompt=${prompt}`, { player: 1 })).text();
    expect(page).toContain('phone');
    expect((await call('/report', { player: 1, form: { day: DAY, prompt, answer: 'phone' } })).status).toBe(200);
    expect((await call('/report', { player: 1, form: { day: DAY, prompt, answer: 'nonsense' } })).status).toBe(400);
    await call('/report', { player: 1, form: { day: DAY, prompt, answer: 'phone' } });
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM report').first<{ n: number }>())!.n).toBe(1);
  });
});

describe('spoilers', () => {
  it('shows nothing about today to someone who has not played, and opens up once the day closes', async () => {
    await crowd(1, 31, () => 'phone');
    const prompt = (await today()).prompts[0]!.id;
    const path = `/report?day=${DAY}&prompt=${prompt}`;
    for (const player of [undefined, 99]) {
      const who = player === undefined ? {} : { player };
      expect((await call(path, who)).status).toBe(404);
      expect((await call('/report', { ...who, form: { day: DAY, prompt, answer: 'phone' } })).status).toBe(400);
      expect(await (await call('/daily/results', who)).text()).not.toContain('phone');
    }
    expect((await call(path, { now: NOON + 24 * H })).status).toBe(200);
  });
});

describe('floods', () => {
  const create = async (address: string) => (await call('/rooms', { method: 'POST', limit: address })).headers.get('Location')!;
  it('treats one IPv6 home network as one address', async () => {
    const made: string[] = [];
    for (let i = 1; i <= 14; i++) made.push(await create(`2001:db8:1:2::${i.toString(16)}`));
    expect(made.filter((l) => l.startsWith('/r/'))).toHaveLength(10);
    expect(await create('2001:db8:1:3::1')).toMatch(/^\/r\//);
  });
  it('does not let error reports use up the daily allowance', async () => {
    const limit = '203.0.113.77';
    for (let i = 0; i < 25; i++) await call('/api/oops', { limit, body: { name: 'TypeError', screen: 'party' } });
    expect((await call('/api/daily', { player: 1, limit, body: { day: DAY, answers: five('phone') } })).status).toBe(200);
  });
  it('refuses a huge body without reading it', async () => {
    let pulled = 0;
    const body = new ReadableStream({ pull(c) { pulled++; if (pulled > 200) c.close(); else c.enqueue(new Uint8Array(1024).fill(97)); } });
    const res = await worker.fetch(
      new Request(`${ORIGIN}/api/daily`, { method: 'POST', body, headers: { Origin: ORIGIN } }) as Parameters<typeof worker.fetch>[0],
      { ...env, TEST_HOOKS: '1' }, createExecutionContext(),
    );
    expect(res.status).toBe(400);
    expect(pulled).toBeLessThan(20);
  });
});

describe('error counting', () => {
  it('counts kinds of error and never keeps what was sent', async () => {
    const send = (body: unknown, origin = ORIGIN) => call('/api/oops', { body, origin });
    expect((await send({ name: 'TypeError', screen: 'party' })).status).toBe(204);
    expect((await send({ name: 'my secret answer', screen: 'party' })).status).toBe(204);
    expect((await send({ name: 'TypeError', screen: 'party', message: 'secret' })).status).toBe(400);
    expect((await send({ name: 'TypeError', screen: 'party' }, 'https://evil.test')).status).toBe(403);
    const rows = await env.DB.prepare("SELECT name, count FROM metric WHERE name LIKE 'error%' ORDER BY name").all();
    expect(rows.results).toEqual([{ name: 'error_party_Other', count: 1 }, { name: 'error_party_TypeError', count: 1 }]);
  });
});

describe('privacy', () => {
  it('forgets who answered after 90 days and keeps the totals', async () => {
    await submit(1, five('phone'));
    await submit(1, five('keys'), NOON + 24 * H);
    const ctx = createExecutionContext();
    await worker.scheduled(createScheduledController({ scheduledTime: new Date(NOON + 91 * 24 * H), cron: '17 0 * * *' }) as Parameters<typeof worker.scheduled>[0], env);
    await waitOnExecutionContext(ctx);
    const left = await env.DB.prepare('SELECT DISTINCT day FROM daily_answer').all<{ day: string }>();
    expect(left.results.map((r) => r.day)).toEqual(['2027-03-11']);
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM daily_play').first<{ n: number }>())!.n).toBe(1);
    expect((await env.DB.prepare('SELECT SUM(count) AS n FROM daily_tally').first<{ n: number }>())!.n).toBe(10);
  });
  it('folds wordings few people gave into one unnamed total after 90 days', async () => {
    await crowd(1, 8, (i) => (i === 1 ? 'my neighbour dave' : 'phone'));
    await worker.scheduled(createScheduledController({ scheduledTime: new Date(NOON + 91 * 24 * H), cron: '17 0 * * *' }) as Parameters<typeof worker.scheduled>[0], env);
    const rows = await env.DB.prepare('SELECT key, SUM(count) AS n FROM daily_tally GROUP BY key ORDER BY n').all<{ key: string; n: number }>();
    expect(rows.results.some((r) => r.key.includes('dave'))).toBe(false);
    expect(rows.results.some((r) => r.key === 'phone')).toBe(true);
    expect(rows.results.reduce((t, r) => t + r.n, 0)).toBe(35);
  });
  it('counts people who came back the next day without storing who', async () => {
    await submit(1, five('phone'));
    await submit(1, five('phone'), NOON + 24 * H);
    await submit(2, five('phone'), NOON + 24 * H);
    const rows = await env.DB.prepare('SELECT day, name, count FROM metric ORDER BY day, name').all();
    expect(rows.results).toEqual([
      { day: DAY, name: 'daily_played', count: 1 }, { day: '2027-03-11', name: 'daily_played', count: 2 }, { day: '2027-03-11', name: 'daily_returned', count: 1 },
    ]);
  });
  it('ignores the test clock unless test hooks are on', async () => {
    const res = await exports.default.fetch(new Request(`${ORIGIN}/api/daily`, { headers: { 'x-test-now': String(NOON) } }));
    expect(((await res.json()) as { day: string }).day).toBe(new Date().toISOString().slice(0, 10));
  });
});

describe('content pages', () => {
  it.each(['/', '/how-to-play', '/archive', '/about', '/contact', '/privacy', '/terms'])('%s reads without JavaScript', async (path) => {
    const res = await call(path);
    const html = await res.text();
    expect(res.status).toBe(200);
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toMatch(/<title>[^<]{10,70}<\/title>/);
    expect(html).toMatch(/<meta name="description" content="[^"]{50,170}">/);
    expect(html).toContain('<link rel="canonical"');
  });
  it('lists the public pages in the sitemap and keeps rooms out of search', async () => {
    const map = await (await call('/sitemap.xml')).text();
    expect(map).toContain(`<loc>${ORIGIN}/how-to-play</loc>`);
    expect(map).not.toContain('/r/');
    expect(await (await call('/robots.txt')).text()).toContain(`Sitemap: ${ORIGIN}/sitemap.xml`);
    expect(await (await call('/r/BCDF')).text()).toContain('noindex');
  });
});
