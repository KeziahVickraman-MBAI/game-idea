import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { BRAND } from '../../shared/brand';
import { THINGS } from '../../shared/games/puzzle';
import { burst } from '../lib/burst';
import { play } from '../lib/fx';
import { DURATIONS } from '../../shared/state';
import { useSlide, useStill } from './hooks';
import { FinalActions, GameArt } from './shell';
import { isHost, LockedIn, nameOf, Timer, Title, type Screen } from './ui';

const SHAPES: Record<(typeof THINGS)[number]['shape'], string> = {
  circle: 'M50 10a40 40 0 1 1 0 80a40 40 0 1 1 0-80z',
  square: 'M22 14h56a8 8 0 0 1 8 8v56a8 8 0 0 1-8 8H22a8 8 0 0 1-8-8V22a8 8 0 0 1 8-8z',
  triangle: 'M50 12 92 84H8z',
  star: 'M50 6l13 29 32 4-24 22 7 32-28-16-28 16 7-32L5 39l32-4z',
  diamond: 'M50 5 86 50 50 95 14 50z',
  hexagon: 'M28 12h44l22 38-22 38H28L6 50z',
  heart: 'M50 90C18 66 8 50 8 34 8 20 18 12 29 12c9 0 17 5 21 13 4-8 12-13 21-13 11 0 21 8 21 22 0 16-10 32-42 56z',
  moon: 'M66 8a44 44 0 1 0 26 62A38 38 0 0 1 66 8z',
};

export function Thing({ id, size = 40 }: { id: number; size?: number }) {
  const t = THINGS[id]!;
  return (
    <svg class={`thing thing-${t.name}`} style={{ width: `${size / 16}rem`, height: `${size / 16}rem` }} viewBox="0 0 100 100" aria-hidden="true">
      <path d={SHAPES[t.shape]} stroke="#1a1036" stroke-width="6" stroke-linejoin="round" />
    </svg>
  );
}

const nameOfThing = (id: number): string => THINGS[id]!.name;
const moveTo = (order: number[], thing: number, to: number): number[] => {
  const next = order.filter((x) => x !== thing);
  next.splice(to, 0, thing);
  return next;
};

