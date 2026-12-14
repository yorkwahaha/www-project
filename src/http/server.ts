import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { getHealthStatus } from '../milestone.js';
import type { PollService } from '../polls/service.js';
import type { PublicFeedQuery } from '../polls/types.js';
import type { PublicGovernanceEventService } from '../governance/service.js';
import type { PublicNoticeService } from '../public-notices/service.js';
import { MAX_REQUEST_BODY_BYTES, sendJson } from './json.js';
import type { AbuseAuditEventRepository } from '../abuse/audit.js';
import {
  createHttpRateLimiter,
  type HttpRateLimitBucket,
  type HttpRateLimiter,
  type HttpRateLimitOptions,
} from './rate-limit.js';
import { createAdminRouteHandlers, type AdminCorrectionServices } from './admin-routes.js';
import type { AdminAuth } from './admin-auth.js';
import {
  createCreatorSessionRouteHandlers,
} from './creator-session-routes.js';
import { createCreatorPollRouteHandlers } from './creator-poll-routes.js';
import { handleAdminRouteError } from './admin-error.js';
import { createPollRouteHandlers } from './poll-routes.js';
import { PollError } from '../polls/errors.js';
import { createGovernanceEventRouteHandlers } from './governance-event-routes.js';
import { createPublicNoticeRouteHandlers } from './public-notice-routes.js';
import {
  createDefaultTestUserAuthResolver,
  type UserAuthResolver,
} from '../auth/user-auth-resolver.js';
import { createUserProfileRouteHandlers } from './user-profile-routes.js';
import type { CreatorSessionConfig } from '../creator-sessions/config.js';
import type { CreatorSessionService } from '../creator-sessions/service.js';
import {
  createLoginSessionRouteHandlers,
  type LoginSessionRouteOptions,
} from './login-session-routes.js';
import {
  createRegistrationRouteHandlers,
  type RegistrationRouteOptions,
} from './registration-routes.js';
import { createUserSessionRouteHandlers } from './user-session-routes.js';
import type { UserSessionRepository } from '../user-sessions/repository.js';
import { createRequestMetrics, type RequestMetrics } from '../logging/metrics.js';
import {
  buildRequestLogRecord,
  emitRequestLogRecord,
  toHttpRoutePattern,
} from '../logging/request-log.js';

export type { AdminCorrectionServices } from './admin-routes.js';

const POLL_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Demo slug for public HTML vote/result pages only (not poll APIs). */
const PUBLIC_MVP_DEMO_POLL_SLUG = 'demo';

function isPublicMvpPagePollId(pollId: string): boolean {
  return POLL_ID_PATTERN.test(pollId) || pollId === PUBLIC_MVP_DEMO_POLL_SLUG;
}

export type HttpServerOptions = {
  pollService: PollService;
  submissionsPaused?: boolean;
  userAuthResolver?: UserAuthResolver;
  adminCorrection?: AdminCorrectionServices;
  adminAuth?: AdminAuth;
  publicNoticeService?: PublicNoticeService;
  publicGovernanceEventService?: PublicGovernanceEventService;
  creatorSession?: {
    service: CreatorSessionService;
    config: CreatorSessionConfig;
  };
  loginSession?: LoginSessionRouteOptions;
  registration?: RegistrationRouteOptions;
  rateLimit?: false | HttpRateLimitOptions | HttpRateLimiter;
  abuseAudit?: AbuseAuditEventRepository;
  /** Session-center/account routes. Omitted routes answer 404. */
  userSessionRepository?: UserSessionRepository;
  /** true = stdout JSON lines; function = custom sink; omitted = silent. */
  requestLog?: boolean | ((record: unknown) => void);
  /** Expose GET /metrics process counters when true. */
  metrics?: boolean;
  /**
   * Database readiness. Omitted probes stay unavailable and do not open a pool.
   * Throw or false both become a fixed 503 with no driver detail.
   */
  checkReady?: () => Promise<boolean>;
};

