import { BRAND, TAGLINE } from '../../shared/brand';
import { adScript, type Ads } from '../ads';
import { html, type Html } from '../html';

export interface Meta {
  title: string;
  description?: string;
  canonical?: string;
  noindex?: boolean;
  script?: 'party' | 'daily' | 'site';
  className?: string;
  /** Set only when this page has an ad unit in it. */
  ads?: Ads | null;
}

const head = (m: Meta): Html => html`<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content">
<title>${m.title}</title>
<meta name="description" content="${m.description ?? TAGLINE}">
<meta name="theme-color" content="#1a1036">
${m.noindex ? html`<meta name="robots" content="noindex">` : ''}
${m.canonical ? html`<link rel="canonical" href="${m.canonical}">` : ''}
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/assets/style.css">
${m.script ? html`<script type="module" src="/assets/${m.script}.js"${m.ads ? html` nonce="${m.ads.nonce}"` : ''}></script>` : ''}
${m.ads ? adScript(m.ads) : ''}`;

/** A bare page for the game screens. No site navigation, and never any ads. */
export const gameShell = (m: Omit<Meta, 'ads'>): Html => html`<!doctype html>
<html lang="en"><head>${head(m)}</head>
<body class="game"><div id="app"><noscript><p>${BRAND} needs JavaScript to play. <a href="/how-to-play">Read how it works</a>.</p></noscript></div></body></html>`;

export const sitePage = (m: Meta, main: Html): Html => html`<!doctype html>
<html lang="en"><head>${head(m)}</head>
<body class="site ${m.className ?? ''}">
<a class="skip" href="#main">Skip to content</a>
<header class="site-head"><a class="wordmark" href="/">${BRAND}</a>
<nav aria-label="Main"><a href="/daily">Daily</a><a href="/how-to-play">How to play</a><a href="/archive">Archive</a></nav></header>
<main id="main">${main}</main>
<footer class="site-foot"><nav aria-label="Footer"><a href="/about">About</a><a href="/contact">Contact</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a></nav></footer>
</body></html>`;
