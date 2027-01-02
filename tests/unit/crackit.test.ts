import { describe, expect, it } from 'vitest';
import { solutions } from '../../src/shared/games/puzzle';
import { Sim } from './sim';

class Crack extends Sim {
  constructor(players: number, seed = 7) {
    super(players, seed);
    this.do('p0', { type: 'set', game: 'crackit' });
    expect(this.do('p0', { type: 'start' })).toBeUndefined();
    this.toPuzzle();
  }
  get step() { return this.state.step!; }
  get c() { return this.state.crack!; }
  seen(id = this.state.hostId!) { return this.view(id).crack!; }
  get here() { return this.state.players.filter((p) => p.connected && !p.left).map((p) => p.id); }
  toPuzzle() {
    expect(this.phase).toBe('puzzleCard');
    this.wait(3000);
    expect(this.phase).toBe('cracking');
  }
  move(id: string, thing: number, to: number) { return this.do(id, { type: 'crack.move', step: this.step, thing, to }); }
  ready(id: string, on = true, board = this.seen().version) { return this.do(id, { type: 'crack.ready', step: this.step, board, on }); }
  /** Puts the board in order, one move at a time, as a group would. */
  arrange(order = this.c.puzzle!.solution.map((x) => this.c.puzzle!.things[x]!)) {
    order.forEach((thing, slot) => { if (this.seen().board[slot] !== thing) expect(this.move(this.here[slot % this.here.length]!, thing, slot)).toBeUndefined(); });
    expect(this.seen().board).toEqual(order);
  }
  submit() { for (const id of this.here) this.ready(id); }
  wrong() {
    const right = this.c.puzzle!.solution.map((x) => this.c.puzzle!.things[x]!);
    this.arrange([right[1]!, right[0]!, ...right.slice(2)]);
    this.submit();
  }
  override next() { return this.do(this.state.hostId!, { type: 'crack.next', step: this.step }); }
}

describe('crack it', () => {
  it.each([2, 5, 8])('is three harder puzzles for %i people, solved together', (n) => {
    const s = new Crack(n);
    for (const [i, size] of [5, 6, 7].entries()) {
      expect(s.seen()).toMatchObject({ level: i, total: 3, wrong: 0 });
      expect(s.seen().board).toHaveLength(size);
      expect(s.state.endsAt! - s.now).toBe([120_000, 180_000, 240_000][i]);
      s.arrange();
      s.submit();
      expect(s.phase).toBe('cracked');
      expect(s.seen().results[i]).toBe('solved');
      s.next();
      if (i < 2) s.toPuzzle();
    }
    expect(s.phase).toBe('final');
    expect(s.seen().results).toEqual(['solved', 'solved', 'solved']);
  });
  it('shows each person their own clues and never the answer', () => {
    const s = new Crack(4);
    const { puzzle, hands } = s.c;
    expect(Object.values(hands).flat()).toHaveLength(puzzle!.clues.length);
    const all = ['p0', 'p1', 'p2', 'p3'].map((id) => s.seen(id).clues!.map((c) => c.text));
    expect(new Set(all.flat()).size).toBe(all.flat().length);
    for (const id of ['p0', 'p1', 'p2', 'p3']) {
      const raw = JSON.stringify(s.view(id));
      expect(raw).not.toContain('solution');
      expect(raw).not.toContain('hands');
      for (const other of all.filter((_, i) => `p${i}` !== id).flat()) expect(raw).not.toContain(other);
    }
  });
  it('hides everything until the puzzle opens', () => {
    const s = new Sim(3);
    s.do('p0', { type: 'set', game: 'crackit' });
    s.do('p0', { type: 'start' });
    expect(s.view('p0').crack!.clues).toBeUndefined();
    expect(s.view('p0').crack!.board).toEqual([]);
  });
  it('lets anyone move anything, for everyone to see', () => {
    const s = new Crack(3);
    const [first, second] = s.seen().board as [number, number];
    expect(s.move('p2', first, 1)).toBeUndefined();
    expect(s.seen('p1').board.slice(0, 2)).toEqual([second, first]);
    expect(s.seen('p0').moved).toEqual({ by: 'p2', thing: first });
    expect(s.move('p1', 99, 0)).toBe('invalid');
    expect(s.move('p1', first, 7)).toBe('invalid');
  });
  it('submits only when everyone is ready, and a move takes that back', () => {
    const s = new Crack(3);
    s.arrange();
    s.ready('p0'); s.ready('p1');
    expect(s.phase).toBe('cracking');
    expect(s.seen().ready).toEqual(['p0', 'p1']);
    s.ready('p0', false);
    expect(s.seen().ready).toEqual(['p1']);
    s.move('p2', s.seen().board[0]!, 3);
    expect(s.seen().ready).toEqual([]);
  });
  it('refuses "ready" for a board that has changed since', () => {
    const s = new Crack(2);
    const before = s.seen().version;
    s.move('p1', s.seen().board[0]!, 2);
    expect(s.ready('p0', true, before)).toBe('stale');
  });
  it('allows two wrong tries, and the third ends the puzzle', () => {
    const s = new Crack(3);
    s.wrong();
    expect(s.phase).toBe('cracking');
    expect(s.seen()).toMatchObject({ wrong: 1, ready: [] });
    s.ready('p0');
    s.wrong();
    expect(s.seen().wrong).toBe(2);
    s.wrong();
    expect(s.phase).toBe('cracked');
    expect(s.seen().results).toEqual(['wrong']);
    // Now the answer can be shown.
    expect(s.seen().answer).toEqual(s.c.puzzle!.solution.map((x) => s.c.puzzle!.things[x]));
  });
  it('runs out of time, and carries on to the next puzzle', () => {
    const s = new Crack(2);
    s.wait(120_000);
    expect(s.seen().results).toEqual(['time']);
    s.wait(20_000);
    expect(s.phase).toBe('puzzleCard');
  });
});

