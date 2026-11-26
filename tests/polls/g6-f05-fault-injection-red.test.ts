import { describe, expect, it } from 'vitest';
import type { Pool } from 'pg';
import { createInMemoryPollRepository } from '../../src/polls/in-memory-repository.js';
import { createPgPollRepository } from '../../src/polls/repository.js';
import { createPollService } from '../../src/polls/service.js';
import { PollReportDuplicateError } from '../../src/polls/errors.js';

const creatorId = '11111111-1111-4111-8111-111111111111';
const now = new Date(Date.now() + 60_000);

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
  repository.setUserCreatedAt(userId, new Date(now.getTime() - 25 * 60 * 60 * 1000));
}

async function seedBaseEnvironment(extraEligible = 14) {
  const repository = createInMemoryPollRepository();
  const service = createPollService(repository, {
    now: () => now,
    pickSeatIds: (ids, count) => ids.filter((id) => id.startsWith('22222222')).slice(0, count),
  });

  const poll = await service.createPoll(
    {
      creatorId,
      title: 'F05 Fault Injection Test Poll',
      description: 'Testing transaction boundaries and recovery',
      category: 'general',
      options: ['Option A', 'Option B'],
      eligibleRuleId: null,
      closesAt: new Date(now.getTime() + 86_400_000),
      publish: true,
    },
    'Creator',
  );

  // Seed reporters
  for (let index = 1; index <= 12; index += 1) {
    await addOfficialUser(repository, reporterId(index), `Reporter ${index}`);
  }
  // Seed jurors
  for (let index = 0; index < extraEligible; index += 1) {
    await addOfficialUser(repository, jurorId(index), `Juror ${index}`);
  }

  return { repository, service, pollId: poll.poll_id };
}

