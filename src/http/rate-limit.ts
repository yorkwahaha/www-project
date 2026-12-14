import type { IncomingMessage } from 'node:http';
import { createHash } from 'node:crypto';
import { isIP } from 'node:net';
import type { Pool } from 'pg';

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
  trustedProxy?: {
    trustedProxyIps?: readonly string[];
  };
};

export type HttpRateLimitResult =
  | { allowed: true }
  | { allowed: false; retryAfterSeconds: number; clientKeyHash: string };

export type HttpRateLimiter = {
  check(req: IncomingMessage, bucket: HttpRateLimitBucket): Promise<HttpRateLimitResult>;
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
  const trustedProxyMatcher = createTrustedProxyMatcher(
    options.trustedProxy?.trustedProxyIps,
  );

  return {
    async check(req, bucket) {
      const rule = rules[bucket];
      assertValidRule(bucket, rule);

      const now = clock();
      const clientKeyHash = hashRateLimitKey(
        resolveClientRateLimitKey(req, trustedProxyMatcher),
      );
      const key = `${bucket}:${clientKeyHash}`;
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
        clientKeyHash,
        retryAfterSeconds: Math.max(
          1,
          Math.ceil((entry.windowStartMs + rule.windowMs - now) / 1000),
        ),
      };
    },
  };
}

export function createPostgresHttpRateLimiter(
  pool: Pick<Pool, 'query'>,
  options: HttpRateLimitOptions = {},
): HttpRateLimiter {
  const clock = options.clock ?? Date.now;
  const rules = { ...DEFAULT_RATE_LIMIT_RULES, ...options.rules };
  const trustedProxyMatcher = createTrustedProxyMatcher(
    options.trustedProxy?.trustedProxyIps,
  );

  return {
    async check(req, bucket) {
      const rule = rules[bucket];
      assertValidRule(bucket, rule);

      const now = clock();
      const clientKeyHash = hashRateLimitKey(
        resolveClientRateLimitKey(req, trustedProxyMatcher),
      );
      const { rows } = await pool.query<{
        window_start_ms: string | number;
        request_count: string | number;
      }>(
        `INSERT INTO http_rate_limit_counters (
           bucket,
           client_key_sha256,
           window_start_ms,
           request_count,
           expires_at
         )
         VALUES ($1, $2, $3::bigint, 1, to_timestamp(($3::bigint + $4::bigint) / 1000.0))
         ON CONFLICT (bucket, client_key_sha256) DO UPDATE
         SET
           window_start_ms = CASE
             WHEN http_rate_limit_counters.window_start_ms + $4::bigint <= $3::bigint
               THEN EXCLUDED.window_start_ms
             ELSE http_rate_limit_counters.window_start_ms
           END,
           request_count = CASE
             WHEN http_rate_limit_counters.window_start_ms + $4::bigint <= $3::bigint
               THEN 1
             ELSE http_rate_limit_counters.request_count + 1
           END,
           expires_at = CASE
             WHEN http_rate_limit_counters.window_start_ms + $4::bigint <= $3::bigint
               THEN EXCLUDED.expires_at
             ELSE http_rate_limit_counters.expires_at
           END,
           updated_at = NOW()
         RETURNING window_start_ms, request_count`,
        [bucket, clientKeyHash, now, rule.windowMs],
      );
      const row = rows[0];
      if (!row) {
        throw new Error('PostgreSQL HTTP rate limiter returned no counter row');
      }

      const windowStartMs = Number(row.window_start_ms);
      const requestCount = Number(row.request_count);
      if (requestCount <= rule.max) {
        return { allowed: true };
      }

      return {
        allowed: false,
        clientKeyHash,
        retryAfterSeconds: Math.max(
          1,
          Math.ceil((windowStartMs + rule.windowMs - now) / 1000),
        ),
      };
    },
  };
}

export function createHttpRateLimitOptionsFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): HttpRateLimitOptions {
  return {
    trustedProxy: {
      trustedProxyIps: parseTrustedProxyIps(env.TRUSTED_PROXY_IPS),
    },
  };
}

function resolveClientRateLimitKey(
  req: IncomingMessage,
  trustedProxyMatcher: TrustedProxyMatcher,
): string {
  const remoteAddress = normalizeIpAddress(req.socket.remoteAddress);
  if (remoteAddress && isTrustedProxyIp(remoteAddress, trustedProxyMatcher)) {
    return resolveForwardedClientIp(req) ?? remoteAddress;
  }
  return remoteAddress ?? 'unknown';
}

function resolveForwardedClientIp(req: IncomingMessage): string | null {
  const forwarded = firstHeaderValue(req.headers.forwarded);
  const forwardedFor = forwarded
    ?.split(',')[0]
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.toLowerCase().startsWith('for='));
  if (forwardedFor) {
    const normalized = normalizeIpAddress(forwardedFor.slice(4));
    if (normalized) {
      return normalized;
    }
  }

  const xForwardedFor = firstHeaderValue(req.headers['x-forwarded-for']);
  if (!xForwardedFor) {
    return null;
  }
  return normalizeIpAddress(xForwardedFor.split(',')[0]);
}

function firstHeaderValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

type TrustedProxyCidr = {
  bits: 32 | 128;
  mask: bigint;
  network: bigint;
};

export type TrustedProxyMatcher = {
  exact: ReadonlySet<string>;
  cidrs: readonly TrustedProxyCidr[];
};

/**
 * Trusted proxy entries are exact IPs or CIDR ranges (e.g. 172.28.0.0/16
 * for a compose network). Invalid entries are dropped, matching the
 * previous exact-only behavior: an untrusted peer simply has its
 * forwarded headers ignored.
 */
function createTrustedProxyMatcher(
  values: readonly string[] | undefined,
): TrustedProxyMatcher {
  const exact = new Set<string>();
  const cidrs: TrustedProxyCidr[] = [];
  for (const raw of values ?? []) {
    const parsed = parseTrustedProxyEntry(raw);
    if (parsed === null) {
      continue;
    }
    if ('exact' in parsed) {
      exact.add(parsed.exact);
    } else {
      cidrs.push(parsed);
    }
  }
  return { exact, cidrs };
}

function parseTrustedProxyEntry(raw: string): TrustedProxyCidr | { exact: string } | null {
  const entry = raw.trim();
  if (!entry) {
    return null;
  }
  if (!entry.includes('/')) {
    const exact = normalizeIpAddress(entry);
    return exact === null ? null : { exact };
  }
  const slashIndex = entry.lastIndexOf('/');
  const addressPart = entry.slice(0, slashIndex);
  const prefixPart = entry.slice(slashIndex + 1);
  if (!/^\d+$/.test(prefixPart)) {
    return null;
  }
  const prefix = Number(prefixPart);
  const address = normalizeIpAddress(addressPart);
  if (address === null) {
    return null;
  }
  const bits = address.includes(':') ? 128 : 32;
  if (prefix < 0 || prefix > bits) {
    return null;
  }
  const mask = prefix === 0 ? 0n : (((1n << BigInt(bits)) - 1n) << BigInt(bits - prefix)) & ((1n << BigInt(bits)) - 1n);
  const network = ipToBigInt(address) & mask;
  return { bits: bits as 32 | 128, mask, network };
}

function isTrustedProxyIp(ip: string, matcher: TrustedProxyMatcher): boolean {
  if (matcher.exact.has(ip)) {
    return true;
  }
  const bits = ip.includes(':') ? 128 : 32;
  const value = ipToBigInt(ip);
  for (const cidr of matcher.cidrs) {
    if (cidr.bits === bits && (value & cidr.mask) === cidr.network) {
      return true;
    }
  }
  return false;
}

function ipToBigInt(ip: string): bigint {
  if (!ip.includes(':')) {
    return ip
      .split('.')
      .reduce((acc, octet) => (acc << 8n) | BigInt(Number(octet)), 0n);
  }
  const halves = ip.split('::');
  const head = halves[0] ? halves[0].split(':').filter(Boolean) : [];
  const tail = halves.length > 1 && halves[1] ? halves[1].split(':').filter(Boolean) : [];
  const expandV4 = (parts: string[]): string[] => {
    const last = parts[parts.length - 1];
    if (last && last.includes('.')) {
      const octets = last.split('.').map((octet) => Number(octet));
      return [
        ...parts.slice(0, -1),
        ((octets[0]! << 8) | octets[1]!).toString(16),
        ((octets[2]! << 8) | octets[3]!).toString(16),
      ];
    }
    return parts;
  };
  const headParts = expandV4(head);
  const tailParts = expandV4(tail);
  const missing = Math.max(0, 8 - headParts.length - tailParts.length);
  const groups = [...headParts, ...Array.from({ length: missing }, () => '0'), ...tailParts];
  return groups.reduce(
    (acc, group) => (acc << 16n) | BigInt(Number.parseInt(group, 16)),
    0n,
  );
}

function parseTrustedProxyIps(value: string | undefined): string[] {
  if (!value?.trim()) {
    return [];
  }
  return value.split(',').map((entry) => entry.trim()).filter(Boolean);
}

function normalizeIpAddress(value: string | undefined): string | null {
  if (!value) {
    return null;
  }
  let normalized = value.trim().replace(/^"|"$/g, '');
  if (normalized.startsWith('[')) {
    const closingBracket = normalized.indexOf(']');
    normalized = closingBracket === -1 ? normalized : normalized.slice(1, closingBracket);
  } else if (/^\d{1,3}(?:\.\d{1,3}){3}:\d+$/.test(normalized)) {
    normalized = normalized.slice(0, normalized.lastIndexOf(':'));
  }
  if (normalized.toLowerCase().startsWith('::ffff:')) {
    normalized = normalized.slice(7);
  }
  return isIP(normalized) ? normalized.toLowerCase() : null;
}

function hashRateLimitKey(value: string): string {
  return createHash('sha256').update(value).digest('hex');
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