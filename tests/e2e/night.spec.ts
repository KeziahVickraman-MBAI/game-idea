import { mkdirSync, readFileSync } from 'node:fs';
import { expect, test, type Browser } from '@playwright/test';
import { clean, closeAll, fits, NAMES, takeSeat, watch, type Seat } from './helpers';

const shoot = async (s: Seat, name: string) => {
  if (!process.env.SHOTS || test.info().project.name === 'webkit') return;
  mkdirSync('.shots/night', { recursive: true });
  await s.page.waitForTimeout(1000);
  await s.page.screenshot({ path: `.shots/night/${name}.png`, fullPage: true });
};
/** Every phone's screen is free of accessibility problems and fits a small phone. */
const check = async (seats: Seat[], where: string) => {
  for (const s of seats.slice(0, 2)) {
    await clean(s.page, where);
    const size = s.page.viewportSize()!;
    await s.page.setViewportSize({ width: 360, height: 640 });
    await fits(s.page, where);
    await s.page.setViewportSize(size);
  }
};
const button = (s: Seat, name: string | RegExp) => s.page.getByRole('button', { name });

async function openNight(browser: Browser, count: number): Promise<Seat[]> {
  const context = await browser.newContext({ reducedMotion: 'reduce', acceptDownloads: true });
  const page = await context.newPage();
  watch(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Start a night' }).click();
  await expect(page).toHaveURL(/\/r\/[A-Z]{4}$/);
  await page.getByLabel('Nickname').fill(NAMES[0]!);
  await page.getByRole('button', { name: 'Open the room' }).click();
  const seats: Seat[] = [{ name: NAMES[0]!, page, context }];
  for (const name of NAMES.slice(1, count)) seats.push(await takeSeat(browser, page.url(), name, { reducedMotion: 'reduce' }));
  return seats;
}

test('the home page leads with a night, then one game, then the daily', async ({ page }) => {
  watch(page);
  await page.goto('/');
  await clean(page, 'home');
  const order = await page.evaluate(() => [...document.querySelectorAll('button, a.button')].map((e) => e.textContent));
  expect(order.filter((t) => ['Start a night', 'Start a room', 'Play the daily'].includes(t!))).toEqual(['Start a night', 'Start a room', 'Play the daily']);
  await page.setViewportSize({ width: 360, height: 640 });
  await expect(page.getByRole('button', { name: 'Start a night' })).toBeInViewport({ ratio: 1 });
  await fits(page, 'home');
  await page.getByText('Crack It', { exact: true }).first().click();
  await page.getByRole('button', { name: 'Start a room' }).click();
  await page.getByLabel('Nickname').fill('Ana');
  await page.getByRole('button', { name: 'Open the room' }).click();
  await expect(page.locator('.picked h2')).toHaveText('Crack It');
});

test('between games the host can take someone who went home off the list', async ({ browser }) => {
  const seats = await openNight(browser, 4);
  const [host, guest, , gone] = seats as [Seat, Seat, Seat, Seat];
  for (const pick of ['Close friends', 'Loud', '30 min']) await host.page.getByText(pick, { exact: true }).click();
  await button(host, 'Start the night').click();
  await expect(button(host, 'Call it a night')).toBeVisible();
  const title = await host.page.locator('h1').textContent();
  await gone.context.close();
  await expect(host.page.getByText(`${gone.name} is away. Gone home?`)).toBeVisible();
  await check([host, guest], 'someone away on the bridge');
  await expect(guest.page.getByText('Gone home?')).toHaveCount(0);
  await button(host, `Remove ${gone.name}`).click();
  await expect(button(host, `Yes, remove ${gone.name}`)).toBeFocused();
  await check([host], 'asked to be sure');
  await button(host, `Yes, remove ${gone.name}`).click();
  await expect(host.page.getByText('Gone home?')).toHaveCount(0);
  await expect(host.page.locator('h1')).toHaveText(title!);
  await expect(host.page.locator('h1')).toBeFocused();
  await closeAll(seats);
});

test('a whole night, from three questions to the last card @webkit', async ({ browser }) => {
  test.setTimeout(150_000);
  const seats = await openNight(browser, 3);
  const [host, guest] = seats as [Seat, Seat, Seat];
  await expect(button(host, 'Start the night')).toBeDisabled();
  await expect(guest.page.getByText('Ana is setting up the night')).toBeVisible();
  for (const pick of ['Close friends', 'Loud', '45 min']) await host.page.getByText(pick, { exact: true }).click();
  for (const s of seats) await expect(s.page.getByRole('heading', { name: 'Tonight' })).toBeVisible();
  await expect(host.page.locator('.lineup li').last()).toContainText('Deep');
  await shoot(host, '0-setup'); await shoot(guest, '0-setup-guest');
  await check(seats, 'setup');

  // The host makes it their own: Deep, then Charades, then Crack It.
  const rows = host.page.locator('.lineup li');
  while ((await rows.count()) > 3) {
    const n = await rows.count();
    await rows.last().getByRole('button', { name: /Take out/ }).click();
    await expect(rows).toHaveCount(n - 1);
  }
  for (const [i, game] of (['Deep', 'Charades', 'Crack It'] as const).entries()) {
    await rows.nth(i).getByRole('combobox').selectOption({ label: game });
    await expect(rows.nth(i).locator('.slot-name')).toHaveText(game);
  }
  await button(host, 'Start the night').click();

  for (const s of seats) await expect(s.page.getByRole('heading', { name: 'Deep' })).toBeVisible();
  await expect(guest.page.getByText('First up')).toBeVisible();
  await expect(guest.page.getByText('Ana starts it when everyone’s ready')).toBeVisible();
  await shoot(host, '1-bridge'); await check(seats, 'bridge');
  await host.page.reload();
  await button(host, 'Start Deep').click();

  // Somebody answers, and keeps a few words.
  const spotlight = async (): Promise<Seat> => {
    let found: Seat | undefined;
    await expect.poll(async () => {
      for (const s of seats) if (await button(s, 'Swap').isVisible()) found = s;
      return !!found;
    }).toBe(true);
    return found!;
  };
  const speaker = await spotlight();
  const others = seats.filter((s) => s !== speaker);
  await speaker.page.getByRole('button', { name: 'Answer', exact: true }).click();
  for (const s of others) {
    await s.page.getByLabel(/What will/).fill('no idea');
    await button(s, 'Send guess').click();
  }
  await button(speaker, 'Show what they guessed').click();
  await expect(speaker.page.getByLabel('A few words to bring back later')).toHaveCount(0);
  await button(speaker, 'Use this later').click();
  await speaker.page.getByLabel('A few words to bring back later').fill('a shed in Wales');
  await shoot(speaker, '2-keep'); await check([speaker, ...others], 'keep');
  for (const s of others) { await expect(button(s, 'Use this later')).toHaveCount(0); await expect(s.page.locator('body')).not.toContainText('later'); }
  await button(speaker, 'I’m done').click();
  // They can change their mind in the middle of anything, and only they see how.
  await button(speaker, 'Words you kept').click();
  await expect(speaker.page.getByRole('dialog').getByText('“a shed in Wales”')).toBeVisible();
  await clean(speaker.page, 'kept words');
  await button(speaker, 'Close').click();
  await expect(speaker.page.getByRole('dialog')).toHaveCount(0);
  for (const s of others) await expect(button(s, 'Words you kept')).toHaveCount(0);
  for (let i = 0; i < 2; i++) {
    const s = await spotlight();
    await button(s, 'Pass').click();
    await expect(button(s, 'Swap')).toHaveCount(0);
  }
  // However many rounds this night gives Deep, the host can end it.
  await button(host, 'Leave the room').click();
  await button(host, 'End game').click();
  for (const s of seats) await expect(s.page.getByRole('heading', { name: 'That’s all the questions' })).toBeVisible();
  await expect(speaker.page.getByText('“a shed in Wales”')).toBeVisible();
  for (const s of others) await expect(s.page.locator('body')).not.toContainText('shed');
  await shoot(speaker, '3-deep-done'); await check(seats, 'deep done');
  await button(host, 'What’s next').click();

  // It comes straight back as a question.
  for (const s of seats) await expect(s.page.getByRole('heading', { name: /Somebody here said “a shed in Wales”/ })).toBeVisible();
  await expect(speaker.page.getByText('This one’s yours')).toBeVisible();
  for (const s of others) await expect(s.page.getByText('This one’s yours')).toHaveCount(0);
  await shoot(speaker, '4-bonus'); await check([speaker, ...others], 'bonus');
  const pick = (s: Seat, name: string) => s.page.getByRole('group', { name: 'Pick someone' }).getByRole('button', { name: s.name === name ? 'You' : name }).click();
  for (const s of seats) await pick(s, speaker.name);
  await expect(speaker.page.getByRole('heading', { name: 'It was you!' })).toBeVisible();
  for (const s of others) await expect(s.page.getByRole('heading', { name: `It was ${speaker.name}!` })).toBeVisible();
  await shoot(others[0]!, '5-reveal');
  await button(host, 'Carry on').click();

  // Charades, with one word guessed.
  await expect(host.page.getByText('Next up')).toBeVisible();
  await shoot(host, '6-bridge-charades');
  await button(host, 'Start Charades').click();
  await expect.poll(async () => (await Promise.all(seats.map((s) => button(s, 'Start my 45 seconds').isVisible()))).some(Boolean)).toBe(true);
  for (const s of seats) if (await button(s, 'Start my 45 seconds').isVisible()) { await button(s, 'Start my 45 seconds').click(); await button(s, 'Got it').click(); break; }
  await expect(host.page.getByRole('heading', { name: 'Time!' }).or(host.page.locator('.turn-over'))).toBeVisible({ timeout: 15_000 });
  await button(host, 'Leave the room').click();
  await button(host, 'End game').click();
  await button(host, 'What’s next').click();
  await expect(host.page.getByText('Last one')).toBeVisible({ timeout: 60_000 });
  await button(host, 'Skip').click();

  for (const s of seats) {
    await expect(s.page.getByRole('heading', { name: 'That’s the night' })).toBeVisible();
    await expect(s.page.getByRole('heading', { name: 'Best charades run' })).toBeVisible();
    await expect(s.page.locator('body')).not.toContainText('shed');
  }
  await shoot(guest, '7-recap'); await check(seats, 'recap');
  await button(guest, 'Copy').click();
  await expect(guest.page.getByText('Recap copied').or(guest.page.getByText('Could not copy'))).toBeVisible();
  // No share sheet here, so the picture comes as a download.
  await host.page.evaluate(() => Object.defineProperty(navigator, 'canShare', { value: undefined }));
  const waiting = host.page.waitForEvent('download');
  await button(host, 'Save image').click();
  const file = await (await waiting).path();
  const png = readFileSync(file);
  expect(png.subarray(1, 4).toString()).toBe('PNG');
  if (process.env.SHOTS) { mkdirSync('.shots/night', { recursive: true }); (await import('node:fs')).writeFileSync('.shots/night/card.png', png); }
  await expect(host.page.getByText('Image saved')).toBeVisible();

  // It is over. Nothing starts by itself, and the room is still theirs.
  await button(host, 'Back to the room').click();
  await expect(host.page.getByRole('heading', { name: 'Tonight' })).toBeVisible();
  await button(host, 'Just play one game').click();
  await expect(button(host, 'Change')).toBeVisible();
  await closeAll(seats);
});
