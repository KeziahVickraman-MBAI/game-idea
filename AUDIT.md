# Audit

**Where it stands:** round 3 found no critical or high issues. Everything medium is fixed or accepted with a reason.

The three rounds below were done on the Cloudflare version. What changed for Vercel is checked in its own section at the end.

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

## Round 2

How: one fresh reviewer who wrote their list before seeing this file, using 3,000 random games and their own probes. I played real-time games with 3, 5 and 8 players in WebKit, looked at every site page again, timed a silent host (new host after 13 to 15s), and measured loading on a throttled phone: under 0.9s, layout shift 0.003 or less, 58 to 71 KB.

Critical: none. **High: one, caused by my round 1 fix.** So a third round was needed.

| # | Severity | Finding | Result |
| --- | --- | --- | --- |
| R1 | high | One disguised word sent with "phone" hid "phone" from every results and archive page | fixed, tested |
| R2 | medium | The same list kept one person's wording forever | fixed with R1 |
| R3 | medium | A host sharing the link from another app lost the room to the first friend in | fixed, tested: decision 47 |
| R4 | medium | One delayed message made a phone's clock slow, and a typed answer arrived too late | fixed, browser test |
| R5 | medium | The daily split pizza and pizzas, and other plurals | fixed, tested |
| R6 | medium | The word filter hid "spicy wings", "cumin" and "door knob" | fixed, tested |
| R7 | medium | A refresh in the half second when a round starts cost the round | fixed, tested: decision 48 |
| R8 | medium | After a pause, the answer box had lost focus and controls behind it stayed reachable | fixed, browser test |
| R9 | low | "You left" could turn back into the join form | fixed, browser test |
| R10 | low | A daily that counted just before midnight could say it hadn't | fixed, tested |
| R11 | low | A seat token could expire before its room | fixed |
| R12 | low | The privacy page left out unsent daily answers kept on the device | fixed |
| R13 | low | Leave did nothing without a signal | fixed |
| R14 | low | Pressing Leave dropped keyboard focus | fixed, browser test |
| R15 | low | The archive list stopped at 400 days | raised to 10 years |
| R16 | low | Countdowns could run long after a phone slept | fixed |
| R17 | low | The same report could be stored many times | fixed, tested |
| R18 | low | With two equally big groups, only one got the winning look | fixed |
| R19 | low | 8 players at 360x640: "3 got away with it" was below the fold | fixed, browser test |

## Round 3