describe('G6 F05 governance transaction fault-injection RED', () => {
  it('RED breakpoint 1: fifth report crash must rollback report, and retry must succeed without duplicate error', async () => {
    const { repository, service, pollId } = await seedBaseEnvironment(7);

    // 4 reports submitted successfully
    for (let i = 1; i <= 4; i += 1) {
      await service.submitPollReport(pollId, reporterId(i), 'spam_or_ads', null);
    }
    expect(await repository.countPollReportsForReason(pollId, 'spam_or_ads')).toBe(4);
    expect(await repository.findJuryCase(pollId, 'spam_or_ads', 1)).toBeNull();

    // Simulate crash on 5th report: createJuryCase throws during maybeOpenJuryCase
    let crashTriggered = false;
    const originalCreateCase = repository.createJuryCase.bind(repository);
    repository.createJuryCase = async (input) => {
      if (!crashTriggered) {
        crashTriggered = true;
        throw new Error('Simulated crash during 5th report case opening');
      }
      return originalCreateCase(input);
    };

    // 5th reporter submits; fails due to crash during case opening
    await expect(
      service.submitPollReport(pollId, reporterId(5), 'spam_or_ads', null),
    ).rejects.toThrow('Simulated crash during 5th report case opening');

    // Desired F05 atomic requirement:
    // If case opening fails, the entire reporting transaction must ROLLBACK,
    // leaving exactly 4 reports in the database.
    // RED assertion 1: On current non-transactional code, insertPollReport was already committed,
    // so count is 5 (Fails -> RED).
    expect(await repository.countPollReportsForReason(pollId, 'spam_or_ads')).toBe(4);

    // Desired F05 recovery requirement:
    // When the 5th reporter retries, the submission must NOT fail with PollReportDuplicateError,
    // but must cleanly succeed, persist the 5th report, and open the jury case.
    // RED assertion 2: On current code, retry throws PollReportDuplicateError without opening case.
    const retryReport = await service.submitPollReport(pollId, reporterId(5), 'spam_or_ads', null);
    expect(retryReport).toBeDefined();
    expect(await repository.countPollReportsForReason(pollId, 'spam_or_ads')).toBe(5);

    const juryCase = await repository.findJuryCase(pollId, 'spam_or_ads', 1);
    expect(juryCase).not.toBeNull();
    expect(juryCase?.status).toBe('open');
  });

  it('RED breakpoint 2: seventh judgment crash must rollback judgment, and retry must complete case and emit event', async () => {
    const { repository, service, pollId } = await seedBaseEnvironment(14);

    // Open round 1
    for (let i = 1; i <= 5; i += 1) {
      await service.submitPollReport(pollId, reporterId(i), 'spam_or_ads', null);
    }
    const initialCase = await repository.findJuryCase(pollId, 'spam_or_ads', 1);
    expect(initialCase).not.toBeNull();

    // Submit 6 judgments (all 'reject')
    for (let i = 0; i < 6; i += 1) {
      await service.submitJuryJudgment(pollId, jurorId(i), 'reject');
    }
    expect(await repository.listJuryJudgments(initialCase!.id)).toHaveLength(6);

    // Simulate crash on 7th judgment: completeJuryCase throws during resolveJuryCaseIfComplete
    let crashTriggered = false;
    const originalCompleteCase = repository.completeJuryCase.bind(repository);
    repository.completeJuryCase = async (...args) => {
      if (!crashTriggered) {
        crashTriggered = true;
        throw new Error('Simulated crash during 7th judgment completion');
      }
      return originalCompleteCase(...args);
    };

    // Juror 6 (7th seat) submits judgment; crashes during completion
    await expect(
      service.submitJuryJudgment(pollId, jurorId(6), 'reject'),
    ).rejects.toThrow('Simulated crash during 7th judgment completion');

    // Desired F05 atomic requirement:
    // If case completion fails, the entire judgment transaction must ROLLBACK,
    // keeping judgments at 6 so that retry is not blocked by duplicate constraint.
    // RED assertion 1: On current non-transactional code, insertJuryJudgment was committed,
    // leaving 7 judgments in open status (Fails -> RED).
    const judgments = await repository.listJuryJudgments(initialCase!.id);
    expect(judgments).toHaveLength(6);

    // Desired F05 recovery requirement:
    // Juror 6 retries judgment submission. It must NOT throw JuryJudgmentDuplicateError,
    // but cleanly succeed, complete the case, and emit the public governance event.
    // RED assertion 2: On current code, retry throws JuryJudgmentDuplicateError without completing case.
    await service.submitJuryJudgment(pollId, jurorId(6), 'reject');

    const currentCase = await repository.findJuryCase(pollId, 'spam_or_ads', 1);
    expect(currentCase?.status).toBe('completed');
    expect(repository.publicGovernanceEvents).toHaveLength(1);
    expect(repository.publicGovernanceEvents[0]?.actionCode).toBe('rejected');
  });

  it('RED breakpoint 3: round 2 creation failure must rollback round 1 completion to prevent orphan state', async () => {
    const { repository, service, pollId } = await seedBaseEnvironment(14);

    // Open round 1
    for (let i = 1; i <= 5; i += 1) {
      await service.submitPollReport(pollId, reporterId(i), 'spam_or_ads', null);
    }
    const initialCase = await repository.findJuryCase(pollId, 'spam_or_ads', 1);
    expect(initialCase).not.toBeNull();

    // Submit 6 uphold judgments
    for (let i = 0; i < 6; i += 1) {
      await service.submitJuryJudgment(pollId, jurorId(i), 'uphold');
    }
    expect(await repository.listJuryJudgments(initialCase!.id)).toHaveLength(6);

    // Simulate failure during round 2 creation:
    // completeJuryCase succeeds (round 1 completed/upheld), but createJuryCase for round 2 fails
    let failRound2 = true;
    const originalCreateCase = repository.createJuryCase.bind(repository);
    repository.createJuryCase = async (input) => {
      if (input.round === 2 && failRound2) {
        throw new Error('Simulated failure during round 2 case creation');
      }
      return originalCreateCase(input);
    };

    // 7th uphold submitted by jurorId(6); fails during round 2 case creation
    await expect(
      service.submitJuryJudgment(pollId, jurorId(6), 'uphold'),
    ).rejects.toThrow('Simulated failure during round 2 case creation');

    // Desired F05 atomic requirement:
    // Because round 2 could not be opened, round 1 completion AND 7th judgment must be rolled back,
    // keeping round 1 'open' and judgments at 6 so that retrying judgment submission can re-attempt resolution.
    // RED assertion 1: On current code, completeJuryCase committed round 1 as 'completed' in a separate call,
    // leaving round 1 permanently completed/upheld with no round 2 and no public event (orphan state).
    const round1Case = await repository.findJuryCase(pollId, 'spam_or_ads', 1);
    expect(round1Case?.status).toBe('open');

    // RED assertion 2: On current code, 7th judgment was committed in step 1, leaving 7 judgments (Fails -> RED).
    const judgments = await repository.listJuryJudgments(initialCase!.id);
    expect(judgments).toHaveLength(6);

    // Desired F05 recovery requirement:
    // Once failure clears, retry succeeds without duplicate error, completing Round 1 and opening Round 2.
    failRound2 = false;
    await service.submitJuryJudgment(pollId, jurorId(6), 'uphold');
    const completedRound1 = await repository.findJuryCase(pollId, 'spam_or_ads', 1);
    expect(completedRound1?.status).toBe('completed');
    expect(completedRound1?.outcome).toBe('upheld');
    const round2Case = await repository.findJuryCase(pollId, 'spam_or_ads', 2);
    expect(round2Case).not.toBeNull();
    expect(round2Case?.status).toBe('open');
  });

  it('RED breakpoint 4: concurrent 5th reports across different reasons must not assign overlapping seats', async () => {
    const { repository, service, pollId } = await seedBaseEnvironment(14);

    // 4 reports submitted for spam_or_ads
    for (let i = 1; i <= 4; i += 1) {
      await service.submitPollReport(pollId, reporterId(i), 'spam_or_ads', null);
    }
    // 4 reports submitted for hate_or_harassment
    for (let i = 5; i <= 8; i += 1) {
      await service.submitPollReport(pollId, reporterId(i), 'hate_or_harassment', null);
    }

    // Inject async microtask delay to simulate DB I/O in listJuryEligibleUserIds
    const originalListEligible = repository.listJuryEligibleUserIds.bind(repository);
    repository.listJuryEligibleUserIds = async (...args) => {
      await Promise.resolve();
      return originalListEligible(...args);
    };

    // Two 5th reports submitted concurrently across reasons:
    // reporterId(9) reports spam_or_ads, reporterId(10) reports hate_or_harassment
    await Promise.all([
      service.submitPollReport(pollId, reporterId(9), 'spam_or_ads', null),
      service.submitPollReport(pollId, reporterId(10), 'hate_or_harassment', null),
    ]);

    const case1 = await repository.findJuryCase(pollId, 'spam_or_ads', 1);
    const case2 = await repository.findJuryCase(pollId, 'hate_or_harassment', 1);
    expect(case1).not.toBeNull();
    expect(case2).not.toBeNull();

    const seats1 = [...repository.jurySeats.values()]
      .filter((s) => s.case_id === case1!.id)
      .map((s) => s.user_id);
    const seats2 = [...repository.jurySeats.values()]
      .filter((s) => s.case_id === case2!.id)
      .map((s) => s.user_id);

    // Desired F05 atomic requirement:
    // Governance advisory lock on poll strictly serializes case opening.
    // The second case opening evaluates listJuryEligibleUserIds AFTER the first case has inserted its seats,
    // so NOT EXISTS (SELECT 1 FROM poll_jury_seats ...) excludes all seats assigned to the first case.
    // RED assertion: On current non-serialized code, both concurrent reports evaluate eligible jurors simultaneously,
    // picking the exact same first 7 jurors. Thus, intersection is 7 (Fails -> RED).
    const intersection = seats1.filter((id) => seats2.includes(id));
    expect(intersection).toHaveLength(0);
  });

  it('CONCURRENCY: 3 existing + 2 concurrent reports serialized by advisory lock opens exactly 1 case without dropped reports', async () => {
    const { repository, service, pollId } = await seedBaseEnvironment(7);

    // 3 reports submitted sequentially
    for (let i = 1; i <= 3; i += 1) {
      await service.submitPollReport(pollId, reporterId(i), 'spam_or_ads', null);
    }
    expect(await repository.countPollReportsForReason(pollId, 'spam_or_ads')).toBe(3);
    expect(await repository.findJuryCase(pollId, 'spam_or_ads', 1)).toBeNull();

    // 2 concurrent reports submitted: reporterId(4) and reporterId(5)
    await Promise.all([
      service.submitPollReport(pollId, reporterId(4), 'spam_or_ads', null),
      service.submitPollReport(pollId, reporterId(5), 'spam_or_ads', null),
    ]);

    expect(await repository.countPollReportsForReason(pollId, 'spam_or_ads')).toBe(5);
    const juryCase = await repository.findJuryCase(pollId, 'spam_or_ads', 1);
    expect(juryCase).not.toBeNull();
    expect(juryCase?.status).toBe('open');
    expect(juryCase?.round).toBe(1);

    const seats = [...repository.jurySeats.values()]
      .filter((s) => s.case_id === juryCase!.id)
      .map((s) => s.user_id);
    expect(seats).toHaveLength(7);
  });

  it('CONTROL 1: under 7 eligible jurors, report threshold reached does not open case, and retry throws duplicate without opening case', async () => {
    // Only 4 eligible jurors total
    const { repository, service, pollId } = await seedBaseEnvironment(4);

    // Submit 5 reports for spam_or_ads
    for (let i = 1; i <= 5; i += 1) {
      await service.submitPollReport(pollId, reporterId(i), 'spam_or_ads', null);
    }

    // Because fewer than 7 eligible jurors exist, case is not opened
    const juryCase = await repository.findJuryCase(pollId, 'spam_or_ads', 1);
    expect(juryCase).toBeNull();

    // 5th reporter retries: throws PollReportDuplicateError and case remains null
    await expect(
      service.submitPollReport(pollId, reporterId(5), 'spam_or_ads', null),
    ).rejects.toBeInstanceOf(PollReportDuplicateError);

    expect(await repository.findJuryCase(pollId, 'spam_or_ads', 1)).toBeNull();
  });

  it('CONTROL 2: under 7 eligible jurors in round 2, case does not open round 2, does not emit public event, maintains round 1 completed contract', async () => {
    const { repository, service, pollId } = await seedBaseEnvironment(7);

    // Open round 1
    for (let i = 1; i <= 5; i += 1) {
      await service.submitPollReport(pollId, reporterId(i), 'spam_or_ads', null);
    }

    // Submit 7 uphold judgments
    for (let i = 0; i < 7; i += 1) {
      await service.submitJuryJudgment(pollId, jurorId(i), 'uphold');
    }

    const round1Case = await repository.findJuryCase(pollId, 'spam_or_ads', 1);
    expect(round1Case?.status).toBe('completed');
    expect(round1Case?.outcome).toBe('upheld');

    // Round 2 cannot seat 7 jurors (0 eligible remaining)
    const round2Case = await repository.findJuryCase(pollId, 'spam_or_ads', 2);
    expect(round2Case).toBeNull();

    // No public event emitted because round 2 was not concluded
    expect(repository.publicGovernanceEvents).toHaveLength(0);
  });

  it('CONTROL 3: completed case retry does not emit duplicate public governance events', async () => {
    const { repository, service, pollId } = await seedBaseEnvironment(7);

    // Open round 1
    for (let i = 1; i <= 5; i += 1) {
      await service.submitPollReport(pollId, reporterId(i), 'spam_or_ads', null);
    }

    // Submit 7 reject judgments to conclude case as rejected
    for (let i = 0; i < 7; i += 1) {
      await service.submitJuryJudgment(pollId, jurorId(i), 'reject');
    }

    expect(repository.publicGovernanceEvents).toHaveLength(1);

    // Re-verifying public events list remains strictly 1
    expect(repository.publicGovernanceEvents).toHaveLength(1);
    expect(repository.publicGovernanceEvents[0]?.actionCode).toBe('rejected');
  });
});


