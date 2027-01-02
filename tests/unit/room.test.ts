import { describe, expect, it } from 'vitest';
import { botAnswer } from '../../src/shared/bots';
import { BANK } from '../../src/shared/prompts';
import { revealLength } from '../../src/shared/reveal';
import { DURATIONS, expired, nextWake, ROUND_MODES } from '../../src/shared/room';
import { Sim } from './sim';

describe('lobby', () => {
  it('makes the first player host and needs 3 to start', () => {
    const s = new Sim(2);
    expect(s.state.hostId).toBe('p0');
    expect(s.do('p0', { type: 'start' })).toBe('needPlayers');
    s.join('p2');
    expect(s.do('p1', { type: 'start' })).toBe('notHost');
    expect(s.do('p0', { type: 'start' })).toBeUndefined();
    expect(s.phase).toBe('modeCard');
  });
  it('numbers duplicate nicknames and refuses a ninth player', () => {
    const s = new Sim();
    for (let i = 0; i < 8; i++) s.join(`p${i}`, 'Ana');
    expect(s.state.players.map((p) => p.name).slice(0, 3)).toEqual(['Ana', 'Ana 2', 'Ana 3']);
    expect(s.join('p8')).toBe('full');
    expect(s.state.players).toHaveLength(8);
  });
  it('frees a code nobody used after 30 minutes, and a used room 24 hours after the last thing anyone did', () => {
    const empty = new Sim();
    expect(expired(empty.state, empty.state.lastActivity + 30 * 60_000 - 1, DURATIONS)).toBe(false);
    expect(expired(empty.state, empty.state.lastActivity + 30 * 60_000, DURATIONS)).toBe(true);
    const s = new Sim(3);
    const used = s.state.lastActivity;
    s.wait(3_600_000);
    s.drop('p1');
    s.connect('p1'); // a forgotten tab reconnecting is not activity
    expect(s.state.lastActivity).toBe(used);
    expect(expired(s.state, used + 24 * 3_600_000 - 1, DURATIONS)).toBe(false);
    expect(expired(s.state, used + 24 * 3_600_000, DURATIONS)).toBe(true);
  });
  it('refuses an empty nickname', () => expect(new Sim().join('p0', ' \u200B ')).toBe('badName'));
  it('gives a dropped player\'s seat away only when the lobby is full', () => {
    const s = new Sim(8);
    s.drop('p3');
    expect(s.join('p8')).toBeUndefined();
    expect(s.state.players.some((p) => p.id === 'p3')).toBe(false);
  });
  it('lets the host remove someone, and only the host', () => {
    const s = new Sim(3);
    expect(s.do('p1', { type: 'kick', playerId: 'p2' })).toBe('notHost');
    expect(s.do('p0', { type: 'kick', playerId: 'p0' })).toBe('invalid');
    expect(s.do('p0', { type: 'kick', playerId: 'p2' })).toBeUndefined();
    expect(s.state.players.map((p) => p.id)).toEqual(['p0', 'p1']);
  });
  it('passes host on at once when the host leaves on purpose', () => {
    const s = new Sim(3);
    s.do('p0', { type: 'leave' });
    expect(s.state.hostId).toBe('p1');
  });
});

