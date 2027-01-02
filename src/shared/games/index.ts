import { gameOf, type RoomState } from '../state';
import type { GameId } from './catalogue';
import { charades } from './charades';
import { crackit } from './crackit';
import { deep } from './deep';
import type { GameModule } from './module';
import { sameish } from './sameish';

const MODULES: Record<GameId, GameModule> = { sameish, charades, crackit, deep };

export const moduleOf = (s: RoomState): GameModule => MODULES[gameOf(s)];
/** A game is being played right now. */
export const inGame = (s: RoomState): boolean => moduleOf(s).phases.includes(s.phase);
/** A good moment to leave connections alone. */
export const isBusy = (s: RoomState): boolean => moduleOf(s).busy.includes(s.phase);
