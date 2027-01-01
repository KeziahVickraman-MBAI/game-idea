/** localStorage that never throws. Private windows can refuse it. */
export const store = {
  get(key: string): string | null {
    try { return localStorage.getItem(key); } catch { return null; }
  },
  set(key: string, value: string): void {
    try { localStorage.setItem(key, value); } catch { /* play on without it */ }
  },
  remove(key: string): void {
    try { localStorage.removeItem(key); } catch { /* nothing to remove */ }
  },
};

const SEAT = 'seat:';
const DAY = 24 * 3_600_000;

/** Seat tokens, kept per room and forgotten after a day, like the rooms themselves. */
export const seats = {
  get(code: string): string | null {
    return store.get(SEAT + code)?.split('|')[0] ?? null;
  },
  set(code: string, token: string): void {
    store.set(SEAT + code, `${token}|${Date.now()}`);
  },
  /** Keeps the token as long as the room, whose day also starts again with each use. */
  touch(code: string): void {
    const token = seats.get(code);
    if (token) seats.set(code, token);
  },
  clear(code: string): void {
    store.remove(SEAT + code);
  },
  sweep(): void {
    try {
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith(SEAT) && Date.now() - Number(store.get(key)?.split('|')[1]) > DAY) store.remove(key);
      }
    } catch { /* storage is off */ }
  },
};
