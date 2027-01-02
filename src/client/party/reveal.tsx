import { useEffect, useRef, useState } from 'preact/hooks';
import type { Beat } from '../../shared/reveal';
import type { BluffSummary, HideSummary, MatchSummary } from '../../shared/scoring';
import type { RoomView } from '../../shared/view';
import { burst } from '../lib/burst';
import { play, reducedMotion } from '../lib/fx';
import { Avatar, ModeArt, MODES } from './art';
import { useReveal, useSlide, type Reveal as Progress } from './hooks';
import { find, isHost, nameOf, Person, Title, type Screen } from './ui';

export function Reveal(screen: Screen) {
  const { view, net } = screen;
  const r = view.round!;
  const result = r.result!;
  const stage = useRef<HTMLDivElement>(null);

  const shake = (strong: boolean) => {
    if (reducedMotion()) return;
    const d = strong ? 9 : 4;
    stage.current?.animate(
      [0, -d, d, -d / 2, d / 2, 0].map((x) => ({ transform: `translate(${x}px, ${Math.abs(x) / 2}px)` })),
      { duration: 300 },
    );
  };
  const collide = (index: number) => {
    if (result.mode !== 'hide' || reducedMotion()) return;
    const answer = result.cards[index]!.answer;
    const cards = result.cards.slice(0, index + 1).filter((c) => c.answer === answer)
      .map((c) => stage.current?.querySelector<HTMLElement>(`[data-card="${c.playerId}"]`)).filter((e) => !!e);
    const boxes = cards.map((c) => c.getBoundingClientRect());
    const mid = (f: (b: DOMRect) => number) => boxes.reduce((t, b) => t + f(b), 0) / boxes.length;
    const x = mid((b) => b.x);
    const y = mid((b) => b.y);
    cards.forEach((card, i) => {
      const dx = (x - boxes[i]!.x) * 0.7;
      const dy = (y - boxes[i]!.y) * 0.7;
      card.animate(
        [
          { transform: 'none', zIndex: 3 },
          { transform: `translate(${-dx * 0.25}px, ${-dy * 0.25}px)`, offset: 0.25, zIndex: 3 },
          { transform: `translate(${dx}px, ${dy}px) scale(1.06)`, offset: 0.45, zIndex: 3 },
          { transform: `translate(${-dx * 0.15}px, ${-dy * 0.15}px) rotate(${i % 2 ? 5 : -5}deg)`, offset: 0.7, zIndex: 3 },
          { transform: 'none', zIndex: 3 },
        ],
        { duration: 620, easing: 'ease-in-out' },
      );
    });
  };

  /** Keeps the action on screen when a small phone cannot fit every card. */
  const follow = (selector: string) => {
    const el = stage.current?.querySelector(selector);
    el?.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });
  };

  const onBeat = (b: Beat) => {
    if (b.kind === 'flip' && result.mode === 'hide') follow(`[data-card="${result.cards[b.index]!.playerId}"]`);
    if (b.kind === 'done') setTimeout(() => follow('.tally'), 30);
    if (b.kind === 'land') setTimeout(() => follow('.groups > :first-child'), 30);
    if (b.kind === 'card') play('pop', b.index);
    else if (b.kind === 'gather') play('whoosh');
    else if (b.kind === 'flip') play('flip', b.index);
    else if (b.kind === 'answer') play('whoosh');
    else if (b.kind === 'guesses' || b.kind === 'hold') play('drum');
    else if (b.kind === 'author') play('ta');
    else if (b.kind === 'crash') {
      collide(b.index);
      setTimeout(() => { play('crash'); shake(true); }, reducedMotion() ? 0 : 270);
    } else if (b.kind === 'land' && result.mode === 'match') {
      const size = result.groups[b.index]?.members.length ?? 1;
      const last = b.index === result.groups.length - 1;
      if (last && size > 1) {
        play('boom');
        shake(true);
        // After this beat has rendered, so the burst comes from where the group landed.
        setTimeout(() => burst(stage.current?.querySelector('.biggest'), 8 + size * 4), 60);
      } else play('land', b.index);
    }
  };
  const progress = useReveal(view, net.offset, onBeat);
  const mine = result.points[view.you];

  return (
    <main class={`reveal reveal-${result.mode}`}>
      <p class="mode-tag"><ModeArt mode={r.mode} size={28} />{MODES[r.mode].name}{r.double && <strong class="double">Double points</strong>}</p>
      <Title className="prompt small">{r.text}</Title>
      <div class="stage" ref={stage}>
        {result.mode === 'match' && <MatchReveal {...screen} result={result} progress={progress} />}
        {result.mode === 'hide' && <HideReveal view={view} result={result} progress={progress} />}
        {result.mode === 'bluff' && <BluffReveal view={view} result={result} progress={progress} />}
        {progress.done && result.noAnswer.length > 0 && (
          <p class="silent">No answer: {result.noAnswer.map((id) => nameOf(view, id)).join(', ')}</p>
        )}
      </div>
      <p class="sr-only" aria-live="polite">{progress.done ? spoken(view) : ''}</p>
      <footer class="actions">
        {progress.done && mine !== undefined && <p class="earned" data-testid="earned">You get <strong>{mine}</strong></p>}
        {isHost(view) ? (
          <button type="button" class={`button${progress.done ? '' : ' quiet'}`} disabled={view.paused} onClick={() => net.send({ type: 'next', round: r.index })}>
            {progress.done ? 'Show scores' : 'Skip ahead'}
          </button>
        ) : progress.done && <p class="waiting">{nameOf(view, view.hostId ?? '')} moves it on</p>}
      </footer>
    </main>
  );
}

