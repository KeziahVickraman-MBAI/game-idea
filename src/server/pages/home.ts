import { BRAND, TAGLINE } from '../../shared/brand';
import { adUnit, type Ads } from '../ads';
import { html, type Html } from '../html';
import { sitePage } from './layout';

const PROBLEMS: Record<string, string> = {
  code: 'Room codes are four letters, like BKTR. Check it and try again.',
  busy: 'That was a lot of rooms in a minute. Wait a moment, then try again.',
};

export const home = (problem: string | null, canonical: string, ads: Ads | null): Html => sitePage(
  {
    title: `${BRAND}: ${TAGLINE}`, canonical, className: 'home', ads,
    description: 'A free party game for 3 to 8 people on their own phones. Match the crowd, dodge the crowd, then hide behind a bluff. No app and no account.',
  },
  html`<section class="hero"><h1>${TAGLINE}</h1>
<p class="lede">A party game for 3 to 8 people, each on their own phone. First you try to think like everyone else. Then you try not to. With two you can still play, without the Bluff rounds. On your own, three bots join in.</p>
${problem && Object.hasOwn(PROBLEMS, problem) ? html`<p class="notice" role="alert">${PROBLEMS[problem]}</p>` : ''}
<div class="start"><form method="post" action="/rooms"><button class="button" type="submit">Start a room</button></form>
<form method="get" action="/join" class="join-form"><label for="code">Got a code?</label>
<div class="join-row"><input id="code" name="code" maxlength="4" size="5" autocomplete="off" autocapitalize="characters" spellcheck="false" required><button class="button second" type="submit">Join</button></div></form></div></section>
<section class="modes" aria-label="The three kinds of round">
<article class="mode match"><img src="/art/match.svg" alt="" width="120" height="120"><div><h2>Match</h2><p>Name something you’d grab in a power cut. The more people who say what you said, the more you score.</p></div></article>
<article class="mode hide"><img src="/art/hide.svg" alt="" width="120" height="120"><div><h2>Hide</h2><p>Name a planet. Now you want to be the only one. Two people say Saturn? Both of them crash.</p></div></article>
<article class="mode bluff"><img src="/art/bluff.svg" alt="" width="120" height="120"><div><h2>Bluff</h2><p>What’s your go-to excuse? Answer so nobody can tell it’s you, then work out who wrote the rest.</p></div></article></section>
<section class="prose"><h2>Seven rounds, then it’s over</h2>
<p>One person starts a room and shares the link or the QR code. Everyone joins with a nickname. You get 12 seconds to answer, or 25 when you’re bluffing, and then the answers turn over one at a time. That’s the bit people shout at.</p>
<p>A game runs for seven rounds and the last one counts double. Then you see who won, who thinks alike, and who nobody can read. Play again if you like. It never starts by itself.</p>
<p><a href="/how-to-play">How to play, with worked examples</a></p></section>
<section class="daily-promo"><h2>No party tonight?</h2><p>The daily is five prompts, the same for everyone, once a day. See how your answers compare with everybody else who played.</p><a class="button" href="/daily">Play the daily</a></section>${adUnit(ads)}`,
);
