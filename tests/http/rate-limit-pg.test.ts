import type { IncomingMessage } from 'node:http';
import { describe, expect, it } from 'vitest';
import { createPostgresHttpRateLimiter } from '../../src/http/rate-limit.js';

type CounterRow = {
  window_start_ms: number;
  request_count: number;
};

class FakePgRateLimitTable {
  readonly counters = new Map<string, CounterRow>();
  readonly keyHashes: string[] = [];

  async query<T>(_: string, params?: unknown[]): Promise<{ rows: T[] }> {
    const [bucket, clientKeyHash, now, windowMs] = params as [
      string,
      string,
      number,
      number,
    ];
    expect(clientKeyHash).toMatch(/^[0-9a-f]{64}$/);
    expect(clientKeyHash).not.toContain('203.0.113.9');
    this.keyHashes.push(clientKeyHash);

    const key = `${bucket}:${clientKeyHash}`;
    const existing = this.counters.get(key);
    const expired = !existing || existing.window_start_ms + windowMs <= now;
    const next = expired
      ? { window_start_ms: now, request_count: 1 }
      : {
          window_start_ms: existing.window_start_ms,
          request_count: existing.request_count + 1,
        };
    this.counters.set(key, next);
    return { rows: [next as T] };
  }
}

function requestFrom(remoteAddress: string): IncomingMessage {
  return {
    headers: {},
    socket: { remoteAddress },
  } as IncomingMessage;
}

describe('PostgreSQL HTTP rate limiting', () => {
  it('shares counters across limiter instances through the database key', async () => {
    const table = new FakePgRateLimitTable();
    const firstInstance = createPostgresHttpRateLimiter(table, {
      clock: () => 1_000,
      rules: { auth: { windowMs: 60_000, max: 1 } },
    });
    const secondInstance = createPostgresHttpRateLimiter(table, {
      clock: () => 1_000,
      rules: { auth: { windowMs: 60_000, max: 1 } },
    });

    await expect(firstInstance.check(requestFrom('203.0.113.9'), 'auth')).resolves.toEqual({
      allowed: true,
    });
    await expect(secondInstance.check(requestFrom('203.0.113.9'), 'auth')).resolves.toEqual({
      allowed: false,
      clientKeyHash: table.keyHashes[0],
      retryAfterSeconds: 60,
    });
    expect(table.counters.size).toBe(1);
  });

  it('resets the stored window after expiration', async () => {
    let now = 1_000;
    const table = new FakePgRateLimitTable();
    const limiter = createPostgresHttpRateLimiter(table, {
      clock: () => now,
      rules: { poll_write: { windowMs: 60_000, max: 1 } },
    });

    await limiter.check(requestFrom('203.0.113.10'), 'poll_write');
    await expect(limiter.check(requestFrom('203.0.113.10'), 'poll_write')).resolves.toMatchObject({
      allowed: false,
    });
    now += 60_000;

    await expect(limiter.check(requestFrom('203.0.113.10'), 'poll_write')).resolves.toEqual({
      allowed: true,
    });
  });
});