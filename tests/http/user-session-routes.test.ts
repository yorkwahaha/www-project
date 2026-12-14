import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  sha256UserSessionToken,
} from '../../src/auth/session-cookie.js';
import { createUserAuthResolver } from '../../src/auth/user-auth-resolver.js';
import { createHttpServer } from '../../src/http/server.js';
import type { AbuseAuditEventRepository } from '../../src/abuse/audit.js';
import { createInMemoryPollRepository } from '../../src/polls/in-memory-repository.js';
import { ANONYMIZED_USER_DISPLAY_NAME } from '../../src/polls/types.js';
import { createPollService } from '../../src/polls/service.js';
import { createInMemoryUserSessionRepository } from '../../src/user-sessions/in-memory-repository.js';
import {
  createTestAdminAuth,
} from '../helpers/admin-auth.js';
import {
  adminAuthHeaders,
  createAdminHttpFixture,
  defaultAdminId,
  readOnlyAdminId,
  withServer,
} from './helpers/admin-http-fixture.js';

const userId = '11111111-1111-4111-8111-111111111111';
const otherUserId = '22222222-2222-4222-8222-222222222222';
const adminTargetUserId = '77777777-7777-4777-8777-777777777777';

const tokenCurrent = 'a'.repeat(43);
const tokenSecond = 'b'.repeat(43);
const tokenThird = 'c'.repeat(43);
const tokenOtherUser = 'd'.repeat(43);

const sessionCurrent = '33333333-3333-4333-8333-333333333333';
const sessionSecond = '44444444-4444-4444-8444-444444444444';
const sessionThird = '55555555-5555-4555-8555-555555555555';
const sessionOtherUser = '66666666-6666-4666-8666-666666666666';

const FIXED_NOW = new Date('2026-06-06T00:15:00.000Z');
const CREATED_AT = new Date('2026-06-06T00:00:00.000Z');
const EXPIRES_AT = new Date('2030-01-01T00:00:00.000Z');

type SessionSeed = { sessionId: string; rawToken: string; ownerId: string };

async function seedSession(
  repository: ReturnType<typeof createInMemoryUserSessionRepository>,
  { sessionId, rawToken, ownerId }: SessionSeed,
): Promise<void> {
  repository.seedUser(ownerId);
  await repository.insertSession({
    session_id: sessionId,
    token_sha256: sha256UserSessionToken(rawToken),
    user_id: ownerId,
    created_at: CREATED_AT,
    expires_at: EXPIRES_AT,
    revoked_at: null,
    last_used_at: null,
  });
}

function cookieHeader(rawToken: string): Record<string, string> {
  return { Cookie: `www_session=${rawToken}` };
}

async function jsonRequest(
  baseUrl: string,
  path: string,
  init: RequestInit = {},
): Promise<{ status: number; body: Record<string, unknown>; headers: Headers }> {
  const response = await fetch(`${baseUrl}${path}`, init);
  const text = await response.text();
  let body: Record<string, unknown> = {};
  try {
    body = JSON.parse(text) as Record<string, unknown>;
  } catch {
    body = { raw: text };
  }
  return { status: response.status, body, headers: response.headers };
}

function makeResolver(
  sessionRepository: ReturnType<typeof createInMemoryUserSessionRepository>,
) {
  return createUserAuthResolver({
    mode: 'production',
    userSessionRepository: sessionRepository,
    now: () => FIXED_NOW,
  });
}

