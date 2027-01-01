import { expect, test } from '@playwright/test';
import { closeAll, openRoom, playRounds, start, type Seat } from './helpers';

test('four people play a whole game through a refresh and the host leaving', async ({ browser }) => {
  const { url, seats } = await openRoom(browser, 4);
  let live: Seat[] = seats;
  let host = seats[0]!;
  await start(host);

  await playRounds({
    seats: () => live,
    host: () => host,
    at: async (moment, round) => {
      if (moment === 'answering' && round === 1) {
        // Ben refreshes while answering and gets the same seat back.
        const ben = seats[1]!.page;
        await ben.reload();
        await expect(ben.getByLabel('Your answer')).toBeVisible();
        await expect(ben.getByLabel('Nickname')).toHaveCount(0);
      }
      if (moment === 'scores' && round === 2) {
        // Ana closes her browser. After the wait, Ben has been here longest... except he refreshed, so it is Chidi.
        await host.context.close();
        live = seats.slice(1);
        host = seats[2]!;
      }
    },
  });

  const texts = await Promise.all(live.map((s) => s.page.locator('.table').innerText()));
  expect(texts[0]).toMatch(/Ana/);
  const scores = await host.page.locator('.table li strong').allInnerTexts();
  expect(scores).toHaveLength(4);
  expect([...scores].map(Number)).toEqual([...scores].map(Number).sort((a, b) => b - a));
  expect(Number(scores[0])).toBeGreaterThan(0);

  // Only the new host may start again, and nothing starts by itself.
  await expect(live[0]!.page.getByRole('button', { name: 'Play again' })).toHaveCount(0);
  await host.page.getByRole('button', { name: 'Play again' }).click();
  await expect(live[0]!.page.getByLabel('Your answer')).toBeVisible();
  expect(url).toContain('/r/');
  await closeAll(live);
});
