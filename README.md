# wa-sister — Distributed Client–Server Messaging System

A distributed text messaging system adapting **WhatsApp's Client–Server architecture** over HTTP for *Tugas Sistem Terdistribusi*. Built as a cross-OS Node.js v22 LTS monorepo (5 Windows laptops + 1 Linux machine) designed for a 6-device live presentation on a shared mobile hotspot.

## Overview & Key Features

- **Per-User Local Application Servers over HTTP:** 4 user laptops each run their own React + Vite client (`:5173`) and local Hono HTTP server (`127.0.0.1:3001`), communicating via 2-second HTTP polling and an explicit **Refresh** button.
- **Single Shared Cloud Database & Clock Authority:** All nodes connect to one **Neon PostgreSQL** instance storing `users`, `messages`, and `backup_logs`. Every timestamp uses `TIMESTAMPTZ DEFAULT NOW()` so message ordering (`created_at ASC, id ASC`) follows the Cloud DB clock regardless of local OS clock skew.
- **Authentication & Strict Anti-IDOR Isolation:** Pre-seeded accounts log in with `username` or `email` + `password` (`scrypt` + HS256 JWT). Peer directory (`GET /users`) exposes only `{ id, username }`, and cross-user reads or spoofed `senderId` / `asUserId` / `targetUserId` parameters return `403 Forbidden`.
- **Desktop/PC Backup Storage & Disaster Recovery:** A dedicated Backup Storage PC (`0.0.0.0:4000` on the hotspot LAN) stores Windows/Linux-safe, SHA-256-signed JSON snapshots on local disk (not Google Drive). Supports both user-scoped backups (**Backup My Data**) and full-system snapshots with tamper-checked (`422`), idempotent (`ON CONFLICT DO NOTHING`), transactional restore + PostgreSQL `setval()` sequence resets.
- **Zero Native Build Dependencies:** Pure JS/TS stack (`pg`, Drizzle ORM, Hono, Node built-in `node:crypto` & `node:test`) with no `node-gyp`, `pg_dump`, or Docker required.

## System Architecture

```mermaid
flowchart TD
    subgraph Users["4x User Laptops (Shared Mobile Hotspot)"]
        C["Client UI (React + Vite :5173)"] -->|"HTTP localhost:3001"| S["Local App Server (Hono :3001)"]
    end

    S -->|"TLS / SQL (Drizzle + pg, max 3)"| DB[("Neon Cloud PostgreSQL\nPrimary Store + Master Clock")]
    S -.->|"HTTP over Hotspot LAN\nPOST /backup/user (x-backup-key)"| B["Backup Storage PC\n(Hono 0.0.0.0:4000 + Local Disk)"]
    B <-->|"TLS / SQL Snapshot &\nTransactional Restore"| DB
```

### 6-Member Role Topology

| Role | Count | Responsibilities |
| :--- | :---: | :--- |
| **Client + App Server** | 4 | Run `apps/client` (`:5173`) + `apps/app-server` (`:3001`); demonstrate messaging, clock sync, anti-IDOR, and personal backup. |
| **Cloud DB Manager** | 1 | Manage Neon PostgreSQL, run `db:push` / `db:seed`, inspect tables, and run `db:wipe` to simulate DB failure. |
| **Backup Storage Manager** | 1 | Run `apps/backup-server` (`:4000`) on hotspot LAN, manage local `BACKUP_DIR`, and run full backup & restore CLI commands. |

## Tech Stack

- **Runtime & Workspaces:** Node.js v22 LTS, npm workspaces, TypeScript
- **Backend APIs:** Hono, `@hono/node-server`, `hono/jwt`, Zod
- **Database:** Neon PostgreSQL, Drizzle ORM, `pg` (and `@electric-sql/pglite` for offline automated tests)
- **Frontend:** React, Vite, Tailwind CSS
- **Security & Testing:** `node:crypto` (`scryptSync`, `timingSafeEqual`, SHA-256), `node:test`

## Repository Structure

```text
.
├── apps/
│   ├── app-server/      # Per-user local Hono HTTP API (:3001)
│   ├── backup-server/   # Backup Storage PC HTTP API (:4000) + CLI
│   └── client/          # React + Vite SPA (:5173)
├── packages/
│   └── shared/          # Drizzle schema, DB client/scripts, crypto, filename utils, Zod contracts
├── scripts/
│   └── smoke-neon-hotspot.mjs  # Live Neon TLS, pool concurrency & Backup PC LAN check
├── docs/
│   ├── PRD.md           # Full Product Requirements Document & API specs
│   ├── demo-runbook.md  # Step-by-step 6-device live presentation runbook
│   ├── handoff.md       # Architecture decisions & constraints
│   └── project_brief.md # Original assignment brief
├── .env.example         # Environment variable template
└── package.json         # Root workspace scripts
```

## Quick Start

### 1. Prerequisites

- **Node.js v22 LTS** and **npm** installed on each machine.
- A shared **Neon PostgreSQL** pooled connection string (`sslmode=require`).

### 2. Configure Environment

Copy `.env.example` to `.env` at the repository root and fill in the values for your machine's role:

```bash
cp .env.example .env
```

Key variables (see [`.env.example`](.env.example) and [`docs/demo-runbook.md`](docs/demo-runbook.md) for the per-role matrix):

