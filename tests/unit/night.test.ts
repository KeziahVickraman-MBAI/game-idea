import { describe, expect, it } from 'vitest';
import { GAMES, GROUPS, MOODS, NIGHT_LENGTHS, type GameId, type GroupId, type Mood } from '../../src/shared/games/catalogue';
import { buildLineup, minutesOf, type Slot } from '../../src/shared/night';
import { CONTENT } from '../../src/shared/prompts';
import { createRoom } from '../../src/shared/room';
import { Sim } from './sim';

const names = (l: readonly Slot[]) => l.map((x) => x.game);
const total = (l: readonly Slot[], n: number, g: GroupId) => l.reduce((t, x) => t + minutesOf(x, n, g), 0);

describe('the line-up', () => {
  const every = GROUPS.flatMap((g) => MOODS.flatMap((m) => NIGHT_LENGTHS.flatMap((len) => [2, 3, 4, 5, 6, 7, 8].map((n) => [g.id, m.id, len, n] as const))));
  it('only ever holds games this many people can play, and ends with Deep', () => {
    for (const [g, m, len, n] of every) {
      const l = buildLineup(g, m, len, n);
      const where = `${g} ${m} ${len} ${n}: ${names(l).join()}`;
      for (const x of l) { expect(GAMES[x.game].min, where).toBeLessThanOrEqual(n); expect(GAMES[x.game].max).toBeGreaterThanOrEqual(n); }
      expect(l.length, where).toBeGreaterThanOrEqual(2);
      expect(names(l).at(-1), where).toBe('deep');
      expect(names(l).filter((x) => x === 'deep'), where).toHaveLength(1);
      for (let i = 1; i < l.length; i++) expect(l[i]!.game, where).not.toBe(l[i - 1]!.game);
    }
  });
  it('fits the time asked for, give or take a few minutes', () => {
    for (const [g, m, len, n] of every) {
      const l = buildLineup(g, m, len, n);
      const where = `${g} ${m} ${len} ${n}: ${names(l).join()} = ${total(l, n, g)}`;
      // A mood has to have its game. Eight loud friends need 22 minutes for Charades and Deep, whatever they asked for.
      const openers: GameId[] = m === 'loud' ? ['charades'] : m === 'clever' ? ['sameish', 'crackit'] : ['sameish', 'crackit', 'charades'];
      const shortest = Math.min(...openers.filter((x) => GAMES[x].min <= n).map((x) => total([{ game: x }, { game: 'deep', rounds: 1 }], n, g)));
      expect(total(l, n, g), where).toBeLessThanOrEqual(Math.max(len * 1.25, shortest));
      expect(total(l, n, g), where).toBeGreaterThanOrEqual(Math.min(len * 0.55, 20));
    }
  });
  it.each([
    ['new', ['sameish'], ['charades', 'crackit']], ['friends', ['charades'], ['sameish', 'crackit']], ['close', ['sameish'], ['charades']],
    ['couple', ['crackit'], ['charades']], ['family', ['charades'], ['crackit', 'sameish']], ['coworkers', ['sameish'], ['crackit', 'charades']],
  ] as [GroupId, GameId[], GameId[]][])('follows the shape for %s', (g, warm, peak) => {
    const n = g === 'couple' ? 2 : 4;
    const l = names(buildLineup(g, 'surprise', 45, n));
    expect(l[0]).toBe(warm[0]);
    for (const p of peak) expect(l.slice(1, -1)).toContain(p);
  });
  it('shifts with the mood', () => {
    for (const g of GROUPS) for (const len of NIGHT_LENGTHS) for (const n of [3, 5, 8]) {
      const where = `${g.id} ${len} ${n}`;
      expect(names(buildLineup(g.id, 'loud', len, n)), where).toContain('charades');
      const clever = names(buildLineup(g.id, 'clever', len, n));
      expect(clever.includes('sameish') || clever.includes('crackit'), where).toBe(true);
      const rounds = (m: Mood) => buildLineup(g.id, m, len, n).at(-1)!.rounds!;
      expect(rounds('deep'), where).toBeGreaterThanOrEqual(rounds('loud'));
    }
    expect(buildLineup('friends', 'deep', 30, 4).at(-1)!.rounds).toBeGreaterThan(1);
  });
});

