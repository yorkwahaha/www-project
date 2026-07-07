import type { IncomingMessage } from 'node:http';

export type HttpRateLimitBucket =
  | 'auth'
  | 'account_write'
  | 'creator_write'
  | 'poll_write'
  | 'admin_write';

export type HttpRateLimitRule = {
  windowMs: number;
  max: number;
};

export type HttpRateLimitOptions = {
  clock?: () => number;
  rules?: Partial<Record<HttpRateLimitBucket, HttpRateLimitRule>>;
};

export type HttpRateLimitResult =
  | { allowed: true }
  | { allowed: false; retryAfterSeconds: number };

export type HttpRateLimiter = {
  check(req: IncomingMessage, bucket: HttpRateLimitBucket): HttpRateLimitResult;
};

const DEFAULT_RATE_LIMIT_RULES: Record<HttpRateLimitBucket, HttpRateLimitRule> = {
  auth: { windowMs: 60_000, max: 300 },
  account_write: { windowMs: 60_000, max: 30 },
  creator_write: { windowMs: 60_000, max: 60 },
  poll_write: { windowMs: 60_000, max: 120 },
  admin_write: { windowMs: 60_000, max: 120 },
};

type RateLimitEntry = {
  windowStartMs: number;
  count: number;
};

export function createHttpRateLimiter(
  options: HttpRateLimitOptions = {},
): HttpRateLimiter {
  const clock = options.clock ?? Date.now;
  const rules = { ...DEFAULT_RATE_LIMIT_RULES, ...options.rules };
  const entries = new Map<string, RateLimitEntry>();

  return {
    check(req, bucket) {
      const rule = rules[bucket];
      assertValidRule(bucket, rule);

      const now = clock();
      const key = `${bucket}:${resolveClientRateLimitKey(req)}`;
      const existing = entries.get(key);
      const windowExpired =
        existing === undefined || now >= existing.windowStartMs + rule.windowMs;
      const entry = windowExpired
        ? { windowStartMs: now, count: 0 }
        : existing;

      entry.count += 1;
      entries.set(key, entry);

      if (entry.count <= rule.max) {
        return { allowed: true };
      }

      return {
        allowed: false,
        retryAfterSeconds: Math.max(
          1,
          Math.ceil((entry.windowStartMs + rule.windowMs - now) / 1000),
        ),
      };
    },
  };
}

function resolveClientRateLimitKey(req: IncomingMessage): string {
  return req.socket.remoteAddress ?? 'unknown';
}

function assertValidRule(bucket: HttpRateLimitBucket, rule: HttpRateLimitRule): void {
  if (
    !Number.isInteger(rule.windowMs) ||
    rule.windowMs <= 0 ||
    !Number.isInteger(rule.max) ||
    rule.max <= 0
  ) {
    throw new Error(`Invalid HTTP rate limit rule for ${bucket}`);
  }
}