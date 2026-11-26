import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createPgCorrectionRepository } from '../../src/admin/correction-repository.js';
import { createCorrectionService } from '../../src/admin/correction-service.js';
import { createPgCorrectionDecisionRepository } from '../../src/admin/correction-decision-repository.js';
import { createCorrectionDecisionService } from '../../src/admin/correction-decision-service.js';
import { ProposerCannotApproveError } from '../../src/admin/errors.js';
import { createPgSuspendedCorrectionRepository } from '../../src/admin/suspended-correction-repository.js';
import { createSuspendedCorrectionService } from '../../src/admin/suspended-correction-service.js';
import { createPgPollRepository } from '../../src/polls/repository.js';
import { createPollService } from '../../src/polls/service.js';
import {
  applyMigrations,
  createIntegrationPool,
  truncateBusinessTables,
} from '../helpers/pg-integration.js';

const creatorId = '11111111-1111-4111-8111-111111111111';
const proposerId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const adminBId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const adminCId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const createdAt = new Date('2026-06-15T10:00:00.000Z');
const decisionAt = new Date('2026-06-15T11:00:00.000Z');

type Pool = ReturnType<typeof createIntegrationPool>;

async function seed(pool: Pool) {
  const pollRepo = createPgPollRepository(pool);
  await pollRepo.ensureUser(creatorId, 'Creator');
  for (const adminId of [proposerId, adminBId, adminCId]) {
    await pollRepo.ensureUser(adminId, `Admin ${adminId.slice(0, 8)}`);
    await pool.query(
      `INSERT INTO admin_users (user_id, role, status) VALUES ($1, 'admin', 'active')`,
      [adminId],
    );
  }
  const pollService = createPollService(pollRepo);
  const created = await pollService.createPoll(
    {
      creatorId,
      title: 'Independent Title',
      description: 'Independent description',
      category: 'general',
      options: ['Alpha', 'Beta'],
      eligibleRuleId: null,
      closesAt: new Date('2026-12-31T00:00:00.000Z'),
      publish: true,
    },
    'Creator',
  );
  let now = createdAt;
  const correctionService = createCorrectionService(createPgCorrectionRepository(pool), {
    now: () => now,
  });
  const decisionService = createCorrectionDecisionService(
    createPgCorrectionDecisionRepository(pool),
    { now: () => now },
  );
  const request = await correctionService.createCorrectionRequest({
    adminUserId: proposerId,
    pollId: created.poll_id,
    correctionTargetField: 'title',
    proposedText: 'Independent Titel',
    reason: 'Typo',
  });
  now = decisionAt;
  return {
    pollId: created.poll_id,
    requestId: request.request_id,
    decisionService,
    decisionRepo: createPgCorrectionDecisionRepository(pool),
  };
}

async function seedSuspended(pool: Pool) {
  const seeded = await seed(pool);
  await pool.query(`UPDATE polls SET status = 'suspended' WHERE id = $1`, [seeded.pollId]);
  const suspendedService = createSuspendedCorrectionService(
    createPgSuspendedCorrectionRepository(pool, createPgCorrectionRepository(pool)),
    { now: () => createdAt },
  );
  const request = await suspendedService.createSuspendedCorrectionRequest({
    adminUserId: proposerId,
    pollId: seeded.pollId,
    correctionTargetField: 'description',
    proposedText: 'Independent descripton',
    reason: 'Typo',
  });
  return { ...seeded, requestId: request.request_id };
}

async function snapshot(pool: Pool, requestId: string) {
  const result = await pool.query<{
    status: string;
    updated_at: Date;
    poll_status: string;
    logs: string;
  }>(
    `SELECT request.status,
            request.updated_at,
            poll.status AS poll_status,
            (SELECT COUNT(*)::text FROM admin_decision_logs
              WHERE target_type = 'poll_correction_request' AND target_id = request.id) AS logs
     FROM poll_correction_requests request
     JOIN polls poll ON poll.id = request.poll_id
     WHERE request.id = $1`,
    [requestId],
  );
  const row = result.rows[0]!;
  return {
    status: row.status,
    updatedAt: row.updated_at.toISOString(),
    pollStatus: row.poll_status,
    logs: row.logs,
  };
}

async function insertHistoricalProposerDecision(
  pool: Pool,
  requestId: string,
  decision: 'approve' | 'reject',
) {
  await pool.query(
    `INSERT INTO admin_decision_logs (
       admin_id, target_type, target_id, decision, reason_code, reason_text, submitted_at
     )
     VALUES ($1, 'poll_correction_request', $2, $3, 'OLD', '', $4)`,
    [proposerId, requestId, decision, createdAt],
  );
}

async function decisionCount(pool: Pool, requestId: string) {
  const result = await pool.query<{ count: string; status: string; updated_at: Date }>(
    `SELECT
       (SELECT COUNT(*)::text FROM admin_decision_logs
         WHERE target_type = 'poll_correction_request' AND target_id = $1) AS count,
       request.status,
       request.updated_at
     FROM poll_correction_requests request
     WHERE request.id = $1`,
    [requestId],
  );
  return result.rows[0]!;
}

