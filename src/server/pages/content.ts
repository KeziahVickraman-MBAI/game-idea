import { BRAND } from '../../shared/brand';
import { adUnit, type Ads } from '../ads';
import { html, type Html } from '../html';
import { sitePage } from './layout';

const UPDATED = '2 January 2027';

export const howToPlay = (canonical: string, ads: Ads | null): Html => sitePage(
  { ads, title: `How to play | ${BRAND}`, canonical, className: 'prose-page', description: `The rules of ${BRAND}, with worked examples of Match, Hide and Bluff rounds and exactly how the points are counted.` },
  html`<h1>How to play</h1>
<p class="lede">You need 3 to 8 people, a phone each, and about ten minutes. With two you can still start, and on your own you can play three bots. Bluff needs three people, so those rounds are swapped for the other two kinds.</p>
<section><h2>Getting started</h2><ol><li>One person taps <strong>Start a room</strong> and shares the link, the QR code or the four-letter code.</li><li>Everyone opens it and picks a nickname. There’s nothing to install and no account.</li><li>The host starts the game. Seven rounds follow: Match, Hide, Match, Bluff, Match, Hide, Bluff. The last one is worth double.</li></ol></section>
<section class="rule match"><img src="/art/match.svg" alt="" width="96" height="96"><h2>Match: say what they’ll say</h2>
<p>Everyone answers the same prompt. You score for each other player who gave your answer, up to 100 if the whole group agrees.</p>
<h3>Example with 5 players</h3><p>Name something you’d grab in a power cut.</p>
<table><thead><tr><th scope="col">Player</th><th scope="col">Answer</th><th scope="col">Points</th></tr></thead><tbody>
<tr><td>Ana</td><td>torch</td><td>50</td></tr><tr><td>Ben</td><td>Flashlight</td><td>50</td></tr><tr><td>Chidi</td><td>a torch</td><td>50</td></tr><tr><td>Dee</td><td>phone</td><td>0</td></tr><tr><td>Elif</td><td>my cat</td><td>0</td></tr></tbody></table>
<p>“Torch” and “flashlight” count as the same thing. Ana matched 2 of the 4 other players, so she gets half of 100. Capitals, plurals and small typos are forgiven. If the game misses a match, the host can tap two groups to join them.</p></section>
<section class="rule hide"><img src="/art/hide.svg" alt="" width="96" height="96"><h2>Hide: be the only one</h2>
<p>Now there’s a short list of right answers and you want one nobody else picks. A valid answer that’s yours alone scores 100. Anything else scores 0.</p>
<h3>Example with 4 players</h3><p>Name a chess piece.</p>
<table><thead><tr><th scope="col">Player</th><th scope="col">Answer</th><th scope="col">Points</th></tr></thead><tbody>
<tr><td>Ana</td><td>queen</td><td>0</td></tr><tr><td>Ben</td><td>queen</td><td>0</td></tr><tr><td>Chidi</td><td>bishop</td><td>100</td></tr><tr><td>Dee</td><td>dragon</td><td>0</td></tr></tbody></table>
<p>Ana and Ben crashed into each other. Chidi was alone. There’s no dragon in chess.</p></section>
<section class="rule bluff"><img src="/art/bluff.svg" alt="" width="96" height="96"><h2>Bluff: don’t sound like you</h2>
<p>Everyone answers a question about themselves. Then you see up to three answers and guess who wrote each one. You get 50 points for every right guess, and 50 for every player who gets yours wrong.</p>
<h3>Example with 4 players</h3><p>What’s your most useless skill?</p>
<p>Ben writes “I can name every Pope”. Three people have to guess who wrote it. Two say Chidi and one says Ben, so Ben earns 100 for fooling two people. Ben also guesses three answers himself and gets one right, for 50 more. His round is worth 150.</p>
<p>It doesn’t have to be true. If you leave it blank, you sit the guessing out. If fewer than three people answer, nobody scores.</p></section>
<section><h2>When things go wrong</h2><ul><li>Refreshed or lost signal? Open the same link and you’re back in your seat.</li><li>If the host drops out, whoever has been connected longest takes over after 10 seconds.</li><li>Friends can join mid-game. They play from the next round, starting on 0.</li><li>With fewer than 3 people connected the game pauses until someone is back.</li></ul></section>
<section><h2>The daily</h2><p>Three Match prompts and two Hide prompts, the same for everyone, once a day. They change at 00:00 UTC. Match scores the share of players who agreed with you, and Hide scores the share who didn’t give your answer. Scores appear once a prompt has 30 answers, because a percentage of six people doesn’t mean much.</p></section>
<p><a class="button" href="/">Start a game</a></p>${adUnit(ads)}`,
);

export const about = (canonical: string): Html => sitePage(
  { title: `About ${BRAND}`, canonical, className: 'prose-page', description: `What ${BRAND} is, who it is for, and the promises it makes about your time, your data and the numbers it shows.` },
  html`<h1>About ${BRAND}</h1>
<p class="lede">A browser game about guessing how other people think.</p>
<section><h2>The idea</h2><p>Plenty of games ask you to think like the group. This one keeps changing its mind about whether that’s good. In one round the obvious answer wins. In the next it sinks you. By the last round you’ve learned something about your friends, or at least found a reason to argue with them.</p></section>
<section><h2>What we promise</h2><ul><li>Games end. A party game is seven rounds and the daily is five prompts.</li><li>No streaks to lose, no nagging and no notifications.</li><li>Every number about other players is real. When too few people have played, we say so and show no percentages.</li><li>No account, no email address, no real name.</li></ul></section>
<section><h2>Who it’s for</h2><p>Anyone aged 13 or over. Players write their own answers, so a party room is only as polite as the people in it.</p></section>`,
);

