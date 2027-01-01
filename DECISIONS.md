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
