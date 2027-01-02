import qrcode from 'qrcode-generator';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { BRAND } from '../../shared/brand';
import { GAMES } from '../../shared/games/catalogue';
import { rank, type Award } from '../../shared/scoring';
import type { RoomView } from '../../shared/view';
import { burst } from '../lib/burst';
import { copyText } from '../lib/copy';
import { play } from '../lib/fx';
import { store } from '../lib/store';
import { Avatar } from './art';
import { NightSetup } from './night';
import { FinalActions, GamePicker, hereNow, shortOf } from './shell';
import { guestHistory, type Connection } from './socket';
import { find, isHost, nameOf, Title, type Screen } from './ui';

export function Join({ net, code }: { net: Connection; code: string }) {
  const [name, setName] = useState(store.get('name') ?? '');
  const info = net.joinInfo!;
  if (info.full) {
    return (
      <main class="message">
        <Title>This room is full</Title><p>Eight players is the limit.</p>
        <button type="button" class="button" onClick={net.retry}>Try again</button><a class="link" href="/">Start your own room</a>
      </main>
    );
  }
  const problem = net.error && { badName: 'Use at least one letter or number.', full: 'The last seat just went. Try again in a bit.' }[net.error.code as string];
  const submit = (e: Event) => {
    e.preventDefault();
    if (!name.trim()) return;
    play('lock');
    store.set('name', name.trim());
    if (!info.players) guestHistory.opening = true;
    net.send({ type: 'join', name, returning: guestHistory.played() });
  };
  return (
    <main class="join">
      <p class="big-code" aria-label={`Room ${code.split('').join(' ')}`}>{code}</p>
      <Title focus={false}>What should we call you?</Title>
      <form onSubmit={submit}>
        <label for="name">Nickname</label>
        <input
          id="name" value={name} maxLength={16} autocomplete="nickname" autocapitalize="words" spellcheck={false} enterkeyhint="go" required
          aria-describedby={problem ? 'name-problem' : undefined} onInput={(e) => setName(e.currentTarget.value)}
        />
        {problem && <p class="notice" role="alert" id="name-problem">{problem}</p>}
        <button type="submit" class="button" disabled={!name.trim()}>{info.players ? 'Join the room' : 'Open the room'}</button>
      </form>
      {info.playing && <p class="how">{info.game === 'sameish' ? 'A game is on. You’ll play from the next round.' : `They’re playing ${GAMES[info.game].name}. Come straight in.`}</p>}
    </main>
  );
}

