# Live Demo Runbook (`wa-sister` — 6-Device Presentation)

Copy-pasteable operator guide for the 6-device live presentation (**5 Windows laptops + 1 Linux machine**) on a shared mobile hotspot.
Pre-seeded accounts (`npm run db:seed`): `bagas` (`#1`), `yasmin` (`#2`), `fathoni` (`#3`), `allia` (`#4`), `allysa` (`#5`), `lia` (`#6`) — default password `SisterDemo2026!` (`SEED_DEFAULT_PASSWORD`).

---

## 1. Pre-Flight & Network Setup (6 Devices on Shared Mobile Hotspot)

1. **Disable Hotspot AP / Client Isolation:** Connect all 6 devices (4× Client+App Server laptops, 1× Cloud DB Manager, 1× Backup Storage PC) to the same mobile hotspot. Ensure device-to-device LAN traffic is permitted (turn off AP/client isolation in hotspot settings if present).
2. **Find the Backup Storage PC IPv4 Address** (use this IP as `<BACKUP_PC_IP>` in `BACKUP_PC_URL`):
   - **Windows (`cmd` / PowerShell):**
     ```powershell
     ipconfig
     ```
   - **Linux:**
     ```bash
     ip -4 addr
     ```
3. **Allow Inbound TCP Port `4000` on the Backup Storage PC:**
   - **Windows PowerShell (Run as Administrator):**
     ```powershell
     New-NetFirewallRule -DisplayName "wa-sister Backup Server 4000" -Direction Inbound -Protocol TCP -LocalPort 4000 -Action Allow
     ```
   - **Linux (`ufw`):**
     ```bash
     sudo ufw allow 4000/tcp
     ```
   - **Linux (`firewalld`):**
     ```bash
     sudo firewall-cmd --add-port=4000/tcp --permanent && sudo firewall-cmd --reload
     ```

---

## 2. Per-Role `.env` Quick Matrix

On every device, copy `.env.example` to `.env` at the repo root and set the variables for its role:

| Role | Count | Required `.env` Overrides |
| :--- | :---: | :--- |
| **Client + App Server** | 4 | `DATABASE_URL=<shared-neon-url>`<br>`JWT_SECRET=<shared-or-local-32+-char-secret>`<br>`NODE_NAME=laptop-<name>` (e.g. `laptop-bagas`, `laptop-yasmin`)<br>`CLOCK_SKEW_MS=0` (for Scene 2: e.g. `+7200000` on node 1, `-10800000` on node 2)<br>`BACKUP_PC_URL=http://<BACKUP_PC_IP>:4000`<br>`BACKUP_API_KEY=<shared-backup-key>`<br>`VITE_API_URL=http://localhost:3001` |
| **Cloud DB Manager** | 1 | `DATABASE_URL=<shared-neon-url>`<br>`SEED_DEFAULT_PASSWORD=SisterDemo2026!` |
| **Backup Storage PC** | 1 | `DATABASE_URL=<shared-neon-url>`<br>`BACKUP_API_KEY=<shared-backup-key>`<br>`BACKUP_PC_URL=http://127.0.0.1:4000`<br>`BACKUP_DIR=./backups`<br>`BACKUP_SERVER_HOST=0.0.0.0`<br>`BACKUP_SERVER_PORT=4000` |

---

## 3. Startup Order & Pre-Demo Smoke Check

Run in order before the presentation starts:

1. **All 6 devices — install & compile workspaces:**
   ```bash
   npm install
   npm run build
   ```
2. **Cloud DB Manager — push schema & seed demo accounts:**
   ```bash
   npm run db:push
   npm run db:seed
   ```
3. **Backup Storage PC — start Backup Server (`0.0.0.0:4000`):**
   ```bash
   npm run dev:backup
   ```
   - Open `http://127.0.0.1:4000` in a browser on the Backup PC and unlock with `BACKUP_API_KEY` to use the **Backup Storage Console** UI to approve/reject user backup requests, inspect snapshots, and run restores (all operations also work via `npm run backup:*` CLI commands).
4. **One Windows user laptop — verify Neon TLS, pooled concurrency, & hotspot LAN reachability to Backup PC:**
   ```bash
   npm run smoke
   ```
5. **All 4 Client + App Server laptops — start App Server (`:3001`) and Client UI (`:5173`) in two terminals:**
   - Terminal 1:
     ```bash
     npm run dev:app
     ```
   - Terminal 2:
     ```bash
     npm run dev:client
     ```
   - Open `http://localhost:5173` in the browser.

---

## 4. 5-Scene Live Presentation Commands (`docs/PRD.md` §10.3)

