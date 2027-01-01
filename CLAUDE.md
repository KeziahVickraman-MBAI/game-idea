# Sameish (working title; spec calls it Hive Mind)

Browser party game. Spec: BUILD.md. Status: PROGRESS.md. Choices: DECISIONS.md. Audits: AUDIT.md.

## Commands
- `npm run dev` build client, migrate local D1, serve on 0.0.0.0:8787
- `npm run verify` typecheck, lint, unit, build, browser tests. Must exit 0 before "done".
- `npm run test -- <file>`, `npm run test:e2e -- <file>`

## Shape
- `src/shared` pure rules. `room.ts` is the reducer `(state, event, ctx) => result`; `view.ts` is the only thing clients see.
- `src/worker/room.ts` Durable Object: a thin shell (load, reduce, save, alarm, broadcast). One alarm, set to the earliest deadline.
- `src/worker/pages/*` server-rendered pages. `src/client` Preact game screens.
- `content/*.json` approved prompts only. Drafts live in `content/review` and are never served.

## Rules
- Server decides phase, clock and scores. Clients send intent only.
- No answer, author or hidden prompt may reach a client before its phase. `view.test.ts` guards this.
- Never log answers, nicknames, tokens or IP addresses.
- Never invent crowd data. Under 30 answers, no percentages.
- No ad script on `/r/*` or `/daily`. `ADS_ENABLED` stays off.
- `TEST_HOOKS` is only ever set by test runners, never in wrangler.jsonc.
- Never weaken, skip or delete a test to get green.
- Player text is always rendered as text. No innerHTML.
- Do not deploy, `wrangler login`, or use remote bindings.
- The parent home folder is a different git repo. Only ever commit from this folder.
