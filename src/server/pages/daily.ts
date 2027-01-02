import { BRAND } from '../../shared/brand';
import {
  buildProfile, dailyScore, dayLabel, firstLine, MIN_CROWD, shareText, type PastAnswer,
} from '../../shared/daily';
import { adUnit, type Ads } from '../ads';
import type { Day, PromptResult } from '../daily';
import { html, type Html } from '../html';
import { gameShell, sitePage } from './layout';

export const dailyGame = (canonical: string): Html => gameShell({
  canonical,
  title: `Daily | ${BRAND}`, script: 'daily',
  description: 'Five prompts a day, the same for everyone. Match the crowd on three and dodge it on two.',
});

const MODE = { match: 'Match', hide: 'Hide', bluff: 'Bluff' } as const;
const percent = (n: number, of: number) => Math.round((100 * n) / of);

/** What everyone said to one prompt. `day` is how many played that day. Used by results and archive pages alike. */
export function crowdList(r: PromptResult, day: number): Html {
  if (r.answers < MIN_CROWD) return day >= MIN_CROWD ? html`<p>Too few people answered this one to show numbers.</p>` : html``;
  if (!r.popular.length) return html`<p>No answer came up 5 times, so there is nothing to show.</p>`;
  return html`<ul class="crowd-list">${r.popular.map((a) => {
    const p = percent(a.count, r.answers);
    return html`<li><span class="crowd-answer">${a.label}</span><progress max="100" value="${p}" aria-hidden="true"></progress><span class="crowd-share">${p}%</span></li>`;
  })}</ul>`;
}

const reportLink = (day: string, r: PromptResult) =>
  r.popular.length ? html`<a class="report" href="/report?day=${day}&amp;prompt=${r.prompt.id}">Report an answer</a>` : '';

function mineLine(r: PromptResult): Html {
  if (!r.mine) return html`<p class="mine">You skipped this one.</p>`;
  const crowd = r.answers >= MIN_CROWD;
  const same = percent(r.mine.same, r.answers);
  const note = !r.mine.valid ? 'Not on the list'
    : !crowd ? (r.prompt.mode === 'hide' ? 'On the list' : '')
      : r.prompt.mode === 'hide' ? `${same}% gave it too` : `${same}% agreed`;
  return html`<p class="mine">You said <strong>${r.mine.text}</strong>${note && html` <span>${note}</span>`}</p>`;
}

export interface ResultsPage {
  day: Day;
  results: PromptResult[];
  history: PastAnswer[];
  closed: boolean;
  now: number;
  endsAt: number;
  /** The day before, if they played it. */
  yesterday: string | null;
  origin: string;
  ads: Ads | null;
}

/** Results are worth an ad only when there are real numbers to read. */
export const hasNumbers = (results: PromptResult[]): boolean => results.every((r) => r.answers >= MIN_CROWD);

const yesterdayLink = (day: string | null) => day && html`<p><a href="/daily/results?day=${day}">See yesterday’s final result</a></p>`;

/** Why there is no score yet. Plenty of people can play while one prompt is mostly skipped. */
function waiting(players: number, closed: boolean): string {
  if (players < MIN_CROWD) return `${firstLine(players, closed)}${closed ? '' : ` Scores open at ${MIN_CROWD} answers.`}`;
  return closed ? `${players} people played, but one prompt never reached ${MIN_CROWD} answers, so there’s no total.`
    : `${players} people have played. Your total opens once every prompt has ${MIN_CROWD} answers.`;
}

export function dailyResults(p: ResultsPage): Html {
  const rounds = p.results.map((r) => ({
    mode: r.prompt.mode,
    score: r.answers < MIN_CROWD ? null : r.mine ? dailyScore(r.prompt.mode, { valid: r.mine.valid, same: r.mine.same, answers: r.answers }) : 0,
  }));
  const scored = rounds.every((r) => r.score !== null);
  const total = rounds.reduce((t, r) => t + (r.score ?? 0), 0);
  const profile = p.closed ? null : buildProfile(p.history);
  return sitePage(
    { title: `Your daily results | ${BRAND}`, noindex: true, script: 'site', className: 'results', ads: p.ads, description: 'How your five answers compare with everyone else who played.' },
    html`<h1>${scored ? html`${total} <small>out of 500${p.closed ? '' : ' so far'}</small>` : p.closed ? 'Final results' : 'Answers in'}</h1>
<p class="lede">${dayLabel(p.day.day)}. ${scored
  ? p.closed ? 'Final. These numbers won’t change.' : `${p.day.players} people have played. Numbers move until the day closes.`
  : waiting(p.day.players, p.closed)}</p>
<div class="results-list">${p.results.map((r, i) => html`<section class="result ${r.prompt.mode}">
<p class="result-mode">${MODE[r.prompt.mode]}${rounds[i]!.score === null ? '' : html`<strong>${rounds[i]!.score}</strong>`}</p>
<h2>${r.prompt.text}</h2>${mineLine(r)}${crowdList(r, p.day.players)}${reportLink(p.day.day, r)}</section>`)}</div>
${profile && html`<section class="profile"><h2>How you think: ${profile.title}</h2><ul>${profile.facts.map((f) => html`<li>${f}</li>`)}</ul><p>Just for fun, from your own answers. It isn’t psychology.</p></section>`}
<div class="results-actions"><button class="button js-only" type="button" data-copy="${shareText(p.day.day, rounds, p.closed, p.origin)}">Copy result</button>
<p class="note" role="status" data-copy-note></p>
${p.closed ? html`<p><a href="/daily">Play today’s daily</a></p>`
  : html`<p data-countdown="${p.endsAt - p.now}">New prompts at 00:00 UTC.</p>
${yesterdayLink(p.yesterday)}`}</div>${adUnit(p.ads)}`,
  );
}

