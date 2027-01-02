import notes from '../../content/notes.json';
import { BRAND } from '../shared/brand';
import { CODE_LETTERS, parseCode } from '../shared/code';
import { dayOf, isDay, nextMidnight } from '../shared/daily';
import { adPolicy, adsFor, adsPlanned, adsTxt, type Ads } from './ads';
import { closedDays, findDay, forgetOldLinks, getDaily, hasPlayed, historyOf, playerOf, postDaily, resultsFor, yesterdayOf } from './daily';
import { clock, type Context, type Env } from './env';
import { html } from './html';
import { GAME_IDS } from '../shared/games/catalogue';
import { page, readText, redirect, sameOrigin } from './http';
import { allowed } from './limits';
import { count, postError } from './metrics';
import { about, contact, howToPlay, notFound, privacy, terms } from './pages/content';
import { archiveDay, archiveIndex, dailyGame, dailyResults, hasNumbers, isThin, notPlayed, reportDone, reportForm } from './pages/daily';
import { home } from './pages/home';
import { gameShell } from './pages/layout';

/** Notes on finished days, written by a person. Keyed by date. */
const NOTES: Record<string, string | undefined> = notes;

async function createRoom(request: Request, env: Env, ctx: Context): Promise<Response> {
  if (!sameOrigin(request)) return new Response('Forbidden', { status: 403 });
  if (!(await allowed(env, env.LIMIT_CREATE, request))) return redirect('/?problem=busy');
  // No form at all is fine: it opens a room for Sameish, as every old link and bookmark expects.
  const form = new URLSearchParams((await readText(request, 200)) ?? '');
  const game = GAME_IDS.find((g) => g === form.get('game'));
  const plan = form.get('night') ? { night: true } : game ? { game } : {};
  for (let i = 0; i < 8; i++) {
    const code = [...crypto.getRandomValues(new Uint8Array(4))].map((b) => CODE_LETTERS[b % 20]).join('');
    if (await env.ROOMS.create(code, plan)) {
      ctx.waitUntil(count(env, ['rooms_created']));
      return redirect(`/r/${code}`);
    }
  }
  return redirect('/?problem=busy');
}

/** Checks a WebSocket request. Returns the room it may join, or the answer that turns it away. */
export async function admit(request: Request, env: Env): Promise<string | Response> {
  const raw = SOCKET.exec(new URL(request.url).pathname)?.[1];
  if (!raw) return new Response('Not found', { status: 404 });
  if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
  if (!sameOrigin(request)) return new Response('Forbidden', { status: 403 });
  const code = parseCode(raw);
  if (!code) return new Response('Not found', { status: 404 });
  if (!(await allowed(env, env.LIMIT_JOIN, request))) return new Response('Too many', { status: 429 });
  return code;
}
const SOCKET = /^\/api\/rooms\/([^/]+)\/ws$/;

/** Vercel calls this once a day. The secret is what proves it is Vercel. */
async function cron(request: Request, env: Env): Promise<Response> {
  if (!env.CRON_SECRET || request.headers.get('Authorization') !== `Bearer ${env.CRON_SECRET}`) return new Response('Forbidden', { status: 401 });
  await forgetOldLinks(env, clock(env, request));
  return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
}

const ONCE_AN_HOUR = 'public, max-age=3600';
const BRIEFLY = 'public, max-age=300';

/** The site's public address. Config wins, so previews and aliases do not become canonical. */
const originOf = (env: Env, url: URL): string => env.SITE_ORIGIN.replace(/\/+$/, '') || url.origin;

/** Pages with ads get the looser policy and a fresh nonce, so they are never cached. */
const withAds = (ads: Ads | null, cache: string): { cache: string; policy?: string } =>
  (ads ? { cache: 'no-store', policy: adPolicy(ads) } : { cache });

async function dailyResultsPage(request: Request, env: Env, url: URL): Promise<Response> {
  const now = clock(env, request);
  const today = dayOf(now);
  const wanted = url.searchParams.get('day') ?? today;
  const player = playerOf(request);
  const closed = wanted < today;
  const day = isDay(wanted) && wanted <= today && player && (await hasPlayed(env, wanted, player)) ? await findDay(env, wanted) : null;
  const yesterday = closed ? null : await yesterdayOf(env, today, player);
  if (!day || !player) return page(notPlayed(closed, yesterday), url.host);
  const [results, history] = await Promise.all([resultsFor(env, day, player), closed ? [] : historyOf(env, player)]);
  const ads = hasNumbers(results) ? adsFor(env, 'results') : null;
  return page(dailyResults({ ads, day, results, history, closed, now, endsAt: nextMidnight(now), yesterday, origin: originOf(env, url) }), url.host, withAds(ads, 'no-store'));
}

/** The public results for one prompt of a day that exists. Shared by the report form and its handler. */
async function publicPrompt(request: Request, env: Env, day: string, promptId: string) {
  if (!isDay(day)) return null;
  // Today's answers are a spoiler until you have played.
  if (day >= dayOf(clock(env, request)) && !(await hasPlayed(env, day, playerOf(request)))) return null;
  const found = await findDay(env, day);
  const result = found && (await resultsFor(env, found, null)).find((r) => r.prompt.id === promptId);
  return result?.popular.length ? result : null;
}

