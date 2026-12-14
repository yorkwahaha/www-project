import { describe, expect, it } from 'vitest';
import type { TrustedCredentialVerifier } from '../../src/auth/user-auth-resolver.js';
import { createHttpServer } from '../../src/http/server.js';
import { createInMemoryPollRepository } from '../../src/polls/in-memory-repository.js';
import { createPollService } from '../../src/polls/service.js';
import { withServer } from './helpers/admin-http-fixture.js';

const userId = '11111111-1111-4111-8111-111111111111';
const secondUserId = '22222222-2222-4222-8222-222222222222';
const registrationOrigin = 'https://www.test';
const registrationToken = 'trusted-registration-token';
const validBody = {
  display_name: 'Registered User',
  birth_year_month: '1998-07',
  residential_region: 'TW-TPE',
};

function createRegistrationServer(options: {
  clock: () => number;
  verifier?: TrustedCredentialVerifier;
  trustedProxyIps?: readonly string[];
}) {
  const repository = createInMemoryPollRepository();
  const verifier = options.verifier ?? ((req) => {
    return req.headers.authorization === `Bearer ${registrationToken}`
      ? { user_id: userId }
      : null;
  });

  return createHttpServer({
    pollService: createPollService(repository),
    registration: {
      repository,
      trustedCredentialVerifier: verifier,
      config: { allowedOrigins: new Set([registrationOrigin]) },
    },
    rateLimit: {
      clock: options.clock,
      rules: { auth: { windowMs: 60_000, max: 1 } },
      trustedProxy: { trustedProxyIps: options.trustedProxyIps },
    },
  });
}

async function postRegistration(
  baseUrl: string,
  options: {
    token?: string;
    forwardedFor?: string;
    forwarded?: string;
    body?: unknown;
  } = {},
): Promise<{
  status: number;
  body: Record<string, unknown>;
  retryAfter: string | null;
}> {
  const response = await fetch(`${baseUrl}/registration`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: registrationOrigin,
      Authorization: `Bearer ${options.token ?? registrationToken}`,
      ...(options.forwardedFor === undefined
        ? {}
        : { 'X-Forwarded-For': options.forwardedFor }),
      ...(options.forwarded === undefined
        ? {}
        : { Forwarded: options.forwarded }),
    },
    body: JSON.stringify(options.body ?? validBody),
  });
  return {
    status: response.status,
    body: (await response.json()) as Record<string, unknown>,
    retryAfter: response.headers.get('retry-after'),
  };
}

describe('HTTP runtime rate limiting', () => {
  it('limits repeated auth mutations before route-specific handling', async () => {
    const server = createRegistrationServer({ clock: () => 1_000 });

    await withServer(server, async (baseUrl) => {
      const first = await postRegistration(baseUrl);
      const second = await postRegistration(baseUrl, { token: 'invalid-token' });

      expect(first.status).toBe(201);
      expect(second.status).toBe(429);
      expect(second.retryAfter).toBe('60');
      expect(second.body).toEqual({
        error: 'RATE_LIMITED',
        message: 'Too many requests. Please wait and try again.',
      });
    });
  });

  it('resets the bucket after the configured window', async () => {
    let now = 1_000;
    const verifier: TrustedCredentialVerifier = (req) => {
      const authorization = req.headers.authorization;
      if (authorization === `Bearer ${registrationToken}`) {
        return { user_id: userId };
      }
      if (authorization === 'Bearer second-registration-token') {
        return { user_id: secondUserId };
      }
      return null;
    };
    const server = createRegistrationServer({ clock: () => now, verifier });

    await withServer(server, async (baseUrl) => {
      const first = await postRegistration(baseUrl);
      const second = await postRegistration(baseUrl, {
        token: 'second-registration-token',
      });
      now += 60_000;
      const third = await postRegistration(baseUrl, {
        token: 'second-registration-token',
        body: { ...validBody, display_name: 'Second User' },
      });

      expect(first.status).toBe(201);
      expect(second.status).toBe(429);
      expect(third.status).toBe(201);
    });
  });


  it('uses forwarded client IP only when the socket peer is explicitly trusted', async () => {
    const server = createRegistrationServer({
      clock: () => 1_000,
      trustedProxyIps: ['127.0.0.1', '::1'],
    });

    await withServer(server, async (baseUrl) => {
      const first = await postRegistration(baseUrl, { forwardedFor: '203.0.113.10' });
      const second = await postRegistration(baseUrl, {
        forwardedFor: '203.0.113.11',
        token: 'invalid-token',
      });

      expect(first.status).toBe(201);
      expect(second.status).not.toBe(429);
      expect(second.retryAfter).toBeNull();
    });
  });

  it('trusts forwarded headers from socket peers inside a trusted CIDR range', async () => {
    const server = createRegistrationServer({
      clock: () => 1_000,
      trustedProxyIps: ['127.0.0.0/8'],
    });

    await withServer(server, async (baseUrl) => {
      const first = await postRegistration(baseUrl, { forwardedFor: '203.0.113.10' });
      const second = await postRegistration(baseUrl, {
        forwardedFor: '203.0.113.11',
        token: 'invalid-token',
      });

      expect(first.status).toBe(201);
      expect(second.status).not.toBe(429);
    });
  });

  it('does not trust forwarded headers when the socket peer is outside the CIDR range', async () => {
    const server = createRegistrationServer({
      clock: () => 1_000,
      trustedProxyIps: ['10.0.0.0/8', '172.28.0.0/16', 'not-an-ip', '999.0.0.0/33'],
    });

    await withServer(server, async (baseUrl) => {
      const first = await postRegistration(baseUrl, { forwardedFor: '203.0.113.10' });
      const second = await postRegistration(baseUrl, {
        forwardedFor: '203.0.113.11',
        token: 'invalid-token',
      });

      expect(first.status).toBe(201);
      expect(second.status).toBe(429);
    });
  });

  it('honors the standard Forwarded header from trusted proxies', async () => {
    const server = createRegistrationServer({
      clock: () => 1_000,
      trustedProxyIps: ['127.0.0.1', '::1'],
    });

    await withServer(server, async (baseUrl) => {
      const first = await postRegistration(baseUrl, { forwarded: 'for=203.0.113.20' });
      const second = await postRegistration(baseUrl, {
        forwarded: 'for=203.0.113.21',
        token: 'invalid-token',
      });

      expect(first.status).toBe(201);
      expect(second.status).not.toBe(429);
    });
  });
  it('does not trust spoofed forwarded IP headers for limiter keying', async () => {
    const server = createRegistrationServer({ clock: () => 1_000 });

    await withServer(server, async (baseUrl) => {
      const first = await postRegistration(baseUrl, { forwardedFor: '203.0.113.10' });
      const second = await postRegistration(baseUrl, {
        forwardedFor: '203.0.113.11',
        token: 'invalid-token',
      });

      expect(first.status).toBe(201);
      expect(second.status).toBe(429);
    });
  });
});