# Napkin

Curated per-repo runbook. Keep entries concise (`Context/Pitfall -> Do instead`),
sorted by impact, max 10 bullets per section.

## User Preferences & Corrections
- CodeGraph is indexed in `.codegraph/` -> Always query `codegraph_explore` before grep/find/read_file.
- Use `ponytail` mode when writing code -> Smallest change that fully solves the task; avoid over-engineering.

## Repo & Environment Quirks
- `npm test` runs `npm run build` via `pretest` -> No need to run `npm run build` separately before `npm test`.
- Team uses 5 Windows laptops + 1 Linux machine -> Use `node:path`, LF line endings (`.gitattributes`), and Node built-ins (no native C++ deps or `pg_dump`).
- `apps/client` Vite reads root `.env` via `envDir: '../..'` -> Keep `VITE_API_URL` in root `.env`; `npm test` uses `node --experimental-strip-types` so `client.test.ts` works on Node `22.6`–`22.17` too.
- `app-server` `/health` reads `Date.now()` before `await getCloudTime()` -> Clamp `< 2000 ms` `local - cloud` difference as RTT rather than OS clock skew.

## Mistakes to Avoid
- Do not bypass `setval()` after restoring explicit IDs in PostgreSQL -> Reset sequences for `users` and `messages` inside the restore transaction.

## What Worked
- `codegraph_explore` returns blast radius + verbatim line-numbered source in one call.
