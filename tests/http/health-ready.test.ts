import type { Server } from 'node:http';
import { describe, expect, it } from 'vitest';
import { createHttpServer } from '../../src/http/server.js';
import { getHealthStatus } from '../../src/milestone.js';
import { createInMemoryPollRepository } from '../../src/polls/in-memory-repository.js';
import { createPollService } from '../../src/polls/service.js';

async function withServer<T>(
  server: Server,
  run: (baseUrl: string) => Promise<T>,
): Promise<T> {
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('failed to bind test server');
  }
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    return await run(baseUrl);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
}

async function request(
  baseUrl: string,
  path: string,
): Promise<{ status: number; body: Record<string, unknown>; raw: string }> {
  const response = await fetch(`${baseUrl}${path}`);
  const raw = await response.text();
  const body = JSON.parse(raw) as Record<string, unknown>;
  return { status: response.status, body, raw };
}

function testServer(checkReady?: () => Promise<boolean>): Server {
  const repository = createInMemoryPollRepository();
  return createHttpServer({
    pollService: createPollService(repository),
    ...(checkReady === undefined ? {} : { checkReady }),
  });
}

describe('GET /health/ready', () => {
  it('keeps GET /health as the liveness payload', async () => {
    await withServer(testServer(async () => true), async (baseUrl) => {
      const response = await request(baseUrl, '/health');
      expect(response.status).toBe(200);
      expect(response.body).toEqual(getHealthStatus());
    });
  });

  it('answers /health/live even when readiness fails', async () => {
    await withServer(
      testServer(async () => {
        throw new Error('database down');
      }),
      async (baseUrl) => {
        const live = await request(baseUrl, '/health/live');
        expect(live.status).toBe(200);
        expect(live.body).toEqual({ status: 'ok' });

        const ready = await request(baseUrl, '/health/ready');
        expect(ready.status).toBe(503);
      },
    );
  });

  it('returns 200 when the probe succeeds', async () => {
    await withServer(testServer(async () => true), async (baseUrl) => {
      const response = await request(baseUrl, '/health/ready');
      expect(response.status).toBe(200);
      expect(response.body).toEqual({ status: 'ready' });
    });
  });

  it('returns 503 without a probe and does not require a database', async () => {
    await withServer(testServer(), async (baseUrl) => {
      const response = await request(baseUrl, '/health/ready');
      expect(response.status).toBe(503);
      expect(response.body).toEqual({ status: 'unavailable' });
    });
  });

  it('returns 503 and hides driver errors, SQL, and secrets', async () => {
    const secret = 'supersecret-db-password';
    const sql = 'SELECT hidden_option FROM poll_option_vote_counters';
    await withServer(
      testServer(async () => {
        throw new Error(`postgres://app:${secret}@db/www ${sql}`);
      }),
      async (baseUrl) => {
        const response = await request(baseUrl, '/health/ready');
        expect(response.status).toBe(503);
        expect(response.body).toEqual({ status: 'unavailable' });
        expect(response.raw).not.toContain(secret);
        expect(response.raw).not.toContain(sql);
        expect(response.raw).not.toContain('postgres://');
      },
    );
  });
});