/** The shared row. Drag a thing, or tap it and then tap where it goes, or use the arrow keys. */
function Board({ view, net }: Screen) {
  const c = view.crack!;
  const root = useRef<HTMLOListElement>(null);
  // Our own move shows at once. The room's answer replaces it, whatever it is.
  const [draft, setDraft] = useState<number[] | null>(null);
  const [held, setHeld] = useState<number | null>(null);
  const [said, setSaid] = useState('');
  useEffect(() => setDraft(null), [c.version, net.online]);
  useEffect(() => {
    if (!draft) return;
    const id = setTimeout(() => setDraft(null), 2000);
    return () => clearTimeout(id);
  }, [draft]);
  const order = draft ?? c.board;
  useSlide(root, order.join());
  // Reordering takes the button out of the page for a moment, and the keyboard's place with it. Put it back.
  const active = root.current?.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.thing : undefined;
  useLayoutEffect(() => {
    if (active === undefined) return;
    const button = root.current!.querySelector<HTMLElement>(`[data-thing="${active}"]`);
    if (button && button !== document.activeElement) button.focus({ preventScroll: true });
  });
  // Someone else's move, for people who can't see it slide. It also means nobody is ready any more.
  const wasReady = useRef(false);
  useEffect(() => {
    const m = c.moved;
    if (m && m.by !== view.you) setSaid(`${nameOf(view, m.by)} moved ${nameOfThing(m.thing)} to ${c.board.indexOf(m.thing) + 1} of ${c.board.length}.${wasReady.current ? ' Tap ready again when it’s right.' : ''}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per change to the row
  }, [c.version]);
  const ready = c.ready.includes(view.you);
  useEffect(() => { wasReady.current = ready; }, [ready]);
  const drag = useRef<{ thing: number; x: number; moved: boolean; el: HTMLElement } | null>(null);
  const dropped = useRef(false);

  const move = (thing: number, to: number) => {
    setHeld(null);
    if (order.indexOf(thing) === to || to < 0 || to >= order.length) return;
    play('land');
    setDraft(moveTo(order, thing, to));
    setSaid(`${nameOfThing(thing)} is now ${to + 1} of ${order.length}`);
    net.send({ type: 'crack.move', step: view.step, thing, to });
  };
  const tap = (thing: number, slot: number) => {
    // A drag ends in a click as well, and that one is not a tap.
    if (dropped.current) { dropped.current = false; return; }
    if (held === null) { play('tap'); setHeld(thing); } else if (held === thing) setHeld(null);
    else move(held, slot);
  };
  const down = (e: PointerEvent, thing: number) => {
    dropped.current = false;
    const el = e.currentTarget as HTMLElement;
    drag.current = { thing, x: e.clientX, moved: false, el };
    el.setPointerCapture(e.pointerId);
  };
  const slide = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (Math.abs(e.clientX - d.x) > 8) d.moved = true;
    if (d.moved) d.el.style.transform = `translateX(${e.clientX - d.x}px) scale(1.1)`;
  };
  const up = (e: PointerEvent, cancelled = false) => {
    const d = drag.current;
    drag.current = null;
    if (!d?.moved) return;
    d.el.style.transform = '';
    dropped.current = true;
    if (cancelled) return;
    const box = root.current!.getBoundingClientRect();
    move(d.thing, Math.max(0, Math.min(order.length - 1, Math.floor(((e.clientX - box.left) / box.width) * order.length))));
  };
  const key = (e: KeyboardEvent, thing: number, slot: number) => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!by) return;
    e.preventDefault();
    move(thing, slot + by);
  };
  return (
    <div class="board-wrap">
      <ol class="board" ref={root} aria-label="The row, left to right" style={{ gridTemplateColumns: `repeat(${order.length}, minmax(0, 1fr))` }}>
        {order.map((thing, slot) => (
          <li key={thing} data-flip={thing}>
            <button
              type="button" data-thing={thing} class={held === thing ? 'held' : c.moved?.thing === thing && c.moved.by !== view.you ? 'touched' : ''} disabled={view.paused}
              aria-pressed={held === thing} aria-label={`${nameOfThing(thing)} ${THINGS[thing]!.shape}, ${slot + 1} of ${order.length}`}
              onClick={() => tap(thing, slot)} onKeyDown={(e) => key(e, thing, slot)}
              onPointerDown={(e) => down(e, thing)} onPointerMove={slide} onPointerUp={up} onPointerCancel={(e) => up(e, true)}
            >
              <Thing id={thing} /><span>{nameOfThing(thing)}</span>
            </button>
          </li>
        ))}
      </ol>
      <p class="ends" aria-hidden="true"><span>Left</span><span>{held === null ? (c.moved && c.moved.by !== view.you ? `${nameOf(view, c.moved.by)} moved ${nameOfThing(c.moved.thing)}` : 'Drag to move') : 'Tap where it goes'}</span><span>Right</span></p>
      <p class="sr-only" role="status">{said}</p>
    </div>
  );
}

export function PuzzleCard({ view }: Screen) {
  const c = view.crack!;
  useEffect(() => play('whoosh'), []);
  return (
    <main class="turn-card">
      <p class="round-label">Puzzle {c.level + 1} of {c.total}</p>
      <GameArt game="crackit" size={170} />
      <Title>{c.size} things, one right order</Title>
      <p class="how">{c.level === 0 ? 'Your clues are on your phone only. Read them out, and listen to everyone else’s.' : 'New clues, one more thing to place, and a minute longer.'}</p>
    </main>
  );
}

export function Cracking({ view, net }: Screen) {
  const c = view.crack!;
  const clues = c.clues ?? [];
  const ready = c.ready.includes(view.you);
  const here = view.players.filter((p) => !p.left && p.connected).map((p) => p.id);
  const wrong = useRef(c.wrong);
  const still = useStill(`${c.version} ${c.ready.join()}`, DURATIONS.slow);
  const missing = here.filter((id) => !c.ready.includes(id));
  const enough = ready && missing.length > 0 && c.ready.length * 2 >= view.players.filter((p) => !p.left).length;
  useEffect(() => {
    if (c.wrong > wrong.current) play('crash');
    wrong.current = c.wrong;
  }, [c.wrong]);
  return (
    <main class="cracking">
      <Timer view={view} net={net} length={Math.round(((view.endsAt ?? 0) - view.startedAt) / 1000)} />
      <Title className="sr-only">Puzzle {c.level + 1} of {c.total}</Title>
      <Board view={view} net={net} />
      {c.wrong > 0 && <p class="notice wrong-try" role="alert" key={c.wrong}>{c.spare > 0 ? 'Not right yet. You can be wrong once more.' : 'Not right. The next try is your last.'}</p>}
      <section class="clues" aria-labelledby="clues">
        <h2 id="clues">{clues.length === 1 ? 'Your clue. Say it out loud.' : 'Your clues. Say them out loud.'}</h2>
        {clues.length ? (
          <ul>{clues.map((q) => <li key={q.text}><span class="about" aria-hidden="true">{q.about.map((t) => <Thing key={t} id={t} size={26} />)}</span>{q.text}</li>)}</ul>
        ) : <p>You joined partway, so you have none yet. You can still move things and help. You’re dealt in next time.</p>}
      </section>
      <footer class="actions">
        <LockedIn view={view} ids={here} done={c.ready} word="ready" />
        <button
          type="button" class={`button${ready ? ' is-locked' : ''}`} aria-pressed={ready} disabled={view.paused}
          onClick={() => { play(ready ? 'tap' : 'lock'); net.send({ type: 'crack.ready', step: view.step, board: c.version, on: !ready }); }}
        >{ready ? 'Ready. Tap to undo' : 'This is right. I’m ready'}</button>
        {(isHost(view) || (!c.ready.includes(view.hostId ?? '') && c.ready.length * 2 > view.players.filter((p) => !p.left).length)) && enough && still && <button type="button" class="button quiet" onClick={() => net.send({ type: 'crack.check', step: view.step, board: c.version })}>Check it without {missing.length === 1 ? nameOf(view, missing[0]!) : 'the others'}</button>}
      </footer>
    </main>
  );
}

const ENDS = {
  solved: ['Cracked it!', 'That’s the order.'],
  wrong: ['Not this time', 'That was the third wrong try. This was the order.'],
  time: ['Time’s up', 'This was the order.'],
} as const;

export function Cracked({ view, net }: Screen) {
  const c = view.crack!;
  const result = c.results.at(-1)!;
  const row = useRef<HTMLOListElement>(null);
  useEffect(() => {
    play(result === 'solved' ? 'win' : 'crash');
    if (result === 'solved') burst(row.current, 26);
  }, [result]);
  const more = c.results.length < c.total;
  return (
    <main class="turn-card cracked">
      <p class="round-label">Puzzle {c.level + 1} of {c.total}</p>
      <Title>{ENDS[result][0]}</Title>
      <p class="how">{ENDS[result][1]}</p>
      <ol class="board still" ref={row} aria-label="The right order, left to right" style={{ gridTemplateColumns: `repeat(${c.answer!.length}, minmax(0, 1fr))` }}>
        {c.answer!.map((t, i) => <li key={t} style={{ animationDelay: `${i * 90}ms` }}><Thing id={t} /><span>{nameOfThing(t)}</span></li>)}
      </ol>
      <footer class="actions">
        {isHost(view)
          ? <button type="button" class="button" onClick={() => net.send({ type: 'crack.next', step: view.step })}>{more ? 'Next puzzle' : 'See how we did'}</button>
          : <p class="waiting">{more ? 'The next one is harder' : 'That was the last one'}</p>}
      </footer>
    </main>
  );
}

const WORD = { solved: 'Cracked', wrong: 'Three wrong tries', time: 'Ran out of time' };
const COUNT = ['None cracked', 'One cracked', 'Two cracked', 'All three cracked!'];

export function CrackFinal({ view, net }: Screen) {
  const c = view.crack!;
  const art = useRef<HTMLDivElement>(null);
  const solved = c.results.filter((r) => r === 'solved').length;
  useEffect(() => { if (solved) { play('win'); burst(art.current, 12 * solved); } }, [solved]);
  const title = c.results.length ? COUNT[solved]! : 'Ended early';
  const text = () => [`Crack It on ${BRAND}`, title, ...c.results.map((r, i) => `Puzzle ${i + 1}: ${WORD[r]}`), location.origin].join('\n');
  return (
    <main class="final">
      <div class="winners" ref={art}><GameArt game="crackit" size={130} /></div>
      <Title>{title}</Title>
      <ol class="table">
        {c.results.map((r, i) => <li key={i}><span class="place">{i + 1}</span><span class="who">{WORD[r]}</span></li>)}
      </ol>
      <FinalActions view={view} net={net} result={c.results.length ? text : null} />
    </main>
  );
}