const NOTE = 'zqnote';
class Night extends Sim {
  constructor(players: number, group: GroupId = 'friends', mood: Mood = 'surprise', minutes: 15 | 30 | 45 = 30) {
    super(0);
    this.state = createRoom('BCDF', this.now, { night: true });
    this.bank = CONTENT;
    for (let i = 0; i < players; i++) this.join(`p${i}`);
    expect(this.do('p0', { type: 'set', group, mood, minutes })).toBeUndefined();
  }
  get host() { return this.state.hostId!; }
  get step() { return this.state.step!; }
  get night() { return this.view(this.host).night!; }
  begin() { expect(this.do(this.host, { type: 'start' })).toBeUndefined(); expect(this.phase).toBe('bridge'); }
  /** Whatever the game, end it through the host's own button. */
  quit() { expect(this.do(this.host, { type: 'stop' })).toBeUndefined(); expect(this.phase).toBe('final'); }
  onward() { expect(this.do(this.host, { type: 'night.next', step: this.step })).toBeUndefined(); }
  lineup(...games: GameId[]) { this.do('p0', { type: 'lineup', slots: games }); expect(names(this.night.lineup)).toEqual(games); }
  skipTo(game: GameId) { while (this.state.game !== game) expect(this.do(this.host, { type: 'night.skip', step: this.step })).toBeUndefined(); }
  /** Plays Deep, with the first speaker keeping a few words. */
  deepKeeping(text = NOTE) {
    const speaker = this.view(this.host).deep!.spotlight;
    const card = this.view(speaker).deep!.card!;
    this.do(speaker, { type: 'deep.answer', step: this.step, card });
    if (this.phase === 'deepGuess') this.do(speaker, { type: 'deep.talk', step: this.step });
    expect(this.do(speaker, { type: 'deep.done', step: this.step, keep: text })).toBeUndefined();
    return speaker;
  }
}

describe('setting up a night', () => {
  it('makes a line-up once all three questions are answered, and keeps it right as people arrive', () => {
    const s = new Sim(0);
    s.state = createRoom('BCDF', s.now, { night: true });
    s.join('p0'); s.join('p1');
    expect(s.view('p0').night!.lineup).toEqual([]);
    s.do('p0', { type: 'set', group: 'friends' });
    s.do('p0', { type: 'set', mood: 'clever' });
    expect(s.do('p0', { type: 'start' })).toBe('needPlayers');
    s.do('p0', { type: 'set', minutes: 30 });
    expect(names(s.view('p0').night!.lineup)).not.toContain('sameish');
    s.join('p2');
    expect(names(s.view('p0').night!.lineup)).toContain('sameish');
    expect(s.do('p1', { type: 'set', mood: 'loud' })).toBe('notHost');
  });
  it('lets the host change it, and then leaves it alone', () => {
    const s = new Night(4);
    s.lineup('crackit', 'deep', 'charades');
    s.join('p4');
    expect(names(s.night.lineup)).toEqual(['crackit', 'deep', 'charades']);
    expect(s.do('p1', { type: 'lineup', slots: ['deep'] })).toBe('notHost');
    s.do('p0', { type: 'set', mood: 'loud' });
    expect(names(s.night.lineup)).not.toEqual(['crackit', 'deep', 'charades']);
  });
  it('keeps how long Deep goes on for when something else is changed', () => {
    const s = new Night(4, 'close', 'deep', 45);
    const deep = () => s.night.lineup.find((x) => x.game === 'deep')!.rounds;
    const rounds = deep();
    expect(rounds).toBe(3);
    s.lineup('crackit', 'deep');
    expect(deep()).toBe(rounds);
    s.lineup('crackit');
    s.lineup('crackit', 'deep');
    expect(deep(), 'taken out and put back').toBe(rounds);
  });
  it('can become one game instead, and back', () => {
    const s = new Night(3);
    s.do('p0', { type: 'set', night: false, game: 'sameish' });
    expect(s.view('p0').night).toBeNull();
    s.do('p0', { type: 'start' });
    expect(s.phase).toBe('modeCard');
    expect(s.view('p0').round!.total).toBe(7);
  });
});