### Scene 1: Distributed HTTP Chat
1. Open Browser DevTools (`F12`) → **Network** tab (filter by `Fetch/XHR`).
2. On Laptop 1, log in as `bagas` (or `bagas@student.uns.ac.id`) with `SisterDemo2026!`.
3. On Laptop 2, log in as `yasmin` (`SisterDemo2026!`) and select `bagas` in the **Team** sidebar.
4. `bagas` sends a text message to `yasmin`:
   - `yasmin` receives it automatically within `2,000 ms` polling (`GET /messages?withUserId=1`) or immediately via **Refresh**.
   - Point out DevTools requests hitting each laptop's local `http://localhost:3001`.

### Scene 2: Cloud-Clock Sync
1. Set `CLOCK_SKEW_MS=+7200000` (`+2h`) in `.env` on Laptop 1 (`laptop-bagas`) and `CLOCK_SKEW_MS=-10800000` (`-3h`) on Laptop 2 (`laptop-yasmin`), then restart `npm run dev:app` on both.
2. Compare `GET /health` on both nodes (or open the **Clock sync proof** popover in the top bar and click **Check /health**):
   ```bash
   curl -s http://localhost:3001/health
   ```
   ```powershell
   Invoke-RestMethod http://localhost:3001/health | ConvertTo-Json
   ```
3. Send alternating messages between `bagas` and `yasmin`:
   - Despite differing `localSystemTime`, messages render in exact Neon Cloud DB chronological order (`TIMESTAMPTZ DEFAULT NOW()`, ordered by `created_at ASC, id ASC`).

### Scene 3: Privacy & Anti-IDOR Isolation

Run from Laptop 3 (authenticated as `fathoni`, `#3`) against its local App Server (`http://localhost:3001`).

**Windows PowerShell:**
```powershell
# 1. Login as fathoni and store JWT in $env:TOKEN
$login = Invoke-RestMethod -Method Post -Uri "http://localhost:3001/auth/login" -ContentType "application/json" -Body '{"identifier":"fathoni","password":"SisterDemo2026!"}'
$env:TOKEN = $login.token

# 2. Prove GET /users returns { id, username } only (no email, no passwordHash)
curl.exe -s -i -H "Authorization: Bearer $env:TOKEN" "http://localhost:3001/users"

# 3a. HTTP 403: Spoofed senderId on POST /messages
'{"recipientId":2,"body":"spoofed","senderId":1}' | curl.exe -s -i -X POST "http://localhost:3001/messages" -H "Authorization: Bearer $env:TOKEN" -H "Content-Type: application/json" -d "@-"

# 3b. HTTP 403: Cross-user read via ?asUserId=1
curl.exe -s -i -H "Authorization: Bearer $env:TOKEN" "http://localhost:3001/messages?withUserId=2&asUserId=1"

# 3c. HTTP 403: Unauthorized conversation access (/conversations/1/2 as user #3)
curl.exe -s -i -H "Authorization: Bearer $env:TOKEN" "http://localhost:3001/conversations/1/2"

# 3d. HTTP 403: Cross-user backup request (targetUserId: 1)
'{"targetUserId":1}' | curl.exe -s -i -X POST "http://localhost:3001/backups/request" -H "Authorization: Bearer $env:TOKEN" -H "Content-Type: application/json" -d "@-"

# 3e. HTTP 403: Cross-user backup request status read (?asUserId=1)
curl.exe -s -i -H "Authorization: Bearer $env:TOKEN" "http://localhost:3001/backups/requests/latest?asUserId=1"
```

**Linux / macOS Bash:**
```bash
# 1. Login as fathoni and store JWT in $TOKEN
TOKEN=$(curl -s -X POST http://localhost:3001/auth/login \
  -H "Content-Type: application/json" \
  -d '{"identifier":"fathoni","password":"SisterDemo2026!"}' \
  | node -e "const d = JSON.parse(require('fs').readFileSync(0,'utf8')); console.log(d.token);")

# 2. Prove GET /users returns { id, username } only (no email, no passwordHash)
curl -s -i -H "Authorization: Bearer $TOKEN" http://localhost:3001/users

# 3a. HTTP 403: Spoofed senderId on POST /messages
curl -s -i -X POST http://localhost:3001/messages \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"recipientId":2,"body":"spoofed","senderId":1}'

# 3b. HTTP 403: Cross-user read via ?asUserId=1
curl -s -i -H "Authorization: Bearer $TOKEN" "http://localhost:3001/messages?withUserId=2&asUserId=1"

# 3c. HTTP 403: Unauthorized conversation access (/conversations/1/2 as user #3)
curl -s -i -H "Authorization: Bearer $TOKEN" http://localhost:3001/conversations/1/2

# 3d. HTTP 403: Cross-user backup request (targetUserId: 1)
curl -s -i -X POST http://localhost:3001/backups/request \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"targetUserId":1}'

# 3e. HTTP 403: Cross-user backup request status read (?asUserId=1)
curl -s -i -H "Authorization: Bearer $TOKEN" "http://localhost:3001/backups/requests/latest?asUserId=1"
```

