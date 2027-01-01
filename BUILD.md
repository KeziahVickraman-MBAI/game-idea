# Hive Mind: build spec

Working title. Before buying a domain, check for existing games and trademarks with this name and pick another if it clashes.

## 1. What we're making

A browser party game about guessing how other people think. Players get a prompt, answer in seconds, then see what everyone else said. The twist is that the goal flips between rounds: sometimes you want to match the crowd, sometimes you want to be the only one.

**The moment that has to feel great:** the reveal. Answers flip over one at a time, groups form, and people shout at each other. If time is short, spend it here.

**Platforms:** phone browser first (360px wide and up), desktop second. No install and no account.

**Order of work:** party mode, then daily mode, then ads. Do not start a stage until the one before passes its gate (section 9).

## 2. Healthy by design

These are product rules, not suggestions.

- A party game has 7 rounds and a clear ending. The daily has 5 prompts, once a day.
- No streak loss, guilt messages, fake urgency, loot boxes or "come back" notifications.
- "Play again" is offered after a party game, never auto-started.
- Every number shown about other players is real. Never seed, simulate or invent crowd data.

## 3. Party mode (stage 1)

### Flow

1. Host taps "Start a room" and gets a 4-letter code, link and QR code.
2. Players open the link, enter a nickname and join. 3 to 8 players.
3. Host starts. Seven rounds run in this order: Match, Hide, Match, Bluff, Match, Hide, Bluff. The last round scores double.
4. Final screen: ranking, a few awards and a "Copy result" button. Host can start again with the same people.

Everyone plays on their own phone. No shared screen is needed.

### Each round

`mode card (3s) > prompt and answer > reveal > scores (5s)`

- Answer time: 12s for Match and Hide, 25s for Bluff. End early when everyone has answered.
- The server owns the clock. Accept answers up to 1s late to allow for network delay.
- Answers stay hidden from all clients until the reveal. Show only who has locked in.
- Answers are limited to 40 characters and can be changed until time runs out.
- The host advances from the reveal. Auto-advance after 20s if they don't.

### Scoring

`n` = players connected at the start of the round.

| Mode | Goal | Points |
| --- | --- | --- |
| Match | Say what others say | `round(100 * othersWithSameAnswer / (n - 1))` |
| Hide | Give a valid answer nobody else gives | 100 if valid and unique, otherwise 0 |
| Bluff | Guess who wrote what, and hide your own | 50 per correct guess, 50 per player you fool |

- **Hide** uses prompts with a small fixed set of valid answers, so collisions are likely. Prefer sets of about 1.5 to 3 times the number of players.
- **Bluff:** shuffle players into a circle. Each player guesses the authors of the next `min(3, n - 1)` players' answers. This gives everyone equal guesses and equal chances to fool. Guess options are all players except yourself. Allow 30s. Skipped guesses score nothing and do not count as fooled.
- No answer scores 0. A blank Bluff answer leaves the circle for that round.
- If fewer than 3 players submit in a Bluff round, skip its scoring and say so.
- Ties share a rank.

### Deciding if two answers are the same

1. Lowercase, trim, strip accents, punctuation and a leading a/an/the.
2. Apply the prompt's alias list (`tv` = `television`).
3. Treat simple plurals as equal.
4. Allow one typo when both words have 5 or more letters, and never when both are known answers for that prompt.
5. At the reveal, the host can tap two Match groups to merge them, with undo. Scores recalculate on the server.

Hide answers are checked against the prompt's accepted list, using steps 1 to 4.

### The reveal

- **Match:** answers appear as cards, then slide into groups, smallest first. The biggest group lands last.
- **Hide:** cards flip one at a time. Collisions crash together. Survivors stay lit.
- **Bluff:** show the answer, then the guesses, then the author.
- Short sounds and light vibration where supported, with a mute button. Respect `prefers-reduced-motion`.

### Awards

Calculate from actual play and show at most 3: most in sync (the pair with the most matching answers), hardest to read (fooled the most), lone wolf (fewest matches). Skip any award without enough data.

### Things that go wrong

- Refresh or lost signal: the player rejoins the same seat with a token kept in `localStorage`.
- Host leaves: the longest-connected player becomes host after 10s.
- Someone joins mid-game: they wait and play from the next round with 0 points.
- Fewer than 3 players connected: pause, explain, and resume when someone returns.
- Duplicate nicknames: add a number.
- Room full, expired or not found: clear message with a way back.

