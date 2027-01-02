import { expect, test } from '@playwright/test';
import { closeAll, hideAnswers, openRoom, promptOn } from './helpers';

for (const count of [1, 2]) {
  test(`the host can start anyway with ${count}, and finish without a Bluff round`, async ({ browser }) => {
    const { seats } = await openRoom(browser, count);
    const host = seats[0]!.page;
    for (const s of seats.slice(1)) await expect(s.page.getByRole('button', { name: /Start/ })).toHaveCount(0);
    await expect(host.getByText(`${3 - count} more for the full game`)).toBeVisible();
    if (process.env.SHOTS) await host.screenshot({ path: `.shots/small-${count}.png` });
    await host.getByRole('button', { name: 'Start anyway' }).click();
    for (let r = 0; r < 7; r++) {
      await expect(host.getByText(`Round ${r + 1} of 7`)).toBeVisible();
      await expect(host.locator('.mode-card h1')).not.toHaveText(/Bluff/);
      await expect(host.getByLabel('Your answer')).toBeVisible();
      const hide = r % 2 ? hideAnswers(await promptOn(seats[0]!)) : null;
      for (const [i, s] of seats.entries()) {
        await s.page.getByLabel('Your answer').fill(hide ? hide(i) : 'phone');
        await s.page.getByRole('button', { name: 'Lock it in' }).click();
      }
      await host.getByRole('button', { name: /Show scores|Skip ahead/ }).click();
    }
    await expect(host.getByRole('button', { name: 'Copy result' })).toBeVisible();
    await host.getByRole('button', { name: 'Play again' }).click();
    await expect(host.getByText('Round 1 of 7')).toBeVisible();
    await closeAll(seats);
  });
}
