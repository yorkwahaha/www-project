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

const creatorId = '22222222-2222-4222-8222-222222222222';
const voterA = '33333333-3333-4333-8333-333333333333';
const voterB = '44444444-4444-4444-8444-444444444444';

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
  pollId: string,
  body: unknown,
  headers: Record<string, string> = {},
): Promise<{ status: number; body: Record<string, unknown> }> {
  const response = await fetch(`${baseUrl}/polls/${pollId}/quality-feedback`, {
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

async function addOfficialVoter(
  repository: ReturnType<typeof createInMemoryPollRepository>,
  service: ReturnType<typeof createPollService>,
  pollId: string,
  userId: string,
) {
  await repository.ensureUser(userId, 'Voter');
  repository.setUserTrustLevel(userId, 'official');
  await service.castOfficialVoteByIndex(pollId, userId, 0);
}

async function seedQualityFeedbackRoute(options: { voteAs?: string[] } = {}) {
  const repository = createInMemoryPollRepository();
  const service = createPollService(repository);
  const created = await service.createPoll(
    {
      creatorId,
      title: 'Quality feedback route',
      description: '',
      category: 'general',
      options: ['One', 'Two'],
      eligibleRuleId: null,
      closesAt: new Date(Date.now() + 86_400_000),
      publish: true,
    },
    'Creator',
  );
  for (const userId of options.voteAs ?? []) {
    await addOfficialVoter(repository, service, created.poll_id, userId);
  }
  const server = createHttpServer({ pollService: service });
  return { repository, service, pollId: created.poll_id, server };
}

function expectSuccessBodySafe(body: Record<string, unknown>): void {
  expect(body).toEqual({ ok: true });
  const serialized = JSON.stringify(body);
  expect(serialized).not.toMatch(
    /aggregate_count|threshold_state|bucket_state|ranking|creator_score|creator_punishment|result|option/i,
  );
}

describe('POST /polls/:pollId/quality-feedback', () => {
  beforeEach(() => {
    clearDiagnosticRecordsForTests();
  });

  afterEach(() => {
    clearDiagnosticRecordsForTests();
  });

  it('requires an official vote and writes aggregates once per voter', async () => {
    const { repository, pollId, server } = await seedQualityFeedbackRoute({
      voteAs: [voterA, voterB],
    });

    await withServer(server, async (baseUrl) => {
      const first = await request(
        baseUrl,
        pollId,
        { feedback_tag: '表達清楚' },
        { 'X-User-Id': voterA },
      );
      const duplicate = await request(
        baseUrl,
        pollId,
        { feedback_tag: '值得思考' },
        { 'X-User-Id': voterA },
      );
      const secondVoter = await request(
        baseUrl,
        pollId,
        { feedback_tag: '表達清楚' },
        { 'X-User-Id': voterB },
      );

      expect(first.status).toBe(201);
      expect(duplicate.status).toBe(409);
      expect(duplicate.body.error).toBe('QUALITY_FEEDBACK_DUPLICATE');
      expect(secondVoter.status).toBe(201);
      expectSuccessBodySafe(first.body);
      expectSuccessBodySafe(secondVoter.body);
    });

    expect(repository.qualityFeedbackAggregates.get(`${pollId}:表達清楚`)).toMatchObject({
      aggregate_count: 2,
    });
    expect(repository.qualityFeedbackReceipts.size).toBe(2);
    const diagnostics = JSON.stringify(getDiagnosticRecordsForTests());
    expect(diagnostics).not.toContain('feedback_tag');
    expect(diagnostics).not.toContain('表達清楚');
  });

  it('rejects voters who have not cast an official vote', async () => {
    const { repository, pollId, server } = await seedQualityFeedbackRoute();
    await repository.ensureUser(voterA, 'Voter');
    repository.setUserTrustLevel(voterA, 'official');

    await withServer(server, async (baseUrl) => {
      const response = await request(
        baseUrl,
        pollId,
        { feedback_tag: '表達清楚' },
        { 'X-User-Id': voterA },
      );
      expect(response.status).toBe(403);
      expect(response.body.error).toBe('QUALITY_FEEDBACK_NOT_VOTED');
    });

    expect(repository.qualityFeedbackAggregates.size).toBe(0);
  });

  it('requires auth in production and in the default test resolver', async () => {
    const { service, pollId } = await seedQualityFeedbackRoute({ voteAs: [voterA] });
    const productionServer = createHttpServer({
      pollService: service,
      userAuthResolver: createUserAuthResolver({ mode: 'production' }),
    });
    const testServer = createHttpServer({ pollService: service });

    await withServer(productionServer, async (baseUrl) => {
      const unauthenticated = await request(baseUrl, pollId, {
        feedback_tag: '表達清楚',
      });
      expect(unauthenticated.status).toBe(401);
      expect(unauthenticated.body.error).toBe('AUTH_REQUIRED');
    });

    await withServer(testServer, async (baseUrl) => {
      const anonymous = await request(baseUrl, pollId, { feedback_tag: '表達清楚' });
      expect(anonymous.status).toBe(401);
    });
  });

  it('rejects invalid tag bodies without writing aggregates', async () => {
    const { repository, pollId, server } = await seedQualityFeedbackRoute({
      voteAs: [voterA],
    });

    await withServer(server, async (baseUrl) => {
      for (const body of [
        {},
        { feedback_tag: 1 },
        { feedback_tag: '' },
        { feedback_tag: '不太想答' },
        { feedback_tag: null },
      ]) {
        const response = await request(baseUrl, pollId, body, {
          'X-User-Id': voterA,
        });
        expect(response.status).toBe(400);
        expect(response.body).toMatchObject({ error: 'POLL_VALIDATION' });
      }
    });

    expect(repository.qualityFeedbackAggregates.size).toBe(0);
  });

  it('rejects extra fields, including forbidden linkage fields', async () => {
    const { repository, pollId, server } = await seedQualityFeedbackRoute({
      voteAs: [voterA],
    });

    await withServer(server, async (baseUrl) => {
      for (const field of [
        'option_id',
        'option_index',
        'user_id',
        'session_id',
        'creator_session',
        'vote_token',
        'request_id',
        'device_id',
        'ip_address',
        'user_agent',
        'trace_id',
        'metric_id',
        'error_id',
        'analytics_id',
        'selected_option',
        'threshold_state',
        'bucket_state',
      ]) {
        const response = await request(
          baseUrl,
          pollId,
          {
            feedback_tag: '表達清楚',
            [field]: 'forbidden',
          },
          { 'X-User-Id': voterA },
        );
        expect(response.status, field).toBe(400);
        expect(response.body, field).toMatchObject({ error: 'POLL_VALIDATION' });
      }
    });

    expect(repository.qualityFeedbackAggregates.size).toBe(0);
  });

  it('returns existing not-found style for missing polls after auth', async () => {
    const { repository, server } = await seedQualityFeedbackRoute({ voteAs: [voterA] });

    await withServer(server, async (baseUrl) => {
      const response = await request(
        baseUrl,
        '99999999-9999-4999-8999-999999999999',
        { feedback_tag: '表達清楚' },
        { 'X-User-Id': voterA },
      );

      expect(response.status).toBe(404);
      expect(response.body).toEqual({
        error: 'POLL_NOT_FOUND',
        message: 'Poll not found',
      });
    });

    expect(repository.qualityFeedbackAggregates.size).toBe(0);
  });
});
