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
| `joined`, `left` | Someone arrived, or left for good. Dropping and coming back need nothing |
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
| Charades word | The performer only | The turn ends |
| Crack It clues | Their holder only. The solution: nobody | The puzzle ends |
| Deep question | The spotlight only | They choose Answer. Never, if they pass or swap |
| Deep guesses | Their writer only | The speaker shows them. Deleted when the turn ends |
| Deep level vote | The voter only | Never shown. Deleted when counted |
| That someone passed | Not stored anywhere | |
| "Use this later" words | The speaker only | Used in a bonus question. Deleted on withdrawal or at the recap |
