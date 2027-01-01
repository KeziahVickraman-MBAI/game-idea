import { mkdirSync } from 'node:fs';
import { test } from '@playwright/test';
import { closeAll, openRoom, playRounds, start } from './helpers';

// Writes screenshots for a person to look at. Run with SHOTS=1. Checks live in layout.spec.ts.
const SIZES = { 360: { width: 360, height: 640 }, 390: { width: 390, height: 844 }, 1280: { width: 1280, height: 800 } };

test.skip(!process.env.SHOTS, 'set SHOTS=1 to write screenshots');
for (const count of (process.env.PLAYERS ?? '5').split(',').map(Number)) {
  test(`screenshots with ${count} players`, async ({ browser }) => {
    test.setTimeout(400_000);
    const { seats } = await openRoom(browser, count, { deviceScaleFactor: 1 });
    const sizes = Object.entries(SIZES);
    await Promise.all(seats.map((s, i) => s.page.setViewportSize(sizes[i % 3]![1])));
    const shoot = async (name: string) => {
      const dir = `.shots/${count}p`;
      mkdirSync(dir, { recursive: true });
      await Promise.all(seats.slice(0, 3).map((s, i) => s.page.screenshot({ path: `${dir}/${name}-${sizes[i]![0]}.png`, fullPage: true })));
    };
    await shoot('00-lobby');
    await start(seats[0]!);
    await playRounds({
      seats: () => seats, host: () => seats[0]!, watchReveal: true,
      at: async (moment, r) => {
        if (moment === 'modeCard' && [0, 1, 3].includes(r)) await seats[0]!.page.waitForTimeout(450);
        if (r > 3) return;
        await shoot(`${r + 1}-${{ modeCard: 1, answering: 2, guessing: 3, reveal: 4, revealed: 5, scores: 6 }[moment]}-${moment}`);
        if (moment === 'reveal') for (const t of [1, 2, 3, 4]) { await seats[0]!.page.waitForTimeout(900); await shoot(`${r + 1}-4-reveal${t}`); }
      },
    });
    await shoot('90-final');
    await closeAll(seats);
  });
}
