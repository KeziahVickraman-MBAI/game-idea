import { applyD1Migrations, type D1Migration } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import type { Env } from '../../src/worker/env';

interface TestEnv extends Env { MIGRATIONS: D1Migration[] }

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace -- the plugin types `env` and `exports` through this
  namespace Cloudflare {
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type -- merging, not aliasing
    interface Env extends TestEnv {}
    interface GlobalProps { mainModule: typeof import('../../src/worker/index') }
  }
}

await applyD1Migrations(env.DB, env.MIGRATIONS);