describe('crack it when people come and go', () => {
  /** What the people still holding clues can work out between them. */
  const solvable = (s: Crack) => {
    const held = new Set(s.here.flatMap((id) => s.c.hands[id] ?? []));
    return solutions(s.c.puzzle!.size, s.c.puzzle!.clues.filter((_, i) => held.has(i)));
  };
  it('shares out the clues of someone who leaves, at once', () => {
    const s = new Crack(4);
    s.do('p2', { type: 'leave' });
    expect(solvable(s)).toBe(1);
    expect(s.c.hands.p2).toBeUndefined();
    s.arrange();
    s.submit();
    expect(s.phase).toBe('cracked');
  });
  it('copies the clues of a phone that stays away, and lets it keep its own', () => {
    const s = new Crack(3);
    const own = s.c.hands.p1!;
    s.drop('p1');
    s.wait(14_000);
    expect(solvable(s)).toBeGreaterThan(1);
    s.wait(1000);
    expect(solvable(s)).toBe(1);
    s.connect('p1');
    expect(s.c.hands.p1).toEqual(own);
    // Going away again changes nothing more.
    const hands = structuredClone(s.c.hands);
    s.drop('p1');
    s.wait(20_000);
    expect(s.c.hands).toEqual(hands);
  });
  it('does not wait for a phone that is away to be ready', () => {
    const s = new Crack(3);
    s.arrange();
    s.ready('p0'); s.ready('p1');
    s.drop('p2');
    expect(s.phase).toBe('cracking');
    s.wait(5000);
    expect(s.phase).toBe('cracked');
  });
  it('lets a late arrival move things, and deals them in next time', () => {
    const s = new Crack(2);
    s.join('p2');
    expect(s.seen('p2').clues).toEqual([]);
    expect(s.move('p2', s.seen().board[0]!, 1)).toBeUndefined();
    s.arrange();
    s.submit();
    s.next();
    s.toPuzzle();
    expect(s.seen('p2').clues!.length).toBeGreaterThan(0);
  });
  it('stops the clock when only one of two is here', () => {
    const s = new Crack(2);
    s.wait(10_000);
    s.drop('p1');
    expect(s.state.paused).not.toBeNull();
    s.wait(300_000);
    s.connect('p1');
    expect(s.state.endsAt! - s.now).toBe(110_000);
  });
  it('lets the host check the row without someone who has wandered off, after a fair wait', () => {
    const s = new Sim(3);
    s.do('p0', { type: 'set', game: 'crackit' });
    s.do('p0', { type: 'start' });
    s.wait(4000);
    expect(s.phase).toBe('cracking');
    const step = s.state.step!;
    const board = () => s.view('p0').crack!.version;
    const check = (by = 'p0') => s.do(by, { type: 'crack.check', step, board: board() });
    expect(check()).toBe('invalid');
    s.do('p0', { type: 'crack.ready', step, board: board(), on: true });
    s.do('p1', { type: 'crack.ready', step, board: board(), on: true });
    expect(check()).toBe('invalid');
    s.wait(16_000);
    expect(check('p1')).toBe('notHost');
    expect(check()).toBeUndefined();
    // A tap too many is for a board that has already been checked.
    expect(s.state.crack!.wrong + s.state.crack!.results.length).toBe(1);
    expect(s.state.crack!.ready).toEqual([]);
    // One person alone is not "everyone but one".
    if (s.phase === 'cracking') {
      s.do('p0', { type: 'crack.ready', step, board: board(), on: true });
      s.wait(16_000);
      expect(check()).toBe('invalid');
    }
  });
  it('lets someone who is ready check it when the host is the one holding things up', () => {
    const s = new Crack(3);
    s.ready('p1'); s.ready('p2');
    const check = () => s.do('p1', { type: 'crack.check', step: s.step, board: s.seen('p1').version });
    expect(check()).toBe('invalid');
    s.wait(16_000);
    expect(check()).toBeUndefined();
    expect(s.c.wrong + s.c.results.length).toBe(1);
  });
  it('never lets one person use up the tries without the host', () => {
    for (const n of [2, 4]) {
      const s = new Crack(n);
      s.ready('p1');
      if (n === 4) s.ready('p2');
      s.wait(16_000);
      expect(s.do('p1', { type: 'crack.check', step: s.step, board: s.seen('p1').version })).toBe('notHost');
    }
  });
  it('forgets who moved what once an order has been tried', () => {
    const s = new Crack(3);
    s.wrong();
    expect(s.phase).toBe('cracking');
    expect(s.c.wrong).toBe(1);
    expect(s.seen().moved ?? null).toBeNull();
  });
  it('keeps every clue in reach however often phones nap', () => {
    const s = new Sim(4);
    s.do('p0', { type: 'set', game: 'crackit' });
    s.do('p0', { type: 'start' });
    s.wait(4000);
    const awake = () => new Set(s.state.players.filter((p) => p.connected).flatMap((p) => s.state.crack!.hands[p.id]!)).size;
    const nap = (id: string) => { s.drop(id); s.wait(16_000); expect(awake(), id).toBe(s.state.crack!.puzzle.clues.length); };
    nap('p1'); s.connect('p1'); nap('p2'); nap('p3'); s.connect('p3'); nap('p1');
  });
  it('gives time to read out a leaver\'s clues before anything is checked', () => {
    const s = new Sim(4);
    s.do('p0', { type: 'set', game: 'crackit' });
    s.do('p0', { type: 'start' });
    s.wait(4000);
    for (const id of ['p0', 'p1', 'p2']) s.do(id, { type: 'crack.ready', step: s.state.step!, board: s.view(id).crack!.version, on: true });
    s.do('p3', { type: 'leave' });
    expect(s.phase).toBe('cracking');
    expect(s.state.crack).toMatchObject({ wrong: 0, ready: [] });
  });
});