describe('starting anyway with fewer than 3', () => {
  it.each([1, 2])('plays 7 rounds with %i, with no Bluff, and keeps them out of the main counts', (n) => {
    const s = new Sim(n);
    expect(s.do('p0', { type: 'start' })).toBe('needPlayers');
    expect(s.do('p0', { type: 'start', anyway: true })).toBeUndefined();
    for (let r = 0; r < 7; r++) {
      s.playToReveal();
      expect(s.phase).toBe('reveal');
      s.next();
      s.wait(5000);
    }
    expect(s.state.rounds.map((r) => r.mode)).toEqual(['match', 'hide', 'match', 'hide', 'match', 'hide', 'match']);
    expect(s.phase).toBe('final');
    expect(s.view('p0').final!.ranking).toHaveLength(n === 1 ? 4 : n);
    s.do('p0', { type: 'start', anyway: true });
    expect(s.metrics).toEqual(['small_games_started', 'small_games_started']);
  });
  it('is still only for the host', () => {
    expect(new Sim(2).do('p1', { type: 'start', anyway: true })).toBe('notHost');
  });
  it('pauses when one of two drops, and not before', () => {
    const s = new Sim(2);
    s.do('p0', { type: 'start', anyway: true });
    expect(s.state.paused).toBeNull();
    s.drop('p1');
    expect(s.state.paused).not.toBeNull();
    expect(s.view('p0').needs).toBe(2);
    s.connect('p1');
    expect(s.state.paused).toBeNull();
  });
  it('brings Bluff back once three are playing', () => {
    const s = new Sim(2);
    s.do('p0', { type: 'start', anyway: true });
    s.join('p2');
    s.toRound(3);
    expect(s.round.mode).toBe('bluff');
  });
  it('changes nothing with three or more: the next game needs 3 again', () => {
    const s = new Sim(3);
    s.do('p0', { type: 'start', anyway: true });
    expect(s.metrics).toEqual(['games_started']);
    s.drop('p2');
    expect(s.state.paused).not.toBeNull();
  });
});

describe('bots', () => {
  const solo = (seed = 7) => {
    const s = new Sim(1, seed);
    s.do('p0', { type: 'start', anyway: true });
    return s;
  };
  const bots = (s: Sim) => s.state.players.filter((p) => p.bot && !p.left);
  it('join someone playing alone, and nobody else', () => {
    expect(bots(solo()).map((p) => p.name)).toEqual(['Bot Ada', 'Bot Max', 'Bot Zoe']);
    for (const n of [2, 3]) {
      const s = new Sim(n);
      s.do('p0', { type: 'start', anyway: true });
      expect(bots(s)).toEqual([]);
    }
  });
  it('only give answers the prompt knows, and wait for the person', () => {
    const s = solo();
    for (let r = 0; r < 7; r++) {
      s.toAnswering();
      const { prompt, answers } = s.round;
      const known = prompt.accepted ?? Object.values(prompt.aliases!);
      for (const b of bots(s)) expect(known).toContain(answers[b.id]);
      expect(s.phase).toBe('answering');
      expect(JSON.stringify(s.view('p0').round)).not.toContain('"result"');
      s.answer('p0', 'zzz');
      expect(s.phase).toBe('reveal');
      s.next();
      s.wait(5000);
    }
    expect(s.phase).toBe('final');
  });
  it('can be matched, so a lone player scores', () => {
    let points = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const s = solo(seed);
      s.toAnswering();
      s.answer('p0', s.round.answers.bot0!);
      points += s.round.result!.points.p0!;
    }
    expect(points).toBeGreaterThanOrEqual(20 * 33);
  });
  it('have an answer for every Match and Hide prompt', () => {
    for (const p of [...BANK.match, ...BANK.hide]) for (const x of [0, 0.5, 0.999]) expect(botAnswer(p, () => x), p.id).not.toBe('');
  });
  it('never host, and never keep a game going alone', () => {
    const s = solo();
    s.drop('p0');
    expect(s.state.paused).not.toBeNull();
    s.wait(60_000);
    expect(s.state.hostId).toBe('p0');
    s.connect('p0');
    expect(s.state.paused).toBeNull();
    s.do('p0', { type: 'leave' });
    expect(s.state.hostId).toBeNull();
  });
  it('make way for people when the room fills up', () => {
    const s = solo();
    for (let i = 1; i < 8; i++) expect(s.join(`p${i}`)).toBeUndefined();
    expect(bots(s)).toEqual([]);
    expect(s.join('p8')).toBe('full');
  });
  it('sit out Bluff once three people are playing, and are gone from the next game', () => {
    const s = solo();
    s.join('p1');
    s.join('p2');
    s.toRound(3);
    expect(s.round.mode).toBe('bluff');
    expect([...s.round.participants].sort()).toEqual(['p0', 'p1', 'p2']);
    s.toRound(6);
    s.playToReveal();
    s.next();
    s.wait(5000);
    expect(s.start()).toBeUndefined();
    expect(bots(s)).toEqual([]);
    expect(s.metrics.filter((m) => m === 'games_started')).toHaveLength(1);
  });
});

