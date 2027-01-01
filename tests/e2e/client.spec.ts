import { expect, test } from '@playwright/test';
import { closeAll, openRoom, start } from './helpers';

test('a pause takes focus, and gives the answer box back when the game resumes', async ({ browser }) => {
  const { seats, url } = await openRoom(browser, 3);
  const page = seats[0]!.page;
  await start(seats[0]!);
  const box = page.getByLabel('Your answer');
  await expect(box).toBeFocused();
  await seats[2]!.context.close();
  await expect(page.getByRole('alertdialog', { name: 'Paused' })).toBeVisible();
  await expect(page.locator('.overlay-card')).toBeFocused();
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => !document.activeElement?.closest('main, header'))).toBe(true);
  }
  const late = await browser.newContext();
  const visitor = await late.newPage();
  await visitor.goto(url);
  await visitor.getByLabel('Nickname').fill('Dee');
  await visitor.getByRole('button', { name: 'Join the room' }).click();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(box).toBeFocused();
  await late.close();
  await closeAll(seats.slice(0, 2));
});

test('leaving stays left, even after the phone has reconnected and woken up', async ({ browser }) => {
  const { seats, url } = await openRoom(browser, 3);
  const context = await browser.newContext();
  const page = await context.newPage();
  let sockets = 0;
  await page.routeWebSocket(/\/ws$/, (ws) => {
    const server = ws.connectToServer();
    // The first connection drops after a moment, as signal does.
    if (++sockets === 1) setTimeout(() => { void ws.close({ code: 1001 }); void server.close({ code: 1001 }); }, 1500);
  });
  await page.goto(url);
  await page.getByLabel('Nickname').fill('Dee');
  await page.getByRole('button', { name: 'Join the room' }).click();
  await expect.poll(() => sockets).toBe(2);
  await expect(page.getByRole('heading', { name: '4 of 8 players' })).toBeVisible();
  await page.getByRole('button', { name: 'Leave the room' }).click();
  await expect(page.getByRole('button', { name: 'Stay' })).toBeFocused();
  await page.getByRole('button', { name: 'Leave', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'You left' })).toBeVisible();
  await page.waitForTimeout(8000);
  await page.evaluate(() => { dispatchEvent(new Event('online')); document.dispatchEvent(new Event('visibilitychange')); });
  await page.waitForTimeout(1000);
  await expect(page.getByRole('heading', { name: 'You left' })).toBeVisible();
  expect(sockets).toBe(2);
  await context.close();
  await closeAll(seats);
});

test('a message held up by the network does not slow the clock and lose a typed answer', async ({ browser }) => {
  const { seats, url } = await openRoom(browser, 3);
  const context = await browser.newContext();
  const page = await context.newPage();
  let held = false;
  await page.routeWebSocket(/\/ws$/, (ws) => {
    const server = ws.connectToServer();
    server.onMessage((m) => {
      if (!held && String(m).includes('"phase":"answering"')) {
        held = true;
        setTimeout(() => ws.send(m), 2500);
      } else ws.send(m);
    });
  });
  await page.goto(url);
  await page.getByLabel('Nickname').fill('Dee');
  await page.getByRole('button', { name: 'Join the room' }).click();
  await expect(seats[0]!.page.getByRole('heading', { name: '4 of 8 players' })).toBeVisible();
  await start(seats[0]!);
  // Typed, never locked in. Nobody else answers, so the clock has to run out.
  await page.getByLabel('Your answer').fill('typed but not sent');
  expect(held).toBe(true);
  await expect(seats[0]!.page.getByText('typed but not sent').first()).toBeVisible({ timeout: 25_000 });
  await context.close();
  await closeAll(seats);
});
