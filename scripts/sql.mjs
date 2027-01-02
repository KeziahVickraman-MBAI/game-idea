// Runs one statement on the live database: npm run sql -- "SELECT * FROM report"
// Put TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in .env.local first. Git ignores that file.
import { createClient } from '@libsql/client';
import { existsSync } from 'node:fs';

if (existsSync('.env.local')) process.loadEnvFile('.env.local');
const url = process.env.TURSO_DATABASE_URL;
if (!url || !process.argv[2]) {
  console.error('Usage: npm run sql -- "SELECT * FROM report", with TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in .env.local');
  process.exit(1);
}
const db = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });
const { rows, rowsAffected } = await db.execute(process.argv[2]);
if (rows.length) console.table(rows.map((r) => ({ ...r })));
else console.log(`No rows. Changed: ${rowsAffected}`);
db.close();
