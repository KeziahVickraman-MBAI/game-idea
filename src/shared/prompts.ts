import bluff from '../../content/bluff.json';
import hide from '../../content/hide.json';
import match from '../../content/match.json';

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

export type PromptBank = Record<Mode, Prompt[]>;

/** Approved prompts only. Drafts live in content/review and are never imported. */
export const BANK: PromptBank = {
  match: match as unknown as Prompt[],
  hide: hide as unknown as Prompt[],
  bluff: bluff as Prompt[],
};