describe('a night', () => {
  it('lets the host take someone who went home off the list between games', () => {
    const s = new Night(4);
    s.begin();
    s.drop('p3');
    expect(s.do('p1', { type: 'kick', playerId: 'p3' })).toBe('notHost');
    s.connect('p3');
    expect(s.do('p0', { type: 'kick', playerId: 'p3', away: true }), 'they just came back').toBe('invalid');
    s.drop('p3');
    expect(s.do('p0', { type: 'kick', playerId: 'p3', away: true })).toBeUndefined();
    expect(s.phase).toBe('bridge');
    expect(s.view('p0').players.filter((p) => !p.left)).toHaveLength(3);
  });
  it('runs every game in turn with a bridge between, then a recap, and nothing starts by itself', () => {
    const s = new Night(4, 'new');
    s.lineup('sameish', 'charades', 'crackit', 'deep');
    s.begin();
    for (const [i, game] of (['sameish', 'charades', 'crackit', 'deep'] as const).entries()) {
      expect(s.phase).toBe('bridge');
      expect(s.night.at).toBe(i);
      expect(s.state.game).toBe(game);
      s.wait(3_600_000);
      expect(s.phase, 'a bridge waits').toBe('bridge');
      expect(s.do('p1', { type: 'start' })).toBe('notHost');
      expect(s.do('p0', { type: 'start' })).toBeUndefined();
      if (game === 'sameish') {
        expect(s.view('p0').round!.total).toBe(4);
        for (let r = 0; r < 4; r++) { s.playToReveal(() => 'tea'); s.next(); s.wait(5000); }
        expect(s.state.rounds.map((r) => r.mode)).toEqual(['match', 'hide', 'bluff', 'match']);
        expect(s.state.rounds.map((r) => r.double)).toEqual([false, false, false, true]);
        expect(s.phase).toBe('final');
      } else s.quit();
      s.wait(3_600_000);
      expect(s.phase).toBe('final');
      s.onward();
      if (s.phase === 'bonus') { s.wait(60_000); }
    }
    expect(s.phase).toBe('recap');
    s.wait(3_600_000);
    expect(s.phase).toBe('recap');
    expect(s.metrics).toContain('nights_started');
    expect(s.metrics).toContain('nights_finished');
    // The numbers that judge Sameish on its own stay about Sameish on its own.
    expect(s.metrics).not.toContain('games_started');
    expect(s.do('p0', { type: 'lobby' })).toBeUndefined();
    expect(s.view('p0').recap).toBeUndefined();
  });
  it('does not start the first game on a double tap', () => {
    const s = new Night(4);
    const tap = { type: 'start', step: s.view('p0').step } as const;
    expect(s.do('p0', tap)).toBeUndefined();
    expect(s.do('p0', tap)).toBe('stale');
    expect(s.phase).toBe('bridge');
  });
  it('keeps the seat of someone asleep between games, even when a ninth person turns up', () => {
    const s = new Night(8);
    s.begin();
    s.drop('p3');
    expect(s.join('p8')).toBe('full');
  });
  it('skips one game per tap, even a double tap, and can end early', () => {
    const s = new Night(4);
    s.lineup('charades', 'crackit', 'sameish', 'deep');
    s.begin();
    const tap = { type: 'night.skip', step: s.step } as const;
    expect(s.do('p0', tap)).toBeUndefined();
    expect(s.do('p0', tap)).toBe('stale');
    expect(s.state.game).toBe('crackit');
    expect(s.do('p1', { type: 'night.end', step: s.step })).toBe('notHost');
    expect(s.do('p0', { type: 'night.end', step: s.step })).toBeUndefined();
    expect(s.phase).toBe('recap');
  });
  it('drops games that have become too big for who is left', () => {
    const s = new Night(3);
    s.lineup('charades', 'sameish', 'deep');
    s.begin();
    s.do('p0', { type: 'night.skip', step: s.step });
    expect(s.state.game).toBe('sameish');
    s.do('p2', { type: 'leave' });
    expect(s.phase).toBe('bridge');
    expect(s.state.game).toBe('deep');
    s.do('p1', { type: 'leave' });
    expect(s.phase).toBe('recap');
  });
  it('gives the night back to whoever set it up when their phone wakes', () => {
    const s = new Night(3);
    s.begin();
    s.drop('p0');
    s.wait(10_000);
    expect(s.state.hostId).not.toBe('p0');
    s.connect('p0');
    expect(s.state.hostId).toBe('p0');
  });
  it('lets someone join at a bridge, and play', () => {
    const s = new Night(3);
    s.lineup('charades', 'deep');
    s.begin();
    expect(s.join('p3')).toBeUndefined();
    s.do('p0', { type: 'start' });
    expect(s.view('p3').charades!.total).toBe(4);
  });
  it('keeps each game\'s own choices, and the level limit of the group', () => {
    const s = new Night(3, 'family');
    s.lineup('deep', 'charades');
    s.begin();
    s.do('p0', { type: 'start' });
    expect(s.state.deep!.cap).toBe(1);
  });
});

