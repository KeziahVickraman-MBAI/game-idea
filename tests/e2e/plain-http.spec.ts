import { expect, test } from '@playwright/test';
import { closeAll, openRoom, start } from './helpers';

// A phone on home wifi opens http://192.168.x.x, which browsers treat as insecure: no clipboard
// API, no randomUUID, and a host that is not localhost. A mapped name gives the same conditions.
const HOST = 'http://phone.test:8790';
test.use({ launchOptions: { args: ['--host-resolver-rules=MAP phone.test 127.0.0.1'] } });

test('a game works over plain http from another address', async ({ browser }) => {
  const { seats, url } = await openRoom(browser, 3, { baseURL: HOST });
  expect(url.startsWith(HOST)).toBe(true);
  const host = seats[0]!.page;
  expect(await host.evaluate(() => isSecureContext)).toBe(false);
  await host.getByRole('button', { name: 'Share the link' }).click();
  await expect(host.getByText('Link copied')).toBeVisible();
  await start(seats[0]!);
  await expect(seats[2]!.page.getByLabel('Your answer')).toBeVisible();
  await closeAll(seats);
});
