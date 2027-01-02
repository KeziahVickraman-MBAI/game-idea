import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { isMuted, play, setMuted } from '../lib/fx';
import type { PlayerView, RoomView } from '../../shared/view';
import { Avatar } from './art';
import type { Connection } from './socket';
import { useSeconds } from './hooks';

export interface Screen { view: RoomView; net: Connection }
export const find = (v: RoomView, id: string): PlayerView | undefined => v.players.find((p) => p.id === id);
export const nameOf = (v: RoomView, id: string): string => (id === v.you ? 'You' : find(v, id)?.name ?? 'Someone');
/** Ana, Ben and Chidi. */
export const list = (names: readonly string[]): string => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
export const isHost = (v: RoomView): boolean => v.hostId === v.you;

/** The screen's heading. Takes focus so keyboards and screen readers land here after a change. */
export function Title({ children, focus = true, className = '', id }: { children: ComponentChildren; focus?: boolean; className?: string; id?: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (focus) ref.current?.focus({ preventScroll: true }); }, [focus]);
  return <h1 ref={ref} id={id} tabIndex={-1} class={className}>{children}</h1>;
}

export function MuteButton() {
  const [off, setOff] = useState(isMuted);
  const toggle = () => { setMuted(!off); setOff(!off); play('tap'); };
  return (
    <button type="button" class="icon-button" aria-pressed={off} aria-label="Mute sound" onClick={toggle}>
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor" />
        {off ? <path d="M16 9.5l5 5M21 9.5l-5 5" /> : <path d="M15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" />}
      </svg>
    </button>
  );
}

/** How far through the game we are, for the dots. */
function progressOf(v: RoomView): { what: string; index: number; total: number } | null {
  if (v.phase === 'bridge') return { what: 'Game', index: v.night!.at, total: v.night!.lineup.length };
  if (v.round) return { what: 'Round', index: v.round.index, total: v.round.total };
  if (v.deep) return { what: 'Round', index: v.deep.round - 1, total: v.deep.rounds };
  if (v.crack && v.phase !== 'final') return { what: 'Puzzle', index: v.crack.level, total: v.crack.total };
  if (v.charades && v.phase !== 'final') return { what: 'Turn', index: v.charades.turn - 1, total: v.charades.total };
  return null;
}

export function TopBar({ view, net, children }: Screen & { children?: ComponentChildren }) {
  const at = progressOf(view);
  const playing = !['lobby', 'final', 'bridge', 'bonus', 'bonusReveal', 'recap'].includes(view.phase);
  const [asking, setAsking] = useState<boolean | null>(null);
  const stay = useRef<HTMLButtonElement>(null);
  const leave = useRef<HTMLButtonElement>(null);
  // One button replaces the other, so focus moves with them. Null is before anyone has asked.
  useEffect(() => { if (asking !== null) (asking ? stay : leave).current?.focus(); }, [asking]);
  return (
    <header class="topbar">
      <p class="room-code"><span class="sr-only">Room </span>{view.code}</p>
      {at && (
        <p class="dots" role="img" aria-label={`${at.what} ${at.index + 1} of ${at.total}`}>
          {Array.from({ length: at.total }, (_, i) => <i key={i} class={i < at.index ? 'past' : i === at.index ? 'now' : ''} />)}
        </p>
      )}
      <div class="topbar-end">
        {children}
        <MuteButton />
        {asking ? (
          <span class="leave-ask">
            <button type="button" class="small-button" onClick={() => net.send({ type: 'leave' })}>Leave</button>
            {playing && isHost(view) && <button type="button" class="small-button" onClick={() => { net.send({ type: 'stop' }); setAsking(false); }}>End game</button>}
            <button type="button" class="small-button" ref={stay} onClick={() => setAsking(false)}>Stay</button>
          </span>
        ) : (
          <button type="button" class="icon-button" ref={leave} aria-label="Leave the room" onClick={() => setAsking(true)}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        )}
      </div>
    </header>
  );
}

export function Timer({ view, net, length }: Screen & { length: number }) {
  const seconds = useSeconds(view.endsAt, net.offset);
  const low = seconds <= 5;
  useEffect(() => { if (low && seconds > 0 && !view.paused) play('tick'); }, [low, seconds, view.paused]);
  return (
    <div class={`timer${low ? ' low' : ''}`} style={{ visibility: view.paused ? 'hidden' : 'visible' }}>
      <span class="timer-number" role="timer" aria-label={`${seconds} seconds left`}>{seconds}</span>
      <span class="timer-track" aria-hidden="true"><i style={{ transform: `scaleX(${Math.min(1, seconds / length)})` }} /></span>
      <span class="sr-only" aria-live="assertive">{seconds === 5 ? '5 seconds left' : ''}</span>
    </div>
  );
}

/** Who has locked in. Names are spoken; sighted players see faces light up. */
export function LockedIn({ view, ids, done = view.round?.lockedIn ?? [], word = 'locked in' }: { view: RoomView; ids: string[]; done?: string[]; word?: string }) {
  const count = ids.filter((id) => done.includes(id)).length;
  return (
    <div class="locked">
      <ul aria-label="Players">
        {ids.map((id) => {
          const p = find(view, id);
          if (!p) return null;
          const ready = done.includes(id);
          return (
            <li key={id} class={ready ? 'ready' : ''}>
              <Avatar seat={p.seat} size={34} off={!p.connected} />
              <span class="sr-only">{p.name}{ready ? `, ${word}` : p.connected ? ', thinking' : ', offline'}</span>
            </li>
          );
        })}
      </ul>
      <p>{count} of {ids.length} {word}</p>
    </div>
  );
}

export function Person({ view, id, size = 32 }: { view: RoomView; id: string; size?: number }) {
  const p = find(view, id);
  return <span class="person"><Avatar seat={p?.seat ?? 0} size={size} off={!p?.connected} /><span class="person-name">{nameOf(view, id)}</span></span>;
}
