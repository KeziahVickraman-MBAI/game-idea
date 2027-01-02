import { describe, expect, it } from 'vitest';
import { CONTENT, type Question } from '../../src/shared/prompts';
import { Sim } from './sim';

const Q = 'zqquestion';
const GUESS = 'zqguess';
const questions = (each = 30): Question[] => ([1, 2, 3] as const).flatMap((level) => Array.from({ length: each }, (_, i) => ({ id: `q${level}-${i}`, level, text: `${Q} L${level} ${i}?` })));

class Deep extends Sim {
  constructor(players: number, group: 'new' | 'friends' | 'close' | 'couple' | 'family' | 'coworkers' = 'close', rounds: 1 | 2 | 3 = 3, bank = questions()) {
    super(players);
    this.bank = { ...CONTENT, deep: bank };
    expect(this.do('p0', { type: 'set', game: 'deep', group, rounds })).toBeUndefined();
    expect(this.do('p0', { type: 'start' })).toBeUndefined();
  }
  get step() { return this.state.step!; }
  get ids() { return this.state.players.filter((p) => !p.left).map((p) => p.id); }
  seen(id = this.ids[0]!) { return this.view(id).deep!; }
  get speaker() { return this.seen().spotlight; }
  get others() { return this.ids.filter((id) => id !== this.speaker); }
  get card() { return this.seen(this.speaker).card!; }
  choose(what: 'answer' | 'swap' | 'pass', id = this.speaker, card = this.card) { return this.do(id, { type: `deep.${what}`, step: this.step, card }); }
  done(keep?: string) { return this.do(this.speaker, { type: 'deep.done', step: this.step, ...(keep ? { keep } : {}) }); }
  guessAll() { for (const id of this.others) this.do(id, { type: 'deep.guess', step: this.step, text: `${GUESS} ${id}` }); }
  /** One whole turn, answering. */
  turn() {
    this.choose('answer');
    if (this.phase === 'deepGuess') this.guessAll();
    expect(this.phase).toBe('deepTalk');
    if (this.seen().guessing) this.do(this.speaker, { type: 'deep.show', step: this.step });
    expect(this.done()).toBeUndefined();
  }
  lap() { for (let i = this.ids.length; i > 0; i--) this.turn(); }
  vote(id: string, yes: boolean) { return this.do(id, { type: 'deep.vote', step: this.step, yes }); }
}
const PHASES_WITH_QUESTION = ['deepGuess', 'deepTalk', 'deepShow'];

describe('deep', () => {
  it('has no clock: nothing moves until someone taps', () => {
    const s = new Deep(3);
    for (const go of [() => {}, () => s.choose('answer'), () => s.guessAll(), () => s.do(s.speaker, { type: 'deep.show', step: s.step })]) {
      go();
      const { phase } = s;
      expect(s.state.endsAt).toBeNull();
      s.wait(3_600_000);
      expect(s.phase).toBe(phase);
    }
  });
  it.each([2, 3, 8])('gives each of %i people one turn per round, then ends with no scores', (n) => {
    const s = new Deep(n, 'new', 2);
    for (let r = 0; r < 2; r++) {
      const went = new Set<string>();
      for (let i = 0; i < n; i++) { went.add(s.speaker); s.turn(); }
      expect(went.size).toBe(n);
    }
    expect(s.phase).toBe('final');
    expect(s.view('p0').players.every((p) => p.score === 0)).toBe(true);
    expect(s.state.deep).toBeUndefined();
  });
  it('shows a question to the spotlight alone until they choose to answer', () => {
    const s = new Deep(4);
    expect(s.seen(s.speaker).question).toContain(Q);
    for (const id of s.others) {
      expect(JSON.stringify(s.view(id))).not.toContain(Q);
      expect(s.seen(id).card).toBeUndefined();
    }
    s.choose('answer');
    for (const id of s.ids) expect(s.seen(id).question).toContain(Q);
  });
  it('tells nobody that a question was swapped or passed, and keeps no record of it', () => {
    const s = new Deep(3);
    const other = s.others[0]!;
    const before = JSON.stringify({ ...s.view(other), now: 0 });
    s.choose('swap');
    expect(JSON.stringify({ ...s.view(other), now: 0 })).toBe(before);
    const first = s.speaker;
    const metrics = [...s.metrics];
    expect(s.choose('pass')).toBeUndefined();
    expect(s.speaker).not.toBe(first);
    expect(s.metrics).toEqual(metrics);
    for (const id of s.ids) expect(JSON.stringify(s.view(id))).not.toMatch(/pass|swap/i);
    expect(JSON.stringify(s.state.deep)).not.toMatch(/pass|swap/i);
  });
  it('swaps for a new question each time, and a double tap swaps once', () => {
    const s = new Deep(2);
    const seen = new Set([s.seen(s.speaker).question]);
    const { card } = s;
    s.choose('swap');
    expect(s.choose('swap', s.speaker, card)).toBe('stale');
    seen.add(s.seen(s.speaker).question);
    s.choose('swap');
    seen.add(s.seen(s.speaker).question);
    expect(seen.size).toBe(3);
  });
  it('lets nobody else act for the spotlight', () => {
    const s = new Deep(3);
    for (const what of ['answer', 'swap', 'pass'] as const) expect(s.choose(what, s.others[0], 0)).toBe('notYours');
    s.choose('answer');
    expect(s.do(s.speaker, { type: 'deep.guess', step: s.step, text: 'me' })).toBe('notYours');
    s.guessAll();
    expect(s.do(s.others[0]!, { type: 'deep.done', step: s.step })).toBe('notYours');
  });
  it('repeats the oldest question, rather than stopping, when approved ones run out', () => {
    const s = new Deep(4, 'new', 2, questions(3));
    s.lap();
    s.lap();
    expect(s.phase).toBe('final');
  });
});

