import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import {
  assertWindowsAndLinuxSafeFilename,
  backupLogs,
  backupRequests,
  hashPassword,
  messages,
  PRE_SEEDED_USERS,
  SCHEMA_DDL,
  users,
  verifyPassword,
} from '@wa-sister/shared';
import type { BackupEnvelope, BackupRequestRecord, CloudDb } from '@wa-sister/shared';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { createBackupServer } from './app.js';

const BACKUP_KEY = 'test-backup-key';

describe('backup-server integration', () => {
  let pglite: PGlite;
  let db: CloudDb;
  let backupDir: string;
  let backupApp: ReturnType<typeof createBackupServer>;

  before(async () => {
    pglite = new PGlite();
    await pglite.exec(SCHEMA_DDL);
    db = drizzle(pglite) as unknown as CloudDb;
    backupDir = await mkdtemp(path.join(os.tmpdir(), 'wa-sister-backup-'));
    backupApp = createBackupServer({ backupDir, db, backupApiKey: BACKUP_KEY });

    const passwordHash = hashPassword('SisterDemo2026!');
    await db
      .insert(users)
      .values(PRE_SEEDED_USERS.map((u) => ({ username: u.username, email: u.email, passwordHash })));

    await db.insert(messages).values([
      { senderId: 1, recipientId: 2, body: 'bagas -> yasmin' },
      { senderId: 2, recipientId: 1, body: 'yasmin -> bagas' },
      { senderId: 3, recipientId: 4, body: 'fathoni -> allia (private)' },
    ]);
  });

  after(async () => {
    await pglite.close();
    await rm(backupDir, { recursive: true, force: true });
  });

  it('rejects missing (401) or wrong (403) x-backup-key and reports healthy (200)', async () => {
    const noKey = await backupApp.request('/health');
    assert.equal(noKey.status, 401);

    const badKey = await backupApp.request('/health', {
      headers: { 'x-backup-key': 'wrong-key' },
    });
    assert.equal(badKey.status, 403);

    const ok = await backupApp.request('/health', {
      headers: { 'x-backup-key': BACKUP_KEY },
    });
    assert.equal(ok.status, 200);
    const body = (await ok.json()) as { backupDirWritable: boolean; dbReachable: boolean };
    assert.equal(body.backupDirWritable, true);
    assert.equal(body.dbReachable, true);
  });

  it('creates isolated user-scoped backup without passwordHash or third-party chats', async () => {
    const res = await backupApp.request('/backup/user', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-backup-key': BACKUP_KEY },
      body: JSON.stringify({ userId: 1 }),
    });
    assert.equal(res.status, 201);
    const meta = (await res.json()) as { filename: string; counts: { users: number; messages: number } };
    assert.equal(assertWindowsAndLinuxSafeFilename(meta.filename), true);
    assert.deepEqual(meta.counts, { users: 1, messages: 2 });

    const raw = await readFile(path.join(backupDir, meta.filename), 'utf8');
    const envelope = JSON.parse(raw) as BackupEnvelope;
    assert.equal(envelope.scope, 'user');
    assert.equal('passwordHash' in envelope.data.users[0], false);
    assert.equal(
      envelope.data.messages.some((m) => m.body.includes('private')),
      false,
    );

    // Reject restoring user-scoped snapshot via /restore/full
    const wrongScope = await backupApp.request('/restore/full', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-backup-key': BACKUP_KEY },
      body: JSON.stringify({ filename: meta.filename }),
    });
    assert.equal(wrongScope.status, 400);
  });

  it('rejects path traversal (400), missing file (404), and tampered checksum (422)', async () => {
    const traversal = await backupApp.request('/restore/full', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-backup-key': BACKUP_KEY },
      body: JSON.stringify({ filename: '../evil.json' }),
    });
    assert.equal(traversal.status, 400);

    const missing = await backupApp.request('/restore/full', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-backup-key': BACKUP_KEY },
      body: JSON.stringify({ filename: 'does-not-exist.json' }),
    });
    assert.equal(missing.status, 404);

    const fullRes = await backupApp.request('/backup/full', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-backup-key': BACKUP_KEY },
      body: JSON.stringify({}),
    });
    assert.equal(fullRes.status, 201);
    const { filename } = (await fullRes.json()) as { filename: string };

    // Tamper 1 message character
    const fullPath = path.join(backupDir, filename);
    const tampered = JSON.parse(await readFile(fullPath, 'utf8')) as BackupEnvelope;
    tampered.data.messages[0].body = 'TAMPERED';
    await writeFile(fullPath, JSON.stringify(tampered), 'utf8');

    const tamperRes = await backupApp.request('/restore/full', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-backup-key': BACKUP_KEY },
      body: JSON.stringify({ filename }),
    });
    assert.equal(tamperRes.status, 422);
  });

  it('performs idempotent full backup, wipe, restore, and sequence reset', async () => {
    const fullRes = await backupApp.request('/backup/full', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-backup-key': BACKUP_KEY },
      body: JSON.stringify({}),
    });
    assert.equal(fullRes.status, 201);
    const { filename } = (await fullRes.json()) as { filename: string };

    const listRes = await backupApp.request('/backups', {
      headers: { 'x-backup-key': BACKUP_KEY },
    });
    assert.equal(listRes.status, 200);
    const listBody = (await listRes.json()) as { backups: Array<{ filename: string }> };
    assert.equal(listBody.backups.some((b) => b.filename === filename), true);

    // Simulate Neon wipe
    await pglite.exec('TRUNCATE TABLE backup_logs, messages, users RESTART IDENTITY CASCADE');

    const restore1 = await backupApp.request('/restore/full', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-backup-key': BACKUP_KEY },
      body: JSON.stringify({ filename }),
    });
    assert.equal(restore1.status, 200);
    const r1Body = (await restore1.json()) as {
      restoredUsers: number;
      restoredMessages: number;
      currentUsersCount: number;
      currentMessagesCount: number;
    };
    assert.equal(r1Body.restoredUsers, 6);
    assert.equal(r1Body.restoredMessages, 3);
    assert.equal(r1Body.currentUsersCount, 6);
    assert.equal(r1Body.currentMessagesCount, 3);

    // Idempotent second restore inserts 0 duplicates
    const restore2 = await backupApp.request('/restore/full', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-backup-key': BACKUP_KEY },
      body: JSON.stringify({ filename }),
    });
    assert.equal(restore2.status, 200);
    const r2Body = (await restore2.json()) as { restoredUsers: number; restoredMessages: number };
    assert.equal(r2Body.restoredUsers, 0);
    assert.equal(r2Body.restoredMessages, 0);

    // Post-restore insert succeeds at id = 4 (proving setval() reset sequence)
    const [postRestoreMsg] = await db
      .insert(messages)
      .values({ senderId: 1, recipientId: 2, body: 'post-restore message' })
      .returning({ id: messages.id });
    assert.equal(postRestoreMsg.id, 4);

    // Post-restore user login password hash verifies
    const [restoredBagas] = await db.select().from(users).where(eq(users.username, 'bagas')).limit(1);
    assert.ok(restoredBagas);
    assert.equal(verifyPassword('SisterDemo2026!', restoredBagas.passwordHash), true);
    assert.equal(verifyPassword('wrong-password', restoredBagas.passwordHash), false);
  });

  it('rejects malformed JSON and invalid envelope shape in /restore/full with 422 JSON', async () => {
    await writeFile(path.join(backupDir, 'bad-json.json'), '{not valid json', 'utf8');
    const badJsonRes = await backupApp.request('/restore/full', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-backup-key': BACKUP_KEY },
      body: JSON.stringify({ filename: 'bad-json.json' }),
    });
    assert.equal(badJsonRes.status, 422);
    assert.match(badJsonRes.headers.get('content-type') ?? '', /application\/json/);

    await writeFile(
      path.join(backupDir, 'bad-shape.json'),
      JSON.stringify({ scope: 'full', data: 'bad' }),
      'utf8',
    );
    const badShapeRes = await backupApp.request('/restore/full', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-backup-key': BACKUP_KEY },
      body: JSON.stringify({ filename: 'bad-shape.json' }),
    });
    assert.equal(badShapeRes.status, 422);
    const badShapeBody = (await badShapeRes.json()) as { error: string };
    assert.equal(badShapeBody.error, 'Invalid backup envelope structure');
  });

  it('restores a full backup with empty messages cleanly and resets sequence to 1', async () => {
    await pglite.exec('TRUNCATE TABLE messages RESTART IDENTITY CASCADE');

    const emptyMsgBackupRes = await backupApp.request('/backup/full', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-backup-key': BACKUP_KEY },
      body: JSON.stringify({}),
    });
    assert.equal(emptyMsgBackupRes.status, 201);
    const { filename } = (await emptyMsgBackupRes.json()) as { filename: string };

    await pglite.exec('TRUNCATE TABLE backup_logs, messages, users RESTART IDENTITY CASCADE');

    const restoreRes = await backupApp.request('/restore/full', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-backup-key': BACKUP_KEY },
      body: JSON.stringify({ filename }),
    });
    assert.equal(restoreRes.status, 200);
    const restoreBody = (await restoreRes.json()) as {
      restoredUsers: number;
      restoredMessages: number;
      currentUsersCount: number;
      currentMessagesCount: number;
    };
    assert.equal(restoreBody.restoredUsers, 6);
    assert.equal(restoreBody.restoredMessages, 0);
    assert.equal(restoreBody.currentUsersCount, 6);
    assert.equal(restoreBody.currentMessagesCount, 0);

    const [restoredBagas] = await db.select().from(users).where(eq(users.username, 'bagas')).limit(1);
    assert.ok(restoredBagas);
    assert.equal(verifyPassword('SisterDemo2026!', restoredBagas.passwordHash), true);

    const [firstMsg] = await db
      .insert(messages)
      .values({ senderId: 1, recipientId: 2, body: 'first after empty restore' })
      .returning({ id: messages.id });
    assert.equal(firstMsg.id, 1);
  });

  it('returns 503 JSON on DB outages and 500 JSON on unexpected errors', async () => {
    const makeFailingDb = (err: Error) =>
      ({
        select: () => ({
          from: () => ({
            orderBy: async () => {
              throw err;
            },
          }),
        }),
      }) as unknown as CloudDb;

    const outageApp = createBackupServer({
      backupDir,
      db: makeFailingDb(
        new Error('Failed query: select * from users', {
          cause: new AggregateError([
            Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:5432'), {
              code: 'ECONNREFUSED',
            }),
          ]),
        }),
      ),
      backupApiKey: BACKUP_KEY,
    });

    const outageRes = await outageApp.request('/backup/full', {
      method: 'POST',
      headers: { 'x-backup-key': BACKUP_KEY },
    });
    assert.equal(outageRes.status, 503);
    assert.match(outageRes.headers.get('content-type') ?? '', /application\/json/);
    const outageBody = (await outageRes.json()) as { code: string };
    assert.equal(outageBody.code, 'DB_UNAVAILABLE');

    const errorApp = createBackupServer({
      backupDir,
      db: makeFailingDb(new Error('Unexpected failure')),
      backupApiKey: BACKUP_KEY,
    });

    const errorRes = await errorApp.request('/backup/full', {
      method: 'POST',
      headers: { 'x-backup-key': BACKUP_KEY },
    });
    assert.equal(errorRes.status, 500);
    assert.match(errorRes.headers.get('content-type') ?? '', /application\/json/);
    const errorBody = (await errorRes.json()) as { error: string };
    assert.equal(errorBody.error, 'Internal server error');
  });

  it('serves Backup Storage Console HTML on GET / with security headers and without leaking BACKUP_API_KEY', async () => {
    const res = await backupApp.request('/');
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') ?? '', /text\/html/);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
    assert.match(res.headers.get('content-security-policy') ?? '', /connect-src 'self'/);

    const html = await res.text();
    assert.match(html, /Unlock backup storage console/);
    assert.match(html, /User backup requests/);
    assert.match(html, /id="reject-dialog"/);
    assert.match(html, /id="restore-summary"/);
    assert.equal(html.includes('ON CONFLICT DO NOTHING'), false);
    assert.equal(html.includes(BACKUP_KEY), false);

    // Non-GET requests to / still enforce x-backup-key
    const postRoot = await backupApp.request('/', { method: 'POST' });
    assert.equal(postRoot.status, 401);
  });

  it('inspects user, full, tampered, malformed, and invalid snapshots via GET /backups/:filename', async () => {
    const noKey = await backupApp.request('/backups/any.json');
    assert.equal(noKey.status, 401);

    const wrongKey = await backupApp.request('/backups/any.json', {
      headers: { 'x-backup-key': 'wrong-key' },
    });
    assert.equal(wrongKey.status, 403);

    const traversal = await backupApp.request('/backups/..%2Fevil.json', {
      headers: { 'x-backup-key': BACKUP_KEY },
    });
    assert.equal(traversal.status, 400);

    const missing = await backupApp.request('/backups/missing_snapshot.json', {
      headers: { 'x-backup-key': BACKUP_KEY },
    });
    assert.equal(missing.status, 404);

    // Inspect user snapshot (hasPasswordHash: false, raw passwordHash never returned)
    const userCreate = await backupApp.request('/backup/user', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-backup-key': BACKUP_KEY },
      body: JSON.stringify({ userId: 1 }),
    });
    assert.equal(userCreate.status, 201);
    const { filename: userFilename } = (await userCreate.json()) as { filename: string };

    const userInspect = await backupApp.request(`/backups/${encodeURIComponent(userFilename)}`, {
      headers: { 'x-backup-key': BACKUP_KEY },
    });
    assert.equal(userInspect.status, 200);
    const userBody = (await userInspect.json()) as {
      checksumValid: boolean;
      scope: string;
      users: Array<{ username: string; hasPasswordHash: boolean }>;
    };
    assert.equal(userBody.checksumValid, true);
    assert.equal(userBody.scope, 'user');
    assert.equal(userBody.users.length, 1);
    assert.equal(userBody.users[0].hasPasswordHash, false);
    assert.equal('passwordHash' in userBody.users[0], false);

    // Inspect full snapshot (hasPasswordHash: true, raw passwordHash redacted)
    const fullCreate = await backupApp.request('/backup/full', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-backup-key': BACKUP_KEY },
      body: JSON.stringify({}),
    });
    assert.equal(fullCreate.status, 201);
    const { filename: fullFilename } = (await fullCreate.json()) as { filename: string };

    const fullInspect = await backupApp.request(`/backups/${encodeURIComponent(fullFilename)}`, {
      headers: { 'x-backup-key': BACKUP_KEY },
    });
    assert.equal(fullInspect.status, 200);
    const fullBody = (await fullInspect.json()) as {
      checksumValid: boolean;
      scope: string;
      users: Array<{ hasPasswordHash: boolean }>;
    };
    assert.equal(fullBody.checksumValid, true);
    assert.equal(fullBody.scope, 'full');
    assert.equal(fullBody.users.length, 6);
    assert.equal(fullBody.users.every((u) => u.hasPasswordHash === true), true);
    assert.equal(fullBody.users.every((u) => !('passwordHash' in u)), true);

    // Tampered file reports checksumValid: false
    const rawFull = await readFile(path.join(backupDir, fullFilename), 'utf8');
    const tampered = JSON.parse(rawFull) as BackupEnvelope;
    tampered.data.users[0].username = 'tampered';
    await writeFile(path.join(backupDir, 'tampered_inspect.json'), JSON.stringify(tampered), 'utf8');

    const tamperedInspect = await backupApp.request('/backups/tampered_inspect.json', {
      headers: { 'x-backup-key': BACKUP_KEY },
    });
    assert.equal(tamperedInspect.status, 200);
    const tamperedBody = (await tamperedInspect.json()) as {
      validJson: boolean;
      validEnvelope: boolean;
      checksumValid: boolean;
      error?: string;
    };
    assert.equal(tamperedBody.validJson, true);
    assert.equal(tamperedBody.validEnvelope, true);
    assert.equal(tamperedBody.checksumValid, false);
    assert.match(tamperedBody.error ?? '', /Checksum mismatch/);

    // Malformed JSON file reports validJson: false
    await writeFile(path.join(backupDir, 'malformed_inspect.json'), '{not-json', 'utf8');
    const malformedInspect = await backupApp.request('/backups/malformed_inspect.json', {
      headers: { 'x-backup-key': BACKUP_KEY },
    });
    assert.equal(malformedInspect.status, 200);
    const malformedBody = (await malformedInspect.json()) as { validJson: boolean; checksumValid: boolean };
    assert.equal(malformedBody.validJson, false);
    assert.equal(malformedBody.checksumValid, false);

    // Valid JSON with invalid envelope shape reports validJson: true, validEnvelope: false
    await writeFile(
      path.join(backupDir, 'invalid_envelope_inspect.json'),
      JSON.stringify({ version: 1, scope: 'full' }),
      'utf8',
    );
    const invalidEnvelopeInspect = await backupApp.request('/backups/invalid_envelope_inspect.json', {
      headers: { 'x-backup-key': BACKUP_KEY },
    });
    assert.equal(invalidEnvelopeInspect.status, 200);
    const invalidEnvelopeBody = (await invalidEnvelopeInspect.json()) as {
      validJson: boolean;
      validEnvelope: boolean;
      checksumValid: boolean;
      error?: string;
    };
    assert.equal(invalidEnvelopeBody.validJson, true);
    assert.equal(invalidEnvelopeBody.validEnvelope, false);
    assert.equal(invalidEnvelopeBody.checksumValid, false);
    assert.match(invalidEnvelopeBody.error ?? '', /Invalid backup envelope structure/);
  });
});

