# Product Requirements Document (PRD) — Distributed Client–Server Messaging System

> **Project:** WhatsApp Client–Server Architecture Adaptation (*Tugas Sistem Terdistribusi*)  
> **Source Blueprints:** [project_brief.md](file:///mnt/data/life-hub/00_Workspace/Uni_Projects/whsatsapp%20implement-SISTER/docs/project_brief.md) · [handoff.md](file:///mnt/data/life-hub/00_Workspace/Uni_Projects/whsatsapp%20implement-SISTER/docs/handoff.md)  
> **Deliverable Format:** Live multi-device presentation (*tidak dikumpulkan, melainkan melakukan presentasi*)  
> **Team Composition:** 6 members (5 Windows laptops + 1 Linux machine)

---

## 1. Executive Summary & Presentation Requirements Baseline

### 1.1 Product Purpose
This system implements **WhatsApp's Client–Server distributed architecture** adapted strictly for the *Tugas Sistem Terdistribusi* presentation requirements. Rather than building a full consumer WhatsApp clone, it demonstrates core distributed-systems mechanics across 6 physical devices on a shared mobile hotspot:
1. **6-Member Role Division (§3):** 4 members run their own local Client + Application Server, 1 member manages 1 shared Cloud Database, and 1 member manages 1 Desktop/PC Backup Storage node.
2. **WhatsApp Client–Server Adaptation over HTTP (§1, §2, §4):** Relevant components only; Client communicates with its local Application Server over **HTTP** (using Node.js v22 LTS + Hono + React/Vite instead of XAMPP/Laragon).
3. **Single Cloud Database & Clock Synchronization (§2c, §4):** All 4 Application Servers connect to **1 shared Cloud Database** (Neon PostgreSQL) storing user data, messages, and system data, where system time follows the Cloud DB clock rather than local device clocks.
4. **Inter-User Data Exchange (§2a, §2b, §4):** Users send and receive text messages with other users through their respective local Application Servers.
5. **Login & Private Data Isolation (§4):** Each user logs in with `username` or `email` + `password`; private data is accessible only to its owner, and unauthorized cross-user reads/actions are strictly blocked.
6. **PC Backup Storage & Disaster Recovery (§2d, §4):** Backup lives on a team member's Desktop/PC (**not** Google Drive), saves a copy of Cloud DB data on user request, and restores Cloud DB data when the primary Cloud Database suffers failure/data loss.

### 1.2 Explicit In-Scope vs. Out-of-Scope Boundaries

| In Scope | Explicitly Out of Scope (Non-Goals) |
| :--- | :--- |
| Text-only 1-to-1 messaging (`1–4,000` chars) | Voice/video calls, media/image/file uploads, Media CDN |
| Pre-seeded login (`username` or `email` + `password`) | Self-registration UI, password reset email, OAuth |
| 4 local React + Vite clients + 4 local Hono HTTP App Servers | WebSockets, Server-Sent Events (SSE), push notifications |
| `2,000 ms` HTTP polling + explicit Manual Refresh button | Signal/E2EE key ratchets, group chats, read receipts, stories |
| Neon Cloud PostgreSQL (`TIMESTAMPTZ DEFAULT NOW()` clock sync) | Multi-region DB replication, local SQLite message cache |
| Desktop/PC Backup Server saving SHA-256 JSON snapshots to local disk | Google Drive or external cloud object storage backups |
| Cross-OS Node.js v22 LTS + `npm` workspaces (Windows & Linux) | Docker, Bun, pnpm, `pg_dump`/`psql`, native C++ (`node-gyp`) packages |

---

## 2. Architecture Decision Records (ADRs) & Domain Glossary

### 2.1 Architecture Decision Records

| ID | Decision | Rationale | Consequence |
| :--- | :--- | :--- | :--- |
| **ADR-01** | **Stack:** Node.js v22 LTS + Hono + Drizzle ORM + React/Vite (over XAMPP/Laragon) | Assignment permits XAMPP, Laragon, or any stack. Node 22 + pure-JS `pg` avoids native `node-gyp` and `pg_dump` issues across 5 Windows + 1 Linux laptops. | Shared types/crypto/DB live in `@wa-sister/shared`; single `npm test` verifies all backend invariants. |
| **ADR-02** | **Backup & Recovery:** Dual-mode (User personal snapshot + Manager full-DB snapshot/restore on simulated `TRUNCATE` wipe) | Satisfies both "backup when user requests" and "recover data when Cloud DB fails" without complex multi-master replication. | `POST /backups/request` exports only requester's data; `POST /restore/full` verifies SHA-256 (`422` on tamper) and runs transactional `ON CONFLICT DO NOTHING` + `setval()`. |
| **ADR-03** | **Peer Directory Privacy:** `GET /users` returns `{ id, username }` only (hides `email`) | Satisfies strict owner-only privacy: `email` is private account data and must only be exposed to the owner via `POST /auth/login` and `GET /auth/me`. | Login still accepts `username` or `email`; peer picker UI displays `username` and `User #<id>` without leaking other users' emails. |
| **ADR-04** | **Clock Authority:** Neon `TIMESTAMPTZ DEFAULT NOW()` + `SELECT NOW()` | Guarantees consistent message ordering even when client/laptop clocks diverge (`CLOCK_SKEW_MS` / OS skew). | Neither client nor App Server supplies `created_at` on `INSERT`; `GET /health` exposes local vs `cloudDbTime` side-by-side. |
| **ADR-05** | **Message Refresh & Onboarding:** `2,000 ms` HTTP polling + Refresh button; pre-seeded accounts only | Keeps all Client ↔ App Server communication strictly HTTP and observable in DevTools; avoids signup UI scope creep. | `npm run db:seed` idempotently provisions 6 demo accounts (`bagas`, `yasmin`, `fathoni`, `allia`, `allysa`, `lia`). |

### 2.2 Domain Glossary

| Term | Definition |
| :--- | :--- |
| **Client UI (`apps/client`)** | Browser-based React + Vite SPA running on a user's laptop and communicating over HTTP only with that laptop's local Application Server. |
| **Local Application Server (`apps/app-server`)** | Per-user HTTP API (Hono on `127.0.0.1:3001`) responsible for JWT auth, anti-IDOR guards, message routing to Neon, and proxying personal backup requests. |
| **Cloud Database (`Neon PostgreSQL`)** | Single shared PostgreSQL instance storing `users`, `messages`, and `backup_logs`, acting as both primary store and authoritative clock (`NOW()`). |
| **Backup Storage PC (`apps/backup-server`)** | Dedicated Desktop/PC HTTP service (`0.0.0.0:4000`) on the hotspot LAN storing SHA-256-signed JSON snapshots on local disk (`BACKUP_DIR`) — never Google Drive. |
| **User-Scoped Snapshot (`scope: 'user'`)** | JSON snapshot triggered by an authenticated user containing only their own safe user record (no `passwordHash`) and messages they sent or received. |
| **Full-System Snapshot (`scope: 'full'`)** | JSON snapshot triggered by the Backup Manager containing all `users` (including `passwordHash`) and `messages` for transactional disaster recovery. |
| **System Data (`backup_logs` & Clock State)** | Operational metadata persisted/exposed by Cloud DB (`backup_logs` audit trail + authoritative `cloudDbTime`). |

---

## 3. Team Roles & Hardware Topology

### 3.1 6-Person Ownership Matrix

| Assignment Role | Count | Node | Responsibilities |
| :--- | :---: | :--- | :--- |
| **Client/User + Application Server** | 4 | Laptop (Windows/Linux) | Run own local React+Vite Client (`:5173`) and local Hono App Server (`:3001`); log in as pre-seeded accounts; demonstrate live messaging, clock sync, IDOR rejection, and **Backup My Data**. |
| **Pengelola Cloud Database** | 1 | Laptop + Neon Console | Provision Neon PostgreSQL, run `db:push` and `db:seed`, distribute `DATABASE_URL`, inspect live tables (`users`, `messages`, `backup_logs`), and execute `db:wipe` (`TRUNCATE`) to simulate DB failure. |
| **Pengelola Backup Storage** | 1 | Desktop/PC (Hotspot LAN) | Run `apps/backup-server` (`0.0.0.0:4000`), allow port `4000` in OS firewall, manage local `BACKUP_DIR` snapshots (no Google Drive), trigger `backup:full`, and run `backup:restore` for disaster recovery. |

### 3.2 System Architecture & Trust Boundaries

```mermaid
flowchart TD
    subgraph UserNodes["4x User Devices on Shared Mobile Hotspot (5 Windows / 1 Linux)"]
        C1["Client UI 1 (React + Vite :5173)"] -->|"HTTP localhost:3001"| S1["App Server 1 (Node 22 + Hono)"]
        C2["Client UI 2 (React + Vite :5173)"] -->|"HTTP localhost:3001"| S2["App Server 2 (Node 22 + Hono)"]
        C3["Client UI 3 (React + Vite :5173)"] -->|"HTTP localhost:3001"| S3["App Server 3 (Node 22 + Hono)"]
        C4["Client UI 4 (React + Vite :5173)"] -->|"HTTP localhost:3001"| S4["App Server 4 (Node 22 + Hono)"]
    end

    S1 -->|"TLS / SQL (pg + Drizzle, max 3)"| CloudDB[("Neon Cloud PostgreSQL\n(Primary Store + Master Clock)")]
    S2 -->|"TLS / SQL (pg + Drizzle, max 3)"| CloudDB
    S3 -->|"TLS / SQL (pg + Drizzle, max 3)"| CloudDB
    S4 -->|"TLS / SQL (pg + Drizzle, max 3)"| CloudDB

    S1 -.->|"HTTP over Hotspot LAN\nPOST /backup/user (x-backup-key)"| BackupPC["Backup Storage Node\n(Desktop/PC :4000 + Local Disk)"]
    S2 -.->|"HTTP over Hotspot LAN"| BackupPC
    S3 -.->|"HTTP over Hotspot LAN"| BackupPC
    S4 -.->|"HTTP over Hotspot LAN"| BackupPC
    BackupPC <-->|"TLS / SQL Snapshot &\nTransactional Restore"| CloudDB
```

| Trust Boundary | Trusted To | Must NEVER Trust |
| :--- | :--- | :--- |
| **Client UI → Local App Server** | Render UI, hold JWT in `sessionStorage`, poll `localhost:3001` every `2,000 ms`. | `senderId`, `userId`, `asUserId`, `createdAt`, or direct Neon DB access. |
| **Local App Server (×4)** | Verify HS256 JWT (`hono/jwt`), enforce `authUserId = jwt.sub`, verify `scrypt` passwords, reject IDOR (`403`). | Request identity overrides (`body.senderId`, `query.asUserId`, `body.targetUserId`), `clientTimestamp`, or local OS `Date.now()` for message ordering. |
| **Neon Cloud PostgreSQL** | Store `users`, `messages`, `backup_logs`; generate authoritative `TIMESTAMPTZ DEFAULT NOW()`. | Client browsers (never hold `DATABASE_URL`). |
| **Backup Storage PC** | Validate `x-backup-key` (`401`/`403`), write Windows-safe SHA-256 JSON snapshots, verify SHA-256 (`422`) before transactional restore. | Unauthenticated callers, path-traversal filenames (`400`), or tampered snapshot files (`422`). |

---

## 4. User Stories & Functional Requirements

### 4.1 End User (Client + App Server — `bagas`, `yasmin`, `fathoni`, `allia`, `allysa`, `lia`)

| ID | User Story | Acceptance Criteria |
| :--- | :--- | :--- |
| **US-01** | As a pre-seeded user, I want to log in using either my `username` or `email` and `password` so I can access my private chat session. | `POST /auth/login` accepts `username` or `email`; verifies `scrypt` hash with `timingSafeEqual`; returns JWT (`HS256`, 8h TTL) + owner profile `{ id, username, email, createdAt }` (never `passwordHash`). Invalid credentials return `401`. |
| **US-02** | As an authenticated user, I want to view the directory of peer usernames so I can choose who to message without seeing their private data. | `GET /users` returns `{ id, username }` sorted by `id ASC` (never `email`, never `passwordHash`). UI displays peer usernames and marks the currently logged-in account separately. |
| **US-03** | As an authenticated user, I want to send text messages to a recipient and receive replies via 2-second HTTP polling or manual Refresh. | `POST /messages` validates body (`1–4,000` chars), inserts row with `sender_id = authUserId` and Neon `DEFAULT NOW()`. Active conversation polls `GET /messages?withUserId=<id>` every `2,000 ms` and supports an explicit **Refresh** button. |
| **US-04** | As an authenticated user, I want message order to follow the Cloud DB clock even if my device's local clock differs. | All message timestamps use Neon `TIMESTAMPTZ DEFAULT NOW()` and query `ORDER BY created_at ASC, id ASC`. `GET /health` exposes local node time and `cloudDbTime` (`SELECT NOW()`) side-by-side. |
| **US-05** | As an authenticated user, I want my private messages and backups isolated from other users so nobody can read or spoof my data without permission. | Supplying `body.senderId !== authUserId`, `?asUserId !== authUserId`, `GET /conversations/:a/:b` where `authUserId` is neither party, or `body.targetUserId !== authUserId` returns `403 Forbidden`. Unauthenticated calls return `401 Unauthorized`. |
| **US-06** | As an authenticated user, I want to click **Backup My Data** to save a copy of my own account and messages onto the Backup PC. | `POST /backups/request` forwards `{ userId: authUserId }` to `${BACKUP_PC_URL}/backup/user`. Resulting JSON snapshot contains only the requester's user row (without `passwordHash`) and messages where `sender_id = userId OR recipient_id = userId`. |

### 4.2 Cloud Database Manager (`Pengelola Cloud Database`)

| ID | User Story | Acceptance Criteria |
| :--- | :--- | :--- |
| **US-07** | As the Cloud DB Manager, I want reproducible commands to push the schema, seed demo accounts, and wipe tables for the failure/recovery demo. | `npm run db:push` creates `users`, `messages`, `backup_logs`; `npm run db:seed` idempotently provisions the 6 demo accounts (`ON CONFLICT (username) DO NOTHING`); `npm run db:wipe` (`TRUNCATE TABLE backup_logs, messages, users RESTART IDENTITY CASCADE`) simulates DB data loss cleanly. |

### 4.3 Backup Storage Manager (`Pengelola Backup Storage`)

| ID | User Story | Acceptance Criteria |
| :--- | :--- | :--- |
| **US-08** | As the Backup Manager, I want to save full-system snapshots and list stored backups on local disk without external tools like `pg_dump` or Google Drive. | `POST /backup/full` exports all `users` (including `passwordHash`) and `messages` ordered by `id ASC` with Neon `SELECT NOW()`, signs with SHA-256, writes a Windows-safe JSON file to `BACKUP_DIR`, and logs to `backup_logs`. `GET /backups` lists filenames and byte sizes. |
| **US-09** | As the Backup Manager, I want to restore the Cloud DB from a verified full snapshot idempotently when the Cloud DB experiences failure/data loss. | `POST /restore/full` rejects path traversal (`400`), rejects SHA-256 mismatch (`422`), inserts `users` & `messages` inside one PostgreSQL transaction with `ON CONFLICT (id) DO NOTHING`, and resets `users_id_seq` / `messages_id_seq` via `setval()` so post-restore inserts succeed without PK collisions. |

---

## 5. Exact UI Screen List (`apps/client`)

The React + Vite + Tailwind CSS SPA uses a focused 2-screen flow tailored for the live presentation.

### Screen 1: Login Screen (`/login`)
- **Purpose:** Authenticate pre-seeded users (`username` or `email` + `password`) and show local App Server ↔ Neon DB connectivity.
- **UI Elements:**
  - App Header: Project title + local node badge from `GET /health` (`nodeName`, `cloudDbTime`, `dbReachable` indicator; displays *"Waking Neon Cloud DB..."* on initial cold start).
  - Form inputs: **Username or Email** (`identifier`), **Password** (`password` with show/hide toggle), **Log In** button.
  - Notice: *"Pre-seeded team accounts only (`bagas`, `yasmin`, `fathoni`, `allia`, `allysa`, `lia`)."*
  - Error banner: Displays HTTP `401` (*"Invalid username/email or password"*) or `503` (*"Cloud database unreachable"*).
- **Session Storage:** Stores `{ token, user }` in `sessionStorage` (isolated per tab) and clears on Logout or `401`.

### Screen 2: Chat & Node Operations Workspace (`/`)
- **Top Bar:**
  - Left: Logged-in owner badge (`username`, `email`, `ID #<id>`) + Local Node name (`nodeName`).
  - Center: **Clock Sync Pill** — shows **Cloud DB Time** (`cloudDbTime`) vs **Local Node Time** (`localSystemTime`), with refresh action to inspect `/health` live during Scene 2.
  - Right: **Backup My Data** button (calls `POST /backups/request`, shows inline confirmation banner with `filename`, shortened `checksumSha256`, `counts`, and `cloudTimestamp`) + **Logout** button.
- **Left Sidebar — Peers:**
  - Header: *"Team Users"* + peer count.
  - List of pre-seeded peers fetched from `GET /users` (excluding self): avatar initial, `username`, `User #<id>` badge (peer `email` is intentionally not exposed).
- **Main Pane — Active Text Thread:**
  - **Empty State:** Prompt to pick a peer + summary of `2,000 ms` HTTP polling and Cloud DB clock authority.
  - **Thread Header:** Selected peer `username`, polling badge (`Polling: 2s` + last synced Cloud DB timestamp), and explicit **Refresh** button (`GET /messages?withUserId=<id>`).
  - **Message List:** Vertical stream ordered by `(createdAt ASC, id ASC)`. Each bubble shows sender (`You` vs `<peer.username>`), escaped plain-text body, and **Cloud Timestamp** (`HH:mm:ss` + ISO-8601 UTC tooltip and `msg #<id>`).
  - **Composer Footer:** Textarea (`1–4,000` chars, Enter to send, Shift+Enter for newline) + **Send** button. Displays inline alert on `401`/`503` during simulated DB wipe/outage (*"Database unavailable or wiped — run recovery on Backup PC"*).

### Backup Manager Operations (CLI)
- Backup Manager operations run natively on the Backup PC via `apps/backup-server` HTTP endpoints and cross-OS `npm` scripts (`npm run backup:health`, `npm run backup:full`, `npm run backup:list`, `npm run backup:restore -- <filename>`).

---

## 6. Monorepo Layout & Cross-OS Architecture

```text
whsatsapp implement-SISTER/
├── .gitattributes                 # * text=auto eol=lf (Windows/Linux parity)
├── .gitignore
├── .env.example                   # Full documented template for App Server, Backup PC, DB, Client
├── AGENTS.md
├── package.json                   # npm workspaces root + cross-OS orchestration scripts
├── tsconfig.base.json             # Strict shared TypeScript compiler config
├── docs/
│   ├── PRD.md
│   ├── handoff.md
│   └── project_brief.md
├── packages/
│   └── shared/                    # Implemented & tested: pure-TS/JS shared package
│       ├── package.json
│       ├── tsconfig.json
│       └── src/
│           ├── index.ts
│           ├── db/
│           │   ├── schema.ts      # Drizzle schema: users, messages, backupLogs + indexes
│           │   ├── client.ts      # pg Pool (max: 3, sslmode=require) + getCloudTime()
│           │   ├── migrate.ts     # Schema push runner (db:push)
│           │   ├── seed.ts        # Idempotent seed for bagas, yasmin, fathoni, allia, allysa, lia
│           │   └── wipe.ts        # Controlled CLI TRUNCATE for Scene 5 demo
│           ├── lib/
│           │   ├── crypto.ts      # node:crypto scryptSync, timingSafeEqual, sha256Hex
│           │   ├── filenames.ts   # Windows/Linux safe filename builder + traversal check
│           │   └── shared.test.ts # Shared crypto/filename unit tests
│           └── contracts/
│               └── schemas.ts     # Shared Zod request/response schemas & TS types
├── apps/
│   ├── app-server/                # Implemented & tested: local Hono HTTP API (GET /users projects { id, username } only)
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   └── src/
│   │       ├── index.ts           # Entry point (@hono/node-server)
│   │       ├── app.ts             # Hono app factory (CORS, JWT middleware, routes)
│   │       └── app.test.ts        # Node test runner: auth, IDOR, clock, backup proxy
│   ├── backup-server/             # Implemented & tested: Backup Storage PC HTTP API + CLI
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   └── src/
│   │       ├── index.ts           # Entry point (binds 0.0.0.0:4000)
│   │       ├── app.ts             # Hono app factory (x-backup-key, snapshots, restore)
│   │       ├── cli.ts             # Cross-OS CLI (health, full, list, restore)
│   │       └── app.test.ts        # Node test runner: auth, isolation, tamper 422, idempotency, setval
│   └── client/                    # Implemented & tested: React + Vite SPA
└── scripts/
    └── smoke-neon-hotspot.mjs     # Live Neon TLS + concurrent pool + Backup PC hotspot check
```

### Cross-OS Runtime Guarantees (5 Windows + 1 Linux)
1. **Zero C++ / `node-gyp` dependencies:** Pure-JS `pg` + `drizzle-orm/node-postgres`, `hono`, `@hono/node-server`, `zod`, and Node built-ins (`node:crypto`, `node:fs/promises`, `node:path`, `node:test`).
2. **Compiled Workspace Imports:** `packages/shared`, `apps/app-server`, and `apps/backup-server` compile cleanly to `dist/` via `npm run build` (invoked automatically by `pretest`).
3. **Line Endings & Paths:** `.gitattributes` enforces `* text=auto eol=lf`; disk I/O uses `node:path.join` and `buildSafeBackupFilename()`.
4. **Cross-OS Scripts:** Root `package.json` uses Node scripts (`node ...`) and `npm -w ...` instead of POSIX-only shell syntax.

---

## 7. Database Schema & Invariants (`Neon PostgreSQL`)

```sql
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS messages (
  id SERIAL PRIMARY KEY,
  sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_messages_pair_time
  ON messages (sender_id, recipient_id, created_at ASC, id ASC);

CREATE INDEX IF NOT EXISTS idx_messages_recipient_sender_time
  ON messages (recipient_id, sender_id, created_at ASC, id ASC);

CREATE TABLE IF NOT EXISTS backup_logs (
  id SERIAL PRIMARY KEY,
  requested_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  scope TEXT NOT NULL, -- 'user' | 'full'
  filename TEXT NOT NULL,
  checksum_sha256 TEXT NOT NULL,
  row_count INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

### Mandatory DB Invariants
1. **Server-Side Clock Authority:** Every `created_at` uses `TIMESTAMPTZ NOT NULL DEFAULT NOW()`. Neither Client nor App Server supplies `createdAt` on `INSERT`.
2. **Deterministic Conversation Ordering:** Thread queries order by `ORDER BY created_at ASC, id ASC`.
3. **Pool Sizing & PgBouncer Compatibility:** Each server creates one `pg.Pool({ connectionString: DATABASE_URL, max: 3, connectionTimeoutMillis: 10000, idleTimeoutMillis: 30000, ssl: isNeon ? { rejectUnauthorized: true } : undefined })`.
4. **Sequence Continuity After Restore:** Full restore explicitly runs `setval()` on `users` and `messages` serial sequences inside the restore transaction so post-restore inserts succeed without PK conflicts.

### Pre-Seeded Accounts (`npm run db:seed`)

| ID | `username` | `email` | Demo Role |
| :---: | :--- | :--- | :--- |
| 1 | `bagas` | `bagas@student.uns.ac.id` | Team Account 1 (Client + App Server 1) |
| 2 | `yasmin` | `yasmin@student.uns.ac.id` | Team Account 2 (Client + App Server 2) |
| 3 | `fathoni` | `fathoni@student.uns.ac.id` | Team Account 3 (Client + App Server 3 / Scene 3 IDOR check) |
| 4 | `allia` | `allia@student.uns.ac.id` | Team Account 4 (Client + App Server 4) |
| 5 | `allysa` | `allysa@student.uns.ac.id` | Team Account 5 (isolation / negative testing) |
| 6 | `lia` | `lia@student.uns.ac.id` | Team Account 6 (isolation / negative testing) |

---

## 8. HTTP API Contracts & Zod Schemas

All JSON errors follow a uniform envelope:
```json
{ "error": "Human-readable message", "code": "OPTIONAL_MACHINE_CODE", "details": {} }
```

### 8.1 Local Application Server (`apps/app-server`, default `:3001`)

CORS allows `CLIENT_ORIGIN` (default `http://localhost:5173`, plus `http://127.0.0.1:5173`) with `Authorization` and `Content-Type` headers.

| Method & Path | Auth | Request Schema | Response & Status Codes |
| :--- | :--- | :--- | :--- |
| `GET /health` | Public | — | `200`: `{ nodeName, localSystemTime, rawSystemTime, clockSkewMs, cloudDbTime, dbReachable }` (`503` with `dbReachable: false` if Neon unreachable) |
| `POST /auth/login` | Public | `{ identifier: string(1..120), password: string(1..128) }` | `200`: `{ token, user: { id, username, email, createdAt } }` · `400` invalid payload · `401` invalid credentials · `503` DB unavailable/wiped |
| `GET /auth/me` | Bearer JWT | — | `200`: `{ user: { id, username, email, createdAt } }` · `401` invalid token or user missing after DB wipe |
| `GET /users` | Bearer JWT | — | `200`: `{ users: Array<{ id, username }> }` (never returns `email` or `passwordHash`) · `401` |
| `POST /messages` | Bearer JWT | `{ recipientId: int>0, body: string.trim()(1..4000), senderId?: int>0, clientTimestamp?: string }` | **403** if `senderId !== undefined && senderId !== authUserId`. **400** if `recipientId === authUserId` or invalid payload. **401** if `authUserId` missing in DB (wipe). **404** if recipient missing. Ignores `clientTimestamp`. `201`: `{ message: { id, senderId, recipientId, body, createdAt } }` |
| `GET /messages` | Bearer JWT | Query: `withUserId: int>0`, optional `asUserId?: int>0` | **403** if `asUserId !== undefined && asUserId !== authUserId`. **400** if `withUserId` invalid. `200`: `{ messages: Message[], cloudDbTime: string }` ordered by `created_at ASC, id ASC` |
| `GET /conversations/:userA/:userB` | Bearer JWT | Params: `userA: int>0`, `userB: int>0` | **403** unless `authUserId === userA || authUserId === userB`. `200`: `{ messages: Message[], cloudDbTime: string }` |
| `POST /backups/request` | Bearer JWT | Optional `{ targetUserId?: int>0 }` | **403** if `targetUserId !== undefined && targetUserId !== authUserId`. Calls `POST ${BACKUP_PC_URL}/backup/user` with `x-backup-key` & `{ userId: authUserId }` (10s timeout). `201`: backup metadata · `502`/`503` if Backup PC unreachable |

### 8.2 Backup Storage PC (`apps/backup-server`, default `0.0.0.0:4000`)

**Auth Middleware (all routes):** Requires header `x-backup-key` matching `BACKUP_API_KEY` via `timingSafeEqual`. Missing header → `401 Unauthorized`; mismatched key → `403 Forbidden`.

| Method & Path | Request Schema | Response & Status Codes |
| :--- | :--- | :--- |
| `GET /health` | — | `200`: `{ status: "ok", backupDir, backupDirWritable: true, cloudDbTime, dbReachable: true }` · `503` if disk unwritable or Neon unreachable |
| `POST /backup/user` | `{ userId: int>0 }` | Queries target user (excluding `passwordHash`) + messages where `sender_id = userId OR recipient_id = userId` + `SELECT NOW()`. Computes `sha256(JSON.stringify({ cloudTimestamp, data }))`, writes `backup_user_u<id>_<safeTs>.json` to `BACKUP_DIR`, logs to `backup_logs`. `201`: `{ filename, checksumSha256, cloudTimestamp, counts, bytes }` · `404` if user not found |
| `POST /backup/full` | `{}` (empty/optional) | Exports all `users` (including `passwordHash`) and all `messages` ordered by `id ASC` + `SELECT NOW()`. Writes `backup_full_system_<safeTs>.json`, logs to `backup_logs`. `201`: `{ filename, checksumSha256, cloudTimestamp, counts, bytes }` |
| `GET /backups` | — | Reads `BACKUP_DIR` (`*.json` files), returns `200`: `{ backups: Array<{ filename, bytes, modifiedAt }> }` sorted newest first |
| `POST /restore/full` | `{ filename: string(1..) }` | Rejects path traversal (`400`). Missing file → `404`. Rejects `scope !== 'full'` → `400`. Recomputes SHA-256 over `{ cloudTimestamp, data }`; mismatch → **`422 Unprocessable Entity`**. Inside 1 PostgreSQL TX: `INSERT users ON CONFLICT (id) DO NOTHING`, `INSERT messages ON CONFLICT (id) DO NOTHING`, resets serial sequences via `setval()`. `200`: `{ restoredUsers, restoredMessages, currentUsersCount, currentMessagesCount }` |

### 8.3 Backup Snapshot Envelope Format (`.json`)

```json
{
  "version": 1,
  "scope": "user | full",
  "userId": 1,
  "cloudTimestamp": "2026-11-27T03:30:00.000Z",
  "counts": { "users": 1, "messages": 3 },
  "data": {
    "users": [{ "id": 1, "username": "bagas", "email": "bagas@student.uns.ac.id", "createdAt": "..." }],
    "messages": [{ "id": 1, "senderId": 1, "recipientId": 2, "body": "Hello", "createdAt": "..." }]
  },
  "checksumSha256": "<64-hex-sha256-over-cloudTimestamp-and-data>"
}
```
- **Filename pattern:** `backup_user_u1_2026-11-27T03-30-00-000Z.json` / `backup_full_system_2026-11-27T03-30-00-000Z.json` (zero colons, spaces, or Windows-illegal characters).
- **Security invariant:** `scope === "user"` snapshots **never** contain `passwordHash` and **never** contain third-party conversations. `scope === "full"` snapshots include `passwordHash` solely so users can log back in after a full Cloud DB wipe.

---

## 9. Environment Configuration (`.env.example`)

Every team device copies `.env.example` to `.env` (gitignored) and fills only the variables relevant to its role:

| Variable | Used By | Example / Default | Notes |
| :--- | :--- | :--- | :--- |
| `DATABASE_URL` | App Server, Backup Server, DB Scripts | `postgresql://USER:PASS@ep-xxx-pooler.REGION.aws.neon.tech/neondb?sslmode=require` | Neon **pooled** URL shared by Cloud DB Manager |
| `JWT_SECRET` | App Server | `replace-with-32-plus-char-random-secret` | HS256 signing secret |
| `BACKUP_API_KEY` | App Server, Backup Server | `sister-demo-backup-key-2026` | Shared `x-backup-key` secret across App Servers & Backup PC |
| `BACKUP_PC_URL` | App Server, Backup CLI, Smoke Test | `http://192.168.43.10:4000` | Backup PC's LAN IPv4 on shared hotspot (use `http://127.0.0.1:4000` on the Backup PC itself) |
| `BACKUP_DIR` | Backup Server | `./backups` | Local disk directory on Backup PC |
| `APP_SERVER_HOST` | App Server | `127.0.0.1` | Localhost-only binding on user's laptop |
| `APP_SERVER_PORT` | App Server | `3001` | Local HTTP API port |
| `NODE_NAME` | App Server | `laptop-bagas` | Identifier returned by `GET /health` & displayed in UI |
| `CLOCK_SKEW_MS` | App Server | `0` | Optional demo offset (`+7200000` / `-10800000`) on `/health` display for Scene 2 |
| `CLIENT_ORIGIN` | App Server | `http://localhost:5173` | Allowed CORS origin for React + Vite SPA |
| `BACKUP_SERVER_HOST` | Backup Server | `0.0.0.0` | Binds all interfaces for hotspot LAN access |
| `BACKUP_SERVER_PORT` | Backup Server | `4000` | Must be open in Backup PC OS firewall |
| `VITE_API_URL` | Client (`apps/client`) | `http://localhost:3001` | Local App Server HTTP URL |
| `SEED_DEFAULT_PASSWORD` | `db:seed` | `SisterDemo2026!` | Password for pre-seeded demo accounts |

---

## 10. Acceptance Criteria & Verification Plan

### 10.1 Automated Test Requirements (`npm test`)
1. **Auth & Login:** Login succeeds with `username` AND with `email`; wrong password returns `401`; missing JWT returns `401`.
2. **Privacy & Anti-IDOR Isolation:**
   - `GET /users` returns only `{ id, username }` (must NOT return `email` or `passwordHash`).
   - `POST /messages` with `body.senderId !== authUserId` → `403`.
   - `GET /messages?withUserId=2&asUserId=1` authenticated as `fathoni` → `403`.
   - `GET /conversations/1/2` authenticated as `fathoni` → `403`.
   - `POST /backups/request` with `{ targetUserId: 1 }` authenticated as `fathoni` → `403`.
3. **Cloud-Clock Ordering:** Sending messages across two servers with differing `CLOCK_SKEW_MS` and forged `clientTimestamp` stores and returns `[msg1, msg2, msg3]` strictly ordered by Neon `created_at ASC, id ASC`.
4. **Backup Isolation & Tamper Rejection:**
   - User-scoped backup exports only requester's user row (without `passwordHash`) and only their messages.
   - Backup filename passes `assertWindowsAndLinuxSafeFilename()`.
   - Calling `/backup/*`, `/backups`, or `/restore/full` without `x-backup-key` → `401`; wrong key → `403`.
   - Modifying 1 byte in a snapshot causes `POST /restore/full` to fail with `422` and perform zero DB writes.
   - Path traversal (`../evil.json`) returns `400`.
5. **Idempotent Disaster Recovery + Sequence Reset:**
   - Full backup → `TRUNCATE` wipe → `POST /restore/full` restores exact counts (`restoredUsers`, `restoredMessages`).
   - Immediate second `POST /restore/full` returns `restoredUsers: 0, restoredMessages: 0` (zero duplicates).
   - Post-restore `POST /auth/login` and `POST /messages` succeed cleanly with `id = MAX(id) + 1`.

### 10.2 Live Neon + Hotspot Smoke Test (`npm run smoke`)
Verify across live hotspot before presentation rehearsal:
1. Neon TLS connectivity + `SELECT NOW()` latency from Node `pg`.
2. Concurrent connection pools (`max: 3`) executing parallel `SELECT NOW()` queries without Neon connection errors.
3. Windows laptop reaches `http://<BACKUP_PC_LAN_IP>:4000/health` (with `x-backup-key`) over shared mobile hotspot.

### 10.3 5-Scene Live Presentation Acceptance Checklist

| Scene | Presentation Requirement | What Is Demonstrated | Pass Criterion |
| :--- | :--- | :--- | :--- |
| **Scene 1: Distributed Chat** | Req 1, 2, 4 | 4 laptops run Client + App Server over HTTP. `bagas` logs in (`username`/`email`) and messages `yasmin`. | `yasmin` receives message within `2,000 ms` polling (and via Refresh); DevTools shows HTTP calls to `localhost:3001`. |
| **Scene 2: Cloud Clock Sync** | Req 3 | Compare `/health` on two laptops with differing local clocks / `CLOCK_SKEW_MS`; send alternating messages. | Messages render in exact Cloud DB `created_at` chronological order regardless of local clock skew. |
| **Scene 3: Privacy & IDOR** | Req 5 | Show `GET /users` omits `email`; `fathoni` sends forged DevTools/`curl` calls targeting `bagas↔yasmin` chat, spoofed `senderId`, or `bagas` backup. | Peer directory hides emails; every unauthorized attempt returns `HTTP 403 Forbidden`. |
| **Scene 4: Backup on PC** | Req 6 | `bagas` clicks **Backup My Data** in UI; Backup Manager runs `backup:full` on Backup PC. | Windows-safe JSON files appear live in `BACKUP_DIR` (no Google Drive); user snapshot contains only `bagas`'s data; `backup_logs` records both. |
| **Scene 5: DB Failure & Restore** | Req 6 | Cloud DB Manager runs `npm run db:wipe` (UI shows empty/error). Backup Manager runs `npm run backup:restore -- <full-file>` twice. | First restore repopulates Neon; second inserts `0` duplicates; `bagas` logs back in, sees full history, and sends a new message without PK collision. |

---

## 11. Remaining Build & Rehearsal Roadmap

1. ~~**Tighten Peer Directory Privacy (`apps/app-server`):**~~ **Done.** `GET /users` in `apps/app-server/src/app.ts` projects `{ id, username }` only (excluding `email`), verified by `apps/app-server/src/app.test.ts`.
2. ~~**Build Client SPA (`apps/client`):**~~ **Done.** Implemented and tested React + Vite SPA (Login screen, Peer sidebar, 2s polling + Refresh chat thread, Clock Sync popover, **Backup My Data** trigger, and Neon cold-start / DB-wipe states).
3. **Live Smoke & 6-Device Hotspot Rehearsal:** Run `npm test`, run `npm run smoke` across Neon + hotspot, and rehearse all 5 scenes across the 5 Windows + 1 Linux team machines using `docs/demo-runbook.md`.
