import type { Html } from './html';

/** Game and plain pages: nothing but our own files, so no ad or tracker could load even by mistake. */
function strictPolicy(host: string): string {
  return [
    "default-src 'none'", "script-src 'self'", "style-src 'self'", "font-src 'self'", "img-src 'self' data:",
    // Older Safari does not count WebSockets as 'self'.
    `connect-src 'self' ws://${host} wss://${host}`,
    "manifest-src 'self'", "form-action 'self'", "base-uri 'none'", "frame-ancestors 'none'",
  ].join('; ');
}

export function secured(headers: Headers, host: string, policy = strictPolicy(host)): Headers {
  headers.set('Content-Security-Policy', policy);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  headers.set('Strict-Transport-Security', 'max-age=31536000');
  return headers;
}

export function page(body: Html, host: string, init: { status?: number; cache?: string; policy?: string } = {}): Response {
  const headers = new Headers({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': init.cache ?? 'no-store' });
  return new Response(body.text, { status: init.status ?? 200, headers: secured(headers, host, init.policy) });
}

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  });
}

export const redirect = (to: string, status = 303): Response =>
  new Response(null, { status, headers: { Location: to, 'Cache-Control': 'no-store' } });

/** Browsers always send Origin on POSTs and WebSockets, so a mismatch is another site. */
export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get('Origin');
  if (!origin) return false;
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch {
    return false;
  }
}

/** Used as a rate limit key only. Never stored or logged. */
export const clientIp = (request: Request): string => request.headers.get('CF-Connecting-IP') ?? 'local';
