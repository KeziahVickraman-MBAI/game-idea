# Good morning

The game is built, M1 to M7, and runs on this laptop. Nothing is deployed. The big open question is the one only people can answer: is it fun enough that a group asks to play again?

## Play it now on this laptop

```
cd ~/Desktop/game_idea
npm install
npm run dev
```

Open http://localhost:8787. To look around alone, open a room and press **Play with bots**. Three bots join in, and Bluff is left out until three people are playing. To try the full game alone you need three separate players, and two tabs of one browser count as one. Open the room link in a normal window, a private window and a second browser, such as Safari beside Chrome.

## Play on your phone over wifi

I have not tested this. Your Mac's firewall blocked the old version, because `workerd` served it. Node serves this one, and Node was already on the firewall's allowed list, so it should work now.

1. Run `npm run dev`. It prints an address for phones, like `http://192.168.1.20:8787`. If macOS asks whether `node` may accept incoming connections, click **Allow**.
2. On the **laptop**, open that address, not localhost. Otherwise the QR code points at localhost and phones can't follow it.
3. Start a room and scan the QR code with phones on the same wifi.

If phones still can't connect, the wifi may keep devices apart, which guest and campus networks often do. A phone hotspot usually works. Anyone on that wifi can open the game while it runs, so stop it with Ctrl+C when you finish.

## What works

- **Party mode:** rooms with code, link and QR, 3 to 8 players (two with Start anyway, or one against three bots), all 7 rounds, reveals with sound and vibration, awards, copy result, play again.
- **When things go wrong:** refresh, lost signal, host leaving, late joiners, pausing under 3 players, full and missing rooms.
- **Daily:** 5 prompts, one go per browser, rollover at 00:00 UTC, honest "one of the first 12" under 30 answers, final results, a profile after 10 days.
- **Pages:** home, how to play, archive, about, contact, privacy, terms, sitemap, robots. They read without JavaScript.
- **Ads:** built, tested and **off**. No ad script can load in a room or while playing the daily.

`npm run verify` runs every check. AUDIT.md has what the audits found.

## What doesn't, or isn't proven

- **Real phones.** Tests used Chromium and WebKit on this Mac at phone sizes. The on-screen keyboard was only imitated.
- **Vercel itself.** Vercel's own build tool accepts the project and the function it makes runs here, but nothing has run on their network. The 50-room load test was local too, with shortened timers and limits off.
- **Real ads.** Google's script was never loaded for real, so its fit with the page's security policy is unproven.
- **Prompt variety.** Only BUILD.md's prompts are live: 12 Match, 10 Hide, 10 Bluff. A group starts seeing repeats in its fifth game, or its third with 8 players. Daily prompts return every 4 to 5 days.
- **Archive.** Empty, and it says so. It fills with real days once people play.
- **The daily can be gamed.** Someone who clears cookies can play again, and five such plays can make an answer public. See decision 45.

## Key decisions

The full list is in DECISIONS.md.

- **The name is Sameish for now.** "Hive Mind" is already a published party game with the same idea. Someone owns sameish.com, and I did no legal trademark check. The name lives in one file, `src/shared/brand.ts`.
- **The ad label says "Advertisements"**, because Google's policy doesn't allow the spec's "Advertisement".
- **The 20 seconds before auto-advance start once the reveal has finished playing**, because eight Bluff answers take longer than that to show.
- **Archive days stay out of search, and free of ads, until you write a note for them.**
- **No outside analytics.** The game keeps its own daily counts, with no ids. `npm run metrics` shows them.

## What you need to do next

1. **Playtest with 3 groups.** The gate is at least 2 asking for another game unprompted. If they don't, change the game before anything below.
2. **Try it on a real iPhone and a real Android phone**, above all typing an answer with the keyboard open.
3. **Review prompts.** Drafts are in `content/review/drafts.json`, with instructions beside them. Also check the aliases in `content/match.json`: I wrote all but two, and they change scores.
4. **Settle the name**, check trademarks, and buy a domain.
5. **Deploy to Vercel.** See below.
6. **Have someone qualified read the privacy policy and terms.**

### Deploy to Vercel

You need a Vercel account connected to GitHub. It adds two services, Upstash and Turso, which both have free plans.

1. In Vercel, choose **Add New, Project**, import `game-idea` and press Deploy. Leave the build settings alone. **This first deploy fails on purpose**: it says there is no database yet.
2. In the project, open **Storage**. Add **Upstash for Redis**, then **Turso**, and connect both to the project for **Production only**, or test builds of other branches would use your live data. Leave any custom prefix box empty. Pick the region nearest your players, and the same one for both if you can.
3. In **Settings, Functions**, set the function region to match. The default is Washington DC, which would feel slow from Asia.
4. In **Settings, Environment Variables**, check that `REDIS_URL`, `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` are there. Then add:
   - `CRON_SECRET`: a long random string, such as what `openssl rand -hex 32` prints. Without it, the daily clean-up that the privacy page promises never runs.
   - `SITE_ORIGIN`: like `https://yourdomain.com`, once you have a domain.
   - `CONTACT_EMAIL`: the contact page has no address until you set it.
5. In **Deployments**, redeploy the latest one. The build sets up the database by itself.
6. Check these on the live address. They are what I could not test from here:
   - The home page opens, and **Start a room** works.
   - Three phones can join and finish a game. Nobody shows as "Away" without reason.
   - A room left open for 6 minutes on a visible screen stays connected. Vercel cuts connections at 5 minutes, and the game should switch over unnoticed.
   - `/daily` can be played and shows results.
   - In **Settings, Cron Jobs**, run the job once. It should report 204.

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
