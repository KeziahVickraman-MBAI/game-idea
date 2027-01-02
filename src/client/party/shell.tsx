import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { GAME_IDS, GAMES, GROUPS, PACKS, type GameId, type GroupId, type Pack } from '../../shared/games/catalogue';
import type { RoomView } from '../../shared/view';
import { copyText } from '../lib/copy';
import { play } from '../lib/fx';
import { isHost, nameOf, type Screen } from './ui';

/** People here and awake. Bots are not people. */
export const hereNow = (v: RoomView): number => v.players.filter((p) => p.connected && !p.left && !p.bot).length;

export function GameArt({ game, size = 120 }: { game: GameId; size?: number }) {
  return <img class="game-art" src={`/art/${game}.svg`} alt="" width={size} height={size} style={{ width: `${size / 16}rem`, height: `${size / 16}rem` }} />;
}

/** One question with a few answers, as big tappable pills. One tab stop, arrow keys inside. */
export function Choice<T extends string>({ legend, name, options, value, onPick }: {
  legend: string; name: string; options: readonly { id: T; name: string }[]; value: T | null; onPick: (id: T) => void;
}) {
  return (
    <fieldset class="choices">
      <legend>{legend}</legend>
      <div class="pills">
        {options.map((o) => (
          <label key={o.id} class={`pill${o.id === value ? ' on' : ''}`}>
            <input type="radio" class="sr-only" name={name} value={o.id} checked={o.id === value} onChange={() => { play('tap'); onPick(o.id); }} />{o.name}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

const STYLES = [{ id: 'act', name: 'Act it' }, { id: 'headsup', name: 'Heads up' }] as const;
const SIDES = [{ id: 'together', name: 'All together' }, { id: 'teams', name: 'Two teams' }] as const;
const ROUNDS = [{ id: '1', name: 'One' }, { id: '2', name: 'Two' }, { id: '3', name: 'Three' }] as const;
/** Each vote to go deeper comes between rounds, so the number of turns sets how far it can go. */
const depthOf = (group: GroupId, rounds: number): string => {
  const { cap, guess } = GROUPS.find((g) => g.id === group)!;
  const reach = Math.min(cap, rounds);
  const both = group === 'couple';
  const how = reach === 1 ? (cap > 1 ? 'Light questions only, with one turn each. Add turns to go deeper.' : 'Light questions only.')
    : `Starts light. Can get ${reach === 2 ? 'personal' : 'very personal'}, one level at a time, if ${both ? 'you both say' : 'everyone says'} yes.`;
  return `${how}${guess ? (both ? ' Guess each other’s answers first.' : ' Others guess before you answer.') : ''}`;
};
const ABOUT = {
  act: 'The actor sees the word and acts it out. Everyone else shouts guesses.',
  headsup: 'Hold your phone to your forehead. Everyone else gives you clues, without saying the word.',
};

/** What the host can choose about one game before it starts. */
export function Options({ view, net, game }: Screen & { game: GameId }) {
  if (game === 'deep') {
    const { group, rounds } = view.options;
    return (
      <>
        <Choice legend="Who’s here?" name="group" options={GROUPS} value={group} onPick={(g) => net.send({ type: 'set', group: g })} />
        <p class="choice-about">{group ? depthOf(group, rounds) : 'Until you say, questions stay light.'}</p>
        <Choice legend="Turns each" name="rounds" options={ROUNDS} value={`${rounds}`} onPick={(r) => net.send({ type: 'set', rounds: Number(r) as 1 | 2 | 3 })} />
      </>
    );
  }
  if (game !== 'charades') return null;
  const { charades } = view.options;
  const packs: { id: Pack | 'all'; name: string }[] = [{ id: 'all', name: 'A mix' }, ...PACKS.filter((p) => view.packs.includes(p.id))];
  return (
    <>
      <Choice legend="How to play" name="style" options={STYLES} value={charades.style} onPick={(style) => net.send({ type: 'set', style })} />
      <p class="choice-about">{ABOUT[charades.style]}</p>
      {hereNow(view) >= 4 && <Choice legend="Sides" name="sides" options={SIDES} value={charades.teams ? 'teams' : 'together'} onPick={(s) => net.send({ type: 'set', teams: s === 'teams' })} />}
      {packs.length > 1 && <Choice legend="Words" name="pack" options={packs} value={charades.pack} onPick={(pack) => net.send({ type: 'set', pack })} />}
    </>
  );
}

/** Which game a one-game room plays. Closed until asked for, so inviting people stays on top. */
export function GamePicker({ view, net }: Screen) {
  const [open, setOpen] = useState(false);
  const info = GAMES[view.game];
  return (
    <section class="picked" aria-label="Game">
      <div class="picked-head">
        <GameArt game={view.game} size={64} />
        <div><h2>{info.name}</h2><p>{info.line}</p></div>
        {isHost(view) && <button type="button" class="small-button" aria-expanded={open} onClick={() => setOpen(!open)}>Change</button>}
      </div>
      {open && isHost(view) && (
        <Choice
          legend="Pick a game" name="game" value={view.game} onPick={(game) => net.send({ type: 'set', game })}
          options={GAME_IDS.map((id) => ({ id, name: GAMES[id].name }))}
        />
      )}
      {isHost(view) && <Options view={view} net={net} game={view.game} />}
      {isHost(view) && <button type="button" class="link plain" onClick={() => net.send({ type: 'set', night: true })}>Make a night of it</button>}
    </section>
  );
}

/** The bottom of every results screen, the same for every game. */
export function FinalActions({ view, net, result }: Screen & { /** Null when there is nothing worth copying. */ result: (() => string) | null }) {
  const [note, setNote] = useState('');
  const { min, name } = GAMES[view.game];
  const here = hereNow(view);
  const short = here < min;
  if (view.night) {
    const last = view.night.at >= view.night.lineup.length - 1;
    return (
      <footer class="actions">
        {isHost(view) ? (
          <>
            <button type="button" class="button" onClick={() => net.send({ type: 'night.next', step: view.step })}>{last ? 'Wrap up the night' : 'What’s next'}</button>
            {!last && <button type="button" class="button quiet" onClick={() => net.send({ type: 'night.end', step: view.step })}>Call it a night</button>}
          </>
        ) : <p class="waiting">{nameOf(view, view.hostId ?? '')} carries on when everyone’s ready</p>}
      </footer>
    );
  }
  const copy = async () => setNote((await copyText(result!())) ? 'Result copied' : 'Could not copy on this browser');
  return (
    <footer class="actions">
      {result && <button type="button" class="button second" onClick={() => void copy()}>Copy result</button>}
      <p class="note" role="status">{note}</p>
      {isHost(view) ? (
        <>
          <button type="button" class="button" disabled={short && view.game !== 'sameish'} onClick={() => net.send(short ? { type: 'start', step: view.step, anyway: true } : { type: 'start', step: view.step })}>Play again</button>
          {short && <p class="waiting">{shortOf(view, here)}</p>}
          <button type="button" class="button quiet" onClick={() => net.send({ type: 'lobby' })}>Pick another game</button>
        </>
      ) : <p class="waiting">{nameOf(view, view.hostId ?? '')} can start another game</p>}
      <p class="sr-only">{name}</p>
    </footer>
  );
}

/** Why there are too few people, and what to do about it. */
export function shortOf(view: RoomView, here: number): string {
  const { min, name } = GAMES[view.game];
  if (view.game === 'sameish') return here === 1 ? 'On your own? Three bots can play. Two more people gets you the full game.' : `${min - here} more for the full game. Bluff needs three.`;
  return `${name} needs ${min - here} more ${min - here === 1 ? 'person' : 'people'}.`;
}

/** Asks the phone to stay awake while a game is on. Not every browser can, and that is fine. */
export function useAwake(on: boolean): void {
  useEffect(() => {
    if (!on || !navigator.wakeLock) return;
    let lock: WakeLockSentinel | null = null;
    let over = false;
    const ask = () => {
      if (document.visibilityState !== 'visible') return;
      navigator.wakeLock.request('screen').then((l) => { if (over) void l.release(); else lock = l; }, () => { /* battery saver, or not allowed */ });
    };
    ask();
    document.addEventListener('visibilitychange', ask);
    return () => {
      over = true;
      document.removeEventListener('visibilitychange', ask);
      void lock?.release();
    };
  }, [on]);
}

export function Notice({ children }: { children: ComponentChildren }) {
  return <p class="notice">{children}</p>;
}