| Variable | Description | Default / Example |
| :--- | :--- | :--- |
| `DATABASE_URL` | Neon pooled PostgreSQL URL | `postgresql://...?sslmode=require` |
| `JWT_SECRET` | HS256 signing secret (32+ chars) | `replace-with-32-plus-char-random-secret` |
| `NODE_NAME` | Local node identifier shown in `/health` & UI | `laptop-bagas` |
| `CLOCK_SKEW_MS` | Optional display offset (ms) for clock-sync demo | `0` |
| `BACKUP_API_KEY` | Shared `x-backup-key` secret | `sister-demo-backup-key-2026` |
| `BACKUP_PC_URL` | Backup PC LAN URL (use `http://127.0.0.1:4000` on Backup PC) | `http://192.168.43.10:4000` |
| `BACKUP_DIR` | Local disk directory for JSON snapshots | `./backups` |
| `VITE_API_URL` | Local App Server URL read by Vite from root `.env` | `http://localhost:3001` |
| `SEED_DEFAULT_PASSWORD` | Password for pre-seeded accounts | `SisterDemo2026!` |

### 3. Install, Build & Initialize Database

```bash
npm install
npm run build

# Run once by the Cloud DB Manager:
npm run db:push
npm run db:seed
```

Pre-seeded accounts (`SEED_DEFAULT_PASSWORD`, default `SisterDemo2026!`):
`bagas`, `yasmin`, `fathoni`, `allia`, `allysa`, `lia` (emails: `<username>@student.uns.ac.id`).

### 4. Run Services

- **Backup Storage PC** (ensure TCP port `4000` is allowed in the OS firewall):
  ```bash
  npm run dev:backup
  ```
- **User Laptops** (run in two terminals):
  ```bash
  npm run dev:app
  npm run dev:client
  ```
  Then open `http://localhost:5173`.

## Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run build` | Compile `shared`, `app-server`, `backup-server`, and `client` workspaces |
| `npm test` | Build all workspaces (`pretest`) and run all unit/integration tests via `node --test` |
| `npm run db:push` | Create `users`, `messages`, and `backup_logs` tables & indexes in PostgreSQL |
| `npm run db:seed` | Idempotently seed the 6 pre-configured team accounts |
| `npm run db:wipe` | `TRUNCATE` all tables (`RESTART IDENTITY CASCADE`) for the disaster-recovery demo |
| `npm run dev:app` | Start the local Application Server (`127.0.0.1:3001`) |
| `npm run dev:backup` | Start the Backup Storage Server (`0.0.0.0:4000`) |
| `npm run dev:client` | Start the Vite development server (`http://localhost:5173`) |
| `npm run backup:health` | Check Backup Storage PC health & DB/disk status |
| `npm run backup:full` | Trigger a full-system SHA-256 JSON snapshot on the Backup PC |
| `npm run backup:list` | List stored backup snapshots in `BACKUP_DIR` |
| `npm run backup:restore -- <filename>` | Verify SHA-256 and idempotently restore a full snapshot to Cloud DB |
| `npm run smoke` | Run live Neon TLS, pooled concurrency, and Backup PC hotspot reachability checks |

## HTTP API Summary

### Local Application Server (`apps/app-server`, `:3001`)

| Method & Path | Auth | Purpose |
| :--- | :--- | :--- |
| `GET /health` | Public | Returns local node time, `clockSkewMs`, and Neon `cloudDbTime` |
| `POST /auth/login` | Public | Authenticate with `username` or `email` + `password`; returns JWT + user profile |
| `GET /auth/me` | Bearer JWT | Return current authenticated user profile |
| `GET /users` | Bearer JWT | Return peer directory (`{ id, username }` only — no emails) |
| `POST /messages` | Bearer JWT | Send a text message (`1–4,000` chars); rejects spoofed `senderId` with `403` |
| `GET /messages?withUserId=<id>` | Bearer JWT | Fetch 1-to-1 thread ordered by `created_at ASC, id ASC`; rejects mismatched `asUserId` with `403` |
| `GET /conversations/:userA/:userB` | Bearer JWT | Fetch conversation if caller is a participant; otherwise `403` |
| `POST /backups/request` | Bearer JWT | Request user-scoped backup on Backup PC; rejects mismatched `targetUserId` with `403` |

### Backup Storage Server (`apps/backup-server`, `:4000`)

All routes require the `x-backup-key` header (`401` if missing, `403` if invalid).

| Method & Path | Purpose |
| :--- | :--- |
| `GET /health` | Verify `BACKUP_DIR` is writable and Neon DB is reachable |
| `POST /backup/user` | Export a single user's profile (without `passwordHash`) and messages to a signed JSON file |
| `POST /backup/full` | Export all users and messages to a signed JSON file for disaster recovery |
| `GET /backups` | List `.json` snapshot files and byte sizes in `BACKUP_DIR` |
| `POST /restore/full` | Validate filename & SHA-256 (`422` on tamper), restore transactionally, and reset serial sequences |

## Testing & Verification

Run the automated test suite (uses in-memory PGlite — no live database required):

```bash
npm test
```

Verify live Neon PostgreSQL and Backup PC connectivity over the hotspot before presenting:

```bash
npm run smoke
```

## Documentation

- [`docs/PRD.md`](docs/PRD.md) — Architecture Decision Records, schema invariants, API contracts, and acceptance criteria.
- [`docs/demo-runbook.md`](docs/demo-runbook.md) — Complete 5-scene live presentation operator guide (Windows PowerShell & Linux Bash commands).
- [`docs/handoff.md`](docs/handoff.md) — Project context, constraints, and stack rationale.
