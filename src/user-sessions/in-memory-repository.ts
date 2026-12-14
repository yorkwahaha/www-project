import type {
  UserSessionLookupRow,
  UserSessionRepository,
  UserSessionRow,
  UserSessionUserRow,
} from './repository.js';

export type InMemoryUserSessionRepository = UserSessionRepository & {
  readonly sessions: Map<string, UserSessionRow>;
  seedUser(userId: string, status?: string): void;
  setUserStatus(userId: string, status: string): void;
};

export function createInMemoryUserSessionRepository(): InMemoryUserSessionRepository {
  const users = new Map<string, UserSessionUserRow>();
  const sessions = new Map<string, UserSessionRow>();

  return {
    sessions,

    seedUser(userId, status = 'active') {
      users.set(userId, { id: userId, status });
    },

    setUserStatus(userId, status) {
      const user = users.get(userId);
      if (user) {
        user.status = status;
      }
    },

    async findUserById(userId) {
      return users.get(userId) ?? null;
    },

    async insertSession(row) {
      sessions.set(row.token_sha256.toString('hex'), { ...row });
    },

    async findSessionByDigest(
      tokenSha256,
    ): Promise<UserSessionLookupRow | null> {
      const session = sessions.get(tokenSha256.toString('hex'));
      if (!session) {
        return null;
      }
      const user = users.get(session.user_id);
      if (!user) {
        return null;
      }
      return { ...session, user_status: user.status };
    },

    async markSessionUsed(sessionId, lastUsedAt) {
      const session = findSessionById(sessions, sessionId);
      if (
        !session ||
        session.revoked_at !== null ||
        session.expires_at.getTime() <= lastUsedAt.getTime()
      ) {
        return false;
      }
      session.last_used_at = lastUsedAt;
      return true;
    },

    async revokeSession(sessionId, revokedAt) {
      const session = findSessionById(sessions, sessionId);
      if (!session || session.revoked_at !== null) {
        return false;
      }
      session.revoked_at = revokedAt;
      return true;
    },

    async listActiveSessionsByUser(userId, now, limit = 20) {
      const boundedLimit = Math.min(Math.max(Math.floor(limit) || 20, 1), 100);
      return [...sessions.values()]
        .filter(
          (session) =>
            session.user_id === userId &&
            session.revoked_at === null &&
            session.expires_at.getTime() > now.getTime(),
        )
        .sort((a, b) => b.created_at.getTime() - a.created_at.getTime())
        .slice(0, boundedLimit)
        .map((session) => ({
          session_id: session.session_id,
          user_id: session.user_id,
          created_at: session.created_at,
          expires_at: session.expires_at,
          last_used_at: session.last_used_at,
        }));
    },

    async revokeSessionForUser(sessionId, userId, revokedAt) {
      const session = findSessionById(sessions, sessionId);
      if (!session || session.user_id !== userId || session.revoked_at !== null) {
        return false;
      }
      session.revoked_at = revokedAt;
      return true;
    },

    async revokeAllUserSessions(userId, revokedAt, exceptSessionId = null) {
      let count = 0;
      for (const session of sessions.values()) {
        if (
          session.user_id === userId &&
          session.revoked_at === null &&
          session.session_id !== exceptSessionId
        ) {
          session.revoked_at = revokedAt;
          count += 1;
        }
      }
      return count;
    },
  };
}

function findSessionById(
  sessions: Map<string, UserSessionRow>,
  sessionId: string,
): UserSessionRow | null {
  for (const session of sessions.values()) {
    if (session.session_id === sessionId) {
      return session;
    }
  }
  return null;
}
