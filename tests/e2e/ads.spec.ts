import { expect, test, type BrowserContext, type Page } from '@playwright/test';

// A second server with ads switched on and made-up ids. Requests to Google are caught and
// answered here, so nothing ever reaches a real ad service.
const ADS = 'http://localhost:8791';
const NOON = String(Date.parse('2034-04-04T12:00:00Z'));

async function open(context: BrowserContext, fill: 'filled' | 'unfilled' = 'filled'): Promise<{ page: Page; asked: string[] }> {
  const asked: string[] = [];
  await context.route(/googlesyndication|doubleclick|google\.com|gstatic/, (route) => {
    asked.push(route.request().url());
    return route.fulfill({
      contentType: 'text/javascript',
      body: `for (const ins of document.querySelectorAll('ins.adsbygoogle')) { ins.setAttribute('data-ad-status', '${fill}'); ins.dataset.fake = '1'; }`,
    });
  });
  return { page: await context.newPage(), asked };
}

test.beforeAll(async ({ playwright }) => {
  const api = await playwright.request.newContext({ baseURL: ADS });
  for (let i = 1; i <= 31; i++) {
    const res = await api.post('/api/daily', {
      headers: { Origin: ADS, 'x-test-now': NOON, Cookie: `player=${i.toString(16).padStart(32, '0')}` },
      data: { day: '2034-04-04', answers: ['phone', 'x', 'phone', 'x', 'phone'] },
    });
    expect(res.ok()).toBe(true);
  }
  await api.dispose();
});

test('no ad script loads in a room or while playing the daily, even coming from a page with ads', async ({ browser }) => {
  const context = await browser.newContext({ extraHTTPHeaders: { 'x-test-now': NOON } });
  const { page, asked } = await open(context);
  await page.goto(`${ADS}/`);
  await expect(page.locator('ins[data-fake]')).toHaveCount(1);
  expect(asked.length).toBeGreaterThan(0);

  const spotless = async () => {
    await page.waitForTimeout(500);
    expect(asked).toEqual([]);
    expect(await page.evaluate(() => 'adsbygoogle' in window)).toBe(false);
    expect(await page.locator('ins, iframe, script[src*="google"]').count()).toBe(0);
  };
  asked.length = 0;
  await page.getByRole('button', { name: 'Start a room' }).click();
  await expect(page).toHaveURL(/\/r\/[A-Z]{4}$/);
  await page.getByLabel('Nickname').fill('Ana');
  await page.getByRole('button', { name: 'Open the room' }).click();
  await expect(page.getByRole('heading', { name: '1 of 8 players' })).toBeVisible();
  await spotless();

  await page.goto(`${ADS}/`);
  await expect(page.locator('ins[data-fake]')).toHaveCount(1);
  asked.length = 0;
  await page.getByRole('link', { name: 'Play the daily' }).click();
  await expect(page.getByLabel('Your answer')).toBeVisible();
  await spotless();
  for (let i = 0; i < 5; i++) {
    await page.getByLabel('Your answer').fill('phone');
    if (i === 4) await spotless();
    await page.getByLabel('Your answer').press('Enter');
  }
  // Results are a fresh document, and the one place after playing where an ad may be.
  await expect(page).toHaveURL(/\/daily\/results$/);
  await expect(page.locator('ins[data-fake]')).toHaveCount(1);
  await context.close();
});

for (const viewport of [{ width: 360, height: 640 }, { width: 1280, height: 800 }]) {
  test(`the results ad is 150px from every control at ${viewport.width}px`, async ({ browser }) => {
    const context = await browser.newContext({ viewport, extraHTTPHeaders: { 'x-test-now': NOON } });
    await context.addCookies([{ name: 'player', value: '1'.padStart(32, '0'), url: ADS }]);
    const { page } = await open(context);
    await page.goto(`${ADS}/daily/results`);
    const slot = page.locator('.ad');
    await expect(slot).toHaveCount(1);
    await expect(slot.getByText('Advertisements')).toBeVisible();
    const gaps = await page.evaluate(() => {
      const ad = document.querySelector('.ad')!.getBoundingClientRect();
      return [...document.querySelectorAll('a, button, input')].filter((e) => e.getClientRects().length && !e.matches('.skip')).map((e) => {
        const r = e.getBoundingClientRect();
        return { what: e.textContent, gap: Math.max(ad.top - r.bottom, r.top - ad.bottom, ad.left - r.right, r.left - ad.right) };
      }).filter((g) => g.gap < 150);
    });
    expect(gaps).toEqual([]);
    const lastResult = await page.locator('.result').last().boundingBox();
    expect((await slot.boundingBox())!.y).toBeGreaterThan(lastResult!.y + lastResult!.height);
    await context.close();
  });
}

test('space is held for an ad before it loads, and an unfilled one collapses', async ({ browser }) => {
  const context = await browser.newContext();
  const waiting = await context.newPage();
  await context.route(/googlesyndication/, (r) => r.abort());
  await waiting.goto(`${ADS}/how-to-play`);
  expect((await waiting.locator('.ad').boundingBox())!.height).toBeGreaterThan(250);
  await context.close();
  const other = await browser.newContext();
  const { page } = await open(other, 'unfilled');
  await page.goto(`${ADS}/how-to-play`);
  await expect(page.locator('.ad')).toBeHidden();
  await other.close();
});