describe('a full game', () => {
  it.each([3, 4, 5, 6, 7, 8])('runs the 7 rounds in order with %i players and doubles the last', (n) => {
    const s = new Sim(n);
    s.start();
    const modes: string[] = [];
    for (let r = 0; r < 7; r++) {
      s.playToReveal();
      expect(s.phase).toBe('reveal');
      modes.push(s.round.mode);
      expect(s.round.double).toBe(r === 6);
      s.next();
      expect(s.phase).toBe('scores');
      s.wait(5000);
    }
    expect(modes).toEqual(['match', 'hide', 'match', 'bluff', 'match', 'hide', 'bluff']);
    expect(ROUND_MODES).toEqual(modes);
    expect(s.phase).toBe('final');
    expect(s.metrics).toEqual(['games_started', 'games_finished', 'rooms_finished']);
    expect(new Set(s.state.rounds.map((r) => r.prompt.id)).size).toBe(7);
    const v = s.view('p0');
    expect(v.final!.ranking).toHaveLength(n);
    for (const e of v.final!.ranking) {
      const sum = s.state.rounds.reduce((t, r) => t + (r.result!.points[e.id] ?? 0), 0);
      expect(e.score).toBe(sum);
    }
  });
  it('plays again from zero with fresh prompts, only when the host asks', () => {
    const s = new Sim(3);
    s.start();
    s.toRound(6);
    s.playToReveal();
    s.next();
    s.wait(5000);
    const used = s.state.rounds.map((r) => r.prompt.id);
    s.wait(60_000);
    expect(s.phase).toBe('final');
    expect(s.do('p1', { type: 'start' })).toBe('notHost');
    s.start();
    expect(s.metrics).toContain('games_replayed');
    expect(s.view('p0').players.every((p) => p.score === 0)).toBe(true);
    s.toRound(6);
    const again = s.state.rounds.map((r) => r.prompt.id);
    expect(again.filter((id) => used.includes(id))).toEqual([]);
  });
});

describe('the clock', () => {
  it('uses the spec times', () => {
    expect(DURATIONS).toMatchObject({
      modeCard: 3000, answer: 12_000, bluffAnswer: 25_000, guess: 30_000, scores: 5000, revealIdle: 20_000, late: 1000, handover: 10_000,
    });
  });
  it('accepts an answer up to 1s late and no later', () => {
    const s = new Sim(3);
    s.start();
    s.wait(12_900);
    expect(s.phase).toBe('answering');
    expect(s.answer('p0', 'late')).toBeUndefined();
    s.wait(100);
    expect(s.phase).toBe('reveal');
    expect(s.answer('p1', 'too late')).toBe('wrongPhase');
  });
  it('lets an answer change until time runs out, and blank clears it', () => {
    const s = new Sim(3);
    s.start();
    s.answer('p0', 'one');
    s.answer('p0', 'two');
    expect(s.round.answers.p0).toBe('two');
    s.answer('p0', ' ');
    expect(s.round.answers.p0).toBeUndefined();
  });
  it('ends early once everyone has answered', () => {
    const s = new Sim(3);
    s.start();
    s.answer('p0', 'x1'); s.answer('p1', 'x1');
    expect(s.phase).toBe('answering');
    s.answer('p2', 'x1');
    expect(s.phase).toBe('reveal');
  });
  it('takes every last-moment answer, even when the first to arrive completes the set', () => {
    const s = new Sim(3);
    s.start();
    s.answer('p0', 'tea'); s.answer('p1', 'milk');
    s.wait(11_900);
    s.answer('p2', 'tea');
    expect(s.phase).toBe('answering');
    s.wait(200);
    expect(s.answer('p1', 'tea')).toBeUndefined();
    s.wait(900);
    expect(s.phase).toBe('reveal');
    expect(s.round.result!.points.p1).toBe(100);
  });
  it('gives Bluff 25s to answer and 30s to guess', () => {
    const s = new Sim(3);
    s.start();
    s.toRound(3);
    s.wait(25_000);
    expect(s.phase).toBe('answering');
    for (const p of ['p0', 'p1']) s.answer(p, p);
    s.answer('p2', 'p2');
    // The clock is at zero, so the late second runs in full even though everyone is in.
    expect(s.phase).toBe('answering');
    s.wait(1000);
    expect(s.phase).toBe('guessing');
    s.wait(30_900);
    expect(s.phase).toBe('guessing');
    s.wait(100);
    expect(s.phase).toBe('reveal');
  });
  it('advances from the reveal when the host does, or 20s after it has played out', () => {
    const s = new Sim(3);
    s.start();
    s.playToReveal();
    expect(s.do('p1', { type: 'next', round: 0 })).toBe('notHost');
    const play = revealLength(s.round.result!);
    s.wait(play + 19_999);
    expect(s.phase).toBe('reveal');
    s.wait(1);
    expect(s.phase).toBe('scores');
  });
  it('ignores a stale next from an earlier round', () => {
    const s = new Sim(3);
    s.start();
    s.toRound(1);
    s.playToReveal();
    expect(s.do('p0', { type: 'next', round: 0 })).toBe('stale');
  });
  it('is unchanged by extra ticks', () => {
    const s = new Sim(3);
    s.start();
    const before = structuredClone(s.state);
    s.send({ type: 'tick' });
    s.send({ type: 'tick' });
    expect(s.state).toEqual(before);
  });
});

