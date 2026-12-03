# Project Brief — Distributed Client–Server Messaging System (WhatsApp Architecture Adaptation)

> **Source Blueprints:** [PRD.md](file:///mnt/data/life-hub/00_Workspace/Uni_Projects/whsatsapp%20implement-SISTER/docs/PRD.md) · [handoff.md](file:///mnt/data/life-hub/00_Workspace/Uni_Projects/whsatsapp%20implement-SISTER/docs/handoff.md)

> [!IMPORTANT]
> **Goal Framing:** We are **not** building a consumer WhatsApp clone (no voice/video calls, media/file uploads, Media CDN, stories, or Signal ratchets). We are implementing **WhatsApp's Client–Server distributed systems architecture** adapted strictly for the *Tugas Sistem Terdistribusi* presentation requirements: 4 per-user Client + local Application Server pairs communicating over **HTTP**, 1 shared **Neon Cloud PostgreSQL** database (primary store + authoritative system clock), strict per-user data isolation, and 1 dedicated **Desktop/PC Backup Storage** node (explicitly **not** Google Drive).

---

## 1. Project Identity & Hard Boundaries

| Attribute | Specification |
| :--- | :--- |
| **Course Deliverable** | *Tugas Sistem Terdistribusi* — Live multi-device presentation only (*tidak dikumpulkan, melainkan melakukan presentasi*) |
| **Team Size & OS Mix** | **6 members** — 5 Windows laptops, 1 Linux machine |
| **Messaging Scope** | **Text-only 1-to-1 messaging** (`1–4,000` chars; no image/file upload or Media CDN) |
| **Protocol** | **HTTP** for Client ↔ Local Application Server and App Server → Backup Storage PC |
| **Primary Store & Clock** | **1 shared Neon Cloud PostgreSQL** instance storing user data (`users`), messages (`messages`), and system data (`backup_logs` + server clock authority) |
| **Backup Store** | **1 Desktop/PC Backup Storage** node on a team member's computer (**explicitly NOT Google Drive**) |
| **Auth & Privacy** | Pre-seeded login via `username` or `email` + `password`; strict per-user data isolation (owners only; zero unauthorized cross-user access; peer directory hides other users' `email`) |

---

## 2. Locked Product & Architecture Decisions

All 5 core architecture decisions are locked for implementation and live presentation:

| Decision Area | Locked Choice | Concrete Implication |
| :--- | :--- | :--- |
| **1. Backup Trigger & Recovery Scope** | **Dual Mode** | (a) Any authenticated user can trigger **Backup My Data** (`POST /backups/request` → `POST /backup/user`) saving a snapshot containing only their own user metadata and messages; (b) The Backup Storage Manager triggers **Full System Snapshot** (`POST /backup/full`) and **Transactional Disaster Recovery** (`POST /restore/full`) on the Backup PC when the Cloud DB experiences a failure/wipe (`TRUNCATE`). |
| **2. Demo Network Topology** | **Shared Mobile Hotspot** | All 6 devices connect to one shared mobile hotspot and communicate over **LAN IPv4** (no Tailscale, ngrok, or external tunnels). Requires permitting inbound TCP on the Backup PC's port (`4000`) in the OS firewall and disabling AP/client isolation. |
| **3. Cloud PostgreSQL Host** | **Neon** | Single shared Neon serverless PostgreSQL database (`DATABASE_URL` with `sslmode=require`, pooled connection endpoint, `max: 3` per server instance). Client UI handles Neon idle wake-up latency (`~0.5–1.5 s`) gracefully. |
| **4. Client Message Refresh UX** | **2-second HTTP polling + Manual Refresh** | Each Client UI polls `GET /messages?withUserId=<id>` every `2,000 ms` over HTTP and provides an explicit **Refresh** button so every HTTP cycle is observable in Browser DevTools. |
| **5. Account Onboarding & Privacy** | **Pre-seeded login + minimal peer directory** | No self-registration UI. Accounts (`bagas`, `yasmin`, `fathoni`, `allia`, `allysa`, `lia`) are seeded via `npm run db:seed` and authenticate with `username` or `email` + `password`. `GET /users` exposes `{ id, username }` only; `email` is returned only to the authenticated owner via `/auth/login` and `/auth/me`. |

---

## 3. Locked-In Stack & Workspace Status

While the assignment allows XAMPP, Laragon, or any HTTP stack, the team locked **Node.js v22 LTS + `npm` workspaces + TypeScript** so all 5 Windows laptops and 1 Linux machine share one reproducible runtime with **zero C++ / `node-gyp` or `pg_dump` binary dependencies**.

| Component (PDF §2) | Count | Technology | Current Repo Status |
| :--- | :---: | :--- | :--- |
| **Client UI** | 4 users | **React + Vite + Tailwind CSS** (2s HTTP polling + manual refresh) | Stub (`apps/client/package.json` only — next build target) |
| **Local Application Server** | 4 nodes | **Node.js v22 LTS + Hono + `hono/jwt` + `zod` + Drizzle ORM** | Implemented & tested (`apps/app-server`); needs `GET /users` projection tightened to `{ id, username }` |
| **Cloud Database (`Server utama`)** | 1 | **Neon Cloud PostgreSQL** (`sslmode=require`, `pg` pool `max: 3`) | Schema, seed, wipe, and shared contracts implemented (`packages/shared`) |
| **Backup Storage (`Modifikasi`)** | 1 PC | **Node.js v22 LTS + Hono + `node:fs/promises` + SHA-256 JSON snapshots** | Implemented & tested (`apps/backup-server`) |

### Key Cross-OS & Distributed Guarantees
1. **Cloud-Clock Single Source of Truth:** All `created_at` columns use PostgreSQL `TIMESTAMPTZ NOT NULL DEFAULT NOW()`. Message threads order deterministically by `ORDER BY created_at ASC, id ASC`. Local device OS clocks never govern message order or backup timestamps.
2. **Strict Auth & Anti-IDOR Isolation:** Passwords use `node:crypto` `scryptSync` + 16-byte random salt + `timingSafeEqual`. Protected endpoints derive identity solely from the verified HS256 JWT `sub` claim and reject cross-user reads, spoofed `senderId`, or cross-user backup requests with `HTTP 403`.
3. **Integrity-Checked, Idempotent Backup & Restore:** Every JSON snapshot carries a `checksumSha256` over `{ cloudTimestamp, data }` (tampered files fail with `HTTP 422`), uses Windows-safe filenames (no colons `:` or path traversal), restores transactionally with `ON CONFLICT (id) DO NOTHING`, and runs `setval(pg_get_serial_sequence(...))` so post-restore inserts never hit primary-key collisions.
4. **Cross-OS Team Parity:** Enforced via `.gitattributes` (`* text=auto eol=lf`), `node:path.join`, and cross-OS `npm` scripts.

---

## 4. 6-Person Role Ownership & Presentation Runbook

### Team Role Mapping (§3 — 6-Person Group)

| Role | Headcount | Primary Ownership |
| :--- | :---: | :--- |
| **Client/User + Application Server** | **4 members** | Run own local React+Vite Client (`:5173`) & Node+Hono App Server (`:3001`) on 4 separate devices; demonstrate login (`username`/`email`), 1-to-1 text messaging, cloud-clock ordering, IDOR rejection, and user-requested backup. |
| **Pengelola Cloud Database** | **1 member** | Provision & manage **1 shared Neon** Cloud PostgreSQL instance, run `db:push` / `db:seed`, distribute `DATABASE_URL`, inspect live tables (`users`, `messages`, `backup_logs`), and execute simulated DB wipe (`npm run db:wipe`) during recovery demo. |
| **Pengelola Backup Storage** | **1 member** | Run `apps/backup-server` (`0.0.0.0:4000`) on Desktop/PC over hotspot LAN, configure firewall inbound rule, manage local `BACKUP_DIR` snapshots (no Google Drive), trigger full snapshot (`backup:full`), and execute recovery (`backup:restore`) on DB failure. |

### 5-Scene Live Presentation Flow
1. **Scene 1 — Distributed Text Messaging (HTTP + Hotspot):** 4 devices run local Client + App Server over HTTP. User 1 logs in with `username` or `email` + `password` and sends text to User 2; User 2 receives it via `2,000 ms` polling (and manual **Refresh**).
2. **Scene 2 — Cloud-Clock Time Sync Proof:** Compare `/health` on two devices with skewed local clocks (`CLOCK_SKEW_MS` / OS skew); send alternating messages and verify order follows Neon `created_at`.
3. **Scene 3 — Login & Private Data Isolation (Anti-IDOR):** Show peer directory hides peer `email`, and prove via HTTP (`curl`/DevTools) that User 3 attempting to read User 1↔User 2 messages, spoof `senderId`, or request User 1's backup gets `HTTP 403 Forbidden`.
4. **Scene 4 — User-Requested Backup to PC Storage:** User 1 clicks **Backup My Data**. Inspect Backup PC's local disk folder live to verify a SHA-256-signed JSON file containing only User 1's data (no third-party chats, no Google Drive).
5. **Scene 5 — Cloud DB Failure & Recovery:** Cloud DB Manager runs `npm run db:wipe` simulating Cloud DB data loss (Client shows empty/error state). Backup Manager runs `npm run backup:restore -- <full-snapshot>` (twice to prove idempotency). User 1 logs back in, sees history restored, and sends a new message seamlessly.

---

## 5. Presentation Requirements Traceability Matrix (§1–§4)

| Presentation Requirement | System Component | Role Owner | Live Demo Proof |
| :--- | :--- | :--- | :--- |
| **1. 6-member role split (§3)** | 4× Client+App Server, 1× Neon DB, 1× Backup PC | All 6 | Each member operates their own node |
| **2. WhatsApp Client–Server over HTTP (§1, §2, §4)** | Relevant core only (auth, 1-to-1 text, sync, backup) over HTTP (Node 22 + Hono + React/Vite) | 4× Client+Server | 4 separate local HTTP servers in DevTools & terminals |
| **3. Single Cloud DB & clock sync (§2c, §4)** | 1× Neon PostgreSQL (`users`, `messages`, `backup_logs`) + `TIMESTAMPTZ DEFAULT NOW()` | 1× Cloud DB Mgr | Shared `DATABASE_URL` + Scene 2 skewed-clock ordering |
| **4. Inter-user data exchange (§2a, §2b, §4)** | `POST /messages` & `GET /messages?withUserId=<id>` via each user's App Server | 4× Client+Server | Live send/receive between two separate laptops |
| **5. Login & private data isolation (§4)** | `POST /auth/login` (`username`/`email` + `password`), JWT `sub` guards (`401`/`403`), `{ id, username }` peer list | 4× Client+Server + DB Mgr | Login with username/email + Scene 3 `403` isolation demo |
| **6. PC Backup Storage & recovery (§2d, §4)** | `apps/backup-server` on Desktop/PC local disk (`BACKUP_DIR`, no Google Drive), `/backups/request`, `/backup/full`, `/restore/full` | 1× Backup Mgr + App Server | Scene 4 user backup file + Scene 5 wipe & restore |
