import { BRAND } from '../shared/brand';
import { CODE_LETTERS, parseCode } from '../shared/code';
import type { Env } from './env';
import { html } from './html';
import { page, redirect, sameOrigin } from './http';
import { allowed } from './limits';
import { count } from './metrics';
import { home } from './pages/home';
import { gameShell, sitePage } from './pages/layout';

export { Room } from './room';

async function createRoom(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  if (!sameOrigin(request)) return new Response('Forbidden', { status: 403 });
  if (!(await allowed(env, env.LIMIT_CREATE, request))) return redirect('/?problem=busy');
  for (let i = 0; i < 8; i++) {
    const code = [...crypto.getRandomValues(new Uint8Array(4))].map((b) => CODE_LETTERS[b % 20]).join('');
    if (await env.ROOMS.getByName(code).create(code)) {
      ctx.waitUntil(count(env, ['rooms_created']));
      return redirect(`/r/${code}`);
    }
  }
  return redirect('/?problem=busy');
}

async function socket(request: Request, env: Env, rawCode: string): Promise<Response> {
  if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
  if (!sameOrigin(request)) return new Response('Forbidden', { status: 403 });
  const code = parseCode(rawCode);
  if (!code) return new Response('Not found', { status: 404 });
  if (!(await allowed(env, env.LIMIT_JOIN, request))) return new Response('Too many', { status: 429 });
  return env.ROOMS.getByName(code).fetch(request);
}

async function route(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : '/';
  const get = request.method === 'GET' || request.method === 'HEAD';

  if (path === '/rooms' && request.method === 'POST') return createRoom(request, env, ctx);
  const ws = /^\/api\/rooms\/([^/]+)\/ws$/.exec(path);
  if (ws) return socket(request, env, ws[1]!);
  if (!get) return new Response('Method not allowed', { status: 405 });

  if (path === '/') return page(home(url.searchParams.get('problem')), url.host);
  if (path === '/join') {
    const code = parseCode(url.searchParams.get('code') ?? '');
    return redirect(code ? `/r/${code}` : '/?problem=code');
  }
  const room = /^\/r\/([^/]+)$/.exec(path);
  if (room) {
    const code = parseCode(room[1]!);
    if (code && code !== room[1]) return redirect(`/r/${code}`);
    return page(gameShell({ title: `${BRAND} room`, noindex: true, script: 'party' }), url.host, { status: code ? 200 : 404 });
  }
  return page(
    sitePage({ title: `Not found | ${BRAND}`, noindex: true }, html`<h1>That page isn't here</h1>
<p>The link may be mistyped.</p><p><a class="button" href="/">Go to the home page</a></p>`),
    url.host,
    { status: 404 },
  );
}

export default {
  async fetch(request, env, ctx) {
    try {
      return await route(request, env, ctx);
    } catch (e) {
      // The name only. Messages can carry what a player typed.
      console.error('request failed', e instanceof Error ? e.name : 'unknown');
      return new Response('Something broke. Try again.', { status: 500 });
    }
  },
} satisfies ExportedHandler<Env>;
