import { render } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { cleanText } from '../../shared/clean';
import { dayLabel } from '../../shared/daily';
import type { Mode } from '../../shared/prompts';
import { play, unlockAudio } from '../lib/fx';
import { store } from '../lib/store';
import { reportErrors } from '../lib/oops';
import { trackViewport } from '../lib/viewport';
import { ModeArt, MODES } from '../party/art';
import { MuteButton, Title } from '../party/ui';

interface Today { day: string; endsAt: number; now: number; yesterday: string | null; prompts: { id: string; mode: Mode; text: string }[] }
type Problem = 'load' | 'closed' | 'slow' | 'send' | 'empty' | null;

const DRAFT = 'daily-draft';
const HINT = { match: 'What will most people say?', hide: 'What will hardly anyone say?', bluff: '' };

function readDraft(day: string): string[] {
  try {
    const saved = JSON.parse(store.get(DRAFT) ?? '') as { day: string; answers: string[] };
    if (saved.day === day && Array.isArray(saved.answers) && saved.answers.length === 5) return saved.answers.map(String);
  } catch { /* no draft */ }
  return ['', '', '', '', ''];
}

/** Counts from the time the server said was left, so a wrong clock on this device does not matter. */
function Closes({ ms }: { ms: number }) {
  const [end] = useState(() => Date.now() + ms);
  const minutes = () => Math.max(0, Math.ceil((end - Date.now()) / 60_000));
  const [left, setLeft] = useState(minutes);
  useEffect(() => {
    const id = setInterval(() => setLeft(minutes()), 15_000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- minutes() only reads end
  }, [end]);
  return <>New prompts in {Math.floor(left / 60)}h {String(left % 60).padStart(2, '0')}m.</>;
}

function Daily({ today, reload }: { today: Today; reload: () => void }) {
  const [answers, setAnswers] = useState(() => readDraft(today.day));
  const [at, setAt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem>(null);
  const box = useRef<HTMLInputElement>(null);
  const prompt = today.prompts[at]!;
  const last = at === today.prompts.length - 1;
  const text = answers[at]!;

  useEffect(() => { document.body.dataset.mode = prompt.mode; }, [prompt.mode]);
  useEffect(() => {
    box.current?.setAttribute('autocorrect', 'off');
    box.current?.focus({ preventScroll: true });
  }, [at]);

  const edit = (value: string) => {
    const next = answers.map((a, i) => (i === at ? value : a));
    setAnswers(next);
    store.set(DRAFT, JSON.stringify({ day: today.day, answers: next }));
  };
  const send = async () => {
    if (!answers.some((a) => cleanText(a))) return setProblem('empty');
    setBusy(true);
    setProblem(null);
    try {
      const res = await fetch('/api/daily', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ day: today.day, answers }) });
      if (res.ok) {
        store.remove(DRAFT);
        // A full page load, so results never share a page with the game.
        const { day } = (await res.json()) as { day?: string };
        location.assign(day ? `/daily/results?day=${day}` : '/daily/results');
        return;
      }
      setProblem(res.status === 409 ? 'closed' : res.status === 429 ? 'slow' : 'send');
    } catch {
      setProblem('send');
    }
    setBusy(false);
  };
  const forward = (e?: Event) => {
    e?.preventDefault();
    play('lock');
    if (last) void send();
    else setAt(at + 1);
  };

  if (problem === 'closed') {
    return (
      <main class="message">
        <Title>That day just closed</Title><p>It’s past 00:00 UTC, so those answers can’t be counted. Today’s prompts are ready.</p>
        <button type="button" class="button" onClick={reload}>Play today’s daily</button>
      </main>
    );
  }
  return (
    <>
      <header class="topbar">
        <a class="room-code daily-home" href="/">Daily</a>
        <p class="dots" role="img" aria-label={`Prompt ${at + 1} of 5`}>{today.prompts.map((p, i) => <i key={p.id} class={i < at ? 'past' : i === at ? 'now' : ''} />)}</p>
        <div class="topbar-end"><MuteButton /></div>
      </header>
      <main class="answer" key={at}>
        <p class="mode-tag"><ModeArt mode={prompt.mode} size={28} />{MODES[prompt.mode].name}: {HINT[prompt.mode]}</p>
        <Title focus={false} className="prompt" id="prompt">{prompt.text}</Title>
        <form onSubmit={forward}>
          <label class="sr-only" for="answer">Your answer</label>
          <input
            id="answer" ref={box} aria-describedby="prompt" value={text} maxLength={40} autocomplete="off" autocapitalize="off" spellcheck={false}
            enterkeyhint={last ? 'send' : 'next'} placeholder="Your answer" onInput={(e) => edit(e.currentTarget.value)}
          />
          <button type="submit" class="button" disabled={busy || (!last && !cleanText(text))}>{busy ? 'Sending…' : last ? 'Send all five' : 'Next'}</button>
        </form>
        {problem && (
          <p class="notice" role="alert">{{ empty: 'Answer at least one prompt first.', slow: 'Too many tries from your network. Wait a minute, then send again.', send: 'That didn’t send. Your answers are saved here, so try again.', load: '', closed: '' }[problem]}</p>
        )}
        <p class="daily-steps">
          {at > 0 && <button type="button" class="link plain" onClick={() => setAt(at - 1)}>Back</button>}
          {!last && !cleanText(text) && <button type="button" class="link plain" onClick={() => setAt(at + 1)}>Skip this one</button>}
        </p>
        <p class="daily-date">{dayLabel(today.day)}. One go a day, same five for everyone. <Closes ms={today.endsAt - today.now} /></p>
        {at === 0 && today.yesterday && <p class="daily-date"><a href={`/daily/results?day=${today.yesterday}`}>See yesterday’s final result</a></p>}
      </main>
    </>
  );
}

function App() {
  const [today, setToday] = useState<Today | null>(null);
  const [failed, setFailed] = useState(false);
  const [round, setRound] = useState(0);
  useEffect(() => {
    let live = true;
    fetch('/api/daily').then(async (r) => {
      if (!r.ok) throw new Error('bad status');
      const data = (await r.json()) as Today;
      if (live) { setToday(data); setFailed(false); }
    }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [round]);
  // A tab restored from the back button may belong to a player who has finished.
  useEffect(() => {
    const check = (e: PageTransitionEvent) => { if (e.persisted) location.reload(); };
    addEventListener('pageshow', check);
    return () => removeEventListener('pageshow', check);
  }, []);
  if (failed) return <main class="message"><Title>The prompts didn’t load</Title><button type="button" class="button" onClick={() => setRound(round + 1)}>Try again</button></main>;
  if (!today) return <main class="message"><p class="sr-only">Loading</p></main>;
  return <Daily key={today.day} today={today} reload={() => { setToday(null); setRound(round + 1); }} />;
}

const root = document.getElementById('app')!;
reportErrors('daily');
unlockAudio();
trackViewport();
root.replaceChildren();
render(<App />, root);
