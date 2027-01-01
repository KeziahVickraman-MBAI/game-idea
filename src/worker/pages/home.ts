import { BRAND, TAGLINE } from '../../shared/brand';
import { html, type Html } from '../html';
import { sitePage } from './layout';

const PROBLEMS: Record<string, string> = {
  code: 'Room codes are four letters, like BKTR. Check it and try again.',
  busy: 'That was a lot of rooms in a minute. Wait a moment, then try again.',
};

export const home = (problem: string | null): Html => sitePage(
  { title: `${BRAND}: ${TAGLINE}`, script: 'site', className: 'home' },
  html`<h1>${TAGLINE}</h1>
${problem && Object.hasOwn(PROBLEMS, problem) ? html`<p class="notice" role="alert">${PROBLEMS[problem]}</p>` : ''}
<form method="post" action="/rooms"><button class="button" type="submit">Start a room</button></form>
<form method="get" action="/join" class="join-form"><label for="code">Got a code?</label>
<input id="code" name="code" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false" required>
<button class="button" type="submit">Join</button></form>`,
);
