# Good morning

Roomful is built: four games, and a night that strings them together. It's on the `universe` branch. **Your live site hasn't changed.** It still runs Sameish from `main`.

The open question is one only people can answer: does a night make your friends look at each other instead of their phones?

## Play it now

```
cd ~/Desktop/game_idea
git checkout universe
npm install
npm run dev
```

Open http://localhost:8787 and press **Start a night**. A night needs two people, so open the room link in a private window too. Alone, pick Sameish under **Pick one game** and play three bots.

For phones on the same wifi, open the address it prints, like `http://192.168.1.20:8787`, on the laptop as well, so that the QR code points to the right place. If macOS asks about incoming connections for `node`, click **Allow**. I haven't tested this on your network. Campus wifi often keeps devices apart, and a phone hotspot usually gets round that.

## What works

- **A night:** who's here, what's the mood, how long. You get a line-up you can change, then a short break between games with Start, Skip and Call it a night. Bonus questions bring back earlier moments. It ends with a card to copy or save as an image.
- **Sameish**, as before, and a four-round version inside a night.
- **Charades:** acting or heads up, teams from four people, optional tilt.
- **Crack It:** three puzzles where everybody holds different clues. A solver checks that each has one answer and needs everyone.
- **Deep:** questions you can answer, swap or pass. Friends guess first. Going a level deeper takes a private yes from everyone.
- **Everything from before:** the daily, the archive, bots, Start anyway, old room links.

**How it was checked**

- 612 rule and server tests, and 53 browser tests in Chromium and WebKit, the engine behind Safari. `npm run verify` runs them all.
- 12 whole nights in a browser, with 2, 3, 5 and 8 players at 360, 390 and 1280 wide. Every screen was checked for fit, accessibility and secrets on the wrong phone.
- 1,200 random nights of taps, naps, leaves and joins.
- Three audit rounds. The last two found nothing critical or high. AUDIT.md lists every finding.

**One thing I couldn't explain.** In one WebKit run, dragging a shape in Crack It moved the wrong shape. The Mac was overloaded at the time. I then did 1,075 more drags and it never happened again. Watch for it in step 3. Tapping a shape and then its new place also works.

## What doesn't, or isn't proven

- **Whether it's fun.** Nobody has played it.
- **Real phones.** I can't test tilting, dragging shapes, the keyboard, saving the card to Photos, or the screen staying awake. Everything also works with buttons.
- **Too few words.** Only the ones in your spec are live: **10 Charades words** and **5 Deep questions per level**. Charades repeats within one game, so a real playtest needs more. See step 1.
- **Sameish with 6 or more people** repeats Hide prompts within three games, until you approve the longer lists.
- **Night lengths are estimates.** I haven't timed real people, and eight people who ask for 15 minutes get about 22.
- **The new games on Vercel's own network.** They ran here on two servers sharing one Redis.
- **Real ads.** Still off, and Google's script has never been loaded for real.

## What you need to do

1. **Approve content. Do this before any playtest.** In a terminal run `npm run review`. It shows one draft at a time: **y** puts it in the game, **n** rejects it, **q** stops and saves. Start with `npm run review -- charades`, then `deep`. There are 295 words, 165 questions and 98 Sameish prompts waiting. I wrote them all, so please read them as a stranger would, above all Deep level 3. Afterwards run `npm test` and commit the `content` folder.
2. **Play a full night with three groups.** This is the gate in your spec. Watch for the moment people stop looking at their phones and look at each other. If a game never causes that, fix it or cut it.
3. **Try it on a real iPhone and a real Android phone:** typing, tilting in Heads up, dragging in Crack It, and Save image.
4. **Check the name Roomful.** I haven't looked for clashes. It lives in one file, `src/shared/brand.ts`.
5. **Put it live when you're happy.** Merge `universe` into `main` and Vercel deploys it. Your database needs no changes. Do it when nobody is mid-game.
6. **Have someone qualified read the privacy policy and terms.** I added what happens to words typed in Deep.

Vercel may email you that builds of the `universe` branch failed. That's expected: test builds have no database on purpose, so they can't touch your live one.

If you haven't yet, set `CRON_SECRET` in Vercel. Without it, the daily clean-up that the privacy page promises never runs. Set `CONTACT_EMAIL` too, or the contact page has no address.

## Decisions you may want to change

DECISIONS.md has all of them. The new ones start at 65.

- At most one bonus question between games and two at the end, with no points.
- Family and coworker nights never go past level 1 in Deep.
- If nobody says who's in the room, Deep stays light.
- A Sameish game inside a night doesn't count in your "groups that play again" number.
- The daily is still called "Sameish daily".
- If the host is the one holding things up, anyone can carry on without them after a wait.
- Between games the host can remove someone who went home.

## Reference

**Costs to know about**

- Vercel's free Hobby plan is for personal, non-commercial use. Its terms don't mention ads, but plan on Pro ($20 a month) before you turn AdSense on.
- Upstash's free plan allows 500,000 commands a month. My estimate is about 2,000 for a ten-minute game, so roughly 250 games. An open lobby uses them too. Watch the Upstash dashboard in the first week.

### Once people are playing

- These commands use the live database. First put `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` in a file called `.env.local`, copied from Vercel. Git ignores it.
- Counts: `npm run metrics`. Your main number is `groups_replayed` against `rooms_finished`.
- Each day, read the finished results before writing a note. Notes go in `content/notes.json` as `{ "2027-02-01": "What surprised us..." }`, then deploy again.
- Reports: `npm run sql -- "SELECT * FROM report"`
- Hide an answer in every wording, now and later: `npm run sql -- "INSERT INTO hidden_answer (key) VALUES ('the answer')"`

### AdSense, after that

Approval isn't guaranteed.

1. Have at least 10 archive days with real results and a note each.
2. Create the AdSense account and add the site. **Turn Auto ads off**, or Google may put ads beside game buttons.
3. In Vercel's environment variables, put your publisher id in `ADSENSE_CLIENT` (like `ca-pub-1234567890123456`) and redeploy. `/ads.txt` and the privacy page's advertising section then appear, with ads still off.
4. Check `/ads.txt` against the line AdSense gives you.
5. In "Privacy & messaging", turn on the European regulations message.
6. Create three ad units and put their ids in the `ADSENSE_SLOT_` settings.
7. After approval, set `ADS_ENABLED` to `true` and redeploy. Never click your own ads.
