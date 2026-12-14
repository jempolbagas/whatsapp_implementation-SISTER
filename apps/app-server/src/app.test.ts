import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import {
  backupRequests,
  hashPassword,
  PRE_SEEDED_USERS,
  SCHEMA_DDL,
  users,
} from '@wa-sister/shared';
import type { BackupRequestRecord, CloudDb } from '@wa-sister/shared';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { createAppServer } from './app.js';

const JWT_SECRET = 'test-jwt-secret-key';
const BACKUP_API_KEY = 'test-backup-api-key';

async function seedUsers(db: CloudDb) {
  const passwordHash = hashPassword('SisterDemo2026!');
  await db
    .insert(users)
    .values(PRE_SEEDED_USERS.map((u) => ({ username: u.username, email: u.email, passwordHash })))
    .onConflictDoNothing({ target: users.username });
}

async function loginAs(app: ReturnType<typeof createAppServer>, identifier: string) {
  const res = await app.request('/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ identifier, password: 'SisterDemo2026!' }),
  });
  assert.equal(res.status, 200);
  return (await res.json()) as {
    token: string;
    user: { id: number; username: string; email: string };
  };
}

describe('app-server integration', () => {
  let pglite: PGlite;
  let db: CloudDb;
  let serverA: ReturnType<typeof createAppServer>;
  let serverB: ReturnType<typeof createAppServer>;

  before(async () => {
    pglite = new PGlite();
    await pglite.exec(SCHEMA_DDL);
    db = drizzle(pglite) as unknown as CloudDb;
    await seedUsers(db);

    const pendingByUser = new Map<number, BackupRequestRecord>();
    let nextMockRequestId = 100;

    const mockBackupFetch: typeof fetch = async (input, init) => {
      const headers = new Headers(init?.headers);
      assert.equal(String(input), 'http://backup.local:4000/backup/requests');
      assert.equal(headers.get('x-backup-key'), BACKUP_API_KEY);
      const body = JSON.parse(String(init?.body)) as { userId: number };
      const existing = pendingByUser.get(body.userId);
      if (existing) {
        return new Response(
          JSON.stringify({ request: existing, alreadyPending: true }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      const created: BackupRequestRecord = {
        id: nextMockRequestId++,
        userId: body.userId,
        status: 'pending',
        decisionReason: null,
        createdAt: '2026-11-27T04:00:00.000Z',
        decidedAt: null,
        snapshot: null,
      };
      pendingByUser.set(body.userId, created);
      return new Response(
        JSON.stringify({ request: created, alreadyPending: false }),
        { status: 201, headers: { 'content-type': 'application/json' } },
      );
    };

    serverA = createAppServer({
      nodeName: 'laptop-bagas',
      clockSkewMs: 2 * 3600 * 1000, // +2h skew
      db,
      backupServerUrl: 'http://backup.local:4000',
      jwtSecret: JWT_SECRET,
      backupApiKey: BACKUP_API_KEY,
      fetchImpl: mockBackupFetch,
    });

    serverB = createAppServer({
      nodeName: 'laptop-yasmin',
      clockSkewMs: -3 * 3600 * 1000, // -3h skew
      db,
      backupServerUrl: 'http://backup.local:4000',
      jwtSecret: JWT_SECRET,
      backupApiKey: BACKUP_API_KEY,
      fetchImpl: mockBackupFetch,
    });
  });

  after(async () => {
    await pglite.close();
  });

  it('authenticates via username or email, rejects wrong password, and omits passwordHash', async () => {
    const bagas = await loginAs(serverA, 'bagas');
    assert.equal(bagas.user.username, 'bagas');
    assert.equal('passwordHash' in bagas.user, false);

    const yasmin = await loginAs(serverB, 'yasmin@student.uns.ac.id');
    assert.equal(yasmin.user.username, 'yasmin');

    const badPass = await serverA.request('/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ identifier: 'bagas', password: 'wrong' }),
    });
    assert.equal(badPass.status, 401);

    const unauth = await serverA.request('/users');
    assert.equal(unauth.status, 401);

    const usersRes = await serverA.request('/users', {
      headers: { authorization: `Bearer ${bagas.token}` },
    });
    assert.equal(usersRes.status, 200);
    const usersBody = (await usersRes.json()) as { users: Array<Record<string, unknown>> };
    assert.equal(usersBody.users.length, 6);
    assert.equal(usersBody.users.every((u) => !('passwordHash' in u)), true);
    assert.equal(usersBody.users.every((u) => !('email' in u)), true);
    assert.equal(usersBody.users.every((u) => !('createdAt' in u)), true);
    assert.deepEqual(Object.keys(usersBody.users[0] ?? {}).sort(), ['id', 'username']);

    const meRes = await serverA.request('/auth/me', {
      headers: { authorization: `Bearer ${bagas.token}` },
    });
    assert.equal(meRes.status, 200);
    const meBody = (await meRes.json()) as { user: Record<string, unknown> };
    assert.equal(meBody.user.email, 'bagas@student.uns.ac.id');
    assert.equal('passwordHash' in meBody.user, false);
  });

  it('enforces strict anti-IDOR 403 guards across messages, conversations, and backups', async () => {
    const bagas = await loginAs(serverA, 'bagas');
    const yasmin = await loginAs(serverB, 'yasmin');
    const fathoni = await loginAs(serverA, 'fathoni');

    // Spoofed senderId
    const spoofSend = await serverA.request('/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${fathoni.token}`,
      },
      body: JSON.stringify({ recipientId: yasmin.user.id, senderId: bagas.user.id, body: 'hi' }),
    });
    assert.equal(spoofSend.status, 403);

    // Spoofed asUserId query param
    const spoofRead = await serverA.request(
      `/messages?withUserId=${yasmin.user.id}&asUserId=${bagas.user.id}`,
      { headers: { authorization: `Bearer ${fathoni.token}` } },
    );
    assert.equal(spoofRead.status, 403);

    // Unauthorized conversation route
    const spoofConv = await serverA.request(`/conversations/${bagas.user.id}/${yasmin.user.id}`, {
      headers: { authorization: `Bearer ${fathoni.token}` },
    });
    assert.equal(spoofConv.status, 403);

    // Unauthorized backup request for another user
    const spoofBackup = await serverA.request('/backups/request', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${fathoni.token}`,
      },
      body: JSON.stringify({ targetUserId: bagas.user.id }),
    });
    assert.equal(spoofBackup.status, 403);
  });

  it('orders messages strictly by Cloud DB clock despite +2h/-3h skew and forged clientTimestamp', async () => {
    const bagas = await loginAs(serverA, 'bagas');
    const yasmin = await loginAs(serverB, 'yasmin');

    const healthA = await (await serverA.request('/health')).json();
    const healthB = await (await serverB.request('/health')).json();
    assert.notEqual(healthA.localSystemTime, healthB.localSystemTime);
    assert.equal(healthA.dbReachable, true);

    const payloads = [
      { srv: serverA, token: bagas.token, recipientId: yasmin.user.id, body: 'msg-1', ts: '2099-01-01T00:00:00Z' },
      { srv: serverB, token: yasmin.token, recipientId: bagas.user.id, body: 'msg-2', ts: '1999-01-01T00:00:00Z' },
      { srv: serverA, token: bagas.token, recipientId: yasmin.user.id, body: 'msg-3', ts: '2050-01-01T00:00:00Z' },
    ];

    for (const p of payloads) {
      const res = await p.srv.request('/messages', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${p.token}`,
        },
        body: JSON.stringify({ recipientId: p.recipientId, body: p.body, clientTimestamp: p.ts }),
      });
      assert.equal(res.status, 201);
    }

    const threadRes = await serverB.request(`/messages?withUserId=${bagas.user.id}`, {
      headers: { authorization: `Bearer ${yasmin.token}` },
    });
    assert.equal(threadRes.status, 200);
    const thread = (await threadRes.json()) as { messages: Array<{ body: string }> };
    assert.deepEqual(
      thread.messages.map((m) => m.body),
      ['msg-1', 'msg-2', 'msg-3'],
    );
  });

  it('proxies backup approval requests (201 pending, 200 duplicate, 403 IDOR, 502 unreachable)', async () => {
    const bagas = await loginAs(serverA, 'bagas');
    const yasmin = await loginAs(serverB, 'yasmin');

    const firstRes = await serverA.request('/backups/request', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${bagas.token}`,
      },
      body: JSON.stringify({}),
    });
    assert.equal(firstRes.status, 201);
    const firstBody = (await firstRes.json()) as {
      request: BackupRequestRecord;
      alreadyPending: boolean;
    };
    assert.equal(firstBody.alreadyPending, false);
    assert.equal(firstBody.request.status, 'pending');
    assert.equal(firstBody.request.userId, bagas.user.id);
    assert.equal(firstBody.request.snapshot, null);

    const dupRes = await serverA.request('/backups/request', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${bagas.token}`,
      },
      body: JSON.stringify({ targetUserId: bagas.user.id }),
    });
    assert.equal(dupRes.status, 200);
    const dupBody = (await dupRes.json()) as {
      request: BackupRequestRecord;
      alreadyPending: boolean;
    };
    assert.equal(dupBody.alreadyPending, true);
    assert.equal(dupBody.request.id, firstBody.request.id);
    assert.equal(dupBody.request.status, 'pending');

    const idorRes = await serverA.request('/backups/request', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${bagas.token}`,
      },
      body: JSON.stringify({ targetUserId: yasmin.user.id }),
    });
    assert.equal(idorRes.status, 403);

    const offlineServer = createAppServer({
      nodeName: 'offline-test',
      clockSkewMs: 0,
      db,
      backupServerUrl: 'http://backup.local:4000',
      jwtSecret: JWT_SECRET,
      backupApiKey: BACKUP_API_KEY,
      fetchImpl: async () => {
        throw new Error('ECONNREFUSED');
      },
    });
    const downRes = await offlineServer.request('/backups/request', {
      method: 'POST',
      headers: { authorization: `Bearer ${bagas.token}` },
    });
    assert.equal(downRes.status, 502);
    const downBody = (await downRes.json()) as { code: string };
    assert.equal(downBody.code, 'BACKUP_UNREACHABLE');
  });

  it('serves GET /backups/requests/latest with auth, isolation, status progression, and anti-IDOR', async () => {
    const bagas = await loginAs(serverA, 'bagas');
    const yasmin = await loginAs(serverB, 'yasmin');

    const unauthRes = await serverA.request('/backups/requests/latest');
    assert.equal(unauthRes.status, 401);

    const emptyRes = await serverA.request('/backups/requests/latest', {
      headers: { authorization: `Bearer ${bagas.token}` },
    });
    assert.equal(emptyRes.status, 200);
    assert.deepEqual(await emptyRes.json(), { request: null });

    // Another user's request must never leak to bagas.
    await db.insert(backupRequests).values({
      userId: yasmin.user.id,
      status: 'pending',
    });

    const isolatedRes = await serverA.request('/backups/requests/latest', {
      headers: { authorization: `Bearer ${bagas.token}` },
    });
    assert.equal(isolatedRes.status, 200);
    assert.deepEqual(await isolatedRes.json(), { request: null });

    // Pending request for bagas
    const [pendingRow] = await db
      .insert(backupRequests)
      .values({
        userId: bagas.user.id,
        status: 'pending',
        createdAt: new Date('2026-11-27T04:00:00.000Z'),
      })
      .returning();

    const pendingRes = await serverA.request('/backups/requests/latest', {
      headers: { authorization: `Bearer ${bagas.token}` },
    });
    assert.equal(pendingRes.status, 200);
    const pendingBody = (await pendingRes.json()) as { request: BackupRequestRecord | null };
    assert.ok(pendingBody.request);
    assert.equal(pendingBody.request.id, pendingRow.id);
    assert.equal(pendingBody.request.userId, bagas.user.id);
    assert.equal(pendingBody.request.username, 'bagas');
    assert.equal(pendingBody.request.status, 'pending');
    assert.equal(pendingBody.request.decisionReason, null);
    assert.equal(pendingBody.request.decidedAt, null);
    assert.equal(pendingBody.request.snapshot, null);

    // Approved with snapshot metadata
    const approvedTime = new Date('2026-11-27T04:05:00.000Z');
    await db
      .update(backupRequests)
      .set({
        status: 'approved',
        filename: 'backup_user_u1_2026-11-27T04-05-00-000Z.json',
        checksumSha256: 'b'.repeat(64),
        cloudTimestamp: approvedTime,
        usersCount: 1,
        messagesCount: 3,
        bytes: 1024,
        decidedAt: approvedTime,
      })
      .where(eq(backupRequests.id, pendingRow.id));

    const approvedRes = await serverA.request('/backups/requests/latest', {
      headers: { authorization: `Bearer ${bagas.token}` },
    });
    assert.equal(approvedRes.status, 200);
    const approvedBody = (await approvedRes.json()) as { request: BackupRequestRecord | null };
    assert.ok(approvedBody.request);
    assert.equal(approvedBody.request.status, 'approved');
    assert.equal(approvedBody.request.decidedAt, approvedTime.toISOString());
    assert.deepEqual(approvedBody.request.snapshot, {
      filename: 'backup_user_u1_2026-11-27T04-05-00-000Z.json',
      checksumSha256: 'b'.repeat(64),
      cloudTimestamp: approvedTime.toISOString(),
      counts: { users: 1, messages: 3 },
      bytes: 1024,
    });

    // Newer rejected request with decisionReason supersedes approved
    const rejectedCreated = new Date('2026-11-27T04:10:00.000Z');
    const rejectedDecided = new Date('2026-11-27T04:11:00.000Z');
    const [rejectedRow] = await db
      .insert(backupRequests)
      .values({
        userId: bagas.user.id,
        status: 'rejected',
        decisionReason: 'Maintenance window in progress',
        createdAt: rejectedCreated,
        decidedAt: rejectedDecided,
      })
      .returning();

    const rejectedRes = await serverA.request(`/backups/requests/latest?asUserId=${bagas.user.id}`, {
      headers: { authorization: `Bearer ${bagas.token}` },
    });
    assert.equal(rejectedRes.status, 200);
    const rejectedBody = (await rejectedRes.json()) as { request: BackupRequestRecord | null };
    assert.ok(rejectedBody.request);
    assert.equal(rejectedBody.request.id, rejectedRow.id);
    assert.equal(rejectedBody.request.status, 'rejected');
    assert.equal(rejectedBody.request.decisionReason, 'Maintenance window in progress');
    assert.equal(rejectedBody.request.decidedAt, rejectedDecided.toISOString());
    assert.equal(rejectedBody.request.snapshot, null);

    // Anti-IDOR on ?asUserId
    const spoofLatestRes = await serverA.request(
      `/backups/requests/latest?asUserId=${yasmin.user.id}`,
      { headers: { authorization: `Bearer ${bagas.token}` } },
    );
    assert.equal(spoofLatestRes.status, 403);
  });

  it('rejects self-send (400), missing recipient (404), and serves authorized /conversations/:userA/:userB (200)', async () => {
    const bagas = await loginAs(serverA, 'bagas');
    const yasmin = await loginAs(serverB, 'yasmin');

    const selfSend = await serverA.request('/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${bagas.token}`,
      },
      body: JSON.stringify({ recipientId: bagas.user.id, body: 'to myself' }),
    });
    assert.equal(selfSend.status, 400);

    const missingRecipient = await serverA.request('/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${bagas.token}`,
      },
      body: JSON.stringify({ recipientId: 99999, body: 'to nobody' }),
    });
    assert.equal(missingRecipient.status, 404);
    const missingBody = (await missingRecipient.json()) as { code: string };
    assert.equal(missingBody.code, 'RECIPIENT_NOT_FOUND');

    for (const viewer of [bagas, yasmin]) {
      const convRes = await serverA.request(
        `/conversations/${bagas.user.id}/${yasmin.user.id}`,
        { headers: { authorization: `Bearer ${viewer.token}` } },
      );
      assert.equal(convRes.status, 200);
      const convBody = (await convRes.json()) as {
        messages: Array<{ body: string }>;
        cloudDbTime: string;
      };
      assert.deepEqual(
        convBody.messages.map((m) => m.body),
        ['msg-1', 'msg-2', 'msg-3'],
      );
      assert.equal(Number.isNaN(Date.parse(convBody.cloudDbTime)), false);
    }
  });

  it('returns 503 DB_UNAVAILABLE on wrapped DB outages and 500 JSON on non-DB errors', async () => {
    const bagas = await loginAs(serverA, 'bagas');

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

    const outageApp = createAppServer({
      nodeName: 'db-outage-test',
      clockSkewMs: 0,
      db: makeFailingDb(
        new Error('Failed query: select * from users', {
          cause: new AggregateError([
            Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:5432'), {
              code: 'ECONNREFUSED',
            }),
          ]),
        }),
      ),
      backupServerUrl: 'http://backup.local:4000',
      jwtSecret: JWT_SECRET,
      backupApiKey: BACKUP_API_KEY,
    });

    const outageRes = await outageApp.request('/users', {
      headers: { authorization: `Bearer ${bagas.token}` },
    });
    assert.equal(outageRes.status, 503);
    const outageBody = (await outageRes.json()) as { code: string };
    assert.equal(outageBody.code, 'DB_UNAVAILABLE');

    const bugApp = createAppServer({
      nodeName: 'non-db-error-test',
      clockSkewMs: 0,
      db: makeFailingDb(new Error('Cannot connect UI widget')),
      backupServerUrl: 'http://backup.local:4000',
      jwtSecret: JWT_SECRET,
      backupApiKey: BACKUP_API_KEY,
    });

    const bugRes = await bugApp.request('/users', {
      headers: { authorization: `Bearer ${bagas.token}` },
    });
    assert.equal(bugRes.status, 500);
    const bugBody = (await bugRes.json()) as { error: string };
    assert.equal(bugBody.error, 'Internal server error');
  });

  it('returns clean 401 USER_NOT_FOUND when DB is wiped while JWT is still held', async () => {
    const bagas = await loginAs(serverA, 'bagas');
    const yasmin = await loginAs(serverB, 'yasmin');
    await pglite.exec('TRUNCATE TABLE backup_logs, messages, users RESTART IDENTITY CASCADE');

    const meRes = await serverA.request('/auth/me', {
      headers: { authorization: `Bearer ${bagas.token}` },
    });
    assert.equal(meRes.status, 401);
    const meBody = (await meRes.json()) as { code: string };
    assert.equal(meBody.code, 'USER_NOT_FOUND');

    const sendRes = await serverA.request('/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${bagas.token}`,
      },
      body: JSON.stringify({ recipientId: yasmin.user.id, body: 'after wipe' }),
    });
    assert.equal(sendRes.status, 401);

    const latestRes = await serverA.request('/backups/requests/latest', {
      headers: { authorization: `Bearer ${bagas.token}` },
    });
    assert.equal(latestRes.status, 401);
    const latestBody = (await latestRes.json()) as { code: string };
    assert.equal(latestBody.code, 'USER_NOT_FOUND');
  });
});