export function createHttpServer(options: HttpServerOptions) {
  if ((options.adminCorrection === undefined) !== (options.adminAuth === undefined)) {
    throw new Error('adminCorrection and adminAuth must be configured together');
  }
  // Fail closed: a production server must never fall back to the test
  // X-User-Id resolver by omission.
  if (
    process.env.APP_ENV?.trim() === 'production' &&
    options.userAuthResolver === undefined
  ) {
    throw new Error('userAuthResolver is required when APP_ENV=production');
  }
  const userAuthResolver =
    options.userAuthResolver ?? createDefaultTestUserAuthResolver();
  const pollRoutes = createPollRouteHandlers(options.pollService, userAuthResolver);
  const userProfileRoutes = createUserProfileRouteHandlers(
    options.pollService,
    userAuthResolver,
  );
  const adminRoutes = options.adminCorrection && options.adminAuth
    ? createAdminRouteHandlers(options.adminCorrection, options.adminAuth)
    : null;
  const publicNoticeRoutes = options.publicNoticeService
    ? createPublicNoticeRouteHandlers(options.publicNoticeService)
    : null;
  const publicGovernanceEventRoutes = options.publicGovernanceEventService
    ? createGovernanceEventRouteHandlers(options.publicGovernanceEventService)
    : null;
  const creatorSessionRoutes = options.creatorSession
    ? createCreatorSessionRouteHandlers(
        options.creatorSession.service,
        options.creatorSession.config,
        userAuthResolver,
      )
    : null;
  const creatorPollRoutes = options.creatorSession
    ? createCreatorPollRouteHandlers(
        options.pollService,
        options.creatorSession.service,
        options.creatorSession.config,
        userAuthResolver,
      )
    : null;
  const loginSessionRoutes = options.loginSession
    ? createLoginSessionRouteHandlers(options.loginSession)
    : null;
  const registrationRoutes = options.registration
    ? createRegistrationRouteHandlers(options.registration)
    : null;
  const userSessionRoutes = options.userSessionRepository
    ? createUserSessionRouteHandlers({
        userAuthResolver,
        sessionRepository: options.userSessionRepository,
        pollService: options.pollService,
        allowedOrigins: options.loginSession?.config.allowedOrigins,
        abuseAudit: options.abuseAudit ?? null,
        adminAuth: options.adminAuth ?? null,
      })
    : null;
  const requestMetrics = createRequestMetrics();
  const requestLogSink: ((record: unknown) => void) | null =
    options.requestLog === true
      ? (record) => process.stdout.write(`${JSON.stringify(record)}\n`)
      : typeof options.requestLog === 'function'
        ? options.requestLog
        : null;
  const requirePublicVoteUserAuth = async (req: IncomingMessage): Promise<string> => {
    const auth = await userAuthResolver.resolveUserAuth(req);
    if (auth === null) {
      throw new PollError('AUTH_REQUIRED', 'User authentication is required', 401);
    }
    return auth.user_id;
  };
  const rateLimiter = options.rateLimit === false
    ? null
    : isHttpRateLimiter(options.rateLimit)
      ? options.rateLimit
      : createHttpRateLimiter(options.rateLimit);

  return createServer(async (req, res) => {
    try {
      const requestUrl = new URL(req.url ?? '/', 'http://localhost');
      const startedAtMs = Date.now();
      const methodLabel = req.method ?? 'GET';
      const routePattern = toHttpRoutePattern(requestUrl.pathname);
      res.on('finish', () => {
        requestMetrics.record(methodLabel, routePattern, res.statusCode);
        if (requestLogSink !== null) {
          try {
            emitRequestLogRecord(
              buildRequestLogRecord({
                method: methodLabel,
                routePattern,
                statusCode: res.statusCode,
                durationMs: Date.now() - startedAtMs,
              }),
              (line) => {
                if (typeof options.requestLog === 'function') {
                  options.requestLog(JSON.parse(line) as unknown);
                } else {
                  process.stdout.write(`${line}\n`);
                }
              },
            );
          } catch {
            // Logging must never affect request handling.
          }
        }
      });
      if (options.submissionsPaused) {
        const votePage = req.method === 'GET' && /^\/vote\/[^/]+$/.test(requestUrl.pathname);
        const submission = req.method === 'POST' &&
          /^\/polls\/[^/]+\/(?:vote|vote-by-index|reference-answer)$/.test(requestUrl.pathname);
        if (votePage || submission) {
          const message = '本次驗收暫停投票與參考回答。';
          res.setHeader('Cache-Control', 'no-store');
          if (votePage) {
            res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
            res.end(message);
          } else {
            sendJson(res, 503, { error: 'SUBMISSIONS_PAUSED', message });
          }
          return;
        }
      }
      const declaredLength = Number(req.headers['content-length']);
      if (Number.isFinite(declaredLength) && declaredLength > MAX_REQUEST_BODY_BYTES) {
        sendJson(res, 413, {
          error: 'PAYLOAD_TOO_LARGE',
          message: 'Request body is too large',
        });
        return;
      }
      if ((req.method ?? 'GET') === 'GET' && requestUrl.pathname === '/health/ready') {
        let ready = false;
        try {
          ready = options.checkReady ? await options.checkReady() : false;
        } catch {
          ready = false;
        }
        sendJson(res, ready ? 200 : 503, {
          status: ready ? 'ready' : 'unavailable',
        });
        return;
      }
      await routeRequest(
        req,
        res,
        pollRoutes,
        userProfileRoutes,
        adminRoutes,
        options.adminAuth ?? null,
        publicNoticeRoutes,
        publicGovernanceEventRoutes,
        creatorSessionRoutes,
        creatorPollRoutes,
        loginSessionRoutes,
        registrationRoutes,
        rateLimiter,
        options.abuseAudit ?? null,
        userSessionRoutes,
        { enabled: options.metrics === true, metrics: requestMetrics },
      );
    } catch {
      sendJson(res, 500, { error: 'INTERNAL_ERROR', message: 'Internal server error' });
    }
  });
}

function isHttpRateLimiter(
  value: false | HttpRateLimitOptions | HttpRateLimiter | undefined,
): value is HttpRateLimiter {
  return typeof value === 'object' && value !== null && 'check' in value;
}
function getHttpRateLimitBucket(
  method: string,
  path: string,
): HttpRateLimitBucket | null {
  if (method === 'POST' && (path === '/login/session' || path === '/registration')) {
    return 'auth';
  }

  if (method === 'PUT' && path === '/users/me/profile') {
    return 'account_write';
  }

  if (
    (method === 'POST' && path === '/users/me/sessions/revoke-others') ||
    (method === 'DELETE' && /^\/users\/me\/sessions\/[^/]+$/.test(path)) ||
    (method === 'DELETE' && path === '/users/me')
  ) {
    return 'account_write';
  }

  if (
    (method === 'POST' || method === 'DELETE') &&
    (path === '/creator/session' ||
      path === '/creator/polls' ||
      /^\/creator\/polls\/[^/]+(?:\/(?:cancel|close|unpublish))?$/.test(path))
  ) {
    return 'creator_write';
  }

  if (
    method === 'POST' &&
    (path === '/polls' ||
      /^\/polls\/[^/]+\/(?:reference-answer|cancel|close|unpublish|vote|vote-by-index|quality-feedback|reports|jury-judgments)$/.test(
        path,
      ))
  ) {
    return 'poll_write';
  }

  if (method === 'DELETE' && /^\/polls\/[^/]+$/.test(path)) {
    return 'poll_write';
  }

  if (method === 'POST' && path.startsWith('/admin/')) {
    return 'admin_write';
  }

  return null;
}