describe('host merge', () => {
  const setup = () => {
    const s = new Sim(4);
    s.start();
    s.playToReveal((_, i) => ['sofa', 'couch', 'settee', 'lamp'][i]!);
    return s;
  };
  it('recalculates, chains, and undoes', () => {
    const s = setup();
    expect(s.do('p1', { type: 'merge', round: 0, a: 'p0', b: 'p1' })).toBe('notHost');
    s.do('p0', { type: 'merge', round: 0, a: 'p0', b: 'p1' });
    expect(s.round.result!.points).toEqual({ p0: 33, p1: 33, p2: 0, p3: 0 });
    s.do('p0', { type: 'merge', round: 0, a: 'p2', b: 'p0' });
    expect(s.round.result!.points.p2).toBe(67);
    s.do('p0', { type: 'undo', round: 0 });
    expect(s.round.result!.points).toEqual({ p0: 33, p1: 33, p2: 0, p3: 0 });
    s.do('p0', { type: 'undo', round: 0 });
    expect(s.do('p0', { type: 'undo', round: 0 })).toBe('invalid');
    s.do('p0', { type: 'merge', round: 0, a: 'p0', b: 'p1' });
    s.next();
    expect(s.view('p2').players.map((p) => p.score)).toEqual([33, 33, 0, 0]);
  });
  it('refuses a group that does not exist, the same group, or a later phase', () => {
    const s = setup();
    expect(s.do('p0', { type: 'merge', round: 0, a: 'p0', b: 'zz' })).toBe('invalid');
    expect(s.do('p0', { type: 'merge', round: 0, a: 'p0', b: 'p0' })).toBe('invalid');
    s.next();
    expect(s.do('p0', { type: 'merge', round: 0, a: 'p0', b: 'p1' })).toBe('wrongPhase');
  });
  it('keeps the reveal open for 10s after a merge', () => {
    const s = setup();
    s.wait(revealLength(s.round.result!) + 19_000);
    s.do('p0', { type: 'merge', round: 0, a: 'p0', b: 'p1' });
    s.wait(9000);
    expect(s.phase).toBe('reveal');
  });
  it('is not offered outside Match', () => {
    const s = new Sim(3);
    s.start();
    s.toRound(1);
    s.playToReveal(() => 'king');
    expect(s.do('p0', { type: 'merge', round: 1, a: 'p0', b: 'p1' })).toBe('wrongPhase');
  });
});

