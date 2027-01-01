import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { parseCode } from '../../shared/code';
import { unlockAudio } from '../lib/fx';
import { seats } from '../lib/store';
import { reportErrors } from '../lib/oops';
import { trackViewport } from '../lib/viewport';
import { Answer, Guess, ModeCard } from './play';
import { Reveal } from './reveal';
import { Final, Join, Lobby, Paused, Scores } from './screens';
import { guestHistory, useRoom } from './socket';
import { MuteButton, Title, TopBar } from './ui';

function Message({ title, body, retry }: { title: string; body: string; retry?: () => void }) {
  return (
    <main class="message">
      <Title>{title}</Title><p>{body}</p>
      {retry && <button type="button" class="button" onClick={retry}>Play here</button>}
      <a class={retry ? 'link' : 'button'} href="/">Back to the start</a>
    </main>
  );
}

function App({ code }: { code: string }) {
  const net = useRoom(code);
  const { view, status } = net;
  const hosting = view?.hostId === view?.you;
  const phase = view?.phase;
  const alone = phase === 'lobby' && hosting && view?.players.length === 1;
  useEffect(() => { if (phase === 'final' && !hosting) guestHistory.mark(); }, [phase, hosting]);
  useEffect(() => { if (alone && guestHistory.opening) guestHistory.settle(); }, [alone]);

  // Phase names drive the page colour, so a mode is recognisable before anything is read.
  const mode = view?.round && phase !== 'scores' ? view.round.mode : 'base';
  useEffect(() => { document.body.dataset.mode = mode; }, [mode]);
  useEffect(() => scrollTo(0, 0), [phase, view?.round?.index]);

  // A blink should not flash a warning, so it waits a moment.
  const [lost, setLost] = useState(false);
  useEffect(() => {
    if (net.online) return setLost(false);
    const id = setTimeout(() => setLost(true), 1500);
    return () => clearTimeout(id);
  }, [net.online]);

  if (status === 'gone') return <Message title="No room here" body="It may have expired, or the code is mistyped." />;
  if (status === 'replaced') return <Message title="Open in another tab" body="You can only play from one tab at a time." retry={net.retry} />;
  if (status === 'kicked') return <Message title="You’re out of this room" body="The host removed you, or your seat went to someone else." />;
  if (status === 'left') return <Message title="You left" body="Thanks for playing." />;
  const banner = lost && <p class="banner" role="status">Reconnecting…</p>;
  if (status === 'join') return <>{banner}<div class="corner"><MuteButton /></div><Join net={net} code={code} /></>;
  if (!view) return <main class="message">{lost ? <><Title>Trying to reach the room…</Title><p>Check your signal. This keeps trying, and opens the room as soon as it can.</p><button type="button" class="button" onClick={net.retry}>Try now</button><a class="link" href="/">Back to the start</a></> : <p class="sr-only">Loading</p>}</main>;

  const screen = { view, net };
  const key = `${phase}-${view.round?.index ?? ''}`;
  return (
    <>
      {banner}
      <TopBar {...screen} />
      {phase === 'lobby' && <Lobby key={key} {...screen} />}
      {phase === 'modeCard' && <ModeCard key={key} {...screen} />}
      {phase === 'answering' && <Answer key={key} {...screen} />}
      {phase === 'guessing' && <Guess key={key} {...screen} />}
      {phase === 'reveal' && <Reveal key={key} {...screen} />}
      {phase === 'scores' && <Scores key={key} {...screen} />}
      {phase === 'final' && <Final key={key} {...screen} />}
      {view.paused && <Paused {...screen} />}
    </>
  );
}

const root = document.getElementById('app')!;
const code = parseCode(location.pathname.split('/')[2] ?? '');
reportErrors('party');
seats.sweep();
unlockAudio();
trackViewport();
root.replaceChildren();
render(code ? <App code={code} /> : <Message title="No room here" body="Room codes are four letters, like BKTR." />, root);