async function rejectRateLimitedRequest(
  req: IncomingMessage,
  res: ServerResponse,
  rateLimiter: HttpRateLimiter | null,
  bucket: HttpRateLimitBucket,
  method: string,
  path: string,
  abuseAudit: AbuseAuditEventRepository | null,
): Promise<boolean> {
  if (rateLimiter === null) {
    return false;
  }

  const result = await rateLimiter.check(req, bucket);
  if (result.allowed) {
    return false;
  }

  if (abuseAudit) {
    await abuseAudit.recordEvent({
      eventType: 'rate_limit_exceeded',
      targetType: 'http_client',
      clientKeyHash: result.clientKeyHash,
      severity: 'warning',
      metadata: {
        bucket,
        method,
        route_pattern: getHttpRateLimitAuditRoute(method, path),
      },
    }).catch(() => undefined);
  }

  const payload = JSON.stringify({
    error: 'RATE_LIMITED',
    message: 'Too many requests. Please wait and try again.',
  });
  res.writeHead(429, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Retry-After': String(result.retryAfterSeconds),
  });
  res.end(payload);
  return true;
}

function getHttpRateLimitAuditRoute(method: string, path: string): string {
  if (method === 'POST' && (path === '/login/session' || path === '/registration')) {
    return path;
  }
  if (method === 'PUT' && path === '/users/me/profile') {
    return '/users/me/profile';
  }
  if (path === '/users/me/sessions/revoke-others') {
    return '/users/me/sessions/revoke-others';
  }
  if (path.startsWith('/users/me/sessions/')) {
    return '/users/me/sessions/:sessionId';
  }
  if (path === '/users/me' || path.startsWith('/users/me/')) {
    return '/users/me/route';
  }
  if (path.startsWith('/creator/polls/')) {
    return '/creator/polls/:pollId';
  }
  if (path.startsWith('/polls/')) {
    return '/polls/:pollId';
  }
  if (path.startsWith('/admin/')) {
    return '/admin/:adminRoute';
  }
  return path;
}
async function routeRequest(
  req: IncomingMessage,
  res: ServerResponse,
  pollRoutes: ReturnType<typeof createPollRouteHandlers>,
  userProfileRoutes: ReturnType<typeof createUserProfileRouteHandlers>,
  adminRoutes: ReturnType<typeof createAdminRouteHandlers> | null,
  adminAuth: AdminAuth | null,
  publicNoticeRoutes: ReturnType<typeof createPublicNoticeRouteHandlers> | null,
  publicGovernanceEventRoutes: ReturnType<typeof createGovernanceEventRouteHandlers> | null,
  creatorSessionRoutes: ReturnType<typeof createCreatorSessionRouteHandlers> | null,
  creatorPollRoutes: ReturnType<typeof createCreatorPollRouteHandlers> | null,
  loginSessionRoutes: ReturnType<typeof createLoginSessionRouteHandlers> | null,
  registrationRoutes: ReturnType<typeof createRegistrationRouteHandlers> | null,
  rateLimiter: HttpRateLimiter | null,
  abuseAudit: AbuseAuditEventRepository | null,
  userSessionRoutes: ReturnType<typeof createUserSessionRouteHandlers> | null,
  metricsControl: { enabled: boolean; metrics: RequestMetrics },
): Promise<void> {
  const method = req.method ?? 'GET';
  const url = new URL(req.url ?? '/', 'http://localhost');
  const path = url.pathname;
  const rateLimitBucket = getHttpRateLimitBucket(method, path);
  if (
    rateLimitBucket !== null &&
    (await rejectRateLimitedRequest(
      req,
      res,
      rateLimiter,
      rateLimitBucket,
      method,
      path,
      abuseAudit,
    ))
  ) {
    return;
  }

  if (method === 'GET' && path === '/health') {
    sendJson(res, 200, getHealthStatus());
    return;
  }

  if (path === '/metrics') {
    if (method !== 'GET' || !metricsControl.enabled) {
      sendJson(res, 404, { error: 'NOT_FOUND', message: 'Not found' });
      return;
    }
    sendJson(res, 200, metricsControl.metrics.snapshot());
    return;
  }

  if (path === '/login/session') {
    if (!loginSessionRoutes) {
      sendJson(res, 404, { error: 'NOT_FOUND', message: 'Not found' });
      return;
    }
    if (method === 'POST') {
      await loginSessionRoutes.handlePostSession(req, res);
      return;
    }
    if (method === 'DELETE') {
      await loginSessionRoutes.handleDeleteSession(req, res);
      return;
    }
    sendJson(res, 405, { error: 'METHOD_NOT_ALLOWED', message: 'Method not allowed' });
    return;
  }

  if (path === '/registration') {
    if (method === 'GET') {
      await sendPublicFile(res, 'registration.html', 'text/html; charset=utf-8');
      return;
    }
    if (!registrationRoutes) {
      sendJson(res, 404, { error: 'NOT_FOUND', message: 'Not found' });
      return;
    }
    if (method === 'POST') {
      await registrationRoutes.handlePostRegistration(req, res);
      return;
    }
    sendJson(res, 405, { error: 'METHOD_NOT_ALLOWED', message: 'Method not allowed' });
    return;
  }

  if (path === '/users/me') {
    res.setHeader('Cache-Control', 'private, no-store');
    if (method === 'GET') {
      await userProfileRoutes.handleGetMe(req, res);
      return;
    }
    if (method === 'DELETE') {
      if (!userSessionRoutes) {
        sendJson(res, 404, { error: 'NOT_FOUND', message: 'Not found' });
        return;
      }
      await userSessionRoutes.handleDeleteMyAccount(req, res);
      return;
    }
    sendJson(res, 405, { error: 'METHOD_NOT_ALLOWED', message: 'Method not allowed' });
    return;
  }

  if (path === '/users/me/profile') {
    res.setHeader('Cache-Control', 'private, no-store');
    if (method === 'GET') {
      await userProfileRoutes.handleGetProfile(req, res);
      return;
    }
    if (method === 'PUT') {
      await userProfileRoutes.handlePutProfile(req, res);
      return;
    }
    sendJson(res, 405, { error: 'METHOD_NOT_ALLOWED', message: 'Method not allowed' });
    return;
  }

  if (path === '/users/me/sessions' || path === '/users/me/export') {
    res.setHeader('Cache-Control', 'private, no-store');
    if (!userSessionRoutes) {
      sendJson(res, 404, { error: 'NOT_FOUND', message: 'Not found' });
      return;
    }
    if (path === '/users/me/sessions' && method === 'GET') {
      await userSessionRoutes.handleGetMySessions(req, res);
      return;
    }
    if (path === '/users/me/export' && method === 'GET') {
      await userSessionRoutes.handleGetMyExport(req, res);
      return;
    }
    sendJson(res, 405, { error: 'METHOD_NOT_ALLOWED', message: 'Method not allowed' });
    return;
  }

  if (path === '/users/me/sessions/revoke-others') {
    res.setHeader('Cache-Control', 'private, no-store');
    if (!userSessionRoutes) {
      sendJson(res, 404, { error: 'NOT_FOUND', message: 'Not found' });
      return;
    }
    if (method !== 'POST') {
      sendJson(res, 405, { error: 'METHOD_NOT_ALLOWED', message: 'Method not allowed' });
      return;
    }
    await userSessionRoutes.handlePostRevokeOtherSessions(req, res);
    return;
  }

  const userSessionMatch = path.match(/^\/users\/me\/sessions\/([^/]+)$/);
  if (userSessionMatch) {
    res.setHeader('Cache-Control', 'private, no-store');
    if (!userSessionRoutes) {
      sendJson(res, 404, { error: 'NOT_FOUND', message: 'Not found' });
      return;
    }
    if (method !== 'DELETE') {
      sendJson(res, 405, { error: 'METHOD_NOT_ALLOWED', message: 'Method not allowed' });
      return;
    }
    await userSessionRoutes.handleDeleteMySession(req, res, userSessionMatch[1]!);
    return;
  }

  if (path === '/creator/session') {
    if (!creatorSessionRoutes) {
      sendJson(res, 404, { error: 'NOT_FOUND', message: 'Not found' });
      return;
    }
    if (method === 'POST') {
      await creatorSessionRoutes.handlePostSession(req, res);
      return;
    }
    if (method === 'GET') {
      await creatorSessionRoutes.handleGetSession(req, res);
      return;
    }
    if (method === 'DELETE') {
      await creatorSessionRoutes.handleDeleteSession(req, res);
      return;
    }
    sendJson(res, 405, { error: 'METHOD_NOT_ALLOWED', message: 'Method not allowed' });
    return;
  }

  if (path === '/creator/polls') {
    if (!creatorPollRoutes) {
      sendJson(res, 404, { error: 'NOT_FOUND', message: 'Not found' });
      return;
    }
    if (method === 'POST') {
      await creatorPollRoutes.handlePostCreatorPolls(req, res);
      return;
    }
    if (method === 'GET') {
      await creatorPollRoutes.handleGetCreatorPolls(req, res);
      return;
    }
    sendJson(res, 405, { error: 'METHOD_NOT_ALLOWED', message: 'Method not allowed' });
    return;
  }

  const creatorPollMatch = path.match(
    /^\/creator\/polls\/([^/]+)(?:\/(cancel|close|unpublish))?$/,
  );
  if (creatorPollMatch) {
    if (!creatorPollRoutes) {
      sendJson(res, 404, { error: 'NOT_FOUND', message: 'Not found' });
      return;
    }
    const pollId = creatorPollMatch[1]!;
    if (!POLL_ID_PATTERN.test(pollId)) {
      sendJson(res, 400, { error: 'INVALID_POLL_ID', message: 'Invalid poll id' });
      return;
    }
    const transition = creatorPollMatch[2];
    if (method === 'DELETE' && transition === undefined) {
      await creatorPollRoutes.handleDeleteCreatorPoll(req, res, pollId);
      return;
    }
    if (method === 'POST' && transition === 'cancel') {
      await creatorPollRoutes.handlePostCancelCreatorPoll(req, res, pollId);
      return;
    }
    if (method === 'POST' && transition === 'close') {
      await creatorPollRoutes.handlePostCloseCreatorPoll(req, res, pollId);
      return;
    }
    if (method === 'POST' && transition === 'unpublish') {
      await creatorPollRoutes.handlePostUnpublishCreatorPoll(req, res, pollId);
      return;
    }
    sendJson(res, 405, { error: 'METHOD_NOT_ALLOWED', message: 'Method not allowed' });
    return;
  }

  if (method === 'GET' && path === '/') {
    await sendPublicFile(res, 'index.html', 'text/html; charset=utf-8');
    return;
  }

  if (method === 'GET' && path === '/favicon.svg') {
    await sendPublicFile(res, 'favicon.svg', 'image/svg+xml');
    return;
  }

  if (method === 'GET' && path === '/frontend/public-mvp.css') {
    await sendPublicFile(
      res,
      'frontend/public-mvp.css',
      'text/css; charset=utf-8',
    );
    return;
  }

  if (method === 'GET' && path === '/frontend/public-mvp-ui.js') {
    await sendPublicFile(
      res,
      'frontend/public-mvp-ui.js',
      'text/javascript; charset=utf-8',
    );
    return;
  }

  if (method === 'GET' && path === '/frontend/public-share-link-layout.js') {
    await sendPublicFile(
      res,
      'frontend/public-share-link-layout.js',
      'text/javascript; charset=utf-8',
    );
    return;
  }

  if (method === 'GET' && path === '/frontend/public-mvp-layout.js') {
    await sendPublicFile(
      res,
      'frontend/public-mvp-layout.js',
      'text/javascript; charset=utf-8',
    );
    return;
  }

  if (method === 'GET' && path === '/frontend/auth-state-copy.js') {
    await sendPublicFile(
      res,
      'frontend/auth-state-copy.js',
      'text/javascript; charset=utf-8',
    );
    return;
  }

  if (method === 'GET' && path === '/frontend/login-state-ui.js') {
    await sendPublicFile(
      res,
      'frontend/login-state-ui.js',
      'text/javascript; charset=utf-8',
    );
    return;
  }

  if (method === 'GET' && path === '/frontend/login-state-read.js') {
    await sendPublicFile(
      res,
      'frontend/login-state-read.js',
      'text/javascript; charset=utf-8',
    );
    return;
  }

  if (method === 'GET' && path === '/frontend/login-state-logout.js') {
    await sendPublicFile(
      res,
      'frontend/login-state-logout.js',
      'text/javascript; charset=utf-8',
    );
    return;
  }

  if (method === 'GET' && path === '/frontend/public-mvp-demo.js') {
    await sendPublicFile(
      res,
      'frontend/public-mvp-demo.js',
      'text/javascript; charset=utf-8',
    );
    return;
  }

  if (method === 'GET' && path === '/frontend/policy-ui-placeholders.js') {
    await sendPublicFile(
      res,
      'frontend/policy-ui-placeholders.js',
      'text/javascript; charset=utf-8',
    );
    return;
  }

  if (method === 'GET' && path === '/frontend/result-page.js') {
    await sendPublicFile(res, 'frontend/result-page.js', 'text/javascript; charset=utf-8');
    return;
  }

  if (method === 'GET' && path === '/frontend/public-results-detail-layout.js') {
    await sendPublicFile(
      res,
      'frontend/public-results-detail-layout.js',
      'text/javascript; charset=utf-8',
    );
    return;
  }

  if (method === 'GET' && path === '/frontend/public-vote-detail-layout.js') {
    await sendPublicFile(
      res,
      'frontend/public-vote-detail-layout.js',
      'text/javascript; charset=utf-8',
    );
    return;
  }

  if (method === 'GET' && path === '/frontend/poll-lifecycle-controls.js') {
    await sendPublicFile(
      res,
      'frontend/poll-lifecycle-controls.js',
      'text/javascript; charset=utf-8',
    );
    return;
  }

  if (method === 'GET' && path === '/frontend/creator-flow-copy.js') {
    await sendPublicFile(
      res,
      'frontend/creator-flow-copy.js',
      'text/javascript; charset=utf-8',
    );
    return;
  }

  if (method === 'GET' && path === '/frontend/submission-privacy.js') {
    await sendPublicFile(
      res,
      'frontend/submission-privacy.js',
      'text/javascript; charset=utf-8',
    );
    return;
  }

  const resultPageMatch = path.match(/^\/results\/([^/]+)$/);
  if (resultPageMatch && method === 'GET') {
    const pollId = resultPageMatch[1]!;
    if (!isPublicMvpPagePollId(pollId)) {
      sendJson(res, 400, { error: 'INVALID_POLL_ID', message: 'Invalid poll id' });
      return;
    }
    await sendPublicFile(res, 'results.html', 'text/html; charset=utf-8');
    return;
  }

  if (method === 'PUT' || method === 'PATCH') {
    if (path === '/polls' || path.startsWith('/polls/')) {
      sendJson(res, 405, {
        error: 'METHOD_NOT_ALLOWED',
        message: 'Poll content cannot be edited after publish',
      });
      return;
    }
  }

  if (path === '/polls' && method === 'POST') {
    await pollRoutes.handlePostPolls(req, res);
    return;
  }

  if (path === '/polls/feed' && method === 'GET') {
    const feedQuery = parsePublicFeedQuery(url);
    if ('error' in feedQuery) {
      sendJson(res, 400, feedQuery.error);
      return;
    }
    await pollRoutes.handleGetPublicFeed(req, res, feedQuery.value);
    return;
  }

  if (path === '/home/feed' && method === 'GET') {
    const feedQuery = parsePublicFeedQuery(url);
    if ('error' in feedQuery) {
      sendJson(res, 400, feedQuery.error);
      return;
    }
    await pollRoutes.handleGetHomeFeed(req, res, feedQuery.value);
    return;
  }

  const referenceAnswerMatch = path.match(/^\/polls\/([^/]+)\/reference-answer$/);
  if (referenceAnswerMatch && method === 'POST') {
    const pollId = referenceAnswerMatch[1]!;
    if (!POLL_ID_PATTERN.test(pollId)) {
      sendJson(res, 400, { error: 'INVALID_POLL_ID', message: 'Invalid poll id' });
      return;
    }
    await pollRoutes.handlePostReferenceAnswer(req, res, pollId);
    return;
  }

  const lifecycleTransitionMatch = path.match(
    /^\/polls\/([^/]+)\/(cancel|close|unpublish)$/,
  );
  if (lifecycleTransitionMatch && method === 'POST') {
    const pollId = lifecycleTransitionMatch[1]!;
    if (!POLL_ID_PATTERN.test(pollId)) {
      sendJson(res, 400, { error: 'INVALID_POLL_ID', message: 'Invalid poll id' });
      return;
    }
    const transition = lifecycleTransitionMatch[2];
    if (transition === 'cancel') {
      await pollRoutes.handlePostCancelPoll(req, res, pollId);
    } else if (transition === 'close') {
      await pollRoutes.handlePostClosePoll(req, res, pollId);
    } else {
      await pollRoutes.handlePostUnpublishPoll(req, res, pollId);
    }
    return;
  }

  const officialVoteMatch = path.match(/^\/polls\/([^/]+)\/vote$/);
  if (officialVoteMatch && method === 'POST') {
    const pollId = officialVoteMatch[1]!;
    if (!POLL_ID_PATTERN.test(pollId)) {
      sendJson(res, 400, { error: 'INVALID_POLL_ID', message: 'Invalid poll id' });
      return;
    }
    await pollRoutes.handlePostOfficialVote(req, res, pollId);
    return;
  }

  const officialVoteByIndexMatch = path.match(/^\/polls\/([^/]+)\/vote-by-index$/);
  if (officialVoteByIndexMatch && method === 'POST') {
    const pollId = officialVoteByIndexMatch[1]!;
    if (!POLL_ID_PATTERN.test(pollId)) {
      sendJson(res, 400, { error: 'INVALID_POLL_ID', message: 'Invalid poll id' });
      return;
    }
    await pollRoutes.handlePostOfficialVoteByIndex(req, res, pollId);
    return;
  }

  const qualityFeedbackMatch = path.match(/^\/polls\/([^/]+)\/quality-feedback$/);
  if (qualityFeedbackMatch && method === 'POST') {
    const pollId = qualityFeedbackMatch[1]!;
    if (!POLL_ID_PATTERN.test(pollId)) {
      sendJson(res, 400, { error: 'INVALID_POLL_ID', message: 'Invalid poll id' });
      return;
    }
    await pollRoutes.handlePostQualityFeedback(req, res, pollId);
    return;
  }

  const pollReportMatch = path.match(/^\/polls\/([^/]+)\/reports$/);
  if (pollReportMatch && method === 'POST') {
    const pollId = pollReportMatch[1]!;
    if (!POLL_ID_PATTERN.test(pollId)) {
      sendJson(res, 400, { error: 'INVALID_POLL_ID', message: 'Invalid poll id' });
      return;
    }
    await pollRoutes.handlePostPollReport(req, res, pollId);
    return;
  }

  const juryAssignmentMatch = path.match(/^\/polls\/([^/]+)\/jury-assignment$/);
  if (juryAssignmentMatch && method === 'GET') {
    const pollId = juryAssignmentMatch[1]!;
    if (!POLL_ID_PATTERN.test(pollId)) {
      sendJson(res, 400, { error: 'INVALID_POLL_ID', message: 'Invalid poll id' });
      return;
    }
    await pollRoutes.handleGetJuryAssignment(req, res, pollId);
    return;
  }

  const juryJudgmentMatch = path.match(/^\/polls\/([^/]+)\/jury-judgments$/);
  if (juryJudgmentMatch && method === 'POST') {
    const pollId = juryJudgmentMatch[1]!;
    if (!POLL_ID_PATTERN.test(pollId)) {
      sendJson(res, 400, { error: 'INVALID_POLL_ID', message: 'Invalid poll id' });
      return;
    }
    await pollRoutes.handlePostJuryJudgment(req, res, pollId);
    return;
  }

  const resultMatch = path.match(/^\/polls\/([^/]+)\/results$/);
  if (resultMatch && method === 'GET') {
    const pollId = resultMatch[1]!;
    if (!POLL_ID_PATTERN.test(pollId)) {
      sendJson(res, 400, { error: 'INVALID_POLL_ID', message: 'Invalid poll id' });
      return;
    }
    await pollRoutes.handleGetPollResults(req, res, pollId);
    return;
  }

  const publicNoticesMatch = path.match(/^\/polls\/([^/]+)\/public-notices$/);
  if (publicNoticesMatch && method === 'GET') {
    const pollId = publicNoticesMatch[1]!;
    if (!POLL_ID_PATTERN.test(pollId)) {
      sendJson(res, 400, { error: 'INVALID_POLL_ID', message: 'Invalid poll id' });
      return;
    }
    if (!publicNoticeRoutes) {
      sendJson(res, 200, { notices: [] });
      return;
    }
    await publicNoticeRoutes.handleGetPollPublicNotices(req, res, pollId);
    return;
  }

  if (method === 'GET' && path === '/governance-events') {
    if (!publicGovernanceEventRoutes) {
      sendJson(res, 200, { events: [] });
      return;
    }
    await publicGovernanceEventRoutes.handleGetRecentGovernanceEvents(req, res);
    return;
  }

  const governanceEventsMatch = path.match(/^\/polls\/([^/]+)\/governance-events$/);
  if (governanceEventsMatch && method === 'GET') {
    const pollId = governanceEventsMatch[1]!;
    if (!POLL_ID_PATTERN.test(pollId)) {
      sendJson(res, 400, { error: 'INVALID_POLL_ID', message: 'Invalid poll id' });
      return;
    }
    if (!publicGovernanceEventRoutes) {
      sendJson(res, 200, { events: [] });
      return;
    }
    await publicGovernanceEventRoutes.handleGetPollGovernanceEvents(req, res, pollId);
    return;
  }

  if (method === 'GET' && path === '/frontend/create-poll-page.js') {
    await sendPublicFile(
      res,
      'frontend/create-poll-page.js',
      'text/javascript; charset=utf-8',
    );
    return;
  }

  if (method === 'GET' && path === '/frontend/public-create-poll-form-layout.js') {
    await sendPublicFile(
      res,
      'frontend/public-create-poll-form-layout.js',
      'text/javascript; charset=utf-8',
    );
    return;
  }

  if (method === 'GET' && path === '/frontend/vote-page.js') {
    await sendPublicFile(res, 'frontend/vote-page.js', 'text/javascript; charset=utf-8');
    return;
  }

  if (method === 'GET' && path === '/frontend/official-vote-pre-vote-hints.js') {
    await sendPublicFile(
      res,
      'frontend/official-vote-pre-vote-hints.js',
      'text/javascript; charset=utf-8',
    );
    return;
  }

  if (method === 'GET' && path === '/frontend/post-vote-quality-feedback.js') {
    await sendPublicFile(
      res,
      'frontend/post-vote-quality-feedback.js',
      'text/javascript; charset=utf-8',
    );
    return;
  }

  if (method === 'GET' && path === '/frontend/poll-report.js') {
    await sendPublicFile(
      res,
      'frontend/poll-report.js',
      'text/javascript; charset=utf-8',
    );
    return;
  }

  if (method === 'GET' && path === '/frontend/poll-jury.js') {
    await sendPublicFile(
      res,
      'frontend/poll-jury.js',
      'text/javascript; charset=utf-8',
    );
    return;
  }

  if (method === 'GET' && path === '/frontend/profile-page.js') {
    await sendPublicFile(res, 'frontend/profile-page.js', 'text/javascript; charset=utf-8');
    return;
  }

  if (method === 'GET' && path === '/frontend/account-center.js') {
    await sendPublicFile(res, 'frontend/account-center.js', 'text/javascript; charset=utf-8');
    return;
  }

  if (method === 'GET' && path === '/frontend/profile-completion-prompt.js') {
    await sendPublicFile(
      res,
      'frontend/profile-completion-prompt.js',
      'text/javascript; charset=utf-8',
    );
    return;
  }

  if (method === 'GET' && path === '/polls/new') {
    await sendPublicFile(res, 'create-poll.html', 'text/html; charset=utf-8');
    return;
  }

  if (method === 'GET' && path === '/profile') {
    await sendPublicFile(res, 'profile.html', 'text/html; charset=utf-8');
    return;
  }

  if (method === 'GET' && path === '/login') {
    await sendPublicFile(res, 'login.html', 'text/html; charset=utf-8');
    return;
  }

  if (method === 'GET' && path === '/frontend/login-page.js') {
    await sendPublicFile(res, 'frontend/login-page.js', 'text/javascript; charset=utf-8');
    return;
  }

  if (method === 'GET' && path === '/frontend/registration-page.js') {
    await sendPublicFile(
      res,
      'frontend/registration-page.js',
      'text/javascript; charset=utf-8',
    );
    return;
  }

  if (method === 'GET' && path === '/explore') {
    await sendPublicFile(res, 'explore.html', 'text/html; charset=utf-8');
    return;
  }

  if (method === 'GET' && path === '/faq') {
    await sendPublicFile(res, 'faq.html', 'text/html; charset=utf-8');
    return;
  }

  if (method === 'GET' && path === '/governance') {
    await sendPublicFile(res, 'governance.html', 'text/html; charset=utf-8');
    return;
  }

  if (method === 'GET' && path === '/frontend/governance-page.js') {
    await sendPublicFile(
      res,
      'frontend/governance-page.js',
      'text/javascript; charset=utf-8',
    );
    return;
  }

  if (method === 'GET' && path === '/admin') {
    await sendPublicFile(res, 'admin.html', 'text/html; charset=utf-8');
    return;
  }

  if (method === 'GET' && path === '/frontend/admin-page.js') {
    await sendPublicFile(res, 'frontend/admin-page.js', 'text/javascript; charset=utf-8');
    return;
  }

  if (method === 'GET' && path === '/frontend/faq-page.js') {
    await sendPublicFile(res, 'frontend/faq-page.js', 'text/javascript; charset=utf-8');
    return;
  }

  if (method === 'GET' && path === '/trust-levels') {
    await sendPublicFile(res, 'trust-levels.html', 'text/html; charset=utf-8');
    return;
  }

  if (method === 'GET' && path === '/jury-assignments') {
    await pollRoutes.handleListJuryAssignments(req, res);
    return;
  }

  if (method === 'GET' && path === '/jury') {
    await sendPublicFile(res, 'jury.html', 'text/html; charset=utf-8');
    return;
  }

  const juryPageMatch = path.match(/^\/jury\/([^/]+)$/);
  if (juryPageMatch && method === 'GET') {
    const pollId = juryPageMatch[1]!;
    if (!isPublicMvpPagePollId(pollId)) {
      sendJson(res, 400, { error: 'INVALID_POLL_ID', message: 'Invalid poll id' });
      return;
    }
    await sendPublicFile(res, 'jury.html', 'text/html; charset=utf-8');
    return;
  }

  if (method === 'GET' && path === '/frontend/jury-page.js') {
    await sendPublicFile(res, 'frontend/jury-page.js', 'text/javascript; charset=utf-8');
    return;
  }
  if (method === 'GET' && path === '/my-polls') {
    await sendPublicFile(res, 'my-polls.html', 'text/html; charset=utf-8');
    return;
  }

  if (method === 'GET' && path === '/frontend/my-polls-page.js') {
    await sendPublicFile(
      res,
      'frontend/my-polls-page.js',
      'text/javascript; charset=utf-8',
    );
    return;
  }

  if (method === 'GET' && path === '/frontend/public-creator-owned-poll-layout.js') {
    await sendPublicFile(
      res,
      'frontend/public-creator-owned-poll-layout.js',
      'text/javascript; charset=utf-8',
    );
    return;
  }

  if (method === 'GET' && path === '/frontend/explore-page.js') {
    await sendPublicFile(
      res,
      'frontend/explore-page.js',
      'text/javascript; charset=utf-8',
    );
    return;
  }

  if (method === 'GET' && path === '/frontend/home-feed.js') {
    await sendPublicFile(res, 'frontend/home-feed.js', 'text/javascript; charset=utf-8');
    return;
  }

  if (method === 'GET' && path === '/frontend/public-mvp-home.js') {
    await sendPublicFile(
      res,
      'frontend/public-mvp-home.js',
      'text/javascript; charset=utf-8',
    );
    return;
  }

  if (method === 'GET' && path === '/frontend/public-poll-card.js') {
    await sendPublicFile(
      res,
      'frontend/public-poll-card.js',
      'text/javascript; charset=utf-8',
    );
    return;
  }

  if (method === 'GET' && path === '/frontend/public-unavailable-state.js') {
    await sendPublicFile(
      res,
      'frontend/public-unavailable-state.js',
      'text/javascript; charset=utf-8',
    );
    return;
  }

  if (method === 'GET' && path === '/frontend/quality-feedback-badge.js') {
    await sendPublicFile(
      res,
      'frontend/quality-feedback-badge.js',
      'text/javascript; charset=utf-8',
    );
    return;
  }

  if (method === 'GET' && path === '/frontend/public-page-copy.js') {
    await sendPublicFile(
      res,
      'frontend/public-page-copy.js',
      'text/javascript; charset=utf-8',
    );
    return;
  }

  if (method === 'GET' && path === '/frontend/public-keyboard-focus-a11y.js') {
    await sendPublicFile(
      res,
      'frontend/public-keyboard-focus-a11y.js',
      'text/javascript; charset=utf-8',
    );
    return;
  }

  const votePageMatch = path.match(/^\/vote\/([^/]+)$/);
  if (votePageMatch && method === 'GET') {
    const pollId = votePageMatch[1]!;
    if (!isPublicMvpPagePollId(pollId)) {
      sendJson(res, 400, { error: 'INVALID_POLL_ID', message: 'Invalid poll id' });
      return;
    }
    await sendPublicFile(res, 'vote.html', 'text/html; charset=utf-8');
    return;
  }

  const pollMatch = path.match(/^\/polls\/([^/]+)$/);
  if (pollMatch) {
    const pollId = pollMatch[1]!;
    if (!POLL_ID_PATTERN.test(pollId)) {
      sendJson(res, 400, { error: 'INVALID_POLL_ID', message: 'Invalid poll id' });
      return;
    }
    if (method === 'GET') {
      await pollRoutes.handleGetPoll(req, res, pollId);
      return;
    }
    if (method === 'DELETE') {
      await pollRoutes.handleDeletePoll(req, res, pollId);
      return;
    }
  }

  if (path.startsWith('/admin/')) {
    if (!adminRoutes || !adminAuth) {
      sendJson(res, 404, { error: 'NOT_FOUND', message: 'Not found' });
      return;
    }
    let principal;
    try {
      principal = adminAuth.authenticate(req);
    } catch (err) {
      handleAdminRouteError(res, err);
      return;
    }
    const adminUserRevokeMatch = path.match(/^\/admin\/users\/([^/]+)\/revoke-sessions$/);
    if (adminUserRevokeMatch && method === 'POST') {
      const targetUserId = adminUserRevokeMatch[1]!;
      if (!POLL_ID_PATTERN.test(targetUserId)) {
        sendJson(res, 400, { error: 'INVALID_USER_ID', message: 'Invalid user id' });
        return;
      }
      if (!userSessionRoutes) {
        sendJson(res, 404, { error: 'NOT_FOUND', message: 'Not found' });
        return;
      }
      await userSessionRoutes.handlePostAdminRevokeUserSessions(
        req,
        res,
        targetUserId,
        principal,
      );
      return;
    }

    if (path === '/admin/correction-requests' && method === 'POST') {
      await adminRoutes.handlePostCorrectionRequests(req, res, principal);
      return;
    }

    if (path === '/admin/suspended-correction-requests' && method === 'POST') {
      await adminRoutes.handlePostSuspendedCorrectionRequests(req, res, principal);
      return;
    }

    if (path === '/admin/correction-audit' && method === 'GET') {
      await adminRoutes.handleGetGlobalCorrectionAudit(req, res, url.searchParams, principal);
      return;
    }

    const pollCorrectionAuditMatch = path.match(
      /^\/admin\/polls\/([^/]+)\/correction-audit$/,
    );
    if (pollCorrectionAuditMatch && method === 'GET') {
      const pollId = pollCorrectionAuditMatch[1]!;
      if (!POLL_ID_PATTERN.test(pollId)) {
        sendJson(res, 400, { error: 'INVALID_POLL_ID', message: 'Invalid poll id' });
        return;
      }
      await adminRoutes.handleGetPollCorrectionAudit(
        req,
        res,
        pollId,
        url.searchParams,
        principal,
      );
      return;
    }

    const suspendedApplyMatch = path.match(
      /^\/admin\/suspended-correction-requests\/([^/]+)\/apply$/,
    );
    if (suspendedApplyMatch && method === 'POST') {
      const requestId = suspendedApplyMatch[1]!;
      if (!POLL_ID_PATTERN.test(requestId)) {
        sendJson(res, 400, {
          error: 'INVALID_REQUEST_ID',
          message: 'Invalid request id',
        });
        return;
      }
      await adminRoutes.handlePostSuspendedCorrectionApply(req, res, requestId, principal);
      return;
    }

    const correctionRequestMatch = path.match(
      /^\/admin\/correction-requests\/([^/]+)\/(review-context|audit-record|decisions|apply)$/,
    );
    if (correctionRequestMatch) {
      const requestId = correctionRequestMatch[1]!;
      const subPath = correctionRequestMatch[2];
      if (!POLL_ID_PATTERN.test(requestId)) {
        sendJson(res, 400, {
          error: 'INVALID_REQUEST_ID',
          message: 'Invalid request id',
        });
        return;
      }
      if (subPath === 'review-context' && method === 'GET') {
        await adminRoutes.handleGetReviewContext(req, res, requestId, principal);
        return;
      }
      if (subPath === 'audit-record' && method === 'GET') {
        await adminRoutes.handleGetAuditRecord(req, res, requestId, principal);
        return;
      }
      if (subPath === 'decisions' && method === 'POST') {
        await adminRoutes.handlePostCorrectionDecision(req, res, requestId, principal);
        return;
      }
      if (subPath === 'apply' && method === 'POST') {
        await adminRoutes.handlePostCorrectionApply(req, res, requestId, principal);
        return;
      }
    }

    sendJson(res, 404, { error: 'NOT_FOUND', message: 'Not found' });
    return;
  }

  sendJson(res, 404, { error: 'NOT_FOUND', message: 'Not found' });
}

