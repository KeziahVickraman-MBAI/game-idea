import { expect, test } from '@playwright/test';
import { SWAP_PORT } from '../../playwright.config';
import { closeAll, openRoom, playRounds, start } from './helpers';

// Vercel ends every connection after five minutes. This server asks for a new one every few
// seconds, so a whole game crosses many swaps, and each one lands on the other copy of the app.
test('a whole game runs while connections keep being swapped, and nobody sees a thing', async ({ browser }) => {
  test.setTimeout(240_000);
  const { seats } = await openRoom(browser, 3, { baseURL: `http://localhost:${SWAP_PORT}` });
  const sockets = seats.map(() => 0);
  for (const [i, s] of seats.entries()) {
    s.page.on('websocket', () => { sockets[i]!++; });
    await s.page.evaluate(() => {
      const w = window as unknown as { seen: string[] };
      w.seen = [];
      new MutationObserver(() => {
        const found = /Reconnecting|Away|Paused|another tab/i.exec(document.body.innerText);
        if (found) w.seen.push(found[0]);
      }).observe(document.body, { subtree: true, childList: true, characterData: true });
    });
  }
  await seats[0]!.page.waitForTimeout(8000);
  await start(seats[0]!);
  await playRounds({ seats: () => seats, host: () => seats[0]!, watchReveal: true });
  for (const n of sockets) expect(n).toBeGreaterThan(5);
  for (const s of seats) expect(await s.page.evaluate(() => (window as unknown as { seen: string[] }).seen)).toEqual([]);
  await closeAll(seats);
});

for (const [what, trouble] of [['answers late', 'slow'], ['never answers', 'dead']] as const) {
  test(`a tap still counts when the new connection ${what}`, async ({ browser }) => {
    const { seats, url } = await openRoom(browser, 3, { baseURL: `http://localhost:${SWAP_PORT}` });
    const host = seats[0]!;
    let sockets = 0;
    // Everything the server says on the next connection is held up, while the old one's close is not.
    await host.page.routeWebSocket(/\/ws$/, (ws) => {
      const mine = ++sockets;
      const server = ws.connectToServer();
      server.onMessage((m) => {
        if (mine !== 2) ws.send(m);
        else if (trouble === 'slow') setTimeout(() => ws.send(m), 1500);
      });
    });
    await host.page.goto(url);
    await expect.poll(() => sockets, { timeout: 15_000 }).toBe(2);
    await host.page.waitForTimeout(200);
    await host.page.getByRole('button', { name: 'Start the game' }).click();
    await expect(seats[1]!.page.getByLabel('Your answer')).toBeVisible({ timeout: 25_000 });
    await expect(host.page.getByText('Open in another tab')).toHaveCount(0);
    await expect(host.page.getByLabel('Your answer')).toBeVisible();
    await closeAll(seats);
  });
}
