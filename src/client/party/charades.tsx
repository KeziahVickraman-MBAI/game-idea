import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { BRAND } from '../../shared/brand';
import { burst } from '../lib/burst';
import { play } from '../lib/fx';
import { askTilt, canTilt, onNod } from '../lib/tilt';
import { Avatar } from './art';
import { DURATIONS } from '../../shared/state';
import { useSeconds, useStill } from './hooks';
import { FinalActions, GameArt } from './shell';
import { find, isHost, list, nameOf, Timer, Title, type Screen } from './ui';

const TEAM = ['Team Sun', 'Team Moon'];
/** Chosen on this phone, for this phone. */
let tilting = false;

const plain = (view: Screen['view'], id: string) => find(view, id)?.name ?? 'Someone';
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function Standing({ view }: { view: Screen['view'] }) {
  const c = view.charades!;
  if (!c.teams) {
    return <p class="standing"><strong>{c.score}</strong> {c.score === 1 ? 'word' : 'words'}. Target {c.target}.</p>;
  }
  return <p class="standing">{c.teams.map((t, i) => <span key={i} class={`side side-${i}`}>{TEAM[i]} <strong>{t.score}</strong></span>)}</p>;
}

const teamOf = (view: Screen['view'], id: string): number | null => {
  const at = view.charades!.teams?.findIndex((t) => t.players.includes(id)) ?? -1;
  return at < 0 ? null : at;
};

/** Which side this phone is on, and who with. */
function MyTeam({ view }: { view: Screen['view'] }) {
  const mine = teamOf(view, view.you);
  if (mine === null) return null;
  const mates = view.charades!.teams![mine]!.players.filter((id) => id !== view.you).map((id) => plain(view, id));
  return <p class="how">You’re on <strong>{TEAM[mine]}</strong>{mates.length ? ` with ${list(mates)}` : ''}.</p>;
}

export function Ready({ view, net }: Screen) {
  const c = view.charades!;
  const mine = c.performer === view.you;
  const away = !find(view, c.performer)?.connected;
  const team = teamOf(view, c.performer);
  const [tilt, setTilt] = useState(tilting);
  const [note, setNote] = useState('');
  const slow = useStill(view.step, DURATIONS.slow);
  useEffect(() => play('whoosh'), []);
  const headsup = c.style === 'headsup';
  const skip = () => net.send({ type: 'charades.skip', step: view.step });
  const toggle = async () => {
    tilting = !tilt && (await askTilt());
    setTilt(tilting);
    setNote(tilting ? 'Nod down for got it, up for pass. The buttons still work.' : tilt ? '' : 'Your phone said no to motion. The buttons work just as well.');
  };
  return (
    <main class="turn-card">
      <p class="round-label">{team === null ? `Turn ${c.turn} of ${c.total}` : TEAM[team]}</p>
      <Avatar seat={find(view, c.performer)?.seat ?? 0} size={120} off={away} />
      <Title>{mine ? 'You’re up' : `${nameOf(view, c.performer)}’s turn`}</Title>
      {mine
        ? <p class="how">{headsup ? 'Press start, then hold your phone to your forehead with the screen facing out. They give you clues.' : 'You’ll see a word. Act it out without talking, and keep your screen to yourself.'}</p>
        : <p class="how">{team !== null && teamOf(view, view.you) !== team ? 'Not your team. Watch, and keep quiet if you can.' : headsup ? 'Look at their phone and give clues. Don’t say the word.' : 'Look up. Shout out what you think it is.'}</p>}
      <MyTeam view={view} />
      <Standing view={view} />
      <footer class="actions">
        {mine && headsup && canTilt() && <button type="button" class="button quiet" aria-pressed={tilt} onClick={() => void toggle()}>{tilt ? 'Tilt is on' : 'Use tilt as well'}</button>}
        {mine && <p class="note" role="status">{note}</p>}
        {mine && <button type="button" class="button" onClick={() => { play('lock'); net.send({ type: 'charades.begin', step: view.step }); }}>Start my 45 seconds</button>}
        {mine && <button type="button" class="button quiet" onClick={skip}>Sit this one out</button>}
        {!mine && ((isHost(view) ? away || slow : c.performer === view.hostId && !away && slow)
          ? <button type="button" class={`button${away ? '' : ' quiet'}`} onClick={skip}>Carry on without {plain(view, c.performer)}</button>
          : <p class="waiting">{away ? `${plain(view, c.performer)} is away` : `Waiting for ${plain(view, c.performer)} to start`}</p>)}
      </footer>
    </main>
  );
}