/** The whole reveal in words, read out once it has finished. */
function spoken(view: RoomView): string {
  const r = view.round!.result!;
  const name = (id: string) => nameOf(view, id);
  if (r.mode === 'match') return r.groups.map((g) => `${g.label}: ${g.members.map((m) => name(m.playerId)).join(', ')}`).join('. ');
  if (r.mode === 'hide') {
    const word = { safe: 'safe', crash: 'crashed', invalid: 'not on the list' };
    return r.cards.map((c) => `${name(c.playerId)}: ${c.text}, ${word[c.status]}`).join('. ');
  }
  return r.items.map((i) => `${i.text}, by ${name(i.authorId)}`).join('. ');
}

function MatchReveal({ view, net, result, progress }: Screen & { result: MatchSummary; progress: Progress }) {
  const r = view.round!;
  const { beats, step, done } = progress;
  const shown = beats.slice(0, step + 1);
  const faceUp = shown.filter((b) => b.kind === 'card').length;
  const landed = done ? result.groups.length : shown.filter((b) => b.kind === 'land').length;
  const gathering = shown.some((b) => b.kind === 'gather');
  const holding = shown.at(-1)?.kind === 'hold';
  const root = useRef<HTMLDivElement>(null);
  const merging = done && isHost(view) && result.groups.length > 1;
  const [picked, setPicked] = useState<string | null>(null);
  useSlide(root, `${landed}|${gathering}|${result.groups.length}`);
  useEffect(() => setPicked(null), [result.groups.length]);

  const groups = result.groups.slice(0, landed).reverse();
  // Players are dealt in seat order, so the pile gives nothing away before it sorts itself.
  const pile = r.participants.flatMap((id) => {
    const g = result.groups.findIndex((x) => x.members.some((m) => m.playerId === id));
    const m = result.groups[g]?.members.find((x) => x.playerId === id);
    return m ? [{ ...m, group: g }] : [];
  });
  const order = pile.map((m) => m.playerId);
  const big = result.groups.at(-1)?.members.length ?? 0;
  const verdict = r.participants.length === 1 ? '' : big === r.participants.length ? 'One brain between you' : big === 1 && result.groups.length > 1 ? 'Nobody agreed on anything' : '';
  const tap = (id: string) => {
    if (!merging) return;
    play('tap');
    if (picked === null) setPicked(id);
    else if (picked === id) setPicked(null);
    else net.send({ type: 'merge', round: r.index, a: picked, b: id });
  };

  return (
    <div ref={root} class={`match-board${holding ? ' holding' : ''}`}>
      <ul class="groups">
        {groups.map((g) => {
          // Groups that tie for biggest share the honour.
          const biggest = landed === result.groups.length && g.members.length === big && big > 1;
          const each = result.points[g.members[0]!.playerId] ?? 0;
          const body = (
            <>
              <span class="group-head">
                <span class="group-label">{g.label}</span>
                <span class="group-points">{each > 0 ? `+${each}` : '0'}<span class="sr-only"> points each</span></span>
              </span>
              <span class="members">
                {g.members.map((m) => (
                  <span key={m.playerId} class="member" data-flip={m.playerId}>
                    <Avatar seat={find(view, m.playerId)?.seat ?? 0} size={28} />
                    <span>{nameOf(view, m.playerId)}{m.text.toLowerCase() !== g.label.toLowerCase() && <em> “{m.text}”</em>}</span>
                  </span>
                ))}
              </span>
            </>
          );
          return (
            <li key={g.id} class={`group${biggest ? ' biggest' : ''}${g.members.length === 1 ? ' solo' : ''}`} data-flip={`g-${g.id}`}>
              {merging ? <button type="button" aria-pressed={picked === g.id} onClick={() => tap(g.id)}>{body}</button> : <div>{body}</div>}
            </li>
          );
        })}
      </ul>
      {landed < result.groups.length && (
        <ul class={`pile${holding ? ' holding' : gathering ? ' gathering' : ''}`}>
          {pile.filter((m) => m.group >= landed).map((m) => {
            const up = order.indexOf(m.playerId) < faceUp;
            return (
              <li key={m.playerId} data-flip={m.playerId} class={`slip${up ? ' up' : ''}`}>
                {up ? <><Avatar seat={find(view, m.playerId)?.seat ?? 0} size={26} /><span>{m.text}</span></> : <span aria-hidden="true">?</span>}
              </li>
            );
          })}
        </ul>
      )}
      {landed === result.groups.length && verdict && <p class="tally">{verdict}</p>}
      {landed === result.groups.length && result.groups.length === 0 && <p class="empty">Nobody answered. Not one of you.</p>}
      {done && isHost(view) && (merging || r.canUndo) && (
        <div class="merge">
          {merging && <p>{picked ? 'Now tap the one it matches' : 'Same thing? Tap two groups to join them'}</p>}
          {r.canUndo && <button type="button" class="small-button" onClick={() => net.send({ type: 'undo', round: r.index })}>Undo join</button>}
        </div>
      )}
    </div>
  );
}

