// Brings a database up to date: node scripts/migrate.mjs [url]. Safe to run again at any time.
import { createClient } from '@libsql/client';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const DIR = join(import.meta.dirname, '..', 'migrations');

/** Each file runs once, whole or not at all. Files must not put a semicolon inside a comment or a string. */
export async function migrate(url, authToken) {
  const db = createClient({ url, ...(authToken ? { authToken } : {}) });
  try {
    await db.execute('CREATE TABLE IF NOT EXISTS migration (name TEXT PRIMARY KEY) WITHOUT ROWID');
    const done = new Set((await db.execute('SELECT name FROM migration')).rows.map((r) => r.name));
    const todo = readdirSync(DIR).filter((f) => f.endsWith('.sql') && !done.has(f)).sort();
    for (const name of todo) {
      const sql = readFileSync(join(DIR, name), 'utf8').replace(/^\s*--.*$/gm, '');
      const statements = sql.split(';').map((s) => s.trim()).filter(Boolean);
      await db.batch([...statements, { sql: 'INSERT INTO migration (name) VALUES (?)', args: [name] }], 'write');
    }
    return todo;
  } finally {
    db.close();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const url = process.argv[2] ?? process.env.TURSO_DATABASE_URL;
  const missing = [
    ...(url ? [] : ['TURSO_DATABASE_URL (from Turso)']),
    ...(process.env.VERCEL && !process.env.REDIS_URL && !process.env.KV_URL ? ['REDIS_URL (from Upstash for Redis)'] : []),
  ];
  if (missing.length) {
    const where = process.env.VERCEL_ENV ?? 'this';
    console.error(`\nThe code built fine, but the ${where} environment is missing: ${missing.join(' and ')}.`);
    // Names only. The values are secrets.
    const found = Object.keys(process.env).filter((name) => /REDIS|KV_|TURSO|UPSTASH/.test(name) && !name.startsWith('REDISMS')).sort();
    console.error(`Storage settings it does have: ${found.join(', ') || 'none'}.`);
    console.error('In your Vercel project, open Storage, add what is missing and connect it to this project for');
    console.error('Production, with no custom prefix. Then redeploy.\n');
    process.exit(1);
  }
  const done = await migrate(url, process.env.TURSO_AUTH_TOKEN);
  console.log(done.length ? `Applied ${done.join(', ')}` : 'The database is up to date.');
}