export function Countdown({ view, net }: Screen) {
  const c = view.charades!;
  const seconds = Math.max(1, useSeconds(view.endsAt, net.offset));
  useEffect(() => play('tick'), [seconds]);
  const mine = c.performer === view.you;
  return (
    <main class="turn-card countdown">
      <p class="big-count" aria-hidden="true" key={seconds}>{seconds}</p>
      <Title>{mine ? (c.style === 'headsup' ? 'Phone up, screen out' : 'Get ready') : `${nameOf(view, c.performer)} is about to start`}</Title>
    </main>
  );
}

/** Makes the word as big as its box allows, whatever the phone. */
function BigWord({ text }: { text: string }) {
  const box = useRef<HTMLDivElement>(null);
  const word = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    const fit = () => {
      const b = box.current!;
      const w = word.current!;
      let size = Math.min(b.clientHeight * 0.8, b.clientWidth * 0.5);
      // Whole words only, so a long one shrinks the text rather than breaking.
      for (w.style.fontSize = `${size}px`; size > 20 && (w.scrollWidth > b.clientWidth || w.offsetWidth > b.clientWidth || w.offsetHeight > b.clientHeight); size *= 0.93) w.style.fontSize = `${size}px`;
      w.style.fontSize = `${size}px`;
    };
    fit();
    void document.fonts?.ready.then(() => { if (word.current) fit(); });
    // The box settles after the window does, so watch the box.
    const watch = new ResizeObserver(fit);
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, [text]);
  return <div class="big-word" ref={box}><h1 ref={word}>{text}</h1></div>;
}

export function Acting({ view, net }: Screen) {
  const c = view.charades!;
  const mine = c.performer === view.you;
  const { send } = net;
  const { step } = view;
  const { card, got = 0 } = c;
  const counted = useRef(got);
  useEffect(() => {
    if (got > counted.current) play('ta');
    counted.current = got;
  }, [got]);

  // Our own count of cards, so a quick second tap is for the next word and never for the same one.
  const marked = useRef(-1);
  const mark = (yes: boolean) => {
    if (card === undefined || marked.current >= card) return;
    marked.current = card;
    if (!yes) play('tap');
    send({ type: 'charades.mark', step, card, got: yes });
  };
  const latest = useRef(mark);
  latest.current = mark;
  const headsup = mine && c.style === 'headsup';
  useEffect(() => (headsup && tilting ? onNod((nod) => latest.current(nod === 'got')) : undefined), [headsup]);
  // A lost message must not leave the buttons dead.
  useEffect(() => { if (net.online) marked.current = -1; }, [net.online]);

  const buttons = (
    <div class="marks">
      <button type="button" class="mark-pass" onClick={() => mark(false)}>Pass</button>
      <button type="button" class="mark-got" onClick={() => mark(true)}>Got it</button>
    </div>
  );
  if (headsup) {
    return (
      <main class="headsup">
        <div class="turned">
          <Clock view={view} net={net} />
          <BigWord text={c.word ?? ''} />
          {buttons}
        </div>
      </main>
    );
  }
  if (mine) {
    return (
      <main class="acting">
        <Timer view={view} net={net} length={45} />
        <p class="mode-tag">Act it out. No talking.</p>
        <BigWord text={c.word ?? ''} />
        {/* Not in Heads up, where speaking it would give it away. */}
        <p class="sr-only" aria-live="polite">{c.word}</p>
        <p class="standing"><strong>{got}</strong> so far</p>
        {buttons}
      </main>
    );
  }
  const team = teamOf(view, c.performer);
  const rival = team !== null && teamOf(view, view.you) !== team;
  return (
    <main class="turn-card watching">
      <Timer view={view} net={net} length={45} />
      <Avatar seat={find(view, c.performer)?.seat ?? 0} size={130} off={!find(view, c.performer)?.connected} />
      <Title>{rival ? `${TEAM[team]} is guessing` : c.style === 'headsup' ? `Give ${plain(view, c.performer)} clues` : `What is ${plain(view, c.performer)} doing?`}</Title>
      <p class="how">{rival ? (c.next && teamOf(view, c.next) === teamOf(view, view.you) ? 'Enjoy the show. Your team is next.' : 'Enjoy the show.') : c.style === 'headsup' ? 'The word is on their phone. Don’t say it.' : 'Look up and shout.'}</p>
      <p class="got-count" role="status"><strong>{got}</strong> {got === 1 ? 'word' : 'words'}</p>
    </main>
  );
}

