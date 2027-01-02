import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { CONTENT } from '../../src/shared/prompts';

const dir = mkdtempSync(join(tmpdir(), 'bundle-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

it('puts no prompt, word or question in the files phones download', () => {
  execFileSync('npx', ['vite', 'build', '--outDir', dir, '--emptyOutDir'], { stdio: 'pipe' });
  const code = readdirSync(join(dir, 'assets')).filter((f) => f.endsWith('.js')).map((f) => readFileSync(join(dir, 'assets', f), 'utf8')).join('\n');
  expect(code.length).toBeGreaterThan(10_000);
  const found = Object.values(CONTENT).flat().map((x) => x.text).filter((t) => code.includes(t) || code.includes(t.replaceAll('\'', '\\\'')));
  expect(found).toEqual([]);
}, 60_000);
