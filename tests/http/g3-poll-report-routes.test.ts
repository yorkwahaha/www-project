import type { Server } from 'node:http';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createUserAuthResolver } from '../../src/auth/user-auth-resolver.js';
import { createHttpServer } from '../../src/http/server.js';
import {
  clearDiagnosticRecordsForTests,
  getDiagnosticRecordsForTests,
} from '../../src/logging/safe-diagnostic.js';
import { createInMemoryPollRepository } from '../../src/polls/in-memory-repository.js';
import { createPollService } from '../../src/polls/service.js';

const creatorId = '11111111-1111-4111-8111-111111111111';
const reporterId = '22222222-2222-4222-8222-222222222222';
const now = new Date('2026-08-23T12:00:00.000Z');
const SECRET_TEXT = 'SECRET_REPORT_TEXT_DO_NOT_LOG';

async function withServer<T>(server: Server, run: (baseUrl: string) => Promise<T>) {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('failed to bind test server');
  try {
    return await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  }
}

async function seedReportablePoll() {
  const repository = createInMemoryPollRepository();
  const service = createPollService(repository, { now: () => now });
  await repository.ensureUser(reporterId, 'Reporter');
  repository.setUserTrustLevel(reporterId, 'official');
  repository.setUserCreatedAt(reporterId, new Date(now.getTime() - 25 * 60 * 60 * 1000));
  const created = await service.createPoll(
    {
      creatorId,
      title: 'G3 HTTP report',
      description: '',
      category: 'general',
      options: ['One', 'Two'],
      eligibleRuleId: null,
      closesAt: new Date(now.getTime() + 86_400_000),
      publish: true,
    },
    'Creator',
  );
  return { repository, service, pollId: created.poll_id };
}

async function postReport(
  baseUrl: string,
  pollId: string,
  body: unknown,
  headers: Record<string, string> = {},
) {
  const response = await fetch(`${baseUrl}/polls/${pollId}/reports`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
    body: JSON.stringify(body),
  });
  return {
    status: response.status,
    body: (await response.json()) as Record<string, unknown>,
  };
}

describe('G3 poll report HTTP', () => {
  beforeEach(() => {
    clearDiagnosticRecordsForTests();
  });

  it('serves the poll report frontend module', async () => {
    const server = createHttpServer({
      pollService: createPollService(createInMemoryPollRepository()),
    });

    await withServer(server, async (baseUrl) => {
      const response = await fetch(`${baseUrl}/frontend/poll-report.js`);
      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toContain('text/javascript');
      expect(await response.text()).toContain('mountPollReport');
    });
  });


  afterEach(() => {
    clearDiagnosticRecordsForTests();
  });

  it('requires auth in production and accepts an eligible report without echoing free text', async () => {
    const { repository, service, pollId } = await seedReportablePoll();
    const productionResolver = createUserAuthResolver({ mode: 'production' });
    const productionServer = createHttpServer({
      pollService: service,
      userAuthResolver: productionResolver,
    });
    const testServer = createHttpServer({ pollService: service });

    await withServer(productionServer, async (baseUrl) => {
      const unauthenticated = await postReport(baseUrl, pollId, {
        reason_code: 'spam_or_ads',
      });
      expect(unauthenticated.status).toBe(401);
      expect(unauthenticated.body.error).toBe('AUTH_REQUIRED');
    });

    await withServer(testServer, async (baseUrl) => {
      const created = await postReport(
        baseUrl,
        pollId,
        { reason_code: 'spam_or_ads', reason_text: SECRET_TEXT },
        { 'X-User-Id': reporterId },
      );
      expect(created.status).toBe(201);
      expect(created.body).toEqual({ reported: true });
      expect(JSON.stringify(created.body)).not.toContain(SECRET_TEXT);
      expect(JSON.stringify(created.body)).not.toMatch(/option_id|option_index/);
      expect(repository.pollReports.size).toBe(1);

      const duplicate = await postReport(
        baseUrl,
        pollId,
        { reason_code: 'duplicate' },
        { 'X-User-Id': reporterId },
      );
      expect(duplicate.status).toBe(409);
    });

    const diagnostics = JSON.stringify(getDiagnosticRecordsForTests());
    expect(diagnostics).not.toContain(SECRET_TEXT);
    expect(diagnostics).not.toContain('reason_text');
    expect(diagnostics).toContain('spam_or_ads');
  });

  it('rejects extra option fields and invalid reasons', async () => {
    const { service, pollId } = await seedReportablePoll();
    const server = createHttpServer({ pollService: service });

    await withServer(server, async (baseUrl) => {
      const extra = await postReport(
        baseUrl,
        pollId,
        { reason_code: 'spam_or_ads', option_id: 'opt-secret' },
        { 'X-User-Id': reporterId },
      );
      expect(extra.status).toBe(400);
      expect(JSON.stringify(extra.body)).not.toContain('opt-secret');

      const invalid = await postReport(
        baseUrl,
        pollId,
        { reason_code: 'unfair_result' },
        { 'X-User-Id': reporterId },
      );
      expect(invalid.status).toBe(400);
    });
  });
});