function QrCode({ text }: { text: string }) {
  const { path, size } = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    const n = qr.getModuleCount();
    let d = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`;
    return { path: d, size: n + 8 };
  }, [text]);
  return <svg class="qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label="QR code for the room link"><rect width={size} height={size} fill="#fff" /><path d={path} fill="#1a1036" /></svg>;
}

export function Lobby({ view, net }: Screen) {
  const link = `${location.origin}/r/${view.code}`;
  const [note, setNote] = useState('');
  const here = hereNow(view);
  const host = isHost(view);
  const { min } = GAMES[view.game];
  const small = view.game === 'sameish';
  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: BRAND, text: `Play ${BRAND} with us. Room ${view.code}`, url: link });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return;
      }
    }
    setNote((await copyText(link)) ? 'Link copied' : `Copy this: ${link}`);
  };
  return (
    <main class="lobby">
      <Title className="sr-only">Room {view.code.split('').join(' ')}</Title>
      <section class="invite" aria-label="Invite people">
        <div><p class="big-code" aria-hidden="true">{view.code}</p><p class="host-name">{location.host}</p></div>
        <QrCode text={link} />
        <button type="button" class="button second" onClick={() => void share()}>Share the link</button>
        <p class="note" role="status">{note}</p>
      </section>
      <section aria-labelledby="who">
        <h2 id="who">{view.players.length} of 8 players</h2>
        <ul class="crowd">
          {view.players.map((p) => (
            <li key={p.id} class={p.connected ? '' : 'away'}>
              <Avatar seat={p.seat} size={52} off={!p.connected} />
              <span class="crowd-name">{p.name}</span>
              <span class="crowd-role">{p.id === view.hostId ? 'Host' : p.id === view.you ? 'You' : p.connected ? '' : 'Away'}</span>
              {host && p.id !== view.you && <button type="button" class="remove" aria-label={`Remove ${p.name}`} onClick={() => net.send({ type: 'kick', playerId: p.id })}>×</button>}
            </li>
          ))}
        </ul>
      </section>
      {view.night ? <NightSetup view={view} net={net} /> : <GamePicker view={view} net={net} />}
      <footer class="actions">
        {view.night ? <NightStart view={view} net={net} here={here} /> : host ? (
          <>
            {here < min && <p class="waiting">{shortOf(view, here)}</p>}
            {here < min && small
              ? <button type="button" class="button second" onClick={() => net.send({ type: 'start', step: view.step, anyway: true })}>{here === 1 ? 'Play with bots' : 'Start anyway'}</button>
              : <button type="button" class="button" disabled={here < min} onClick={() => net.send({ type: 'start', step: view.step })}>Start the game</button>}
          </>
        ) : <p class="waiting">{here < min ? `${min - here} more to start` : `Waiting for ${nameOf(view, view.hostId ?? '')} to start`}</p>}
      </footer>
    </main>
  );
}

function NightStart({ view, net, here }: Screen & { here: number }) {
  const ready = view.night!.lineup.length > 0;
  if (!isHost(view)) return <p class="waiting">{here < 2 ? 'One more to start' : `Waiting for ${nameOf(view, view.hostId ?? '')} to start`}</p>;
  return (
    <>
      {here < 2 ? <p class="waiting">A night needs at least two of you.</p> : !ready && <p class="waiting">Answer the three questions to see the line-up.</p>}
      <button type="button" class="button" disabled={here < 2 || !ready} onClick={() => net.send({ type: 'start', step: view.step })}>Start the night</button>
    </>
  );
}

export function Scores({ view }: Screen) {
  const r = view.round!;
  const gained = r.result!.points;
  const people = view.players.filter((p) => !p.left);
  const table = rank(Object.fromEntries(people.map((p) => [p.id, p.score])));
  const top = Math.max(1, ...table.map((e) => e.score));
  const next = r.index === r.total - 2;
  return (
    <main class="scores">
      <Title>Scores</Title>
      <ol class="table">
        {table.map((e, i) => (
          <li key={e.id} class={e.id === view.you ? 'you' : ''} style={{ animationDelay: `${i * 60}ms` }}>
            <span class="place">{e.rank}</span>
            <Avatar seat={find(view, e.id)!.seat} size={36} off={!find(view, e.id)!.connected} />
            <span class="who">{nameOf(view, e.id)}</span>
            <span class="gain">{gained[e.id] ? `+${gained[e.id]}` : ''}</span>
            <strong>{e.score}</strong>
            <i class="bar" style={{ transform: `scaleX(${e.score / top})` }} aria-hidden="true" />
          </li>
        ))}
      </ol>
      {next && <p class="double lone">Last round is worth double</p>}
    </main>
  );
}

const AWARDS: Record<Award['kind'], { title: string; why: (n: number) => string }> = {
  inSync: { title: 'Most in sync', why: (n) => `Matched ${n} times` },
  hardToRead: { title: 'Hardest to read', why: (n) => `Fooled people ${n} times` },
  loneWolf: { title: 'Lone wolf', why: (n) => (n === 0 ? 'No matches all game' : `Only ${n} ${n === 1 ? 'match' : 'matches'} all game`) },
};

const plainName = (v: RoomView, id: string) => find(v, id)?.name ?? 'Someone';

export function resultText(view: RoomView, url: string): string {
  const { ranking, awards } = view.final!;
  const bots = ranking.filter((e) => find(view, e.id)?.bot).length;
  return [
    `${GAMES.sameish.name}, ${bots ? `${ranking.length - bots} against ${bots} bots` : `${ranking.length} players`}`,
    ...ranking.map((e) => `${e.rank}. ${plainName(view, e.id)} ${e.score}`),
    ...awards.map((a) => `${AWARDS[a.kind].title}: ${a.players.map((id) => plainName(view, id)).join(' and ')}`),
    url,
  ].join('\n');
}

export function Final({ view, net }: Screen) {
  const { ranking, awards } = view.final!;
  const podium = useRef<HTMLDivElement>(null);
  useEffect(() => { play('win'); burst(podium.current, 26); }, []);
  const winners = ranking.filter((e) => e.rank === 1);
  const names = winners.map((w) => (w.id === view.you ? 'you' : plainName(view, w.id)));
  const title = !winners.length ? 'Ended early' : winners[0]!.score === 0 ? 'Nobody scored'
    : winners.length === 1 ? (winners[0]!.id === view.you ? 'You win!' : `${names[0]} wins!`)
      : winners.length === ranking.length ? 'Everyone ties!' : `${cap(names.join(' and '))} tie!`;
  return (
    <main class="final">
      <div class="winners" ref={podium}>{winners.slice(0, 3).map((w) => <Avatar key={w.id} seat={find(view, w.id)?.seat ?? 0} size={winners.length > 1 ? 84 : 120} />)}</div>
      <Title>{title}</Title>
      {!winners.length && <p class="how">No round was finished, so there are no scores.</p>}
      <ol class="table">
        {ranking.map((e) => (
          <li key={e.id} class={e.id === view.you ? 'you' : ''}>
            <span class="place">{e.rank}</span><Avatar seat={find(view, e.id)!.seat} size={32} off={!find(view, e.id)!.connected} />
            <span class="who">{nameOf(view, e.id)}</span><strong>{e.score}</strong>
          </li>
        ))}
      </ol>
      {awards.length > 0 && (
        <section class="awards" aria-label="Awards">
          {awards.map((a) => (
            <div key={a.kind} class={`award ${a.kind}`}>
              <h2>{AWARDS[a.kind].title}</h2>
              <p class="award-who">{a.players.map((id) => <span key={id}><Avatar seat={find(view, id)?.seat ?? 0} size={34} />{nameOf(view, id)}</span>)}</p>
              <p class="award-why">{AWARDS[a.kind].why(a.value)}</p>
            </div>
          ))}
        </section>
      )}
      <FinalActions view={view} net={net} result={winners.length ? () => resultText(view, location.origin) : null} />
    </main>
  );
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function Paused({ view, net }: Screen) {
  const here = view.players.filter((p) => p.connected && !p.left && !p.bot).length;
  const overlay = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  // Everything behind is out of reach until the game resumes.
  useEffect(() => {
    const behind = [...overlay.current!.parentElement!.children].filter((e): e is HTMLElement => e instanceof HTMLElement && e !== overlay.current);
    for (const e of behind) e.inert = true;
    card.current?.focus({ preventScroll: true });
    return () => {
      for (const e of behind) e.inert = false;
      // The answer box takes focus back by itself. Other screens get their heading, not nothing.
      setTimeout(() => { if (document.activeElement === document.body) document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true }); });
    };
  }, []);
  return (
    <div class="overlay" role="alertdialog" aria-modal="true" aria-labelledby="paused-title" aria-describedby="paused-why" ref={overlay}>
      <div class="overlay-card" ref={card} tabIndex={-1}>
        <h2 id="paused-title">Paused</h2>
        <p id="paused-why">{view.needs - here} more {view.needs - here === 1 ? 'player' : 'players'} needed. The game carries on as soon as someone is back.</p>
        <p class="how">Anyone can join with code <strong>{view.code}</strong></p>
        {isHost(view) && <button type="button" class="button second" onClick={() => net.send({ type: 'end' })}>End the game here</button>}
        <button type="button" class="link plain" onClick={() => net.send({ type: 'leave' })}>Leave the room</button>
      </div>
    </div>
  );
}