## 4. Daily mode (stage 2)

- The same 5 prompts for everyone, changing at 00:00 UTC: 3 Match, 2 Hide. Show a local countdown.
- One attempt per browser. This is a light limit, not real security. Add rate limiting.
- Score Match by the share of players who gave your answer. Score Hide by how rare your valid answer was.
- Show live results as "so far". They become final when the day closes, so yesterday's final result is a fair reason to return.
- **Cold start:** below 30 answers, do not show percentages. Say "You're one of the first 12 to answer".
- Show a written answer publicly only when at least 5 people gave it and it passes the word filter.
- After 10 days played, show a simple "how you think" profile from the player's own answers. Label it as for fun, not psychology.
- Share text contains scores only, with no spoilers.

## 5. Look and feel

- Loud, playful and modern. Not retro. Big type, flat colour and fast motion.
- Each mode owns a colour and shape, so players know the goal before reading: Match pulls together, Hide scatters, Bluff wears a disguise. Never rely on colour alone.
- One action per screen. Main button within thumb reach. Touch targets at least 44px, inputs at least 16px.
- Keep the answer box visible above the phone keyboard. Test on real iOS Safari and Android Chrome.
- Target WCAG AA contrast and full keyboard use.
- Design original artwork and layout. Do not copy Krillion's name, ocean theme, wording or interface.

## 6. Technical plan

Check current docs before installing anything, and pin versions.

- **TypeScript** throughout, strict mode
- **Cloudflare Workers** for hosting and API
- **Durable Objects** (SQLite-backed), one per room, using WebSocket Hibernation and alarms for timers
- **D1** for daily prompts, answers and totals
- **Vite + Preact** for the game screens
- **Server-rendered HTML** for home, how to play, archive and legal pages
- **Vitest** for rules, **Playwright** for multi-player tests

### Structure

```
/src/shared    rules, scoring, answer matching, message types (pure functions)
/src/worker    routes, Room Durable Object, daily API, page rendering
/src/client    game screens
/content       prompts as JSON
/tests
```

### Rules for the code

- The server decides everything: phase, clock, scores. Clients send intent only.
- The room is a state machine: `lobby > modeCard > answering > guessing (Bluff only) > reveal > scores > final`.
- Validate every message with a schema. Reject wrong-phase messages.
- Save room state after each change so it survives hibernation.
- Delete rooms 24 hours after last activity.
- Escape all player text. Never render it as HTML.
- Rate limit room creation, joins and answers.

### Privacy

- Store a random player ID, nickname, answers and scores. No email, no real names.
- Do not log answers or full IP addresses.
- Daily answers: delete the link between player ID and answer after 90 days, keep totals.

## 7. Prompts

Format:

```json
{ "id": "m001", "mode": "match", "text": "Name something people lie about", "aliases": { "years old": "age" } }
{ "id": "h001", "mode": "hide", "text": "Name a chess piece", "accepted": ["king","queen","rook","bishop","knight","pawn"], "aliases": { "castle": "rook", "horse": "knight" } }
```

**Match**
1. Name something people lie about
2. Name something you check more than you should
3. Name a reason to leave a party early
4. Name something that's better at 2am
5. Name something everyone owns but nobody uses
6. Name something that ruins a first date
7. Name something people pretend to understand
8. Name a food that's impossible to eat politely
9. Name something you'd grab in a power cut
10. Name something you say when you're not fine
11. Name something that always breaks at the worst time
12. Name something people do in lifts

**Hide**
1. Name a chess piece
2. Name a planet in our solar system
3. Name a day of the week
4. Name a continent (seven-continent model)
5. Name a month
6. Name a zodiac sign
7. Name a digit from 0 to 9
8. Name a vowel: a, e, i, o or u
9. Name a colour of the rainbow (traditional seven)
10. Name one of the first ten letters of the alphabet

**Bluff**
1. What's a small thing that makes you irrationally angry?
2. What would you do with a free Tuesday?
3. What's your most useless skill?
4. What did you believe for far too long as a kid?
5. What's a hill you'd die on?
6. What do you always buy and never finish?
7. What's the worst advice you've ever followed?
8. What would your ghost haunt people about?
9. What's your go-to excuse?
10. What would get you banned from a supermarket?

