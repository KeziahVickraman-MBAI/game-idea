import type { Env } from './env';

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