async function makeSelfServiceServer(extra: {
  allowedOrigins?: ReadonlySet<string>;
} = {}) {
  const pollRepository = createInMemoryPollRepository();
  await pollRepository.ensureUser(userId, 'Session User');
  await pollRepository.ensureUser(otherUserId, 'Other User');
  const sessionRepository = createInMemoryUserSessionRepository();
  await seedSession(sessionRepository, {
    sessionId: sessionCurrent,
    rawToken: tokenCurrent,
    ownerId: userId,
  });
  await seedSession(sessionRepository, {
    sessionId: sessionSecond,
    rawToken: tokenSecond,
    ownerId: userId,
  });
  await seedSession(sessionRepository, {
    sessionId: sessionThird,
    rawToken: tokenThird,
    ownerId: userId,
  });
  await seedSession(sessionRepository, {
    sessionId: sessionOtherUser,
    rawToken: tokenOtherUser,
    ownerId: otherUserId,
  });

  const server = createHttpServer({
    pollService: createPollService(pollRepository),
    userAuthResolver: makeResolver(sessionRepository),
    userSessionRepository: sessionRepository,
    ...(extra.allowedOrigins
      ? {
          loginSession: {
            repository: sessionRepository,
            trustedCredentialVerifier: async () => ({ user_id: userId }),
            config: { allowedOrigins: extra.allowedOrigins },
          },
        }
      : {}),
  });
  return { server, pollRepository, sessionRepository };
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('session center routes', () => {
  it('lists only own active sessions, flags current, and never exposes digests', async () => {
    const { server } = await makeSelfServiceServer();

    await withServer(server, async (baseUrl) => {
      const response = await jsonRequest(baseUrl, '/users/me/sessions', {
        headers: cookieHeader(tokenCurrent),
      });

      expect(response.status).toBe(200);
      const sessions = response.body.sessions as Array<Record<string, unknown>>;
      expect(sessions).toHaveLength(3);
      expect(sessions.find((s) => s.session_id === sessionCurrent)?.current).toBe(true);
      expect(sessions.find((s) => s.session_id === sessionSecond)?.current).toBe(false);
      expect(sessions.some((s) => s.session_id === sessionOtherUser)).toBe(false);
      const serialized = JSON.stringify(response.body);
      expect(serialized).not.toContain(tokenCurrent);
      expect(serialized).not.toContain(
        createHash('sha256').update(tokenCurrent).digest('hex'),
      );
      expect(serialized).not.toContain('token_sha256');
    });
  });

  it('rejects unauthenticated session list requests', async () => {
    const { server } = await makeSelfServiceServer();

    await withServer(server, async (baseUrl) => {
      const response = await jsonRequest(baseUrl, '/users/me/sessions');
      expect(response.status).toBe(401);
      expect(response.body.error).toBe('AUTH_REQUIRED');
    });
  });

  it('does not revoke another user session (404, still active)', async () => {
    const { server, sessionRepository } = await makeSelfServiceServer();

    await withServer(server, async (baseUrl) => {
      const response = await jsonRequest(
        baseUrl,
        `/users/me/sessions/${sessionOtherUser}`,
        { method: 'DELETE', headers: cookieHeader(tokenCurrent) },
      );

      expect(response.status).toBe(404);
      expect(response.body.error).toBe('SESSION_NOT_FOUND');
      const listed = await sessionRepository.listActiveSessionsByUser(
        otherUserId,
        FIXED_NOW,
      );
      expect(listed.map((row) => row.session_id)).toEqual([sessionOtherUser]);
    });
  });

  it('revoke-others keeps the current session and revokes the rest', async () => {
    const { server } = await makeSelfServiceServer();

    await withServer(server, async (baseUrl) => {
      const revoked = await jsonRequest(baseUrl, '/users/me/sessions/revoke-others', {
        method: 'POST',
        headers: cookieHeader(tokenCurrent),
      });
      expect(revoked.status).toBe(200);
      expect(revoked.body).toMatchObject({ revoked_count: 2, kept_current_session: true });

      const currentStillWorks = await jsonRequest(baseUrl, '/users/me', {
        headers: cookieHeader(tokenCurrent),
      });
      expect(currentStillWorks.status).toBe(200);

      const secondGone = await jsonRequest(baseUrl, '/users/me', {
        headers: cookieHeader(tokenSecond),
      });
      expect(secondGone.status).toBe(401);
    });
  });

  it('enforces the Origin allowlist for cookie mutations when configured', async () => {
    const { server } = await makeSelfServiceServer({
      allowedOrigins: new Set(['https://example.org']),
    });

    await withServer(server, async (baseUrl) => {
      const noOrigin = await jsonRequest(
        baseUrl,
        `/users/me/sessions/${sessionSecond}`,
        { method: 'DELETE', headers: cookieHeader(tokenCurrent) },
      );
      expect(noOrigin.status).toBe(403);
      expect(noOrigin.body.error).toBe('ORIGIN_NOT_ALLOWED');

      const wrongOrigin = await jsonRequest(
        baseUrl,
        `/users/me/sessions/${sessionSecond}`,
        {
          method: 'DELETE',
          headers: { ...cookieHeader(tokenCurrent), Origin: 'https://evil.example' },
        },
      );
      expect(wrongOrigin.status).toBe(403);

      const allowed = await jsonRequest(
        baseUrl,
        `/users/me/sessions/${sessionSecond}`,
        {
          method: 'DELETE',
          headers: { ...cookieHeader(tokenCurrent), Origin: 'https://example.org' },
        },
      );
      expect(allowed.status).toBe(200);
    });
  });
});

describe('account export and deletion routes', () => {
  it('exports own account/profile/session metadata without vote or digest data', async () => {
    const { server, pollRepository } = await makeSelfServiceServer();
    await pollRepository.updateUserProfile(userId, {
      birth_year_month: new Date(Date.UTC(1990, 0, 1)),
      residential_region: 'TW-TPE',
    });

    await withServer(server, async (baseUrl) => {
      const response = await jsonRequest(baseUrl, '/users/me/export', {
        headers: cookieHeader(tokenCurrent),
      });

      expect(response.status).toBe(200);
      const account = response.body.account as Record<string, unknown>;
      expect(account).toMatchObject({
        user_id: userId,
        display_name: 'Session User',
        status: 'active',
      });
      expect(account.profile).toMatchObject({
        birth_year_month: '1990-01',
        residential_region: 'TW-TPE',
      });
      expect(response.body.active_sessions).toHaveLength(3);
      const serialized = JSON.stringify(response.body);
      expect(serialized).not.toContain('option_id');
      expect(serialized).not.toContain('token_sha256');
      expect(serialized).not.toContain(tokenCurrent);
    });
  });

  it('requires explicit confirmation, then anonymizes, suspends, and revokes all sessions', async () => {
    const { server, pollRepository } = await makeSelfServiceServer();
    await pollRepository.updateUserProfile(userId, {
      birth_year_month: new Date(Date.UTC(1990, 0, 1)),
      residential_region: 'TW-TPE',
    });

    await withServer(server, async (baseUrl) => {
      const unconfirmed = await jsonRequest(baseUrl, '/users/me', {
        method: 'DELETE',
        headers: { ...cookieHeader(tokenCurrent), 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      expect(unconfirmed.status).toBe(400);

      const deleted = await jsonRequest(baseUrl, '/users/me', {
        method: 'DELETE',
        headers: { ...cookieHeader(tokenCurrent), 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: true }),
      });
      expect(deleted.status).toBe(200);
      expect(deleted.body).toMatchObject({
        deleted: true,
        anonymized: true,
        user_id: userId,
        revoked_sessions: 3,
      });
      expect(deleted.headers.get('set-cookie') ?? '').toContain('www_session=');

      const row = await pollRepository.findUserById(userId);
      expect(row?.display_name).toBe(ANONYMIZED_USER_DISPLAY_NAME);
      expect(row?.status).toBe('suspended');
      expect(row?.birth_year_month).toBeNull();
      expect(row?.residential_region).toBeNull();
      expect(row?.trust_level).toBe('low');

      const after = await jsonRequest(baseUrl, '/users/me', {
        headers: cookieHeader(tokenCurrent),
      });
      expect(after.status).toBe(401);
    });
  });
});

describe('admin dynamic session revocation', () => {
  async function makeAdminServer() {
    const fixture = createAdminHttpFixture();
    const sessionRepository = createInMemoryUserSessionRepository();
    await seedSession(sessionRepository, {
      sessionId: sessionCurrent,
      rawToken: tokenCurrent,
      ownerId: adminTargetUserId,
    });
    await seedSession(sessionRepository, {
      sessionId: sessionSecond,
      rawToken: tokenSecond,
      ownerId: adminTargetUserId,
    });
    const recordEvent = vi.fn(
      async (_input: Parameters<AbuseAuditEventRepository['recordEvent']>[0]) => {},
    );
    const abuseAudit: AbuseAuditEventRepository = { recordEvent };
    const adminAuth = createTestAdminAuth([
      {
        adminId: defaultAdminId,
        permissions: ['correction:read', 'correction:write', 'user:write'],
      },
      { adminId: readOnlyAdminId, permissions: ['correction:read'] },
    ]);
    const server = createHttpServer({
      pollService: fixture.pollService,
      adminCorrection: fixture.adminCorrection,
      adminAuth,
      abuseAudit,
      userAuthResolver: makeResolver(sessionRepository),
      userSessionRepository: sessionRepository,
    });
    return { server, sessionRepository, recordEvent };
  }

  it('revokes all target sessions with user:write and writes an audit event', async () => {
    const { server, recordEvent } = await makeAdminServer();

    await withServer(server, async (baseUrl) => {
      const response = await jsonRequest(
        baseUrl,
        `/admin/users/${adminTargetUserId}/revoke-sessions`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...adminAuthHeaders(defaultAdminId),
          },
          body: JSON.stringify({ reason_code: 'credential_compromised' }),
        },
      );

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        user_id: adminTargetUserId,
        revoked_count: 2,
      });
      expect(recordEvent).toHaveBeenCalledTimes(1);
      const event = recordEvent.mock.calls[0]![0];
      expect(event.eventType).toBe('admin_user_sessions_revoked');
      expect(event.targetType).toBe('user');
      expect(event.targetId).toBe(adminTargetUserId);
      expect(event.actorUserIdHash).toBe(
        createHash('sha256').update(defaultAdminId).digest('hex'),
      );
      expect(event.metadata).toMatchObject({
        revoked_count: 2,
        reason_code: 'credential_compromised',
      });
      expect(JSON.stringify(event)).not.toContain('option_id');
    });
  });

  it('rejects admins without user:write and requests without a valid reason_code', async () => {
    const { server, sessionRepository } = await makeAdminServer();

    await withServer(server, async (baseUrl) => {
      const forbidden = await jsonRequest(
        baseUrl,
        `/admin/users/${adminTargetUserId}/revoke-sessions`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...adminAuthHeaders(readOnlyAdminId),
          },
          body: JSON.stringify({ reason_code: 'credential_compromised' }),
        },
      );
      expect(forbidden.status).toBe(403);

      const badReason = await jsonRequest(
        baseUrl,
        `/admin/users/${adminTargetUserId}/revoke-sessions`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...adminAuthHeaders(defaultAdminId),
          },
          body: JSON.stringify({ reason_code: 'Not A Code!' }),
        },
      );
      expect(badReason.status).toBe(400);

      const listed = await sessionRepository.listActiveSessionsByUser(
        adminTargetUserId,
        FIXED_NOW,
      );
      expect(listed).toHaveLength(2);
    });
  });
});

describe('production resolver guard', () => {
  it('throws at startup when APP_ENV=production and no resolver is supplied', () => {
    vi.stubEnv('APP_ENV', 'production');
    expect(() =>
      createHttpServer({
        pollService: createPollService(createInMemoryPollRepository()),
      }),
    ).toThrow(/userAuthResolver is required/);
  });
});
