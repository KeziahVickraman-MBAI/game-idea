import { useEffect, useRef, useState } from 'preact/hooks';
import { BRAND } from '../../shared/brand';
import { GAME_IDS, GAMES, GROUPS, MOODS, NIGHT_LENGTHS, type GameId } from '../../shared/games/catalogue';
import type { RoomView } from '../../shared/view';
import { burst } from '../lib/burst';
import { copyText } from '../lib/copy';
import { play } from '../lib/fx';
import { Avatar } from './art';
import { recapImage, saveImage } from '../lib/picture';
import { Choice, GameArt, hereNow, Options } from './shell';
import { find, isHost, list, LockedIn, nameOf, Title, type Screen } from './ui';

const LENGTHS = NIGHT_LENGTHS.map((n) => ({ id: `${n}`, name: `${n} min` }));
const MOST_GAMES = 8;
const canPlay = (game: GameId, here: number) => here >= GAMES[game].min;

/** One game in the line-up. The host can change it to another, or take it out. */
function SlotRow({ view, net, index }: Screen & { index: number }) {
  const games = view.night!.lineup.map((x) => x.game);
  const game = games[index]!;
  const here = Math.max(2, hereNow(view));
  const set = (to: string) => {
    play('tap');
    net.send({ type: 'lineup', slots: games.map((g, i) => (i === index ? (to as GameId) : g)) });
  };
  return (
    <li>
      <GameArt game={game} size={48} />
      <span class="slot-name">{GAMES[game].name}{!canPlay(game, here) && <small>Needs {GAMES[game].min}. We’ll skip it.</small>}</span>
      {isHost(view) && (
        <span class="slot-change">
          <span aria-hidden="true">Change</span>
          <select aria-label={`Game ${index + 1}, ${GAMES[game].name}. Change it`} value={game} onChange={(e) => set(e.currentTarget.value)}>
            {GAME_IDS.map((id) => <option key={id} value={id} disabled={!canPlay(id, here) && id !== game}>{GAMES[id].name}</option>)}
          </select>
        </span>
      )}
      {isHost(view) && games.length > 1 && (
        <button type="button" class="slot-out" aria-label={`Take out game ${index + 1}, ${GAMES[game].name}`} onClick={() => { play('tap'); net.send({ type: 'lineup', slots: games.filter((_, i) => i !== index) }); document.getElementById('tonight')?.focus(); }}>×</button>
      )}
    </li>
  );
}

/** The lobby's questions, and the line-up they make. */
export function NightSetup({ view, net }: Screen) {
  const night = view.night!;
  const host = isHost(view);
  const games = night.lineup.map((x) => x.game);
  const ready = games.length > 0;
  const here = Math.max(2, hereNow(view));
  /** One they don't have yet if there is one, and before Deep, which ends the night. They can change it after. */
  const add = () => {
    const at = games.at(-1) === 'deep' ? games.length - 1 : games.length;
    const able = GAME_IDS.filter((g) => canPlay(g, here) && g !== 'deep');
    const game = able.find((g) => !games.includes(g)) ?? able.find((g) => g !== games[at - 1]) ?? 'charades';
    play('tap');
    net.send({ type: 'lineup', slots: [...games.slice(0, at), game, ...games.slice(at)] });
  };
  return (
    <section class="picked" aria-label="The night">
      {host ? (
        <>
          <Choice legend="Who’s here?" name="group" options={GROUPS} value={view.options.group} onPick={(group) => net.send({ type: 'set', group })} />
          <Choice legend="What’s the mood?" name="mood" options={MOODS} value={night.mood} onPick={(mood) => net.send({ type: 'set', mood })} />
          <Choice legend="How long?" name="minutes" options={LENGTHS} value={night.minutes ? `${night.minutes}` : null} onPick={(m) => net.send({ type: 'set', minutes: Number(m) as 15 | 30 | 45 })} />
        </>
      ) : !ready && <p class="waiting">{nameOf(view, view.hostId ?? '')} is setting up the night</p>}
      {ready && (
        <div class="lineup">
          <div class="lineup-head"><h2 id="tonight" tabIndex={-1}>Tonight</h2><p>About {night.about} minutes</p></div>
          <ol>{games.map((_, i) => <SlotRow key={i} view={view} net={net} index={i} />)}</ol>
          {host && games.length < MOST_GAMES && (
            <button type="button" class="button quiet" onClick={add}>Add a game</button>
          )}
        </div>
      )}
      {host && <button type="button" class="link plain" onClick={() => net.send({ type: 'set', night: false })}>Just play one game</button>}
    </section>
  );
}

