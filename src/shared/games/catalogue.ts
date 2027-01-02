/** What phones and pages may know about every game. No words, questions or prompts belong here. */
export type GameId = 'sameish';

export interface GameInfo { id: GameId; name: string; min: number; max: number }

export const GAMES: Record<GameId, GameInfo> = {
  sameish: { id: 'sameish', name: 'Sameish', min: 3, max: 8 },
};
