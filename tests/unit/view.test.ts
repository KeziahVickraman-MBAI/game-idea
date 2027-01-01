import { describe, expect, it } from 'vitest';
import { Sim } from './sim';

const secret = (id: string) => `zq${id}secret`;

describe('what each client can see', () => {
  it('never holds another player\'s answer, a token, or an early prompt', () => {
    const s = new Sim(5);
    s.start();
    for (let r = 0; r < 7; r++) {
      const ids = s.round.participants;
      const look = (when: string, canSeeTexts: boolean) => {
        for (const me of ids) {
          const raw = JSON.stringify(s.view(me));
          expect(raw, when).not.toContain('token-');
          if (canSeeTexts) continue;
          for (const other of ids) if (other !== me) expect(raw, `${when} round ${r}`).not.toContain(secret(other));
        }
      };
      s.toAnswering();
      ids.slice(0, 4).forEach((id) => s.answer(id, secret(id)));
      look('answering', false);
      // Seat order, never answer order or reveal order.
      expect(s.view(ids[4]!).round!.lockedIn).toEqual(ids.slice(0, 4).sort());
      s.answer(ids[4]!, secret(ids[4]!));
      if (s.phase === 'guessing') {
        for (const me of ids) {
          const v = s.view(me).round!;
          expect(v.guessItems).toHaveLength(3);
          // Texts are needed to guess, but nothing may tie one to its author.
          expect(Object.keys(v.guessItems![0]!).sort()).toEqual(['guess', 'slot', 'text']);
          expect(v.result).toBeUndefined();
          expect(JSON.stringify(v)).not.toContain('circle');
        }
        s.wait(31_000);
      }
      expect(s.phase).toBe('reveal');
      look('reveal', true);
      s.next();
      s.wait(4999);
      expect(s.phase).toBe('scores');
      s.wait(1);
      if (s.phase === 'modeCard') expect(s.view('p0').round!.text).toBeUndefined();
    }
  });
  it('holds back this round\'s points until the scores screen', () => {
    const s = new Sim(3);
    s.start();
    s.playToReveal(() => 'same');
    expect(s.view('p0').players.map((p) => p.score)).toEqual([0, 0, 0]);
    s.next();
    expect(s.view('p0').players.map((p) => p.score)).toEqual([100, 100, 100]);
  });
});
