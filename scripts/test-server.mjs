// Runs the built Worker locally with an empty throwaway database. Usage: test-server.mjs <port> [--ads]
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const port = process.argv[2];
const ads = process.argv.includes('--ads');
const slow = process.argv.includes('--real-time');
const dir = mkdtempSync(join(tmpdir(), 'sameish-'));
const env = { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true' };
const bin = join('node_modules', '.bin', 'wrangler');

execFileSync(bin, ['d1', 'migrations', 'apply', 'DB', '--local', '--persist-to', dir], { env, stdio: 'inherit' });

const vars = { TEST_HOOKS: '1' };
if (!slow) vars.TEST_DURATIONS = JSON.stringify({ modeCard: 700, scores: 900, handover: 2000, blink: 1500 });
if (ads) {
  Object.assign(vars, {
    ADS_ENABLED: 'true', ADSENSE_CLIENT: 'ca-pub-0000000000000000',
    ADSENSE_SLOT_RESULTS: '1000000001', ADSENSE_SLOT_ARCHIVE: '1000000002', ADSENSE_SLOT_HOME: '1000000003',
  });
}
const child = spawn(
  bin,
  ['dev', '--port', port, '--inspector-port', '0', '--persist-to', dir, '--show-interactive-dev-session=false', '--log-level', 'warn',
    ...Object.entries(vars).flatMap(([k, v]) => ['--var', `${k}:${v}`])],
  { env, stdio: 'inherit' },
);
const stop = () => child.kill('SIGTERM');
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
child.on('exit', (code) => {
  rmSync(dir, { recursive: true, force: true });
  process.exit(code ?? 0);
});
