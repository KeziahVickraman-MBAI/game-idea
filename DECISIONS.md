# Decisions

Made unattended. Newest at the bottom. Each one is cheap to reverse unless marked otherwise.

| # | Decision | Why |
| --- | --- | --- |
| 1 | This folder has its own git repo. | The home folder above it is a git repo pointing at `hdb-price-app`. It was left untouched. |
| 2 | Working name is **Sameish**, kept in `src/shared/brand.ts`. | "Hive Mind" is a published Richard Garfield party game with the same match-the-crowd mechanic. A web search found no game called Sameish. `sameish.com` is already registered by someone. This is not a legal trademark check. |
| 3 | TypeScript 6.0.3, not 7.1.2. | typescript-eslint 8.79 requires `<6.1.0`. |
| 4 | `@cloudflare/vitest-plugin`, not `vitest-pool-workers`. | It replaced the older package and supports Vitest 5. |
| 5 | No Preact Vite preset. | Vite compiles JSX itself; the preset pulled in packages with open advisories. |
| 6 | Ad label is "Advertisements", not "Advertisement". | AdSense policy allows only "Advertisements" or "Sponsored Links" (checked 2 Jan 2027). |
| 7 | A typo needs 5 letters in **both** words, so "quen" is not "queen". One of my own test cases had this wrong and was corrected before the code existed. | Spec section 3, rule 4. |
| 8 | If two people write the same Bluff answer, guessing either of them is right. | Otherwise a fair guess is marked wrong by luck. |
| 9 | Answers made only of emoji or symbols count. Invisible characters do not. | "🍕" is a real answer. |
| 10 | Match answers that differ only by a space are equal ("lap top" = "laptop"). Typos include swapping two neighbouring letters. | Follows the intent of "strip punctuation" and "one typo". |
| 11 | All aliases beyond the two in BUILD.md are mine. | They affect scores. Listed for your review in MORNING.md. |
| 12 | For Hide, the prompt whose answer count best fits 1.5 to 3 times the players is chosen, unused ones first. A list under 1.25 times the players is never used while two roomier ones exist, even if that means a repeat in a later game. | With 7 or 8 players only months and zodiac signs truly fit. Larger sets are drafted for review. |
| 13 | The 20s auto-advance starts when the reveal animation ends. A join by the host keeps it open at least 10s more. | With 8 Bluff answers the reveal itself lasts longer than 20s. The host can skip at any time. |
| 14 | An input phase waits 5s for someone who just dropped before ending early. | A refresh should not cost you the round. |
| 15 | Host leaving on purpose hands over at once. Losing signal waits 10s from when the phone was last heard. A phone that goes silent without closing is noticed after 12 to 17s. | Nothing to wait for. |
| 16 | The host can remove a player in the lobby and after a game, and can end a paused game. | Codes are short, so strangers can wander in, and a paused game needs a way out. |
| 17 | In a full lobby a new player takes the seat of whoever has been offline longest. Mid-game, seats are kept. | Otherwise one dead phone blocks a seat all night. |
| 18 | Room codes use 20 consonants. | They cannot spell words. |
| 19 | First person into a room is its host. | The creator lands there before the link exists for anyone else. |
| 20 | Rate limits are per address: 10 rooms, 120 joins, 20 writes a minute. | A party or a school shares one address. |
| 21 | Three players who all matched each other share "most in sync", and two can share the other awards. Wider ties give no award. | The strict version left many games with no awards at all. |
| 22 | Tests use loopback only. Reaching the game from another device is **untested**: this Mac accepts the connection but `workerd` never gets it, while Node and Python do. `workerd` is missing from the firewall's app list, though `--getappblocked` called it permitted. The cause is unknown; a macOS prompt waiting for a click is one guess. | The firewall is your setting, so it was not changed or worked around. |
| 23 | Plain http from a non-localhost name is tested with a mapped host name in the browser. | Same conditions as a phone on home wifi, without needing the network. |
| 24 | When the clock hits zero, the server always waits the full late second, even if everyone has answered. | Phones send unsent typing at zero. Ending on the first arrival lost the rest. |
| 25 | The daily has no timer, and all five answers go in one send. | One send makes "one attempt" simple and safe. Answers are kept on the device until it succeeds. |
| 26 | Daily Match answers are grouped by exact wording after aliases and plurals, without typo matching. | Totals grow one at a time. Typo groups would shift as new answers arrive. Hide still forgives typos. |
| 27 | Daily scores: Match is the share who gave your answer, Hide is 100 minus that share. Total out of 500. Both count you. | The simplest reading of the spec, and easy to explain. |
| 28 | The 30-answer rule is per prompt, and no total shows until all five prompts pass it. | People can skip prompts. |
| 29 | Answers sent after midnight UTC for the old day are refused with an explanation. | "Final" has to mean final. |
| 30 | A day's prompts are stored the first time that day is opened. | Later edits to the prompt files cannot rewrite history. |
| 31 | Daily prompts walk through the approved list in order. | Neighbouring days never repeat. With only 12 and 10 approved prompts, each comes back every 4 to 5 days. More approvals fix that. |
| 32 | Archive days are `noindex` and left out of the sitemap until they have 30 players, 30 answers on every prompt **and** a note in `content/notes.json`. | Notes must be human-written, so none exist yet. |
| 33 | Analytics are our own daily counters in D1. No outside service. | No account needed, and no ids stored. |
| 34 | Today's answers, including on the report form, are shown only to browsers that have played today. My first version of the report test fetched the form without playing and so approved a leak. It was corrected. | "Play first, then peek." |
| 35 | Errors are counted by kind and screen in our own table. No message text is kept. | A message can contain what a player typed. |
| 36 | Ad pages get a per-request nonce policy and are not cached. Every other page keeps a policy that blocks Google's script outright. | The ad rule is enforced by the browser as well as by the templates. |
| 37 | No ad on results until all five prompts have 30 answers, and none on thin archive days. | The spec says never on empty pages. |
| 38 | `npm run dev` turns off wrangler's local data explorer. | It would otherwise be reachable from the same wifi with a forged Host header. |
| 39 | `/ads.txt` and the advertising part of the privacy page appear as soon as `ADSENSE_CLIENT` is set, even with ads off. My earlier test demanded a 404 and was corrected. | Google checks both before approving, and your checklist adds them before turning ads on. |
| 40 | The word filter also reads each daily answer as typed. Ones that fail are counted apart, under a key no honest answer can have. | "sh!t" becomes "sh t" once symbols are stripped, which looked clean. My first version added the stripped wording to the hidden list, which let one person hide any honest answer everywhere. |
| 41 | After 90 days, daily wordings that fewer than 5 people used are folded into one unnamed total. | A one-off answer could hold something personal. |
| 42 | One IPv6 /64 counts as one address for rate limits. Codes nobody used are freed after 30 minutes. Reconnecting does not extend a room's 24 hours. | One home could otherwise make endless rooms, and a forgotten tab could keep one forever. |
| 43 | An answer that is one typo from two different known answers joins neither. | "eight" was gluing "height" and "weight" together. The host can still join them. |
| 44 | `groups_replayed` counts a room once, when most of the same people start again within 10 minutes of a game that ran to the end. `rooms_finished` counts a room once. | These are the numbers section 10 asks for. Game counts are kept too. |
| 45 | Accepted, not fixed: a person who clears cookies can play the daily repeatedly, and five such plays can make an answer public. | The spec calls one-per-browser a light limit. The word filter, the report link and your review before writing a day's note are the other layers. No archive day is indexed or carries ads before you write its note. |
| 46 | Accepted, not fixed: someone who guesses a live code can join its lobby, and a removed player can rejoin. | There are 160,000 codes and a rate limit on tries. The host can remove people. |
| 47 | The person who opened a room gets the lobby back if they stepped out while fewer than 3 others were there. | Sharing the link means leaving the browser, and the first friend to join was becoming host. With enough people to start, the spec's 10s rule stands. |
| 48 | Someone who dropped under 5 seconds before a round starts is still dealt in. | The spec counts players connected at the start, but a badly timed refresh cost the whole round. |
| 49 | A Hide typo that fits two accepted answers goes to the one with the same first letter, then to the one with a letter missing or extra. | "Tursday" was being read as Tuesday. It changes who crashes, so it is worth knowing. |
| 50 | In Match, unlisted words one letter apart can chain into one group (house, horse, mouse). Accepted. | Each pair is one typo apart, which the spec allows. Known answers never chain. |
| 51 | The daily counts a word and its plural together even when they mean different things (glass, glasses). Accepted. | The spec asks for simple plurals to be equal. |
| 52 | Numbers of 7 or more digits are not shown publicly, unless they are round amounts like 1,000,000. | They may be phone numbers. The limit was 5 digits, which hid "$10,000". |
| 53 | A room with anyone in it wakes every 5 seconds to look for silent phones. | That is how a dark phone loses the host role in 12 to 17s. It uses more Durable Object time than waking every 20s. |
| 54 | Hosting moved from Cloudflare to Vercel, at the owner's request. This replaces section 6 of BUILD.md, and every earlier mention here of Workers, Durable Objects, D1 or wrangler. | Vercel Functions now serve WebSockets. The rules, screens and SQL did not change. |
| 55 | Rooms live in Upstash Redis as one record with a version. A server saves only if the version is the one it read, and tries again if not. | Vercel can put phones from one room on different servers, and each of them runs the room's clock. |
| 56 | The daily stays on SQLite, hosted by Turso. | Results rely on a SQLite rule for picking the commonest wording. Every query could stay as it was. |
| 57 | Phones open a new connection after 3 to 4 minutes and then drop the old one. | Vercel ends each connection at 5 minutes on the free plan. Waiting for that would show everyone as away at once. |
| 58 | A phone on a server that died is let go after 17 to 22s, against 12 to 17s for one that just went silent. | The other servers only hear about it through a shared note, updated every 5 seconds. |
| 59 | A tab hidden for 10 minutes outside a game stops reconnecting until someone looks at it. | An open connection keeps a Vercel server running, and costs Redis commands. |
| 60 | Rate limits count in Redis, next to the IP address, for one minute. The privacy page says so. | Separate servers have to share the count. |
| 61 | Database changes run as part of the Vercel build, which stops with instructions if no database is connected. | One less step to forget. |
| 62 | Connect the live Redis and Turso to Vercel's Production environment only. Builds of other branches then stop at the database step. | A test build sharing them would write to real rooms and the real daily. |
| 63 | The host can start with 1 or 2 players, at the owner's request. Bluff rounds become Hide or Match until three are playing. These games count as `small_games_started` only. | BUILD.md asks for 3 to 8. Nobody can guess with fewer than three, and solo tries would hide whether real groups play again. |
| 64 | Someone who starts alone plays three bots, at the owner's request. They have "Bot" in their names, answer only from a prompt's known answers, sit out Bluff, never host, give up seats to people, and are gone when more than one person starts the next game. | A lone player had nobody to match and no scoreboard. Bot games stay out of the main counts, and bots never touch the daily. |
| 65 | One shell and one module per game, described in PLATFORM.md. Sameish keeps its old place in the room record. | Rooms saved before the change still load, and no old test had to change. |
| 66 | "Start anyway" and bots stay, for Sameish only. The home page and How to play now both say so. | Section 8 asks for rules, copy and behaviour to agree. You asked for both features earlier. |
| 67 | The Hide list-size rule stays. With 3 to 5 players nobody sees a repeat within three Sameish games. From 6 up they can, until longer lists are approved. | An existing test pins the rule. The drafts already hold enough long lists. |
| 68 | Charades: the shared target is 3 words per turn. Teams with different numbers of turns are compared by words per turn. | Everyone has exactly one turn, so a team of 3 would otherwise beat a team of 2 by size. |
| 69 | A Charades turn ends early if every approved word has come up in it. Across turns, the words seen longest ago come back first. | Only 10 words are approved so far. |
| 70 | A word pack is offered once it has 15 approved words. Until then there is only "A mix". | A smaller pack repeats within one game. |
| 71 | In Heads up, each half of the guesser's screen is a button. Tilt is off until that player turns it on. | They tap without looking. |
| 72 | The performer can correct a wrong tap for 15 seconds after the turn. They can also sit out, and nothing is said about it. | People mis-tap, and nobody should be made to act. |
| 73 | The host can end any game at any time, Sameish included. | A game nobody likes needs a way out. |
| 74 | Charades and Deep never pause for a sleeping phone. Phones are asked to stay awake during games. | People put phones down while they talk. |
| 75 | Crack It: puzzles have 5, 6 and 7 things and last 2, 3 and 4 minutes. The third wrong try ends a puzzle. | "Two wrong submissions allowed." |
| 76 | Every single clue in a puzzle is needed, not just every player's share. | Then any way of dealing them is fair, and sharing out a leaver's clues needs no new puzzle. 21,000 puzzles are checked by a solver, which is itself checked against trying every order. |
| 77 | A phone away for 15 seconds has its clues copied to the others. It keeps its own. | A dead phone never "leaves", and by design the puzzle can't be solved without it. |
| 78 | Things are moved by dragging, by tapping twice, or with arrow keys. Moves are sent once, on drop. | Works for everyone, and keeps Redis use low. |
| 79 | Someone who taps Leave has left, even if their phone hangs up before the server reads it. | Found while testing Crack It. They used to linger as "away". |
| 80 | Guessing first is on for friends, close friends and couples. Family is off. | The spec says "friends and closer" and keeps family at level 1. |
| 81 | If nobody says who is here, Deep plays as if they had just met: level 1, no guessing. | The safest reading. |
| 82 | Deep guesses are deleted when each turn ends, not when the game does. | Sooner is better, and nothing needs them later. |
| 83 | An away phone counts as "not yet" in the level vote after 10 seconds. The result only shows once everyone is counted. | Deciding on the first "no" would show whose tap it was. |
| 84 | If someone new joins above level 1, the group goes back to level 1. The screen says that someone new is here. | They never agreed to go deeper. |
| 85 | With two players, a "yes" that leads to "Staying here" tells that person how the other voted. Accepted. | It can't be hidden with two people. |
| 86 | A forgotten room that holds private words typed in Deep is deleted 2 hours after the last tap, not 24. | If everyone just walks away, nothing else would delete them. |
| 87 | The line-up is worked out from how long each game usually takes with that many people, and is redone as people join until the host changes it. | Deep with eight people takes far longer than with three. The screen says "About 33 minutes", never an exact number. |
| 88 | A mood always gets its game, even if that runs over. Eight loud friends who ask for 15 minutes are told "About 22 minutes". The test for night lengths allows only that. | Loud without Charades isn't loud. It happens only with big groups and 15 minutes. |
| 89 | Games a group isn't usually given fill a long night that would otherwise be half empty, and make up "Surprise us". | Two people can't play Sameish, so 45 minutes would have been 11. |
| 90 | Whoever set up the night gets the host's controls back when their phone wakes. In a single game the new host keeps them, as before. | Phones sleep during a long night. |
| 91 | One bonus question between games and at most two at the very end. 30 seconds to pick, then the answer for 12. The host can skip. No points. | Without a limit, one test night ended with 12 in a row. |
| 92 | A bonus question never asks about the game that just ended, unless it uses words somebody kept in Deep. | That would be a memory test, not a callback. |
| 93 | Everyone is asked about kept words, including whoever said them. Kept words need three people. | If one person weren't asked, that would be the answer. With two, there's nothing to guess. |
| 94 | Kept words are deleted once asked or skipped, when taken back, when the speaker leaves, at the recap, and 2 hours after everyone walks away. A bookmark button, only on the speaker's phone, takes them back at any time. | The spec says any time, and that they go when the night ends. |
| 95 | Nights are counted apart from single games, and a Sameish game inside a night doesn't count towards "groups that play again". | That number judges whether people choose Sameish again. In a night they didn't choose. |
| 96 | If the host stops Charades mid-turn, the turn counts only if a word was guessed. | One good guess shouldn't vanish from the recap. |
| 97 | The site is called Roomful, as UNIVERSE.md says. The daily stays "Sameish daily". | The daily is a game of Sameish, and people have shared it under that name. |
| 98 | "Save image" draws the card on the phone and uses the share sheet, or downloads it. Nothing is uploaded. | Names stay on the phone. |
| 99 | The host can carry on without someone who is connected but not looking: after 15 seconds in Charades, a minute in Deep, and 15 seconds after the last "ready" in Crack It if at least half agree. | One person in the kitchen shouldn't stop everyone. Deep waits longer, so a hard question is never rushed. |
| 100 | A vote to go deeper closes after a minute, and silence is a no. No clock is shown. | It used to wait for ever for a phone that was on but ignored. |
| 101 | With two players, Deep says plainly that "staying here" can give an answer away. | Decision 85 accepted this, but the screen still promised nobody would know. |
| 102 | During a night, a full room is full even if someone is asleep between games. | A ninth person could take the seat, and the kept words, of someone whose phone had dimmed. |
| 103 | A question about kept words ends if anyone at all leaves. | If it ended only when the speaker left, that would name them. |
| 104 | If the host is the one everyone is waiting for, anyone can carry on without them, after the same wait as in 99. Once the host has chosen to answer in Deep, the wait is five minutes. In Crack It more than half must be ready. If the host's phone drops, a new host takes over after 10 seconds as usual. | Otherwise a host in the kitchen stops the game for everyone. But one guest must not be able to cut the host off or use up the tries. |
| 105 | The vote in Deep shows how many have tapped, never who. It says that silence counts as "Not yet". | With names, one missing tap showed who kept the group where it was. |
| 106 | Between games the host can remove someone who is away, with a second tap to confirm. Not with two people, and not if they have just come back. A stand-in host can remove the person who set up the night too, and removing one of three people still drops Sameish for that night. | A phone that went home would otherwise vote "not yet" all night. |
| 107 | Changing the line-up keeps the number of Deep turns. Changing the mood or length works it out again. | Removing another game used to make the deepest level unreachable. |
| 108 | Someone who joins during a deeper question doesn't change it. The next question is level 1. | The speaker is already answering. |
