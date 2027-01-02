import type { RefObject } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { revealBeats, type Beat } from '../../shared/reveal';
import type { RoomView } from '../../shared/view';
import { reducedMotion } from '../lib/fx';

/** Whole seconds left on the phase clock. */
export function useSeconds(endsAt: number | null, offset: number): number {
  const left = () => (endsAt === null ? 0 : Math.max(0, endsAt - Date.now() - offset));
  const [ms, setMs] = useState(left);
  useEffect(() => {
    setMs(left());
    const id = setInterval(() => setMs(left()), 100);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- left() only reads these two
  }, [endsAt, offset]);
  return Math.ceil(ms / 1000);
}

/** True once nothing in `what` has changed for this long. A moment longer than the server asks for. */
export function useStill(what: unknown, ms: number): boolean {
  const [still, setStill] = useState(false);
  useEffect(() => {
    setStill(false);
    const id = setTimeout(() => setStill(true), ms + 1000);
    return () => clearTimeout(id);
  }, [what, ms]);
  return still;
}

export interface Reveal { beats: Beat[]; /** Index of the latest beat, or -1. */ step: number; done: boolean }

/** Steps through the reveal on the server's clock. `onBeat` skips beats that are already old. */
export function useReveal(view: RoomView, offset: number, onBeat: (b: Beat) => void): Reveal {
  const beats = revealBeats(view.round!.result!);
  const elapsed = () => Date.now() + offset - view.startedAt;
  const find = () => beats.findLastIndex((b) => b.at <= elapsed());
  const [step, setStep] = useState(find);
  const handler = useRef(onBeat);
  handler.current = onBeat;
  const key = `${view.startedAt}|${view.paused}|${beats.length}`;
  useEffect(() => {
    if (view.paused) return;
    let timer: number;
    let last = find();
    setStep(last);
    const next = () => {
      const beat = beats[last + 1];
      if (!beat) return;
      timer = setTimeout(() => {
        last += 1;
        setStep(last);
        if (elapsed() - beat.at < 500) handler.current(beat);
        next();
      }, Math.max(0, beat.at - elapsed()));
    };
    next();
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- key covers everything the timers read
  }, [key, offset]);
  const at = Math.min(step, beats.length - 1);
  return { beats, step: at, done: beats[at]?.kind === 'done' };
}

/**
 * Slides elements from where they were to where they are now, matched by data-flip.
 * Runs on transforms only, so it stays smooth on a cheap phone.
 */
export function useSlide(root: RefObject<HTMLElement | null>, when: unknown): void {
  const before = useRef(new Map<string, DOMRect>());
  useLayoutEffect(() => {
    const box = root.current;
    if (!box) return;
    // Measured from the parent, because the board itself moves as it grows.
    const origin = (box.parentElement ?? box).getBoundingClientRect();
    const after = new Map<string, DOMRect>();
    for (const el of box.querySelectorAll<HTMLElement>('[data-flip]')) {
      const r = el.getBoundingClientRect();
      const now = new DOMRect(r.x - origin.x, r.y - origin.y, r.width, r.height);
      after.set(el.dataset.flip!, now);
      const was = before.current.get(el.dataset.flip!);
      if (!was || reducedMotion() || (Math.abs(was.x - now.x) < 1 && Math.abs(was.y - now.y) < 1)) continue;
      el.animate(
        [{ transform: `translate(${was.x - now.x}px, ${was.y - now.y}px) rotate(-3deg)`, zIndex: 2 }, { transform: 'none', zIndex: 2 }],
        { duration: 480, easing: 'cubic-bezier(.2,1.3,.4,1)' },
      );
    }
    before.current = after;
  }, [root, when]);
}