/** A small button, only on the phone of someone who kept words, so they can change their mind in any game. */
export function KeptButton({ view, net }: Screen) {
  const [open, setOpen] = useState(false);
  const card = useRef<HTMLDialogElement>(null);
  const any = view.notes.length > 0;
  useEffect(() => { if (open && any) card.current?.showModal(); else setOpen(false); }, [open, any]);
  if (!any) return null;
  return (
    <>
      <button type="button" class="icon-button" aria-label="Words you kept" onClick={() => setOpen(true)}>
        <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 3h12a1 1 0 0 1 1 1v17l-7-5-7 5V4a1 1 0 0 1 1-1z" /></svg>
      </button>
      {open && (
        <dialog class="kept" ref={card} aria-label="Words you kept" onClose={() => setOpen(false)}>
          <MyNotes view={view} net={net} />
          <button type="button" class="button second" onClick={() => card.current?.close()}>Close</button>
        </dialog>
      )}
    </>
  );
}

/** Words you kept in Deep. Only ever on your own phone. */
export function MyNotes({ view, net }: Screen) {
  if (!view.notes.length) return null;
  return (
    <section class="my-notes" aria-label="Kept for later">
      <h2>You kept this for later</h2>
      <p class="how">Only you can see it until it turns up in a bonus question.</p>
      <ul>{view.notes.map((n) => <li key={n.id}><span>“{n.text}”</span><button type="button" class="small-button" onClick={() => net.send({ type: 'note.forget', note: n.id })}>Take it back</button></li>)}</ul>
    </section>
  );
}

export function Bridge({ view, net }: Screen) {
  const night = view.night!;
  const host = isHost(view);
  const info = GAMES[view.game];
  const here = hereNow(view);
  const last = night.at === night.lineup.length - 1;
  const left = night.lineup.length - night.at - 1;
  // With two people, removing one is "Call it a night", and there's a button for that.
  const seated = view.players.filter((p) => !p.left);
  const away = seated.length > 2 ? seated.filter((p) => !p.connected) : [];
  const [sure, setSure] = useState<string | null>(null);
  const remove = (id: string) => {
    if (sure !== id) return setSure(id);
    net.send({ type: 'kick', playerId: id, away: true });
    document.getElementById('next-game')?.focus();
  };
  useEffect(() => { play('pop'); }, []);
  return (
    <main class="bridge">
      <div class="bridge-stage">
        <p class="round-label">{night.at === 0 ? 'First up' : last ? 'Last one' : 'Next up'}</p>
        <GameArt game={view.game} size={150} />
        <Title id="next-game">{info.name}</Title>
        <p class="lede">{info.how}</p>
      </div>
      {host && away.length > 0 && (
        <ul class="gone" aria-label="Away">
          {away.map((p) => <li key={p.id}><Avatar seat={p.seat} size={34} off /><span>{p.name} is away. Gone home?</span><button type="button" class="small-button" aria-label={`${sure === p.id ? 'Yes, remove' : 'Remove'} ${p.name}`} onClick={() => remove(p.id)}>{sure === p.id ? 'Yes, remove' : 'Remove'}</button></li>)}
        </ul>
      )}
      {host && view.game === 'charades' && <div class="picked"><Options view={view} net={net} game={view.game} /></div>}
      <footer class="actions">
        {host ? (
          <>
            {here < info.min && <p class="waiting">{info.name} needs {info.min - here} more.</p>}
            <button type="button" class="button" disabled={here < info.min} onClick={() => net.send({ type: 'start', step: view.step })}>Start {info.name}</button>
            <div class="pair">
              <button type="button" class="button quiet" onClick={() => net.send({ type: 'night.skip', step: view.step })}>Skip</button>
              <button type="button" class="button quiet" onClick={() => net.send({ type: 'night.end', step: view.step })}>Call it a night</button>
            </div>
          </>
        ) : <p class="waiting">{nameOf(view, view.hostId ?? '')} starts it when everyone’s ready</p>}
        {left > 0 && <p class="note">{left} more after this</p>}
      </footer>
    </main>
  );
}

