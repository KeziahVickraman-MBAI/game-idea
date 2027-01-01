import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { answerAll, closeAll, guessAll, openRoom, start } from './helpers';

async function clean(page: Page, where: string): Promise<void> {
  // Entrance animations fade things in, which reads as low contrast halfway through.
  await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {}))));
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => `${n.target} ${n.failureSummary}`).join(' | ')}`), where).toEqual([]);
}

async function takeSeatMidGame(browser: Browser, url: string): Promise<BrowserContext> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(url);
  await page.getByLabel('Nickname').fill('Dee');
  await page.getByRole('button', { name: 'Join the room' }).click();
  return context;
}

test('site pages have no accessibility violations', async ({ page }) => {
  for (const path of ['/', '/?problem=code', '/how-to-play', '/archive', '/about', '/contact', '/privacy', '/terms', '/daily', '/daily/results', '/nowhere']) {
    await page.goto(path);
    await expect(page.locator('h1').first()).toBeVisible();
    await clean(page, path);
  }
});

test('every party screen has no accessibility violations', async ({ browser }) => {
  test.setTimeout(240_000);
  // Reduced motion, so each screen is still while it is examined.
  const { seats, url } = await openRoom(browser, 3, { reducedMotion: 'reduce' });
  const page = seats[0]!.page;
  const visiting = await browser.newContext({ reducedMotion: 'reduce' });
  const visitor = await visiting.newPage();
  await visitor.goto(url);
  await expect(visitor.getByLabel('Nickname')).toBeVisible();
  await clean(visitor, 'join');
  await visitor.goto('/r/ZZZZ');
  await expect(visitor.getByRole('heading', { name: 'No room here' })).toBeVisible();
  await clean(visitor, 'gone');
  await visiting.close();
  await clean(page, 'lobby');
  await start(seats[0]!);
  for (let r = 0; r < 4; r++) {
    await expect(page.getByLabel('Your answer')).toBeVisible();
    // Focus lands in the box, so the box has to say what the question is.
    await expect(page.getByLabel('Your answer')).toHaveAccessibleDescription(await page.locator('h1.prompt').innerText());
    if (r !== 2) await clean(page, `answer ${r}`);
    await answerAll(seats, (i) => ['tea', 'tea', 'milk'][i]!);
    if (r === 3) {
      await expect(page.getByRole('heading', { name: 'Who wrote this?' })).toBeVisible();
      await clean(page, 'guess');
      await guessAll(seats);
    }
    const next = page.getByRole('button', { name: 'Show scores' });
    await expect(next).toBeVisible({ timeout: 45_000 });
    await clean(page, `reveal ${r}`);
    if (r === 3) break;
    await next.click();
  }
  await seats[2]!.context.close();
  await expect(page.getByRole('heading', { name: 'Paused' })).toBeVisible();
  await clean(page, 'paused');
  // Someone comes back: focus must not be left nowhere.
  const again = await takeSeatMidGame(browser, url);
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(page.locator('main h1')).toBeFocused();
  await again.close();
  await expect(page.getByRole('heading', { name: 'Paused' })).toBeVisible();
  await page.getByRole('button', { name: 'End the game here' }).click();
  await expect(page.getByRole('button', { name: 'Copy result' })).toBeVisible();
  await clean(page, 'final');
  await closeAll(seats.slice(0, 2));
});

test('a whole round can be played with only a keyboard', async ({ browser }) => {
  const { seats } = await openRoom(browser, 3);
  const page = seats[0]!.page;
  const tabTo = async (name: string) => {
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press('Tab');
      if (await page.evaluate((n) => document.activeElement?.textContent === n, name)) return;
    }
    throw new Error(`could not reach ${name}`);
  };
  await tabTo('Start the game');
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Your answer')).toBeFocused();
  await page.keyboard.type('tea');
  await page.keyboard.press('Enter');
  await answerAll(seats.slice(1), () => 'tea');
  await expect(page.getByRole('button', { name: 'Show scores' })).toBeVisible({ timeout: 15_000 });
  await tabTo('Show scores');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Scores' })).toBeFocused();
  await closeAll(seats);
});
