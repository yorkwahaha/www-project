import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createPgCorrectionApplyRepository } from '../../src/admin/correction-apply-repository.js';
import { createCorrectionApplyService } from '../../src/admin/correction-apply-service.js';
import { createPgCorrectionRepository } from '../../src/admin/correction-repository.js';
import {
  CorrectionExpiredError,
  CorrectionValidationError,
} from '../../src/admin/errors.js';
import { createPgSuspendedCorrectionRepository } from '../../src/admin/suspended-correction-repository.js';
import { createSuspendedCorrectionApplyService } from '../../src/admin/suspended-correction-apply-service.js';
import { createPgPollRepository } from '../../src/polls/repository.js';
import { createPollService } from '../../src/polls/service.js';
import {
  applyMigrations,
  createIntegrationPool,
  truncateBusinessTables,
} from '../helpers/pg-integration.js';

const creatorId = '11111111-1111-4111-8111-111111111111';
const proposerId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const applierId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const appliedAt = new Date('2026-06-15T10:00:00.000Z');
const expiredAt = new Date('2026-06-14T00:00:00.000Z');
const stillValidAt = new Date('2026-06-22T10:00:00.000Z');

type Pool = ReturnType<typeof createIntegrationPool>;

async function seedPoll(pool: Pool, status: 'active' | 'correction_pending') {
  const pollRepo = createPgPollRepository(pool);
  await pollRepo.ensureUser(creatorId, 'Creator');
  await pollRepo.ensureUser(proposerId, 'Proposer');
  await pollRepo.ensureUser(applierId, 'Applier');
  await pool.query(
    `INSERT INTO admin_users (user_id, role, status)
     VALUES ($1, 'admin', 'active'), ($2, 'admin', 'active')`,
    [proposerId, applierId],
  );
  const pollService = createPollService(pollRepo);
  const created = await pollService.createPoll(
    {
      creatorId,
      title: 'Historical Title',
      description: 'Historical description',
      category: 'general',
      options: ['Alpha', 'Beta'],
      eligibleRuleId: null,
      closesAt: new Date('2026-12-31T00:00:00.000Z'),
      publish: true,
    },
    'Creator',
  );
  if (status !== 'active') {
    await pool.query(`UPDATE polls SET status = $2 WHERE id = $1`, [created.poll_id, status]);
  }
  const option = await pool.query<{ id: string; option_text: string }>(
    `SELECT id, option_text
     FROM poll_options
     WHERE poll_id = $1
     ORDER BY option_order
     LIMIT 1`,
    [created.poll_id],
  );
  return { pollId: created.poll_id, optionId: option.rows[0]!.id, optionText: option.rows[0]!.option_text };
}

async function insertHistoricalRequest(
  pool: Pool,
  input: {
    pollId: string;
    field: 'option_text' | 'title';
    optionId: string | null;
    originalText: string;
    proposedText: string;
    validUntil: Date;
  },
) {
  const inserted = await pool.query<{ id: string }>(
    `INSERT INTO poll_correction_requests (
       poll_id, requester_admin_id, correction_target_field, correction_target_id,
       original_text, proposed_text, reason, status, requires_dual_admin,
       spread_score_at_submit, spread_score_locked_until, valid_until, submitted_at
     )
     VALUES ($1, $2, $3, $4, $5, $6, 'Historical', 'approved', TRUE, 0, $7, $8, $9)
     RETURNING id`,
    [
      input.pollId,
      proposerId,
      input.field,
      input.optionId,
      input.originalText,
      input.proposedText,
      stillValidAt,
      input.validUntil,
      appliedAt,
    ],
  );
  return inserted.rows[0]!.id;
}