describe('Bluff', () => {
  const at = (n: number) => { const s = new Sim(n); s.start(); s.toRound(3); return s; };
  it('leaves blank players out of the circle', () => {
    const s = at(5);
    for (const p of ['p0', 'p1', 'p2', 'p3']) s.answer(p, `mine ${p}`);
    s.wait(26_000);
    expect(s.phase).toBe('guessing');
    expect([...s.round.circle].sort()).toEqual(['p0', 'p1', 'p2', 'p3']);
    expect(s.view('p4').round!.guessItems).toEqual([]);
    expect(s.do('p4', { type: 'guess', round: 3, slot: 0, playerId: 'p0' })).toBe('invalid');
  });
  it('skips guessing and scoring below 3 answers', () => {
    const s = at(4);
    s.answer('p0', 'a1'); s.answer('p1', 'b1');
    s.wait(26_000);
    expect(s.phase).toBe('reveal');
    expect(s.round.result).toMatchObject({ mode: 'bluff', skipped: true });
  });
  it('rejects guessing yourself, a stranger or a slot you do not have', () => {
    const s = at(3);
    for (const p of ['p0', 'p1', 'p2']) s.answer(p, p);
    expect(s.do('p0', { type: 'guess', round: 3, slot: 0, playerId: 'p0' })).toBe('invalid');
    expect(s.do('p0', { type: 'guess', round: 3, slot: 0, playerId: 'zz' })).toBe('invalid');
    expect(s.do('p0', { type: 'guess', round: 3, slot: 2, playerId: 'p1' })).toBe('invalid');
  });
});

describe('connections', () => {
  it('keeps the seat, score and answer through a refresh', () => {
    const s = new Sim(4);
    s.start();
    s.answer('p1', 'kept');
    s.drop('p1');
    s.wait(1000);
    s.connect('p1');
    expect(s.view('p1').round!.yourAnswer).toBe('kept');
    expect(s.state.players).toHaveLength(4);
  });
  it('waits 5s for someone who blinked out before ending a round early', () => {
    const s = new Sim(4);
    s.start();
    s.drop('p3');
    for (const p of ['p0', 'p1', 'p2']) s.answer(p, 'x1');
    expect(s.phase).toBe('answering');
    s.wait(4999);
    expect(s.phase).toBe('answering');
    s.wait(1);
    expect(s.phase).toBe('reveal');
  });
  it('still counts a dropped player in n', () => {
    const s = new Sim(4);
    s.start();
    s.drop('p3');
    for (const p of ['p0', 'p1', 'p2']) s.answer(p, 'x1');
    s.wait(5000);
    expect(s.round.result!.points.p0).toBe(67);
  });
  it('hands host to the longest-connected player after 10s, not before', () => {
    const s = new Sim(4);
    s.wait(10); s.drop('p1'); s.wait(10); s.connect('p1');
    s.drop('p0');
    s.wait(9999);
    expect(s.state.hostId).toBe('p0');
    s.wait(1);
    expect(s.state.hostId).toBe('p2');
    s.connect('p0');
    expect(s.state.hostId).toBe('p2');
  });
  it('keeps the host if they are back within 10s', () => {
    const s = new Sim(3);
    s.drop('p0'); s.wait(9000); s.connect('p0'); s.wait(20_000);
    expect(s.state.hostId).toBe('p0');
  });
  it('puts a mid-game joiner in from the next round with 0 points', () => {
    const s = new Sim(3);
    s.start();
    s.join('late');
    expect(s.round.participants).not.toContain('late');
    expect(s.answer('late', 'x')).toBe('invalid');
    expect(s.view('late').players.find((p) => p.id === 'late')!.score).toBe(0);
    s.toRound(1);
    expect(s.round.participants).toContain('late');
  });
  it('pauses below 3 players with the time left, and resumes', () => {
    const s = new Sim(3);
    s.start();
    s.wait(4000);
    s.drop('p2');
    expect(s.view('p0').paused).toBe(true);
    expect(s.answer('p0', 'x')).toBe('paused');
    s.wait(60_000);
    expect(s.phase).toBe('answering');
    s.connect('p2');
    expect(s.view('p0').paused).toBe(false);
    expect(s.view('p0').endsAt! - s.now).toBe(8000);
    expect(s.answer('p0', 'x')).toBeUndefined();
  });
  it('lets a new player rescue a paused game, or the host end it', () => {
    const s = new Sim(3);
    s.start();
    expect(s.do('p0', { type: 'end' })).toBe('wrongPhase');
    s.do('p2', { type: 'leave' });
    expect(s.view('p0').paused).toBe(true);
    s.join('p9');
    expect(s.view('p0').paused).toBe(false);
    s.drop('p9');
    expect(s.do('p1', { type: 'end' })).toBe('notHost');
    expect(s.do('p0', { type: 'end' })).toBeUndefined();
    expect(s.phase).toBe('final');
    expect(s.metrics).not.toContain('games_finished');
  });
  it('survives everyone dropping and one person coming back', () => {
    const s = new Sim(3);
    s.start();
    for (const p of ['p0', 'p1', 'p2']) s.drop(p);
    s.wait(3_600_000);
    s.connect('p1');
    expect(s.state.hostId).toBe('p1');
    expect(s.view('p1').paused).toBe(true);
  });
  it('wakes for deletion 24 hours after the last activity', () => {
    const s = new Sim(3);
    const start = s.now;
    for (const p of ['p0', 'p1', 'p2']) s.drop(p);
    s.connect('p1'); s.drop('p1');
    s.state.hostId = null;
    expect(nextWake(s.state, DURATIONS, s.now)).toBe(start + 24 * 3_600_000);
  });
  it('does not grow without limit when strangers join and leave', () => {
    const s = new Sim(3);
    s.start();
    for (let i = 0; i < 200; i++) { s.join(`x${i}`); s.do(`x${i}`, { type: 'leave' }); }
    expect(s.state.players).toHaveLength(3);
  });
});

