import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { cleanText } from '../../shared/clean';
import { DURATIONS } from '../../shared/state';
import { Avatar } from './art';
import { useStill } from './hooks';
import { MyNotes } from './night';
import { FinalActions, GameArt } from './shell';
import { find, isHost, LockedIn, nameOf, Title, type Screen } from './ui';

// No sounds anywhere in this file, on purpose. People are talking.

const LEVELS = { 1: 'Level 1: light', 2: 'Level 2: personal', 3: 'Level 3: close' } as const;
const plain = (view: Screen['view'], id: string) => find(view, id)?.name ?? 'Someone';

function Frame({ view, net, children, actions }: Screen & { children: ComponentChildren; actions: ComponentChildren }) {
  const d = view.deep!;
  const away = d.spotlight !== '' && !find(view, d.spotlight)?.connected;
  const talking = view.phase === 'deepTalk' || view.phase === 'deepShow';
  const slow = useStill(view.step, DURATIONS.slowDeep) && d.spotlight !== '' && d.spotlight !== view.you;
  const silent = useStill(view.step, talking ? DURATIONS.slowTalk : DURATIONS.slowDeep);
  const canSkip = isHost(view) ? away || slow : d.spotlight === view.hostId && !away && silent;
  return (
    <main class="deep">
      <p class="round-label">{LEVELS[d.level]}</p>
      {d.fresh && <p class="notice">Someone new is here, so we’re back to level 1.</p>}
      {children}
      <footer class="actions">
        {actions}
        {canSkip && <button type="button" class="button quiet" onClick={() => net.send({ type: 'deep.skip', step: view.step })}>Carry on without {plain(view, d.spotlight)}</button>}
      </footer>
    </main>
  );
}

export function Ask({ view, net }: Screen) {
  const d = view.deep!;
  const mine = d.spotlight === view.you;
  const choose = (what: 'answer' | 'swap' | 'pass') => net.send({ type: `deep.${what}`, step: view.step, card: d.card! });
  if (!mine) {
    return (
      <Frame view={view} net={net} actions={<p class="waiting">Only {plain(view, d.spotlight)} can see the question yet</p>}>
        <div class="deep-stage"><Avatar seat={find(view, d.spotlight)?.seat ?? 0} size={130} off={!find(view, d.spotlight)?.connected} /><Title>{plain(view, d.spotlight)} has the spotlight</Title></div>
      </Frame>
    );
  }
  return (
    <Frame
      view={view} net={net} actions={(
        <>
          <button type="button" class="button" onClick={() => choose('answer')}>Answer</button>
          <div class="pair">
            <button type="button" class="button quiet" onClick={() => choose('swap')}>Swap</button>
            <button type="button" class="button quiet" onClick={() => choose('pass')}>Pass</button>
          </div>
        </>
      )}
    >
      <p class="how">Only you can see this. Swap it as often as you like, or pass.</p>
      <div class="deep-stage"><Title key={d.card} className="question">{d.question}</Title></div>
    </Frame>
  );
}

export function DeepGuess({ view, net }: Screen) {
  const d = view.deep!;
  const mine = d.spotlight === view.you;
  const [text, setText] = useState(d.yourGuess ?? '');
  const box = useRef<HTMLInputElement>(null);
  const sent = d.yourGuess !== undefined && cleanText(text) === d.yourGuess;
  const others = view.players.filter((p) => !p.left && p.connected && p.id !== d.spotlight).map((p) => p.id);
  useEffect(() => { box.current?.setAttribute('autocorrect', 'off'); }, []);
  const submit = (e: Event) => {
    e.preventDefault();
    if (text.trim() && !sent) net.send({ type: 'deep.guess', step: view.step, text });
  };
  return (
    <Frame view={view} net={net} actions={<LockedIn view={view} ids={others} done={d.guessed ?? []} word="guessed" />}>
      <Title className="question" focus={mine} id="question">{d.question}</Title>
      {mine ? (
        <>
          <p class="how">They’re guessing what you’ll say. Think about it, or start whenever you like.</p>
          <button type="button" class="button second" onClick={() => net.send({ type: 'deep.talk', step: view.step })}>Start talking</button>
        </>
      ) : (
        <form onSubmit={submit}>
          <label for="guess">What will {plain(view, d.spotlight)} say?</label>
          <input id="guess" ref={box} value={text} maxLength={40} autocomplete="off" spellcheck={false} enterkeyhint="done" aria-describedby="question" onInput={(e) => setText(e.currentTarget.value)} />
          <button type="submit" class={`button${sent ? ' is-locked' : ''}`} disabled={!text.trim()} aria-disabled={sent}>{sent ? 'Guess sent' : d.yourGuess ? 'Change guess' : 'Send guess'}</button>
        </form>
      )}
    </Frame>
  );
}

function Finish({ view, net, keep }: Screen & { keep: string }) {
  return <button type="button" class="button" onClick={() => net.send({ type: 'deep.done', step: view.step, ...(keep.trim() ? { keep } : {}) })}>I’m done</button>;
}