function Clock({ view, net }: Screen) {
  const seconds = useSeconds(view.endsAt, net.offset);
  useEffect(() => { if (seconds <= 5 && seconds > 0) play('tick'); }, [seconds]);
  return <p class="turned-clock" role="timer" aria-label={`${seconds} seconds left`}>{seconds}</p>;
}

export function TurnOver({ view, net }: Screen) {
  const c = view.charades!;
  const words = c.words ?? [];
  const got = words.filter((w) => w.got).length;
  const mine = c.performer === view.you;
  const can = mine || isHost(view);
  useEffect(() => play('crash'), []);
  return (
    <main class="turn-over">
      <Title>{got === 0 ? 'Time!' : `${mine ? 'You' : plain(view, c.performer)} got ${got}`}</Title>
      <Standing view={view} />
      <ul class="word-list" aria-label="Words this turn">
        {words.map((w, i) => (
          <li key={i} class={w.got ? 'got' : ''}>
            <span>{w.text}</span>
            {can
              ? <button type="button" class="small-button" aria-label={`${w.got ? 'Got it' : 'Missed'}: ${w.text}. Change`} onClick={() => net.send({ type: 'charades.fix', step: view.step, card: i, got: !w.got })}>{w.got ? 'Got it' : 'Missed'}</button>
              : <b>{w.got ? 'Got it' : 'Missed'}</b>}
          </li>
        ))}
      </ul>
      {can && words.length > 0 && <p class="how">Tapped the wrong one? Tap it here to fix it.</p>}
      <footer class="actions">
        {can
          ? <button type="button" class="button" onClick={() => net.send({ type: 'charades.next', step: view.step })}>{c.next ? `Next up: ${nameOf(view, c.next)}` : 'See how we did'}</button>
          : <p class="waiting">{c.next ? `Next up: ${nameOf(view, c.next)}` : 'That was the last turn'}</p>}
      </footer>
    </main>
  );
}

export function CharadesFinal({ view, net }: Screen) {
  const c = view.charades!;
  const turns = c.turns ?? [];
  const art = useRef<HTMLDivElement>(null);
  const beat = c.score >= c.target;
  const good = turns.length > 0 && (c.teams ? c.score > 0 : beat);
  useEffect(() => { if (good) { play('win'); burst(art.current, 26); } }, [good]);
  const title = !turns.length ? 'Ended early'
    : c.teams ? (c.winner === null || c.winner === undefined ? 'It’s a tie!' : `${TEAM[c.winner]} wins!`)
      : beat ? `${c.score} words. Target beaten!` : `${c.score} ${c.score === 1 ? 'word' : 'words'} between you`;
  const uneven = c.teams && c.teams[0]!.turns !== c.teams[1]!.turns;
  const text = () => [
    `Charades on ${BRAND}`, title,
    ...(c.teams ?? []).map((t, i) => `${TEAM[i]}: ${t.score}`),
    ...turns.map((t) => `${plain(view, t.player)} ${t.got}`), location.origin,
  ].join('\n');
  return (
    <main class="final">
      <div class="winners" ref={art}><GameArt game="charades" size={130} /></div>
      <Title>{title}</Title>
      {c.teams ? <Standing view={view} /> : turns.length > 0 && <p class="how">{beat ? `The target was ${c.target}.` : `The target was ${c.target}, so ${c.target - c.score} short.`}</p>}
      {uneven && turns.length > 0 && <p class="how">One team had more turns, so words per turn decides it.</p>}
      {(c.teams ? c.teams.map((t) => turns.filter((x) => t.players.includes(x.player))) : [turns]).map((list, side) => list.length > 0 && (
        <section key={side} class="team-turns" aria-label={c.teams ? TEAM[side] : 'Turns'}>
          {c.teams && <h2>{TEAM[side]}</h2>}
          <ol class="table">
            {list.map((t, i) => (
              <li key={i} class={t.player === view.you ? 'you' : ''}>
                <Avatar seat={find(view, t.player)?.seat ?? 0} size={32} off={!find(view, t.player)?.connected} />
                <span class="who">{cap(nameOf(view, t.player))}</span><strong>{t.got}</strong>
              </li>
            ))}
          </ol>
        </section>
      ))}
      <FinalActions view={view} net={net} result={turns.length ? text : null} />
    </main>
  );
}