describe('callbacks', () => {
  /** A Sameish game where p0 and p1 always match, then Charades. */
  const afterTwo = () => {
    const s = new Night(4);
    s.lineup('sameish', 'charades', 'crackit');
    s.begin();
    s.do('p0', { type: 'start' });
    for (let r = 0; r < 4; r++) { s.playToReveal((id) => (['p0', 'p1'].includes(id) ? 'tea' : `own ${id}`)); s.next(); s.wait(5000); }
    s.onward();
    // Too fresh to ask about. It comes back after the next game.
    expect(s.phase).toBe('bridge');
    s.do('p0', { type: 'start' });
    s.quit();
    s.onward();
    return s;
  };
  it('ask about an earlier game, with one right answer that nobody is told early', () => {
    const s = afterTwo();
    expect(s.phase).toBe('bonus');
    const b = s.view('p2').bonus!;
    expect(b.question).toMatch(/matched with (P0|P1)/);
    expect(JSON.stringify(s.view('p2'))).not.toContain('"answer"');
    s.do('p2', { type: 'bonus.pick', step: s.step, player: 'p1' });
    expect(s.view('p3').bonus!.picked).toEqual(['p2']);
    expect(JSON.stringify(s.view('p3').bonus)).not.toContain('"yourPick"');
    for (const id of ['p0', 'p1', 'p3']) s.do(id, { type: 'bonus.pick', step: s.step, player: 'p0' });
    expect(s.phase).toBe('bonusReveal');
    const { answer, picks } = s.view('p3').bonus!;
    expect(answer).toHaveLength(1);
    expect(picks).toHaveLength(4);
    s.do('p0', { type: 'night.next', step: s.step });
    expect(s.phase).toBe('bridge');
  });
  it('run out of time by themselves, and move to a bridge, never a game', () => {
    const s = afterTwo();
    s.wait(600_000);
    expect(s.phase).toBe('bridge');
  });
});

describe('the end of a full night', () => {
  /** Five people who match in ever-changing pairs, and guess a word every turn. Plenty to ask about. */
  const busy = () => {
    const s = new Night(5);
    s.lineup('charades', 'sameish', 'charades', 'deep');
    s.begin();
    for (let g = 0; g < 4; g++) {
      s.do(s.host, { type: 'start' });
      if (s.state.game === 'charades') {
        for (let t = 0; t < 5; t++) {
          const { performer } = s.view(s.host).charades!;
          s.do(performer, { type: 'charades.begin', step: s.step });
          s.wait(3000);
          s.do(performer, { type: 'charades.mark', step: s.step, card: s.view(performer).charades!.card!, got: true });
          s.wait(46_000);
          s.do(s.host, { type: 'charades.next', step: s.step });
        }
      } else if (s.state.game === 'sameish') {
        for (let r = 0; r < 4; r++) { s.playToReveal((id) => (['p0', 'p1'].includes(id) ? 'tea' : ['p2', 'p3'].includes(id) ? 'rain' : 'own')); s.next(); s.wait(5000); }
      } else s.quit();
      expect(s.phase).toBe('final');
      s.onward();
      if (g < 3) { let asked = 0; while (s.phase !== 'bridge') { if (s.phase === 'bonus') asked++; s.wait(1000); if (asked > 60) throw new Error('stuck'); } }
    }
    return s;
  };
  it('asks a couple of questions at most, then stops', () => {
    const s = busy();
    let asked = 0;
    for (let i = 0; s.phase !== 'recap' && i < 40; i++) {
      if (s.phase === 'bonus') { asked++; for (const p of s.state.players) s.do(p.id, { type: 'bonus.pick', step: s.step, player: 'p0' }); }
      if (s.phase === 'bonusReveal') s.onward();
    }
    expect(s.phase).toBe('recap');
    expect(asked).toBeGreaterThan(0);
    expect(asked).toBeLessThanOrEqual(2);
  });
  it('lets the host skip a question, without giving the answer away or asking it again', () => {
    const s = busy();
    expect(s.phase).toBe('bonus');
    const { question } = s.view('p0').bonus!;
    expect(s.do('p1', { type: 'night.next', step: s.step })).toBe('notHost');
    s.onward();
    expect(s.phase).not.toBe('bonusReveal');
    expect(s.view('p0').bonus?.question).not.toBe(question);
  });
  it('never asks something with two right answers, when two people had the same word', () => {
    const s = new Night(4);
    s.bank = { ...CONTENT, charades: [1, 2].map((n) => ({ id: `t${n}`, pack: 'actions', text: `zq ${n}` })) };
    s.lineup('charades', 'crackit', 'deep');
    s.begin();
    s.do('p0', { type: 'start' });
    for (let t = 0; t < 4; t++) {
      const { performer } = s.view('p0').charades!;
      s.do(performer, { type: 'charades.begin', step: s.step });
      s.wait(3000);
      for (let w = 0; w < 2; w++) s.do(performer, { type: 'charades.mark', step: s.step, card: w, got: true });
      if (s.phase === 'acting') s.wait(46_000);
      s.do('p0', { type: 'charades.next', step: s.step });
    }
    expect(s.phase).toBe('final');
    expect(s.state.night!.facts).toEqual([]);
    // Four people tied. Naming three of them would leave one out.
    expect(s.state.night!.highlights[0]).toMatchObject({ text: '2 words in one turn', who: [] });
  });
  it('names only the games that were played', () => {
    const s = new Night(3);
    s.lineup('charades', 'crackit', 'deep');
    s.begin();
    s.do('p0', { type: 'night.skip', step: s.step });
    s.do('p0', { type: 'start' });
    s.quit();
    s.do('p0', { type: 'night.end', step: s.step });
    expect(s.view('p0').recap!.games).toEqual(['crackit']);
  });
});

