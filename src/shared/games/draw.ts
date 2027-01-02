import type { RoomState } from '../state';

/**
 * Picks something this room has not seen. When everything has been seen, it goes back to whatever
 * was seen longest ago. Never anything in `avoid`. Null when that leaves nothing.
 */
export function draw<T extends { id: string }>(s: RoomState, from: readonly T[], avoid: readonly string[], rng: () => number): T | null {
  const open = from.filter((x) => !avoid.includes(x.id));
  const fresh = open.filter((x) => !s.usedPrompts.includes(x.id));
  const pick = fresh.length
    ? fresh[Math.floor(rng() * fresh.length)]!
    : open.reduce<T | null>((a, b) => (a && s.usedPrompts.indexOf(a.id) < s.usedPrompts.indexOf(b.id) ? a : b), null);
  if (pick) s.usedPrompts = [...s.usedPrompts.filter((id) => id !== pick.id), pick.id];
  return pick;
}
