import type { Server } from 'node:http';
import { describe, expect, it } from 'vitest';
import { createUserAuthResolver } from '../../src/auth/user-auth-resolver.js';
import { createHttpServer } from '../../src/http/server.js';
import { createInMemoryPollRepository } from '../../src/polls/in-memory-repository.js';
import { createPollService } from '../../src/polls/service.js';

const lowTrustUserId = '22222222-2222-4222-8222-222222222222';
const creatorId = '11111111-1111-4111-8111-111111111111';
const NOT_FOUND = {
  error: 'NOT_FOUND',
  message: 'Not found',
} as const;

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

async function seedReferenceAnswer() {
  const repository = createInMemoryPollRepository();
  await repository.ensureUser(lowTrustUserId, 'Low trust');
  const service = createPollService(repository);
  const created = await service.createPoll(
    {
      creatorId,
      title: 'G2 reference answer closed',
      description: '',
      category: 'general',
      options: ['One', 'Two'],
      eligibleRuleId: null,
      closesAt: new Date(Date.now() + 86_400_000),
      publish: true,
    },
    'Creator',
  );
  const [option] = await repository.listOptionsByPollId(created.poll_id);
  return { repository, service, pollId: created.poll_id, optionId: option!.id };
}

async function postReferenceAnswer(
  baseUrl: string,
  pollId: string,
  optionId: string,
  headers: Record<string, string> = {},
) {
  const response = await fetch(`${baseUrl}/polls/${pollId}/reference-answer`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
    body: JSON.stringify({ option_id: optionId }),
  });
  return {
    status: response.status,
    body: (await response.json()) as Record<string, unknown>,
  };
}

describe('G2 public reference-answer closed', () => {
  it('returns 404 in production even with X-User-Id or a trusted verifier', async () => {
    const { repository, service, pollId, optionId } = await seedReferenceAnswer();
    const productionResolver = createUserAuthResolver({
      mode: 'production',
      trustedCredentialVerifier: () => ({ user_id: lowTrustUserId }),
    });
    const server = createHttpServer({
      pollService: service,
      userAuthResolver: productionResolver,
    });

    await withServer(server, async (baseUrl) => {
      const spoofed = await postReferenceAnswer(baseUrl, pollId, optionId, {
        'X-User-Id': lowTrustUserId,
      });
      const verified = await postReferenceAnswer(baseUrl, pollId, optionId);

      expect(spoofed).toEqual({ status: 404, body: NOT_FOUND });
      expect(verified).toEqual(spoofed);
      expect(JSON.stringify(spoofed.body)).not.toContain(optionId);
      expect(JSON.stringify(spoofed.body)).not.toMatch(/option_id/i);
      expect(repository.referenceAnswerTokens.size).toBe(0);
    });
  });

  it('keeps the test resolver path for internal reference-answer checks', async () => {
    const { repository, service, pollId, optionId } = await seedReferenceAnswer();
    const server = createHttpServer({ pollService: service });

    await withServer(server, async (baseUrl) => {
      const response = await postReferenceAnswer(baseUrl, pollId, optionId, {
        'X-User-Id': lowTrustUserId,
      });

      expect(response.status).toBe(201);
      expect(response.body).toEqual({
        status: 'recorded',
        reference_answered: true,
      });
      expect(repository.referenceAnswerTokens.size).toBe(1);
      expect(repository.voteTokens.size).toBe(0);
    });
  });
});
