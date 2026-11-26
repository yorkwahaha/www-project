import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  readPgConnectionTimeoutMs,
  readPgReadyTimeoutMs,
  reportPoolError,
} from '../../src/db/client.js';

describe('postgres client bounds', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('defaults connection wait to 5 seconds and ignores invalid values', () => {
    expect(readPgConnectionTimeoutMs({})).toBe(5_000);
    expect(readPgConnectionTimeoutMs({ WWW_PG_CONNECTION_TIMEOUT_MS: '1500' })).toBe(1500);
    expect(readPgConnectionTimeoutMs({ WWW_PG_CONNECTION_TIMEOUT_MS: '0' })).toBe(5_000);
    expect(readPgConnectionTimeoutMs({ WWW_PG_CONNECTION_TIMEOUT_MS: '-1' })).toBe(5_000);
    expect(readPgConnectionTimeoutMs({ WWW_PG_CONNECTION_TIMEOUT_MS: '1.5' })).toBe(5_000);
  });

  it('defaults readiness wait to 2 seconds', () => {
    expect(readPgReadyTimeoutMs({})).toBe(2_000);
    expect(readPgReadyTimeoutMs({ WWW_PG_READY_TIMEOUT_MS: '750' })).toBe(750);
    expect(readPgReadyTimeoutMs({ WWW_PG_READY_TIMEOUT_MS: '' })).toBe(2_000);
  });

  it('reports a pool error without the driver text, SQL, or secret', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    reportPoolError();
    const secret = 'supersecret-db-password';
    const written = JSON.stringify(error.mock.calls);
    expect(error).toHaveBeenCalledTimes(1);
    expect(written).toContain('database pool error');
    expect(written).not.toContain(secret);
    expect(written).not.toContain('SELECT');
    expect(written).not.toContain('postgres://');
  });
});