describe('words kept for later', () => {
  const withNote = () => {
    const s = new Night(4);
    s.lineup('deep', 'charades', 'crackit');
    s.begin();
    s.do('p0', { type: 'start' });
    return { s, speaker: s.deepKeeping() };
  };
  const others = (s: Night, speaker: string) => s.state.players.map((p) => p.id).filter((id) => id !== speaker);
  const unseen = (s: Night, speaker: string) => { for (const id of others(s, speaker)) expect(JSON.stringify(s.view(id)), s.phase).not.toContain(NOTE); };

  it('are seen only by the speaker until a question uses them, and nobody hears that they exist', () => {
    const { s, speaker } = withNote();
    expect(s.view(speaker).notes).toEqual([{ id: expect.any(Number), text: NOTE }]);
    for (const id of others(s, speaker)) expect(s.view(id).notes).toEqual([]);
    unseen(s, speaker);
    s.quit();
    unseen(s, speaker);
    s.onward();
    expect(s.phase).toBe('bonus');
    const b = s.view(others(s, speaker)[0]!).bonus!;
    expect(b.question).toContain(NOTE);
    expect(s.expired(s.state.lastActivity + 2 * 3_600_000), 'still somebody\'s words').toBe(true);
    expect(b.yours).toBeUndefined();
    expect(s.view(speaker).bonus!.yours).toBe(true);
    // Everyone is asked, or the one person who wasn't would be the answer.
    expect(b.options).toHaveLength(4);
    for (const p of s.state.players) s.do(p.id, { type: 'bonus.pick', step: s.step, player: speaker });
    expect(s.view('p0').bonus!.answer).toEqual([speaker]);
    s.do(s.host, { type: 'night.next', step: s.step });
    expect(JSON.stringify(s.state)).not.toContain(NOTE);
  });
  it('never name their speaker by vanishing when somebody leaves', () => {
    for (const whose of ['speaker', 'other']) {
      const { s, speaker } = withNote();
      s.quit(); s.onward();
      s.do(whose === 'speaker' ? speaker : others(s, speaker)[0]!, { type: 'leave' });
      expect(s.phase, whose).toBe('bridge');
    }
  });
  it('can be taken back at any time, even while the question is on screen', () => {
    const { s, speaker } = withNote();
    const { id } = s.view(speaker).notes[0]!;
    expect(s.do(others(s, speaker)[0]!, { type: 'note.forget', note: id })).toBe('invalid');
    expect(s.do(speaker, { type: 'note.forget', note: id })).toBeUndefined();
    expect(JSON.stringify(s.state)).not.toContain(NOTE);

    const t = withNote();
    t.s.quit(); t.s.onward();
    expect(t.s.phase).toBe('bonus');
    expect(t.s.do(t.speaker, { type: 'note.forget', note: t.s.view(t.speaker).notes[0]!.id })).toBeUndefined();
    expect(t.s.phase).toBe('bridge');
    expect(JSON.stringify(t.s.state)).not.toContain(NOTE);
  });
  it('go when the speaker leaves, when the night ends, and two hours after everyone walks away', () => {
    const a = withNote();
    a.s.do(a.speaker, { type: 'leave' });
    expect(JSON.stringify(a.s.state)).not.toContain(NOTE);

    const b = withNote();
    b.s.quit(); b.s.onward();
    b.s.wait(600_000);
    const c = withNote();
    c.s.quit();
    c.s.do(c.s.host, { type: 'night.end', step: c.s.step });
    expect(c.s.phase).toBe('recap');
    for (const x of [b.s, c.s]) expect(JSON.stringify(x.state)).not.toContain(NOTE);
    for (const p of c.s.state.players) expect(JSON.stringify(c.s.view(p.id))).not.toContain(NOTE);

    // The next game does not put the clock back to 24 hours.
    const d = new Night(4);
    d.lineup('deep', 'charades', 'crackit');
    d.begin();
    d.do('p0', { type: 'start' });
    d.deepKeeping(); d.deepKeeping(`${NOTE} 2`); d.deepKeeping(`${NOTE} 3`); d.quit();
    d.onward(); d.wait(600_000);
    d.do(d.host, { type: 'start' });
    expect(d.state.notes!.length).toBeGreaterThan(0);
    expect(d.expired(d.state.lastActivity + 2 * 3_600_000)).toBe(true);
  });
  it('are not taken outside a night, or with only two people, where who said it is no question', () => {
    const one = new Sim(3);
    one.do('p0', { type: 'set', game: 'deep' });
    one.do('p0', { type: 'start' });
    const sp = one.view('p0').deep!.spotlight;
    expect(one.view(sp).deep!.canKeep).toBeUndefined();
    one.do(sp, { type: 'deep.answer', step: one.state.step!, card: one.view(sp).deep!.card! });
    one.do(sp, { type: 'deep.done', step: one.state.step!, keep: NOTE });
    expect(JSON.stringify(one.state)).not.toContain(NOTE);
    const two = new Night(2, 'couple');
    two.lineup('deep', 'charades');
    two.begin();
    two.do('p0', { type: 'start' });
    two.deepKeeping();
    expect(JSON.stringify(two.state)).not.toContain(NOTE);
  });
});