export const contact = (canonical: string, email: string): Html => sitePage(
  { title: `Contact | ${BRAND}`, canonical, className: 'prose-page', description: `How to reach the people who run ${BRAND}, and how to report an answer that should not be public.` },
  html`<h1>Contact</h1>
${email ? html`<p class="lede">Write to <a href="mailto:${email}">${email}</a>.</p>` : html`<p class="lede">A contact address will appear here before launch.</p>`}
<section><h2>Report an answer</h2><p>Daily results and archive pages have a “Report an answer” link under each list. Use it for anything rude, hurtful or private. A person reads every report.</p></section>
<section><h2>Ask about your data</h2><p>We hold very little, and none of it has your name on it. The <a href="/privacy">privacy page</a> lists everything and explains how to delete it yourself.</p></section>`,
);

export const privacy = (canonical: string, ads: boolean): Html => sitePage(
  { title: `Privacy policy | ${BRAND}`, canonical, className: 'prose-page', description: `What ${BRAND} stores, for how long, and how to remove it. No accounts, no email addresses and no tracking between sites.` },
  html`<h1>Privacy policy</h1><p class="lede">Last updated ${UPDATED}.</p>
<section><h2>Party rooms</h2><p>A room holds each player’s nickname, answers, guesses and scores, plus a random ID. Everyone in the room can see nicknames, and answers once they’re revealed. The whole room is deleted 24 hours after the last join, answer or tap in it.</p><p>Your browser keeps a random seat token, so a refresh returns you to your seat, along with your nickname, your mute setting and whether you’ve played before. These stay on your device.</p></section>
<section><h2>The daily</h2><p>When you open the daily, we set one cookie called <code>player</code>. It holds a random ID, lasts 90 days, and lets you see your results and play once a day. Answers you haven’t sent yet stay on your device. Once you send them, we store them with that ID. After 90 days we delete the link between the ID and your answers, and delete the wording of any answer that fewer than 5 people gave. We keep only totals, such as how many people said “phone”.</p><p>An answer is shown publicly only when at least 5 people gave it and it passes a word filter.</p></section>
<section><h2>What we count</h2><p>We keep daily totals of things like rooms created, games finished and dailies played. They’re plain counts with no IDs attached. We use no outside analytics.</p></section>
<section><h2>IP addresses and hosting</h2><p>The site runs on Vercel, which handles your IP address to deliver pages and block abuse, and may keep its own short-term logs. Rooms are held by Upstash, and the daily’s answers and our totals by Turso. To limit how fast one network can create rooms or send answers, we keep a count next to its IP address for one minute, then delete it. We don’t write IP addresses, answers or nicknames to our logs.</p></section>
${ads ? html`<section><h2>Advertising</h2><p>Some pages show ads from Google. Game rooms and the daily itself never do.</p><ul><li>Third-party vendors, including Google, use cookies to serve ads based on your earlier visits to this or other websites.</li><li>Google’s advertising cookies let it and its partners serve ads based on your visits to this site and others on the internet.</li><li>You can turn off personalised advertising in <a href="https://www.google.com/settings/ads" rel="noopener">Google’s Ads Settings</a>, or visit <a href="https://www.aboutads.info" rel="noopener">aboutads.info</a> to opt out of some other vendors.</li><li>In the EEA, the UK and Switzerland we ask for your choice before any personalised ad is shown.</li></ul></section>`
    : html`<section><h2>Advertising</h2><p>There are no ads on this site today. If that changes, this page will say so first. Game rooms and the daily itself will never have any.</p></section>`}
<section><h2>Your choices</h2><p>Clear this site’s data in your browser to remove the cookie, the tokens and your nickname. After that, nothing connects you to past answers.</p></section>
<section><h2>Age</h2><p>The game is for people aged 13 and over. We don’t ask for anything that identifies a child. If you think we hold something we shouldn’t, <a href="/contact">contact us</a>.</p></section>`,
);

export const terms = (canonical: string): Html => sitePage(
  { title: `Terms of use | ${BRAND}`, canonical, className: 'prose-page', description: `The short rules for using ${BRAND}: who can play, what not to write, and what we can and cannot promise.` },
  html`<h1>Terms of use</h1><p class="lede">Last updated ${UPDATED}.</p>
<section><h2>Playing</h2><p>You can play for free if you’re 13 or over. You don’t need an account.</p></section>
<section><h2>What you write</h2><p>Your answers are yours. By sending a daily answer, you let us count it and show it with the totals once enough people have given the same one. Don’t write anything hateful, threatening, private or illegal, in a party room or in the daily. We can hide any public answer.</p></section>
<section><h2>Fair use</h2><p>Don’t try to break the game, overload it, or send answers by script.</p></section>
<section><h2>No guarantees</h2><p>We try to keep the game working, but it’s provided as it is. It may change, go offline or lose a room. Scores have no value outside the game.</p></section>`,
);

export const notFound = (): Html => sitePage(
  { title: `Not found | ${BRAND}`, noindex: true, description: 'There is no page at this address. It may be mistyped, or it may have moved.' },
  html`<h1>That page isn’t here</h1><p>The link may be mistyped.</p><p><a class="button" href="/">Go to the home page</a></p>`,
);
