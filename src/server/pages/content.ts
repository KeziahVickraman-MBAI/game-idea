import { BRAND } from '../../shared/brand';
import { adUnit, type Ads } from '../ads';
import { html, type Html } from '../html';
import { sitePage } from './layout';

const UPDATED = '2 January 2027';

export const howToPlay = (canonical: string, ads: Ads | null): Html => sitePage(
  { ads, title: `How to play | ${BRAND}`, canonical, className: 'prose-page', description: `How a night on ${BRAND} works, and the rules of all four games: Sameish, Charades, Crack It and Deep.` },
  html`<h1>How to play</h1>
<p class="lede">You need 2 to 8 people in one room and a phone each. There’s nothing to install and no account.</p>
<nav class="jump" aria-label="On this page"><a href="#night">A whole night</a><a href="#sameish">Sameish</a><a href="#charades">Charades</a><a href="#crack-it">Crack It</a><a href="#deep">Deep</a></nav>
<section id="night"><h2>A whole night</h2><ol><li>One person taps <strong>Start a night</strong> and shares the link, the QR code or the four-letter code. Everyone opens it and picks a nickname.</li><li>The host answers three questions: who’s here, what’s the mood, and how long have you got.</li><li>A line-up appears. Change any game, add one, or take one out.</li><li>Between games there’s a short break. The host starts the next game, skips it, or calls it a night.</li></ol>
<p>Now and then a bonus question brings back something from earlier, such as who matched with Ana twice. There are no points for it. At the end you get a card of the night’s highlights to copy or save. Nothing starts by itself after that.</p>
<p>Only want one game? Pick it on the <a href="/">home page</a> and tap <strong>Start a room</strong>.</p></section>
<section id="sameish"><h2>Sameish</h2><p>For 3 to 8 people. It takes about ten minutes. With two you can still play, without the Bluff rounds. On your own, three bots join in.</p><p>Seven rounds follow: Match, Hide, Match, Bluff, Match, Hide, Bluff. The last one is worth double. Inside a night it’s a shorter game of four.</p></section>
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
<section class="rule charades" id="charades"><img src="/art/charades.svg" alt="" width="96" height="96"><h2>Charades</h2>
<p>For 2 to 8 people. Everyone gets one turn of 45 seconds.</p>
<ul><li><strong>Act it.</strong> Only your phone shows the word. Act it out without talking, and tap <strong>Got it</strong> when somebody shouts the right thing.</li><li><strong>Heads up.</strong> Hold your phone to your forehead. Everyone else can see the word and gives you clues. Half the screen is Got it and half is Pass, so you can tap without looking. Or switch on tilting.</li></ul>
<p>Can’t do one? Pass, as often as you like. With four or more you can split into two teams. Otherwise you’re all chasing one target together. Tapped the wrong button? You can fix it when the turn ends.</p></section>
<section class="rule crackit" id="crack-it"><img src="/art/crackit.svg" alt="" width="96" height="96"><h2>Crack It</h2>
<p>For 2 to 8 people, all on the same side. There are three puzzles and each is harder than the last.</p>
<p>A row of shapes is in the wrong order. Everyone has different clues, such as “Red is somewhere left of blue”, and nobody has enough to solve it alone. Read yours out. Anyone can move a shape, and everyone sees it move.</p>
<p>Happy with it? Everyone taps ready. You can be wrong twice on each puzzle. A computer checks that every puzzle has exactly one answer, and that everybody’s clues are needed.</p></section>
<section class="rule deep-rule" id="deep"><img src="/art/deep.svg" alt="" width="96" height="96"><h2>Deep</h2>
<p>For 2 to 8 people. There’s no timer and there are no points.</p>
<p>One person gets a question that only they can see. They can answer it, swap it, or pass. Nobody comments on a pass. If they answer, everyone sees the question and they talk. Among friends, the others first guess what they’ll say.</p>
<p>Questions start light. They only get more personal if every single person privately says yes. If anyone says “Not yet”, the game just says “Staying here”, and nobody finds out who it was. With only two of you, of course, you might work it out. With new people, family or coworkers, questions always stay light.</p>
<p>What you say out loud isn’t recorded. On a night with three or more people, you can choose to keep a few words for a bonus question later. You can take them back.</p></section>
<section><h2>When things go wrong</h2><ul><li>Refreshed or lost signal? Open the same link and you’re back in your seat.</li><li>If the host drops out, whoever has been connected longest takes over after 10 seconds.</li><li>Friends can join mid-game. In Sameish they play from the next round, starting on 0. In the others they come straight in.</li><li>In Sameish and Crack It, the game pauses while too few people are connected.</li><li>Somebody wandered off? After a while the host can carry on without them. If it’s the host, anyone can.</li></ul></section>
<section><h2>The Sameish daily</h2><p>Three Match prompts and two Hide prompts, the same for everyone, once a day. They change at 00:00 UTC. Match scores the share of players who agreed with you, and Hide scores the share who didn’t give your answer. Scores appear once a prompt has 30 answers, because a percentage of six people doesn’t mean much.</p></section>
<p><a class="button" href="/">Go and play</a></p>${adUnit(ads)}`,
);

export const about = (canonical: string): Html => sitePage(
  { title: `About ${BRAND}`, canonical, className: 'prose-page', description: `What ${BRAND} is, who it is for, and the promises it makes about your time, your data and the numbers it shows.` },
  html`<h1>About ${BRAND}</h1>
<p class="lede">A host for a night in. It lives in your browser.</p>
<section><h2>The idea</h2><p>Most party apps are a menu, and somebody still has to choose. This one asks who’s in the room, what the mood is and how long you’ve got, then runs the games in an order that makes sense: something quick, something loud, and a real conversation to finish.</p><p>It started as one game, Sameish, which asks you to think like the group and then keeps changing its mind about whether that’s good.</p></section>
<section><h2>What we promise</h2><ul><li>Everything ends. A night stops when its line-up does, and the daily is five prompts.</li><li>No streaks to lose, no nagging and no notifications.</li><li>Every number about other players is real. When too few people have played, we say so and show no percentages.</li><li>No account, no email address, no real name.</li></ul></section>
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
<section><h2>Party rooms</h2><p>A room holds each player’s nickname, answers, guesses and scores, plus a random ID. Everyone in the room can see nicknames, and answers once they’re revealed. The whole room is deleted 24 hours after the last join, answer or tap in it.</p><p>Deep asks for more care. What you say out loud is never recorded. Guesses people type are deleted when that game ends. If you choose to keep a few words for a later question, only you can see them until the question appears. They’re deleted once it has been asked, when you take them back, when you leave, or when the night ends, whichever comes first. If everyone walks away while guesses or kept words are still there, the room is deleted after 2 hours instead of 24. We don’t record who passed. Votes on going a level deeper are deleted the moment they’re counted.</p><p>Your browser keeps a random seat token, so a refresh returns you to your seat, along with your nickname, your mute setting and whether you’ve played before. We don’t use cookies for rooms. Opening a room sends its token, your nickname and that yes or no to the room, so it can seat you and count how many people come back.</p></section>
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
