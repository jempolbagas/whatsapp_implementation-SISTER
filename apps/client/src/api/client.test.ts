import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  computeTickedClock,
  formatOffset,
  formatSkewChip,
  resolveEffectiveClockSkewMs,
  updateClockAnchorFromCloudTime,
} from '../lib/format.ts';
import { ApiError, createApiClient } from './client.ts';

describe('client api & formatters', () => {
  it('getHealth parses 200 and 503 health payloads and throws status 0 on network failure', async () => {
    const okPayload = {
      nodeName: 'laptop-bagas',
      localSystemTime: '2026-11-30T09:42:10.000Z',
      rawSystemTime: '2026-11-30T09:42:10.000Z',
      clockSkewMs: 0,
      cloudDbTime: '2026-11-30T09:42:10.000Z',
      dbReachable: true,
    };

    const client200 = createApiClient({
      baseUrl: 'http://localhost:3001',
      fetchImpl: async () =>
        new Response(JSON.stringify(okPayload), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
    });
    const res200 = await client200.getHealth();
    assert.equal(res200.dbReachable, true);
    assert.equal(res200.nodeName, 'laptop-bagas');

    const errPayload = { ...okPayload, cloudDbTime: null, dbReachable: false };
    const client503 = createApiClient({
      baseUrl: 'http://localhost:3001',
      fetchImpl: async () =>
        new Response(JSON.stringify(errPayload), {
          status: 503,
          headers: { 'content-type': 'application/json' },
        }),
    });
    const res503 = await client503.getHealth();
    assert.equal(res503.dbReachable, false);
    assert.equal(res503.cloudDbTime, null);

    const clientNetErr = createApiClient({
      baseUrl: 'http://localhost:3001',
      fetchImpl: async () => {
        throw new TypeError('fetch failed');
      },
    });
    await assert.rejects(
      () => clientNetErr.getHealth(),
      (err: unknown) => err instanceof ApiError && err.status === 0 && err.code === 'NETWORK_ERROR',
    );
  });

  it('login posts identifier and password and throws ApiError(401) on invalid credentials', async () => {
    let seenUrl = '';
    let seenBody = '';
    const client = createApiClient({
      baseUrl: 'http://localhost:3001/',
      fetchImpl: async (url, init) => {
        seenUrl = String(url);
        seenBody = String(init?.body ?? '');
        return new Response(
          JSON.stringify({
            token: 'jwt-token',
            user: {
              id: 1,
              username: 'bagas',
              email: 'bagas@student.uns.ac.id',
              createdAt: '2026-11-30T09:00:00.000Z',
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      },
    });

    const session = await client.login('bagas', 'SisterDemo2026!');
    assert.equal(seenUrl, 'http://localhost:3001/auth/login');
    assert.deepEqual(JSON.parse(seenBody), { identifier: 'bagas', password: 'SisterDemo2026!' });
    assert.equal(session.token, 'jwt-token');
    assert.equal(session.user.username, 'bagas');

    const failClient = createApiClient({
      baseUrl: 'http://localhost:3001',
      fetchImpl: async () =>
        new Response(JSON.stringify({ error: 'Invalid username/email or password' }), {
          status: 401,
          headers: { 'content-type': 'application/json' },
        }),
    });
    await assert.rejects(
      () => failClient.login('bagas', 'wrong'),
      (err: unknown) => err instanceof ApiError && err.status === 401,
    );
  });

  it('sendMessage sends Bearer token and strictly { recipientId, body }, preserving 401 USER_NOT_FOUND', async () => {
    let authHeader = '';
    let payload: Record<string, unknown> = {};
    const client = createApiClient({
      baseUrl: 'http://localhost:3001',
      fetchImpl: async (_url, init) => {
        const headers = new Headers(init?.headers);
        authHeader = headers.get('Authorization') ?? '';
        payload = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        return new Response(
          JSON.stringify({
            message: {
              id: 10,
              senderId: 1,
              recipientId: 2,
              body: 'Hello',
              createdAt: '2026-11-30T09:45:00.000Z',
            },
          }),
          { status: 201, headers: { 'content-type': 'application/json' } },
        );
      },
    });

    await client.sendMessage('tok-123', 2, 'Hello');
    assert.equal(authHeader, 'Bearer tok-123');
    assert.deepEqual(Object.keys(payload).sort(), ['body', 'recipientId']);
    assert.equal('senderId' in payload, false);
    assert.equal('clientTimestamp' in payload, false);

    const wipedClient = createApiClient({
      baseUrl: 'http://localhost:3001',
      fetchImpl: async () =>
        new Response(
          JSON.stringify({ error: 'User record missing', code: 'USER_NOT_FOUND' }),
          { status: 401, headers: { 'content-type': 'application/json' } },
        ),
    });
    await assert.rejects(
      () => wipedClient.sendMessage('tok-123', 2, 'Hello'),
      (err: unknown) =>
        err instanceof ApiError && err.status === 401 && err.code === 'USER_NOT_FOUND',
    );
  });

  it('getUsers sends Bearer token to /users and returns peer directory without email', async () => {
    let seenUrl = '';
    let authHeader = '';
    const client = createApiClient({
      baseUrl: 'http://localhost:3001',
      fetchImpl: async (url, init) => {
        seenUrl = String(url);
        authHeader = new Headers(init?.headers).get('Authorization') ?? '';
        return new Response(
          JSON.stringify({
            users: [
              { id: 1, username: 'bagas' },
              { id: 2, username: 'yasmin' },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      },
    });

    const result = await client.getUsers('tok-123');
    assert.equal(seenUrl, 'http://localhost:3001/users');
    assert.equal(authHeader, 'Bearer tok-123');
    assert.deepEqual(result, {
      users: [
        { id: 1, username: 'bagas' },
        { id: 2, username: 'yasmin' },
      ],
    });
    assert.equal(result.users.every((u) => !('email' in u)), true);
  });

  it('requestUserBackup posts {} with Bearer token, returns { request, alreadyPending }, and preserves 502 BACKUP_UNREACHABLE', async () => {
    let seenUrl = '';
    let seenMethod = '';
    let authHeader = '';
    let seenBody = '';
    const pendingRequest = {
      id: 7,
      userId: 1,
      username: 'bagas',
      status: 'pending' as const,
      decisionReason: null,
      createdAt: '2026-11-30T10:00:00.000Z',
      decidedAt: null,
      snapshot: null,
    };

    const okClient = createApiClient({
      baseUrl: 'http://localhost:3001',
      fetchImpl: async (url, init) => {
        seenUrl = String(url);
        seenMethod = init?.method ?? '';
        authHeader = new Headers(init?.headers).get('Authorization') ?? '';
        seenBody = String(init?.body ?? '');
        return new Response(
          JSON.stringify({ request: pendingRequest, alreadyPending: false }),
          { status: 202, headers: { 'content-type': 'application/json' } },
        );
      },
    });
    const res = await okClient.requestUserBackup('tok-123');
    assert.equal(seenUrl, 'http://localhost:3001/backups/request');
    assert.equal(seenMethod, 'POST');
    assert.equal(authHeader, 'Bearer tok-123');
    assert.deepEqual(JSON.parse(seenBody), {});
    assert.deepEqual(res, { request: pendingRequest, alreadyPending: false });

    const failClient = createApiClient({
      baseUrl: 'http://localhost:3001',
      fetchImpl: async () =>
        new Response(
          JSON.stringify({ error: 'Backup storage node unreachable', code: 'BACKUP_UNREACHABLE' }),
          { status: 502, headers: { 'content-type': 'application/json' } },
        ),
    });
    await assert.rejects(
      () => failClient.requestUserBackup('tok-123'),
      (err: unknown) =>
        err instanceof ApiError && err.status === 502 && err.code === 'BACKUP_UNREACHABLE',
    );
  });

  it('getLatestBackupRequest handles pending, approved with snapshot, rejected with reason, null, and 401', async () => {
    const pendingItem = {
      id: 11,
      userId: 1,
      status: 'pending' as const,
      decisionReason: null,
      createdAt: '2026-11-30T10:00:00.000Z',
      decidedAt: null,
      snapshot: null,
    };
    const approvedItem = {
      id: 11,
      userId: 1,
      status: 'approved' as const,
      decisionReason: null,
      createdAt: '2026-11-30T10:00:00.000Z',
      decidedAt: '2026-11-30T10:01:00.000Z',
      snapshot: {
        filename: 'user-1-20261130.json',
        checksumSha256: 'abcdef0123456789abcdef0123456789',
        cloudTimestamp: '2026-11-30T10:01:00.000Z',
        counts: { users: 1, messages: 12 },
        bytes: 2048,
      },
    };
    const rejectedItem = {
      id: 12,
      userId: 1,
      status: 'rejected' as const,
      decisionReason: 'Storage maintenance window',
      createdAt: '2026-11-30T10:05:00.000Z',
      decidedAt: '2026-11-30T10:06:00.000Z',
      snapshot: null,
    };

    const cases = [
      { request: pendingItem },
      { request: approvedItem },
      { request: rejectedItem },
      { request: null },
    ];

    for (const payload of cases) {
      let seenUrl = '';
      let authHeader = '';
      const client = createApiClient({
        baseUrl: 'http://localhost:3001',
        fetchImpl: async (url, init) => {
          seenUrl = String(url);
          authHeader = new Headers(init?.headers).get('Authorization') ?? '';
          return new Response(JSON.stringify(payload), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        },
      });
      const result = await client.getLatestBackupRequest('tok-123');
      assert.equal(seenUrl, 'http://localhost:3001/backups/requests/latest');
      assert.equal(authHeader, 'Bearer tok-123');
      assert.deepEqual(result, payload);
    }

    const unauthClient = createApiClient({
      baseUrl: 'http://localhost:3001',
      fetchImpl: async () =>
        new Response(JSON.stringify({ error: 'Unauthorized' }), {
          status: 401,
          headers: { 'content-type': 'application/json' },
        }),
    });
    await assert.rejects(
      () => unauthClient.getLatestBackupRequest('tok-123'),
      (err: unknown) => err instanceof ApiError && err.status === 401,
    );
  });

  it('requestJson throws INVALID_JSON when a 200 OK response returns non-JSON body', async () => {
    const client = createApiClient({
      baseUrl: 'http://localhost:3001',
      fetchImpl: async () =>
        new Response('<!doctype html><html><body>Vite</body></html>', {
          status: 200,
          headers: { 'content-type': 'text/html' },
        }),
    });
    await assert.rejects(
      () => client.login('bagas', 'SisterDemo2026!'),
      (err: unknown) =>
        err instanceof ApiError && err.status === 200 && err.code === 'INVALID_JSON',
    );
  });

  it('formatOffset, formatSkewChip, and computeTickedClock format sync and skew accurately', () => {
    assert.equal(formatOffset(0), '0 ms (in sync)');
    assert.equal(formatOffset(7_200_000), '+2h 00m 00s (skewed)');
    assert.equal(formatOffset(-10_800_000), '-3h 00m 00s (skewed)');
    assert.equal(formatOffset(450), '+450 ms (skewed)');

    assert.equal(formatSkewChip(0), '');
    assert.equal(formatSkewChip(7_200_000), '(+2h skew)');
    assert.equal(formatSkewChip(-10_800_000), '(-3h skew)');
    assert.equal(formatSkewChip(90_000), '(+2m skew)');
    assert.equal(formatSkewChip(-5_000), '(-5s skew)');

    const anchor = {
      baseCloudMs: 1_000_000,
      baseLocalMs: 8_200_000,
      fetchedAtMs: 500_000,
      clockSkewMs: 7_200_000,
    };
    const ticked = computeTickedClock(anchor, 505_000);
    assert.equal(ticked.cloudNow.getTime(), 1_005_000);
    assert.equal(ticked.localNow.getTime(), 8_205_000);
  });

  it('resolveEffectiveClockSkewMs prioritizes declared skew, filters Neon RTT, and surfaces real OS skew', () => {
    assert.equal(
      resolveEffectiveClockSkewMs(
        7_200_000,
        '2026-11-30T09:42:10.000Z',
        '2026-11-30T09:42:10.500Z',
      ),
      7_200_000,
    );
    assert.equal(
      resolveEffectiveClockSkewMs(0, '2026-11-30T09:42:10.000Z', '2026-11-30T09:42:10.650Z'),
      0,
    );
    assert.equal(
      resolveEffectiveClockSkewMs(0, '2026-11-30T09:42:15.000Z', '2026-11-30T09:42:10.000Z'),
      5_000,
    );
    assert.equal(resolveEffectiveClockSkewMs(0, 'not-a-date', '2026-11-30T09:42:10.000Z'), 0);
  });

  it('updateClockAnchorFromCloudTime avoids double-counting real OS skew and handles initial/invalid inputs', () => {
    const cloudIso = '2026-11-30T10:00:00.000Z';
    const cloudMs = Date.parse(cloudIso);
    const skewMs = 7_200_000;
    const skewedNowMs = cloudMs + skewMs;

    const prev = {
      baseCloudMs: cloudMs - 60_000,
      baseLocalMs: cloudMs - 60_000 + skewMs,
      fetchedAtMs: skewedNowMs - 60_000,
      clockSkewMs: skewMs,
    };

    const updated = updateClockAnchorFromCloudTime(prev, cloudIso, skewedNowMs);
    assert.deepEqual(updated, {
      baseCloudMs: cloudMs,
      baseLocalMs: cloudMs + skewMs,
      fetchedAtMs: skewedNowMs,
      clockSkewMs: skewMs,
    });

    const initial = updateClockAnchorFromCloudTime(null, cloudIso, skewedNowMs);
    assert.deepEqual(initial, {
      baseCloudMs: cloudMs,
      baseLocalMs: skewedNowMs,
      fetchedAtMs: skewedNowMs,
      clockSkewMs: skewMs,
    });

    assert.equal(updateClockAnchorFromCloudTime(prev, 'not-a-date', skewedNowMs), prev);
    assert.equal(updateClockAnchorFromCloudTime(null, 'not-a-date', skewedNowMs), null);
  });
});
