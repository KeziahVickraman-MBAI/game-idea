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
| 12 | For Hide, the prompt whose answer count best fits 1.5 to 3 times the players is chosen, unused ones first. | With 7 or 8 players only months and zodiac signs truly fit. Larger sets are drafted for review. |
| 13 | The 20s auto-advance starts when the reveal animation ends. A join by the host keeps it open at least 10s more. | With 8 Bluff answers the reveal itself lasts longer than 20s. The host can skip at any time. |
| 14 | An input phase waits 5s for someone who just dropped before ending early. | A refresh should not cost you the round. |
| 15 | Host leaving on purpose hands over at once. Losing signal waits the 10s. | Nothing to wait for. |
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
| 32 | Archive days are `noindex` and left out of the sitemap until they have 30 players **and** a note in `content/notes.json`. | Notes must be human-written, so none exist yet. |
| 33 | Analytics are our own daily counters in D1. No outside service. | No account needed, and no ids stored. |
| 34 | Today's answers, including on the report form, are shown only to browsers that have played today. My first version of the report test fetched the form without playing and so approved a leak. It was corrected. | "Play first, then peek." |
| 35 | Errors are counted by kind and screen in our own table. No message text is kept. | A message can contain what a player typed. |
| 36 | Ad pages get a per-request nonce policy and are not cached. Every other page keeps a policy that blocks Google's script outright. | The ad rule is enforced by the browser as well as by the templates. |
| 37 | No ad on results until all five prompts have 30 answers, and none on thin archive days. | The spec says never on empty pages. |
| 38 | `npm run dev` turns off wrangler's local data explorer. | It would otherwise be reachable from the same wifi with a forged Host header. |
