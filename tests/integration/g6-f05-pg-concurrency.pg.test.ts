import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createPgPollRepository } from '../../src/polls/repository.js';
import { createPollService } from '../../src/polls/service.js';
import {
  applyMigrations,
  createIntegrationPool,
  truncateBusinessTables,
  setUserTrustLevel,
} from '../helpers/pg-integration.js';

const creatorId = '11111111-1111-4111-8111-111111111111';
const now = new Date(Date.now() + 60_000);

function reporterId(n: number): string {
  return `11111111-2222-4333-8333-${n.toString().padStart(12, '0')}`;
}

function jurorId(n: number): string {
  return `22222222-3333-4333-8333-${n.toString().padStart(12, '0')}`;
}

async function addOfficialUser(
  pool: ReturnType<typeof createIntegrationPool>,
  pollRepo: ReturnType<typeof createPgPollRepository>,
  userId: string,
  name: string,
) {
  await pollRepo.ensureUser(userId, name);
  await setUserTrustLevel(pool, userId, 'official');
  await pool.query(
    `UPDATE users
        SET created_at = $2
      WHERE id = $1`,
    [userId, new Date(now.getTime() - 25 * 60 * 60 * 1000)],
  );
}

describe('G6 F05 PostgreSQL governance concurrency integration', () => {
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

  it('CONCURRENCY 1: 3 existing + 2 concurrent reports serialized by advisory transaction lock opens exactly 1 case without dropped reports', async () => {
    const pollRepo = createPgPollRepository(pool);
    const pollService = createPollService(pollRepo, {
      now: () => now,
      pickSeatIds: (ids, count) => ids.slice(0, count),
    });

    await pollRepo.ensureUser(creatorId, 'Creator');
    const poll = await pollService.createPoll(
      {
        creatorId,
        title: 'PG Concurrency 1 Poll',
        description: 'Testing 3+2 concurrent reports',
        category: 'general',
        options: ['Yes', 'No'],
        eligibleRuleId: null,
        closesAt: new Date(now.getTime() + 86_400_000),
        publish: true,
      },
      'Creator',
    );

    // Reporters 1..5
    for (let i = 1; i <= 5; i += 1) {
      await addOfficialUser(pool, pollRepo, reporterId(i), `Reporter ${i}`);
    }
    // 7 eligible jurors
    for (let i = 0; i < 7; i += 1) {
      await addOfficialUser(pool, pollRepo, jurorId(i), `Juror ${i}`);
    }

    // 3 reports submitted sequentially
    for (let i = 1; i <= 3; i += 1) {
      await pollService.submitPollReport(poll.poll_id, reporterId(i), 'spam_or_ads', null);
    }
    expect(await pollRepo.countPollReportsForReason(poll.poll_id, 'spam_or_ads')).toBe(3);
    expect(await pollRepo.findJuryCase(poll.poll_id, 'spam_or_ads', 1)).toBeNull();

    // 2 concurrent reports submitted via pollService (testing advisory xact lock and atomic maybeOpenJuryCase)
    await Promise.all([
      pollService.submitPollReport(poll.poll_id, reporterId(4), 'spam_or_ads', null),
      pollService.submitPollReport(poll.poll_id, reporterId(5), 'spam_or_ads', null),
    ]);

    // Verified: Exactly 5 reports, exactly 1 case opened, zero dropped
    expect(await pollRepo.countPollReportsForReason(poll.poll_id, 'spam_or_ads')).toBe(5);
    const juryCase = await pollRepo.findJuryCase(poll.poll_id, 'spam_or_ads', 1);
    expect(juryCase).not.toBeNull();
    expect(juryCase?.status).toBe('open');
  });

  it('CONCURRENCY 2: concurrent case opening on different reasons serialized by advisory lock prevents duplicate seats', async () => {
    const pollRepo = createPgPollRepository(pool);
    const pollService = createPollService(pollRepo, {
      now: () => now,
      pickSeatIds: (ids, count) => ids.slice(0, count),
    });

    await pollRepo.ensureUser(creatorId, 'Creator');
    const poll = await pollService.createPoll(
      {
        creatorId,
        title: 'PG Concurrency 2 Poll',
        description: 'Testing cross-reason seat isolation',
        category: 'general',
        options: ['Yes', 'No'],
        eligibleRuleId: null,
        closesAt: new Date(now.getTime() + 86_400_000),
        publish: true,
      },
      'Creator',
    );

    // 14 eligible jurors
    for (let i = 0; i < 14; i += 1) {
      await addOfficialUser(pool, pollRepo, jurorId(i), `Juror ${i}`);
    }

    // Seed 4 reports for Reason A ('spam_or_ads')
    for (let i = 1; i <= 4; i += 1) {
      await addOfficialUser(pool, pollRepo, reporterId(i), `Reporter ${i}`);
      await pollService.submitPollReport(poll.poll_id, reporterId(i), 'spam_or_ads', null);
    }
    // Seed 4 reports for Reason B ('hate_or_harassment')
    for (let i = 5; i <= 8; i += 1) {
      await addOfficialUser(pool, pollRepo, reporterId(i), `Reporter ${i}`);
      await pollService.submitPollReport(poll.poll_id, reporterId(i), 'hate_or_harassment', null);
    }
    // Reporters 9 and 10 for concurrent 5th reports
    await addOfficialUser(pool, pollRepo, reporterId(9), 'Reporter 9');
    await addOfficialUser(pool, pollRepo, reporterId(10), 'Reporter 10');

    // Concurrently open Reason A ('spam_or_ads') and Reason B ('hate_or_harassment') via pollService
    // Serialized by PostgreSQL advisory transaction lock on poll_id
    await Promise.all([
      pollService.submitPollReport(poll.poll_id, reporterId(9), 'spam_or_ads', null),
      pollService.submitPollReport(poll.poll_id, reporterId(10), 'hate_or_harassment', null),
    ]);

    const caseA = await pollRepo.findJuryCase(poll.poll_id, 'spam_or_ads', 1);
    const caseB = await pollRepo.findJuryCase(poll.poll_id, 'hate_or_harassment', 1);
    expect(caseA).not.toBeNull();
    expect(caseB).not.toBeNull();

    const seatsA = (
      await pool.query('SELECT user_id FROM poll_jury_seats WHERE case_id = $1', [caseA!.id])
    ).rows.map((r) => r.user_id);
    const seatsB = (
      await pool.query('SELECT user_id FROM poll_jury_seats WHERE case_id = $1', [caseB!.id])
    ).rows.map((r) => r.user_id);

    expect(seatsA).toHaveLength(7);
    expect(seatsB).toHaveLength(7);
    const intersection = seatsA.filter((id) => seatsB.includes(id));
    expect(intersection).toHaveLength(0);
  });

  it('ISOLATION 3: ON CONFLICT DO NOTHING absorbs 23505 without transaction 25P02 aborted state', async () => {
    const pollRepo = createPgPollRepository(pool);
    const pollService = createPollService(pollRepo, { now: () => now });

    await pollRepo.ensureUser(creatorId, 'Creator');
    const poll = await pollService.createPoll(
      {
        creatorId,
        title: 'PG 23505 Isolation Poll',
        description: 'Testing ON CONFLICT retention of healthy transaction state',
        category: 'general',
        options: ['Yes', 'No'],
        eligibleRuleId: null,
        closesAt: new Date(now.getTime() + 86_400_000),
        publish: true,
      },
      'Creator',
    );

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      // First insert creates case
      const res1 = await client.query(
        `INSERT INTO poll_jury_cases (poll_id, reason_code, round, status, opened_at)
         VALUES ($1, 'spam_or_ads', 1, 'open', $2)
         ON CONFLICT (poll_id, reason_code, round) DO NOTHING
         RETURNING id`,
        [poll.poll_id, now],
      );
      expect(res1.rowCount).toBe(1);

      // Second duplicate insert within same transaction is absorbed without 23505 abort
      const res2 = await client.query(
        `INSERT INTO poll_jury_cases (poll_id, reason_code, round, status, opened_at)
         VALUES ($1, 'spam_or_ads', 1, 'open', $2)
         ON CONFLICT (poll_id, reason_code, round) DO NOTHING
         RETURNING id`,
        [poll.poll_id, now],
      );
      expect(res2.rowCount).toBe(0);

      // Verify transaction is NOT aborted (25P02) and can execute subsequent SQL
      const checkRes = await client.query('SELECT 1 AS ok');
      expect(checkRes.rows[0].ok).toBe(1);

      // Commit succeeds cleanly
      await client.query('COMMIT');
    } finally {
      client.release();
    }
  });
});
