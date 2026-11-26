import { describe, expect, it } from 'vitest';
import type { Pool } from 'pg';
import { createInMemoryPollRepository } from '../../src/polls/in-memory-repository.js';
import { createPgPollRepository } from '../../src/polls/repository.js';
import { createPollService } from '../../src/polls/service.js';
import {
  PollReportDailyLimitError,
  PollReportDuplicateError,
} from '../../src/polls/errors.js';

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
  repository: ReturnType<typeof createInMemoryPollRepository>,
  userId: string,
  name: string,
) {
  await repository.ensureUser(userId, name);
  repository.setUserTrustLevel(userId, 'official');
  repository.setUserCreatedAt(userId, new Date(Date.now() - 30 * 86_400_000));
}

async function seedMultiPollEnvironment(pollCount = 6) {
  const repository = createInMemoryPollRepository();
  let currentTime = new Date(testStartTime.getTime());
  const service = createPollService(repository, {
    now: () => currentTime,
    pickSeatIds: (ids, count) => ids.slice(0, count),
  });

  await addOfficialUser(repository, creatorId, 'Creator User');

  const pollIds: string[] = [];
  for (let i = 1; i <= pollCount; i += 1) {
    const poll = await service.createPoll(
      {
        creatorId,
        title: `Test Poll ${i}`,
        description: `Description for test poll ${i}`,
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

  // Seed reporters 1 and 2
  await addOfficialUser(repository, reporterId(1), 'Reporter 1');
  await addOfficialUser(repository, reporterId(2), 'Reporter 2');

  // Seed 14 jurors
  for (let i = 0; i < 14; i += 1) {
    await addOfficialUser(repository, jurorId(i), `Juror ${i}`);
  }

  return {
    repository,
    service,
    pollIds,
    currentTime,
    setTime: (t: Date) => {
      currentTime = t;
    },
  };
}

describe('G6 F07-A daily report quota concurrency RED', () => {
  it('CONCURRENCY 1: 4 existing reports + 2 concurrent reports across different polls allows exactly 1 success and caps at 5', async () => {
    const { service, repository, pollIds, currentTime } = await seedMultiPollEnvironment(6);
    const userId = reporterId(1);

    // Seed 4 sequential reports on polls 0..3
    for (let i = 0; i < 4; i += 1) {
      await service.submitPollReport(pollIds[i]!, userId, 'spam_or_ads', null);
    }
    expect(await repository.countReporterPollReportsSince(userId, utcDayStart(currentTime))).toBe(4);

    // Inject microtask delay in countReporterPollReportsSince to simulate concurrent I/O race
    const originalCount = repository.countReporterPollReportsSince.bind(repository);
    repository.countReporterPollReportsSince = async (...args) => {
      await Promise.resolve();
      return originalCount(...args);
    };

    // Now submit 2 concurrent reports across different polls (polls 4 and 5)
    // On unpatched code, both count queries evaluate to 4 concurrently before either inserts,
    // so both succeed, violating the 5-per-day limit (yielding 6 reports total -> RED).
    const results = await Promise.allSettled([
      service.submitPollReport(pollIds[4]!, userId, 'spam_or_ads', null),
      service.submitPollReport(pollIds[5]!, userId, 'spam_or_ads', null),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(PollReportDailyLimitError);

    const totalToday = await repository.countReporterPollReportsSince(userId, utcDayStart(currentTime));
    expect(totalToday).toBe(5);
  });

  it('CONCURRENCY 2: 0 existing reports + 6 concurrent reports across different polls caps at exactly 5', async () => {
    const { service, repository, pollIds, currentTime } = await seedMultiPollEnvironment(6);
    const userId = reporterId(1);

    // Inject microtask delay in countReporterPollReportsSince to simulate concurrent I/O race
    const originalCount = repository.countReporterPollReportsSince.bind(repository);
    repository.countReporterPollReportsSince = async (...args) => {
      await Promise.resolve();
      return originalCount(...args);
    };

    // Submit 6 concurrent reports across polls 0..5
    // On unpatched code, all 6 check count = 0 concurrently, so all 6 succeed (yielding 6 reports -> RED).
    const results = await Promise.allSettled(
      pollIds.map((pollId) =>
        service.submitPollReport(pollId, userId, 'spam_or_ads', null),
      ),
    );

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    expect(fulfilled).toHaveLength(5);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(PollReportDailyLimitError);

    const totalToday = await repository.countReporterPollReportsSince(userId, utcDayStart(currentTime));
    expect(totalToday).toBe(5);
  });

  it('ISOLATION: independent quotas for different reporters allow concurrent submissions without mutual interference', async () => {
    const { service, repository, pollIds, currentTime } = await seedMultiPollEnvironment(6);
    const userA = reporterId(1);
    const userB = reporterId(2);

    // Users A and B concurrently report 5 polls each
    const reportsA = pollIds.slice(0, 5).map((pollId) =>
      service.submitPollReport(pollId, userA, 'spam_or_ads', null),
    );
    const reportsB = pollIds.slice(0, 5).map((pollId) =>
      service.submitPollReport(pollId, userB, 'spam_or_ads', null),
    );

    const [resultsA, resultsB] = await Promise.all([
      Promise.allSettled(reportsA),
      Promise.allSettled(reportsB),
    ]);

    expect(resultsA.filter((r) => r.status === 'fulfilled')).toHaveLength(5);
    expect(resultsB.filter((r) => r.status === 'fulfilled')).toHaveLength(5);

    const countA = await repository.countReporterPollReportsSince(userA, utcDayStart(currentTime));
    const countB = await repository.countReporterPollReportsSince(userB, utcDayStart(currentTime));
    expect(countA).toBe(5);
    expect(countB).toBe(5);
  });

  it('FAULT RECOVERY: rolled back report does not consume quota and allows retry', async () => {
    const { service, repository, pollIds, currentTime } = await seedMultiPollEnvironment(6);
    const userId = reporterId(1);

    // 4 successful reports on polls 0..3
    for (let i = 0; i < 4; i += 1) {
      await service.submitPollReport(pollIds[i]!, userId, 'spam_or_ads', null);
    }
    expect(await repository.countReporterPollReportsSince(userId, utcDayStart(currentTime))).toBe(4);

    // Pre-seed poll 4 with 4 reports from other users (jurors 0..3) under 'spam_or_ads'
    // so reporter 1's report will be the 5th report on poll 4, reaching the threshold to trigger createJuryCase
    for (let i = 0; i < 4; i += 1) {
      await service.submitPollReport(pollIds[4]!, jurorId(i), 'spam_or_ads', null);
    }
    expect(await repository.countPollReportsForReason(pollIds[4]!, 'spam_or_ads')).toBe(4);

    // Hook createJuryCase to simulate crash during jury case creation
    // insertPollReport succeeds, but the subsequent createJuryCase throws, forcing transaction rollback
    let crashOnce = true;
    const originalCreateJuryCase = repository.createJuryCase.bind(repository);
    repository.createJuryCase = async (input) => {
      if (crashOnce) {
        crashOnce = false;
        throw new Error('Simulated failure during jury case creation');
      }
      return originalCreateJuryCase(input);
    };

    await expect(
      service.submitPollReport(pollIds[4]!, userId, 'spam_or_ads', null),
    ).rejects.toThrow('Simulated failure during jury case creation');

    // Atomic transaction ensures reporter 1's quota was NOT consumed (remains 4)
    expect(await repository.countReporterPollReportsSince(userId, utcDayStart(currentTime))).toBe(4);

    // Report on poll 4 was rolled back (remains 4) and no jury case was opened
    expect(await repository.countPollReportsForReason(pollIds[4]!, 'spam_or_ads')).toBe(4);
    expect(await repository.findJuryCase(pollIds[4]!, 'spam_or_ads', 1)).toBeNull();

    // Retry succeeds cleanly and opens the jury case
    const retryRes = await service.submitPollReport(pollIds[4]!, userId, 'spam_or_ads', null);
    expect(retryRes.reported).toBe(true);
    expect(await repository.countReporterPollReportsSince(userId, utcDayStart(currentTime))).toBe(5);
    expect(await repository.countPollReportsForReason(pollIds[4]!, 'spam_or_ads')).toBe(5);
    expect(await repository.findJuryCase(pollIds[4]!, 'spam_or_ads', 1)).not.toBeNull();
  });

  it('DUPLICATE CONTRACT: duplicate report throws PollReportDuplicateError without consuming extra quota', async () => {
    const { service, repository, pollIds, currentTime } = await seedMultiPollEnvironment(2);
    const userId = reporterId(1);

    await service.submitPollReport(pollIds[0]!, userId, 'spam_or_ads', null);
    expect(await repository.countReporterPollReportsSince(userId, utcDayStart(currentTime))).toBe(1);

    await expect(
      service.submitPollReport(pollIds[0]!, userId, 'spam_or_ads', null),
    ).rejects.toBeInstanceOf(PollReportDuplicateError);

    // Quota count remains 1
    expect(await repository.countReporterPollReportsSince(userId, utcDayStart(currentTime))).toBe(1);
  });

  it('DATE BOUNDARY: reports from previous UTC day do not count against current day quota', async () => {
    const { service, repository, pollIds, setTime } = await seedMultiPollEnvironment(6);
    const userId = reporterId(1);

    // Submit 5 reports yesterday
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    setTime(yesterday);
    for (let i = 0; i < 5; i += 1) {
      await service.submitPollReport(pollIds[i]!, userId, 'spam_or_ads', null);
    }
    expect(await repository.countReporterPollReportsSince(userId, utcDayStart(yesterday))).toBe(5);

    // Advance to today
    const today = new Date(Date.now() + 60_000);
    setTime(today);
    expect(await repository.countReporterPollReportsSince(userId, utcDayStart(today))).toBe(0);

    // Today user can submit new reports
    const result = await service.submitPollReport(pollIds[5]!, userId, 'hate_or_harassment', null);
    expect(result.reported).toBe(true);
    expect(await repository.countReporterPollReportsSince(userId, utcDayStart(today))).toBe(1);
  });
});

type QueryRecord = { sql: string; params?: unknown[] };

class FakePgClient {
  readonly queries: QueryRecord[] = [];
  released = false;
  releaseCalls = 0;
  mockQuotaCount: number = 0;

  constructor(mockQuotaCount = 0) {
    this.mockQuotaCount = mockQuotaCount;
  }

  connect(): never {
    throw new Error('PoolClient.connect must never be called on an active transaction client');
  }

  async query<T = unknown>(
    sql: string,
    params?: unknown[],
  ): Promise<{ rows: T[]; rowCount?: number }> {
    this.queries.push({ sql, params });

    if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') {
      return { rows: [], rowCount: 0 };
    }
    if (sql.startsWith('SET LOCAL')) {
      return { rows: [], rowCount: 0 };
    }
    if (sql.includes('pg_advisory_xact_lock')) {
      return { rows: [{} as T], rowCount: 1 };
    }
    if (sql.includes('FROM polls')) {
      return {
        rows: [
          {
            id: params?.[0] ?? 'poll-1',
            creator_id: creatorId,
            status: 'active',
            title: 'Test Poll',
            category: 'general',
            closes_at: testClosesAt,
            created_at: new Date(),
            updated_at: new Date(),
          } as T,
        ],
        rowCount: 1,
      };
    }
    if (sql.includes('FROM users')) {
      if (sql.includes('SELECT') && sql.includes('WHERE id = $1')) {
        return {
          rows: [
            {
              id: params?.[0],
              display_name: 'Official User',
              trust_level: 'official',
              status: 'active',
              birth_year_month: new Date('1990-01-01'),
              residential_region: 'TW-TPE',
              created_at: new Date(Date.now() - 30 * 86_400_000),
              updated_at: new Date(),
            } as T,
          ],
          rowCount: 1,
        };
      }
      return {
        rows: Array.from({ length: 10 }, (_, i) => ({ id: jurorId(i) } as T)),
        rowCount: 10,
      };
    }
    if (sql.includes('FROM poll_reports') && sql.includes('COUNT(')) {
      if (sql.includes('WHERE reporter_id = $1')) {
        return { rows: [{ report_count: this.mockQuotaCount.toString() } as T], rowCount: 1 };
      }
      return { rows: [{ report_count: '0' } as T], rowCount: 1 };
    }
    if (sql.includes('INSERT INTO poll_reports')) {
      return {
        rows: [
          {
            id: 'report-1',
            poll_id: params?.[0],
            reporter_id: params?.[1],
            reason_code: params?.[2],
            reason_text: params?.[3],
            created_at: params?.[4],
          } as T,
        ],
        rowCount: 1,
      };
    }
    if (sql.includes('FROM poll_jury_cases')) {
      return { rows: [], rowCount: 0 };
    }
    return { rows: [], rowCount: 0 };
  }

  release(): void {
    this.released = true;
    this.releaseCalls += 1;
  }
}

class FakePgPool {
  readonly client: FakePgClient;
  readonly poolQueries: QueryRecord[] = [];
  connectCalls = 0;

  constructor(mockQuotaCount = 0) {
    this.client = new FakePgClient(mockQuotaCount);
  }

  async connect(): Promise<FakePgClient> {
    this.connectCalls += 1;
    return this.client;
  }

  async query<T = unknown>(
    sql: string,
    params?: unknown[],
  ): Promise<{ rows: T[]; rowCount?: number }> {
    this.poolQueries.push({ sql, params });
    const ephemeral = new FakePgClient();
    return ephemeral.query<T>(sql, params);
  }
}

describe('G6 F07-A PostgreSQL fake adapter quota atomic verification', () => {
  it('executes quota count, advisory lock, and report insert within single transaction client', async () => {
    const pool = new FakePgPool();
    const repo = createPgPollRepository(pool as unknown as Pool);
    const service = createPollService(repo, { now: () => testStartTime });

    await service.submitPollReport('poll-1', reporterId(1), 'spam_or_ads', null);

    expect(pool.connectCalls).toBe(1);
    expect(pool.client.released).toBe(true);
    expect(pool.client.releaseCalls).toBe(1);

    const querySqls = pool.client.queries.map((q) => q.sql);
    expect(querySqls[0]).toBe('BEGIN');
    expect(querySqls[querySqls.length - 1]).toBe('COMMIT');

    // Quota check MUST be executed on client inside the transaction (between BEGIN and COMMIT)
    const quotaQueryIdx = querySqls.findIndex(
      (sql) => sql.includes('FROM poll_reports') && sql.includes('COUNT(') && sql.includes('WHERE reporter_id = $1'),
    );
    expect(quotaQueryIdx).toBeGreaterThan(0);

    // Advisory lock for reporter quota MUST be acquired
    const reporterLockIdx = querySqls.findIndex((sql) =>
      sql.includes('pg_advisory_xact_lock') && sql.includes('www_poll_report_quota'),
    );
    expect(reporterLockIdx).toBeGreaterThan(0);

    // Advisory lock for poll governance MUST be acquired
    const pollLockIdx = querySqls.findIndex((sql) =>
      sql.includes('pg_advisory_xact_lock') && sql.includes('www_poll_jury'),
    );
    expect(pollLockIdx).toBeGreaterThan(0);

    // Lock ordering: reporter quota lock BEFORE poll governance lock
    expect(reporterLockIdx).toBeLessThan(pollLockIdx);

    // Report insert must occur after locks and quota check
    const insertIdx = querySqls.findIndex((sql) => sql.includes('INSERT INTO poll_reports'));
    expect(insertIdx).toBeGreaterThan(quotaQueryIdx);
    expect(insertIdx).toBeGreaterThan(pollLockIdx);
  });

  it('rolls back transaction, does not commit, and skips report insert when daily quota of 5 is exceeded', async () => {
    const pool = new FakePgPool(5);
    const repo = createPgPollRepository(pool as unknown as Pool);
    const service = createPollService(repo, { now: () => testStartTime });

    await expect(
      service.submitPollReport('poll-1', reporterId(1), 'spam_or_ads', null),
    ).rejects.toBeInstanceOf(PollReportDailyLimitError);

    expect(pool.connectCalls).toBe(1);
    expect(pool.client.released).toBe(true);
    expect(pool.client.releaseCalls).toBe(1);

    const querySqls = pool.client.queries.map((q) => q.sql);
    expect(querySqls).toContain('BEGIN');
    expect(querySqls).toContain('ROLLBACK');
    expect(querySqls).not.toContain('COMMIT');

    const hasInsert = querySqls.some((sql) => sql.includes('INSERT INTO poll_reports'));
    expect(hasInsert).toBe(false);
  });
});
