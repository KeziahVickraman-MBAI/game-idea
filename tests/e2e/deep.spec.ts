import { mkdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import deepBank from '../../content/deep.json' with { type: 'json' };
import { clean, closeAll, fits, openRoom, pickGame, type Seat } from './helpers';

const shoot = async (s: Seat, name: string) => {
  if (!process.env.SHOTS || test.info().project.name === 'webkit') return;
  mkdirSync('.shots/deep', { recursive: true });
  await s.page.waitForTimeout(1000);
  await s.page.screenshot({ path: `.shots/deep/${name}.png` });
};
const speakerOf = async (seats: Seat[]): Promise<Seat> => {
  await expect.poll(async () => (await Promise.all(seats.map((s) => s.page.getByRole('button', { name: 'Answer', exact: true }).isVisible()))).filter(Boolean).length).toBe(1);
  for (const s of seats) if (await s.page.getByRole('button', { name: 'Answer', exact: true }).isVisible()) return s;
  throw new Error('no speaker');
};

test('close friends talk, guess, and go a level deeper together @webkit', async ({ browser }) => {
  test.setTimeout(120_000);
  const { seats } = await openRoom(browser, 3, { reducedMotion: 'reduce' });
  const host = seats[0]!.page;
  // Counts every sound, by counting what could make one.
  for (const s of seats) await s.page.addInitScript(() => { const w = window as unknown as { sounds: number }; w.sounds = 0; const start = AudioScheduledSourceNode.prototype.start; AudioScheduledSourceNode.prototype.start = function (...a) { w.sounds++; return start.apply(this, a); }; });
  await pickGame(seats[0]!, 'Deep');
  await host.getByText('Close friends', { exact: true }).click();
  await expect(host.getByText('one level at a time')).toBeVisible();
  await fits(host, 'lobby');
  await shoot(seats[0]!, '0-lobby');
  await host.getByRole('button', { name: 'Start the game' }).click();
  for (const s of seats) await expect(s.page.getByText('Level 1: light')).toBeVisible();
  for (const s of seats) await s.page.reload();

  // First turn: a swap, then an answer with guesses.
  const first = await speakerOf(seats);
  const others = seats.filter((s) => s !== first);
  const question = first.page.locator('h1.question');
  const one = await question.innerText();
  for (const s of others) await expect(s.page.locator('body')).not.toContainText(one);
  await clean(first.page, 'asking'); await clean(others[0]!.page, 'waiting');
  await first.page.getByRole('button', { name: 'Swap' }).click();
  await expect(question).not.toHaveText(one);
  const two = await question.innerText();
  await shoot(first, '1-ask'); await shoot(others[0]!, '1-waiting');
  await first.page.getByRole('button', { name: 'Answer', exact: true }).click();
  for (const s of others) await expect(s.page.locator('h1.question')).toHaveText(two);
  await others[0]!.page.setViewportSize({ width: 360, height: 640 });
  await others[0]!.page.getByLabel(/What will .* say\?/).focus();
  for (const size of [{ width: 360, height: 300 }, { width: 360, height: 220 }, { width: 640, height: 180 }]) {
    await others[0]!.page.setViewportSize(size);
    await expect(others[0]!.page.getByLabel(/What will .* say\?/), `${size.height}`).toBeInViewport({ ratio: 1 });
    await expect(others[0]!.page.getByRole('button', { name: 'Send guess' }), `${size.height}`).toBeInViewport({ ratio: 1 });
  }
  await others[0]!.page.setViewportSize({ width: 360, height: 640 });
  await others[0]!.page.getByLabel(/What will/).fill('sourdough');
  await shoot(others[0]!, '2-guess');
  await clean(others[0]!.page, 'guessing');
  await others[0]!.page.getByRole('button', { name: 'Send guess' }).click();
  await expect(others[1]!.page.getByText('1 of 2 guessed')).toBeVisible();
  for (const s of [first, others[1]!]) await expect(s.page.locator('body')).not.toContainText('sourdough');
  await others[1]!.page.getByLabel(/What will/).fill('the sea');
  await others[1]!.page.keyboard.press('Enter');
  await first.page.getByRole('button', { name: 'Show what they guessed' }).click();
  for (const s of seats) await expect(s.page.getByText('sourdough')).toBeVisible();
  await clean(first.page, 'guesses'); await fits(others[0]!.page, 'guesses'); await shoot(others[0]!, '3-guesses');
  await first.page.getByRole('button', { name: 'I’m done' }).click();

  // The other two pass. Then everyone votes, and one "Not yet" keeps them where they are.
  for (let i = 0; i < 2; i++) {
    const s = await speakerOf(seats);
    await s.page.getByRole('button', { name: 'Pass' }).click();
  }
  for (const s of seats) await expect(s.page.getByRole('heading', { name: 'A level deeper?' })).toBeVisible();
  await clean(host, 'vote'); await fits(others[0]!.page, 'vote'); await shoot(others[0]!, '4-vote');
  await seats[1]!.page.getByRole('button', { name: 'Not yet' }).click();
  await seats[0]!.page.getByRole('button', { name: 'Yes' }).click();
  await seats[2]!.page.getByRole('button', { name: 'Yes' }).click();
  await Promise.all(seats.map((s) => expect(s.page.getByRole('heading', { name: 'Staying here' })).toBeVisible()));
  for (let i = 0; i < 3; i++) {
    const s = await speakerOf(seats);
    const text = await s.page.locator('h1.question').innerText();
    expect(deepBank.find((q) => q.text === text)!.level).toBe(1);
    await s.page.getByRole('button', { name: 'Pass' }).click();
  }
  for (const s of seats) await expect(s.page.getByRole('heading', { name: 'That’s all the questions' })).toBeVisible();
  await shoot(seats[0]!, '5-final'); await clean(host, 'final');
  for (const s of seats) expect(await s.page.evaluate(() => (window as unknown as { sounds: number }).sounds), 'Deep is silent').toBe(0);
  await closeAll(seats);
});
