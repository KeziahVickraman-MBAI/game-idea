/** What phones and pages may know about every game. No words, questions or prompts belong here. */
export type GameId = 'sameish' | 'charades' | 'crackit' | 'deep';

export const PACKS = [
  { id: 'actions', name: 'Everyday actions' },
  { id: 'animals', name: 'Animals' },
  { id: 'places', name: 'Places' },
  { id: 'jobs', name: 'Jobs' },
  { id: 'feelings', name: 'Feelings' },
  { id: 'impossible', name: 'Impossible things' },
] as const;
export type Pack = (typeof PACKS)[number]['id'];

/** Who is in the room. `cap` is the deepest level of question, and `guess` is whether others guess first. */
export const GROUPS = [
  { id: 'new', name: 'New people', cap: 1, guess: false },
  { id: 'friends', name: 'Friends', cap: 2, guess: true },
  { id: 'close', name: 'Close friends', cap: 3, guess: true },
  { id: 'couple', name: 'Couple', cap: 3, guess: true },
  { id: 'family', name: 'Family', cap: 1, guess: false },
  { id: 'coworkers', name: 'Coworkers', cap: 1, guess: false },
] as const;
export type Group = (typeof GROUPS)[number];
export type GroupId = Group['id'];

export const MOODS = [{ id: 'loud', name: 'Loud' }, { id: 'clever', name: 'Clever' }, { id: 'deep', name: 'Deep' }, { id: 'surprise', name: 'Surprise us' }] as const;
export type Mood = (typeof MOODS)[number]['id'];
export const NIGHT_LENGTHS = [15, 30, 45] as const;
export type NightLength = (typeof NIGHT_LENGTHS)[number];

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
  deep: {
    id: 'deep', name: 'Deep', min: 2, max: 8,
    line: 'One question, one person, no rush',
    how: 'One person gets a question and answers out loud. They can swap it or pass, and that’s always fine. No timer and no points.',
  },
};
export const GAME_IDS = Object.keys(GAMES) as GameId[];