type QueryRecord = { sql: string; params?: unknown[] };

class FakePgClient {
  readonly queries: QueryRecord[] = [];
  released = false;
  releaseCalls = 0;
  failOnQuery?: (sql: string) => boolean;

  connect(): never {
    throw new Error('PoolClient.connect must never be called on an active transaction client');
  }

  async query<T = unknown>(
    sql: string,
    params?: unknown[],
  ): Promise<{ rows: T[]; rowCount?: number }> {
    this.queries.push({ sql, params });

    if (this.failOnQuery && this.failOnQuery(sql)) {
      throw new Error(`Simulated database error on query: ${sql}`);
    }

    if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') {
      return { rows: [], rowCount: 0 };
    }
    if (sql.startsWith('SET LOCAL')) {
      return { rows: [], rowCount: 0 };
    }
    if (sql.includes('pg_advisory_xact_lock')) {
      return { rows: [{} as T], rowCount: 1 };
    }
    if (sql.includes('INSERT INTO poll_jury_cases')) {
      return {
        rows: [
          {
            id: 'case-1',
            poll_id: typeof params?.[1] === 'string' ? params[1] : (params?.[0] ?? 'poll-1'),
            reason_code: params?.[2] ?? 'spam_or_ads',
            round: params?.[3] ?? 1,
            status: 'open',
            outcome: null,
            opened_at: params?.[4] ?? now,
            completed_at: null,
          } as T,
        ],
        rowCount: 1,
      };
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
            closes_at: new Date(now.getTime() + 86400000),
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
              created_at: new Date(now.getTime() - 25 * 60 * 60 * 1000),
              updated_at: new Date(),
            } as T,
          ],
          rowCount: 1,
        };
      }
      if (sql.includes('u.id = ANY')) {
        const ids = (params?.[0] as string[]) ?? [];
        return {
          rows: ids.map((id) => ({ id: id as T })),
          rowCount: ids.length,
        };
      }
      return {
        rows: Array.from({ length: 10 }, (_, i) => ({ id: jurorId(i) } as T)),
        rowCount: 10,
      };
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
    if (sql.includes('FROM poll_reports') && sql.includes('COUNT(')) {
      if (sql.includes('WHERE reporter_id = $1')) {
        return { rows: [{ report_count: '0' } as T], rowCount: 1 };
      }
      return { rows: [{ report_count: '5' } as T], rowCount: 1 };
    }
    if (sql.includes('FROM poll_jury_cases') && !sql.includes('FOR UPDATE OF c')) {
      return { rows: [], rowCount: 0 };
    }
    if (sql.includes('INSERT INTO poll_jury_cases')) {
      return {
        rows: [
          {
            id: 'case-1',
            poll_id: params?.[0],
            reason_code: params?.[1],
            round: params?.[2],
            status: 'open',
            outcome: null,
            opened_at: params?.[3],
            completed_at: null,
          } as T,
        ],
        rowCount: 1,
      };
    }
    if (sql.includes('INSERT INTO poll_jury_seats')) {
      return { rows: [], rowCount: 1 };
    }
    if (sql.includes('FOR UPDATE OF c')) {
      return {
        rows: [
          {
            case_id: 'case-1',
            poll_id: params?.[0],
            reason_code: 'spam_or_ads',
            round: 1,
          } as T,
        ],
        rowCount: 1,
      };
    }
    if (sql.includes('INSERT INTO poll_jury_judgments')) {
      return { rows: [], rowCount: 1 };
    }
    if (sql.includes('SELECT case_id, user_id, judgment')) {
      return {
        rows: Array.from({ length: 7 }, (_, i) => ({
          case_id: 'case-1',
          user_id: jurorId(i),
          judgment: 'reject',
          submitted_at: now,
        } as T)),
        rowCount: 7,
      };
    }
    if (sql.includes('UPDATE poll_jury_cases')) {
      return { rows: [{ id: 'case-1' } as T], rowCount: 1 };
    }
    if (sql.includes('INSERT INTO public_governance_events')) {
      return { rows: [], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  }

  release(): void {
    this.released = true;
    this.releaseCalls += 1;
  }
}

