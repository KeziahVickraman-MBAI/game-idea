import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import type { Duplex } from 'node:stream';
import { WebSocketServer } from 'ws';
import { MAX_MESSAGE } from '../shared/protocol';
import type { Context, Env } from './env';
import { CLIENT_IP } from './http';
import { admit, handle } from './index';

export interface Options {
  /** Behind Vercel, whose edge writes the forwarded headers itself. Anywhere else a visitor could forge them. */
  proxied: boolean;
  waitUntil: Context['waitUntil'];
  /** Answers a request before the app sees it. Used to serve files locally, where there is no CDN. */
  first?: (req: IncomingMessage, res: ServerResponse) => boolean;
}

const one = (value: string | string[] | undefined): string => (Array.isArray(value) ? value[0] : value)?.split(',')[0]?.trim() ?? '';

/** Throws if the request makes no sense, such as a Host that is not one. */
function toRequest(req: IncomingMessage, proxied: boolean): Request {
  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) {
    if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(', ') : value);
  }
  headers.set(CLIENT_IP, (proxied && one(req.headers['x-forwarded-for'])) || req.socket.remoteAddress || 'local');
  const scheme = proxied ? one(req.headers['x-forwarded-proto']) || 'https' : 'http';
  const method = req.method ?? 'GET';
  const body = method === 'GET' || method === 'HEAD' ? {} : { body: Readable.toWeb(req) as ReadableStream, duplex: 'half' as const };
  return new Request(new URL(`${scheme}://${req.headers.host ?? ''}${req.url ?? '/'}`), { method, headers, ...body });
}

async function respond(res: ServerResponse, reply: Response, head: boolean): Promise<void> {
  res.statusCode = reply.status;
  for (const [name, value] of reply.headers) if (name !== 'set-cookie') res.setHeader(name, value);
  const cookies = reply.headers.getSetCookie();
  if (cookies.length) res.setHeader('Set-Cookie', cookies);
  const body = Buffer.from(await reply.arrayBuffer());
  res.end(head ? undefined : body);
}

function refuse(socket: Duplex, status: number): void {
  socket.end(`HTTP/1.1 ${status} Refused\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}

export function createApp(env: Env, { proxied, waitUntil, first }: Options): Server {
  const server = createServer((req, res) => {
    if (first?.(req, res)) return;
    let request: Request;
    try {
      request = toRequest(req, proxied);
    } catch {
      res.writeHead(400).end();
      return;
    }
    handle(request, env, { waitUntil }).then((reply) => respond(res, reply, req.method === 'HEAD')).catch(() => res.destroy());
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE * 8 });
  server.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    socket.on('error', () => socket.destroy());
    void (async () => {
      let request: Request;
      try {
        request = toRequest(req, proxied);
      } catch {
        return refuse(socket, 400);
      }
      const room = await admit(request, env);
      if (typeof room !== 'string') return refuse(socket, room.status);
      wss.handleUpgrade(req, socket, head, (ws) => env.ROOMS.open(room, ws));
    })().catch((e: unknown) => {
      console.error('socket failed', e instanceof Error ? e.name : 'unknown');
      refuse(socket, 500);
    });
  });
  return server;
}
