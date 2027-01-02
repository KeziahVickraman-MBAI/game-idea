import * as v from 'valibot';
import { cleanText, MAX_ANSWER, textLength } from '../shared/clean';
import {
  addDays, dailyKey, dayOf, foldKey, isDay, KEEP_LINK_DAYS, MIN_CROWD, MIN_PUBLIC, nextMidnight, promptsFor, type PastAnswer,
} from '../shared/daily';
import { normalise } from '../shared/matching';
import { BANK, type Prompt } from '../shared/prompts';
import { isClean } from '../shared/wordfilter';
import type { Rows } from './db';
import { clock, type Context, type Env } from './env';
import { json, readText, sameOrigin } from './http';
import { allowed } from './limits';
import { count } from './metrics';

const COOKIE = 'player';
/** Marks wordings that failed the filter as typed. Stars never survive normalising, so no honest answer has one. */
const SHADY = '*';

/** The random id in this browser's cookie, if it is one we could have made. */
export function playerOf(request: Request): string | null {
  const match = /(?:^|;\s*)player=([0-9a-f]{32})(?:;|$)/.exec(request.headers.get('Cookie') ?? '');
  return match?.[1] ?? null;
}

const newPlayer = (): string => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');

/** Renews the cookie, so its 90 days run from the last play. */
function remember(res: Response, request: Request, player: string): Response {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  res.headers.set('Set-Cookie', `${COOKIE}=${player}; Path=/; Max-Age=${KEEP_LINK_DAYS * 86_400}; HttpOnly; SameSite=Lax${secure}`);
  return res;
}

interface DayRow { day: string; prompts: string; players: number }
export interface Day { day: string; prompts: Prompt[]; players: number }
const parseDay = (row: DayRow): Day => ({ ...row, prompts: JSON.parse(row.prompts) as Prompt[] });

/** A day that has been played or opened. Null if it never was. */
export async function findDay(env: Env, day: string): Promise<Day | null> {
  const row = await env.DB.prepare('SELECT day, prompts, players FROM daily_day WHERE day = ?').bind(day).first<DayRow>();
  return row && parseDay(row);
}

/** Today's row, made on first use. The stored prompts win over the files from then on. */
export async function openDay(env: Env, day: string): Promise<Day> {
  const found = await findDay(env, day);
  if (found) return found;
  await env.DB.prepare('INSERT OR IGNORE INTO daily_day (day, prompts) VALUES (?, ?)')
    .bind(day, JSON.stringify(promptsFor(day, BANK))).run();
  return (await findDay(env, day))!;
}

export async function hasPlayed(env: Env, day: string, player: string | null): Promise<boolean> {
  if (!player) return false;
  return (await env.DB.prepare('SELECT 1 FROM daily_play WHERE day = ? AND player = ?').bind(day, player).first()) !== null;
}

/** The day before, if this player has a final result there. */
export async function yesterdayOf(env: Env, today: string, player: string | null): Promise<string | null> {
  const day = addDays(today, -1);
  return (await hasPlayed(env, day, player)) ? day : null;
}

export async function getDaily(request: Request, env: Env): Promise<Response> {
  const now = clock(env, request);
  const day = await openDay(env, dayOf(now));
  const res = json({
    day: day.day,
    endsAt: nextMidnight(now),
    now,
    yesterday: await yesterdayOf(env, day.day, playerOf(request)),
    prompts: day.prompts.map(({ id, mode, text }) => ({ id, mode, text })),
  });
  // The id comes before the answers do, so a resend after lost signal is still one player.
  return playerOf(request) ? res : remember(res, request, newPlayer());
}

const submission = v.strictObject({
  day: v.pipe(v.string(), v.maxLength(10)),
  answers: v.pipe(
    v.array(v.pipe(v.string(), v.maxLength(400), v.check((t) => textLength(t) <= MAX_ANSWER))),
    v.length(5),
  ),
});

async function readJson(request: Request): Promise<unknown> {
  const body = await readText(request, 8192);
  try { return JSON.parse(body ?? ''); } catch { return null; }
}

