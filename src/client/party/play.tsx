import { useEffect, useRef, useState } from 'preact/hooks';
import { cleanText } from '../../shared/clean';
import { play } from '../lib/fx';
import { Avatar, ModeArt, MODES } from './art';
import { find, LockedIn, Title, Timer, type Screen } from './ui';

export function ModeCard({ view }: Screen) {
  const r = view.round!;
  const mode = MODES[r.mode];
  useEffect(() => play('whoosh'), []);
  return (
    <main class="mode-card">
      <p class="round-label">Round {r.index + 1} of {r.total}{r.double && <strong class="double">Double points</strong>}</p>
      <ModeArt mode={r.mode} size={230} />
      <Title>{mode.name}</Title>
      <p class="goal">{mode.goal}</p>
      <p class="how">{mode.how}</p>
      {!r.participants.includes(view.you) && <p class="notice">You’re in from the next round.</p>}
    </main>
  );
}

const HINT = { match: 'What will most people say?', hide: 'What will nobody else say?', bluff: 'Write it so they can’t tell it’s you' };

export function Answer({ view, net }: Screen) {
  const r = view.round!;
  const { send, offset } = net;
  const saved = r.yourAnswer ?? '';
  const [text, setText] = useState(saved);
  const box = useRef<HTMLInputElement>(null);
  const playing = r.participants.includes(view.you);
  // Compare what the server would keep, or extra spaces would never count as locked.
  const locked = saved !== '' && cleanText(text) === saved;

  useEffect(() => {
    // As a property this is a boolean, where the string "off" means on. The attribute is unambiguous.
    box.current?.setAttribute('autocorrect', 'off');
  }, []);
  // On arrival, and again when a pause ends, since a disabled box loses focus.
  useEffect(() => { if (!view.paused) box.current?.focus({ preventScroll: true }); }, [view.paused]);

  // Time's up sends whatever is in the box. The server allows a second for it to arrive.
  const latest = useRef({ text, saved });
  latest.current = { text, saved };
  useEffect(() => {
    if (view.endsAt === null || !playing) return;
    const id = setTimeout(() => {
      const now = latest.current;
      if (cleanText(now.text) && cleanText(now.text) !== now.saved) send({ type: 'answer', round: r.index, text: now.text });
    }, Math.max(0, view.endsAt - Date.now() - offset));
    return () => clearTimeout(id);
  }, [view.endsAt, offset, send, playing, r.index]);

  const submit = (e: Event) => {
    e.preventDefault();
    if (!text.trim() || locked) return;
    play('lock');
    send({ type: 'answer', round: r.index, text });
  };

  return (
    <main class="answer">
      <Timer view={view} net={net} length={r.mode === 'bluff' ? 25 : 12} />
      <p class="mode-tag"><ModeArt mode={r.mode} size={28} />{MODES[r.mode].name}: {HINT[r.mode]}</p>
      <Title focus={!playing} className="prompt" id="prompt">{r.text}</Title>
      {playing ? (
        <form onSubmit={submit}>
          <label class="sr-only" for="answer">Your answer</label>
          <input
            id="answer" ref={box} aria-describedby="prompt" value={text} maxLength={40} autocomplete="off" autocapitalize="off" spellcheck={false}
            enterkeyhint="done" placeholder="Your answer" disabled={view.paused}
            onInput={(e) => setText(e.currentTarget.value)}
          />
          <button type="submit" class={`button${locked ? ' is-locked' : ''}`} disabled={!text.trim() || view.paused} aria-disabled={locked}>
            {locked ? 'Locked in' : saved ? 'Change answer' : 'Lock it in'}
          </button>
          <p class="sr-only" role="status">{locked ? 'Locked in. You can change it until time runs out.' : ''}</p>
        </form>
      ) : <p class="notice">You’re watching this one. You play from the next round.</p>}
      <LockedIn view={view} ids={r.active} />
    </main>
  );
}

export function Guess({ view, net }: Screen) {
  const r = view.round!;
  const items = r.guessItems ?? [];
  const firstOpen = items.findIndex((i) => i.guess === null);
  const [chosen, setChosen] = useState<number | null>(null);
  const at = chosen ?? firstOpen;
  const item = items[at];
  const guess = (playerId: string) => {
    if (!item) return;
    play('lock');
    net.send({ type: 'guess', round: r.index, slot: item.slot, playerId });
    setChosen(null);
  };
  return (
    <main class="guess">
      <Timer view={view} net={net} length={30} />
      {item ? (
        <>
          <p class="mode-tag"><ModeArt mode="bluff" size={28} />Answer {at + 1} of {items.length}</p>
          <Title key={at} className="guess-title">Who wrote this?</Title>
          <p class="how asked">{r.text}</p>
          <blockquote class="quote">{item.text}</blockquote>
          <div class="suspects" role="group" aria-label="Who wrote this?">
            {r.participants.filter((id) => id !== view.you).map((id) => {
              const p = find(view, id)!;
              return (
                <button type="button" key={id} disabled={view.paused} aria-pressed={item.guess === id} onClick={() => guess(id)}>
                  <Avatar seat={p.seat} size={40} off={!p.connected} /><span>{p.name}</span>
                </button>
              );
            })}
          </div>
        </>
      ) : items.length ? (
        <>
          <Title>Guesses in</Title>
          <p class="how">Tap one to change it.</p>
          <ul class="my-guesses">
            {items.map((i) => (
              <li key={i.slot}>
                <button type="button" onClick={() => setChosen(i.slot)}>
                  <span class="guess-text">{i.text}</span>
                  <span class="guess-who"><Avatar seat={find(view, i.guess!)?.seat ?? 0} size={30} />{find(view, i.guess!)?.name}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <ModeArt mode="bluff" size={150} />
          <Title>They’re guessing</Title>
          <p class="how">{r.participants.includes(view.you) ? 'You didn’t send an answer, so you sit this one out.' : 'You play from the next round.'}</p>
        </>
      )}
      <LockedIn view={view} ids={r.active} />
    </main>
  );
}
