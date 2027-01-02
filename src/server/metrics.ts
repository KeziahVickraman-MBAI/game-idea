import * as v from 'valibot';
import { clock, type Context, type Env } from './env';
import { readText, sameOrigin } from './http';
import { allowed } from './limits';

/** Adds to daily totals. Counts only: no ids, so nothing here can describe a person. */
export async function count(env: Env, names: string[], now = Date.now()): Promise<void> {
  if (!names.length) return;
  const day = new Date(now).toISOString().slice(0, 10);
  const add = env.DB.prepare(
    'INSERT INTO metric (day, name, count) VALUES (?1, ?2, 1) ON CONFLICT (day, name) DO UPDATE SET count = count + 1',
  );
  try {
    await env.DB.batch(names.map((n) => add.bind(day, n)));
  } catch {
    console.error('metric write failed');
  }
}

const KINDS = new Set(['Error', 'TypeError', 'RangeError', 'ReferenceError', 'SyntaxError', 'DOMException', 'NetworkError', 'NotAllowedError', 'QuotaExceededError']);
const oops = v.strictObject({ name: v.pipe(v.string(), v.maxLength(60)), screen: v.picklist(['party', 'daily']) });

/** Counts a browser error by kind. Messages are never sent, since they can hold what someone typed. */
export async function postError(request: Request, env: Env, ctx: Context): Promise<Response> {
  if (!sameOrigin(request)) return new Response(null, { status: 403 });
  if (!(await allowed(env, env.LIMIT_REPORT, request))) return new Response(null, { status: 429 });
  const body = await readText(request, 200);
  let data: unknown = null;
  try { data = body ? JSON.parse(body) : null; } catch { /* stays null */ }
  const parsed = v.safeParse(oops, data);
  if (!parsed.success) return new Response(null, { status: 400 });
  const kind = KINDS.has(parsed.output.name) ? parsed.output.name : 'Other';
  ctx.waitUntil(count(env, [`error_${parsed.output.screen}_${kind}`], clock(env, request)));
  return new Response(null, { status: 204 });
}