async function sendPublicFile(
  res: ServerResponse,
  relativePath: string,
  contentType: string,
): Promise<void> {
  const body = await readFile(new URL(`../../public/${relativePath}`, import.meta.url), 'utf8');
  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'Content-Security-Policy':
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; object-src 'none'; base-uri 'none'",
  });
  res.end(body);
}

const FEED_QUERY_PARAM_ALLOWLIST = new Set(['limit', 'cursor', 'q', 'category']);

function parsePublicFeedQuery(
  url: URL,
): { value: PublicFeedQuery } | { error: { error: string; message: string } } {
  for (const key of url.searchParams.keys()) {
    if (!FEED_QUERY_PARAM_ALLOWLIST.has(key)) {
      return {
        error: {
          error: 'UNSUPPORTED_QUERY_PARAMS',
          message: 'Feed query parameters are not supported',
        },
      };
    }
  }

  const limit = url.searchParams.get('limit');
  const cursor = url.searchParams.get('cursor');
  const q = url.searchParams.get('q');
  const category = url.searchParams.get('category');
  return {
    value: {
      ...(limit === null ? {} : { limit }),
      ...(cursor === null ? {} : { cursor }),
      ...(q === null ? {} : { q }),
      ...(category === null ? {} : { category }),
    },
  };
}
