import { testing, type Env } from './env';
import { clientKey } from './http';
import type { RateLimit } from './store';

/** Per-IP limits. A whole party, or a school, can share one address, so they are generous. */
export async function allowed(env: Env, limiter: RateLimit, request: Request): Promise<boolean> {
  // Browser tests run dozens of players from one address, so they opt in to being limited.
  if (testing(env) && !request.headers.has('x-test-limit')) return true;
  return (await limiter.limit({ key: clientKey(request) })).success;
}
