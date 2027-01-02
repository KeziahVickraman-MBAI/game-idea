import type { Prompt } from './prompts';

/** Company for someone playing alone. The names say what they are, on every screen. */
export const BOT_NAMES = ['Bot Ada', 'Bot Max', 'Bot Zoe'] as const;

/**
 * What a bot says. Only ever an answer the prompt already knows, never a made-up one.
 * In Match, answers with more wordings on file come up more often, since those are the likely ones.
 */
export function botAnswer(prompt: Prompt, rng: () => number): string {
  const known = prompt.accepted ?? Object.values(prompt.aliases ?? {});
  return known[Math.floor(rng() * known.length)] ?? '';
}