describe('the recap', () => {
  it('has the pair in sync, the best charades run and the puzzles, and nothing from Deep', () => {
    const s = new Night(4);
    s.lineup('sameish', 'charades', 'crackit', 'deep');
    s.begin();
    s.do('p0', { type: 'start' });
    for (let r = 0; r < 4; r++) { s.playToReveal((id) => (['p0', 'p1'].includes(id) ? 'tea' : `own ${id}`)); s.next(); s.wait(5000); }
    s.onward();
    s.do('p0', { type: 'start' });
    const up = s.view('p0').charades!.performer;
    s.do(up, { type: 'charades.begin', step: s.step });
    s.wait(3000);
    for (let i = 0; i < 3; i++) s.do(up, { type: 'charades.mark', step: s.step, card: i, got: true });
    s.quit(); s.onward(); s.wait(600_000);
    s.do('p0', { type: 'start' });
    s.wait(3000);
    const { puzzle } = s.state.crack!;
    puzzle.solution.forEach((x, slot) => s.do('p0', { type: 'crack.move', step: s.step, thing: puzzle.things[x]!, to: slot }));
    for (const id of ['p0', 'p1', 'p2', 'p3']) s.do(id, { type: 'crack.ready', step: s.step, board: s.view(id).crack!.version, on: true });
    expect(s.phase).toBe('cracked');
    s.quit(); s.onward(); s.wait(600_000);
    s.do('p0', { type: 'start' });
    const speaker = s.deepKeeping();
    const question = s.view(s.view('p0').deep!.spotlight).deep!.question!;
    s.quit();
    s.do(speaker, { type: 'leave' });
    s.onward(); s.wait(600_000);
    expect(s.phase).toBe('recap');
    const { items } = s.view(s.host).recap!;
    expect(items.map((i) => i.title)).toEqual(['Most in sync', 'Best charades run', 'Crack It']);
    expect(items[0]!.who.map((w) => w.name).sort()).toEqual(['P0', 'P1']);
    expect(items[1]!.text).toBe('3 words in one turn');
    expect(items[2]!.text).toBe('1 of 3 cracked');
    const raw = JSON.stringify(s.view(s.host));
    for (const secret of [NOTE, question]) expect(raw).not.toContain(secret);
    expect(raw).not.toMatch(/pass(ed)?"/i);
  });
});
