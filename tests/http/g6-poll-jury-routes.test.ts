import type { Server } from 'node:http';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createProductionCredentialVerifier,
  sha256UserCredentialToken,
} from '../../src/auth/production-credential-verifier.js';
import { createUserAuthResolver } from '../../src/auth/user-auth-resolver.js';
import { createHttpServer } from '../../src/http/server.js';
import {
  clearDiagnosticRecordsForTests,
  getDiagnosticRecordsForTests,
} from '../../src/logging/safe-diagnostic.js';
import { createInMemoryPollRepository } from '../../src/polls/in-memory-repository.js';
import { createPollService } from '../../src/polls/service.js';

const creatorId = '11111111-1111-4111-8111-111111111111';
const now = new Date(Date.now() + 60_000);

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

async function seedJuryPoll() {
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
  for (let index = 0; index < 7; index += 1) {
    await addOfficialUser(repository, uid(10 + index), `Juror ${index}`);
  }
  for (let index = 1; index <= 5; index += 1) {
    await service.submitPollReport(created.poll_id, uid(index), 'spam_or_ads', null);
  }
  return { repository, service, pollId: created.poll_id, jurorId: uid(10) };
}

describe('G6 poll jury HTTP', () => {
  beforeEach(() => {
    clearDiagnosticRecordsForTests();
  });
  afterEach(() => {
    clearDiagnosticRecordsForTests();
  });

  it('serves the poll jury frontend module', async () => {
    const server = createHttpServer({
      pollService: createPollService(createInMemoryPollRepository()),
    });
    await withServer(server, async (baseUrl) => {
      const response = await fetch(`${baseUrl}/frontend/poll-jury.js`);
      expect(response.status).toBe(200);
      expect(await response.text()).toContain('mountPollJury');
    });
  });

  it('rejects a new judgment from a suspended juror with a valid production Bearer credential', async () => {
    const { repository, service, pollId, jurorId } = await seedJuryPoll();
    (await repository.findUserById(jurorId))!.status = 'suspended';
    const server = createHttpServer({
      pollService: service,
      userAuthResolver: createUserAuthResolver({
        mode: 'production',
        trustedCredentialVerifier: createProductionCredentialVerifier([{
          user_id: jurorId,
          token_sha256: sha256UserCredentialToken('test-juror'),
          expires_at: new Date(now.getTime() + 60_000).toISOString(),
        }]),
      }),
    });

    await withServer(server, async (baseUrl) => {
      const response = await fetch(`${baseUrl}/polls/${pollId}/jury-judgments`, {
        method: 'POST',
        headers: { Authorization: 'Bearer test-juror', 'Content-Type': 'application/json' },
        body: JSON.stringify({ judgment: 'uphold' }),
      });
      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({
        error: 'POLL_FORBIDDEN',
        message: 'Active user is required',
      });
    });

    expect(repository.juryJudgments.size).toBe(0);
    expect(JSON.stringify(getDiagnosticRecordsForTests())).not.toMatch(/uphold|option_id|test-juror/);
  });

  it('requires auth and returns a blind assignment without other jurors or judgments', async () => {
    const { service, pollId, jurorId } = await seedJuryPoll();
    const productionServer = createHttpServer({
      pollService: service,
      userAuthResolver: createUserAuthResolver({ mode: 'production' }),
    });
    const testServer = createHttpServer({ pollService: service });

    await withServer(productionServer, async (baseUrl) => {
      const unauthenticated = await fetch(`${baseUrl}/polls/${pollId}/jury-assignment`);
      expect(unauthenticated.status).toBe(401);
    });

    await withServer(testServer, async (baseUrl) => {
      const assigned = await fetch(`${baseUrl}/polls/${pollId}/jury-assignment`, {
        headers: { 'X-User-Id': jurorId },
      });
      expect(assigned.status).toBe(200);
      const body = (await assigned.json()) as Record<string, unknown>;
      expect(body).toEqual({
        assigned: true,
        poll_id: pollId,
        reason_code: 'spam_or_ads',
      });
      expect(JSON.stringify(body)).not.toMatch(/case_id|user_id|judgment|option_id/);

      const outsider = await fetch(`${baseUrl}/polls/${pollId}/jury-assignment`, {
        headers: { 'X-User-Id': uid(1) },
      });
      expect(await outsider.json()).toEqual({ assigned: false });

      const created = await fetch(`${baseUrl}/polls/${pollId}/jury-judgments`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-User-Id': jurorId,
        },
        body: JSON.stringify({ judgment: 'uphold' }),
      });
      expect(created.status).toBe(201);
      expect(await created.json()).toEqual({ recorded: true });
    });

    const diagnostics = JSON.stringify(getDiagnosticRecordsForTests());
    expect(diagnostics).not.toContain('uphold');
    expect(diagnostics).not.toContain('judgment');
    expect(diagnostics).not.toContain('option_id');
  });
});
