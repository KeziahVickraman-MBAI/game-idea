import type { Env } from './env';
import { html, type Html } from './html';

export type AdPage = 'results' | 'archive' | 'home';
export interface Ads { client: string; slot: string; nonce: string }

/**
 * Ads for one page view, or null. Off unless ADS_ENABLED is exactly "true" and both ids are real
 * ids. Pages with no call to this can never carry one, and their policy blocks the script anyway.
 */
export function adsFor(env: Env, where: AdPage): Ads | null {
  const slot = { results: env.ADSENSE_SLOT_RESULTS, archive: env.ADSENSE_SLOT_ARCHIVE, home: env.ADSENSE_SLOT_HOME }[where];
  if (!adsOn(env) || !/^\d{6,20}$/.test(slot)) return null;
  return { client: env.ADSENSE_CLIENT, slot, nonce: btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16)))) };
}

/** A publisher id is set. Google checks ads.txt and the privacy page before it approves a site. */
export const adsPlanned = (env: Env): boolean => /^ca-pub-\d{16}$/.test(env.ADSENSE_CLIENT);
export const adsOn = (env: Env): boolean => env.ADS_ENABLED === 'true' && adsPlanned(env);

/** One manual unit. Space is held by CSS, and an unfilled unit folds away. */
export const adUnit = (ads: Ads | null): Html | null => ads && html`<aside class="ad" aria-label="Advertisements"><p>Advertisements</p>
<ins class="adsbygoogle" data-ad-client="${ads.client}" data-ad-slot="${ads.slot}" data-ad-format="auto" data-full-width-responsive="true"></ins>
<script nonce="${ads.nonce}">(adsbygoogle = window.adsbygoogle || []).push({});</script></aside>`;

export const adScript = (ads: Ads): Html =>
  html`<script async nonce="${ads.nonce}" src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ads.client}" crossorigin="anonymous"></script>`;

/** Google's scripts load others from many hosts, so these pages trust a nonce instead of a list. */
export const adPolicy = (ads: Ads): string => [
  "object-src 'none'", `script-src 'nonce-${ads.nonce}' 'strict-dynamic' https: 'unsafe-inline'`, "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
].join('; ');

export const adsTxt = (env: Env): string => `google.com, ${env.ADSENSE_CLIENT.replace('ca-', '')}, DIRECT, f08c47fec0942fa0\n`;
