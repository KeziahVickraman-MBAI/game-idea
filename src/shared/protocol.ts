import * as v from 'valibot';
import { MAX_ANSWER, textLength } from './clean';
import { GAME_IDS, GROUPS, MOODS, NIGHT_LENGTHS, PACKS, type GameId } from './games/catalogue';
import { charadesIntents } from './games/charades';
import { crackIntents } from './games/crackit';
import { deepIntents } from './games/deep';

const round = v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(6));
const step = v.pipe(v.number(), v.integer(), v.minValue(0));
const id = v.pipe(v.string(), v.minLength(1), v.maxLength(24));

const intents = [
  /** `anyway` starts with fewer players than the game is made for. */
  v.strictObject({ type: v.literal('start'), anyway: v.optional(v.boolean()), step: v.optional(step) }),
  v.strictObject({
    type: v.literal('answer'),
    round,
    text: v.pipe(v.string(), v.maxLength(400), v.check((t) => textLength(t) <= MAX_ANSWER, 'too long')),
  }),
  v.strictObject({
    type: v.literal('guess'), round, slot: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(2)), playerId: id,
  }),
  v.strictObject({ type: v.literal('next'), round }),
  v.strictObject({ type: v.literal('merge'), round, a: id, b: id }),
  v.strictObject({ type: v.literal('undo'), round }),
  /** What the host picks before a game. Anything left out stays as it is. */
  v.strictObject({
    type: v.literal('set'),
    night: v.optional(v.boolean()),
    mood: v.optional(v.picklist(MOODS.map((m) => m.id))),
    minutes: v.optional(v.picklist(NIGHT_LENGTHS)),
    game: v.optional(v.picklist(GAME_IDS)),
    style: v.optional(v.picklist(['act', 'headsup'])),
    teams: v.optional(v.boolean()),
    group: v.optional(v.picklist(GROUPS.map((g) => g.id))),
    rounds: v.optional(v.picklist([1, 2, 3])),
    pack: v.optional(v.picklist(['all', ...PACKS.map((p) => p.id)])),
  }),
  /** The host's own line-up. */
  v.strictObject({ type: v.literal('lineup'), slots: v.pipe(v.array(v.picklist(GAME_IDS)), v.minLength(1), v.maxLength(8)) }),
  /** From one game's results, or a bonus answer, to whatever is next. */
  v.strictObject({ type: v.literal('night.next'), step }),
  v.strictObject({ type: v.literal('night.skip'), step }),
  v.strictObject({ type: v.literal('night.end'), step }),
  v.strictObject({ type: v.literal('bonus.pick'), step, player: id }),
  /** Takes back words kept in Deep. */
  v.strictObject({ type: v.literal('note.forget'), note: step }),
  /** Back to picking a game. */
  v.strictObject({ type: v.literal('lobby') }),
  /** The host ends the game that is on. */
  v.strictObject({ type: v.literal('stop') }),
  ...charadesIntents,
  ...crackIntents,
  ...deepIntents,
  v.strictObject({ type: v.literal('kick'), playerId: id, away: v.optional(v.literal(true)) }),
  v.strictObject({ type: v.literal('leave') }),
  v.strictObject({ type: v.literal('end') }),
] as const;

export type Intent = v.InferOutput<(typeof intents)[number]>;

export const messageSchema = v.variant('type', [
  /** First message on every socket. A known token takes its seat back. */
  v.strictObject({ type: v.literal('hello'), token: v.nullable(v.pipe(v.string(), v.maxLength(64))) }),
  v.strictObject({
    type: v.literal('join'), name: v.pipe(v.string(), v.maxLength(200)), returning: v.boolean(),
  }),
  ...intents,
]);
export type ClientMessage = v.InferOutput<typeof messageSchema>;

/** Messages are small. Anything bigger is not from our client. */
export const MAX_MESSAGE = 2048;

export function parseMessage(raw: string): ClientMessage | null {
  if (raw.length > MAX_MESSAGE) return null;
  try {
    const parsed = v.safeParse(messageSchema, JSON.parse(raw));
    return parsed.success ? parsed.output : null;
  } catch {
    return null;
  }
}

export type RoomError =
  | 'notHost' | 'notYours' | 'needPlayers' | 'wrongPhase' | 'stale' | 'invalid' | 'paused' | 'full' | 'badName';

export type ServerMessage =
  | { type: 'needJoin'; full: boolean; playing: boolean; players: number; game: GameId }
  | { type: 'welcome'; token: string }
  /** This socket is about to reach the host's time limit. Open another, then let it go. */
  | { type: 'swap' }
  | { type: 'view'; view: import('./view').RoomView }
  | { type: 'error'; error: RoomError };

/** WebSocket close codes the client acts on. */
export const CLOSE = { replaced: 4001, kicked: 4003, gone: 4004, abuse: 4008 } as const;

export const PING = 'ping';
export const PONG = 'pong';
