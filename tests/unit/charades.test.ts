import { describe, expect, it } from 'vitest';
import { PACKS } from '../../src/shared/games/catalogue';
import { CONTENT } from '../../src/shared/prompts';
import { Sim } from './sim';

const SECRET = 'zqword';
const words = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `t${i}`, pack: PACKS[i % PACKS.length]!.id, text: `${SECRET} ${i}` }));

class Act extends Sim {
  constructor(players: number, options: object = {}, pool = 200) {
    super(players);
    this.bank = { ...CONTENT, charades: words(pool) };
    expect(this.do('p0', { type: 'set', game: 'charades', ...options })).toBeUndefined();
    expect(this.do('p0', { type: 'start' })).toBeUndefined();
  }
  get step() { return this.state.step!; }
  get c() { return this.view('p0').charades!; }
  seen(id: string) { return this.view(id).charades!; }
  begin() {
    const { performer } = this.c;
    expect(this.do(performer, { type: 'charades.begin', step: this.step })).toBeUndefined();
    this.wait(3000);
    expect(this.phase).toBe('acting');
    return performer;
  }
  mark(got: boolean, by = this.c.performer) {
    return this.do(by, { type: 'charades.mark', step: this.step, card: this.seen(this.c.performer).card!, got });
  }
  playTurn(got = 2) {
    const performer = this.begin();
    for (let i = 0; i < got; i++) this.mark(true);
    this.wait(46_000);
    expect(this.phase).toBe('turnOver');
    return performer;
  }
  override next() { return this.do('p0', { type: 'charades.next', step: this.step }); }
}

describe('charades', () => {
  it('needs two people, and no more than that', () => {
    const s = new Sim(1);
    s.do('p0', { type: 'set', game: 'charades' });
    expect(s.do('p0', { type: 'start' })).toBe('needPlayers');
    expect(s.do('p0', { type: 'start', anyway: true })).toBe('needPlayers');
    s.join('p1');
    expect(s.do('p0', { type: 'start' })).toBeUndefined();
    expect(s.phase).toBe('ready');
  });
  it.each([2, 3, 5, 8])('gives each of %i people one turn, then ends with everyone\'s best', (n) => {
    const s = new Act(n);
    const went: string[] = [];
    for (let i = 0; i < n; i++) {
      expect(s.c).toMatchObject({ turn: i + 1, total: n, target: n * 3 });
      went.push(s.playTurn(i === 0 ? 4 : 1));
      s.next();
    }
    expect(new Set(went).size).toBe(n);
    expect(s.phase).toBe('final');
    expect(s.c.score).toBe(4 + n - 1);
    expect(s.c.turns![0]).toMatchObject({ player: went[0], got: 4 });
  });
  it('lasts 45 seconds after a countdown, and takes a tap up to a second late', () => {
    const s = new Act(2);
    s.begin();
    expect(s.state.endsAt! - s.now).toBe(45_000);
    s.wait(45_900);
    expect(s.mark(true)).toBeUndefined();
    s.wait(100);
    expect(s.phase).toBe('turnOver');
    expect(s.c.score).toBe(1);
  });
  it.each(['act', 'headsup'] as const)('in %s, shows the word only on the phone that needs it, and only during the turn', (style) => {
    const s = new Act(3, { style });
    for (let t = 0; t < 3; t++) {
      const { performer } = s.c;
      const others = ['p0', 'p1', 'p2'].filter((id) => id !== performer);
      const hidden = (ids: string[], when: string) => { for (const id of ids) expect(JSON.stringify(s.view(id)), when).not.toContain(SECRET); };
      hidden([...others, performer], 'ready');
      s.do(performer, { type: 'charades.begin', step: s.step });
      expect(s.phase).toBe('countdown');
      hidden([...others, performer], 'countdown');
      s.wait(3000);
      expect(s.seen(performer).word).toContain(SECRET);
      hidden(others, 'acting');
      s.mark(true);
      s.mark(false);
      // Not even words already played, until the turn is over.
      expect(JSON.stringify(s.view(performer)).split(SECRET)).toHaveLength(2);
      hidden(others, 'after two');
      s.wait(46_000);
      expect(s.seen(others[0]!).words).toHaveLength(3);
      expect(s.seen(others[0]!).words!.map((w) => w.got)).toEqual([true, false, false]);
      s.next();
    }
  });
  it('lets only the performer mark words, and counts a double tap once', () => {
    const s = new Act(3);
    const performer = s.begin();
    const other = ['p0', 'p1', 'p2'].find((id) => id !== performer)!;
    expect(s.mark(true, other)).toBe('notYours');
    const card = s.seen(performer).card!;
    const tap = { type: 'charades.mark', step: s.step, card, got: true } as const;
    expect(s.do(performer, tap)).toBeUndefined();
    expect(s.do(performer, tap)).toBe('stale');
    expect(s.c.score).toBe(1);
  });
  it('refuses a tap meant for an earlier phase', () => {
    const s = new Act(2);
    const old = s.step;
    s.playTurn();
    s.next();
    expect(s.do(s.c.performer, { type: 'charades.begin', step: old })).toBe('stale');
  });
  it('lets a wrong tap be put right once the words are shown', () => {
    const s = new Act(3);
    const performer = s.playTurn(2);
    expect(s.do(performer, { type: 'charades.fix', step: s.step, card: 0, got: false })).toBeUndefined();
    expect(s.c.score).toBe(1);
    const nobody = ['p1', 'p2'].find((id) => id !== performer)!;
    expect(s.do(nobody, { type: 'charades.fix', step: s.step, card: 0, got: true })).toBe('notYours');
  });
  it('never repeats a word while there are new ones, across turns and games', () => {
    const s = new Act(3, {}, 30);
    const seen: string[] = [];
    for (let t = 0; t < 6; t++) {
      if (s.phase === 'final') s.do('p0', { type: 'start' });
      s.playTurn(4);
      seen.push(...s.c.words!.map((w) => w.text));
      s.next();
    }
    expect(new Set(seen).size).toBe(30);
  });
  it('comes back to the oldest words when they run out, and never twice in one turn', () => {
    const s = new Act(2, {}, 6);
    s.begin();
    for (let i = 0; i < 6; i++) expect(s.phase === 'acting' ? s.mark(true) : undefined).toBeUndefined();
    // Nothing new is left for this turn, so it ends rather than repeat itself.
    expect(s.phase).toBe('turnOver');
    expect(new Set(s.c.words!.map((w) => w.text)).size).toBe(6);
    s.next();
    s.playTurn(1);
    expect(s.c.words).toHaveLength(2);
  });
  it('plays from one pack when asked', () => {
    const s = new Act(2, { pack: 'animals' });
    s.playTurn(5);
    const animals = s.bank.charades.filter((w) => w.pack === 'animals').map((w) => w.text);
    for (const w of s.c.words!) expect(animals).toContain(w.text);
  });
});