describe('backup-server approval workflow', () => {
  let pglite: PGlite;
  let db: CloudDb;
  let backupDir: string;
  let backupApp: ReturnType<typeof createBackupServer>;

  before(async () => {
    pglite = new PGlite();
    await pglite.exec(SCHEMA_DDL);
    db = drizzle(pglite) as unknown as CloudDb;
    backupDir = await mkdtemp(path.join(os.tmpdir(), 'wa-sister-approval-'));
    backupApp = createBackupServer({ backupDir, db, backupApiKey: BACKUP_KEY });

    const passwordHash = hashPassword('SisterDemo2026!');
    await db
      .insert(users)
      .values(PRE_SEEDED_USERS.map((u) => ({ username: u.username, email: u.email, passwordHash })));

    await db.insert(messages).values([
      { senderId: 1, recipientId: 2, body: 'bagas -> yasmin' },
      { senderId: 2, recipientId: 1, body: 'yasmin -> bagas' },
      { senderId: 3, recipientId: 4, body: 'fathoni -> allia (private)' },
    ]);
  });

  after(async () => {
    await pglite.close();
    await rm(backupDir, { recursive: true, force: true });
  });

  it('enforces auth, validates userId, creates pending request, and reuses duplicate pending request', async () => {
    const noKey = await backupApp.request('/backup/requests', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ userId: 1 }),
    });
    assert.equal(noKey.status, 401);

    const wrongKey = await backupApp.request('/backup/requests', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-backup-key': 'wrong-key' },
      body: JSON.stringify({ userId: 1 }),
    });
    assert.equal(wrongKey.status, 403);

    const unknownUser = await backupApp.request('/backup/requests', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-backup-key': BACKUP_KEY },
      body: JSON.stringify({ userId: 9999 }),
    });
    assert.equal(unknownUser.status, 404);

    const createdRes = await backupApp.request('/backup/requests', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-backup-key': BACKUP_KEY },
      body: JSON.stringify({ userId: 1 }),
    });
    assert.equal(createdRes.status, 201);
    const createdBody = (await createdRes.json()) as {
      request: BackupRequestRecord;
      alreadyPending: boolean;
    };
    assert.equal(createdBody.alreadyPending, false);
    assert.equal(createdBody.request.userId, 1);
    assert.equal(createdBody.request.username, 'bagas');
    assert.equal(createdBody.request.status, 'pending');
    assert.equal(createdBody.request.snapshot, null);

    // Duplicate pending request returns 200 and reuses the same pending id
    const dupRes = await backupApp.request('/backup/requests', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-backup-key': BACKUP_KEY },
      body: JSON.stringify({ userId: 1 }),
    });
    assert.equal(dupRes.status, 200);
    const dupBody = (await dupRes.json()) as {
      request: BackupRequestRecord;
      alreadyPending: boolean;
    };
    assert.equal(dupBody.alreadyPending, true);
    assert.equal(dupBody.request.id, createdBody.request.id);
  });

  it('approves a pending request into an isolated user snapshot, logs backup_logs, blocks double-approve, and allows a new request afterward', async () => {
    const listBefore = await backupApp.request('/backup/requests', {
      headers: { 'x-backup-key': BACKUP_KEY },
    });
    assert.equal(listBefore.status, 200);
    const beforeBody = (await listBefore.json()) as {
      pending: BackupRequestRecord[];
      recent: BackupRequestRecord[];
    };
    assert.equal(beforeBody.pending.length, 1);
    const reqId = beforeBody.pending[0].id;

    const approveRes = await backupApp.request(`/backup/requests/${reqId}/approve`, {
      method: 'POST',
      headers: { 'x-backup-key': BACKUP_KEY },
    });
    assert.equal(approveRes.status, 200);
    const approveBody = (await approveRes.json()) as { request: BackupRequestRecord };
    assert.equal(approveBody.request.status, 'approved');
    assert.equal(approveBody.request.username, 'bagas');
    assert.ok(approveBody.request.decidedAt);
    assert.ok(approveBody.request.snapshot);
    assert.equal(assertWindowsAndLinuxSafeFilename(approveBody.request.snapshot.filename), true);
    assert.deepEqual(approveBody.request.snapshot.counts, { users: 1, messages: 2 });

    // Snapshot file is isolated: no passwordHash and no third-party private messages
    const raw = await readFile(path.join(backupDir, approveBody.request.snapshot.filename), 'utf8');
    const envelope = JSON.parse(raw) as BackupEnvelope;
    assert.equal(envelope.scope, 'user');
    assert.equal(envelope.userId, 1);
    assert.equal('passwordHash' in envelope.data.users[0], false);
    assert.equal(
      envelope.data.messages.some((m) => m.body.includes('private')),
      false,
    );

    // Logged in backup_logs
    const logs = await db
      .select()
      .from(backupLogs)
      .where(eq(backupLogs.filename, approveBody.request.snapshot.filename));
    assert.equal(logs.length, 1);
    assert.equal(logs[0].scope, 'user');
    assert.equal(logs[0].requestedByUserId, 1);

    // Double-approve returns 409
    const doubleApprove = await backupApp.request(`/backup/requests/${reqId}/approve`, {
      method: 'POST',
      headers: { 'x-backup-key': BACKUP_KEY },
    });
    assert.equal(doubleApprove.status, 409);
    const doubleBody = (await doubleApprove.json()) as { code: string; status: string };
    assert.equal(doubleBody.code, 'REQUEST_ALREADY_DECIDED');
    assert.equal(doubleBody.status, 'approved');

    // User can submit a new pending request after approval
    const nextRes = await backupApp.request('/backup/requests', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-backup-key': BACKUP_KEY },
      body: JSON.stringify({ userId: 1 }),
    });
    assert.equal(nextRes.status, 201);
    const nextBody = (await nextRes.json()) as {
      request: BackupRequestRecord;
      alreadyPending: boolean;
    };
    assert.equal(nextBody.alreadyPending, false);
    assert.notEqual(nextBody.request.id, reqId);
  });

  it('leaves request pending on transient disk write failure and succeeds on retry', async () => {
    const reqRes = await backupApp.request('/backup/requests', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-backup-key': BACKUP_KEY },
      body: JSON.stringify({ userId: 2 }),
    });
    assert.equal(reqRes.status, 201);
    const { request } = (await reqRes.json()) as { request: BackupRequestRecord };

    // Point backupDir to a regular file so mkdir/write fails
    const blockerFile = path.join(backupDir, 'not-a-directory.txt');
    await writeFile(blockerFile, 'blocker', 'utf8');
    const brokenApp = createBackupServer({
      backupDir: blockerFile,
      db,
      backupApiKey: BACKUP_KEY,
    });

    const failedApprove = await brokenApp.request(`/backup/requests/${request.id}/approve`, {
      method: 'POST',
      headers: { 'x-backup-key': BACKUP_KEY },
    });
    assert.equal(failedApprove.status, 500);

    // Row must still be pending in DB
    const [rowAfterFail] = await db
      .select()
      .from(backupRequests)
      .where(eq(backupRequests.id, request.id));
    assert.equal(rowAfterFail.status, 'pending');
    assert.equal(rowAfterFail.decidedAt, null);

    // Retry with writable backupDir succeeds
    const retryApprove = await backupApp.request(`/backup/requests/${request.id}/approve`, {
      method: 'POST',
      headers: { 'x-backup-key': BACKUP_KEY },
    });
    assert.equal(retryApprove.status, 200);
    const retryBody = (await retryApprove.json()) as { request: BackupRequestRecord };
    assert.equal(retryBody.request.status, 'approved');
    assert.ok(retryBody.request.snapshot);
  });

  it('rejects requests with and without reason, writes zero snapshot files, blocks double-reject and approve-after-reject, and allows new request afterward', async () => {
    const filesBefore = (await readdir(backupDir)).filter((name) => name.endsWith('.json'));

    // Reject with reason
    const req1Res = await backupApp.request('/backup/requests', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-backup-key': BACKUP_KEY },
      body: JSON.stringify({ userId: 3 }),
    });
    assert.equal(req1Res.status, 201);
    const { request: req1 } = (await req1Res.json()) as { request: BackupRequestRecord };

    const rejectWithReason = await backupApp.request(`/backup/requests/${req1.id}/reject`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-backup-key': BACKUP_KEY },
      body: JSON.stringify({ reason: 'Disk maintenance window' }),
    });
    assert.equal(rejectWithReason.status, 200);
    const r1Body = (await rejectWithReason.json()) as { request: BackupRequestRecord };
    assert.equal(r1Body.request.status, 'rejected');
    assert.equal(r1Body.request.username, 'fathoni');
    assert.equal(r1Body.request.decisionReason, 'Disk maintenance window');
    assert.equal(r1Body.request.snapshot, null);

    // Double-reject -> 409
    const doubleReject = await backupApp.request(`/backup/requests/${req1.id}/reject`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-backup-key': BACKUP_KEY },
      body: JSON.stringify({ reason: 'Again' }),
    });
    assert.equal(doubleReject.status, 409);

    // Approve after reject -> 409
    const approveAfterReject = await backupApp.request(`/backup/requests/${req1.id}/approve`, {
      method: 'POST',
      headers: { 'x-backup-key': BACKUP_KEY },
    });
    assert.equal(approveAfterReject.status, 409);

    // Reject without body / reason -> 200 with decisionReason: null
    const req2Res = await backupApp.request('/backup/requests', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-backup-key': BACKUP_KEY },
      body: JSON.stringify({ userId: 3 }),
    });
    assert.equal(req2Res.status, 201);
    const { request: req2 } = (await req2Res.json()) as { request: BackupRequestRecord };
    assert.notEqual(req2.id, req1.id);

    const rejectNoReason = await backupApp.request(`/backup/requests/${req2.id}/reject`, {
      method: 'POST',
      headers: { 'x-backup-key': BACKUP_KEY },
    });
    assert.equal(rejectNoReason.status, 200);
    const r2Body = (await rejectNoReason.json()) as { request: BackupRequestRecord };
    assert.equal(r2Body.request.status, 'rejected');
    assert.equal(r2Body.request.decisionReason, null);

    // Zero new snapshot files created by rejections
    const filesAfter = (await readdir(backupDir)).filter((name) => name.endsWith('.json'));
    assert.equal(filesAfter.length, filesBefore.length);
  });

  it('lists pending requests in FIFO order with username and caps recent decided list at 10 in newest-first order', async () => {
    await pglite.exec('TRUNCATE TABLE backup_requests RESTART IDENTITY');

    // Create 12 decided requests (rejected) so recent list should cap at 10 newest
    const decidedIds: number[] = [];
    for (let i = 0; i < 12; i += 1) {
      const createRes = await backupApp.request('/backup/requests', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-backup-key': BACKUP_KEY },
        body: JSON.stringify({ userId: 4 }),
      });
      assert.equal(createRes.status, 201);
      const { request } = (await createRes.json()) as { request: BackupRequestRecord };
      const rejRes = await backupApp.request(`/backup/requests/${request.id}/reject`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-backup-key': BACKUP_KEY },
        body: JSON.stringify({ reason: `Reason #${i + 1}` }),
      });
      assert.equal(rejRes.status, 200);
      decidedIds.push(request.id);
    }

    // Create 3 pending requests for users 5, 2, 1 (in that order)
    const pendingOrder: number[] = [];
    for (const userId of [5, 2, 1]) {
      const res = await backupApp.request('/backup/requests', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-backup-key': BACKUP_KEY },
        body: JSON.stringify({ userId }),
      });
      assert.equal(res.status, 201);
      const { request } = (await res.json()) as { request: BackupRequestRecord };
      pendingOrder.push(request.id);
    }

    const listRes = await backupApp.request('/backup/requests', {
      headers: { 'x-backup-key': BACKUP_KEY },
    });
    assert.equal(listRes.status, 200);
    const listBody = (await listRes.json()) as {
      pending: BackupRequestRecord[];
      recent: BackupRequestRecord[];
    };

    // Pending is FIFO (oldest first) with usernames
    assert.deepEqual(
      listBody.pending.map((r) => r.id),
      pendingOrder,
    );
    assert.deepEqual(
      listBody.pending.map((r) => r.username),
      [PRE_SEEDED_USERS[4].username, PRE_SEEDED_USERS[1].username, PRE_SEEDED_USERS[0].username],
    );

    // Recent is capped at 10, newest decided first
    assert.equal(listBody.recent.length, 10);
    assert.equal(listBody.recent[0].id, decidedIds[11]);
    assert.equal(listBody.recent[9].id, decidedIds[2]);
  });
});
