import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createPgPollRepository } from '../../src/polls/repository.js';
import { createPollService } from '../../src/polls/service.js';
import {
  applyMigrations,
  createIntegrationPool,
  truncateBusinessTables,
  setUserTrustLevel,
} from '../helpers/pg-integration.js';
import { PollReportDailyLimitError } from '../../src/polls/errors.js';

const creatorId = '11111111-1111-4111-8111-111111111111';
const testClosesAt = new Date(Date.now() + 7 * 86_400_000);
const testStartTime = new Date(Date.now() + 60_000);

function utcDayStart(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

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
    [userId, new Date(testStartTime.getTime() - 25 * 60 * 60 * 1000)],
  );
}

describe('G6 F07-A PostgreSQL report quota concurrency integration', () => {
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

  it('CONCURRENCY 1: 4 existing + 2 concurrent reports across different polls caps at exactly 5', async () => {
    const pollRepo = createPgPollRepository(pool);
    const pollService = createPollService(pollRepo, {
      now: () => testStartTime,
      pickSeatIds: (ids, count) => ids.slice(0, count),
    });

    await addOfficialUser(pool, pollRepo, creatorId, 'Creator User');

    // Create 6 published polls
    const pollIds: string[] = [];
    for (let i = 1; i <= 6; i += 1) {
      const poll = await pollService.createPoll(
        {
          creatorId,
          title: `PG Quota Poll ${i}`,
          description: `Description for poll ${i}`,
          category: 'general',
          options: ['Option A', 'Option B'],
          eligibleRuleId: null,
          closesAt: testClosesAt,
          publish: true,
        },
        'Creator User',
      );
      pollIds.push(poll.poll_id);
    }

    const userId = reporterId(1);
    await addOfficialUser(pool, pollRepo, userId, 'Reporter 1');
    for (let i = 0; i < 14; i += 1) {
      await addOfficialUser(pool, pollRepo, jurorId(i), `Juror ${i}`);
    }

    // 4 sequential reports on polls 0..3
    for (let i = 0; i < 4; i += 1) {
      await pollService.submitPollReport(pollIds[i]!, userId, 'spam_or_ads', null);
    }
    expect(
      await pollRepo.countReporterPollReportsSince(userId, utcDayStart(testStartTime)),
    ).toBe(4);

    // 2 concurrent reports across polls 4 and 5 directly calling pollService
    const results = await Promise.allSettled([
      pollService.submitPollReport(pollIds[4]!, userId, 'spam_or_ads', null),
      pollService.submitPollReport(pollIds[5]!, userId, 'spam_or_ads', null),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(PollReportDailyLimitError);

    const totalToday = await pollRepo.countReporterPollReportsSince(
      userId,
      utcDayStart(testStartTime),
    );
    expect(totalToday).toBe(5);
  });

  it('CONCURRENCY 2: 0 existing + 6 concurrent reports across different polls caps at exactly 5', async () => {
    const pollRepo = createPgPollRepository(pool);
    const pollService = createPollService(pollRepo, {
      now: () => testStartTime,
      pickSeatIds: (ids, count) => ids.slice(0, count),
    });

    await addOfficialUser(pool, pollRepo, creatorId, 'Creator User');

    const pollIds: string[] = [];
    for (let i = 1; i <= 6; i += 1) {
      const poll = await pollService.createPoll(
        {
          creatorId,
          title: `PG Quota Poll ${i}`,
          description: `Description for poll ${i}`,
          category: 'general',
          options: ['Option A', 'Option B'],
          eligibleRuleId: null,
          closesAt: testClosesAt,
          publish: true,
        },
        'Creator User',
      );
      pollIds.push(poll.poll_id);
    }

    const userId = reporterId(1);
    await addOfficialUser(pool, pollRepo, userId, 'Reporter 1');
    for (let i = 0; i < 14; i += 1) {
      await addOfficialUser(pool, pollRepo, jurorId(i), `Juror ${i}`);
    }

    const results = await Promise.allSettled(
      pollIds.map((pollId) =>
        pollService.submitPollReport(pollId, userId, 'spam_or_ads', null),
      ),
    );

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    expect(fulfilled).toHaveLength(5);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(PollReportDailyLimitError);

    const totalToday = await pollRepo.countReporterPollReportsSince(
      userId,
      utcDayStart(testStartTime),
    );
    expect(totalToday).toBe(5);
  });

  it('ISOLATION: independent users concurrently reporting do not block or deplete each other', async () => {
    const pollRepo = createPgPollRepository(pool);
    const pollService = createPollService(pollRepo, {
      now: () => testStartTime,
      pickSeatIds: (ids, count) => ids.slice(0, count),
    });

    await addOfficialUser(pool, pollRepo, creatorId, 'Creator User');

    const pollIds: string[] = [];
    for (let i = 1; i <= 6; i += 1) {
      const poll = await pollService.createPoll(
        {
          creatorId,
          title: `PG Quota Poll ${i}`,
          description: `Description for poll ${i}`,
          category: 'general',
          options: ['Option A', 'Option B'],
          eligibleRuleId: null,
          closesAt: testClosesAt,
          publish: true,
        },
        'Creator User',
      );
      pollIds.push(poll.poll_id);
    }

    const userA = reporterId(1);
    const userB = reporterId(2);
    await addOfficialUser(pool, pollRepo, userA, 'Reporter A');
    await addOfficialUser(pool, pollRepo, userB, 'Reporter B');
    for (let i = 0; i < 14; i += 1) {
      await addOfficialUser(pool, pollRepo, jurorId(i), `Juror ${i}`);
    }

    const reportsA = pollIds.slice(0, 5).map((pollId) =>
      pollService.submitPollReport(pollId, userA, 'spam_or_ads', null),
    );
    const reportsB = pollIds.slice(0, 5).map((pollId) =>
      pollService.submitPollReport(pollId, userB, 'spam_or_ads', null),
    );

    const [resultsA, resultsB] = await Promise.all([
      Promise.allSettled(reportsA),
      Promise.allSettled(reportsB),
    ]);

    expect(resultsA.filter((r) => r.status === 'fulfilled')).toHaveLength(5);
    expect(resultsB.filter((r) => r.status === 'fulfilled')).toHaveLength(5);

    const countA = await pollRepo.countReporterPollReportsSince(userA, utcDayStart(testStartTime));
    const countB = await pollRepo.countReporterPollReportsSince(userB, utcDayStart(testStartTime));
    expect(countA).toBe(5);
    expect(countB).toBe(5);
  });
});