async function snapshot(pool: Pool, pollId: string, requestId: string) {
  const request = await pool.query<{ status: string }>(
    `SELECT status FROM poll_correction_requests WHERE id = $1`,
    [requestId],
  );
  const poll = await pool.query<{ status: string; title: string }>(
    `SELECT status, title FROM polls WHERE id = $1`,
    [pollId],
  );
  const option = await pool.query<{ option_text: string }>(
    `SELECT option_text FROM poll_options WHERE poll_id = $1 ORDER BY option_order LIMIT 1`,
    [pollId],
  );
  const logs = await pool.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM poll_correction_logs WHERE correction_request_id = $1`,
    [requestId],
  );
  const notices = await pool.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM public_notices WHERE poll_id = $1`,
    [pollId],
  );
  const events = await pool.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM public_governance_events WHERE poll_id = $1`,
    [pollId],
  );
  return {
    requestStatus: request.rows[0]?.status,
    pollStatus: poll.rows[0]?.status,
    title: poll.rows[0]?.title,
    optionText: option.rows[0]?.option_text,
    logs: logs.rows[0]?.count,
    notices: notices.rows[0]?.count,
    events: events.rows[0]?.count,
  };
}

describe('historical option_text apply on PostgreSQL', () => {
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

  it('RED normal: expired approved option_text does not commit expiry', async () => {
    const seeded = await seedPoll(pool, 'active');
    const requestId = await insertHistoricalRequest(pool, {
      pollId: seeded.pollId,
      field: 'option_text',
      optionId: seeded.optionId,
      originalText: seeded.optionText,
      proposedText: 'Alpa',
      validUntil: expiredAt,
    });
    const applyService = createCorrectionApplyService(createPgCorrectionApplyRepository(pool), {
      now: () => appliedAt,
    });

    await expect(applyService.applyCorrectionRequest(requestId, applierId)).rejects.toBeInstanceOf(
      CorrectionValidationError,
    );

    const after = await snapshot(pool, seeded.pollId, requestId);
    expect(after.requestStatus).toBe('approved');
    expect(after.pollStatus).toBe('active');
    expect(after.title).toBe('Historical Title');
    expect(after.optionText).toBe(seeded.optionText);
    expect(after.logs).toBe('0');
    expect(after.notices).toBe('0');
  });

  it('CONTROL normal: expired approved title still expires without a text change', async () => {
    const seeded = await seedPoll(pool, 'active');
    const requestId = await insertHistoricalRequest(pool, {
      pollId: seeded.pollId,
      field: 'title',
      optionId: null,
      originalText: 'Historical Title',
      proposedText: 'Historical Titel',
      validUntil: expiredAt,
    });
    const applyService = createCorrectionApplyService(createPgCorrectionApplyRepository(pool), {
      now: () => appliedAt,
    });

    await expect(applyService.applyCorrectionRequest(requestId, applierId)).rejects.toBeInstanceOf(
      CorrectionExpiredError,
    );

    const after = await snapshot(pool, seeded.pollId, requestId);
    expect(after.requestStatus).toBe('expired');
    expect(after.title).toBe('Historical Title');
    expect(after.logs).toBe('0');
    expect(after.notices).toBe('0');
  });

  it('unexpired approved option_text stays approved and does not change the option', async () => {
    const seeded = await seedPoll(pool, 'active');
    const requestId = await insertHistoricalRequest(pool, {
      pollId: seeded.pollId,
      field: 'option_text',
      optionId: seeded.optionId,
      originalText: seeded.optionText,
      proposedText: 'Alpa',
      validUntil: stillValidAt,
    });
    const applyService = createCorrectionApplyService(createPgCorrectionApplyRepository(pool), {
      now: () => appliedAt,
    });

    await expect(applyService.applyCorrectionRequest(requestId, applierId)).rejects.toBeInstanceOf(
      CorrectionValidationError,
    );

    const after = await snapshot(pool, seeded.pollId, requestId);
    expect(after.requestStatus).toBe('approved');
    expect(after.optionText).toBe(seeded.optionText);
    expect(after.logs).toBe('0');
  });

  it('RED suspended: expired approved option_text does not expire or restore suspension', async () => {
    const seeded = await seedPoll(pool, 'correction_pending');
    const requestId = await insertHistoricalRequest(pool, {
      pollId: seeded.pollId,
      field: 'option_text',
      optionId: seeded.optionId,
      originalText: seeded.optionText,
      proposedText: 'Alpa',
      validUntil: expiredAt,
    });
    const applyService = createSuspendedCorrectionApplyService(
      createPgSuspendedCorrectionRepository(pool, createPgCorrectionRepository(pool)),
      { now: () => appliedAt },
    );

    await expect(
      applyService.applySuspendedCorrectionRequest(requestId, applierId),
    ).rejects.toBeInstanceOf(CorrectionValidationError);

    const after = await snapshot(pool, seeded.pollId, requestId);
    expect(after.requestStatus).toBe('approved');
    expect(after.pollStatus).toBe('correction_pending');
    expect(after.optionText).toBe(seeded.optionText);
    expect(after.logs).toBe('0');
    expect(after.notices).toBe('0');
    expect(after.events).toBe('0');
  });

  it('CONTROL suspended: expired approved title expires and restores suspension', async () => {
    const seeded = await seedPoll(pool, 'correction_pending');
    const requestId = await insertHistoricalRequest(pool, {
      pollId: seeded.pollId,
      field: 'title',
      optionId: null,
      originalText: 'Historical Title',
      proposedText: 'Historical Titel',
      validUntil: expiredAt,
    });
    const applyService = createSuspendedCorrectionApplyService(
      createPgSuspendedCorrectionRepository(pool, createPgCorrectionRepository(pool)),
      { now: () => appliedAt },
    );

    await expect(
      applyService.applySuspendedCorrectionRequest(requestId, applierId),
    ).rejects.toBeInstanceOf(CorrectionExpiredError);

    const after = await snapshot(pool, seeded.pollId, requestId);
    expect(after.requestStatus).toBe('expired');
    expect(after.pollStatus).toBe('suspended');
    expect(after.title).toBe('Historical Title');
    expect(after.logs).toBe('0');
    expect(after.notices).toBe('0');
    expect(after.events).toBe('0');
  });

  it('unexpired suspended option_text stays correction_pending and approved', async () => {
    const seeded = await seedPoll(pool, 'correction_pending');
    const requestId = await insertHistoricalRequest(pool, {
      pollId: seeded.pollId,
      field: 'option_text',
      optionId: seeded.optionId,
      originalText: seeded.optionText,
      proposedText: 'Alpa',
      validUntil: stillValidAt,
    });
    const applyService = createSuspendedCorrectionApplyService(
      createPgSuspendedCorrectionRepository(pool, createPgCorrectionRepository(pool)),
      { now: () => appliedAt },
    );

    await expect(
      applyService.applySuspendedCorrectionRequest(requestId, applierId),
    ).rejects.toBeInstanceOf(CorrectionValidationError);

    const after = await snapshot(pool, seeded.pollId, requestId);
    expect(after.requestStatus).toBe('approved');
    expect(after.pollStatus).toBe('correction_pending');
    expect(after.optionText).toBe(seeded.optionText);
    expect(after.logs).toBe('0');
    expect(after.notices).toBe('0');
    expect(after.events).toBe('0');
  });
});