export function BonusAsk({ view, net }: Screen) {
  const b = view.bonus!;
  const here = view.players.filter((p) => b.options.includes(p.id) && p.connected).map((p) => p.id);
  return (
    <main class="bonus">
      <p class="round-label">Bonus question</p>
      <Title className="question">{b.question}</Title>
      <div class={`bonus-options${b.options.length > 6 ? ' many' : ''}`} role="group" aria-label="Pick someone">
        {b.options.map((id) => (
          <button key={id} type="button" class={`bonus-face${b.yourPick === id ? ' chosen' : ''}`} aria-pressed={b.yourPick === id} onClick={() => { play('tap'); net.send({ type: 'bonus.pick', step: view.step, player: id }); }}>
            <Avatar seat={find(view, id)?.seat ?? 0} size={52} /><b>{id === view.you ? 'You' : nameOf(view, id)}</b>
          </button>
        ))}
      </div>
      {b.yours && view.notes[0] && (
        <div class="notice yours"><p>This one’s yours. Pick anyone, so nobody can tell.</p><button type="button" class="small-button" onClick={() => net.send({ type: 'note.forget', note: view.notes[0]!.id })}>Take it back</button></div>
      )}
      <footer class="actions">
        <LockedIn view={view} ids={here} done={b.picked} word="picked" />
        {isHost(view) && <button type="button" class="button quiet" onClick={() => net.send({ type: 'night.next', step: view.step })}>Skip this question</button>}
      </footer>
    </main>
  );
}

export function BonusReveal({ view, net }: Screen) {
  const b = view.bonus!;
  const answer = b.answer![0]!;
  const right = (b.picks ?? []).filter((p) => p.pick === answer && p.by !== answer).map((p) => p.by);
  const stage = useRef<HTMLDivElement>(null);
  useEffect(() => { play('pop'); burst(stage.current, 14); }, []);
  const host = isHost(view);
  return (
    <main class="bonus">
      <p class="how">{b.question}</p>
      <div class="bonus-stage" ref={stage}><Avatar seat={find(view, answer)?.seat ?? 0} size={140} /><Title>{answer === view.you ? 'It was you!' : `It was ${nameOf(view, answer)}!`}</Title></div>
      <p class="lede">{right.length ? `${list(right.map((id) => nameOf(view, id)))} got it.` : 'Nobody got it.'}</p>
      <footer class="actions">
        {host ? <button type="button" class="button" onClick={() => net.send({ type: 'night.next', step: view.step })}>Carry on</button> : <p class="waiting">Back to the night in a moment</p>}
      </footer>
    </main>
  );
}

export function recapText(view: RoomView, url: string): string {
  const { items, games } = view.recap!;
  return [
    `Our night on ${BRAND}`,
    ...(games.length ? [[...new Set(games)].map((g) => GAMES[g].name).join(', ')] : []),
    ...items.map((h) => `${h.title}: ${h.who.length ? `${list(h.who.map((w) => w.name))}. ` : ''}${h.text}`),
    url,
  ].join('\n');
}

export function Recap({ view, net }: Screen) {
  const { items } = view.recap!;
  const [note, setNote] = useState('');
  const stage = useRef<HTMLDivElement>(null);
  const people = view.players.filter((p) => !p.left);
  useEffect(() => { play('win'); burst(stage.current, 26); }, []);
  const copy = async () => setNote((await copyText(recapText(view, location.origin))) ? 'Recap copied' : 'Could not copy on this browser');
  const save = async () => {
    const how = await recapImage(view).then(saveImage).catch(() => 'failed' as const);
    setNote({ shared: '', saved: 'Image saved', failed: 'Could not save an image on this browser' }[how]);
  };
  return (
    <main class="final recap">
      <div class="winners" ref={stage}>{people.map((p) => <Avatar key={p.id} seat={p.seat} size={people.length > 4 ? 52 : 72} />)}</div>
      <Title>That’s the night</Title>
      {items.length === 0 && <p class="how">No highlights this time. Good company counts too.</p>}
      {items.length > 0 && (
        <section class="awards" aria-label="Highlights">
          {items.map((h, i) => (
            <div key={h.title} class={`award tone-${i % 3}`}>
              <h2>{h.title}</h2>
              {h.who.length > 0 && <p class="award-who">{h.who.map((w) => <span key={w.seat}><Avatar seat={w.seat} size={34} />{w.name}</span>)}</p>}
              <p class="award-why">{h.text}</p>
            </div>
          ))}
        </section>
      )}
      <footer class="actions">
        <div class="pair">
          <button type="button" class="button second" onClick={() => void copy()}>Copy</button>
          <button type="button" class="button second" onClick={() => void save()}>Save image</button>
        </div>
        <p class="note" role="status">{note}</p>
        {isHost(view) ? <button type="button" class="button quiet" onClick={() => net.send({ type: 'lobby' })}>Back to the room</button> : <p class="waiting">Thanks for playing</p>}
      </footer>
    </main>
  );
}
