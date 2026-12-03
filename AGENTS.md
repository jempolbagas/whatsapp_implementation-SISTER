# Agent Instructions (`wa-sister`)

## 1. CodeGraph (Code Discovery)
This repo is indexed in `.codegraph/`. Use CodeGraph **before** `grep`, `find`, or reading files when locating or understanding code:
- **MCP:** Call `codegraph_explore` with `projectPath` and `query` (symbols, file names, or a flow question). Treat returned source as already read.
- **CLI fallback:** `codegraph explore "<symbol names or question>"`

## 2. Napkin (Persistent Repo Runbook)
Maintain `.agents/napkin.md` as a concise per-repo runbook across sessions:
- **Session start:** Read `.agents/napkin.md` silently before editing or running commands.
- **During work:** Log high-signal findings immediately (`Pitfall / Context -> Do instead`): user preferences, agent mistakes, repo/OS quirks, and what worked.
- **Keep it lean:** Max 10 bullets per section, ~120 lines total. Never store secrets or raw command dumps.

## 3. Project Quick Reference
- **Stack:** Node.js v22 LTS, npm workspaces (`packages/shared`, `apps/app-server`, `apps/backup-server`, `apps/client`), Hono, Drizzle ORM, Neon PostgreSQL.
- **Build & Test:** `npm test` (runs `pretest` build across workspaces, then `node --test`).
- **Specs:** `docs/PRD.md` and `docs/handoff.md`.
