import { createClient } from '@libsql/client';
import { createClient as createHttpClient } from '@libsql/client/http';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, inject, vi } from 'vitest';
import { WebSocket } from 'ws';
import { migrate } from '../../scripts/migrate.mjs';
import type { ClientMessage, ServerMessage } from '../../src/shared/protocol';
import type { RoomView } from '../../src/shared/view';
import { openDb, type Db } from '../../src/server/db';
import { createEnv, readVars, type Env } from '../../src/server/env';
import { handle } from '../../src/server/index';
import { createApp } from '../../src/server/node';
import { Store } from '../../src/server/store';

const cleanups: (() => void)[] = [];
afterAll(() => { for (const c of cleanups.reverse()) c(); });

/** An empty database that goes away with the test file. */
async function freshDb(): Promise<Db> {
  // Optional: the same tests over HTTPS, as in production, against a local Turso server (sqld).
  // Its database is not emptied between files, so run one file at a time against a new one.
  const remote = process.env.TEST_TURSO_URL;
  if (remote) {
    await migrate(remote);
    const db = openDb(createHttpClient, remote);
    cleanups.push(() => db.close());
    return db;
  }
  const dir = mkdtempSync(join(tmpdir(), 'sameish-test-'));
  const url = `file:${join(dir, 'test.db')}`;
  await migrate(url);
  const db = openDb(createClient, url);
  cleanups.push(() => { db.close(); rmSync(dir, { recursive: true, force: true }); });
  return db;
}

export const redisUrl = (): string => inject('redis');

/** As it is with nothing set in the dashboard. */
export async function testEnv(vars: Record<string, string> = {}, db?: Db): Promise<{ env: Env; store: Store }> {
  const store = new Store(redisUrl());
  cleanups.push(() => store.close());
  return { env: createEnv(readVars(vars), db ?? (await freshDb()), store), store };
}

/** Runs one request and waits for the work it left behind. */
export async function fetchApp(request: Request, env: Env): Promise<Response> {
  const work: Promise<unknown>[] = [];
  const res = await handle(request, env, { waitUntil: (w) => work.push(w) });
  await Promise.all(work);
  return res;
}

export interface Running { env: Env; store: Store; server: Server; origin: string; proxied: boolean }

/** A whole server on a real port. Several of them share one Redis, as on Vercel. */
export async function serve(vars: Record<string, string> = { TEST_HOOKS: '1' }, { db, proxied = false }: { db?: Db; proxied?: boolean } = {}): Promise<Running> {
  const { env, store } = await testEnv(vars, db);
  const server = createApp(env, { proxied, waitUntil: () => {} });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  cleanups.push(() => { env.ROOMS.shutdown(); server.close(); server.closeAllConnections(); });
  return { env, store, server, proxied, origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}

export class Phone {
  messages: ServerMessage[] = [];
  closed: number | null = null;
  token: string | null = null;
  swaps = 0;
  private constructor(readonly ws: WebSocket) {
    ws.on('message', (data) => {
      const m = JSON.parse(String(data)) as ServerMessage;
      if (m.type === 'swap') this.swaps++;
      if (m.type === 'welcome') this.token = m.token;
      this.messages.push(m);
    });
    ws.on('close', (code) => { this.closed = code; });
  }
  static async open(at: Running, code: string): Promise<Phone> {
    const ws = new WebSocket(`${at.origin.replace('http', 'ws')}/api/rooms/${code}/ws`, { headers: { Origin: at.origin } });
    const phone = new Phone(ws);
    await new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); });
    return phone;
  }
  static async join(at: Running, code: string, name: string): Promise<Phone> {
    const p = await Phone.open(at, code);
    p.send({ type: 'join', name, returning: false });
    await p.until(() => p.view !== undefined);
    return p;
  }
  static async back(at: Running, code: string, token: string | null): Promise<Phone> {
    const p = await Phone.open(at, code);
    p.send({ type: 'hello', token });
    return p;
  }
  send(m: ClientMessage) { this.ws.send(JSON.stringify(m)); }
  get view(): RoomView | undefined {
    const last = this.messages.findLast((m) => m.type === 'view');
    return last?.type === 'view' ? last.view : undefined;
  }
  get errors() { return this.messages.flatMap((m) => (m.type === 'error' ? [m.error] : [])); }
  until(check: () => boolean, timeout = 2000) {
    return vi.waitFor(() => { if (!check()) throw new Error(`waiting: ${JSON.stringify(this.messages.at(-1))}`); }, { timeout, interval: 10 });
  }
}
