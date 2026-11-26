import type { Server } from 'node:http';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createHttpServer } from '../../src/http/server.js';
import {
  clearDiagnosticRecordsForTests,
  getDiagnosticRecordsForTests,
} from '../../src/logging/safe-diagnostic.js';
import { createInMemoryPollRepository } from '../../src/polls/in-memory-repository.js';
import { createPollService } from '../../src/polls/service.js';

const creatorId = '11111111-1111-4111-8111-111111111111';
const now = new Date(Date.now() + 60_000);
const projectionKeys = ['assigned', 'poll_id', 'reason_code'];

function uid(n: number): string {
  return `33333333-3333-4333-8333-${n.toString().padStart(12, '0')}`;
}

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

async function addOfficialUser(
  repository: ReturnType<typeof createInMemoryPollRepository>,
  userId: string,
  name: string,
) {
  await repository.ensureUser(userId, name);
  repository.setUserTrustLevel(userId, 'official');
  repository.setUserCreatedAt(userId, new Date(now.getTime() - 25 * 60 * 60 * 1000));
}

async function seedRound(extraEligible: number, upholdRoundOne: boolean) {
  const repository = createInMemoryPollRepository();
  const service = createPollService(repository, {
    now: () => now,
    pickSeatIds: (ids, count) => [...ids].slice(0, count),
  });
  const created = await service.createPoll(
    {
      creatorId,
      title: 'G6 HTTP jury',
      description: '',
      category: 'general',
      options: ['One', 'Two'],
      eligibleRuleId: null,
      closesAt: new Date(now.getTime() + 86_400_000),
      publish: true,
    },
    'Creator',
  );
  for (let index = 1; index <= 5; index += 1) {
    await addOfficialUser(repository, uid(index), `Reporter ${index}`);
  }
  for (let index = 0; index < extraEligible; index += 1) {
    await addOfficialUser(repository, uid(10 + index), `Juror ${index}`);
  }
  for (let index = 1; index <= 5; index += 1) {
    await service.submitPollReport(created.poll_id, uid(index), 'spam_or_ads', null);
  }
  if (upholdRoundOne) {
    for (let index = 0; index < 7; index += 1) {
      const judgment = index < 5 ? 'uphold' : 'reject';
      await service.submitJuryJudgment(created.poll_id, uid(10 + index), judgment);
    }
  }
  return { service, pollId: created.poll_id };
}

describe('G6 F06 assignment HTTP RED', () => {
  beforeEach(() => {
    clearDiagnosticRecordsForTests();
  });
  afterEach(() => {
    clearDiagnosticRecordsForTests();
  });

  it('RED round 1 HTTP assignment omits round', async () => {
    const roundOne = await seedRound(7, false);
    const server = createHttpServer({ pollService: roundOne.service });
    await withServer(server, async (baseUrl) => {
      const response = await fetch(`${baseUrl}/polls/${roundOne.pollId}/jury-assignment`, {
        headers: { 'X-User-Id': uid(10) },
      });
      expect(response.status).toBe(200);
      const body = (await response.json()) as Record<string, unknown>;
      expect(Object.keys(body).sort()).toEqual([...projectionKeys].sort());
      expect(body).not.toHaveProperty('round');
    });
  });

  it('RED round 2 HTTP assignment uses the same projection without round', async () => {
    const roundTwo = await seedRound(14, true);
    const server = createHttpServer({ pollService: roundTwo.service });
    await withServer(server, async (baseUrl) => {
      const response = await fetch(`${baseUrl}/polls/${roundTwo.pollId}/jury-assignment`, {
        headers: { 'X-User-Id': uid(17) },
      });
      expect(response.status).toBe(200);
      const body = (await response.json()) as Record<string, unknown>;
      expect(Object.keys(body).sort()).toEqual([...projectionKeys].sort());
      expect(body).not.toHaveProperty('round');
      expect(JSON.stringify(body)).not.toMatch(
        /opened_at|completed_at|case_id|outcome|upheld|rejected|user_id|judgment|option_/,
      );
    });
  });

  it('CONTROL errors and diagnostics do not add round, time, or outcome', async () => {
    const { service, pollId } = await seedRound(7, false);
    const server = createHttpServer({ pollService: service });
    await withServer(server, async (baseUrl) => {
      const outsider = await fetch(`${baseUrl}/polls/${pollId}/jury-judgments`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-User-Id': uid(1),
        },
        body: JSON.stringify({ judgment: 'uphold' }),
      });
      expect(outsider.status).toBe(403);
      const errorBody = await outsider.json();
      expect(errorBody).toEqual({
        error: 'JURY_NOT_ASSIGNED',
        message: '你不是本題的陪審成員。',
      });
      expect(JSON.stringify(errorBody)).not.toMatch(/round|upheld|rejected|opened_at|option_/);
    });
    const diagnostics = JSON.stringify(getDiagnosticRecordsForTests());
    expect(diagnostics).not.toMatch(/"round"|upheld|rejected|option_id|judgment/);
  });
});