describe('deep guesses', () => {
  it.each([['friends', true], ['close', true], ['couple', true], ['new', false], ['coworkers', false], ['family', false]] as const)('with %s are %s', (group, on) => {
    const s = new Deep(3, group);
    s.choose('answer');
    expect(s.phase).toBe(on ? 'deepGuess' : 'deepTalk');
  });
  it('are seen only by their writer until the speaker shows them, then deleted when the turn ends', () => {
    const s = new Deep(3);
    s.choose('answer');
    const [x, y] = s.others as [string, string];
    s.do(x, { type: 'deep.guess', step: s.step, text: `${GUESS} ${x}` });
    expect(s.seen(x).yourGuess).toBe(`${GUESS} ${x}`);
    for (const id of [y, s.speaker]) expect(JSON.stringify(s.view(id))).not.toContain(GUESS);
    expect(s.seen(y).guessed).toEqual([x]);
    s.do(y, { type: 'deep.guess', step: s.step, text: `${GUESS} ${y}` });
    expect(s.phase).toBe('deepTalk');
    expect(JSON.stringify(s.view(s.speaker))).not.toContain(GUESS);
    s.do(s.speaker, { type: 'deep.show', step: s.step });
    expect(s.seen(x).guesses).toHaveLength(2);
    s.done();
    expect(JSON.stringify(s.state)).not.toContain(GUESS);
  });
  it('never hold up a speaker who wants to start', () => {
    const s = new Deep(4);
    s.choose('answer');
    expect(s.do(s.others[0]!, { type: 'deep.talk', step: s.step })).toBe('notYours');
    expect(s.do(s.speaker, { type: 'deep.talk', step: s.step })).toBeUndefined();
    expect(s.phase).toBe('deepTalk');
    // Nobody guessed, so there is nothing to show.
    expect(s.seen().guessing).toBe(false);
    expect(s.done()).toBeUndefined();
  });
  it('do not wait for a phone that is asleep', () => {
    const s = new Deep(3);
    s.choose('answer');
    const [x, y] = s.others as [string, string];
    s.drop(x);
    s.do(y, { type: 'deep.guess', step: s.step, text: 'tea' });
    s.wait(5000);
    expect(s.phase).toBe('deepTalk');
  });
  it('are gone if the host ends the game halfway, and the room does not keep them overnight', () => {
    const s = new Deep(3);
    s.choose('answer');
    s.do(s.others[0]!, { type: 'deep.guess', step: s.step, text: GUESS });
    const end = s.state.lastActivity;
    expect(s.expired(end + 2 * 3_600_000 - 1)).toBe(false);
    expect(s.expired(end + 2 * 3_600_000)).toBe(true);
    const t = new Deep(3);
    t.choose('answer');
    t.do(t.others[0]!, { type: 'deep.guess', step: t.step, text: GUESS });
    t.do('p0', { type: 'stop' });
    expect(JSON.stringify(t.state)).not.toContain(GUESS);
  });
});

