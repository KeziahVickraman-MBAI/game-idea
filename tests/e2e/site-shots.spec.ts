import { mkdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';

test.skip(!process.env.SHOTS, 'set SHOTS=1 to write screenshots');
test('site pages', async ({ browser }) => {
  test.setTimeout(200_000);
  mkdirSync('.shots/site', { recursive: true });
  // A throwaway crowd in the throwaway test database, to see the full result layout.
  const headers = { 'x-test-now': String(Date.parse('2040-02-02T12:00:00Z')), Origin: 'http://localhost:8790' };
  const api = await browser.newContext({ extraHTTPHeaders: headers });
  for (let i = 0; i < 40; i++) {
    const cookie = `player=${i.toString(16).padStart(32, '0')}`;
    const word = i % 2 ? 'phone' : i % 3 ? 'keys' : 'money';
    const res = await api.request.post('/api/daily', { headers: { ...headers, Cookie: cookie }, data: { day: '2040-02-02', answers: [word, 'june', word, 'leo', word] } });
    expect(res.ok()).toBe(true);
  }
  for (const [name, viewport] of Object.entries({ 360: { width: 360, height: 640 }, 390: { width: 390, height: 844 }, 1280: { width: 1280, height: 800 } })) {
    const context = await browser.newContext({ viewport, deviceScaleFactor: 1, extraHTTPHeaders: headers });
    await context.addCookies([{ name: 'player', value: '1'.padStart(32, '0'), url: 'http://localhost:8790' }]);
    const page = await context.newPage();
    for (const [file, path] of Object.entries({ home: '/', how: '/how-to-play', results: '/daily/results', archive: '/archive', privacy: '/privacy', contact: '/contact', 'not-found': '/x' })) {
      await page.goto(path);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${path} at ${name}`).toBe(true);
      await page.screenshot({ path: `.shots/site/${file}-${name}.png`, fullPage: true });
    }
    await context.clearCookies();
    await page.goto('/daily');
    await expect(page.getByLabel('Your answer')).toBeVisible();
    await page.screenshot({ path: `.shots/site/daily-${name}.png` });
    await context.setExtraHTTPHeaders({ 'x-test-now': String(Date.parse('2040-02-03T12:00:00Z')) });
    await page.goto('/archive/2040-02-02');
    await page.screenshot({ path: `.shots/site/archive-day-${name}.png`, fullPage: true });
    await context.close();
  }
});
