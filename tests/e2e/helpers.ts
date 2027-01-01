import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';

export interface Seat { name: string; page: Page; context: BrowserContext }
type ContextOptions = Parameters<Browser['newContext']>[0];

export const NAMES = ['Ana', 'Ben', 'Chidi', 'Dee', 'Elif', 'Farah', 'Gus', 'Hana'];

export async function takeSeat(browser: Browser, url: string, name: string, options: ContextOptions = {}): Promise<Seat> {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  await page.goto(url);
  await page.getByLabel('Nickname').fill(name);
  await page.getByRole('button', { name: /(Join|Open) the room/ }).click();
  await expect(page.getByRole('heading', { name: /of 8 players/ })).toBeVisible();
  return { name, page, context };
}

/** Opens a room through the home page and fills it. The first seat is the host. */
export async function openRoom(browser: Browser, count: number, options: ContextOptions = {}): Promise<{ url: string; seats: Seat[] }> {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  await page.goto('/');
  await page.getByRole('button', { name: 'Start a room' }).first().click();
  await expect(page).toHaveURL(/\/r\/[A-Z]{4}$/);
  const url = page.url();
  await page.getByLabel('Nickname').fill(NAMES[0]!);
  await page.getByRole('button', { name: 'Open the room' }).click();
  const seats: Seat[] = [{ name: NAMES[0]!, page, context }];
  for (const name of NAMES.slice(1, count)) seats.push(await takeSeat(browser, url, name, options));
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
const HIDE = ['king', 'mars', 'monday', 'asia', 'june', 'leo', '7', 'e'];

export interface PlayOptions {
  from?: number;
  /** Runs at each moment, for refreshes, departures and screenshots. */
  at?: (moment: 'modeCard' | 'answering' | 'guessing' | 'reveal' | 'revealed' | 'scores', round: number) => Promise<void>;
  seats: () => Seat[];
  host: () => Seat;
}

export async function playRounds({ from = 0, at = async () => {}, seats, host }: PlayOptions): Promise<void> {
  for (let r = from; r < 7; r++) {
    await at('modeCard', r);
    await Promise.all(seats().map((s) => expect(s.page.getByLabel('Your answer')).toBeVisible()));
    await at('answering', r);
    await answerAll(seats(), (i) => (MODES[r] === 'hide' ? HIDE[i]! : MODES[r] === 'match' ? ['phone', 'Phones', 'keys', 'money'][i % 4]! : `secret ${i} of ${r}`));
    if (MODES[r] === 'bluff') {
      await at('guessing', r);
      await guessAll(seats());
    }
    const next = host().page.getByRole('button', { name: /Show scores|Skip ahead/ });
    await expect(next).toBeVisible();
    await at('reveal', r);
    await at('revealed', r);
    await next.click();
    await expect(host().page.getByRole('heading', { name: 'Scores' })).toBeVisible();
    await at('scores', r);
  }
  await Promise.all(seats().map((s) => expect(s.page.getByRole('button', { name: 'Copy result' })).toBeVisible()));
}

export const closeAll = (seats: Seat[]) => Promise.all(seats.map((s) => s.context.close()));
