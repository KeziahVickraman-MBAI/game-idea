import { CONTENT, type Content } from '../../src/shared/prompts';
import type { Intent } from '../../src/shared/protocol';
import { createRoom, DURATIONS, expired, nextWake, reduce, type RoomEvent, type RoomState } from '../../src/shared/room';
import { viewFor, type RoomView } from '../../src/shared/view';

/** Drives the room reducer with a fake clock, firing every deadline exactly as the alarm would. */
export class Sim {
  now = 1_000_000;
  state: RoomState = createRoom('BCDF', this.now);
  metrics: string[] = [];
  bank: Content = CONTENT;
  private seed: number;
  constructor(players = 0, seed = 7) {
    this.seed = seed;
    for (let i = 0; i < players; i++) this.join(`p${i}`);
  }
  rng = () => {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  };
  send(event: RoomEvent): string | undefined {
    const r = reduce(this.state, event, { now: this.now, rng: this.rng, durations: DURATIONS, bank: this.bank });
    this.state = r.state;
    this.metrics.push(...r.metrics);
    return r.error;
  }
  join(id: string, name = id.toUpperCase()) {
    return this.send({ type: 'join', id, token: `token-${id}`, name, returning: false });
  }
  do(id: string, intent: Intent) {
    return this.send({ type: 'intent', id, intent });
  }
  connect(id: string) { return this.send({ type: 'connect', id }); }
  drop(id: string) { return this.send({ type: 'disconnect', id }); }
  /** Moves the clock, ticking at each deadline on the way. */
  wait(ms: number) {
    const end = this.now + ms;
    for (let same = 0; ;) {
      const wake = nextWake(this.state, DURATIONS, this.now);
      // A deadline that passes without changing anything would spin the alarm forever.
      same = wake <= this.now ? same + 1 : 0;
      if (same > 20) throw new Error(`alarm is spinning in ${this.state.phase}`);
      if (wake > end) break;
      this.now = Math.max(this.now, wake);
      this.send({ type: 'tick' });
    }
    this.now = end;
  }
  expired(at = this.now) { return expired(this.state, at, DURATIONS); }
  view(id: string): RoomView { return viewFor(this.state, id, this.now); }
  get phase() { return this.state.phase; }
  get round() { return this.state.rounds.at(-1)!; }
  get index() { return this.state.rounds.length - 1; }
  start() { const e = this.do(this.state.hostId!, { type: 'start' }); this.toAnswering(); return e; }
  toAnswering() { if (this.phase === 'modeCard') this.wait(3000); }
  answer(id: string, text: string) { return this.do(id, { type: 'answer', round: this.index, text }); }
  /** Everyone in the round answers, and guesses if it is a Bluff. */
  playToReveal(text: (id: string, i: number) => string = (_, i) => `word${'abcdefgh'[i]}`) {
    this.toAnswering();
    this.round.participants.forEach((id, i) => this.answer(id, text(id, i)));
    if (this.phase === 'guessing') {
      for (const id of this.round.circle) {
        const items = this.view(id).round!.guessItems!;
        for (const { slot } of items) {
          const pick = this.round.participants.find((p) => p !== id)!;
          this.do(id, { type: 'guess', round: this.index, slot, playerId: pick });
        }
      }
    }
  }
  next() { return this.do(this.state.hostId!, { type: 'next', round: this.index }); }
  toRound(index: number) {
    while (this.index < index) {
      this.playToReveal();
      this.next();
      this.wait(5000);
    }
    this.toAnswering();
  }
}
