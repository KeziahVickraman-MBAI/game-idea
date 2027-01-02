import { expect, test, type Page } from '@playwright/test';
import { closeAll, openRoom, start } from './helpers';

/** What is left above the keyboard on a few small phones, upright and sideways. */
const LEFT = [{ width: 360, height: 300 }, { width: 320, height: 250 }, { width: 360, height: 220 }, { width: 640, height: 180 }];

async function typable(page: Page, label: string, button: RegExp): Promise<void> {
  for (const size of LEFT) {
    await page.setViewportSize({ width: size.width, height: 640 });
    await page.getByLabel(label).focus();
    await page.setViewportSize(size);
    const where = `${label} at ${size.width}x${size.height}`;
    await expect(page.getByLabel(label), where).toBeInViewport({ ratio: 1 });
    await page.getByLabel(label).fill('tea');
    const send = page.getByRole('button', { name: button });
    // The keyboard's own Go key sends too, but nobody should have to know that.
    await send.scrollIntoViewIfNeeded();
    await expect(send, where).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), where).toBe(true);
  }
}

test('typing a name and an answer works in whatever the keyboard leaves', async ({ browser }) => {
  const { seats, url } = await openRoom(browser, 3);
  const context = await browser.newContext();
  const visitor = await context.newPage();
  await visitor.goto(url);
  await typable(visitor, 'Nickname', /Join the room/);
  await context.close();
  await start(seats[0]!);
  const { page } = seats[1]!;
  await expect(page.getByLabel('Your answer')).toBeVisible();
  await typable(page, 'Your answer', /Lock it in|Change answer/);
  await page.keyboard.press('Enter');
  await expect(page.getByText('1 of 3 locked in')).toBeAttached();
  await closeAll(seats);
});
