import { readdirSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { GAME_IDS } from '../../src/shared/games/catalogue';
import type { RoomState } from '../../src/shared/state';

// A loop between files leaves a game missing from the registry, depending on which file loads first.
const files = [...readdirSync('src/shared').filter((f) => f.endsWith('.ts')), ...readdirSync('src/shared/games').map((f) => `games/${f}`)];
it.each(files)('every game is there when %s loads first', async (file) => {
  vi.resetModules();
  await import(/* @vite-ignore */ new URL(`../../src/shared/${file}`, import.meta.url).href);
  const { moduleOf } = (await import('../../src/shared/games/index')) as typeof import('../../src/shared/games/index');
  for (const game of GAME_IDS) expect(moduleOf({ game } as RoomState)?.id).toBe(game);
});
