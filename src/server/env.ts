import { DURATIONS, type Durations } from '../shared/room';
import { openDb, type CreateClient, type Db } from './db';
import { count } from './metrics';
import { Rooms, SOCKET_LIFE, type SocketLife } from './rooms';
import { Store, type RateLimit } from './store';

/** Settings that are plain text. Every one of them may be left unset on Vercel. */
export interface Vars {
  ADS_ENABLED: string;
  ADSENSE_CLIENT: string;
  ADSENSE_SLOT_RESULTS: string;
  ADSENSE_SLOT_ARCHIVE: string;
  ADSENSE_SLOT_HOME: string;
  SITE_ORIGIN: string;
  CONTACT_EMAIL: string;
  CRON_SECRET: string;
  /** Set only by test runners. Ignored on Vercel, whatever the dashboard says. */
  TEST_HOOKS?: string;
  TEST_DURATIONS?: string;
  TEST_SOCKET_LIFE?: string;
}

export interface Env extends Vars {
  DB: Db;
  ROOMS: Rooms;
  LIMIT_CREATE: RateLimit;
  LIMIT_JOIN: RateLimit;
  LIMIT_WRITE: RateLimit;
  LIMIT_REPORT: RateLimit;
}

/** Work that may finish after the reply has gone. */
export interface Context { waitUntil(work: Promise<unknown>): void }

type Source = Record<string, string | undefined>;

export function readVars(from: Source): Vars {
  const text = (name: string) => from[name]?.trim() ?? '';
  return {
    ADS_ENABLED: text('ADS_ENABLED') || 'false',
    ADSENSE_CLIENT: text('ADSENSE_CLIENT'),
    ADSENSE_SLOT_RESULTS: text('ADSENSE_SLOT_RESULTS'),
    ADSENSE_SLOT_ARCHIVE: text('ADSENSE_SLOT_ARCHIVE'),
    ADSENSE_SLOT_HOME: text('ADSENSE_SLOT_HOME'),
    SITE_ORIGIN: text('SITE_ORIGIN'),
    CONTACT_EMAIL: text('CONTACT_EMAIL'),
    CRON_SECRET: text('CRON_SECRET'),
    ...(from.VERCEL || from.TEST_HOOKS !== '1' ? {} : {
      TEST_HOOKS: '1',
      ...(from.TEST_DURATIONS ? { TEST_DURATIONS: from.TEST_DURATIONS } : {}),
      ...(from.TEST_SOCKET_LIFE ? { TEST_SOCKET_LIFE: from.TEST_SOCKET_LIFE } : {}),
    }),
  };
}

/** One server's worth of everything a request needs. */
export function createEnv(vars: Vars, DB: Db, store: Store): Env {
  const env = {
    ...vars,
    DB,
    LIMIT_CREATE: store.limiter('create', 10),
    LIMIT_JOIN: store.limiter('join', 120),
    LIMIT_WRITE: store.limiter('write', 20),
    LIMIT_REPORT: store.limiter('report', 20),
  } as Env;
  env.ROOMS = new Rooms({ store, durations: durations(vars), life: socketLife(vars), count: (names) => void count(env, names) });
  return env;
}

/** From the variables that Vercel's Turso and Upstash integrations set. */
export function connect(from: Source, createClient: CreateClient): { env: Env; store: Store } {
  // Upstash gives the same address under both names. Another Redis in the project may have taken the first.
  const redis = from.REDIS_URL || from.KV_URL;
  const missing = [...(from.TURSO_DATABASE_URL ? [] : ['TURSO_DATABASE_URL']), ...(redis ? [] : ['REDIS_URL'])];
  if (missing.length) throw new Error(`Missing ${missing.join(' and ')}. Add Turso and Upstash Redis to this project, then redeploy.`);
  const store = new Store(redis!);
  return { env: createEnv(readVars(from), openDb(createClient, from.TURSO_DATABASE_URL!, from.TURSO_AUTH_TOKEN), store), store };
}

export const testing = (env: Vars): boolean => env.TEST_HOOKS === '1';

/** The time a request happens at. Tests may set their own clock. */
export function clock(env: Env, request: Request): number {
  const fake = testing(env) ? Number(request.headers.get('x-test-now')) : 0;
  return fake || Date.now();
}

function durations(vars: Vars): Durations {
  if (!testing(vars) || !vars.TEST_DURATIONS) return DURATIONS;
  return { ...DURATIONS, ...(JSON.parse(vars.TEST_DURATIONS) as Partial<Durations>) };
}

function socketLife(vars: Vars): SocketLife {
  return testing(vars) && vars.TEST_SOCKET_LIFE ? (JSON.parse(vars.TEST_SOCKET_LIFE) as SocketLife) : SOCKET_LIFE;
}
