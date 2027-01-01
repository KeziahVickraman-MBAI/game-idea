import { DURATIONS, type Durations } from '../shared/room';
import type { Room } from './room';

export interface Env {
  ASSETS: Fetcher;
  ROOMS: DurableObjectNamespace<Room>;
  DB: D1Database;
  LIMIT_CREATE: RateLimit;
  LIMIT_JOIN: RateLimit;
  LIMIT_WRITE: RateLimit;
  ADS_ENABLED: string;
  ADSENSE_CLIENT: string;
  ADSENSE_SLOT_RESULTS: string;
  ADSENSE_SLOT_ARCHIVE: string;
  ADSENSE_SLOT_HOME: string;
  SITE_ORIGIN: string;
  CONTACT_EMAIL: string;
  /** Set only by test runners, on the command line. Never in wrangler.jsonc. */
  TEST_HOOKS?: string;
  TEST_DURATIONS?: string;
}

export const testing = (env: Env): boolean => env.TEST_HOOKS === '1';

export function durations(env: Env): Durations {
  if (!testing(env) || !env.TEST_DURATIONS) return DURATIONS;
  return { ...DURATIONS, ...(JSON.parse(env.TEST_DURATIONS) as Partial<Durations>) };
}
