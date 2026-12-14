import {
  assertWindowsAndLinuxSafeFilename,
  backupEnvelopeSchema,
  backupLogs,
  backupRequests,
  backupUserSchema,
  buildSafeBackupFilename,
  computeBackupChecksum,
  formatBackupRequestRecord,
  getCloudTime,
  isDbConnectionError,
  messages,
  rejectBackupRequestSchema,
  restoreFullSchema,
  safeKeyEqual,
  users,
} from '@wa-sister/shared';
import type {
  BackupEnvelope,
  BackupMessageRecord,
  BackupPayload,
  BackupUserRecord,
  CloudDb,
} from '@wa-sister/shared';
import { and, asc, count, desc, eq, inArray, or, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { constants } from 'node:fs';
import { access, mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { renderBackupDashboardHtml } from './dashboard.js';

export interface BackupServerOptions {
  backupDir: string;
  db: CloudDb;
  backupApiKey: string;
}

function parsePositiveInt(raw: string | undefined): number | null {
  if (!raw || !/^[1-9]\d*$/.test(raw)) {
    return null;
  }
  const value = Number(raw);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

function isUniqueViolation(err: unknown): boolean {
  let current: unknown = err;
  for (let depth = 0; depth < 6 && current && typeof current === 'object'; depth += 1) {
    if ('code' in current && (current as { code?: unknown }).code === '23505') {
      return true;
    }
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

export function createBackupServer(opts: BackupServerOptions) {
  const app = new Hono();
  const activeApprovals = new Set<number>();

  app.onError((err, c) => {
    if (isDbConnectionError(err)) {
      return c.json({ error: 'Cloud database unavailable', code: 'DB_UNAVAILABLE' }, 503);
    }
    return c.json({ error: 'Internal server error' }, 500);
  });

  async function writeBackupSnapshot(params: {
    scope: 'user' | 'full';
    userId: number | null;
    label: string;
    cloudTime: Date;
    users: BackupUserRecord[];
    messages: BackupMessageRecord[];
  }) {
    const cloudTimestamp = params.cloudTime.toISOString();
    const payload: BackupPayload = {
      version: 1,
      scope: params.scope,
      userId: params.userId,
      cloudTimestamp,
      counts: { users: params.users.length, messages: params.messages.length },
      data: {
        users: params.users,
        messages: params.messages,
      },
    };

    const checksumSha256 = computeBackupChecksum(cloudTimestamp, payload.data);
    const envelope: BackupEnvelope = { ...payload, checksumSha256 };
    const filename = buildSafeBackupFilename(params.scope, params.label, cloudTimestamp);

    await mkdir(opts.backupDir, { recursive: true });
    const serialized = JSON.stringify(envelope, null, 2);
    await writeFile(path.join(opts.backupDir, filename), serialized, 'utf8');

    await opts.db.insert(backupLogs).values({
      requestedByUserId: params.userId,
      scope: params.scope,
      filename,
      checksumSha256,
      rowCount: params.users.length + params.messages.length,
    });

    return {
      filename,
      checksumSha256,
      cloudTimestamp,
      counts: payload.counts,
      bytes: Buffer.byteLength(serialized, 'utf8'),
    };
  }

  async function readAndVerifySnapshot(filename: string) {
    let raw: string;
    try {
      raw = await readFile(path.join(opts.backupDir, filename), 'utf8');
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
        return { status: 'not_found' as const };
      }
      throw err;
    }

    const bytes = Buffer.byteLength(raw, 'utf8');

    let rawJson: unknown;
    try {
      rawJson = JSON.parse(raw);
    } catch {
      return { status: 'invalid_json' as const, bytes, error: 'Malformed backup JSON' as const };
    }

    const parsedEnvelope = backupEnvelopeSchema.safeParse(rawJson);
    if (!parsedEnvelope.success) {
      return {
        status: 'invalid_envelope' as const,
        bytes,
        error: 'Invalid backup envelope structure' as const,
        details: parsedEnvelope.error.flatten(),
      };
    }

    const envelope = parsedEnvelope.data;
    const expectedChecksum = computeBackupChecksum(envelope.cloudTimestamp, envelope.data);
    const checksumValid = safeKeyEqual(expectedChecksum, envelope.checksumSha256);

    return { status: 'ok' as const, bytes, envelope, checksumValid };
  }

  function invalidInspectResponse(filename: string, bytes: number, error: string, validJson: boolean) {
    return {
      filename,
      bytes,
      validJson,
      validEnvelope: false,
      checksumValid: false,
      scope: null,
      userId: null,
      cloudTimestamp: null,
      checksumSha256: null,
      counts: null,
      users: [],
      messages: [],
      error,
    };
  }

  const dashboardHtml = renderBackupDashboardHtml();

  app.get('/', (c) => {
    c.header('Cache-Control', 'no-store');
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('X-Frame-Options', 'DENY');
    c.header(
      'Content-Security-Policy',
      "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'",
    );
    return c.html(dashboardHtml, 200);
  });

  app.use('*', async (c, next) => {
    const provided = c.req.header('x-backup-key');
    if (!provided) {
      return c.json({ error: 'Unauthorized: missing x-backup-key' }, 401);
    }
    if (!safeKeyEqual(provided, opts.backupApiKey)) {
      return c.json({ error: 'Forbidden: invalid x-backup-key' }, 403);
    }
    await next();
  });

  app.get('/health', async (c) => {
    let backupDirWritable = false;
    try {
      await mkdir(opts.backupDir, { recursive: true });
      await access(opts.backupDir, constants.W_OK);
      backupDirWritable = true;
    } catch {
      backupDirWritable = false;
    }

    let cloudDbTime: string | null = null;
    let dbReachable = false;
    try {
      cloudDbTime = (await getCloudTime(opts.db)).toISOString();
      dbReachable = true;
    } catch {
      dbReachable = false;
    }

    const ok = backupDirWritable && dbReachable;
    return c.json(
      {
        status: ok ? 'ok' : 'degraded',
        backupDir: opts.backupDir,
        backupDirWritable,
        cloudDbTime,
        dbReachable,
      },
      ok ? 200 : 503,
    );
  });

  async function exportUserSnapshot(userId: number) {
    const userRows = await opts.db
      .select({
        id: users.id,
        username: users.username,
        email: users.email,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.id, userId));

    if (userRows.length === 0) {
      return null;
    }

    const [messageRows, cloudTime] = await Promise.all([
      opts.db
        .select()
        .from(messages)
        .where(or(eq(messages.senderId, userId), eq(messages.recipientId, userId)))
        .orderBy(asc(messages.id)),
      getCloudTime(opts.db),
    ]);

    return writeBackupSnapshot({
      scope: 'user',
      userId,
      label: `u${userId}`,
      cloudTime,
      users: userRows.map((u) => ({
        id: u.id,
        username: u.username,
        email: u.email,
        createdAt: u.createdAt.toISOString(),
      })),
      messages: messageRows.map((m) => ({
        id: m.id,
        senderId: m.senderId,
        recipientId: m.recipientId,
        body: m.body,
        createdAt: m.createdAt.toISOString(),
      })),
    });
  }

  app.post('/backup/user', async (c) => {
    const parsed = backupUserSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: 'Invalid userId', details: parsed.error.flatten() }, 400);
    }

    const snapshot = await exportUserSnapshot(parsed.data.userId);
    if (!snapshot) {
      return c.json({ error: 'User not found' }, 404);
    }

    return c.json(snapshot, 201);
  });

  app.post('/backup/requests', async (c) => {
    const parsed = backupUserSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: 'Invalid userId', details: parsed.error.flatten() }, 400);
    }

    const { userId } = parsed.data;
    const [user] = await opts.db
      .select({ id: users.id, username: users.username })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!user) {
      return c.json({ error: 'User not found' }, 404);
    }

    const [existing] = await opts.db
      .select()
      .from(backupRequests)
      .where(and(eq(backupRequests.userId, userId), eq(backupRequests.status, 'pending')))
      .limit(1);

    if (existing) {
      return c.json(
        { request: formatBackupRequestRecord(existing, user.username), alreadyPending: true },
        200,
      );
    }

    try {
      const [created] = await opts.db
        .insert(backupRequests)
        .values({ userId, status: 'pending' })
        .returning();
      return c.json(
        { request: formatBackupRequestRecord(created, user.username), alreadyPending: false },
        201,
      );
    } catch (err) {
      if (isUniqueViolation(err)) {
        const [raced] = await opts.db
          .select()
          .from(backupRequests)
          .where(and(eq(backupRequests.userId, userId), eq(backupRequests.status, 'pending')))
          .limit(1);
        if (raced) {
          return c.json(
            { request: formatBackupRequestRecord(raced, user.username), alreadyPending: true },
            200,
          );
        }
      }
      throw err;
    }
  });

  app.get('/backup/requests', async (c) => {
    const [pendingRows, recentRows] = await Promise.all([
      opts.db
        .select({ request: backupRequests, username: users.username })
        .from(backupRequests)
        .innerJoin(users, eq(backupRequests.userId, users.id))
        .where(eq(backupRequests.status, 'pending'))
        .orderBy(asc(backupRequests.createdAt), asc(backupRequests.id)),
      opts.db
        .select({ request: backupRequests, username: users.username })
        .from(backupRequests)
        .innerJoin(users, eq(backupRequests.userId, users.id))
        .where(inArray(backupRequests.status, ['approved', 'rejected']))
        .orderBy(desc(backupRequests.decidedAt), desc(backupRequests.id))
        .limit(10),
    ]);

    return c.json({
      pending: pendingRows.map((row) => formatBackupRequestRecord(row.request, row.username)),
      recent: recentRows.map((row) => formatBackupRequestRecord(row.request, row.username)),
    });
  });

  app.post('/backup/requests/:id/approve', async (c) => {
    const id = parsePositiveInt(c.req.param('id'));
    if (!id) {
      return c.json({ error: 'Invalid backup request id' }, 400);
    }

    if (activeApprovals.has(id)) {
      return c.json({ error: 'Approval already in progress', code: 'APPROVAL_IN_PROGRESS' }, 409);
    }

    const [found] = await opts.db
      .select({ request: backupRequests, username: users.username })
      .from(backupRequests)
      .innerJoin(users, eq(backupRequests.userId, users.id))
      .where(eq(backupRequests.id, id))
      .limit(1);

    if (!found) {
      return c.json({ error: 'Backup request not found' }, 404);
    }

    if (found.request.status !== 'pending') {
      return c.json(
        {
          error: 'Backup request already decided',
          code: 'REQUEST_ALREADY_DECIDED',
          status: found.request.status,
        },
        409,
      );
    }

    if (activeApprovals.has(id)) {
      return c.json({ error: 'Approval already in progress', code: 'APPROVAL_IN_PROGRESS' }, 409);
    }

    activeApprovals.add(id);
    try {
      const snapshot = await exportUserSnapshot(found.request.userId);
      if (!snapshot) {
        return c.json({ error: 'User not found' }, 404);
      }

      const [updated] = await opts.db
        .update(backupRequests)
        .set({
          status: 'approved',
          decidedAt: sql`NOW()`,
          filename: snapshot.filename,
          checksumSha256: snapshot.checksumSha256,
          cloudTimestamp: new Date(snapshot.cloudTimestamp),
          usersCount: snapshot.counts.users,
          messagesCount: snapshot.counts.messages,
          bytes: snapshot.bytes,
        })
        .where(and(eq(backupRequests.id, id), eq(backupRequests.status, 'pending')))
        .returning();

      if (!updated) {
        return c.json(
          { error: 'Backup request already decided', code: 'REQUEST_ALREADY_DECIDED' },
          409,
        );
      }

      return c.json({ request: formatBackupRequestRecord(updated, found.username) }, 200);
    } finally {
      activeApprovals.delete(id);
    }
  });

  app.post('/backup/requests/:id/reject', async (c) => {
    const id = parsePositiveInt(c.req.param('id'));
    if (!id) {
      return c.json({ error: 'Invalid backup request id' }, 400);
    }

    const rawText = await c.req.text();
    let rawBody: unknown = {};
    if (rawText.trim().length > 0) {
      try {
        rawBody = JSON.parse(rawText);
      } catch {
        return c.json({ error: 'Invalid rejection payload' }, 400);
      }
    }

    const parsed = rejectBackupRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return c.json(
        { error: 'Invalid rejection payload', details: parsed.error.flatten() },
        400,
      );
    }

    if (activeApprovals.has(id)) {
      return c.json({ error: 'Approval already in progress', code: 'APPROVAL_IN_PROGRESS' }, 409);
    }

    const reason = parsed.data.reason ? parsed.data.reason : null;
    const [updated] = await opts.db
      .update(backupRequests)
      .set({
        status: 'rejected',
        decisionReason: reason,
        decidedAt: sql`NOW()`,
      })
      .where(and(eq(backupRequests.id, id), eq(backupRequests.status, 'pending')))
      .returning();

    if (!updated) {
      const [existing] = await opts.db
        .select({ status: backupRequests.status })
        .from(backupRequests)
        .where(eq(backupRequests.id, id))
        .limit(1);

      if (!existing) {
        return c.json({ error: 'Backup request not found' }, 404);
      }

      return c.json(
        {
          error: 'Backup request already decided',
          code: 'REQUEST_ALREADY_DECIDED',
          status: existing.status,
        },
        409,
      );
    }

    const [user] = await opts.db
      .select({ username: users.username })
      .from(users)
      .where(eq(users.id, updated.userId))
      .limit(1);

    return c.json({ request: formatBackupRequestRecord(updated, user?.username) }, 200);
  });

  app.post('/backup/full', async (c) => {
    const [userRows, messageRows, cloudTime] = await Promise.all([
      opts.db.select().from(users).orderBy(asc(users.id)),
      opts.db.select().from(messages).orderBy(asc(messages.id)),
      getCloudTime(opts.db),
    ]);

    const snapshot = await writeBackupSnapshot({
      scope: 'full',
      userId: null,
      label: 'system',
      cloudTime,
      users: userRows.map((u) => ({
        id: u.id,
        username: u.username,
        email: u.email,
        passwordHash: u.passwordHash,
        createdAt: u.createdAt.toISOString(),
      })),
      messages: messageRows.map((m) => ({
        id: m.id,
        senderId: m.senderId,
        recipientId: m.recipientId,
        body: m.body,
        createdAt: m.createdAt.toISOString(),
      })),
    });

    return c.json(snapshot, 201);
  });

  app.get('/backups', async (c) => {
    await mkdir(opts.backupDir, { recursive: true });
    const entries = await readdir(opts.backupDir);
    const jsonEntries = entries.filter((name) => name.endsWith('.json'));
    const files = await Promise.all(
      jsonEntries.map(async (name) => {
        const st = await stat(path.join(opts.backupDir, name));
        return {
          filename: name,
          bytes: st.size,
          modifiedAt: st.mtime.toISOString(),
        };
      }),
    );
    files.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
    return c.json({ backups: files });
  });

  app.get('/backups/:filename', async (c) => {
    const filename = c.req.param('filename');
    if (!assertWindowsAndLinuxSafeFilename(filename)) {
      return c.json({ error: 'Invalid filename: path traversal or unsafe name rejected' }, 400);
    }

    const snapshot = await readAndVerifySnapshot(filename);
    if (snapshot.status === 'not_found') {
      return c.json({ error: 'Backup file not found' }, 404);
    }
    if (snapshot.status === 'invalid_json') {
      return c.json(invalidInspectResponse(filename, snapshot.bytes, snapshot.error, false));
    }
    if (snapshot.status === 'invalid_envelope') {
      return c.json(invalidInspectResponse(filename, snapshot.bytes, snapshot.error, true));
    }

    const { bytes, envelope, checksumValid } = snapshot;

    return c.json({
      filename,
      bytes,
      validJson: true,
      validEnvelope: true,
      checksumValid,
      scope: envelope.scope,
      userId: envelope.userId,
      cloudTimestamp: envelope.cloudTimestamp,
      checksumSha256: envelope.checksumSha256,
      counts: envelope.counts,
      users: envelope.data.users.map((u) => ({
        id: u.id,
        username: u.username,
        email: u.email,
        hasPasswordHash: Boolean(u.passwordHash),
        createdAt: u.createdAt,
      })),
      messages: envelope.data.messages,
      ...(checksumValid ? {} : { error: 'Checksum mismatch: backup file is tampered or corrupted' }),
    });
  });

  app.post('/restore/full', async (c) => {
    const parsed = restoreFullSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: 'Invalid restore payload', details: parsed.error.flatten() }, 400);
    }

    const { filename } = parsed.data;
    if (!assertWindowsAndLinuxSafeFilename(filename)) {
      return c.json({ error: 'Invalid filename: path traversal or unsafe name rejected' }, 400);
    }

    const snapshot = await readAndVerifySnapshot(filename);
    if (snapshot.status === 'not_found') {
      return c.json({ error: 'Backup file not found' }, 404);
    }
    if (snapshot.status === 'invalid_json') {
      return c.json({ error: snapshot.error }, 422);
    }
    if (snapshot.status === 'invalid_envelope') {
      return c.json({ error: snapshot.error, details: snapshot.details }, 422);
    }

    const { envelope, checksumValid } = snapshot;
    if (envelope.scope !== 'full') {
      return c.json({ error: 'Only full-scope snapshots can be used for /restore/full' }, 400);
    }

    if (!checksumValid) {
      return c.json({ error: 'Checksum mismatch: backup file is tampered or corrupted' }, 422);
    }

    if (envelope.data.users.some((u) => !u.passwordHash)) {
      return c.json({ error: 'Full restore requires passwordHash for every user' }, 422);
    }

    let restoredUsers = 0;
    let restoredMessages = 0;

    await opts.db.transaction(async (tx) => {
      if (envelope.data.users.length > 0) {
        const insertedUsers = await tx
          .insert(users)
          .values(
            envelope.data.users.map((u) => ({
              id: u.id,
              username: u.username,
              email: u.email,
              passwordHash: u.passwordHash!,
              createdAt: new Date(u.createdAt),
            })),
          )
          .onConflictDoNothing({ target: users.id })
          .returning({ id: users.id });
        restoredUsers = insertedUsers.length;
      }

      if (envelope.data.messages.length > 0) {
        const insertedMessages = await tx
          .insert(messages)
          .values(
            envelope.data.messages.map((m) => ({
              id: m.id,
              senderId: m.senderId,
              recipientId: m.recipientId,
              body: m.body,
              createdAt: new Date(m.createdAt),
            })),
          )
          .onConflictDoNothing({ target: messages.id })
          .returning({ id: messages.id });
        restoredMessages = insertedMessages.length;
      }

      await tx.execute(
        sql`SELECT setval(pg_get_serial_sequence('users', 'id'), COALESCE((SELECT MAX(id) FROM users), 1), (SELECT MAX(id) IS NOT NULL FROM users))`,
      );
      await tx.execute(
        sql`SELECT setval(pg_get_serial_sequence('messages', 'id'), COALESCE((SELECT MAX(id) FROM messages), 1), (SELECT MAX(id) IS NOT NULL FROM messages))`,
      );
    });

    const [[userCountRow], [messageCountRow]] = await Promise.all([
      opts.db.select({ total: count() }).from(users),
      opts.db.select({ total: count() }).from(messages),
    ]);

    return c.json({
      restoredUsers,
      restoredMessages,
      currentUsersCount: Number(userCountRow?.total ?? 0),
      currentMessagesCount: Number(messageCountRow?.total ?? 0),
    });
  });

  return app;
}
