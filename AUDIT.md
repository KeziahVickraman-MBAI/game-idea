# Audit

Severity: **critical** loses data, leaks answers or stops play. **High** breaks a spec rule in normal play. **Medium** is wrong in a real but less common case. **Low** is polish.

## Before the rounds: found and fixed while building

- **High.** Answers typed in the last second were lost when the first late one completed the set.
- **High.** The report form showed today's answers to people who had not played.
- **High.** 24 idle visitors could lock players out of a room.
- **High.** An error inside the room timer could stop a room for good.

## Load test

`npm run load`, three runs of 50 rooms with 5 players each on this Mac. All 50 rooms finished each time and every phone saw the same ranking. Replies took 2 ms at the median and 44 ms at worst.
Limits: it ran against the local dev server with shortened timers and per-address limits off. It says nothing about Cloudflare's real network.

## Round 1

How: two fresh read-only reviewers (security and privacy; spec line by line), plus real-time games with 3, 5 and 8 players in Chromium on `npm run dev` with production settings, and screenshots at 360, 390 and 1280 of every screen including the rare ones.

Critical: none. High: none reported. I raised S1 and S2 together to **high**, because one person could put a disguised slur on a public page.

| # | Severity | Finding | Result |
| --- | --- | --- | --- |
| S1 | high | Word filter ran after symbols were stripped, so "sh!t" and similar passed | fixed, tested |
| S2 | medium | One person without cookies can count as many daily players | reduced, rest accepted: decision 45 |
| S3 | medium | IPv6 homes could dodge every rate limit and use up room codes | fixed, tested |
| P1 | medium | "Groups that play again" counted games, not groups, and not "straight away" | fixed, tested |
| P2 | medium | "Rooms that finish" counted games | fixed, tested |
| P3 | medium | "Guests who later host" could count one person many times | fixed, tested on the server side |
| P4 | medium | ads.txt and the privacy section needed ads switched on first | fixed, tested |
| P5 | medium | A silent phone took 30 to 36s to lose the host role, not 10s | fixed, tested |
| P6 | medium | With 5 or more players, later games used Hide lists smaller than the group | fixed, tested |
| S4 | low | Strangers could find lobbies by trying codes; removed players can rejoin | accepted: decision 46 |
| S5 | low | A first daily resent after lost signal counted twice | fixed, tested |
| S6 | low | A forgotten tab kept a room past 24 hours | fixed, tested |
| S7 | low | Error reports used up the daily's allowance | fixed, tested |
| S8 | low | Large request bodies were read in full | fixed, tested |
| S9 | low | One-off daily wordings were kept forever | fixed, tested |
| P7 | low | Thin archive days and the archive index could be indexed | fixed, tested |
| P8 | low | Wrong wording when a day is busy but one prompt is mostly skipped | fixed, tested |
| P9 | low | No countdown or link to yesterday's result while playing the daily | fixed |
| P10 | low | A third answer could join two known ones | fixed, tested |
| P11 | low | "x of n locked in" counted people with nothing to guess | fixed |
| P12 | low | No way back from "Trying to reach the room" | fixed |
| U1 | low | 8 players at 360x640: the "locked in" line fell off the guessing screen | fixed |
| U2 | low | The question was missing while guessing who wrote what | fixed |
| U4 | low | In Bluff, "You" was clipped beside a 16-letter name, only in some player orders | fixed, tested |
| U3 | low | Q in a room code touched the address; paused clock showed 0; a game ended early offered an empty result | fixed |

**Is the reveal fun?** Watched frame by frame at real speed. Hide is the strongest: a card says Safe until its twin flips and both smash. Bluff builds well with guesses, "It was…", then the face. Match was the weakest, because the biggest group landed with a silent pause. It now gets a drumroll while the last cards shake. Only people in a room can say if it makes them shout.
