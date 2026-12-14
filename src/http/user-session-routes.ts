import { createHash } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { UserAuthResolver } from '../auth/user-auth-resolver.js';
import {
  readUserSessionCookie,
  serializeClearedUserSessionCookie,
  sha256UserSessionToken,
} from '../auth/session-cookie.js';
import type { UserSessionRepository } from '../user-sessions/repository.js';
import type { PollService } from '../polls/service.js';
import { PollError, PollValidationError } from '../polls/errors.js';
import type { AbuseAuditEventRepository } from '../abuse/audit.js';
import type { AdminAuth, AdminPrincipal } from './admin-auth.js';
import { AdminRouteError, handleAdminRouteError } from './admin-error.js';
import { readJsonBody, sendJson } from './json.js';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const AUTH_REQUIRED_MESSAGE = 'User authentication is required';
const REASON_CODE_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;

export type UserSessionRouteOptions = {
  userAuthResolver: UserAuthResolver;
  sessionRepository: UserSessionRepository;
  pollService: PollService;
  /** Exact allowed origins for cookie-authenticated mutations. Undefined
   * (local/test wiring) skips the gate; production wiring passes the login
   * session allowlist. */
  allowedOrigins?: ReadonlySet<string>;
  abuseAudit?: AbuseAuditEventRepository | null;
  adminAuth?: AdminAuth | null;
  now?: () => Date;
};

type DeleteAccountBody = {
  confirm?: unknown;
};

type AdminRevokeBody = {
  reason_code?: unknown;
};