describe('random play', () => {
  it('never breaks its own rules over 300 chaotic games', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const s = new Sim(3 + (seed % 6), seed * 7919);
      const pick = <T,>(a: T[]) => a[Math.floor(s.rng() * a.length)]!;
      s.do('p0', { type: 'start' });
      for (let i = 0; i < 400 && s.phase !== 'final'; i++) {
        const ids = s.state.players.map((p) => p.id);
        const id = pick(ids);
        const roll = s.rng();
        if (roll < 0.45) s.answer(id, pick(['king', 'rook', 'phone', 'phones', '', 'a longer answer', '🍕']));
        else if (roll < 0.6) s.do(id, { type: 'guess', round: s.index, slot: Math.floor(s.rng() * 4), playerId: pick(ids) });
        else if (roll < 0.66) s.drop(id);
        else if (roll < 0.78) s.connect(id);
        else if (roll < 0.8) s.join(`n${i}`);
        else if (roll < 0.9) s.next();
        else s.wait(Math.floor(s.rng() * 9000));
        const live = s.state.players.filter((p) => !p.left);
        expect(live.length).toBeLessThanOrEqual(8);
        if (live.some((p) => p.connected)) expect(s.state.players.some((p) => p.id === s.state.hostId)).toBe(true);
        for (const r of s.state.rounds) {
          if (!r.result) continue;
          const max = (r.mode === 'bluff' ? 300 : 100) * (r.double ? 2 : 1);
          for (const v of Object.values(r.result.points)) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(max); }
        }
      }
    }
  }, 60_000);
});

