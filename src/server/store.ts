import { Redis } from 'ioredis';
import type { RoomState } from '../shared/room';

/** What Redis holds for one room. `v` only ever rises, even when a code is used again. */
export interface RoomRecord {
  v: number;
  /** Names the write that made this version, so a server can recognise its own. */
  by?: string;
  state: RoomState;
  /** The one connection that speaks for each player. The newest tab wins, on whichever server it is. */
  seats: Record<string, { id: string; at: number }>;
}

const roomKey = (code: string) => `room:${code}`;
const leaseKey = (code: string) => `lease:${code}`;
const LEASE_TTL = 3_600_000;

/** Saves only if nobody else has since the version we read, and tells every server in the same step. */
const SAVE = `
if (redis.call('HGET', KEYS[1], 'v') or '') ~= ARGV[1] then return 0 end
redis.call('HSET', KEYS[1], 'v', ARGV[2], 'data', ARGV[3])
redis.call('PEXPIREAT', KEYS[1], ARGV[4])
redis.call('PUBLISH', KEYS[1], ARGV[3])
return 1`;

/** Records when our phones were last heard from, and returns everyone's, with the room's version. */
const LEASE = `
for i = 2, #ARGV, 2 do redis.call('HSET', KEYS[2], ARGV[i], ARGV[i + 1]) end
redis.call('PEXPIRE', KEYS[2], ARGV[1])
return { redis.call('HGET', KEYS[1], 'v') or '', redis.call('HGETALL', KEYS[2]) }`;

const HIT = `
local n = redis.call('INCR', KEYS[1])
if n == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
return n`;

/** Everything servers share about live rooms. Any of them can hold any player's socket. */
export class Store {
  private readonly db: Redis;
  private readonly sub: Redis;
  private readonly listeners = new Map<string, (rec: RoomRecord) => void>();

  constructor(url: string) {
    const options = { maxRetriesPerRequest: 3, commandTimeout: 5000, connectTimeout: 5000 };
    this.db = new Redis(url, options);
    this.sub = new Redis(url, options);
    // Without a listener a dropped connection would end the process. The client reconnects by itself.
    for (const r of [this.db, this.sub]) r.on('error', (e: Error) => console.error('redis', e.name));
    this.sub.on('message', (key: string, data: string) => this.listeners.get(key)?.(JSON.parse(data) as RoomRecord));
  }

  async load(code: string): Promise<RoomRecord | null> {
    const data = await this.db.hget(roomKey(code), 'data');
    return data === null ? null : (JSON.parse(data) as RoomRecord);
  }

  /** False if the room has moved past version `from`. Null means it must not exist yet. */
  async save(code: string, from: number | null, rec: RoomRecord, expireAt: number): Promise<boolean> {
    return (await this.db.eval(SAVE, 1, roomKey(code), from ?? '', rec.v, JSON.stringify(rec), Math.ceil(expireAt))) === 1;
  }

  async lease(code: string, heard: Map<string, number>): Promise<{ v: number | null; heard: Map<string, number> }> {
    const [v, flat] = (await this.db.eval(LEASE, 2, roomKey(code), leaseKey(code), LEASE_TTL, ...[...heard].flat())) as [string, string[]];
    const all = new Map<string, number>();
    for (let i = 0; i < flat.length; i += 2) all.set(flat[i]!, Number(flat[i + 1]));
    return { v: v ? Number(v) : null, heard: all };
  }

  async forget(code: string, connections: string[]): Promise<void> {
    await this.db.hdel(leaseKey(code), ...connections);
  }

  async listen(code: string, hear: (rec: RoomRecord) => void): Promise<void> {
    this.listeners.set(roomKey(code), hear);
    await this.sub.subscribe(roomKey(code));
  }

  async unlisten(code: string): Promise<void> {
    this.listeners.delete(roomKey(code));
    await this.sub.unsubscribe(roomKey(code));
  }

  /** At most `max` a minute per key. The key is deleted when the minute ends. */
  limiter(name: string, max: number): RateLimit {
    return {
      limit: async ({ key }) => ({ success: Number(await this.db.eval(HIT, 1, `limit:${name}:${key}`, 60_000)) <= max }),
    };
  }

  close(): void {
    this.db.disconnect();
    this.sub.disconnect();
  }
}

export interface RateLimit { limit(options: { key: string }): Promise<{ success: boolean }> }