/** All five answers at once. One transaction, so an attempt is counted fully or not at all. */
export async function postDaily(request: Request, env: Env, ctx: Context): Promise<Response> {
  if (!sameOrigin(request)) return json({ error: 'forbidden' }, 403);
  if (!(await allowed(env, env.LIMIT_WRITE, request))) return json({ error: 'slow' }, 429);
  const parsed = v.safeParse(submission, await readJson(request));
  if (!parsed.success) return json({ error: 'invalid' }, 400);
  const now = clock(env, request);
  const today = dayOf(now);
  const sender = playerOf(request);
  if (parsed.output.day !== today) {
    // A reply lost at midnight: the answers did count, so say so.
    if (isDay(parsed.output.day) && (await hasPlayed(env, parsed.output.day, sender))) return json({ ok: true, day: parsed.output.day });
    return json({ error: 'closed' }, 409);
  }

  const day = await openDay(env, today);
  const answers = day.prompts.flatMap((prompt, i) => {
    const text = cleanText(parsed.output.answers[i]!);
    const key = dailyKey(prompt, text);
    if (!key) return [];
    // Checked as typed: once symbols are stripped, a disguised slur looks harmless. Those are
    // counted apart, under a key no honest answer can have, so they can't taint or hide one.
    const shady = prompt.mode === 'match' && !isClean(text);
    return [{ prompt: prompt.id, text, ...key, key: shady ? SHADY + key.key : key.key }];
  });
  if (!answers.length) return json({ error: 'empty' }, 400);

  const player = sender ?? newPlayer();
  const db = env.DB;
  try {
    await db.batch([
      // Fails if this player has already played, which cancels everything below.
      db.prepare('INSERT INTO daily_play (day, player) VALUES (?, ?)').bind(today, player),
      db.prepare('UPDATE daily_day SET players = players + 1 WHERE day = ?').bind(today),
      ...answers.flatMap((a) => [
        db.prepare('INSERT INTO daily_answer (day, prompt, player, text, key, valid) VALUES (?, ?, ?, ?, ?, ?)')
          .bind(today, a.prompt, player, a.text, a.key, a.valid ? 1 : 0),
        db.prepare('INSERT INTO daily_total (day, prompt, answers) VALUES (?, ?, 1) ON CONFLICT (day, prompt) DO UPDATE SET answers = answers + 1')
          .bind(today, a.prompt),
        db.prepare('INSERT INTO daily_tally (day, prompt, key, variant, valid, count) VALUES (?, ?, ?, ?, ?, 1) ON CONFLICT (day, prompt, key, variant) DO UPDATE SET count = count + 1')
          .bind(today, a.prompt, a.key, a.variant, a.valid ? 1 : 0),
      ]),
    ]);
    ctx.waitUntil((async () => {
      const back = sender !== null && (await hasPlayed(env, addDays(today, -1), player));
      await count(env, back ? ['daily_played', 'daily_returned'] : ['daily_played'], now);
    })());
  } catch (e) {
    if (!(await hasPlayed(env, today, player))) throw e;
  }
  return remember(json({ ok: true }), request, player);
}

export interface PublicAnswer { key: string; label: string; count: number }
export interface PromptResult {
  prompt: Prompt;
  answers: number;
  /** Only filled once there is a crowd, and only with answers that may be public. */
  popular: PublicAnswer[];
  mine: { text: string; valid: boolean; same: number } | null;
}

export async function resultsFor(env: Env, day: Day, player: string | null): Promise<PromptResult[]> {
  const db = env.DB;
  const [totals, tallies, hidden, mine] = (await db.batch([
    db.prepare('SELECT prompt, answers FROM daily_total WHERE day = ?').bind(day.day),
    // SQLite takes `variant` from the row that holds MAX(count): the commonest wording.
    db.prepare(`SELECT prompt, key, variant, MAX(count), SUM(count) AS n FROM daily_tally
      WHERE day = ? AND valid = 1 GROUP BY prompt, key HAVING SUM(count) >= ? ORDER BY n DESC, key LIMIT 200`).bind(day.day, MIN_PUBLIC),
    db.prepare('SELECT key FROM hidden_answer'),
    db.prepare(`SELECT a.prompt, a.text, a.valid, (SELECT SUM(t.count) FROM daily_tally t WHERE t.day = a.day AND t.prompt = a.prompt AND t.key = a.key) AS same
      FROM daily_answer a WHERE a.day = ? AND a.player = ?`).bind(day.day, player ?? ''),
  ])) as [
    Rows<{ prompt: string; answers: number }>,
    Rows<{ prompt: string; key: string; variant: string; n: number }>,
    Rows<{ key: string }>,
    Rows<{ prompt: string; text: string; valid: number; same: number }>,
  ];
  // The owner types a wording. Hide every wording counted with it, whichever is commonest today.
  const secret = new Set(hidden.results.flatMap((h) => [h.key, foldKey(normalise(h.key))]));
  return day.prompts.map((prompt) => {
    const answers = totals.results.find((t) => t.prompt === prompt.id)?.answers ?? 0;
    const own = mine.results.find((m) => m.prompt === prompt.id);
    return {
      prompt,
      answers,
      popular: answers < MIN_CROWD ? [] : tallies.results
        .filter((t) => t.prompt === prompt.id && !t.key.startsWith(SHADY) && !secret.has(t.key) && !secret.has(t.variant) && isClean(t.variant))
        .slice(0, 6).map((t) => ({ key: t.key, label: t.variant, count: t.n })),
      mine: own ? { text: own.text, valid: own.valid === 1, same: own.same } : null,
    };
  });
}