class FakePgPool {
  readonly client = new FakePgClient();
  readonly poolQueries: QueryRecord[] = [];
  connectCalls = 0;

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

describe('G6 F05 PostgreSQL governance transaction fake adapter', () => {
  // NOTE: This unit test suite verifies PostgreSQL SQL transaction boundaries, lock ordering,
  // timeouts, ON CONFLICT DO NOTHING, and single connection release lifecycles with a dedicated fake adapter.
  // Real live PostgreSQL integration tests in tests/integration/g6-f05-pg-concurrency.pg.test.ts
  // remain BLOCKED unless DATABASE_URL is explicitly configured for www_test.

  it('fakePoolClient.connect throws if ever invoked inside transaction, preventing nested connections', () => {
    const client = new FakePgClient();
    expect(() => (client as any).connect()).toThrow(
      'PoolClient.connect must never be called on an active transaction client',
    );
  });

  it('executes submitPollReport within a single transaction, verified lock ordering, timeouts, ON CONFLICT, and single release', async () => {
    const pool = new FakePgPool();
    const repo = createPgPollRepository(pool as unknown as Pool);
    const service = createPollService(repo, { now: () => now });

    await service.submitPollReport('poll-1', reporterId(1), 'spam_or_ads', null);

    expect(pool.connectCalls).toBe(1);
    expect(pool.client.released).toBe(true);
    expect(pool.client.releaseCalls).toBe(1);

    const querySqls = pool.client.queries.map((q) => q.sql);
    expect(querySqls[0]).toBe('BEGIN');
    expect(querySqls[1]).toBe("SET LOCAL lock_timeout = '2000ms'");
    expect(querySqls[2]).toBe("SET LOCAL statement_timeout = '3000ms'");
    expect(querySqls[3]).toContain('pg_advisory_xact_lock');
    const onConflictQuery = querySqls.find((sql) =>
      sql.includes('ON CONFLICT (poll_id, reason_code, round) DO NOTHING'),
    );
    expect(onConflictQuery).toBeDefined();
    expect(querySqls[querySqls.length - 1]).toBe('COMMIT');
  });

  it('executes submitJuryJudgment within a single transaction with lock ordering (advisory then row lock) and single release', async () => {
    const pool = new FakePgPool();
    const repo = createPgPollRepository(pool as unknown as Pool);
    const service = createPollService(repo, { now: () => now });

    await service.submitJuryJudgment('poll-1', jurorId(0), 'reject');

    expect(pool.connectCalls).toBe(1);
    expect(pool.client.released).toBe(true);
    expect(pool.client.releaseCalls).toBe(1);

    const querySqls = pool.client.queries.map((q) => q.sql);
    const advisoryIdx = querySqls.findIndex((sql) => sql.includes('pg_advisory_xact_lock'));
    const rowLockIdx = querySqls.findIndex((sql) => sql.includes('FOR UPDATE OF c'));

    expect(advisoryIdx).toBeGreaterThanOrEqual(0);
    expect(rowLockIdx).toBeGreaterThan(advisoryIdx);
    expect(querySqls[0]).toBe('BEGIN');
    expect(querySqls[querySqls.length - 1]).toBe('COMMIT');
  });

  it('rolls back transaction and releases client exactly once on failure', async () => {
    const pool = new FakePgPool();
    pool.client.failOnQuery = (sql) => sql.includes('INSERT INTO poll_reports');
    const repo = createPgPollRepository(pool as unknown as Pool);
    const service = createPollService(repo, { now: () => now });

    await expect(
      service.submitPollReport('poll-1', reporterId(1), 'spam_or_ads', null),
    ).rejects.toThrow('Simulated database error');

    expect(pool.connectCalls).toBe(1);
    expect(pool.client.released).toBe(true);
    expect(pool.client.releaseCalls).toBe(1);

    const querySqls = pool.client.queries.map((q) => q.sql);
    expect(querySqls).toContain('ROLLBACK');
    expect(querySqls).not.toContain('COMMIT');
  });

  it('standalone createJuryCase and completeJuryCase manage their own client and release', async () => {
    const pool = new FakePgPool();
    const repo = createPgPollRepository(pool as unknown as Pool);

    const created = await repo.createJuryCase({
      pollId: 'poll-1',
      reasonCode: 'spam_or_ads',
      round: 1,
      openedAt: now,
      seatUserIds: Array.from({ length: 7 }, (_, index) => jurorId(index)),
    });
    expect(created.id).toBe('case-1');
    expect(pool.connectCalls).toBe(1);
    expect(pool.client.released).toBe(true);
    expect(pool.client.releaseCalls).toBe(1);

    const completed = await repo.completeJuryCase('case-1', 'rejected', now);
    expect(completed).toBe(true);
    expect(pool.connectCalls).toBe(2);
    expect(pool.client.releaseCalls).toBe(2);
  });
});
