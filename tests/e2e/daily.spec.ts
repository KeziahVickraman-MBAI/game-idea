import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { watch } from './helpers';

// Each test owns a different year, so they can share one database without meeting.
const clock = (context: BrowserContext, iso: string) => context.setExtraHTTPHeaders({ 'x-test-now': String(Date.parse(iso)) });

async function answerFive(page: Page, text: (i: number) => string): Promise<void> {
  for (let i = 1; i <= 5; i++) {
    await expect(page.getByRole('img', { name: `Prompt ${i} of 5` })).toBeVisible();
    await page.getByLabel('Your answer').fill(text(i));
    await page.getByLabel('Your answer').press('Enter');
  }
}

test('one attempt: play, see an honest cold start, and do not play twice @webkit', async ({ browser, browserName }) => {
  const context = await browser.newContext();
  await clock(context, browserName === 'webkit' ? '2031-05-01T10:00:00Z' : '2030-05-01T10:00:00Z');
  const page = await context.newPage();
  watch(page);
  await page.goto('/daily');
  await page.getByLabel('Your answer').fill('first thought');
  await page.reload();
  await expect(page.getByLabel('Your answer')).toHaveValue('first thought');
  await answerFive(page, (i) => `answer ${i}`);
  await expect(page).toHaveURL(/\/daily\/results$/);
  await expect(page.getByText('You’re the first to answer today.')).toBeVisible();
  await expect(page.getByText('%')).toHaveCount(0);
  await expect(page.getByText('answer 3')).toBeVisible();
  await expect(page.getByText(/^New prompts in 1[34]h \d\dm$/)).toBeVisible();
  await page.goto('/daily');
  await expect(page).toHaveURL(/\/daily\/results$/);
  await page.getByRole('button', { name: 'Copy result' }).click();
  await expect(page.getByText('Result copied')).toBeVisible();
  await context.close();
});

test('the day rolls over at midnight UTC, even for someone halfway through', async ({ browser }) => {
  const context = await browser.newContext();
  await clock(context, '2032-06-10T23:58:00Z');
  const page = await context.newPage();
  await page.goto('/daily');
  const before = await page.locator('h1').innerText();
  await expect(page.getByText('10 June 2032')).toBeVisible();

  await clock(context, '2032-06-11T00:00:01Z');
  await answerFive(page, () => 'late');
  await expect(page.getByRole('heading', { name: 'That day just closed' })).toBeVisible();
  await page.getByRole('button', { name: 'Play today’s daily' }).click();
  await expect(page.getByText('11 June 2032')).toBeVisible();
  expect(await page.locator('h1').innerText()).not.toBe(before);
  await answerFive(page, () => 'on time');
  await expect(page).toHaveURL(/\/daily\/results$/);

  // The next day: a new game, and yesterday's result is now final.
  await clock(context, '2032-06-12T09:00:00Z');
  await page.goto('/daily');
  await expect(page).toHaveURL(/\/daily$/);
  await answerFive(page, () => 'again');
  await page.getByRole('link', { name: 'See yesterday’s final result' }).click();
  await expect(page.getByText('1 person answered that day.')).toBeVisible();
  await page.goto('/archive');
  await expect(page.getByRole('link', { name: '11 June 2032' })).toBeVisible();
  await expect(page.getByText('12 June 2032')).toHaveCount(0);
  await context.close();
});

test('a failed send keeps the answers', async ({ browser }) => {
  const context = await browser.newContext();
  await clock(context, '2033-01-01T10:00:00Z');
  const page = await context.newPage();
  await page.route('**/api/daily', (r) => (r.request().method() === 'POST' ? r.abort() : r.continue()));
  await page.goto('/daily');
  await answerFive(page, (i) => `word ${i}`);
  await expect(page.getByRole('alert')).toContainText('didn’t send');
  await page.unroute('**/api/daily');
  await page.getByRole('button', { name: 'Send all five' }).click();
  await expect(page).toHaveURL(/\/daily\/results$/);
  await expect(page.getByText('word 5')).toBeVisible();
  await context.close();
});

test('content pages read with JavaScript off', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  for (const [path, words] of [
    ['/', 'Start a room'], ['/how-to-play', 'Ana matched 2 of the 4'], ['/archive', 'Archive'], ['/about', 'Every number about other players is real'],
    ['/contact', 'Report an answer'], ['/privacy', '90 days'], ['/terms', '13 or over'],
  ] as const) {
    await page.goto(path);
    await expect(page.getByText(words).first()).toBeVisible();
  }
  // Even starting and finding a room works, up to the game itself.
  await page.goto('/');
  await page.getByRole('button', { name: 'Start a room' }).click();
  await expect(page).toHaveURL(/\/r\/[A-Z]{4}$/);
  await context.close();
});