/** Everything one player has answered in the last 90 days, for their own profile. */
export async function historyOf(env: Env, player: string): Promise<PastAnswer[]> {
  const rows = await env.DB.prepare(`SELECT a.day, a.prompt, a.text, a.valid, d.prompts, o.answers,
      (SELECT SUM(t.count) FROM daily_tally t WHERE t.day = a.day AND t.prompt = a.prompt AND t.key = a.key) AS same
    FROM daily_answer a JOIN daily_day d ON d.day = a.day JOIN daily_total o ON o.day = a.day AND o.prompt = a.prompt
    WHERE a.player = ? ORDER BY a.day`).bind(player)
    .all<{ day: string; prompt: string; text: string; valid: number; prompts: string; answers: number; same: number }>();
  return rows.results.map((r) => ({
    day: r.day, text: r.text, valid: r.valid === 1, same: r.same, answers: r.answers,
    mode: (JSON.parse(r.prompts) as Prompt[]).find((p) => p.id === r.prompt)?.mode ?? 'match',
  }));
}

/** Closed days that someone played, newest first. */
export async function closedDays(env: Env, today: string): Promise<{ day: string; players: number; full: boolean }[]> {
  const rows = await env.DB.prepare(`SELECT day, players, (SELECT COUNT(*) FROM daily_total t WHERE t.day = d.day AND t.answers >= ${MIN_CROWD}) AS ready
    FROM daily_day d WHERE day < ? AND players > 0 ORDER BY day DESC LIMIT 3650`)
    .bind(today).all<{ day: string; players: number; ready: number }>();
  return rows.results.map((r) => ({ day: r.day, players: r.players, full: r.ready === 5 }));
}

/**
 * Daily clean-up: cuts the link between a player id and old answers. Totals stay, but wordings
 * that never reached 5 people could be personal, so they fold into one unnamed total.
 */
export async function forgetOldLinks(env: Env, now: number): Promise<void> {
  const before = addDays(dayOf(now), -KEEP_LINK_DAYS);
  const rare = `day < ?1 AND key <> '' AND (SELECT SUM(t.count) FROM daily_tally t WHERE t.day = daily_tally.day AND t.prompt = daily_tally.prompt AND t.key = daily_tally.key) < ${MIN_PUBLIC}`;
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO daily_tally (day, prompt, key, variant, valid, count) SELECT day, prompt, '', '', 0, SUM(count) FROM daily_tally WHERE ${rare} GROUP BY day, prompt
      ON CONFLICT (day, prompt, key, variant) DO UPDATE SET count = count + excluded.count`).bind(before),
    // Rows of one answer differ by wording, and each delete would change its siblings' sum, so pick them all first.
    env.DB.prepare(`DELETE FROM daily_tally WHERE (day, prompt, key) IN (SELECT day, prompt, key FROM daily_tally WHERE day < ?1 AND key <> '' GROUP BY day, prompt, key HAVING SUM(count) < ${MIN_PUBLIC})`).bind(before),
    env.DB.prepare('DELETE FROM daily_answer WHERE day < ?').bind(before),
    env.DB.prepare('DELETE FROM daily_play WHERE day < ?').bind(before),
  ]);
}