export const notPlayed = (closed: boolean, yesterday: string | null): Html => sitePage(
  { title: `Daily results | ${BRAND}`, noindex: true, description: 'Play the five daily prompts to see how your answers compare.' },
  closed
    ? html`<h1>You didn’t play that day</h1><p>Finished days are in the archive.</p><p><a class="button" href="/archive">Open the archive</a></p>`
    : html`<h1>Play first, then peek</h1><p>Results open once you’ve answered today’s five prompts.</p><p><a class="button" href="/daily">Play the daily</a></p>${yesterdayLink(yesterday)}`,
);

export function archiveIndex(days: { day: string; players: number; thin: boolean }[], canonical: string): Html {
  return sitePage(
    { title: `Daily archive | ${BRAND}`, canonical, noindex: days.every((d) => d.thin), description: 'Every finished daily, with the prompts and the real answers people gave. Nothing here is made up.' },
    html`<h1>Archive</h1>${days.length
      ? html`<p class="lede">Every finished daily and what people really said.</p><ul class="day-list">${days.map((d) => html`<li><a href="/archive/${d.day}">${dayLabel(d.day)}</a> <span>${d.players} ${d.players === 1 ? 'player' : 'players'}</span></li>`)}</ul>`
      : html`<p class="lede">No finished days yet.</p><p>Each daily appears here once it closes at 00:00 UTC, with the answers real players gave.</p><p><a class="button" href="/daily">Play today’s daily</a></p>`}`,
  );
}

/** A day earns a place in search with a real crowd and a note written by a person. */
export const isThin = (day: { players: number; full: boolean }, note: string | undefined): boolean => day.players < MIN_CROWD || !day.full || !note;

export function archiveDay(day: Day, results: PromptResult[], note: string | undefined, canonical: string, offered: Ads | null): Html {
  const thin = isThin({ ...day, full: hasNumbers(results) }, note);
  const ads = thin ? null : offered;
  return sitePage(
    {
      ads,
      title: `${dayLabel(day.day)} results | ${BRAND}`, canonical, noindex: thin,
      description: `What ${day.players} people answered to the five prompts on ${dayLabel(day.day)}, with final results.`,
    },
    html`<h1>${dayLabel(day.day)}</h1>
<p class="lede">${day.players < MIN_CROWD ? firstLine(day.players, true) : `Final results from ${day.players} people.`}</p>
${note && html`<section class="editor-note"><h2>What surprised us</h2><p>${note}</p></section>`}
<div class="results-list">${results.map((r, i) => html`<section class="result ${r.prompt.mode}"><p class="result-mode">${MODE[r.prompt.mode]}</p><h2>${r.prompt.text}</h2>${crowdList(r, day.players)}${reportLink(day.day, r)}</section>${i === 1 || i === 3 ? adUnit(ads) : ''}`)}</div>
<p><a href="/archive">All finished days</a></p>`,
  );
}

export const reportForm = (day: string, r: PromptResult): Html => sitePage(
  { title: `Report an answer | ${BRAND}`, noindex: true, description: 'Tell us about a public answer that should not be shown.' },
  html`<h1>Report an answer</h1><p>${r.prompt.text}</p>
<form method="post" action="/report"><input type="hidden" name="day" value="${day}"><input type="hidden" name="prompt" value="${r.prompt.id}">
<fieldset><legend>Which answer shouldn’t be shown?</legend>${r.popular.map((a, i) => html`<label class="choice"><input type="radio" name="answer" value="${a.key}"${i === 0 ? html` required` : ''}> ${a.label}</label>`)}</fieldset>
<button class="button" type="submit">Send report</button></form>`,
);

export const reportDone = (): Html => sitePage(
  { title: `Report sent | ${BRAND}`, noindex: true, description: 'Your report has been saved for a person to read.' },
  html`<h1>Report sent</h1><p>A person will read it and hide the answer if it breaks the rules.</p><p><a class="button" href="/daily">Back to the daily</a></p>`,
);
