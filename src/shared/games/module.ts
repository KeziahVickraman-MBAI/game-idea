import type { Intent, RoomError } from '../protocol';
import type { Context, Durations, Phase, Player, RoomState } from '../state';
import type { Fact } from '../night';
import type { RoomView } from '../view';
import type { GameId } from './catalogue';

/** A game. The shell owns people, the host, pausing and the clock. This owns everything else. */
export interface GameModule {
  id: GameId;
  phases: readonly Phase[];
  /** Phases where swapping a phone's connection would get in someone's way. */
  busy: readonly Phase[];
  /** Whether too few phones online stops the clock. */
  pauses: boolean;
  /** Sets up its own part of the room and enters its first phase. */
  start(s: RoomState, ctx: Context, metrics: string[]): void;
  /** Checks that this person may do this now, then does it. */
  intent(s: RoomState, me: Player, i: Intent, ctx: Context): RoomError | undefined;
  /** Anything that has come due inside a phase. Returns whether it changed the room. */
  chore?(s: RoomState, ctx: Context): boolean;
  /** When this phase ends by itself. */
  cutoff(s: RoomState, d: Durations): number | null;
  /** Whether everyone this phase waits for is done. */
  early(s: RoomState, ctx: Context): boolean;
  /** Moves on from a phase that is over. */
  advance(s: RoomState, ctx: Context, metrics: string[]): void;
  /** Other times it has to act. Each must lead to a change, or the clock would spin. */
  wake(s: RoomState, d: Durations, now: number): number[];
  /** Someone took a seat while this game is on. */
  joined?(s: RoomState, p: Player, ctx: Context): void;
  /** Someone gave up their seat while this game is on. Losing signal is not leaving. */
  left?(s: RoomState, p: Player, ctx: Context): void;
  /** Whether someone has played, and so stays on the board after leaving. */
  played(s: RoomState, id: string): boolean;
  /** Everything one person may see of this game. Nothing else about it is ever sent. */
  view(s: RoomState, me: string): Partial<RoomView>;
  score(s: RoomState, id: string): number;
  /** The host ended it partway. Counts what had been done so far. */
  stopped?(s: RoomState): void;
  /** Moments for the recap. Higher `rank` wins when a game is played twice. */
  highlights?(s: RoomState): { title: string; text: string; who: string[]; rank: number }[];
  /** Things a later bonus question could ask, each with one right answer. */
  facts?(s: RoomState): Fact[];
  /** Deletes what must not outlive the game. */
  close?(s: RoomState): void;
  /** Whether it holds private words someone typed, which an abandoned room must not keep for long. */
  holdsText?(s: RoomState): boolean;
}
