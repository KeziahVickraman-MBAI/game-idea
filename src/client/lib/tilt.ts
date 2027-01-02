/** What a nod means, from how far the screen faces the ceiling (positive) or the floor (negative). */
export type Nod = 'got' | 'pass' | null;

/** Reads nods from gravity along the screen's axis. One nod counts once: the phone has to come back upright. */
export function nodReader(): (z: number) => Nod {
  // Lifting the phone into place is not a nod, so it has to be upright first.
  let armed = false;
  return (z) => {
    if (Math.abs(z) < 4) armed = true;
    else if (armed && Math.abs(z) > 7) {
      armed = false;
      return z < 0 ? 'got' : 'pass';
    }
    return null;
  };
}

interface Asks { requestPermission?: () => Promise<PermissionState> }

export const canTilt = (): boolean => 'DeviceMotionEvent' in window && matchMedia('(pointer: coarse)').matches;

/** Only ever called from a tap on the tilt button. iPhones ask the player, other phones just say yes. */
export async function askTilt(): Promise<boolean> {
  try {
    const ask = (DeviceMotionEvent as unknown as Asks).requestPermission;
    return !ask || (await ask.call(DeviceMotionEvent)) === 'granted';
  } catch {
    return false;
  }
}

export function onNod(act: (nod: 'got' | 'pass') => void): () => void {
  const read = nodReader();
  // iPhones report gravity the other way round from everyone else, and are the ones that ask.
  const sign = (DeviceMotionEvent as unknown as Asks).requestPermission ? -1 : 1;
  const hear = (e: DeviceMotionEvent) => {
    const nod = read(sign * (e.accelerationIncludingGravity?.z ?? 0));
    if (nod) act(nod);
  };
  addEventListener('devicemotion', hear);
  return () => removeEventListener('devicemotion', hear);
}
