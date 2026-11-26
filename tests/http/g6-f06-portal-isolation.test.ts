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

// Deliberately inconsistent historical fixture: normal sampling excludes anyone
// already seated on this poll. Exercise read/duplicate behavior without asking
// the production createJuryCase boundary to accept an invalid new assignment.
function seedHistoricalOverlappingCase(
  repository: ReturnType<typeof createInMemoryPollRepository>,
  pollId: string,
) {
  const caseId = '44444444-4444-4444-8444-444444444444';
  const openedAt = new Date(now.getTime() + 10_000);
  repository.juryCases.set(caseId, {
    id: caseId, poll_id: pollId, reason_code: 'misleading_scam', round: 1,
    status: 'open', outcome: null, opened_at: openedAt, completed_at: null,
  });
  for (let index = 10; index < 17; index += 1) {
    repository.jurySeats.set(`${caseId}:${uid(index)}`, {
      case_id: caseId, user_id: uid(index), assigned_at: openedAt,
    });
  }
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

async function seedJuryEnvironment() {
  const repository = createInMemoryPollRepository();
  const service = createPollService(repository, {
    now: () => now,
    pickSeatIds: (ids, count) => [...ids].slice(0, count),
  });

  // Create Poll 1
  const poll1 = await service.createPoll(
    {
      creatorId,
      title: 'Poll One for Jury',
      description: 'First poll description',
      category: 'general',
      options: ['Option A', 'Option B'],
      eligibleRuleId: null,
      closesAt: new Date(now.getTime() + 86_400_000),
      publish: true,
    },
    'Creator',
  );

  // Create Poll 2
  const poll2 = await service.createPoll(
    {
      creatorId,
      title: 'Poll Two for Jury',
      description: 'Second poll description',
      category: 'lifestyle',
      options: ['Yes', 'No'],
      eligibleRuleId: null,
      closesAt: new Date(now.getTime() + 86_400_000),
      publish: true,
    },
    'Creator',
  );

  // Reporters 1..5
  for (let index = 1; index <= 5; index += 1) {
    await addOfficialUser(repository, uid(index), `Reporter ${index}`);
  }
  // Jurors 10..23 (14 eligible jurors)
  for (let index = 0; index < 14; index += 1) {
    await addOfficialUser(repository, uid(10 + index), `Juror ${index}`);
  }

  // Submit 5 reports to open Round 1 on Poll 1 (seated: uid(10)..uid(16))
  for (let index = 1; index <= 5; index += 1) {
    await service.submitPollReport(poll1.poll_id, uid(index), 'spam_or_ads', null);
  }

  return { repository, service, poll1Id: poll1.poll_id, poll2Id: poll2.poll_id };
}

describe('G6 F06 portal identity isolation and two-round isomorphism HTTP tests', () => {
  beforeEach(() => {
    clearDiagnosticRecordsForTests();
  });
  afterEach(() => {
    clearDiagnosticRecordsForTests();
  });

  it('GET /jury-assignments requires authentication', async () => {
    const { service } = await seedJuryEnvironment();
    const server = createHttpServer({ pollService: service });
    await withServer(server, async (baseUrl) => {
      const response = await fetch(`${baseUrl}/jury-assignments`);
      expect(response.status).toBe(401);
      const body = await response.json();
      expect(body).toEqual({
        error: 'AUTH_REQUIRED',
        message: 'User authentication is required',
      });
    });
  });

  it('GET /jury-assignments isolates user assignments strictly and sets Cache-Control: no-store', async () => {
    const { service, poll1Id } = await seedJuryEnvironment();
    const server = createHttpServer({ pollService: service });
    await withServer(server, async (baseUrl) => {
      // Assigned juror (uid(10)) has 1 assignment
      const resJuror = await fetch(`${baseUrl}/jury-assignments`, {
        headers: { 'X-User-Id': uid(10) },
      });
      expect(resJuror.status).toBe(200);
      expect(resJuror.headers.get('cache-control')).toBe('no-store');
      const dataJuror = (await resJuror.json()) as { assignments: Array<Record<string, unknown>> };
      expect(dataJuror.assignments).toHaveLength(1);
      expect(dataJuror.assignments[0]).toEqual({
        poll_id: poll1Id,
        title: 'Poll One for Jury',
        reason_code: 'spam_or_ads',
      });
      expect(JSON.stringify(dataJuror)).not.toMatch(/round|opened_at|outcome|judgment|vote|option/);

      // Non-seated user (uid(1)) has 0 assignments
      const resOutsider = await fetch(`${baseUrl}/jury-assignments`, {
        headers: { 'X-User-Id': uid(1) },
      });
      expect(resOutsider.status).toBe(200);
      expect(resOutsider.headers.get('cache-control')).toBe('no-store');
      const dataOutsider = await resOutsider.json();
      expect(dataOutsider).toEqual({ assignments: [] });
    });
  });

  it('submitting judgment removes poll from active assignments list', async () => {
    const { service, poll1Id } = await seedJuryEnvironment();
    const server = createHttpServer({ pollService: service });
    await withServer(server, async (baseUrl) => {
      // Submit judgment
      const resSubmit = await fetch(`${baseUrl}/polls/${poll1Id}/jury-judgments`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-User-Id': uid(10),
        },
        body: JSON.stringify({ judgment: 'uphold' }),
      });
      expect(resSubmit.status).toBe(201);

      // Re-fetch list: now empty for uid(10)
      const resList = await fetch(`${baseUrl}/jury-assignments`, {
        headers: { 'X-User-Id': uid(10) },
      });
      const data = await resList.json();
      expect(data).toEqual({ assignments: [] });
    });
  });

  it('round 1 and round 2 assignment payloads have identical structure without round and set Cache-Control: no-store', async () => {
    const { service, poll1Id } = await seedJuryEnvironment();
    const server = createHttpServer({ pollService: service });
    await withServer(server, async (baseUrl) => {
      // Round 1 assignment
      const r1Res = await fetch(`${baseUrl}/polls/${poll1Id}/jury-assignment`, {
        headers: { 'X-User-Id': uid(10) },
      });
      expect(r1Res.status).toBe(200);
      expect(r1Res.headers.get('cache-control')).toBe('no-store');
      const r1Body = (await r1Res.json()) as Record<string, unknown>;

      // 5 upholds in round 1 to trigger round 2
      for (let i = 0; i < 7; i += 1) {
        await service.submitJuryJudgment(poll1Id, uid(10 + i), i < 5 ? 'uphold' : 'reject');
      }

      // Round 2 assignment (seated: uid(17))
      const r2Res = await fetch(`${baseUrl}/polls/${poll1Id}/jury-assignment`, {
        headers: { 'X-User-Id': uid(17) },
      });
      expect(r2Res.status).toBe(200);
      expect(r2Res.headers.get('cache-control')).toBe('no-store');
      const r2Body = (await r2Res.json()) as Record<string, unknown>;

      // Exact isomorphism check
      expect(Object.keys(r1Body).sort()).toEqual(projectionKeys.sort());
      expect(Object.keys(r2Body).sort()).toEqual(projectionKeys.sort());
      expect(Object.keys(r1Body).sort()).toEqual(Object.keys(r2Body).sort());
      expect(r1Body).toEqual({
        assigned: true,
        poll_id: poll1Id,
        reason_code: 'spam_or_ads',
      });
      expect(r2Body).toEqual({
        assigned: true,
        poll_id: poll1Id,
        reason_code: 'spam_or_ads',
      });
      expect(r1Body).not.toHaveProperty('round');
      expect(r2Body).not.toHaveProperty('round');
    });
  });

  it('single poll with multiple open cases returns actionable case consistent with findOpenJuryAssignment', async () => {
    const { repository, service, poll1Id } = await seedJuryEnvironment();
    seedHistoricalOverlappingCase(repository, poll1Id);

    const server = createHttpServer({ pollService: service });
    await withServer(server, async (baseUrl) => {
      // List should contain at most 1 item for poll1Id, matching the earliest case (spam_or_ads)
      const resList = await fetch(`${baseUrl}/jury-assignments`, {
        headers: { 'X-User-Id': uid(10) },
      });
      expect(resList.status).toBe(200);
      const dataList = (await resList.json()) as { assignments: Array<{ poll_id: string; reason_code: string }> };
      expect(dataList.assignments).toHaveLength(1);
      expect(dataList.assignments[0]?.poll_id).toBe(poll1Id);
      expect(dataList.assignments[0]?.reason_code).toBe('spam_or_ads');

      // Direct assignment lookup at /polls/:pollId/jury-assignment must match the list's reason_code exactly
      const resAssignment = await fetch(`${baseUrl}/polls/${poll1Id}/jury-assignment`, {
        headers: { 'X-User-Id': uid(10) },
      });
      expect(resAssignment.status).toBe(200);
      const dataAssignment = (await resAssignment.json()) as { poll_id: string; reason_code: string };
      expect(dataAssignment.reason_code).toBe(dataList.assignments[0]?.reason_code);
    });
  });

  it('reproduces submitJuryJudgment duplicate behavior when user has submitted earlier case on same poll', async () => {
    const { repository, service, poll1Id } = await seedJuryEnvironment();
    seedHistoricalOverlappingCase(repository, poll1Id);

    const server = createHttpServer({ pollService: service });
    await withServer(server, async (baseUrl) => {
      // 1. Submit judgment for Case 1 (spam_or_ads)
      const submitRes1 = await fetch(`${baseUrl}/polls/${poll1Id}/jury-judgments`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-User-Id': uid(10),
        },
        body: JSON.stringify({ judgment: 'uphold' }),
      });
      expect(submitRes1.status).toBe(201);

      // 2. Query list: Case 1 is now submitted, so list shows Case 2 (misleading_scam)
      const resList = await fetch(`${baseUrl}/jury-assignments`, {
        headers: { 'X-User-Id': uid(10) },
      });
      const dataList = (await resList.json()) as { assignments: Array<{ poll_id: string; reason_code: string }> };
      expect(dataList.assignments).toHaveLength(1);
      expect(dataList.assignments[0]?.reason_code).toBe('misleading_scam');

      // 3. Query GET /polls/:pollId/jury-assignment: also shows Case 2 (misleading_scam)
      const resAssignment = await fetch(`${baseUrl}/polls/${poll1Id}/jury-assignment`, {
        headers: { 'X-User-Id': uid(10) },
      });
      const dataAssignment = (await resAssignment.json()) as { poll_id: string; reason_code: string };
      expect(dataAssignment.reason_code).toBe('misleading_scam');

      // 4. Submit judgment via POST /polls/:pollId/jury-judgments intending to vote on Case 2:
      // Current behavior: submitJuryJudgment uses findOpenJuryAssignment(pollId, userId, true),
      // which selects Case 1 (the earliest open case regardless of judgment) and attempts to insert
      // another judgment for Case 1, causing a 409 JURY_JUDGMENT_DUPLICATE.
      const submitRes2 = await fetch(`${baseUrl}/polls/${poll1Id}/jury-judgments`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-User-Id': uid(10),
        },
        body: JSON.stringify({ judgment: 'uphold' }),
      });
      expect(submitRes2.status).toBe(409);
      const errBody = await submitRes2.json();
      expect(errBody).toEqual({
        error: 'JURY_JUDGMENT_DUPLICATE',
        message: '此陪審判定你已經送出。',
      });
    });
  });

  it('serves static jury pages and frontend controller correctly', async () => {
    const { service, poll1Id } = await seedJuryEnvironment();
    const server = createHttpServer({ pollService: service });
    await withServer(server, async (baseUrl) => {
      // GET /jury
      const resJury = await fetch(`${baseUrl}/jury`);
      expect(resJury.status).toBe(200);
      expect(resJury.headers.get('content-type')).toContain('text/html');
      const textJury = await resJury.text();
      expect(textJury).toContain('jury-content-root');
      expect(textJury).toContain('/frontend/jury-page.js');

      // GET /jury/:pollId
      const resPollJury = await fetch(`${baseUrl}/jury/${poll1Id}`);
      expect(resPollJury.status).toBe(200);
      expect(resPollJury.headers.get('content-type')).toContain('text/html');

      // Invalid poll id
      const resInvalid = await fetch(`${baseUrl}/jury/not-a-valid-uuid`);
      expect(resInvalid.status).toBe(400);

      // GET /frontend/jury-page.js
      const resJs = await fetch(`${baseUrl}/frontend/jury-page.js`);
      expect(resJs.status).toBe(200);
      expect(resJs.headers.get('content-type')).toContain('javascript');
    });
  });
});
