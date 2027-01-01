# Progress

| Milestone | State |
| --- | --- |
| M1 Rules | done: matching and scoring, 117 tests |
| M2 Party mode | done: reducer, Durable Object, 4-browser game with refresh and host leaving |
| M3 Feel | done: design, reveal, sound, keyboard handling; checked at 360, 390, 1280 |
| M4 Deploy and playtest | human only; listed in MORNING.md |
| M5 Daily and content pages | done: API, game, results, archive, reports, purge, content pages, rollover tests |
| M6 Launch readiness | done except domain and deploy: counters, error counts, headers, axe, 50-room load test |
| M7 AdSense (off) | done: switch, slots, nonce policy, ads.txt, browser tests |
| Audit rounds | rounds 1 and 2 done and fixed, round 3 next (2 found a high) |

## Log
- M1: wrote tests first, then `matching.ts` and `scoring.ts`.
- M2: reducer and view tests first, then Durable Object shell, Worker routes, all party screens with plain styling.
- M5: daily tests first. `x-test-now` header sets the clock, only when TEST_HOOKS is on.
