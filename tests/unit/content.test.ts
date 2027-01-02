import { describe, expect, it } from 'vitest';
import bluff from '../../content/review/drafts.json' with { type: 'json' };
import { GAMES } from '../../src/shared/games/catalogue';
import { CONTENT, type Prompt } from '../../src/shared/prompts';
import { escape } from '../../src/server/html';
import { howToPlay } from '../../src/server/pages/content';
import { home } from '../../src/server/pages/home';
import { Sim } from './sim';

const drafts = bluff as unknown as Record<'match' | 'hide' | 'bluff', Prompt[]>;

/** Plays three whole games and returns how many prompts came up twice. */
function repeats(players: number, approveAll: boolean): number {
  const s = new Sim(players);
  if (approveAll) s.bank = { ...CONTENT, match: [...CONTENT.match, ...drafts.match], hide: [...CONTENT.hide, ...drafts.hide], bluff: [...CONTENT.bluff, ...drafts.bluff] };
  const seen: string[] = [];
  for (let g = 0; g < 3; g++) {
    s.start();
    s.toRound(6);
    s.playToReveal();
    seen.push(...s.state.rounds.map((r) => r.prompt.id));
    s.next();
    s.wait(5000);
  }
  return seen.length - new Set(seen).size;
}

describe('enough to go round', () => {
  // From six up it takes the longer Hide lists, which are still waiting for a person to approve them.
  it.each([3, 4, 5])('shows no repeats within three Sameish games with %i players, from approved prompts alone', (n) => {
    expect(repeats(n, false)).toBe(0);
  });
  it.each([3, 4, 5, 6, 7, 8])('has none with %i players once the drafts are approved', (n) => {
    expect(repeats(n, true)).toBe(0);
  });
});

describe('player counts', () => {
  const pages = { home: String(home(null, 'https://x.test/', null)), 'how to play': String(howToPlay('https://x.test/how-to-play', null)) };
  const { min, max } = GAMES.sameish;
  it.each(Object.entries(pages))('the %s page says what the rules do', (_, page) => {
    expect(page).toContain(`${min} to ${max} people`);
    expect(page).toContain(escape('With two you can still play, without the Bluff rounds.'));
    expect(page).toContain('On your own, three bots join in.');
  });
  it('the rules do what the pages say', () => {
    const two = new Sim(2);
    two.do('p0', { type: 'start', anyway: true });
    two.toRound(6);
    expect(two.state.rounds.some((r) => r.mode === 'bluff')).toBe(false);
    const one = new Sim(1);
    one.do('p0', { type: 'start', anyway: true });
    expect(one.state.players.filter((p) => p.bot)).toHaveLength(3);
    const many = new Sim(max);
    expect(many.join('extra')).toBe('full');
  });
});
