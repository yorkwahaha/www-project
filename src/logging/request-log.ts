import {
  payloadContainsForbiddenKey,
  scrubLogPayload,
} from './scrubber.js';

/**
 * Bounded route-pattern mapping for logs/metrics.
 *
 * Only pathname templates from this fixed list can appear in a log record
 * or metric key. Concrete identifiers (poll/user/session ids), filenames
 * under /frontend/, and query strings are never emitted, so a record can
 * never link a request to a user, session, device, or option choice.
 */
const ROUTE_PATTERNS: ReadonlyArray<readonly [RegExp, string]> = [
  [/^\/polls\/[^/]+\/vote-by-index$/, '/polls/:id/vote-by-index'],
  [/^\/polls\/[^/]+\/reference-answer$/, '/polls/:id/reference-answer'],
  [/^\/polls\/[^/]+\/quality-feedback$/, '/polls/:id/quality-feedback'],
  [/^\/polls\/[^/]+\/jury-judgments$/, '/polls/:id/jury-judgments'],
  [/^\/polls\/[^/]+\/jury-assignment$/, '/polls/:id/jury-assignment'],
  [/^\/polls\/[^/]+\/public-notices$/, '/polls/:id/public-notices'],
  [/^\/polls\/[^/]+\/governance-events$/, '/polls/:id/governance-events'],
  [/^\/polls\/[^/]+\/results$/, '/polls/:id/results'],
  [/^\/polls\/[^/]+\/reports$/, '/polls/:id/reports'],
  [/^\/polls\/[^/]+\/(?:cancel|close|unpublish)$/, '/polls/:id/lifecycle-transition'],
  [/^\/polls\/[^/]+\/vote$/, '/polls/:id/vote'],
  [/^\/polls\/[^/]+$/, '/polls/:id'],
  [/^\/creator\/polls\/[^/]+\/(?:cancel|close|unpublish)$/, '/creator/polls/:id/lifecycle-transition'],
  [/^\/creator\/polls\/[^/]+$/, '/creator/polls/:id'],
  [/^\/users\/me\/sessions\/[^/]+$/, '/users/me/sessions/:sessionId'],
  [/^\/admin\/users\/[^/]+\/revoke-sessions$/, '/admin/users/:userId/revoke-sessions'],
  [/^\/admin\/correction-requests\/[^/]+\/(?:review-context|audit-record|decisions|apply)$/, '/admin/correction-requests/:id/:action'],
  [/^\/admin\/suspended-correction-requests\/[^/]+\/apply$/, '/admin/suspended-correction-requests/:id/apply'],
  [/^\/admin\/polls\/[^/]+\/correction-audit$/, '/admin/polls/:id/correction-audit'],
  [/^\/vote\/[^/]+$/, '/vote/:id'],
  [/^\/results\/[^/]+$/, '/results/:id'],
  [/^\/jury\/[^/]+$/, '/jury/:id'],
  [/^\/frontend\//, '/frontend/asset'],
];

const EXACT_PATHS = new Set([
  '/',
  '/health',
  '/health/live',
  '/health/ready',
  '/metrics',
  '/favicon.svg',
  '/login',
  '/login/session',
  '/registration',
  '/profile',
  '/explore',
  '/faq',
  '/governance',
  '/governance-events',
  '/admin',
  '/trust-levels',
  '/my-polls',
  '/polls/new',
  '/polls',
  '/polls/feed',
  '/home/feed',
  '/jury',
  '/jury-assignments',
  '/creator/session',
  '/creator/polls',
  '/users/me',
  '/users/me/profile',
  '/users/me/sessions',
  '/users/me/sessions/revoke-others',
  '/users/me/export',
  '/admin/correction-requests',
  '/admin/suspended-correction-requests',
  '/admin/correction-audit',
]);

export function toHttpRoutePattern(pathname: string): string {
  if (EXACT_PATHS.has(pathname)) {
    return pathname;
  }
  for (const [pattern, replacement] of ROUTE_PATTERNS) {
    if (pattern.test(pathname)) {
      return replacement;
    }
  }
  if (pathname.startsWith('/admin/')) {
    return '/admin/route';
  }
  return 'other';
}

export type RequestLogInput = {
  method: string;
  routePattern: string;
  statusCode: number;
  durationMs: number;
  now?: Date;
};

/**
 * Build one scrubbed request-log record. The record contains only safe
 * fields: method, route pattern, status code, result class, integer
 * duration, and a minute-precision timestamp bucket.
 */
export function buildRequestLogRecord(input: RequestLogInput): unknown {
  const now = input.now ?? new Date();
  const payload = scrubLogPayload(
    {
      event: 'http_request',
      method: input.method,
      route: input.routePattern,
      status_code: input.statusCode,
      result: input.statusCode < 400 ? 'success' : 'error',
      duration_ms: Math.max(0, Math.floor(input.durationMs)),
      minute_bucket: now.toISOString().slice(0, 16),
    },
    { strict: true },
  );
  return payload;
}

/**
 * Emit a request-log record through the provided sink as one JSON line.
 * Fails closed: a payload containing any forbidden key is dropped.
 */
export function emitRequestLogRecord(
  record: unknown,
  sink: (line: string) => void,
): boolean {
  if (payloadContainsForbiddenKey(record)) {
    return false;
  }
  sink(JSON.stringify(record));
  return true;
}