### Scene 4: Dual-Mode Backup & Manager Approval on Backup Storage PC
1. **User-Scoped Backup with Manager Approval (Laptop 1 + Backup PC):**
   - **Submit Request (Laptop 1 — `bagas`):** Click **Backup My Data**. The button switches to **Waiting for approval...** (disabled to prevent duplicate pending requests), and an amber waiting banner appears while the client polls `GET /backups/requests/latest` every `2,000 ms` (reloading the browser tab preserves the waiting state).
   - **Approve (Backup PC — Web Console or CLI):**
     - **Web Console (`http://127.0.0.1:4000`):** Within 3 seconds, the request appears under **User backup requests** with a live pending badge (`(1)` in the browser tab title). Click **Approve** — `backup_user_u1_*.json` is written to local disk, appears in **Snapshots on local disk**, and the request moves to **Recent decisions**. Within 2 seconds, `bagas`'s browser automatically updates to the green confirmation banner (`filename`, message count, `checksumSha256`) and re-enables **Backup My Data**.
     - *(Optional rejection demo)* Click **Backup My Data** again, then click **Reject** on the Backup PC, enter an optional reason (e.g. `Disk maintenance`), and submit — zero snapshot file is written, and `bagas`'s browser displays the rejection reason and re-enables **Backup My Data**.
     - **CLI alternative:**
       ```bash
       npm run backup:requests
       npm run backup:approve -- <request-id>
       # Optional rejection with reason:
       npm run backup:reject -- <request-id> Disk maintenance
       ```
2. **Full-System Backup (Backup PC — Immediate, Web Console or CLI):**
   - **Web Console:** Click **Create full backup** on `http://127.0.0.1:4000` (manager full backups run immediately without approval; click **Inspect** on both snapshots to show SHA-256 verification and `Omitted (user export)` vs `Login credentials: included`).
   - **CLI alternative:**
     ```bash
     npm run backup:full
     npm run backup:list
     ```
3. **Inspect local disk & Cloud DB audit trail:**
   - On Backup PC, inspect `BACKUP_DIR` (`dir backups` on Windows / `ls -lh backups` on Linux) — verify `backup_user_u1_*.json` contains only `bagas`'s record (without `passwordHash`) and messages, and `backup_full_system_*.json` contains all users + messages.
   - On Cloud DB Manager (Neon Console SQL Editor), inspect `backup_requests` and `backup_logs`:
     ```sql
     SELECT id, user_id, status, decision_reason, filename, created_at, decided_at
     FROM backup_requests
     ORDER BY id DESC;

     SELECT id, requested_by_user_id, scope, filename, checksum_sha256, row_count, created_at
     FROM backup_logs
     ORDER BY id DESC;
     ```

### Scene 5: Cloud DB Wipe & Idempotent Disaster Recovery
1. **Simulate Cloud DB Failure (Cloud DB Manager):**
   ```bash
   npm run db:wipe
   ```
2. **Observe UI Failure State:** On `bagas`'s browser, 2s polling (`GET /messages`) clears the active thread to empty (`200 []`). Attempting to **send a message** (`POST /messages`) fails with `401` (`USER_NOT_FOUND`) and displays the wiped-database alert with **Return to sign in**; reloading the page (`GET /auth/me`) redirects to sign-in, and logging in returns `401` because `users` is empty.
3. **Idempotent Restore (Backup Storage PC — Web Console or CLI, run twice on the full snapshot):**
   - **Web Console:** Click **Restore** next to the `backup_full_system_*.json` row and confirm twice. The first run displays positive `restoredUsers` / `restoredMessages`; the second displays **"Idempotent restore verified (0 duplicate rows inserted)"**.
   - **CLI alternative** (with `<full-filename>` from `npm run backup:list`):
     ```bash
     npm run backup:restore -- <full-filename>
     npm run backup:restore -- <full-filename>
     ```
   - 1st run outputs positive `restoredUsers` and `restoredMessages` counts.
   - 2nd run outputs `restoredUsers: 0`, `restoredMessages: 0` (proving zero duplicate inserts).
4. **Verify Post-Restore Recovery:**
   - Log back in as `bagas` in the browser (`SisterDemo2026!`).
   - Open `yasmin`'s thread to verify full chat history is intact, then send a new message cleanly (confirming `setval()` sequence reset with no primary-key collision).
