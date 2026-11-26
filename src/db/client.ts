import pg from 'pg';

const { Pool } = pg;

const DEFAULT_CONNECTION_TIMEOUT_MS = 5_000;
const DEFAULT_READY_TIMEOUT_MS = 2_000;

let pool: pg.Pool | null = null;

type TimeoutEnv = {
  WWW_PG_CONNECTION_TIMEOUT_MS?: string;
  WWW_PG_READY_TIMEOUT_MS?: string;
};

/**
 * node-pg defaults connectionTimeoutMillis to 0, which waits forever.
 * Five seconds covers a cold local or Docker connect without hanging probes.
 * Non-positive or non-integer values fall back to the default.
 */
export function readPgConnectionTimeoutMs(
  env: TimeoutEnv = process.env,
): number {
  return readPositiveIntegerMs(
    env.WWW_PG_CONNECTION_TIMEOUT_MS,
    DEFAULT_CONNECTION_TIMEOUT_MS,
  );
}

/**
 * Bounds only the readiness SELECT. It is not applied to vote queries.
 * Two seconds fails a dead database before a load balancer gives up.
 */
export function readPgReadyTimeoutMs(env: TimeoutEnv = process.env): number {
  return readPositiveIntegerMs(env.WWW_PG_READY_TIMEOUT_MS, DEFAULT_READY_TIMEOUT_MS);
}

export function getPool(): pg.Pool {
  if (!pool) {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) {
      throw new Error('DATABASE_URL is required');
    }
    pool = new Pool({
      connectionString: databaseUrl,
      connectionTimeoutMillis: readPgConnectionTimeoutMs(),
    });
    pool.on('error', () => {
      reportPoolError();
    });
  }
  return pool;
}

/** Fixed pool message. The driver error is not written. */
export function reportPoolError(): void {
  console.error('database pool error');
}

/**
 * Readiness probe. Failure is a boolean, not an error payload.
 * A timed-out query is swallowed so it cannot surface SQL or parameters.
 */
export async function checkDatabaseReady(): Promise<boolean> {
  const timeoutMs = readPgReadyTimeoutMs();
  const query = getPool().query('SELECT 1').then(
    () => true,
    () => false,
  );
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      query,
      new Promise<boolean>((resolve) => {
        timer = setTimeout(() => resolve(false), timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

export async function closePool(): Promise<void> {
  const current = pool;
  pool = null;
  if (!current) {
    return;
  }
  try {
    await current.end();
  } catch {
    // Driver failures can include the connection string. Do not rethrow or log them.
  }
}

function readPositiveIntegerMs(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === '') {
    return fallback;
  }
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    return fallback;
  }
  return value;
}
