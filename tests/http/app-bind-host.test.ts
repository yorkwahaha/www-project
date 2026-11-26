import type { Server } from 'node:http';
import { Server as HttpServer } from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, createAppWithPollService } from '../../src/app.js';
import { closePool } from '../../src/db/client.js';
import { createInMemoryPollRepository } from '../../src/polls/in-memory-repository.js';
import { createPollService } from '../../src/polls/service.js';

const ADMIN_JSON = JSON.stringify([
  {
    token_sha256: '0000000000000000000000000000000000000000000000000000000000000000',
    admin_user_id: '00000000-0000-4000-8000-000000000000',
    role: 'admin',
    permissions: [],
  },
]);

function stubRuntimeEnv(host: string | undefined): void {
  vi.stubEnv('APP_ENV', 'production');
  vi.stubEnv('DATABASE_URL', 'postgres://preflight:preflight@127.0.0.1:55432/www_test');
  vi.stubEnv('ADMIN_AUTH_CREDENTIALS_JSON', ADMIN_JSON);
  vi.stubEnv('USER_AUTH_CREDENTIALS_JSON', undefined);
  vi.stubEnv('CREATOR_SESSION_ALLOWED_ORIGINS_JSON', undefined);
  vi.stubEnv('CREATOR_SESSION_ALLOW_INSECURE_COOKIE', undefined);
  vi.stubEnv('CREATOR_SESSION_LOCAL_TEST_ISSUER_ENABLED', undefined);
  vi.stubEnv('LOGIN_SESSION_ALLOWED_ORIGINS_JSON', undefined);
  vi.stubEnv('WWW_BIND_HOST', host);
}

function startWithPollService(): Server {
  return createAppWithPollService(
    createPollService(createInMemoryPollRepository()),
  ).startHttpServer(0);
}

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  await closePool();
});

describe('unit spy: blank WWW_BIND_HOST keeps listen(port)', () => {
  it.each([
    ['unset', undefined],
    ['empty', ''],
    ['whitespace', '   '],
  ] as const)('createApp %s', (_label, host) => {
    stubRuntimeEnv(host);
    const listen = vi.spyOn(HttpServer.prototype, 'listen').mockImplementation(function (this: Server) {
      return this;
    });
    createApp().startHttpServer(0);
    expect(listen).toHaveBeenCalledTimes(1);
    expect(listen.mock.calls[0]).toEqual([0]);
  });

  it.each([
    ['unset', undefined],
    ['empty', ''],
    ['whitespace', '   '],
  ] as const)('createAppWithPollService %s', (_label, host) => {
    stubRuntimeEnv(host);
    const listen = vi.spyOn(HttpServer.prototype, 'listen').mockImplementation(function (this: Server) {
      return this;
    });
    startWithPollService();
    expect(listen).toHaveBeenCalledTimes(1);
    expect(listen.mock.calls[0]).toEqual([0]);
  });
});

describe('real listen when WWW_BIND_HOST is 127.0.0.1', () => {
  async function expectLoopback(start: () => Server): Promise<void> {
    stubRuntimeEnv('127.0.0.1');
    const server = start();
    try {
      if (!server.listening) {
        await new Promise<void>((resolve, reject) => {
          server.once('listening', () => resolve());
          server.once('error', reject);
        });
      }
      const address = server.address();
      expect(address).toMatchObject({ address: '127.0.0.1' });
    } finally {
      if (server.listening) {
        await new Promise<void>((resolve, reject) => {
          server.close((err) => (err ? reject(err) : resolve()));
        });
      }
    }
  }

  it('createApp reports 127.0.0.1', async () => {
    await expectLoopback(() => createApp().startHttpServer(0));
  });

  it('createAppWithPollService reports 127.0.0.1', async () => {
    await expectLoopback(startWithPollService);
  });
});
