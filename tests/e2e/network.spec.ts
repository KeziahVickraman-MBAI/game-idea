import { expect, test } from '@playwright/test';
import { closeAll, openRoom } from './helpers';

test('an idle lobby keeps one steady connection per phone', async ({ browser }) => {
  const { seats } = await openRoom(browser, 3);
  let sockets = 0;
  for (const s of seats) s.page.on('websocket', () => sockets++);
  await seats[0]!.page.waitForTimeout(35_000);
  expect(sockets).toBe(0);
  await expect(seats[0]!.page.getByText('Away')).toHaveCount(0);
  await closeAll(seats);
});

test('a phone that loses signal comes back to its seat', async ({ browser }) => {
  const { seats } = await openRoom(browser, 3);
  await seats[2]!.context.setOffline(true);
  // Going offline does not cut an open local socket, so drop it as a dead network would.
  await seats[2]!.page.reload({ timeout: 3000 }).catch(() => {});
  await expect(seats[0]!.page.getByText('Away')).toBeVisible();
  await seats[2]!.context.setOffline(false);
  await seats[2]!.page.goto(seats[0]!.page.url());
  await expect(seats[0]!.page.getByText('Away')).toHaveCount(0);
  await expect(seats[0]!.page.getByRole('heading', { name: '3 of 8 players' })).toBeVisible();
  await Promise.all(seats.map((s) => s.context.close()));
});
