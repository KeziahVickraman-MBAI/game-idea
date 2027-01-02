import { RedisMemoryServer } from 'redis-memory-server';
import type { TestProject } from 'vitest/node';

declare module 'vitest' {
  interface ProvidedContext { redis: string }
}

/** One real Redis for the whole run. */
export default async function setup(project: TestProject): Promise<() => Promise<unknown>> {
  const redis = new RedisMemoryServer();
  project.provide('redis', `redis://127.0.0.1:${await redis.getPort()}`);
  return () => redis.stop();
}
