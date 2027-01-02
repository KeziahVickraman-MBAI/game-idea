import { createClient } from '@libsql/client';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { extname, join } from 'node:path';
import { connect } from './env';
import { createApp } from './node';

const TYPES: Record<string, string> = {
  '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.webp': 'image/webp',
};

/** Serves the built files, which is the CDN's job on Vercel. Only files listed here can be asked for. */
function files(dir: string): (req: IncomingMessage, res: ServerResponse) => boolean {
  const found = new Map<string, Buffer>();
  for (const name of readdirSync(dir, { recursive: true, encoding: 'utf8' })) {
    const path = join(dir, name);
    if (statSync(path).isFile()) found.set(`/${name}`, readFileSync(path));
  }
  return (req, res) => {
    const path = (req.url ?? '/').split('?')[0]!;
    const body = found.get(path);
    if (!body) return false;
    res.writeHead(200, { 'Content-Type': TYPES[extname(path)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(body);
    return true;
  };
}

export interface Local { server: Server; stop: () => void }

/** The same app Vercel runs, on this computer. */
export function startLocal(vars: Record<string, string | undefined>, dir = 'dist/client'): Local {
  const { env, store } = connect(vars, createClient);
  const server = createApp(env, { proxied: false, waitUntil: (work) => void work, first: files(dir) });
  return {
    server,
    stop: () => {
      env.ROOMS.shutdown();
      server.close();
      store.close();
    },
  };
}