async function postReport(request: Request, env: Env, url: URL): Promise<Response> {
  if (!sameOrigin(request)) return new Response('Forbidden', { status: 403 });
  if (!(await allowed(env, env.LIMIT_WRITE, request))) return new Response('Too many reports. Try again in a minute.', { status: 429 });
  const form = new URLSearchParams((await readText(request, 2000)) ?? '');
  const [day, prompt, answer] = ['day', 'prompt', 'answer'].map((k) => form.get(k) ?? '') as [string, string, string];
  const result = await publicPrompt(request, env, day, prompt);
  const reported = result?.popular.find((a) => a.key === answer);
  if (!reported) return page(notFound(), url.host, { status: 400 });
  await env.DB.prepare('INSERT INTO report (day, prompt, key, reported) SELECT ?1, ?2, ?3, ?4 WHERE NOT EXISTS (SELECT 1 FROM report WHERE day = ?1 AND prompt = ?2 AND key = ?3)')
    .bind(day, prompt, reported.label, dayOf(clock(env, request))).run();
  return page(reportDone(), url.host);
}

async function archivePage(env: Env, url: URL, day: string, today: string): Promise<Response> {
  const found = isDay(day) && day < today ? await findDay(env, day) : null;
  if (!found?.players) return page(notFound(), url.host, { status: 404 });
  const results = await resultsFor(env, found, null);
  const ads = isThin({ ...found, full: hasNumbers(results) }, NOTES[day]) ? null : adsFor(env, 'archive');
  return page(archiveDay(found, results, NOTES[day], `${originOf(env, url)}/archive/${day}`, ads), url.host, withAds(ads, BRIEFLY));
}

async function sitemap(env: Env, url: URL, today: string): Promise<Response> {
  const days = (await closedDays(env, today)).filter((d) => !isThin(d, NOTES[d.day])).map((d) => `/archive/${d.day}`);
  const paths = ['/', '/how-to-play', '/daily', ...(days.length ? ['/archive'] : []), ...days, '/about', '/contact', '/privacy', '/terms'];
  const list = paths.map((p) => html`<url><loc>${originOf(env, url) + p}</loc></url>`);
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n${html`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${list}</urlset>`}`, {
    headers: { 'Content-Type': 'application/xml', 'Cache-Control': ONCE_AN_HOUR },
  });
}

async function route(request: Request, env: Env, ctx: Context): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') || '/' : '/';
  const { host } = url;

  if (request.method === 'POST') {
    if (path === '/rooms') return createRoom(request, env, ctx);
    if (path === '/api/daily') return postDaily(request, env, ctx);
    if (path === '/api/oops') return postError(request, env, ctx);
    if (path === '/report') return postReport(request, env, url);
  }
  // A real WebSocket request goes to `admit` and never gets here.
  if (SOCKET.test(path)) return new Response('Expected a WebSocket', { status: 426 });
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405 });

  const room = /^\/r\/([^/]+)$/.exec(path);
  if (room) {
    const code = parseCode(room[1]!);
    if (code && code !== room[1]) return redirect(`/r/${code}`);
    return page(gameShell({ title: `${BRAND} room`, noindex: true, script: 'party' }), host, { status: code ? 200 : 404 });
  }

  const today = dayOf(clock(env, request));
  const canonical = originOf(env, url) + path;
  const archived = /^\/archive\/([^/]+)$/.exec(path);
  if (archived) return archivePage(env, url, archived[1]!, today);

  switch (path) {
    case '/': {
      const problem = url.searchParams.get('problem');
      const ads = problem ? null : adsFor(env, 'home');
      return page(home(problem, canonical, ads), host, withAds(ads, url.search ? 'no-store' : BRIEFLY));
    }
    case '/join': {
      const code = parseCode(url.searchParams.get('code') ?? '');
      return redirect(code ? `/r/${code}` : '/?problem=code');
    }
    case '/daily':
      if (await hasPlayed(env, today, playerOf(request))) return redirect('/daily/results');
      return page(dailyGame(canonical), host);
    case '/api/cron':
      return cron(request, env);
    case '/api/daily':
      return getDaily(request, env);
    case '/daily/results':
      return dailyResultsPage(request, env, url);
    case '/archive':
      return page(archiveIndex((await closedDays(env, today)).map((d) => ({ ...d, thin: isThin(d, NOTES[d.day]) })), canonical), host, { cache: BRIEFLY });
    case '/report': {
      const day = url.searchParams.get('day') ?? '';
      const result = await publicPrompt(request, env, day, url.searchParams.get('prompt') ?? '');
      return result ? page(reportForm(day, result), host) : page(notFound(), host, { status: 404 });
    }
    case '/how-to-play': {
      const ads = adsFor(env, 'home');
      return page(howToPlay(canonical, ads), host, withAds(ads, ONCE_AN_HOUR));
    }
    case '/about': return page(about(canonical), host, { cache: ONCE_AN_HOUR });
    case '/contact': return page(contact(canonical, env.CONTACT_EMAIL), host, { cache: ONCE_AN_HOUR });
    case '/privacy': return page(privacy(canonical, adsPlanned(env)), host, { cache: ONCE_AN_HOUR });
    case '/terms': return page(terms(canonical), host, { cache: ONCE_AN_HOUR });
    case '/sitemap.xml': return sitemap(env, url, today);
    case '/ads.txt':
      if (!adsPlanned(env)) return page(notFound(), host, { status: 404 });
      return new Response(adsTxt(env), { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': ONCE_AN_HOUR } });
    case '/robots.txt':
      return new Response(`User-agent: *\nDisallow: /api/\nAllow: /\n\nSitemap: ${originOf(env, url)}/sitemap.xml\n`, {
        headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': ONCE_AN_HOUR },
      });
    default:
      return page(notFound(), host, { status: 404 });
  }
}

export async function handle(request: Request, env: Env, ctx: Context): Promise<Response> {
  try {
    return await route(request, env, ctx);
  } catch (e) {
    // The name only. Messages can carry what a player typed.
    console.error('request failed', e instanceof Error ? e.name : 'unknown');
    ctx.waitUntil(count(env, ['error_server']));
    return new Response('Something broke. Try again.', { status: 500 });
  }
}