export function createUserSessionRouteHandlers(options: UserSessionRouteOptions) {
  const now = options.now ?? (() => new Date());
  const repository = options.sessionRepository;

  async function requireUserId(req: IncomingMessage): Promise<string> {
    const auth = await options.userAuthResolver.resolveUserAuth(req);
    if (auth === null) {
      throw new PollError('AUTH_REQUIRED', AUTH_REQUIRED_MESSAGE, 401);
    }
    return auth.user_id;
  }

  async function currentSessionId(
    req: IncomingMessage,
    userId: string,
  ): Promise<string | null> {
    const rawToken = readUserSessionCookie(req);
    if (rawToken === null) {
      return null;
    }
    const session = await repository.findSessionByDigest(
      sha256UserSessionToken(rawToken),
    );
    if (!session || session.user_id !== userId) {
      return null;
    }
    return session.session_id;
  }

  function assertMutationOrigin(req: IncomingMessage): void {
    if (options.allowedOrigins === undefined) {
      return;
    }
    const raw = req.headers.origin;
    if (raw === undefined || Array.isArray(raw) || !options.allowedOrigins.has(raw)) {
      throw new PollError('ORIGIN_NOT_ALLOWED', 'Origin is not allowed', 403);
    }
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      throw new PollError('ORIGIN_NOT_ALLOWED', 'Origin is not allowed', 403);
    }
    if (url.origin !== raw || (url.protocol !== 'http:' && url.protocol !== 'https:')) {
      throw new PollError('ORIGIN_NOT_ALLOWED', 'Origin is not allowed', 403);
    }
  }

  return {
    async handleGetMySessions(req: IncomingMessage, res: ServerResponse): Promise<void> {
      res.setHeader('Cache-Control', 'private, no-store');
      try {
        const userId = await requireUserId(req);
        const at = now();
        const [currentId, sessions] = await Promise.all([
          currentSessionId(req, userId),
          repository.listActiveSessionsByUser(userId, at),
        ]);
        sendJson(res, 200, {
          sessions: sessions.map((session) => ({
            session_id: session.session_id,
            created_at: session.created_at.toISOString(),
            expires_at: session.expires_at.toISOString(),
            last_used_at: session.last_used_at?.toISOString() ?? null,
            current: session.session_id === currentId,
          })),
        });
      } catch (err) {
        handleAccountRouteError(res, err);
      }
    },

    async handleDeleteMySession(
      req: IncomingMessage,
      res: ServerResponse,
      sessionId: string,
    ): Promise<void> {
      res.setHeader('Cache-Control', 'private, no-store');
      try {
        assertMutationOrigin(req);
        const userId = await requireUserId(req);
        if (!UUID_PATTERN.test(sessionId)) {
          throw sessionNotFound();
        }
        const currentId = await currentSessionId(req, userId);
        const revoked = await repository.revokeSessionForUser(sessionId, userId, now());
        if (!revoked) {
          throw sessionNotFound();
        }
        if (sessionId === currentId) {
          res.setHeader('Set-Cookie', serializeClearedUserSessionCookie());
        }
        sendJson(res, 200, { revoked: true, session_id: sessionId });
      } catch (err) {
        handleAccountRouteError(res, err);
      }
    },

    async handlePostRevokeOtherSessions(
      req: IncomingMessage,
      res: ServerResponse,
    ): Promise<void> {
      res.setHeader('Cache-Control', 'private, no-store');
      try {
        assertMutationOrigin(req);
        const userId = await requireUserId(req);
        const currentId = await currentSessionId(req, userId);
        const revokedCount = await repository.revokeAllUserSessions(
          userId,
          now(),
          currentId,
        );
        sendJson(res, 200, {
          revoked_count: revokedCount,
          kept_current_session: currentId !== null,
        });
      } catch (err) {
        handleAccountRouteError(res, err);
      }
    },

    async handleGetMyExport(req: IncomingMessage, res: ServerResponse): Promise<void> {
      res.setHeader('Cache-Control', 'private, no-store');
      try {
        const userId = await requireUserId(req);
        const [account, sessions] = await Promise.all([
          options.pollService.getUserAccountExport(userId),
          repository.listActiveSessionsByUser(userId, now()),
        ]);
        // Export contains only the caller's own account/profile fields and
        // session metadata. Vote choices are never stored, so there is no
        // vote/option data to export.
        sendJson(res, 200, {
          account,
          active_sessions: sessions.map((session) => ({
            session_id: session.session_id,
            created_at: session.created_at.toISOString(),
            expires_at: session.expires_at.toISOString(),
            last_used_at: session.last_used_at?.toISOString() ?? null,
          })),
        });
      } catch (err) {
        handleAccountRouteError(res, err);
      }
    },

    async handleDeleteMyAccount(req: IncomingMessage, res: ServerResponse): Promise<void> {
      res.setHeader('Cache-Control', 'private, no-store');
      try {
        assertMutationOrigin(req);
        const userId = await requireUserId(req);
        const body = await readJsonBody<DeleteAccountBody>(req);
        if (
          typeof body !== 'object' ||
          body === null ||
          (body as DeleteAccountBody).confirm !== true
        ) {
          throw new PollValidationError(
            'Account deletion requires { "confirm": true }',
          );
        }
        // Anonymize first: status flips to suspended, which immediately
        // invalidates cookie sessions even before revocation. The row is
        // kept (display name replaced, profile fields nulled) because
        // polls, vote tokens, jury and governance rows reference it;
        // long-term admin audit retention also depends on it.
        const result = await options.pollService.deleteUserAccount(userId);
        const revokedCount = await repository.revokeAllUserSessions(userId, now(), null);
        res.setHeader('Set-Cookie', serializeClearedUserSessionCookie());
        sendJson(res, 200, {
          deleted: result.deleted,
          anonymized: result.anonymized,
          user_id: result.user_id,
          revoked_sessions: revokedCount,
        });
      } catch (err) {
        handleAccountRouteError(res, err);
      }
    },

    async handlePostAdminRevokeUserSessions(
      req: IncomingMessage,
      res: ServerResponse,
      targetUserId: string,
      principal: AdminPrincipal,
    ): Promise<void> {
      try {
        if (!options.adminAuth) {
          throw new AdminRouteError('NOT_FOUND', 'Not found', 404);
        }
        const adminUserId = options.adminAuth.requirePermission(principal, 'user:write');
        if (!UUID_PATTERN.test(targetUserId)) {
          throw new AdminRouteError('INVALID_USER_ID', 'Invalid user id', 400);
        }
        const body = await readJsonBody<AdminRevokeBody>(req);
        const reasonCode = (body as AdminRevokeBody)?.reason_code;
        if (typeof reasonCode !== 'string' || !REASON_CODE_PATTERN.test(reasonCode)) {
          throw new AdminRouteError(
            'INVALID_REASON_CODE',
            'reason_code is required',
            400,
          );
        }
        const revokedCount = await repository.revokeAllUserSessions(
          targetUserId,
          now(),
          null,
        );
        if (options.abuseAudit) {
          await options.abuseAudit.recordEvent({
            eventType: 'admin_user_sessions_revoked',
            targetType: 'user',
            targetId: targetUserId,
            actorUserIdHash: createHash('sha256').update(adminUserId, 'utf8').digest('hex'),
            severity: 'critical',
            metadata: {
              revoked_count: revokedCount,
              reason_code: reasonCode,
            },
          });
        }
        sendJson(res, 200, { user_id: targetUserId, revoked_count: revokedCount });
      } catch (err) {
        handleAdminRouteError(res, err);
      }
    },
  };
}

function sessionNotFound(): PollError {
  return new PollError('SESSION_NOT_FOUND', 'Session not found', 404);
}

function handleAccountRouteError(res: ServerResponse, err: unknown): void {
  if (err instanceof PollError) {
    sendJson(res, err.statusCode, { error: err.code, message: err.message });
    return;
  }
  if (err instanceof SyntaxError) {
    sendJson(res, 400, { error: 'INVALID_JSON', message: 'Invalid JSON body' });
    return;
  }
  sendJson(res, 500, { error: 'INTERNAL_ERROR', message: 'Internal server error' });
}
