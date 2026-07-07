import type { IncomingMessage } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createPostgresHttpRateLimiter } from '../../src/http/rate-limit.js';
import {
  applyMigrations,
  createIntegrationPool,
  truncateBusinessTables,
} from '../helpers/pg-integration.js';

function requestFrom(remoteAddress: string): IncomingMessage {
  return {
    headers: {},
    socket: { remoteAddress },
  } as IncomingMessage;
}

describe('PostgreSQL HTTP rate limiter integration', () => {
  const pool = createIntegrationPool();

  beforeAll(async () => {
    await applyMigrations();
  });

  beforeEach(async () => {
    await truncateBusinessTables(pool);
  });

  afterAll(async () => {
    await pool.end();
  });

  it('shares counters across instances without storing raw client addresses', async () => {
    const firstInstance = createPostgresHttpRateLimiter(pool, {
      clock: () => 1_000,
      rules: { auth: { windowMs: 60_000, max: 1 } },
    });
    const secondInstance = createPostgresHttpRateLimiter(pool, {
      clock: () => 1_000,
      rules: { auth: { windowMs: 60_000, max: 1 } },
    });

    await expect(firstInstance.check(requestFrom('203.0.113.30'), 'auth')).resolves.toEqual({
      allowed: true,
    });
    const second = await secondInstance.check(requestFrom('203.0.113.30'), 'auth');

    expect(second).toMatchObject({ allowed: false, retryAfterSeconds: 60 });
    const rows = await pool.query<{
      bucket: string;
      client_key_sha256: string;
      request_count: number;
    }>(
      `SELECT bucket, client_key_sha256, request_count
       FROM http_rate_limit_counters`,
    );
    expect(rows.rows).toHaveLength(1);
    expect(rows.rows[0]).toMatchObject({ bucket: 'auth', request_count: 2 });
    expect(rows.rows[0]!.client_key_sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(rows.rows[0]!.client_key_sha256).not.toContain('203.0.113.30');
  });

  it('resets expired windows atomically', async () => {
    let now = 1_000;
    const limiter = createPostgresHttpRateLimiter(pool, {
      clock: () => now,
      rules: { poll_write: { windowMs: 60_000, max: 1 } },
    });

    await limiter.check(requestFrom('203.0.113.31'), 'poll_write');
    await expect(limiter.check(requestFrom('203.0.113.31'), 'poll_write')).resolves.toMatchObject({
      allowed: false,
    });

    now += 60_000;
    await expect(limiter.check(requestFrom('203.0.113.31'), 'poll_write')).resolves.toEqual({
      allowed: true,
    });
    const rows = await pool.query<{ request_count: number }>(
      `SELECT request_count FROM http_rate_limit_counters WHERE bucket = 'poll_write'`,
    );
    expect(rows.rows[0]!.request_count).toBe(1);
  });
});