function HideReveal({ view, result, progress }: { view: RoomView; result: HideSummary; progress: Progress }) {
  const shown = progress.beats.slice(0, progress.step + 1);
  const flipped = progress.done ? result.cards.length : shown.filter((b) => b.kind === 'flip').length;
  const crashed = new Set(shown.filter((b) => b.kind === 'crash').map((b) => result.cards[b.index]!.answer));
  const safe = result.cards.filter((c) => c.status === 'safe').length;
  if (!result.cards.length) return <p class="empty">Nobody answered. Too well hidden.</p>;
  return (
    <>
      <ul class={`hide-board${result.cards.length > 6 ? ' many' : ''}`}>
        {result.cards.map((c, i) => {
          const up = i < flipped;
          const state = !up ? 'down' : c.status === 'invalid' ? 'invalid' : crashed.has(c.answer) ? 'crash' : 'safe';
          return (
            <li key={c.playerId} class={`flip-card ${state}`} data-card={c.playerId}>
              <div class="flip-inner">
                <span class="face back" aria-hidden="true"><ModeArt mode="hide" size={44} /></span>
                <span class="face front">{up && <><b class={c.text.length > 14 ? 'long' : ''}>{c.text}</b><small>{{ safe: 'Safe', crash: 'Crash!', invalid: 'Not on the list', down: '' }[state]}</small></>}</span>
              </div>
              <Person view={view} id={c.playerId} size={26} />
            </li>
          );
        })}
      </ul>
      {progress.done && <p class="tally">{safe === 0 ? 'No survivors' : safe === result.cards.length ? 'Everyone got away with it' : `${safe} got away with it`}</p>}
    </>
  );
}

function BluffReveal({ view, result, progress }: { view: RoomView; result: BluffSummary; progress: Progress }) {
  if (!result.items.length) return <p class="empty">Nobody answered. Suspicious.</p>;
  const beat = progress.beats[progress.step];
  const skipNote = result.skipped && <p class="notice">Fewer than 3 answers came in, so nobody guesses and nobody scores.</p>;
  if (progress.done || !beat) {
    return (
      <>
        {skipNote}
        {progress.done && (
          <ul class="bluff-list">
            {result.items.map((it) => {
              const fooled = it.guesses.filter((g) => !g.correct).length;
              return (
                <li key={it.authorId}>
                  <span class="guess-text">{it.text}</span>
                  <Person view={view} id={it.authorId} size={28} />
                  {!result.skipped && <span class="fooled">{fooled ? `Fooled ${fooled}` : it.guesses.length ? 'Busted' : 'No guesses'}</span>}
                </li>
              );
            })}
          </ul>
        )}
      </>
    );
  }
  const item = result.items[beat.index]!;
  const guessesOut = beat.kind !== 'answer';
  const named = beat.kind === 'author';
  const fooled = item.guesses.filter((g) => !g.correct);
  return (
    <>
      {skipNote}
      <div class="bluff-stage" key={beat.index}>
        <p class="count">{beat.index + 1} of {result.items.length}</p>
        <blockquote class="quote">{item.text}</blockquote>
        <ul class="accusations">
          {guessesOut && item.guesses.map((g) => (
            <li key={g.by} class={named ? (g.correct ? 'right' : 'wrong') : ''}>
              <Person view={view} id={g.by} size={28} /><span class="says">{g.by === view.you ? 'say' : 'says'}</span><Person view={view} id={g.guess} size={28} />
              {named && <b class="mark">{g.correct ? 'Yes' : 'Nope'}</b>}
            </li>
          ))}
        </ul>
        <div class={`culprit${named ? ' named' : ''}`}>
          {named ? (
            <>
              <Avatar seat={find(view, item.authorId)?.seat ?? 0} size={92} />
              <p><strong>{nameOf(view, item.authorId)}</strong>{fooled.length > 0 && <span class="stamp">Fooled {fooled.length}</span>}</p>
            </>
          ) : <><ModeArt mode="bluff" size={92} /><p>{guessesOut ? 'It was…' : 'Who wrote it?'}</p></>}
        </div>
      </div>
    </>
  );
}
