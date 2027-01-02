import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { clean, closeAll, fits, openRoom, pickGame, type Seat } from './helpers';

const shoot = async (s: Seat, name: string) => {
  if (!process.env.SHOTS || test.info().project.name === 'webkit') return;
  mkdirSync('.shots/crackit', { recursive: true });
  await s.page.waitForTimeout(500);
  await s.page.screenshot({ path: `.shots/crackit/${name}.png`, fullPage: true });
};
const row = (p: Page) => p.getByRole('list', { name: 'The row, left to right' }).locator('button span').allInnerTexts();
const begin = async (host: Seat) => {
  await pickGame(host, 'Crack It');
  await host.page.getByRole('button', { name: 'Start the game' }).click();
  await expect(host.page.getByRole('heading', { name: /Your clue/ })).toBeVisible();
};

/** Works the puzzle out the way players would: from everyone's clues, read off their phones. */
async function solve(seats: Seat[]): Promise<string[]> {
  const clues = (await Promise.all(seats.map((s) => s.page.locator('.clues li').allInnerTexts()))).flat().map((t) => t.trim().toLowerCase());
  const names = await row(seats[0]!.page);
  const fits = (o: string[], t: string): boolean => {
    const used = names.filter((n) => new RegExp(`\\b${n}\\b`).test(t)).sort((a, b) => t.indexOf(a) - t.indexOf(b)).map((n) => o.indexOf(n));
    const [a, b, c] = used as [number, number, number];
    if (t.includes('left of')) return a < b;
    if (t.includes('is right next to')) return Math.abs(a - b) === 1;
    if (t.includes('is not next to')) return Math.abs(a - b) !== 1;
    if (t.includes('exactly one thing')) return Math.abs(a - b) === 2;
    if (t.includes('exactly two things')) return Math.abs(a - b) === 3;
    if (t.includes('not at either end')) return a > 0 && a < o.length - 1;
    if (t.includes('at one end')) return a === 0 || a === o.length - 1;
    if (t.includes('somewhere between')) return (b < a) !== (c < a);
    const at = t.includes('last on the right') ? o.length - 1 : Number(/(\d)\w\w from the left/.exec(t)![1]) - 1;
    return t.includes(' not ') ? a !== at : a === at;
  };
  const found: string[][] = [];
  const go = (left: string[], o: string[]) => {
    if (!left.length) { if (clues.every((t) => fits(o, t))) found.push(o); return; }
    for (const x of left) go(left.filter((y) => y !== x), [...o, x]);
  };
  go(names, []);
  expect(found, clues.join(' / ')).toHaveLength(1);
  return found[0]!;
}

async function arrange(seats: Seat[], order: string[]): Promise<void> {
  for (const [slot, name] of order.entries()) {
    const { page } = seats[slot % seats.length]!;
    if ((await row(page))[slot] === name) continue;
    // Things glide to their new places, and a drag has to start where one really is.
    await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))));
    const thing = page.getByRole('button', { name: new RegExp(`^${name} `) });
    // By turns: tap and tap, drag, and the arrow keys.
    if (slot % 3 === 0) { await thing.click(); await page.locator('.board button').nth(slot).click(); }
    else if (slot % 3 === 1) {
      const [from, to] = [(await thing.boundingBox())!, (await page.locator('.board li').nth(slot).boundingBox())!];
      await page.mouse.move(from.x + from.width / 2, from.y + 30);
      await page.mouse.down();
      await page.mouse.move(to.x + to.width / 2, to.y + 30, { steps: 5 });
      await page.mouse.up();
    } else {
      for (let at = (await row(page)).indexOf(name); at > slot; at--) { await thing.press('ArrowLeft'); await expect.poll(async () => (await row(page)).indexOf(name)).toBe(at - 1); }
    }
    for (const s of seats) await expect.poll(async () => (await row(s.page))[slot]).toBe(name);
  }
}