describe('deep levels', () => {
  it.each([['new', 1], ['friends', 2], ['close', 3], ['couple', 3], ['family', 1], ['coworkers', 1]] as const)('start at 1 and never pass %s\'s limit of %i', (group, cap) => {
    const s = new Deep(2, group, 3);
    const levels: number[] = [];
    for (let r = 0; r < 3; r++) {
      levels.push(s.seen().level);
      expect(s.seen(s.speaker).question).toContain(`L${s.seen().level}`);
      s.lap();
      if (s.phase === 'deepVote') { s.vote('p0', true); s.vote('p1', true); s.wait(4000); }
    }
    expect(Math.max(...levels)).toBe(cap);
    expect(levels[0]).toBe(1);
  });
  it('move up only when everyone says yes', () => {
    const s = new Deep(3);
    s.lap();
    for (const id of s.ids) s.vote(id, true);
    expect(s.phase).toBe('deepLevel');
    expect(s.seen().moved).toBe(true);
    s.wait(4000);
    expect(s.seen().level).toBe(2);
  });
  it('stay put on one no, decide only when everyone is in, and look the same whoever it was', () => {
    const shots = new Set<string>();
    for (const no of [[0], [1], [2], [0, 1], [0, 1, 2]]) {
      const s = new Deep(3);
      s.lap();
      for (const [i, id] of s.ids.entries()) {
        expect(s.phase, 'never decided early').toBe('deepVote');
        s.vote(id, !no.includes(i));
        // Your own vote, and that others are in. Nothing else.
        for (const other of s.ids.filter((x) => x !== id)) if (s.phase === 'deepVote') expect(JSON.stringify(s.view(other))).not.toMatch(/"votes"/);
      }
      expect(s.phase).toBe('deepLevel');
      expect(s.seen().moved).toBe(false);
      expect(JSON.stringify(s.state)).not.toContain('votes');
      shots.add(JSON.stringify({ ...s.view('p0'), now: 0, startedAt: 0, endsAt: 0, step: 0 }));
    }
    expect(shots.size).toBe(1);
  });
  it('let a vote change until the last one is in, and show each person only their own', () => {
    const s = new Deep(2);
    s.lap();
    s.vote('p0', false);
    expect(s.seen('p0').yourVote).toBe(false);
    expect(s.seen('p1').yourVote).toBeUndefined();
    // A number, so that if one person never taps, nobody is named for it.
    expect(s.seen('p1').voted).toBe(1);
    s.vote('p0', true);
    s.vote('p1', true);
    expect(s.seen().moved).toBe(true);
  });
  it('count a phone that stays away as not yet, without waiting for ever', () => {
    const s = new Deep(3);
    s.lap();
    s.vote('p0', true); s.vote('p1', true);
    s.drop('p2');
    expect(s.phase).toBe('deepVote');
    s.wait(10_000);
    expect(s.phase).toBe('deepLevel');
    expect(s.seen().moved).toBe(false);
  });
  it('do not count a yes from someone who has since gone, and go back to 1 for a new face', () => {
    const s = new Deep(2);
    s.lap();
    s.vote('p0', true); s.vote('p1', true);
    s.wait(4000);
    expect(s.seen().level).toBe(2);
    s.join('p2');
    expect(s.seen().level).toBe(1);
    expect(s.seen().fresh).toBe(true);
    expect(s.seen(s.speaker).question).toContain('L1');
  });
});

