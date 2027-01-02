# Progress

| Milestone | State |
| --- | --- |
| M1 Rules | done: matching and scoring, 117 tests |
| M2 Party mode | done: reducer, live rooms, 4-browser game with refresh and host leaving |
| M3 Feel | done: design, reveal, sound, keyboard handling; checked at 360, 390, 1280 |
| M4 Deploy and playtest | human only; listed in MORNING.md |
| M5 Daily and content pages | done: API, game, results, archive, reports, purge, content pages, rollover tests |
| M6 Launch readiness | done except domain and deploy: counters, error counts, headers, axe, 50-room load test |
| M7 AdSense (off) | done: switch, slots, nonce policy, ads.txt, browser tests |
| Audit rounds | three rounds done; round 3 found no critical or high issues |

Universe (UNIVERSE.md), on the `universe` branch:

| Milestone | State |
| --- | --- |
| U1 Shell, fixes | done: Sameish is a module, no old test changed |
| U2 Charades | done |
| U3 Crack It | done: 21,000 generated puzzles proven fair |
| U4 Deep | done |
| U5 The night | done: line-up, bridges, bonus questions, recap, home page |
| U6 Audit, content for review | done. The drafts wait for your approval |

## Log
- M1: wrote tests first, then `matching.ts` and `scoring.ts`.
- M2: reducer and view tests first, then Durable Object shell, Worker routes, all party screens with plain styling.
- M5: daily tests first. `x-test-now` header sets the clock, only when TEST_HOOKS is on.
- M6: load test with 50 rooms, error counting, socket cap, security headers, axe on every screen.
- M7: ads behind `ADS_ENABLED`, tested against a fake Google script.
- Audit 1: two reviewers, real-time games in Chromium. Audit 2: one reviewer, WebKit games; found a high caused by an audit 1 fix. Audit 3: one reviewer, no critical or high.
- Vercel: moved off Cloudflare (decisions 54 to 61). Old Worker tests ported one for one, plus tests with two servers sharing one Redis, a server dying, and a game played across constant connection swaps.
