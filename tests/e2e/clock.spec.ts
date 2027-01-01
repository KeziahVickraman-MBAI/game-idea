import { expect, test } from '@playwright/test';
import { closeAll, openRoom, start } from './helpers';

test('when time runs out, typed answers count and missing guesses do not', async ({ browser }) => {
  test.setTimeout(180_000);
  const { seats } = await openRoom(browser, 3);
  const [ana, ben, chidi] = seats.map((s) => s.page) as [typeof seats[0]['page'], typeof seats[0]['page'], typeof seats[0]['page']];
  const box = (p: typeof ana) => p.getByLabel('Your answer');
  await start(seats[0]!);

  // Ben never presses the button. Chidi locks in, then retypes and leaves it unsent.
  await box(ana).fill('tea');
  await ana.getByRole('button', { name: 'Lock it in' }).click();
  await expect(ana.getByRole('button', { name: 'Locked in' })).toBeVisible();
  await box(ben).fill('tea');
  await box(chidi).fill('milk');
  await chidi.getByRole('button', { name: 'Lock it in' }).click();
  await box(chidi).fill('tea');
  await expect(chidi.getByRole('button', { name: 'Change answer' })).toBeVisible();
  await expect(ana.getByText('One brain between you')).toBeVisible({ timeout: 25_000 });
  await ana.getByRole('button', { name: 'Show scores' }).click();

  for (let r = 1; r < 3; r++) {
    for (const p of [ana, ben, chidi]) {
      await box(p).fill('tea');
      await p.getByRole('button', { name: 'Lock it in' }).click();
    }
    await ana.getByRole('button', { name: /Skip ahead|Show scores/ }).click();
  }

  for (const [i, p] of [ana, ben, chidi].entries()) {
    await box(p).fill(`tale ${i}`);
    await p.getByRole('button', { name: 'Lock it in' }).click();
  }
  // Ana guesses once out of twice. Nobody else guesses at all.
  await ana.getByRole('group', { name: 'Who wrote this?' }).getByRole('button', { name: 'Ben' }).click();
  await expect(ana.getByText('Answer 2 of 2')).toBeVisible();
  await expect(ana.getByRole('button', { name: 'Show scores' })).toBeVisible({ timeout: 70_000 });
  await expect(ana.getByText('No guesses', { exact: true })).toHaveCount(2);
  const points = await Promise.all([ana, ben, chidi].map(async (p) => Number((await p.getByTestId('earned').innerText()).match(/\d+/)![0])));
  expect(points.reduce((a, b) => a + b)).toBe(50);
  await closeAll(seats);
});