/** Off unless they ask for it, and only on their own phone. Nobody else is told. */
function KeepBox({ value, onInput }: { value: string; onInput: (text: string) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => { if (open) box.current?.focus(); }, [open]);
  if (!open) return <button type="button" class="link plain" onClick={() => setOpen(true)}>Use this later</button>;
  return (
    <form class="keep" onSubmit={(e) => { e.preventDefault(); box.current?.blur(); }}>
      <label for="keep">A few words to bring back later</label>
      <input id="keep" ref={box} value={value} maxLength={40} autocomplete="off" enterkeyhint="done" aria-describedby="keep-how" onInput={(e) => onInput(e.currentTarget.value)} />
      <p class="keep-how" id="keep-how">Everyone will see these words in a bonus question, and guess who said them. You can take them back any time before that.</p>
      <button type="button" class="link plain" onClick={() => { onInput(''); setOpen(false); }}>Don’t keep anything</button>
    </form>
  );
}

export function Talk({ view, net }: Screen) {
  const d = view.deep!;
  const mine = d.spotlight === view.you;
  const [keep, setKeep] = useState('');
  const name = plain(view, d.spotlight);
  return (
    <Frame
      view={view} net={net} actions={mine
        ? (d.guessing ? <button type="button" class="button" onClick={() => net.send({ type: 'deep.show', step: view.step })}>Show what they guessed</button> : <Finish view={view} net={net} keep={keep} />)
        : <p class="waiting">{d.guessing ? `${name} will show the guesses after` : `${name} taps when they’re done`}</p>}
    >
      <div class="deep-stage">
        <Title className="question">{d.question}</Title>
        <p class="speaking"><Avatar seat={find(view, d.spotlight)?.seat ?? 0} size={56} off={!find(view, d.spotlight)?.connected} />{mine ? 'Say it out loud. Take your time.' : `Listen to ${name}.`}</p>
      </div>
      {mine && d.canKeep && !d.guessing && <KeepBox value={keep} onInput={setKeep} />}
    </Frame>
  );
}

export function ShowGuesses({ view, net }: Screen) {
  const d = view.deep!;
  const mine = d.spotlight === view.you;
  const [keep, setKeep] = useState('');
  return (
    <Frame view={view} net={net} actions={mine ? <Finish view={view} net={net} keep={keep} /> : <p class="waiting">{plain(view, d.spotlight)} taps when they’re done</p>}>
      <Title>{mine ? 'They guessed you’d say' : `What we thought ${plain(view, d.spotlight)} would say`}</Title>
      <p class="how">{d.question}</p>
      <ul class="guess-list">
        {(d.guesses ?? []).map((g) => (
          <li key={g.by}><Avatar seat={find(view, g.by)?.seat ?? 0} size={38} /><span><b>{nameOf(view, g.by)}</b>{g.text}</span></li>
        ))}
      </ul>
      {mine && d.canKeep && <KeepBox value={keep} onInput={setKeep} />}
    </Frame>
  );
}

const DEEPER = { 1: 'Level 2 questions are more personal.', 2: 'Level 3 is for people who know each other well.', 3: '' };

export function Vote({ view, net }: Screen) {
  const d = view.deep!;
  const cast = (yes: boolean) => net.send({ type: 'deep.vote', step: view.step, yes });
  const people = view.players.filter((p) => !p.left).length;
  return (
    <Frame view={view} net={net} actions={<p class="waiting">{d.voted ?? 0} of {people} in. No answer counts as “Not yet”.</p>}>
      <div class="deep-stage">
        <Title>A level deeper?</Title>
        <p class="how">{DEEPER[d.level]} {people > 2 ? 'It only happens if everyone says yes. Nobody will see who said what.' : 'It only happens if you both say yes. With just two of you, staying here can give an answer away. That’s fine too.'}</p>
        <div class="pair votes">
          <button type="button" class={`button quiet${d.yourVote === true ? ' chosen' : ''}`} aria-pressed={d.yourVote === true} onClick={() => cast(true)}>Yes</button>
          <button type="button" class={`button quiet${d.yourVote === false ? ' chosen' : ''}`} aria-pressed={d.yourVote === false} onClick={() => cast(false)}>Not yet</button>
        </div>
      </div>
    </Frame>
  );
}

export function LevelCard({ view }: Screen) {
  const d = view.deep!;
  return <main class="deep"><div class="deep-stage"><GameArt game="deep" size={130} /><Title>{d.moved ? `Level ${d.level}` : 'Staying here'}</Title></div></main>;
}

export function DeepFinal({ view, net }: Screen) {
  return (
    <main class="final deep">
      <div class="winners"><GameArt game="deep" size={130} /></div>
      <Title>That’s all the questions</Title>
      <p class="how">{view.night ? 'The guesses are gone.' : 'Nothing you said was kept, and the guesses are gone.'} Carry on talking if you like.</p>
      <MyNotes view={view} net={net} />
      <FinalActions view={view} net={net} result={null} />
    </main>
  );
}
