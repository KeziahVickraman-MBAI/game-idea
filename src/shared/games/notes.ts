import { nightOn, seated, type RoomState } from '../state';

// Apart from night.ts because games use it. A game that imported night.ts would go round in a circle.

/** Fewer than three, and "who was it?" answers itself. */
export const ENOUGH = 3;
export const canKeep = (s: RoomState): boolean => nightOn(s) && seated(s).length >= ENOUGH;

export function keep(s: RoomState, by: string, text: string): void {
  if (!text || !canKeep(s)) return;
  const id = Math.max(0, ...(s.notes ?? []).map((x) => x.id)) + 1;
  s.notes = [...(s.notes ?? []), { id, by, text }];
}