describe('deep when people come and go', () => {
  it('lets anyone move on when the speaker is the host and is not looking', () => {
    const s = new Deep(3);
    while (s.speaker !== 'p0') s.turn();
    const skip = () => s.do('p1', { type: 'deep.skip', step: s.step });
    expect(skip(), 'not straight away').toBe('invalid');
    s.wait(3_600_000);
    expect(skip()).toBeUndefined();
    expect(s.phase === 'deepAsk' ? s.speaker : '').not.toBe('p0');
  });
  it('does not cut the host off while they are talking, or the moment their phone drops', () => {
    const s = new Deep(3);
    while (s.speaker !== 'p0') s.turn();
    s.choose('answer');
    const skip = () => s.do('p1', { type: 'deep.skip', step: s.step });
    expect(s.phase).toBe('deepGuess');
    s.wait(120_000);
    expect(skip(), 'a slow guess is not the host’s fault').toBe('invalid');
    s.guessAll();
    expect(s.phase).toBe('deepTalk');
    s.wait(120_000);
    expect(skip()).toBe('invalid');
    s.drop('p0');
    expect(skip()).toBe('invalid');
    s.connect('p0');
    s.wait(181_000);
    expect(skip()).toBeUndefined();
  });
  it('leaves only the host to move on from anyone else', () => {
    const s = new Deep(3);
    while (s.speaker !== 'p1') s.turn();
    s.wait(3_600_000);
    expect(s.do('p2', { type: 'deep.skip', step: s.step })).toBe('notHost');
  });
  it('keeps the right level on a question already being answered when someone joins', () => {
    const s = new Deep(2);
    s.lap();
    s.vote('p0', true); s.vote('p1', true);
    s.wait(4000);
    s.choose('answer');
    expect(s.seen()).toMatchObject({ level: 2 });
    expect(s.seen().question).toContain('L2');
    s.join('p2');
    expect(s.seen().level).toBe(2);
    expect(s.seen().fresh).toBeUndefined();
    if (s.phase === 'deepGuess') s.do(s.speaker, { type: 'deep.talk', step: s.step });
    s.done();
    expect(s.seen().level).toBe(1);
    expect(s.seen().fresh, 'said once it matters').toBe(true);
    expect(s.seen(s.speaker).question).toContain('L1');
  });
  it('does not deal someone who just left into the next round', () => {
    for (const who of ['spotlight', 'waiting']) {
      const s = new Deep(3, 'new', 2);
      s.turn(); s.turn();
      const gone = who === 'spotlight' ? s.speaker : s.others[0]!;
      s.do(gone, { type: 'leave' });
      if (who === 'waiting') s.turn();
      expect(s.seen().round).toBe(2);
      expect(s.state.deep!.order).toHaveLength(2);
      expect(s.state.deep!.order).not.toContain(gone);
    }
  });
  it('moves the spotlight on when the speaker leaves', () => {
    const s = new Deep(3);
    const first = s.speaker;
    s.choose('answer');
    s.do(first, { type: 'leave' });
    expect(s.phase).toBe('deepAsk');
    expect(s.speaker).not.toBe(first);
  });
  it('keeps the spotlight through a locked phone, and lets the host carry on', () => {
    const s = new Deep(3);
    if (s.speaker === 'p0') s.choose('pass');
    const first = s.speaker;
    s.choose('answer');
    s.guessAll();
    expect(s.do('p0', { type: 'deep.skip', step: s.step })).toBe('invalid');
    s.drop(first);
    s.wait(600_000);
    expect(s.state.paused).toBeNull();
    expect(s.seen('p0').spotlight).toBe(first);
    expect(s.do('p0', { type: 'deep.skip', step: s.step })).toBeUndefined();
    expect(s.phase).toBe('deepAsk');
  });
  it('ends when one person is left', () => {
    const s = new Deep(2);
    s.do('p1', { type: 'leave' });
    expect(s.phase).toBe('final');
  });
  it('shows no question early to anyone, in any phase, whoever is in the spotlight', () => {
    const s = new Deep(4);
    for (let t = 0; t < 4; t++) {
      const question = s.seen(s.speaker).question!;
      for (const id of s.others) expect(JSON.stringify(s.view(id))).not.toContain(question);
      s.choose('answer');
      expect(PHASES_WITH_QUESTION).toContain(s.phase);
      s.guessAll();
      s.done();
      if (s.phase !== 'deepAsk') break;
      for (const id of s.ids) expect(JSON.stringify(s.view(id))).not.toContain(question);
    }
  });
  it('lets the host move on without someone who is here but not looking, after a long wait', () => {
    const s = new Deep(3);
    while (s.speaker === 'p0') s.choose('pass');
    const { speaker } = s;
    const skip = () => s.do('p0', { type: 'deep.skip', step: s.step });
    s.wait(50_000);
    expect(skip()).toBe('invalid');
    s.wait(11_000);
    expect(skip()).toBeUndefined();
    expect(s.speaker).not.toBe(speaker);
  });
  it('never waits for ever on a vote, and silence is a no', () => {
    const s = new Deep(3);
    s.lap();
    s.vote('p0', true); s.vote('p1', true);
    s.wait(40_000);
    expect(s.phase).toBe('deepVote');
    s.wait(25_000);
    expect(s.phase).not.toBe('deepVote');
    expect(s.seen().level).toBe(1);
  });
});