test('three people solve all three puzzles from their own clues @webkit', async ({ browser }) => {
  const { seats } = await openRoom(browser, 3);
  await seats[1]!.page.setViewportSize({ width: 360, height: 640 });
  await begin(seats[0]!);
  for (let p = 0; p < 3; p++) {
    await Promise.all(seats.map((s) => expect(s.page.locator('.clues li').first()).toBeVisible()));
    await shoot(seats[1]!, `${p}-cracking`);
    await fits(seats[1]!.page, `puzzle ${p}`);
    await clean(seats[1]!.page, `puzzle ${p}`);
    await arrange(seats, await solve(seats));
    for (const s of seats) await s.page.getByRole('button', { name: 'I’m ready' }).click();
    for (const s of seats) await expect(s.page.getByRole('heading', { name: 'Cracked it!' })).toBeVisible();
    await fits(seats[1]!.page, 'cracked');
    if (p === 0) await clean(seats[1]!.page, 'cracked');
    await shoot(seats[1]!, `${p}-cracked`);
    await seats[0]!.page.getByRole('button', { name: /Next puzzle|See how we did/ }).click();
  }
  for (const s of seats) await expect(s.page.getByRole('heading', { name: 'All three cracked!' })).toBeVisible();
  await shoot(seats[1]!, '9-final');
  await closeAll(seats);
});

test('wrong tries, a player leaving, and a refresh', async ({ browser }) => {
  const { seats } = await openRoom(browser, 4);
  await begin(seats[0]!);
  const before = (await row(seats[0]!.page)).join();
  for (const s of seats) await s.page.getByRole('button', { name: 'I’m ready' }).click();
  for (const s of seats) await expect(s.page.getByRole('alert')).toHaveText('Not right yet. You can be wrong once more.');
  // Dee leaves. Her clues go to the others, so the puzzle can still be solved.
  const dee = seats[3]!.page;
  await dee.getByRole('button', { name: 'Leave the room' }).click();
  await dee.getByRole('button', { name: 'Leave', exact: true }).click();
  const rest = seats.slice(0, 3);
  for (const s of rest) await expect(s.page.getByText('0 of 3 ready')).toBeVisible();
  await rest[1]!.page.reload();
  await expect(rest[1]!.page.locator('.clues li').first()).toBeVisible();
  expect((await row(rest[1]!.page)).join()).toBe(before);
  await arrange(rest, await solve(rest));
  for (const s of rest) await s.page.getByRole('button', { name: 'I’m ready' }).click();
  await expect(rest[2]!.page.getByRole('heading', { name: 'Cracked it!' })).toBeVisible();
  await closeAll(seats);
});

test('the keyboard keeps its place while a thing moves, and hears about other people @webkit', async ({ browser }) => {
  const { seats } = await openRoom(browser, 2);
  await begin(seats[0]!);
  const [page, other] = [seats[0]!.page, seats[1]!.page];
  await expect(page.locator('.clues li').first()).toBeVisible();
  const first = (await row(page))[0]!;
  await page.locator('.board button').first().focus();
  // Never touched again: every press goes wherever the focus is.
  for (const [key, at] of [['ArrowRight', 1], ['ArrowRight', 2], ['ArrowLeft', 1], ['ArrowLeft', 0]] as const) {
    await page.keyboard.press(key);
    await expect.poll(async () => (await row(page)).indexOf(first), key).toBe(at);
    await expect.poll(async () => (await row(other)).indexOf(first)).toBe(at);
    await expect(page.locator('.board button:focus')).toHaveAttribute('data-thing', /\d/);
    expect(await page.locator('.board button:focus').innerText()).toBe(first);
  }
  await page.getByRole('button', { name: 'I’m ready' }).click();
  await expect(page.getByText('1 of 2 ready')).toBeVisible();
  await other.locator('.board button').first().focus();
  await other.keyboard.press('ArrowRight');
  await expect(page.getByRole('status').filter({ hasText: `Ben moved ${first} to 2 of 5. Tap ready again` })).toHaveCount(1);
  await closeAll(seats);
});