How: a third fresh reviewer, told to attack the earlier fixes as well as the whole product, with 1,500 random games and browser probes in Chromium and WebKit. I replayed every rare screen and real-time games with 3, 5 and 8 players on a fresh clone, looked at pages with ads on (Google's script blocked and faked), and ran the load test again: 50 of 50 rooms finished, median 2 ms, worst 57 ms.

**Critical: none. High: none.**

One of my own games stalled in round 7. The cause was my test script, which took a Bluff prompt for a Match one and never guessed. The game itself was correctly waiting out its 30 seconds.

| # | Severity | Finding | Result |
| --- | --- | --- | --- |
| T1 | medium | Slur plurals and compounds passed the word filter | fixed, tested, and checked against a dictionary for innocent words |
| T2 | medium | An answer you had hidden came back when another wording of it became commoner | fixed, tested |
| T3 | medium | The daily still split headache and headaches, and a few others | fixed, tested |
| T4 | medium | Screen readers reached the answer box without hearing the prompt | fixed, browser test |
| T5 | low | After a pause, focus was lost on screens other than the answer box | fixed, browser test |
| T6 | low | The room's opener could take the host role back from someone who held it fairly | fixed, tested |
| T7 | low | "Tursday" was read as Tuesday | fixed, tested |
| T8 | low | In Match, unlisted words one letter apart can chain: house, horse, mouse | accepted: each pair is one typo apart, as the spec allows |
| T9 | low | The daily counts "glasses" with "glass" | accepted: it is the plural |
| T10 | low | The privacy page overstated what is deleted | fixed |
| T11 | low | The filter hid amounts like "$10,000" | fixed, tested |
| T12 | low | A guest left alone in a lobby was never counted if they hosted later | fixed |

### Check of the round 3 fixes

A separate reviewer read only the code changed after round 3, asking whether one person could now affect what others see. **Critical: none. High: none.** This was a check of one change, not a full round.

| # | Severity | Finding | Result |
| --- | --- | --- | --- |
| C1 | medium | My new exemption for round amounts let some phone numbers through | fixed by narrowing it, tested |
| C2 | low | If you hide "a team", the separate answer "team" is hidden too | open |
| C3 | low | "can't be arsed" is never shown publicly | open, arguably right |
| C4 | low | A first guest who arrives while the opener is away may be missed in `guests_who_hosted` | open, affects one count |
| C5 | low | After a pause, a screen reader may say the prompt twice | open |

## Still unproven

Real iPhones and Android phones, a real screen reader, Cloudflare's own network, real ads, and whether people find it fun.

## Move to Vercel

Found while moving, all fixed before the first commit to `main`:

- **Critical.** The function Vercel's build tool produced was missing the database driver's native binary, and would have crashed on its first request. It now uses Turso's HTTPS client.
- **High.** An error while setting a room's timer could have stopped the whole server. An old test caught it.

Checked: `vercel build` runs without an account. The function it produced was started outside this repo and served every page and a round of a game, against a local Redis and a local copy of Turso's server. The daily, ads and room tests pass against that Turso server too. In the browser tests, phones in one room land on two copies of the app in turn.

Load: 50 rooms of 5 players, all finished with the same ranking on every phone. Median 2 ms, worst 61 ms, on this Mac with shortened timers.

A read-only reviewer then read the new code: no critical, two high, three medium, two low. All seven are fixed.

- **High.** The deploy steps would have built the old version, because the new one was not on `main` yet. Merged.
- **High.** After one slow Redis reply, a player could show as away for minutes while still connected.
- **Medium.** A tap made while the phone was changing connections could be lost, and the taps after it too.
- **Medium.** A new connection that never answered could leave a phone on the "Open in another tab" screen.
- **Medium.** A Redis error while opening a room told the phone the room was gone.
- **Low.** A save whose reply got lost could seat one player twice.
- **Low.** The steps connected test builds to the live data.

Each code fix has a test. Nobody but me has read the fixes.

Not checked: Vercel's real network, and Upstash's and Turso's real services.

# Universe audit

## Method

- `tests/e2e/whole-nights.spec.ts` plays whole nights by itself, using the line-up the app makes. It checks every screen, for the host, the person whose turn it is and everyone else. It looks for sideways scrolling, clipped names, small targets and WCAG A and AA problems. It also reads every message each phone receives, looking for secrets that belong to another. `AUDIT=1` plays 2, 3, 5 and 8 players at 360, 390 and 1280 wide: 12 nights.
- `tests/unit/fuzz.test.ts` plays random nights with taps, stale taps, naps, leaves, kicks and joins, and checks every phone after each step. `FUZZ=400` runs the long version.
- Fresh reviewers who had not seen the code: one for rules and secrets, one for screens, accessibility and fun.

## Round 1

All 12 nights passed. **Critical: none. High: three. Medium: nine. Low: eleven.** All fixed.

| Severity | Finding | Result |
| --- | --- | --- |
| high | With two players, the vote in Deep promised a privacy it can't give | the screen and How to play now say so |
| high | Someone connected but absent stalled Charades, Deep and Crack It for everyone | the host can carry on without them, tested |
| high | Moving a shape by keyboard could lose its place, and other people's moves were silent | focus stays, moves are spoken, tested in Chromium and WebKit |
| medium | A double tap on "Start the night" also started the first game | fixed, tested |
| medium | Crack It could become unsolvable when phones slept more than once | fixed, tested |
| medium | Nobody was told which team they were on | shown before each turn, and the results are by team |
| medium | The privacy page said the seat token and nickname never leave the phone | corrected |
| medium | Deep's "can go all the way" ignored how many turns were set | the text now depends on it |
| medium | Charades choices hid under the buttons on small phones | smaller art on short screens |
| medium | Arrowing through the line-up menu could remove a game | separate buttons |
| medium | A screen reader was not told the actor's next word | spoken in Act it only |
| medium | White focus rings on white cards in Deep and Bluff | dark there now |
| low | Kept words could stay 24 hours if everyone left during the answer | 2 hours, tested |
| low | Leaving during a kept-words question named the speaker | fixed, tested |
| low | Someone leaving Crack It could use up a try at once | fixed, tested |
| low | A ninth person could take a sleeping player's seat mid-night | fixed, tested |
| low | A Charades turn was lost when a two-player game ended by someone leaving | fixed |
| low | "12 of 6 words", "0 of 3 cracked" on the recap, bridges without the rules, and unclear wording in three places | fixed |

Found by me along the way: twelve bonus questions in a row at the end of a night, bonus questions with two right answers, and a game missing from the registry depending on which file loaded first. All fixed and tested.

## Round 2

A fresh reviewer, 800 more random nights. **Critical: none. High: none. Medium: four. Low: eight.** All fixed. The random nights failed on one of them (the team lists), which round 1 wrongly reported as clean.

| Severity | Finding | Result |
| --- | --- | --- |
| medium | If the host was the one not looking, nobody else could carry on | anyone can, after the same wait, tested |
| medium | The vote in Deep named who hadn't tapped, which could show who kept the group at a level | only a count is sent, and the screen says silence means "Not yet", tested |
| medium | Someone who went home without leaving held Deep back all night | the host can remove them between games, tested |
| medium | Any change to the line-up reset how many turns Deep has | kept, tested |
| low | Team lists kept people who had left, as "Someone" | removed unless they had their turn, tested |
| low | Screen readers could hear a Crack It move that didn't happen | fixed, tested |
| low | "Save image" failed silently in Safari 15 | square corners there, and a message if it fails. Not tried in Safari 15 |
| low | Heads up with teams told the other team both to help and to keep quiet | one message |
| low | Joining during a deeper question relabelled it "Level 1" | the label follows the question, tested |
| low | Removing a game from the line-up lost the keyboard's place | moves to the "Tonight" heading |
| low | "with A and B and C" | "A, B and C" |
| low | Seven drafts about bodies, sad childhoods or near repeats | replaced, still waiting for approval |

## Round 3

A fresh reviewer on the round 2 fixes alone. **Critical: none. High: none. Medium: five. Low: seven.** Fixed, except two parts accepted in decision 106: a stand-in host can still remove the person who set up the night, and a night that drops to two people loses Sameish even if the third comes back.

| Severity | Finding | Result |
| --- | --- | --- |
| medium | A guest could end the host's answer in Deep after a minute of talking | five minutes once the host has chosen to answer, tested |
| medium | A guest could skip the host at once if the host's phone dropped | not allowed, a new host takes over after 10 seconds, tested |
| medium | With two players, a guest alone could use up the tries in Crack It | needs more than half the group, tested |
| medium | One tap on Remove could end a two-player night | a second tap to confirm, and no button with two people |
| medium | Remove could hit someone who had just come back | refused, tested |
| low | "Back to level 1" was never explained if someone joined mid-question | shown with the next question, tested |
| low | Deep lost turns if taken out of the line-up and put back | kept, tested |
| low | Team lists on the results could hold someone who had left | fixed |
| low | A team with nobody in it kept playing | everyone carries on together, tested |
| low | Keyboard focus was lost after Remove | moves to the game's name |
| low | "A and B and C" on the saved picture, and wrong timing in the vote's wording | fixed |

The random nights now also check that guests never rush the host, but that comes up only about nine times in 1,200 nights, and checking without everyone in Crack It never does. The unit tests are what cover those two rules.

After this round, a last look also closed the same gap while friends are still guessing in Deep, and added a browser test for removing someone between games.
