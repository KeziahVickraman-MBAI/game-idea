import bluff from '../../content/bluff.json';
import charades from '../../content/charades.json';
import deep from '../../content/deep.json';
import hide from '../../content/hide.json';
import match from '../../content/match.json';
import type { Pack } from './games/catalogue';

export type Mode = 'match' | 'hide' | 'bluff';

export interface Prompt {
  id: string;
  mode: Mode;
  text: string;
  /** Hide only: every valid answer. */
  accepted?: string[];
  /** Other wordings, already normalised, pointing at the answer they mean. */
  aliases?: Record<string, string>;
}

export interface Word { id: string; pack: Pack; text: string }

export type PromptBank = Record<Mode, Prompt[]>;
export interface Question { id: string; level: 1 | 2 | 3; text: string }
/** Everything games draw from. */
export type Content = PromptBank & { charades: Word[]; deep: Question[] };

/** Approved prompts only. Drafts live in content/review and are never imported. */
export const BANK: PromptBank = {
  match: match as unknown as Prompt[],
  hide: hide as unknown as Prompt[],
  bluff: bluff as Prompt[],
};

export const CONTENT: Content = { ...BANK, charades: charades as Word[], deep: deep as Question[] };