describe('charades teams', () => {
  it('are refused under four players and split evenly from four', () => {
    expect(new Act(3, { teams: true }).c.teams).toBeUndefined();
    for (const n of [4, 5, 8]) {
      const { teams } = new Act(n, { teams: true }).c;
      expect(Math.abs(teams![0]!.players.length - teams![1]!.players.length)).toBeLessThanOrEqual(1);
      expect(teams!.flatMap((t) => t.players).sort()).toHaveLength(n);
    }
  });
  it('take turns, keep their own scores, and compare words per turn when sizes differ', () => {
    const s = new Act(5, { teams: true });
    const order: number[] = [];
    const teamOf = (id: string) => s.c.teams!.findIndex((t) => t.players.includes(id));
    for (let i = 0; i < 5; i++) {
      const team = teamOf(s.c.performer);
      order.push(team);
      // The bigger team gets 3 words in all over 3 turns, the smaller 4 over 2.
      s.playTurn(s.c.teams![team]!.players.length === 3 ? 1 : 2);
      s.next();
    }
    expect(order).toEqual([0, 1, 0, 1, 0]);
    expect(s.c.teams!.map((t) => t.score)).toEqual([3, 4]);
    expect(s.c.winner).toBe(1);
  });
});

describe('charades when people come and go', () => {
  it('gives a late arrival a turn', () => {
    const s = new Act(2);
    s.join('p2');
    expect(s.c.total).toBe(3);
    const went = [0, 1, 2].map(() => { const p = s.playTurn(); s.next(); return p; });
    expect(went).toContain('p2');
  });
  it('moves on when the performer leaves, and keeps what they scored', () => {
    const s = new Act(3);
    const performer = s.begin();
    s.mark(true);
    s.do(performer, { type: 'leave' });
    expect(s.phase).toBe('turnOver');
    expect(s.view(s.state.hostId!).charades!.score).toBe(1);
  });
  it('keeps going when a guesser\'s phone sleeps, with the clock running', () => {
    const s = new Act(2);
    const performer = s.begin();
    s.drop(performer === 'p0' ? 'p1' : 'p0');
    expect(s.state.paused).toBeNull();
    s.wait(46_000);
    expect(s.phase).toBe('turnOver');
  });
  it('gives the word back after a refresh', () => {
    const s = new Act(3);
    const performer = s.begin();
    const { word } = s.seen(performer);
    s.drop(performer);
    s.connect(performer);
    expect(s.seen(performer).word).toBe(word);
  });
  it('lets someone sit out quietly, and lets the host skip a phone that is away', () => {
    const s = new Act(3);
    const first = s.c.performer;
    const other = ['p1', 'p2'].find((id) => id !== first)!;
    expect(s.do(other, { type: 'charades.skip', step: s.step })).toBe('notYours');
    expect(s.do(first, { type: 'charades.skip', step: s.step })).toBeUndefined();
    expect(s.c).toMatchObject({ turn: 1, total: 2, target: 6 });
    const second = s.c.performer;
    if (second !== 'p0') expect(s.do('p0', { type: 'charades.skip', step: s.step })).toBe('invalid');
    s.drop(second);
    const host = second === 'p0' ? (s.wait(10_000), s.state.hostId!) : 'p0';
    expect(s.do(host, { type: 'charades.skip', step: s.step })).toBeUndefined();
    expect(s.view(host).charades!.performer).not.toBe(second);
  });
  it('lets anyone move on when the performer is the host and is not looking', () => {
    const s = new Act(3);
    while (s.c.performer !== 'p0') { s.playTurn(); s.next(); }
    expect(s.do('p1', { type: 'charades.skip', step: s.step }), 'not straight away').toBe('invalid');
    s.wait(16_000);
    expect(s.do('p1', { type: 'charades.skip', step: s.step })).toBeUndefined();
    expect(s.phase === 'ready' ? s.c.performer : '').not.toBe('p0');
  });
  it('does not let a guest skip the host the moment their phone drops', () => {
    const s = new Act(3);
    while (s.c.performer !== 'p0') { s.playTurn(); s.next(); }
    s.wait(16_000);
    s.drop('p0');
    expect(s.do('p1', { type: 'charades.skip', step: s.step })).toBe('invalid');
    s.wait(11_000);
    expect(s.state.hostId).not.toBe('p0');
    expect(s.do(s.state.hostId!, { type: 'charades.skip', step: s.step })).toBeUndefined();
  });
  it('goes on as one group when a whole side has left', () => {
    const s = new Act(4, { teams: true });
    const mine = s.c.teams!.find((t) => t.players.includes('p0'))!.players;
    for (const id of ['p1', 'p2', 'p3'].filter((x) => !mine.includes(x))) s.do(id, { type: 'leave' });
    expect(s.c.teams).toBeUndefined();
    expect(s.c.total).toBe(2);
    s.playTurn();
    // The same when the last of a side leaves in the middle of their own turn.
    const t = new Act(4, { teams: true });
    const gone = t.c.teams!.find((x) => !x.players.includes('p0'))!.players;
    while (!gone.includes(t.c.performer)) { t.playTurn(); t.next(); }
    const last = t.begin();
    for (const id of [...gone.filter((x) => x !== last), last]) t.do(id, { type: 'leave' });
    expect(t.phase).toBe('turnOver');
    expect(t.c.teams === undefined || t.state.charades!.order.length === 0).toBe(true);
  });
  it('takes someone who leaves off their side, unless they have had their turn', () => {
    const s = new Act(6, { teams: true });
    const first = s.playTurn(3);
    s.next();
    const waiting = ['p5', 'p4', 'p3'].find((id) => id !== first && id !== s.c.performer)!;
    s.do(waiting, { type: 'leave' });
    const host = () => s.view(s.state.hostId!).charades!;
    expect(host().teams!.flatMap((t) => t.players)).not.toContain(waiting);
    const points = host().teams!.map((t) => t.score);
    s.do(first, { type: 'leave' });
    expect(host().teams!.flatMap((t) => t.players)).toContain(first);
    expect(host().teams!.map((t) => t.score)).toEqual(points);
  });
  it('ends when only one person is left', () => {
    const s = new Act(2);
    s.do('p1', { type: 'leave' });
    expect(s.phase).toBe('final');
  });
  it('can be ended by the host at any time, and by nobody else', () => {
    const s = new Act(3);
    s.begin();
    expect(s.do('p1', { type: 'stop' })).toBe('notHost');
    expect(s.do('p0', { type: 'stop' })).toBeUndefined();
    expect(s.phase).toBe('final');
    expect(JSON.stringify(s.view('p1'))).not.toContain('"word"');
  });
  it('keeps words already guessed when the host stops mid-turn, but not an empty turn', () => {
    const some = new Act(3);
    some.begin();
    some.mark(true);
    some.do('p0', { type: 'stop' });
    expect(some.c.turns).toHaveLength(1);
    const none = new Act(3);
    none.begin();
    none.do('p0', { type: 'stop' });
    expect(none.c.turns).toHaveLength(0);
  });
  it('lets the host move on without someone who is here but not looking, after a fair wait', () => {
    const s = new Act(3);
    while (s.c.performer === 'p0') { s.playTurn(); s.next(); }
    const { performer } = s.c;
    const skip = () => s.do('p0', { type: 'charades.skip', step: s.step });
    expect(skip()).toBe('invalid');
    s.wait(16_000);
    expect(s.do(s.state.players.find((p) => p.id !== 'p0' && p.id !== performer)!.id, { type: 'charades.skip', step: s.step })).toBe('notYours');
    expect(skip()).toBeUndefined();
    expect(s.phase === 'ready' ? s.c.performer : '').not.toBe(performer);
  });
});
