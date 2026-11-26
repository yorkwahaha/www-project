import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createPgCorrectionRepository } from '../../src/admin/correction-repository.js';
import { createCorrectionService } from '../../src/admin/correction-service.js';
import { CorrectionScoreUnavailableError, CorrectionValidationError } from '../../src/admin/errors.js';
import { createPgPollRepository } from '../../src/polls/repository.js';
import { createPollService } from '../../src/polls/service.js';
import {
  applyMigrations,
  createIntegrationPool,
  truncateBusinessTables,
} from '../helpers/pg-integration.js';

const creatorId = '11111111-1111-4111-8111-111111111111';
const adminId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const submittedAt = new Date('2026-06-15T10:00:00.000Z');

async function seedActiveAdmin(
  pool: ReturnType<typeof createIntegrationPool>,
  pollRepo: ReturnType<typeof createPgPollRepository>,
) {
  await pollRepo.ensureUser(creatorId, 'Creator');
  await pollRepo.ensureUser(adminId, 'Admin');
  await pool.query(
    `INSERT INTO admin_users (user_id, role, status)
     VALUES ($1, 'admin', 'active')`,
    [adminId],
  );
}

describe('Correction request PostgreSQL integration', () => {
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

  it('inserts a title correction request via createPgCorrectionRepository', async () => {
    const pollRepo = createPgPollRepository(pool);
    const correctionRepo = createPgCorrectionRepository(pool);
    const pollService = createPollService(pollRepo);
    const correctionService = createCorrectionService(correctionRepo, {
      now: () => submittedAt,
    });

    await seedActiveAdmin(pool, pollRepo);

    const created = await pollService.createPoll(
      {
        creatorId,
        title: 'PG Original Title',
        description: 'PG description',
        category: 'general',
        options: ['Option A', 'Option B'],
        eligibleRuleId: null,
        closesAt: new Date(Date.now() + 86_400_000),
        publish: true,
      },
      'Creator',
    );

    const result = await correctionService.createCorrectionRequest({
      adminUserId: adminId,
      pollId: created.poll_id,
      correctionTargetField: 'title',
      proposedText: 'PG Original Titel',
      reason: 'Typo fix',
    });

    const requests = await pool.query<{
      id: string;
      status: string;
      requires_dual_admin: boolean;
      spread_score_at_submit: number;
      original_text: string;
      proposed_text: string;
      correction_target_id: string | null;
      spread_score_locked_until: Date;
      valid_until: Date;
    }>(
      `SELECT id, status, requires_dual_admin, spread_score_at_submit,
              original_text, proposed_text, correction_target_id,
              spread_score_locked_until, valid_until
       FROM poll_correction_requests
       WHERE id = $1`,
      [result.request_id],
    );

    expect(requests.rows).toHaveLength(1);
    expect(requests.rows[0]).toMatchObject({
      id: result.request_id,
      status: 'pending',
      requires_dual_admin: true,
      spread_score_at_submit: 0,
      original_text: 'PG Original Title',
      proposed_text: 'PG Original Titel',
      correction_target_id: null,
    });
    expect(requests.rows[0]!.spread_score_locked_until.toISOString()).toBe(
      '2026-06-16T10:00:00.000Z',
    );
    expect(requests.rows[0]!.valid_until.toISOString()).toBe('2026-06-22T10:00:00.000Z');

    const pollStatus = await pool.query<{ status: string }>(
      `SELECT status FROM polls WHERE id = $1`,
      [created.poll_id],
    );
    expect(pollStatus.rows[0]?.status).toBe('active');

    for (const table of [
      'admin_decision_logs',
      'poll_correction_logs',
      'public_notices',
    ]) {
      const count = await pool.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM ${table}`,
      );
      expect(count.rows[0]?.count).toBe('0');
    }
  });

  it('rejects option_text correction for same-poll and cross-poll option ids', async () => {
    const pollRepo = createPgPollRepository(pool);
    const correctionRepo = createPgCorrectionRepository(pool);
    const pollService = createPollService(pollRepo);
    const correctionService = createCorrectionService(correctionRepo, {
      now: () => submittedAt,
    });

    await seedActiveAdmin(pool, pollRepo);

    const pollA = await pollService.createPoll(
      {
        creatorId,
        title: 'Poll A',
        description: '',
        category: 'general',
        options: ['Alpha', 'Beta'],
        eligibleRuleId: null,
        closesAt: new Date(Date.now() + 86_400_000),
        publish: true,
      },
      'Creator',
    );
    const pollB = await pollService.createPoll(
      {
        creatorId,
        title: 'Poll B',
        description: '',
        category: 'general',
        options: ['Gamma', 'Delta'],
        eligibleRuleId: null,
        closesAt: new Date(Date.now() + 86_400_000),
        publish: true,
      },
      'Creator',
    );

    const [optionA] = await pollRepo.listOptionsByPollId(pollA.poll_id);
    const [optionB] = await pollRepo.listOptionsByPollId(pollB.poll_id);
    if (!optionA || !optionB) {
      throw new Error('expected poll options');
    }

    await expect(
      correctionService.createCorrectionRequest({
        adminUserId: adminId,
        pollId: pollA.poll_id,
        correctionTargetField: 'option_text',
        correctionTargetId: optionA.id,
        proposedText: 'Alpa',
        reason: 'Label typo',
      }),
    ).rejects.toMatchObject({
      code: 'CORRECTION_VALIDATION',
      message: 'option text corrections are not allowed',
    });

    await expect(
      correctionService.createCorrectionRequest({
        adminUserId: adminId,
        pollId: pollA.poll_id,
        correctionTargetField: 'option_text',
        correctionTargetId: optionB.id,
        proposedText: 'Gamma typo',
        reason: 'Cross poll attempt',
      }),
    ).rejects.toBeInstanceOf(CorrectionValidationError);

    const stored = await pool.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count
       FROM poll_correction_requests
       WHERE poll_id = $1`,
      [pollA.poll_id],
    );
    const optionText = await pool.query<{ option_text: string }>(
      `SELECT option_text FROM poll_options WHERE id = $1`,
      [optionA.id],
    );
    expect(stored.rows[0]?.count).toBe('0');
    expect(optionText.rows[0]?.option_text).toBe('Alpha');
  });

  it('calculates Spread Score from poll_option_vote_counters at submit in same transaction', async () => {
    const pollRepo = createPgPollRepository(pool);
    const correctionRepo = createPgCorrectionRepository(pool);
    const pollService = createPollService(pollRepo);
    const correctionService = createCorrectionService(correctionRepo, {
      now: () => submittedAt,
    });

    await seedActiveAdmin(pool, pollRepo);

    const created = await pollService.createPoll(
      {
        creatorId,
        title: 'PG Counter Test Poll',
        description: 'PG description',
        category: 'general',
        options: ['Option 1', 'Option 2'],
        eligibleRuleId: null,
        closesAt: new Date(Date.now() + 86_400_000),
        publish: true,
      },
      'Creator',
    );

    const options = await pollRepo.listOptionsByPollId(created.poll_id);
    // Seed 45 votes across two shards
    await pool.query(
      `INSERT INTO poll_option_vote_counters (poll_id, option_id, shard_id, vote_count)
       VALUES ($1, $2, 0, 20), ($1, $3, 1, 25)`,
      [created.poll_id, options[0]!.id, options[1]!.id],
    );

    const result = await correctionService.createCorrectionRequest({
      adminUserId: adminId,
      pollId: created.poll_id,
      correctionTargetField: 'title',
      proposedText: 'PG Counter Test Polll',
      reason: 'Typo fix',
    });

    const requests = await pool.query<{ spread_score_at_submit: number; requires_dual_admin: boolean }>(
      `SELECT spread_score_at_submit, requires_dual_admin
       FROM poll_correction_requests
       WHERE id = $1`,
      [result.request_id],
    );

    expect(requests.rows[0]?.spread_score_at_submit).toBe(45);
    expect(requests.rows[0]?.requires_dual_admin).toBe(true);
  });

  it('fails closed when poll does not exist', async () => {
    const pollRepo = createPgPollRepository(pool);
    const correctionRepo = createPgCorrectionRepository(pool);
    const pollService = createPollService(pollRepo);
    const correctionService = createCorrectionService(correctionRepo, {
      now: () => submittedAt,
    });

    await seedActiveAdmin(pool, pollRepo);

    // Nonexistent poll ID
    await expect(
      correctionService.createCorrectionRequest({
        adminUserId: adminId,
        pollId: '00000000-0000-0000-0000-000000000000',
        correctionTargetField: 'title',
        proposedText: 'Test',
        reason: 'Typo',
      }),
    ).rejects.toMatchObject({ code: 'POLL_NOT_FOUND' });

    const requests = await pool.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM poll_correction_requests`,
    );
    expect(requests.rows[0]?.count).toBe('0');
  });

  it('fails closed and rolls back without inserting request when counter query encounters NULL vote_count', async () => {
    const pollRepo = createPgPollRepository(pool);
    const correctionRepo = createPgCorrectionRepository(pool);
    const pollService = createPollService(pollRepo);
    const correctionService = createCorrectionService(correctionRepo, {
      now: () => submittedAt,
    });

    await seedActiveAdmin(pool, pollRepo);

    const created = await pollService.createPoll(
      {
        creatorId,
        title: 'NULL Counter Poll',
        description: '',
        category: 'general',
        options: ['A', 'B'],
        eligibleRuleId: null,
        closesAt: new Date(Date.now() + 86_400_000),
        publish: true,
      },
      'Creator',
    );
    const options = await pollRepo.listOptionsByPollId(created.poll_id);

    try {
      // Temporarily drop NOT NULL on the isolated test database
      await pool.query(
        'ALTER TABLE poll_option_vote_counters ALTER COLUMN vote_count DROP NOT NULL',
      );
      await pool.query(
        `INSERT INTO poll_option_vote_counters (poll_id, option_id, shard_id, vote_count)
         VALUES ($1, $2, 0, NULL)`,
        [created.poll_id, options[0]!.id],
      );

      await expect(
        correctionService.createCorrectionRequest({
          adminUserId: adminId,
          pollId: created.poll_id,
          correctionTargetField: 'title',
          proposedText: 'NULL Counter Polll',
          reason: 'Typo',
        }),
      ).rejects.toBeInstanceOf(CorrectionScoreUnavailableError);

      const requests = await pool.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM poll_correction_requests WHERE poll_id = $1`,
        [created.poll_id],
      );
      expect(Number(requests.rows[0]?.count)).toBe(0);
    } finally {
      await pool.query(
        `DELETE FROM poll_option_vote_counters WHERE poll_id = $1 AND vote_count IS NULL`,
        [created.poll_id],
      );
      await pool.query(
        'ALTER TABLE poll_option_vote_counters ALTER COLUMN vote_count SET NOT NULL',
      );
    }
  });
});