Before launch, grow these to about 60 Match, 30 Hide and 40 Bluff. Drafted prompts go in a review file, and a human approves each one. Avoid prompts about sex, self-harm, violence, trauma, religion, politics, or anything that singles out a player.

## 8. Google AdSense (stage 3)

Build the site so ads fit, but launch without them. Approval is not guaranteed. Re-read the official policies when starting this stage, as they change.

### Where ads go

| Page | Ads |
| --- | --- |
| Party rooms (`/r/*`) | Never |
| Daily while playing (`/daily`) | Never |
| Daily results (`/daily/results`) | One, below the results, at least 150px from any control |
| Archive and article pages | One or two, between sections |
| Home, how to play | Optional, one near the bottom |
| Join, error, legal, empty pages | Never |

- **Turn Auto ads off.** They can place ads beside game controls.
- Load the AdSense script only on pages in the "yes" rows. Use full page loads between game pages and content pages so the script never carries into a game.
- Reserve space for each slot so nothing jumps. Collapse unfilled slots.
- Label slots "Advertisement". No arrows, no "support us by clicking", no rewards, no auto-refresh.
- Keep everything behind `ADS_ENABLED`, off by default. Publisher and slot IDs come from config.
- Never click your own live ads, including while testing.

### What approval needs

A game screen alone gives a reviewer very little to read. Ship these as plain server-rendered HTML:

- Home page that explains the game
- How to play, with worked examples for each mode
- **Archive:** one page per past daily with final results and a short human-written note on what was surprising. Real data only. Keep thin pages `noindex`.
- About, Contact, Privacy Policy, Terms
- `robots.txt`, `sitemap.xml`, titles and descriptions

### Setup checklist for the owner

1. Buy a custom domain and point it at the site.
2. Publish at least 10 archive pages with real results.
3. Create the AdSense account and add the site.
4. Add `/ads.txt` with the line AdSense gives you.
5. In AdSense, open "Privacy & messaging" and turn on the European regulations message. Personalised ads in the EEA, UK and Switzerland need a Google-certified consent tool, and this one is.
6. Update the Privacy Policy to cover Google ads, cookies and choices. Have someone qualified check it.
7. Turn on `ADS_ENABLED` after approval.

### Later: ads inside the game

Full-screen ads between rounds are a separate Google product, **H5 Games Ads**. It needs an approved AdSense account plus its own application, and can be refused. Do not build for it now or count on the income.

### Player content and audience

You are responsible for player-written text on pages with ads. Keep the 5-person minimum and word filter on public answers, and add a report link. Aim the game at ages 13 and up, and do not market it to children.

## 9. Milestones and gates

**M1: Rules.** Scoring and matching as pure functions with tests.
*Gate:* tests cover ties, blanks, typos, merges, every player count from 3 to 8, and the double round.

**M2: Party mode, playable locally.** Full 7-round game, plain styling.
*Gate:* an automated test plays a whole game with 4 browsers, including one refresh and one host leaving.

**M3: Make it feel good.** Visual design, reveal, sound, phone keyboard handling.
*Gate:* checked at 360px, 390px and desktop, with no sideways scrolling.

**M4: Deploy and playtest.** Share a link with real friends.
*Gate (human):* 3 different groups play. **At least 2 ask for another game without being prompted.** If not, fix the game before going further.

**M5: Daily mode and content pages.**
*Gate:* cold start, day rollover and one-attempt rules tested. Pages readable with JavaScript off.

**M6: Public launch, no ads.** Domain, legal pages, privacy-friendly analytics, error tracking.
*Gate:* security and accessibility pass, load test with 50 rooms at once.

**M7: AdSense.** Follow section 8.
*Gate:* an automated test confirms no ad script loads on `/r/*` or `/daily`.

## 10. What to measure

- Rooms that reach the final screen
- Groups that play again straight away (**the main number**)
- Players who later host their own room
- Daily players who return the next day

Do not optimise for minutes spent.

## 11. Not in version 1

Accounts, native apps, chat, friends lists, leaderboards with strangers, paid packs, AI-generated live prompts, in-game ads.
