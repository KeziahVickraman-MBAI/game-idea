# How the shell and the games fit together

One room, one link, one pure reducer. The **shell** owns people, host, pausing, the clock, the plan for the night, bridges, bonus questions and the recap. A **game** owns only what happens inside itself.

## Room state

`src/shared/state.ts` has the shape and the small helpers every game needs.

- Shell: `players`, `hostId`, `phase`, `startedAt`, `endsAt`, `paused`, `needs`, `game` (which one is on), `plan` (a night, or one game), `step`.
- Each game has one slice of its own and touches no other: `rounds` (Sameish), `charades`, `crack`, `deep`. Sameish keeps its old name, so rooms saved before this change still load. No `game` in a saved room means Sameish.
- `step` goes up by one each time a phase begins. New games' messages carry it, and an old one is refused as `stale`. A double tap can never act on the next person's turn.

## A game module

`src/shared/games/<id>.ts` exports one `GameModule`:

| Part | Meaning |
| --- | --- |
| `id`, `name`, `min`, `max`, `minutes(players, options)`, `moods`, `groups` | In `catalogue.ts`, which phones may import. It holds no content. |
| `phases`, `busy` | The phases it owns, and the ones where a connection swap would interrupt someone |
| `intents` | The messages it accepts (valibot). `protocol.ts` joins them all |
| `start(s, ctx, options)` | Sets its slice and enters its first phase |
| `intent(s, me, message, ctx)` | Checks who may send it, then acts or returns an error |
| `due(s, d)` / `early(s, ctx)` / `advance(s, ctx)` | When the phase ends by itself, whether it can end sooner, and what follows |
| `wake(s, d, now)` | Other times it needs a tick |
| `joined`, `left` | Someone arrived, or left for good |
| `pauses` | Whether too few phones online stops the clock. Deep and Charades say no: phones sleep while people talk |
| `played(s, id)` | Whether this person should stay on the scoreboard after leaving |
| `view(s, me)` | The only thing phones see of it, one person at a time |
| `highlights(s)`, `facts(s)` | For the recap and for bonus questions |
| `close(s)` | Deletes what must not outlive the game |

## Night flow

`lobby` (who, mood, how long, line-up) → `bridge` (what's next, options, Start / Skip / Call it a night) → game → `final` (that game's results) → `bonus` if there is a callback to use → `bridge` … → `recap`.

One-game rooms: `lobby` → game → `final`, as Sameish always did. Nothing starts without a tap from the host.

## Secrets

| Secret | Who may see it | Until |
| --- | --- | --- |
| Charades word | The phone that shows it only: the actor's in Act it, the guesser's in Heads up. Only that phone may send Got it or Pass | The turn ends |
| Crack It clues | Their holder only. The solution: nobody | The puzzle ends |
| Deep question | The spotlight only | They choose Answer. Never, if they pass or swap |
| Deep guesses | Their writer only | The speaker shows them. Deleted when the turn ends |
| Deep level vote | The voter only | Never shown. Deleted when counted |
| That someone passed | Not stored anywhere | |
| "Use this later" words | The speaker only | Used in a bonus question. Deleted on withdrawal or at the recap |

Every game has a test that plants a marker in each secret and walks every phase as every player. A build test checks that no word or question is in the files phones download. Content reaches games through `ctx.bank`, never by import. Passes and "not yet" votes are never counted in metrics.

## When a phone sleeps or drops

A locked phone looks like a drop, and some waits have no clock. So:

| Waiting for | If their phone is away |
| --- | --- |
| Deep spotlight | The talk goes on. The host gets a "Carry on without Ana" button |
| Deep guesses | Only phones here are waited for. The speaker can start at any time |
| Deep level vote | Counts as "not yet" after 10s. Nothing is decided until everyone is counted |
| Crack It ready | Only phones here are needed |
| Crack It clues | After 15s their clues are copied to the others. At once if they leave for good |
| Charades performer, before the turn | The host can skip them straight away |
| Charades performer, during the turn | The clock runs out as normal |

The host can also end any game at any time. Phones are asked to stay awake while a game is on.

If everyone just walks away, nothing runs to clean up. So a room holding typed Deep words is deleted 2 hours after the last tap, not 24.

## Inside a phase

`step` stops a tap from landing in a later phase. Taps that repeat inside one carry the item they are about as well: the card number in Charades, the question number in Deep, the board version in Crack It.
