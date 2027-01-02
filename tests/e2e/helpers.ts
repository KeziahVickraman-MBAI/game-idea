import AxeBuilder from '@axe-core/playwright';
import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';

import hideBank from '../../content/hide.json' with { type: 'json' };

const problems = new WeakMap<Page, string[]>();
/** Any script error or blocked resource on any page fails the test that caused it. */
export function watch(page: Page): void {
  const list: string[] = [];
  problems.set(page, list);
  page.on('pageerror', (e) => list.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') list.push(`console: ${m.text()}`); });
}

export interface Seat { name: string; page: Page; context: BrowserContext }
type ContextOptions = Parameters<Browser['newContext']>[0];

export const NAMES = ['Ana', 'Ben', 'Chidi', 'Dee', 'Elif', 'Farah', 'Gus', 'Hana'];

export async function takeSeat(browser: Browser, url: string, name: string, options: ContextOptions = {}): Promise<Seat> {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  watch(page);
  await page.goto(url);
  await page.getByLabel('Nickname').fill(name);
  await page.getByRole('button', { name: /(Join|Open) the room/ }).click();
  await expect(page.getByRole('heading', { name: /of 8 players/ })).toBeVisible();
  return { name, page, context };
}

/** Opens a room through the home page and fills it. The first seat is the host. */
export async function openRoom(browser: Browser, count: number, options: ContextOptions = {}, names: string[] = NAMES): Promise<{ url: string; seats: Seat[] }> {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  watch(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Start a room' }).first().click();
  await expect(page).toHaveURL(/\/r\/[A-Z]{4}$/);
  const url = page.url();
  await page.getByLabel('Nickname').fill(names[0]!);
  await page.getByRole('button', { name: 'Open the room' }).click();
  const seats: Seat[] = [{ name: names[0]!, page, context }];
  for (const name of names.slice(1, count)) seats.push(await takeSeat(browser, url, name, options));
  await expect(page.getByRole('heading', { name: `${count} of 8 players` })).toBeVisible();
  return { url, seats };
}

export const start = (host: Seat) => host.page.getByRole('button', { name: 'Start the game' }).click();

export async function answerAll(seats: Seat[], text: (i: number) => string): Promise<void> {
  await Promise.all(seats.map(async (s, i) => {
    await s.page.getByLabel('Your answer').fill(text(i));
    await s.page.getByRole('button', { name: 'Lock it in' }).click();
  }));
}

/** Names the first suspect for every answer. */
export async function guessAll(seats: Seat[]): Promise<void> {
  const each = Math.min(3, seats.length - 1);
  await Promise.all(seats.map(async (s) => {
    for (let i = 1; i <= each; i++) {
      await expect(s.page.getByText(`Answer ${i} of ${each}`)).toBeVisible();
      await s.page.getByRole('group', { name: 'Who wrote this?' }).getByRole('button').first().click();
    }
  }));
}

export const MODES = ['match', 'hide', 'match', 'bluff', 'match', 'hide', 'bluff'] as const;

/** Hide answers that fit the prompt on screen: two crash, one is not on the list, the rest survive. */
export function hideAnswers(prompt: string): (i: number) => string {
  const accepted = hideBank.find((p) => p.text === prompt)!.accepted;
  return (i) => (i < 2 ? accepted[0]! : i === 2 ? 'a dragon' : accepted[(i - 2) % accepted.length]!);
}
export const promptOn = (s: Seat): Promise<string> => s.page.locator('h1.prompt').innerText();

export interface PlayOptions {
  from?: number;
  /** Wait for each reveal to play out instead of skipping it. */
  watchReveal?: boolean;
  /** Runs at each moment, for refreshes, departures and screenshots. */
  at?: (moment: 'modeCard' | 'answering' | 'guessing' | 'reveal' | 'revealed' | 'scores', round: number) => Promise<void>;
  seats: () => Seat[];
  host: () => Seat;
}

export async function playRounds({ from = 0, watchReveal = false, at = async () => {}, seats, host }: PlayOptions): Promise<void> {
  for (let r = from; r < 7; r++) {
    await expect(host().page.locator('.mode-card h1')).toBeVisible();
    await at('modeCard', r);
    await Promise.all(seats().map((s) => expect(s.page.getByLabel('Your answer')).toBeVisible()));
    await at('answering', r);
    const hide = MODES[r] === 'hide' ? hideAnswers(await promptOn(host())) : null;
    await answerAll(seats(), (i) => (hide ? hide(i) : MODES[r] === 'match' ? ['phone', 'Phones', 'keys', 'money'][i % 4]! : `secret ${i} of ${r}`));
    if (MODES[r] === 'bluff') {
      await Promise.all(seats().map((s) => expect(s.page.getByRole('heading', { name: 'Who wrote this?' })).toBeVisible()));
      await at('guessing', r);
      await guessAll(seats());
    }
    const next = host().page.getByRole('button', { name: /Show scores|Skip ahead/ });
    await expect(next).toBeVisible();
    await at('reveal', r);
    if (watchReveal) {
      await expect(host().page.getByRole('button', { name: 'Show scores' })).toBeVisible({ timeout: 45_000 });
      await at('revealed', r);
    }
    await next.click();
    await expect(host().page.getByRole('heading', { name: 'Scores' })).toBeVisible();
    await at('scores', r);
  }
  await Promise.all(seats().map((s) => expect(s.page.getByRole('button', { name: 'Copy result' })).toBeVisible()));
}

export async function closeAll(seats: Seat[]): Promise<void> {
  await Promise.all(seats.map((s) => s.context.close()));
  for (const s of seats) expect(problems.get(s.page) ?? [], s.name).toEqual([]);
}

export async function clean(page: Page, where: string): Promise<void> {
  // Entrance animations fade things in, which reads as low contrast halfway through.
  await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {}))));
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => `${n.target} ${n.failureSummary}`).join(' | ')}`), where).toEqual([]);
}

/** No sideways scroll, no control under 44px, no input text under 16px. */
export async function fits(page: Page, where: string): Promise<void> {
  const bad = await page.evaluate(() => {
    const out: string[] = [];
    const root = document.documentElement;
    if (root.scrollWidth > root.clientWidth) out.push(`scrolls sideways: ${root.scrollWidth} > ${root.clientWidth}`);
    for (const el of document.querySelectorAll<HTMLElement>('button, a[href], input')) {
      const r = el.getBoundingClientRect();
      if (!r.width || el.closest('.sr-only, .skip')) continue;
      // offset sizes ignore entrance animations, which briefly scale things.
      if (el.offsetWidth < 44 || el.offsetHeight < 44) out.push(`small target ${el.textContent || el.id} ${el.offsetWidth}x${el.offsetHeight}`);
      if (r.right > root.clientWidth + 1 || r.left < -1) out.push(`off screen ${el.textContent}`);
      if (el.matches('input') && parseFloat(getComputedStyle(el).fontSize) < 16) out.push('small input text');
    }
    for (const el of document.querySelectorAll<HTMLElement>('.group-label, .slip span, .face b, .quote, .who, .person-name, .crowd-name, .guess-text, .slot-name, h1')) {
      if (!el.closest('.sr-only') && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== 'inline') out.push(`clipped ${el.className} ${el.textContent}`);
    }
    return out;
  });
  expect(bad, where).toEqual([]);
}

/** In a one-game room's lobby, changes which game it is. */
export async function pickGame(host: Seat, name: string): Promise<void> {
  await host.page.getByRole('button', { name: 'Change' }).click();
  await host.page.getByText(name, { exact: true }).last().click();
  await expect(host.page.locator('.picked h2')).toHaveText(name);
}
