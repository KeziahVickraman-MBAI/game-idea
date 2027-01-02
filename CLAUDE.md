# Sameish (working title; spec calls it Hive Mind)

Browser party game. Spec: BUILD.md. Status: PROGRESS.md. Choices: DECISIONS.md. Audits: AUDIT.md.

## Commands
- `npm run dev` build, start a local Redis, serve on 0.0.0.0:8787. Its database is in `.data`.
- `npm run verify` typecheck, lint, unit, build, browser tests. Must exit 0 before "done".
- `npm run load` 50 games at once, and how many Redis commands they cost
- `npm run test -- <file>`, `npm run test:e2e -- <file>`

## Shape
- `src/shared` pure rules. `room.ts` is the reducer `(state, event, ctx) => result`; `view.ts` is the only thing clients see.
- `src/server/vercel.ts` is the entry on Vercel (through `api/server.js`), `local.ts` the one everywhere else. Both use `node.ts`, a plain `http` + `ws` server.
- `src/server/rooms.ts` runs live rooms. Phones in one room can be on different servers, so the truth is a versioned record in Redis (`store.ts`): load, reduce, save if nobody else has, publish. Never keep room state only in memory.
- `src/server/db.ts` is SQLite: a file locally, Turso over HTTPS on Vercel. The Vercel entry must not import `@libsql/client` itself, whose native binary is not in the bundle.
- `src/server/pages/*` server-rendered pages. `src/client` Preact game screens.
- `content/*.json` approved prompts only. Drafts live in `content/review` and are never served.

## Rules
- Server decides phase, clock and scores. Clients send intent only.
- No answer, author or hidden prompt may reach a client before its phase. `view.test.ts` guards this.
- Never log answers, nicknames, tokens or IP addresses.
- Never invent crowd data. Under 30 answers, no percentages.
- Connections last 5 minutes at most on Vercel. Phones swap sockets before that (`swap` message); `maxDuration` and `SOCKET_LIFE` must agree.
- No ad script on `/r/*` or `/daily`. `ADS_ENABLED` stays off.
- `TEST_HOOKS` is only ever set by test runners, never in vercel.json, and ignored on Vercel.
- Never weaken, skip or delete a test to get green.
- Player text is always rendered as text. No innerHTML.
- Do not deploy, run `vercel login` or `vercel link`, or touch the live Redis or Turso.
- The parent home folder is a different git repo. Only ever commit from this folder.
