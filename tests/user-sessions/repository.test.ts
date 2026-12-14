import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createInMemoryUserSessionRepository } from '../../src/user-sessions/in-memory-repository.js';
import type { UserSessionRow } from '../../src/user-sessions/repository.js';

const userId = '11111111-1111-4111-8111-111111111111';
const sessionId = '22222222-2222-4222-8222-222222222222';
const rawToken = 'production-session-token';
const tokenSha256 = createHash('sha256').update(rawToken).digest();
const createdAt = new Date('2026-06-06T00:00:00.000Z');
const expiresAt = new Date('2026-06-07T00:00:00.000Z');

function sessionRow(overrides: Partial<UserSessionRow> = {}): UserSessionRow {
  return {
    session_id: sessionId,
    token_sha256: tokenSha256,
    user_id: userId,
    created_at: createdAt,
    expires_at: expiresAt,
    revoked_at: null,
    last_used_at: null,
    ...overrides,
  };
}

describe('production user session repository foundation', () => {
  it('stores and looks up only hashed token session lifecycle data', async () => {
    const repository = createInMemoryUserSessionRepository();
    repository.seedUser(userId);

    await repository.insertSession(sessionRow());

    const stored = [...repository.sessions.values()][0]!;
    expect(stored.token_sha256.toString('utf8')).not.toContain(rawToken);
    expect(stored).not.toHaveProperty('poll_id');
    expect(stored).not.toHaveProperty('option_id');
    expect(stored).not.toHaveProperty('request_id');

    const found = await repository.findSessionByDigest(tokenSha256);
    expect(found).toMatchObject({
      session_id: sessionId,
      user_id: userId,
      user_status: 'active',
      revoked_at: null,
      last_used_at: null,
    });
  });

  it('marks active sessions as used without refreshing expiry', async () => {
    const repository = createInMemoryUserSessionRepository();
    repository.seedUser(userId);
    await repository.insertSession(sessionRow());

    const lastUsedAt = new Date('2026-06-06T12:00:00.000Z');
    await expect(repository.markSessionUsed(sessionId, lastUsedAt)).resolves.toBe(
      true,
    );

    const found = await repository.findSessionByDigest(tokenSha256);
    expect(found?.last_used_at).toEqual(lastUsedAt);
    expect(found?.expires_at).toEqual(expiresAt);
  });

  it('does not mark revoked or expired sessions as used', async () => {
    const repository = createInMemoryUserSessionRepository();
    repository.seedUser(userId);
    await repository.insertSession(
      sessionRow({ revoked_at: new Date('2026-06-06T01:00:00.000Z') }),
    );

    await expect(
      repository.markSessionUsed(sessionId, new Date('2026-06-06T12:00:00.000Z')),
    ).resolves.toBe(false);

    const otherSessionId = '33333333-3333-4333-8333-333333333333';
    const otherDigest = Buffer.alloc(32, 3);
    await repository.insertSession(
      sessionRow({
        session_id: otherSessionId,
        token_sha256: otherDigest,
        revoked_at: null,
      }),
    );

    await expect(repository.markSessionUsed(otherSessionId, expiresAt)).resolves.toBe(
      false,
    );
  });

  it('revokes a session once by session id', async () => {
    const repository = createInMemoryUserSessionRepository();
    repository.seedUser(userId);
    await repository.insertSession(sessionRow());

    const revokedAt = new Date('2026-06-06T13:00:00.000Z');
    await expect(repository.revokeSession(sessionId, revokedAt)).resolves.toBe(
      true,
    );
    await expect(repository.revokeSession(sessionId, revokedAt)).resolves.toBe(
      false,
    );

    const found = await repository.findSessionByDigest(tokenSha256);
    expect(found?.revoked_at).toEqual(revokedAt);
  });

  it('lists only active unexpired sessions for the requested user, without digests', async () => {
    const repository = createInMemoryUserSessionRepository();
    repository.seedUser(userId);
    repository.seedUser('33333333-3333-4333-8333-333333333333');
    const now = new Date('2026-06-06T12:00:00.000Z');
    await repository.insertSession(sessionRow());
    await repository.insertSession(
      sessionRow({
        session_id: '44444444-4444-4444-8444-444444444444',
        token_sha256: Buffer.alloc(32, 4),
        created_at: new Date('2026-06-06T06:00:00.000Z'),
      }),
    );
    await repository.insertSession(
      sessionRow({
        session_id: '55555555-5555-4555-8555-555555555555',
        token_sha256: Buffer.alloc(32, 5),
        revoked_at: new Date('2026-06-06T01:00:00.000Z'),
      }),
    );
    await repository.insertSession(
      sessionRow({
        session_id: '66666666-6666-4666-8666-666666666666',
        token_sha256: Buffer.alloc(32, 6),
        user_id: '33333333-3333-4333-8333-333333333333',
      }),
    );

    const listed = await repository.listActiveSessionsByUser(userId, now);

    expect(listed.map((row) => row.session_id)).toEqual([
      '44444444-4444-4444-8444-444444444444',
      sessionId,
    ]);
    for (const row of listed) {
      expect(row).not.toHaveProperty('token_sha256');
    }
  });

  it('revokes a session only for its owner', async () => {
    const repository = createInMemoryUserSessionRepository();
    repository.seedUser(userId);
    await repository.insertSession(sessionRow());

    const revokedAt = new Date('2026-06-06T13:00:00.000Z');
    await expect(
      repository.revokeSessionForUser(
        sessionId,
        '33333333-3333-4333-8333-333333333333',
        revokedAt,
      ),
    ).resolves.toBe(false);
    await expect(
      repository.revokeSessionForUser(sessionId, userId, revokedAt),
    ).resolves.toBe(true);
  });

  it('revokes all user sessions except an optional kept session', async () => {
    const repository = createInMemoryUserSessionRepository();
    repository.seedUser(userId);
    await repository.insertSession(sessionRow());
    await repository.insertSession(
      sessionRow({
        session_id: '44444444-4444-4444-8444-444444444444',
        token_sha256: Buffer.alloc(32, 4),
      }),
    );

    const revokedAt = new Date('2026-06-06T13:00:00.000Z');
    await expect(
      repository.revokeAllUserSessions(userId, revokedAt, sessionId),
    ).resolves.toBe(1);

    const kept = await repository.listActiveSessionsByUser(userId, revokedAt);
    expect(kept.map((row) => row.session_id)).toEqual([sessionId]);

    await expect(repository.revokeAllUserSessions(userId, revokedAt)).resolves.toBe(1);
    await expect(repository.listActiveSessionsByUser(userId, revokedAt)).resolves.toEqual([]);
  });
});
