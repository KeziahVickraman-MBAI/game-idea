# Good morning

The game is built, M1 to M7, and runs on this laptop. Nothing is deployed. The big open question is the one only people can answer: is it fun enough that a group asks to play again?

## Play it now on this laptop

```
cd ~/Desktop/game_idea
npm install
npm run dev
```

Open http://localhost:8787. To try it alone you need three separate players, and two tabs of one browser count as one. Open the room link in a normal window, a private window and a second browser, such as Safari beside Chrome.

## Play on your phone over wifi

**I could not test this.** Your Mac's firewall is on. Connections from the network address reach the laptop but never reach the game. Node is on the firewall's allowed list and `workerd`, the program that serves the game, is not. I left your firewall alone.

1. Run `npm run dev`. If macOS asks whether `workerd` may accept incoming connections, click **Allow**.
2. If it doesn't ask, open System Settings, Network, Firewall, Options. Press **+** and add
   `~/Desktop/game_idea/node_modules/@cloudflare/workerd-darwin-arm64/bin/workerd`, set to allow. Press Cmd+Shift+G in the file picker to paste the path.
3. Find your laptop's address: `ipconfig getifaddr en0`. Say it prints `192.168.1.20`.
4. On the **laptop**, open `http://192.168.1.20:8787`, not localhost. Otherwise the QR code points at localhost and phones can't follow it.
5. Start a room and scan the QR code with phones on the same wifi.

If phones still can't connect, the wifi may keep devices apart, which guest and campus networks often do. A phone hotspot usually works. Anyone on that wifi can open the game while it runs, so stop it with Ctrl+C when you finish.

## What works

- **Party mode:** rooms with code, link and QR, 3 to 8 players, all 7 rounds, reveals with sound and vibration, awards, copy result, play again.
- **When things go wrong:** refresh, lost signal, host leaving, late joiners, pausing under 3 players, full and missing rooms.
- **Daily:** 5 prompts, one go per browser, rollover at 00:00 UTC, honest "one of the first 12" under 30 answers, final results, a profile after 10 days.
- **Pages:** home, how to play, archive, about, contact, privacy, terms, sitemap, robots. They read without JavaScript.
- **Ads:** built, tested and **off**. No ad script can load in a room or while playing the daily.

`npm run verify` runs every check. AUDIT.md has what the audits found.

## What doesn't, or isn't proven

- **Real phones.** Tests used Chromium and WebKit on this Mac at phone sizes. The on-screen keyboard was only imitated.
- **Cloudflare itself.** Everything ran on the local version. The 50-room load test was local too, with shortened timers and limits off.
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
5. **Deploy.** This needs your Cloudflare account, so check its current limits and prices first.
   1. `npx wrangler login`
   2. `npx wrangler d1 create sameish`, then paste the id it prints into `wrangler.jsonc` as `database_id`.
   3. In the same file, set `SITE_ORIGIN` (like `https://yourdomain.com`) and `CONTACT_EMAIL`. The contact page has no address until you do.
   4. `npx wrangler d1 migrations apply DB --remote`
   5. `npm run build:client && npx wrangler deploy`
   6. Watch usage in the first week. While anyone is in a room, it wakes every 5 seconds to check who is still there, and that counts towards your Durable Object usage.
   7. Attach the domain in the Cloudflare dashboard, then play one full game on it.
6. **Have someone qualified read the privacy policy and terms.**

### Once people are playing

- Counts: `npm run metrics -- --remote`. Your main number is `groups_replayed` against `rooms_finished`.
- Each day, read the finished results before writing a note. Notes go in `content/notes.json` as `{ "2027-02-01": "What surprised us..." }`, then deploy again.
- Reports: `npx wrangler d1 execute DB --remote --command "SELECT * FROM report"`
- Hide an answer in every wording, now and later: `npx wrangler d1 execute DB --remote --command "INSERT INTO hidden_answer (key) VALUES ('the answer')"`

### AdSense, after that

Approval isn't guaranteed.

1. Have at least 10 archive days with real results and a note each.
2. Create the AdSense account and add the site. **Turn Auto ads off**, or Google may put ads beside game buttons.
3. Put your publisher id in `ADSENSE_CLIENT` (like `ca-pub-1234567890123456`) and deploy. `/ads.txt` and the privacy page's advertising section then appear, with ads still off.
4. Check `/ads.txt` against the line AdSense gives you.
5. In "Privacy & messaging", turn on the European regulations message.
6. Create three ad units and put their ids in the `ADSENSE_SLOT_` settings.
7. After approval, set `ADS_ENABLED` to `"true"` and deploy. Never click your own ads.
