import { mkdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { clean, closeAll, fits, openRoom, pickGame, type Seat } from './helpers';

const shoot = async (s: Seat, name: string) => {
  // WebKit's screenshots add a style tag, which our own policy rightly reports.
  if (!process.env.SHOTS || test.info().project.name === 'webkit') return;
  mkdirSync('.shots/charades', { recursive: true });
  await s.page.waitForTimeout(450);
  await s.page.screenshot({ path: `.shots/charades/${name}.png` });
};
const performerOf = async (seats: Seat[]): Promise<Seat> => {
  await Promise.all(seats.map((s) => expect(s.page.locator('.turn-card h1')).toBeVisible()));
  for (const s of seats) if (await s.page.getByRole('heading', { name: 'You’re up' }).isVisible()) return s;
  throw new Error('nobody is up');
};

for (const style of ['Act it', 'Heads up']) {
  test(`three people play ${style} from start to finish @webkit`, async ({ browser }) => {
    const { seats } = await openRoom(browser, 3);
    const host = seats[0]!.page;
    await pickGame(seats[0]!, 'Charades');
    await host.getByText(style, { exact: true }).click();
    await expect(host.getByRole('radio', { name: style })).toBeChecked();
    await shoot(seats[0]!, `${style}-0-lobby`);
    await fits(host, 'lobby');
    await host.getByRole('button', { name: 'Start the game' }).click();
    for (let t = 0; t < 3; t++) {
      const up = await performerOf(seats);
      const others = seats.filter((s) => s !== up);
      if (t === 0) { await fits(up.page, 'ready'); await clean(up.page, 'ready'); await shoot(up, `${style}-1-ready`); await shoot(others[0]!, `${style}-1-waiting`); }
      await up.page.getByRole('button', { name: 'Start my 45 seconds' }).click();
      const word = up.page.locator('.big-word h1');
      await expect(word).toBeVisible();
      const first = await word.innerText();
      for (const s of others) await expect(s.page.locator('body')).not.toContainText(first);
      if (t === 1) {
        // The turned, self-sizing screens, at the smallest width.
        await up.page.setViewportSize({ width: 360, height: 640 });
        await fits(up.page, 'acting');
        await clean(up.page, 'acting');
        const room = await word.evaluate((w) => { const a = w.getBoundingClientRect(); const b = w.parentElement!.getBoundingClientRect(); return a.width <= b.width + 1 && a.height <= b.height + 1; });
        expect(room, 'the word fits its box').toBe(true);
        await fits(others[0]!.page, 'watching');
      }
      if (t === 0) { await shoot(up, `${style}-2-acting`); await shoot(others[0]!, `${style}-2-watching`); }
      await up.page.getByRole('button', { name: 'Got it' }).click();
      await expect(word).not.toHaveText(first);
      await up.page.getByRole('button', { name: 'Pass' }).click();
      await expect(others[0]!.page.locator('.got-count')).toContainText('1');
      await expect(up.page.getByRole('heading', { name: 'You got 1' })).toBeVisible({ timeout: 12_000 });
      await expect(others[0]!.page.getByRole('list', { name: 'Words this turn' })).toContainText(first);
      if (t === 0) { await fits(up.page, 'turn over'); await clean(up.page, 'turn over'); await shoot(up, `${style}-3-over`); }
      await up.page.getByRole('button', { name: /Next up|See how we did/ }).click();
    }
    for (const s of seats) await expect(s.page.getByRole('heading', { name: '3 words between you' })).toBeVisible();
    await shoot(seats[0]!, `${style}-4-final`);
    await clean(host, 'final');
    await host.getByRole('button', { name: 'Pick another game' }).click();
    await expect(seats[1]!.page.getByRole('heading', { name: '3 of 8 players' })).toBeVisible();
    await closeAll(seats);
  });
}

test('teams, a refresh mid-turn and the host ending the game', async ({ browser }) => {
  const { seats } = await openRoom(browser, 4);
  const host = seats[0]!.page;
  await pickGame(seats[0]!, 'Charades');
  await host.getByText('Two teams').click();
  await host.getByRole('button', { name: 'Start the game' }).click();
  const up = await performerOf(seats);
  await expect(up.page.locator('.standing')).toContainText('Team Moon');
  await up.page.getByRole('button', { name: 'Start my 45 seconds' }).click();
  const word = await up.page.locator('.big-word h1').innerText();
  await up.page.reload();
  await expect(up.page.locator('.big-word h1')).toHaveText(word);
  await host.getByRole('button', { name: 'Leave the room' }).click();
  await host.getByRole('button', { name: 'End game' }).click();
  for (const s of seats) await expect(s.page.getByRole('heading', { name: 'Ended early' })).toBeVisible();
  await closeAll(seats);
});
