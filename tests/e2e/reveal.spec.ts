import { expect, test, type Page } from '@playwright/test';
import { answerAll, closeAll, hideAnswers, openRoom, promptOn, start, type Seat } from './helpers';

const ready = (seats: Seat[]) => Promise.all(seats.map((s) => expect(s.page.getByLabel('Your answer')).toBeVisible()));
const next = async (host: Page) => {
  const button = host.getByRole('button', { name: 'Show scores' });
  await expect(button).toBeVisible({ timeout: 45_000 });
  await button.click();
};
const earned = (p: Page) => p.getByTestId('earned');

test('every reveal plays out, and a host join can be undone @webkit', async ({ browser }) => {
  const { seats } = await openRoom(browser, 4);
  const [ana, ben, chidi, dee] = seats.map((s) => s.page) as [Page, Page, Page, Page];
  await start(seats[0]!);

  await ready(seats);
  await answerAll(seats, (i) => ['sofa', 'couch', 'Sofas', 'lamp'][i]!);
  await expect(earned(ana)).toHaveText('You get 33');
  await expect(earned(ben)).toHaveText('You get 0');
  await expect(ben.getByRole('button', { name: /couch/ })).toHaveCount(0);
  await ana.getByRole('button', { name: /couch/ }).click();
  await ana.getByRole('button', { name: /sofa/i }).click();
  await expect(earned(ben)).toHaveText('You get 67');
  await expect(ana.locator('.group')).toHaveCount(2);
  await ana.getByRole('button', { name: 'Undo join' }).click();
  await expect(earned(ben)).toHaveText('You get 0');
  await expect(ana.locator('.group')).toHaveCount(3);
  await next(ana);

  await ready(seats);
  await answerAll(seats, hideAnswers(await promptOn(seats[0]!)));
  await expect(earned(dee)).toHaveText('You get 100', { timeout: 20_000 });
  await expect(earned(ana)).toHaveText('You get 0');
  await expect(chidi.getByText('Not on the list', { exact: true })).toBeVisible();
  await expect(ben.getByText('Crash!', { exact: true })).toHaveCount(2);
  await next(ana);

  await ready(seats);
  await answerAll(seats, () => 'same');
  await expect(ana.getByText('One brain between you')).toBeVisible({ timeout: 15_000 });
  await next(ana);

  // Everyone accuses Ana, except Ana, who accuses Ben. So Ana is busted and someone is fooled.
  await ready(seats);
  await answerAll(seats, (i) => `story ${'abcd'[i]}`);
  await Promise.all(seats.map(async (s, i) => {
    for (let k = 1; k <= 3; k++) {
      await expect(s.page.getByText(`Answer ${k} of 3`)).toBeVisible();
      await s.page.getByRole('group', { name: 'Who wrote this?' }).getByRole('button', { name: i === 0 ? 'Ben' : 'Ana' }).click();
    }
  }));
  await expect(ana.getByText('It was…')).toBeVisible();
  await expect(ana.getByRole('button', { name: 'Show scores' })).toBeVisible({ timeout: 45_000 });
  const row = (name: string) => ben.locator('.bluff-list li', { hasText: name });
  await expect(row('story a')).toContainText('Busted');
  await expect(row('story c')).toContainText('Fooled 3');
  // One right guess (50), three people fooled except Ana guessing Ben right: Ben fools two.
  await expect(earned(chidi)).toHaveText('You get 200');
  await expect(earned(ben)).toHaveText('You get 150');
  await closeAll(seats);
});

test('the reveal reads fully with reduced motion', async ({ browser }) => {
  const { seats } = await openRoom(browser, 3, { reducedMotion: 'reduce' });
  await start(seats[0]!);
  await ready(seats);
  await answerAll(seats, (i) => ['tea', 'tea', 'milk'][i]!);
  await expect(earned(seats[1]!.page)).toHaveText('You get 50');
  await expect(seats[1]!.page.locator('.biggest')).toContainText('tea');
  await expect(seats[1]!.page.locator('.bit')).toHaveCount(0);
  await closeAll(seats);
});
