import { BRAND, TAGLINE } from '../../shared/brand';
import { GAME_IDS, GAMES } from '../../shared/games/catalogue';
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
    description: 'Free party games for 2 to 8 people in the same room, each on their own phone. Say who’s there and how long you’ve got, and it runs the night. No app and no account.',
  },
  html`<section class="hero"><h1>${TAGLINE}</h1>
<p class="lede">Say who’s in the room, what the mood is and how long you’ve got. You get a line-up of games, one after another, and everyone plays on their own phone.</p>
${problem && Object.hasOwn(PROBLEMS, problem) ? html`<p class="notice" role="alert">${PROBLEMS[problem]}</p>` : ''}
<div class="start"><form method="post" action="/rooms" class="start-night"><input type="hidden" name="night" value="1"><button class="button" type="submit">Start a night</button></form>
<form method="get" action="/join" class="join-form"><label for="code">Got a code?</label>
<div class="join-row"><input id="code" name="code" maxlength="4" size="5" autocomplete="off" autocapitalize="characters" spellcheck="false" required><button class="button second" type="submit">Join</button></div></form></div></section>
<section class="one-game" aria-labelledby="one-game"><h2 id="one-game">Pick one game</h2>
<form method="post" action="/rooms"><fieldset class="game-cards"><legend class="sr-only">Which game?</legend>
${GAME_IDS.map((id, i) => html`<label class="game-card"><input class="sr-only" type="radio" name="game" value="${id}"${i === 0 ? html` checked` : ''}><img src="/art/${id}.svg" alt="" width="72" height="72"><span><b>${GAMES[id].name}</b>${GAMES[id].line}<small>${GAMES[id].min} to ${GAMES[id].max} people</small></span></label>`)}
</fieldset><button class="button" type="submit">Start a room</button></form>
<p>Sameish is best with three or more. With two you can still play, without the Bluff rounds. On your own, three bots join in.</p></section>
<section class="prose"><h2>How a night goes</h2>
<ol class="shape-of-it"><li><b>Warm up</b>Something quick that gets everybody laughing, or arguing about torches and flashlights.</li><li><b>Peak</b>Act things out, or crack a puzzle where everyone has a different clue and nobody can solve it alone.</li><li><b>Wind down</b>Questions worth answering, out loud. They only get personal if everyone says yes.</li></ol>
<p>Change any game you don’t fancy, skip one on the night, or stop whenever you like. At the end you get a card of the best bits. Then it’s over, and nothing starts by itself.</p>
<p><a href="/how-to-play">How to play all four games</a></p></section>
<section class="daily-promo"><h2>No party tonight?</h2><p>The Sameish daily is five prompts, the same for everyone, once a day. See how your answers compare with everybody else who played.</p><a class="button" href="/daily">Play the daily</a></section>${adUnit(ads)}`,
);