describe('the numbers we keep', () => {
  const finish = (s: Sim) => { s.toRound(6); s.playToReveal(); s.next(); s.wait(5000); expect(s.phase).toBe('final'); };
  const count = (s: Sim, name: string) => s.metrics.filter((m) => m === name).length;
  const played = () => { const s = new Sim(3); s.start(); finish(s); return s; };
  it('counts a room once however many games it plays', () => {
    const s = played();
    for (let i = 0; i < 3; i++) { s.wait(20_000); s.start(); finish(s); }
    expect([count(s, 'games_finished'), count(s, 'rooms_finished'), count(s, 'games_replayed'), count(s, 'groups_replayed')]).toEqual([4, 1, 3, 1]);
  });
  it('does not call it straight away after 10 minutes, or the same group when most are new', () => {
    const late = played();
    late.wait(10 * 60_000 + 1);
    late.start();
    expect(count(late, 'groups_replayed')).toBe(0);
    const other = played();
    for (const id of ['p1', 'p2']) other.do(id, { type: 'leave' });
    other.join('p8');
    other.join('p9');
    other.start();
    expect(count(other, 'groups_replayed')).toBe(0);
  });
  it('does not count a game that was cut short', () => {
    const s = new Sim(3);
    s.start();
    s.drop('p2');
    expect(s.do('p0', { type: 'end' })).toBeUndefined();
    s.connect('p2');
    s.start();
    expect([count(s, 'rooms_finished'), count(s, 'groups_replayed')]).toEqual([0, 0]);
  });
  it('counts a past guest as a host only when they open a new room', () => {
    const s = new Sim();
    const join = (id: string) => s.send({ type: 'join', id, token: `t-${id}`, name: id, returning: true });
    join('a');
    expect(count(s, 'guests_who_hosted')).toBe(1);
    s.do('a', { type: 'leave' });
    join('b');
    expect(count(s, 'guests_who_hosted')).toBe(1);
  });
});

describe('Hide prompts over many games', () => {
  it.each([3, 4, 5, 6, 7, 8])('never has a list much shorter than the %i people playing', (n) => {
    const s = new Sim(n);
    for (let game = 0; game < 5; game++) {
      s.start();
      s.toRound(6);
      const hides = s.state.rounds.filter((r) => r.mode === 'hide').map((r) => r.prompt);
      expect(new Set(hides.map((p) => p.id)).size).toBe(2);
      for (const p of hides) expect(p.accepted!.length / n, `${p.text}, game ${game + 1}`).toBeGreaterThanOrEqual(1.25);
      s.playToReveal();
      s.next();
      s.wait(5000);
    }
  });
});

describe('a phone that fell silent', () => {
  it('is replaced as host 10s after it was last heard, not after it was noticed', () => {
    const s = new Sim(3);
    const last = s.now;
    s.wait(8000);
    s.send({ type: 'disconnect', id: 'p0', at: last });
    s.wait(1999);
    expect(s.state.hostId).toBe('p0');
    s.wait(1);
    expect(s.state.hostId).toBe('p1');
  });
});

describe('a host who steps out to share the link', () => {
  it('gets the lobby back on return, unless they left for good or the game began', () => {
    const s = new Sim(1);
    s.drop('p0');
    s.wait(15_000);
    s.join('p1');
    expect(s.state.hostId).toBe('p1');
    s.connect('p0');
    expect(s.state.hostId).toBe('p0');

    const t = new Sim(4);
    t.drop('p0');
    t.wait(10_000);
    t.start();
    t.connect('p0');
    expect(t.state.hostId).toBe('p1');

    // Lost the role fairly in a full lobby, so a later refresh does not take it from someone.
    const u = new Sim(5);
    u.drop('p0');
    u.wait(10_000);
    u.connect('p0');
    for (const id of ['p3', 'p4']) u.do(id, { type: 'leave' });
    u.drop('p0');
    u.connect('p0');
    expect(u.state.hostId).toBe('p1');
  });
});

describe('a refresh just as a round starts', () => {
  const atScores = () => { const s = new Sim(4); s.start(); s.playToReveal(); s.next(); return s; };
  it('does not cost the round', () => {
    const s = atScores();
    s.wait(4800);
    s.drop('p2');
    s.wait(300);
    expect(s.phase).toBe('modeCard');
    s.connect('p2');
    s.toAnswering();
    expect(s.answer('p2', 'pluto')).toBeUndefined();
  });
  it('still leaves out someone who has been gone a while', () => {
    const s = atScores();
    s.wait(0);
    s.drop('p2');
    s.wait(5000);
    expect(s.round.participants).not.toContain('p2');
  });
});
