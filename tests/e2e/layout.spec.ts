import { expect, test, type Page } from '@playwright/test';
import { answerAll, closeAll, guessAll, hideAnswers, NAMES, openRoom, playRounds, promptOn, start } from './helpers';

const WIDTHS = [{ width: 360, height: 640 }, { width: 390, height: 844 }, { width: 1280, height: 800 }];

/** No sideways scroll, no control under 44px, no input text under 16px. */
async function fits(page: Page, where: string): Promise<void> {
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
    for (const el of document.querySelectorAll<HTMLElement>('.group-label, .slip span, .face b, .quote, .who, .person-name, .crowd-name, .guess-text, h1')) {
      if (!el.closest('.sr-only') && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== 'inline') out.push(`clipped ${el.className} ${el.textContent}`);
    }
    return out;
  });
  expect(bad, where).toEqual([]);
}

test('eight people with the longest names and answers fit every screen', async ({ browser }) => {
  test.setTimeout(300_000);
  const long = NAMES.map((n, i) => `${n}WWWWWWWWWWWWWWWW`.slice(0, 15) + i);
  const { seats } = await openRoom(browser, 8, {}, long);
  await Promise.all(seats.map((s, i) => s.page.setViewportSize(WIDTHS[i % 3]!)));
  const check = (where: string) => Promise.all(seats.slice(0, 3).map((s, i) => fits(s.page, `${where} at ${WIDTHS[i]!.width}`)));
  await check('lobby');
  await start(seats[0]!);
  for (let r = 0; r < 4; r++) {
    await Promise.all(seats.slice(0, 3).map((s) => expect(s.page.locator('.mode-card h1')).toBeVisible()));
    await check(`mode card ${r}`);
    await Promise.all(seats.map((s) => expect(s.page.getByLabel('Your answer')).toBeVisible()));
    await check(`answer ${r}`);
    if (r === 0) {
      await Promise.all(seats.slice(0, 3).map((s) => s.page.getByRole('button', { name: 'Leave the room' }).click()));
      await check('leave prompt');
      await Promise.all(seats.slice(0, 3).map((s) => s.page.getByRole('button', { name: 'Stay' }).click()));
    }
    await answerAll(seats, (i) => (i % 2 ? `${'W'.repeat(38)}${i}x` : i === 2 ? '🦄'.repeat(20) : `a really rather long answer number ${i} ok`.slice(0, 40)));
    if (r === 3) { await check('guess'); await guessAll(seats); }
    for (let t = 0; t < 4; t++) { await seats[0]!.page.waitForTimeout(700); await check(`reveal ${r}.${t}`); }
    const next = seats[0]!.page.getByRole('button', { name: 'Show scores' });
    await expect(next).toBeVisible({ timeout: 45_000 });
    await check(`revealed ${r}`);
    await next.click();
    await expect(seats[0]!.page.getByRole('heading', { name: 'Scores' })).toBeVisible();
    await check(`scores ${r}`);
  }
  await playRounds({ from: 4, seats: () => seats, host: () => seats[0]! });
  await check('final');
  await closeAll(seats);
});

test('a short name is never clipped beside a long one in a Bluff accusation', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  // From our own address, or the fonts would not load and every width would be wrong.
  await page.goto('/about');
  const long = 'AnaWWWWWWWWWWWW0';
  const person = (n: string) => `<span class="person"><svg class="avatar" width="28" height="28"></svg><span class="person-name">${n}</span></span>`;
  const row = (by: string, guess: string) => `<li class="wrong">${person(by)}<span class="says">says</span>${person(guess)}<b class="mark">Nope</b></li>`;
  await page.setContent(`<link rel="stylesheet" href="/assets/style.css"><body class="game"><div id="app"><main class="reveal"><ul class="accusations">${row(long, 'You') + row('You', long) + row(long, long)}</ul></main></div>`);
  await expect(page.locator('.accusations')).toHaveCSS('display', 'grid');
  expect(await page.evaluate(async () => { await document.fonts.ready; return [...document.fonts].some((f) => f.status === 'loaded'); })).toBe(true);
  const clipped = await page.locator('.person-name').evaluateAll((all) => all.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
  expect(clipped).toEqual([]);
});

test('with eight players on a small phone, each Hide card is on screen when it flips', async ({ browser }) => {
  const { seats } = await openRoom(browser, 8);
  const page = seats[0]!.page;
  await page.setViewportSize({ width: 360, height: 640 });
  await start(seats[0]!);
  const ready = () => Promise.all(seats.map((s) => expect(s.page.getByLabel('Your answer')).toBeVisible()));
  await ready();
  await answerAll(seats, () => 'same');
  await page.getByRole('button', { name: /Skip ahead|Show scores/ }).click();
  await ready();
  await answerAll(seats, hideAnswers(await promptOn(seats[0]!)));
  for (const i of [1, 6, 7]) {
    const card = page.locator('.flip-card').nth(i);
    await expect(card).not.toHaveClass(/down/, { timeout: 15_000 });
    await expect.poll(async () => {
      const [box, bar] = await Promise.all([card.boundingBox(), page.locator('.actions').boundingBox()]);
      return box!.y >= 0 && box!.y + box!.height <= bar!.y + 1;
    }, { timeout: 1000 }).toBe(true);
  }
  await expect.poll(async () => {
    const [tally, bar] = await Promise.all([page.locator('.tally').boundingBox(), page.locator('.actions').boundingBox()]);
    return !!tally && tally.y + tally.height <= bar!.y + 1;
  }, { timeout: 10_000 }).toBe(true);
  await closeAll(seats);
});

test('the answer box and button stay above an open keyboard', async ({ browser }) => {
  const { seats } = await openRoom(browser, 3);
  const page = seats[1]!.page;
  // About what is left of a small phone once its keyboard is up.
  await page.setViewportSize({ width: 360, height: 640 });
  await start(seats[0]!);
  await page.getByLabel('Your answer').focus();
  await page.setViewportSize({ width: 360, height: 300 });
  await expect(page.getByLabel('Your answer')).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('button', { name: 'Lock it in' })).toBeInViewport({ ratio: 1 });
  await closeAll(seats);
});
