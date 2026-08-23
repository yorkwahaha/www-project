import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { QualityFeedbackDuplicateError } from '../../src/polls/errors.js';
import { createPgPollRepository } from '../../src/polls/repository.js';
import { createPollService } from '../../src/polls/service.js';
import {
  applyMigrations,
  createIntegrationPool,
  listTableColumns,
  setUserTrustLevel,
  truncateBusinessTables,
} from '../helpers/pg-integration.js';

const creatorId = '11111111-1111-4111-8111-111111111111';
const voterA = '33333333-3333-4333-8333-333333333333';
const voterB = '44444444-4444-4444-8444-444444444444';

describe('Quality feedback PostgreSQL aggregate write', () => {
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

  it('binds receipts to official votes and keeps tags on poll-level aggregates only', async () => {
    const repository = createPgPollRepository(pool);
    const service = createPollService(repository);
    await repository.ensureUser(creatorId, 'Creator');
    await repository.ensureUser(voterA, 'Voter A');
    await repository.ensureUser(voterB, 'Voter B');
    await setUserTrustLevel(pool, voterA, 'official');
    await setUserTrustLevel(pool, voterB, 'official');

    const created = await service.createPoll(
      {
        creatorId,
        title: 'PG quality feedback',
        description: '',
        category: 'general',
        options: ['A', 'B'],
        eligibleRuleId: null,
        closesAt: new Date(Date.now() + 86_400_000),
        publish: true,
      },
      'Creator',
    );

    await service.castOfficialVoteByIndex(created.poll_id, voterA, 0);
    await service.castOfficialVoteByIndex(created.poll_id, voterB, 1);

    await expect(
      service.submitQualityFeedback(created.poll_id, voterA, '表達清楚'),
    ).resolves.toEqual({ ok: true });
    await expect(
      service.submitQualityFeedback(created.poll_id, voterA, '值得思考'),
    ).rejects.toBeInstanceOf(QualityFeedbackDuplicateError);
    await service.submitQualityFeedback(created.poll_id, voterB, '表達清楚');

    const receiptColumns = await listTableColumns(pool, 'poll_quality_feedback_receipts');
    expect(receiptColumns).toEqual(
      expect.arrayContaining(['user_id', 'poll_id', 'submitted_at']),
    );
    expect(receiptColumns).not.toContain('feedback_tag');
    expect(receiptColumns).not.toContain('option_id');

    const receipts = await pool.query<{ user_id: string; poll_id: string }>(
      `SELECT user_id, poll_id
         FROM poll_quality_feedback_receipts
        WHERE poll_id = $1
        ORDER BY user_id ASC`,
      [created.poll_id],
    );
    expect(receipts.rows).toEqual([
      { user_id: voterA, poll_id: created.poll_id },
      { user_id: voterB, poll_id: created.poll_id },
    ]);

    const aggregates = await pool.query<{
      poll_id: string;
      feedback_tag: string;
      aggregate_count: string;
    }>(
      `SELECT poll_id, feedback_tag, aggregate_count::text AS aggregate_count
         FROM poll_quality_feedback_aggregate
        WHERE poll_id = $1
        ORDER BY feedback_tag ASC`,
      [created.poll_id],
    );

    expect(aggregates.rows).toEqual([
      {
        poll_id: created.poll_id,
        feedback_tag: '表達清楚',
        aggregate_count: '2',
      },
    ]);
  });
});
