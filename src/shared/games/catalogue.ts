/** What phones and pages may know about every game. No words, questions or prompts belong here. */
export type GameId = 'sameish' | 'charades' | 'crackit';

export const PACKS = [
  { id: 'actions', name: 'Everyday actions' },
  { id: 'animals', name: 'Animals' },
  { id: 'places', name: 'Places' },
  { id: 'jobs', name: 'Jobs' },
  { id: 'feelings', name: 'Feelings' },
  { id: 'impossible', name: 'Impossible things' },
] as const;
export type Pack = (typeof PACKS)[number]['id'];

export interface GameInfo {
  id: GameId;
  name: string;
  /** What you do, in a few words. */
  line: string;
  /** How it works, for the screen before it starts. */
  how: string;
  min: number;
  max: number;
}

export const GAMES: Record<GameId, GameInfo> = {
  sameish: {
    id: 'sameish', name: 'Sameish', min: 3, max: 8,
    line: 'Think like everyone else. Then don’t.',
    how: 'Everyone answers the same prompt on their own phone. Some rounds you want to match. In others, you want to be the only one.',
  },
  charades: {
    id: 'charades', name: 'Charades', min: 2, max: 8,
    line: 'Act it out, or guess what’s on your head',
    how: 'One phone shows a word. You get 45 seconds to get through as many as you can. Everyone has one turn.',
  },
  crackit: {
    id: 'crackit', name: 'Crack It', min: 2, max: 8,
    line: 'Everyone has different clues. Talk.',
    how: 'Put the shapes in the right order, together. Your clues are only on your phone, so read them out. Three puzzles, and each one is harder.',
  },
};
export const GAME_IDS = Object.keys(GAMES) as GameId[];