describe('independent dual decision PostgreSQL', () => {
  const pool = createIntegrationPool();

  beforeAll(async () => {
    await applyMigrations();
  });

  beforeEach(async () => {
    await truncateBusinessTables(pool);
  });

  afterAll(async () => {
    await pool.end();
  });

  it('RED parallel reject and approve both commit and then reject', async () => {
    const { requestId, decisionService } = await seed(pool);
    const before = await decisionCount(pool, requestId);

    await Promise.all([
      decisionService.submitCorrectionDecision(requestId, adminBId, {
        decision: 'reject',
        reason_code: 'NO',
      }),
      decisionService.submitCorrectionDecision(requestId, adminCId, {
        decision: 'approve',
        reason_code: 'OK',
      }),
    ]);

    const after = await decisionCount(pool, requestId);
    expect(after.count).toBe('2');
    expect(after.status).toBe('rejected');
    expect(before.updated_at.toISOString()).not.toBe('');
  });

  it('RED first reject keeps pending and the original updated_at', async () => {
    const { requestId, decisionService } = await seed(pool);
    const before = await decisionCount(pool, requestId);

    const first = await decisionService.submitCorrectionDecision(requestId, adminBId, {
      decision: 'reject',
      reason_code: 'NO',
    });
    expect(first.request_status).toBe('pending');

    const after = await decisionCount(pool, requestId);
    expect(after.status).toBe('pending');
    expect(after.count).toBe('1');
    expect(after.updated_at.toISOString()).toBe(before.updated_at.toISOString());
  });

  it.each(['approve', 'reject'] as const)(
    'proposer %s on a normal request changes nothing',
    async (decision) => {
      const { requestId, decisionRepo } = await seed(pool);
      const before = await snapshot(pool, requestId);

      await expect(
        decisionRepo.submitCorrectionDecisionAtomic({
          requestId,
          adminId: proposerId,
          decision,
          reason_code: 'SELF',
          reason_text: '',
          submittedAt: decisionAt,
        }),
      ).rejects.toBeInstanceOf(ProposerCannotApproveError);

      expect(await snapshot(pool, requestId)).toEqual(before);
    },
  );

  it.each(['approve', 'reject'] as const)(
    'proposer %s on a suspended correction changes nothing',
    async (decision) => {
      const { requestId, decisionRepo } = await seedSuspended(pool);
      const before = await snapshot(pool, requestId);
      expect(before.pollStatus).toBe('correction_pending');

      await expect(
        decisionRepo.submitCorrectionDecisionAtomic({
          requestId,
          adminId: proposerId,
          decision,
          reason_code: 'SELF',
          reason_text: '',
          submittedAt: decisionAt,
        }),
      ).rejects.toBeInstanceOf(ProposerCannotApproveError);

      expect(await snapshot(pool, requestId)).toEqual(before);
    },
  );

  it('historical proposer approve does not count, and the second qualified approve finalizes', async () => {
    const { requestId, decisionRepo } = await seed(pool);
    await insertHistoricalProposerDecision(pool, requestId, 'approve');
    const before = await snapshot(pool, requestId);

    const first = await decisionRepo.submitCorrectionDecisionAtomic({
      requestId,
      adminId: adminBId,
      decision: 'approve',
      reason_code: 'OK',
      reason_text: '',
      submittedAt: decisionAt,
    });
    expect(first.request.status).toBe('pending');
    expect((await snapshot(pool, requestId)).updatedAt).toBe(before.updatedAt);
    expect((await snapshot(pool, requestId)).pollStatus).toBe(before.pollStatus);

    const second = await decisionRepo.submitCorrectionDecisionAtomic({
      requestId,
      adminId: adminCId,
      decision: 'approve',
      reason_code: 'OK',
      reason_text: '',
      submittedAt: decisionAt,
    });
    expect(second.request.status).toBe('approved');
    expect((await snapshot(pool, requestId)).logs).toBe('3');
  });

  it('historical proposer reject does not count, and the two qualified decisions finalize', async () => {
    const { requestId, decisionRepo } = await seed(pool);
    await insertHistoricalProposerDecision(pool, requestId, 'reject');
    const before = await snapshot(pool, requestId);

    const first = await decisionRepo.submitCorrectionDecisionAtomic({
      requestId,
      adminId: adminBId,
      decision: 'approve',
      reason_code: 'OK',
      reason_text: '',
      submittedAt: decisionAt,
    });
    expect(first.request.status).toBe('pending');
    expect((await snapshot(pool, requestId)).updatedAt).toBe(before.updatedAt);

    const second = await decisionRepo.submitCorrectionDecisionAtomic({
      requestId,
      adminId: adminCId,
      decision: 'reject',
      reason_code: 'NO',
      reason_text: '',
      submittedAt: decisionAt,
    });
    expect(second.request.status).toBe('rejected');
    expect((await snapshot(pool, requestId)).logs).toBe('3');
    expect((await snapshot(pool, requestId)).pollStatus).toBe('active');
  });
});
