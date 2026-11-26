import { setTimeout as delay } from 'node:timers/promises';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import pg from 'pg';
import { createPgPollRepository } from '../../src/polls/repository.js';
import { createPollService } from '../../src/polls/service.js';
import {
  applyMigrations,
  createIntegrationPool,
  truncateBusinessTables,
  setUserTrustLevel,
  assertIntegrationDatabaseUrl,
} from '../helpers/pg-integration.js';
import { JurySeatVerificationError } from '../../src/polls/errors.js';

const creatorId = '11111111-1111-4111-8111-111111111111';
const testClosesAt = new Date(Date.now() + 7 * 86_400_000);
const testStartTime = new Date(Date.now() + 60_000);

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
        SET created_at = $2,
            birth_year_month = '1990-01-01',
            residential_region = 'TW-TPE'
      WHERE id = $1`,
    [userId, new Date(testStartTime.getTime() - 25 * 60 * 60 * 1000)],
  );
}

async function waitForBlockedBy(pool: pg.Pool, waiterPid: number, blockerPid: number) {
  const deadline = Date.now() + 1_500;
  while (Date.now() < deadline) {
    const { rows } = await pool.query<{ blocked: boolean }>(
      'SELECT $2::integer = ANY(pg_blocking_pids($1)) AS blocked',
      [waiterPid, blockerPid],
    );
    if (rows[0]?.blocked) return;
    await delay(10);
  }
  throw new Error('Expected PostgreSQL transaction to wait for the specified blocker');
}

describe('G6 F07 PostgreSQL jury eligibility concurrency integration', () => {
  const pool = createIntegrationPool();
  const judgePool = new pg.Pool({
    connectionString: assertIntegrationDatabaseUrl(), max: 1, idleTimeoutMillis: 0,
  });
  const judgingService = createPollService(createPgPollRepository(judgePool));
  let judgePid: number;

  beforeAll(async () => {
    await applyMigrations();
    const { rows } = await judgePool.query<{ pid: number }>('SELECT pg_backend_pid() AS pid');
    judgePid = rows[0]!.pid;
  });

  beforeEach(async () => {
    await truncateBusinessTables(pool);
  });

  afterAll(async () => {
    await Promise.all([pool.end(), judgePool.end()]);
  });

  it('CONTROLLED TOKEN FIXTURE 1: candidate token inserted in independent connection during sampling window, excluded from jury seats', async () => {
    const pollRepo = createPgPollRepository(pool);
    const pollService = createPollService(pollRepo, {
      now: () => testStartTime,
      pickSeatIds: (ids, count) => ids.slice(0, count),
    });

    await addOfficialUser(pool, pollRepo, creatorId, 'Creator User');

    const poll = await pollService.createPoll(
      {
        creatorId,
        title: 'PG Jury Eligibility Test Poll Pre-Verify',
        description: 'Description for PG pre-verify exclusion test',
        category: 'general',
        options: ['Option A', 'Option B'],
        eligibleRuleId: null,
        closesAt: testClosesAt,
        publish: true,
      },
      'Creator User',
    );
    const pollId = poll.poll_id;

    for (let i = 0; i < 5; i += 1) {
      await addOfficialUser(pool, pollRepo, reporterId(i), `Reporter ${i}`);
    }
    for (let i = 0; i < 14; i += 1) {
      await addOfficialUser(pool, pollRepo, jurorId(i), `Juror Candidate ${i}`);
    }

    // 4 reports
    for (let i = 0; i < 4; i += 1) {
      await pollService.submitPollReport(pollId, reporterId(i), 'spam_or_ads', null);
    }

    const candidate = jurorId(0);

    let hookCount = 0;
    const originalWithGovTx = pollRepo.withGovernanceTransaction.bind(pollRepo);
    pollRepo.withGovernanceTransaction = async (pId, operation, options) => {
      return originalWithGovTx(pId, async (txRepo) => {
        const originalTxListEligible = txRepo.listJuryEligibleUserIds.bind(txRepo);
        const wrappedTxRepo = {
          ...txRepo,
          listJuryEligibleUserIds: async (pollIdArg: string, creatorIdArg: string) => {
            const eligible = await originalTxListEligible(pollIdArg, creatorIdArg);
            hookCount += 1;
            expect(eligible).toContain(candidate);

            // Controlled token fixture: simulate committed vote token via independent connection
            await pool.query(
              `INSERT INTO poll_vote_tokens (user_id, poll_id, voted_at_minute, expires_at)
               VALUES ($1, $2, date_trunc('minute', NOW()), NOW() + INTERVAL '1 day')`,
              [candidate, pId],
            );

            const voteCheck = await pool.query(
              'SELECT 1 FROM poll_vote_tokens WHERE poll_id = $1 AND user_id = $2',
              [pId, candidate],
            );
            expect(voteCheck.rowCount).toBe(1);

            return eligible;
          },
        };
        return operation(wrappedTxRepo);
      }, options);
    };

    // 5th report triggers maybeOpenJuryCase
    const reportRes = await pollService.submitPollReport(pollId, reporterId(4), 'spam_or_ads', null);
    expect(reportRes.reported).toBe(true);

    // 斷言 hook 恰一次
    expect(hookCount).toBe(1);

    // Dual voter+juror invariant:
    // Candidate token committed before seat verification/insertion; candidate must NOT have an open jury assignment on that poll
    const assignment = await pollRepo.findOpenJuryAssignment(pollId, candidate);
    expect(assignment).toBeNull();

    // Verify jury case created with exactly 7 distinct seats, excluding candidate
    const juryCase = await pollRepo.findJuryCase(pollId, 'spam_or_ads', 1);
    expect(juryCase).not.toBeNull();
    const seatsRes = await pool.query<{ user_id: string }>(
      'SELECT user_id FROM poll_jury_seats WHERE case_id = $1',
      [juryCase!.id],
    );
    const seatedUserIds = seatsRes.rows.map((r) => r.user_id);
    expect(seatedUserIds).not.toContain(candidate);
    expect(new Set(seatedUserIds).size).toBe(7);
    expect(seatedUserIds).toHaveLength(7);
  });

  it('CONTROLLED TOKEN FIXTURE 2: candidate token inserted in independent connection after verifyJuryCandidates but before createJuryCase, atomic CTE triggers JurySeatVerificationError and rolls back governance transaction', async () => {
    const pollRepo = createPgPollRepository(pool);
    const pollService = createPollService(pollRepo, {
      now: () => testStartTime,
      pickSeatIds: (ids, count) => ids.slice(0, count),
    });

    await addOfficialUser(pool, pollRepo, creatorId, 'Creator User');

    const poll = await pollService.createPoll(
      {
        creatorId,
        title: 'PG Jury Eligibility Test Poll Post-Verify',
        description: 'Description for post-verify rollback test',
        category: 'general',
        options: ['Option A', 'Option B'],
        eligibleRuleId: null,
        closesAt: testClosesAt,
        publish: true,
      },
      'Creator User',
    );
    const pollId = poll.poll_id;

    for (let i = 0; i < 5; i += 1) {
      await addOfficialUser(pool, pollRepo, reporterId(i), `Reporter ${i}`);
    }
    for (let i = 0; i < 7; i += 1) {
      await addOfficialUser(pool, pollRepo, jurorId(i), `Juror Candidate ${i}`);
    }

    // 4 reports
    for (let i = 0; i < 4; i += 1) {
      await pollService.submitPollReport(pollId, reporterId(i), 'spam_or_ads', null);
    }

    const candidate = jurorId(0);

    let hookCount = 0;
    const originalWithGovTx = pollRepo.withGovernanceTransaction.bind(pollRepo);
    pollRepo.withGovernanceTransaction = async (pId, operation, options) => {
      return originalWithGovTx(pId, async (txRepo) => {
        const originalTxCreateJuryCase = txRepo.createJuryCase.bind(txRepo);
        const wrappedTxRepo = {
          ...txRepo,
          createJuryCase: async (createInput: any) => {
            hookCount += 1;
            // Candidate has passed verifyJuryCandidates and is in seatUserIds
            expect(createInput.seatUserIds).toContain(candidate);

            // Controlled token fixture: simulate committed vote token via independent connection
            await pool.query(
              `INSERT INTO poll_vote_tokens (user_id, poll_id, voted_at_minute, expires_at)
               VALUES ($1, $2, date_trunc('minute', NOW()), NOW() + INTERVAL '1 day')`,
              [candidate, pId],
            );

            const voteCheck = await pool.query(
              'SELECT 1 FROM poll_vote_tokens WHERE poll_id = $1 AND user_id = $2',
              [pId, candidate],
            );
            expect(voteCheck.rowCount).toBe(1);

            // Delegate to real createJuryCase, which executes createJuryCaseOnClient CTE
            return originalTxCreateJuryCase(createInput);
          },
        };
        return operation(wrappedTxRepo);
      }, options);
    };

    // 5th report triggers maybeOpenJuryCase -> verify passes -> createJuryCase CTE fails -> throws JurySeatVerificationError
    await expect(
      pollService.submitPollReport(pollId, reporterId(4), 'spam_or_ads', null),
    ).rejects.toThrow(JurySeatVerificationError);

    // 斷言 hook 恰一次
    expect(hookCount).toBe(1);

    // Governance rollback verification:
    // 1. 5th report was rolled back, exactly 4 reports remain in database
    const reportsCount = await pool.query<{ cnt: string }>(
      'SELECT COUNT(*)::text AS cnt FROM poll_reports WHERE poll_id = $1',
      [pollId],
    );
    expect(reportsCount.rows[0]?.cnt).toBe('4');

    // 2. Zero jury cases created for this poll
    const casesCount = await pool.query<{ cnt: string }>(
      'SELECT COUNT(*)::text AS cnt FROM poll_jury_cases WHERE poll_id = $1',
      [pollId],
    );
    expect(casesCount.rows[0]?.cnt).toBe('0');

    // 3. Zero jury seats created
    const seatsCount = await pool.query<{ cnt: string }>(
      'SELECT COUNT(*)::text AS cnt FROM poll_jury_seats',
    );
    expect(seatsCount.rows[0]?.cnt).toBe('0');

    // 4. Candidate's independent vote token is retained
    const tokenCount = await pool.query<{ cnt: string }>(
      'SELECT COUNT(*)::text AS cnt FROM poll_vote_tokens WHERE poll_id = $1 AND user_id = $2',
      [pollId, candidate],
    );
    expect(tokenCount.rows[0]?.cnt).toBe('1');
  });

  it('NATURAL LOCK ORDER: governance transaction holds poll row lock, independent official vote service naturally blocks until governance transaction commits/releases, then succeeds', async () => {
    const govPool = new pg.Pool({
      connectionString: assertIntegrationDatabaseUrl(),
      application_name: 'test_g6_gov_tx',
    });
    const votePool = new pg.Pool({
      connectionString: assertIntegrationDatabaseUrl(),
      application_name: 'test_g6_vote_tx',
    });
    const observerPool = new pg.Pool({
      connectionString: assertIntegrationDatabaseUrl(),
      application_name: 'test_g6_observer',
    });

    let votePromise: Promise<any> | null = null;

    try {
      const govRepo = createPgPollRepository(govPool);
      const govService = createPollService(govRepo, {
        now: () => testStartTime,
        pickSeatIds: (ids, count) => ids.slice(0, count),
      });

      const voteRepo = createPgPollRepository(votePool);
      const voteService = createPollService(voteRepo, {
        now: () => testStartTime,
        pickSeatIds: (ids, count) => ids.slice(0, count),
      });

      await addOfficialUser(govPool, govRepo, creatorId, 'Creator User');

      const poll = await govService.createPoll(
        {
          creatorId,
          title: 'PG Jury Natural Lock Order Test Poll',
          description: 'Testing natural lock order without lock rewrite',
          category: 'general',
          options: ['Option A', 'Option B'],
          eligibleRuleId: null,
          closesAt: testClosesAt,
          publish: true,
        },
        'Creator User',
      );
      const pollId = poll.poll_id;

      for (let i = 0; i < 5; i += 1) {
        await addOfficialUser(govPool, govRepo, reporterId(i), `Reporter ${i}`);
      }
      for (let i = 0; i < 14; i += 1) {
        await addOfficialUser(govPool, govRepo, jurorId(i), `Juror Candidate ${i}`);
      }

      // 4 reports
      for (let i = 0; i < 4; i += 1) {
        await govService.submitPollReport(pollId, reporterId(i), 'spam_or_ads', null);
      }

      const candidate = jurorId(0);

      let hookCount = 0;
      let blockedObserved = false;
      let observedLock: {
        waiter_pid: number;
        waiter_app: string;
        waiter_wait_event_type: string;
        waiter_wait_event: string;
        blocker_pid: number;
        blocker_app: string;
      } | null = null;

      const originalWithGovTx = govRepo.withGovernanceTransaction.bind(govRepo);
      govRepo.withGovernanceTransaction = async (pId, operation, options) => {
        return originalWithGovTx(pId, async (txRepo) => {
          const originalTxListEligible = txRepo.listJuryEligibleUserIds.bind(txRepo);
          const wrappedTxRepo = {
            ...txRepo,
            listJuryEligibleUserIds: async (pollIdArg: string, creatorIdArg: string) => {
              hookCount += 1;
              const eligible = await originalTxListEligible(pollIdArg, creatorIdArg);

              // Start unmutated official vote service on votePool while governance transaction is holding locks
              // Do NOT await votePromise here to avoid self-deadlock; observe natural PG lock blocking
              votePromise = voteService.castOfficialVoteByIndex(pollId, candidate, 0);

              // Bounded barrier: observer checks that waiter (votePool) is blocked specifically by blocker (govPool) via pg_blocking_pids
              const deadline = Date.now() + 5000;
              while (Date.now() < deadline) {
                const res = await observerPool.query<{
                  waiter_pid: number;
                  waiter_app: string;
                  waiter_wait_event_type: string;
                  waiter_wait_event: string;
                  blocker_pid: number;
                  blocker_app: string;
                }>(`
                  SELECT waiter.pid AS waiter_pid,
                         waiter.application_name AS waiter_app,
                         waiter.wait_event_type AS waiter_wait_event_type,
                         waiter.wait_event AS waiter_wait_event,
                         blocker.pid AS blocker_pid,
                         blocker.application_name AS blocker_app
                    FROM pg_stat_activity waiter
                    JOIN pg_stat_activity blocker ON blocker.pid = ANY(pg_blocking_pids(waiter.pid))
                   WHERE waiter.application_name = 'test_g6_vote_tx'
                     AND blocker.application_name = 'test_g6_gov_tx'
                     AND waiter.wait_event_type = 'Lock'
                     AND waiter.datname = current_database()
                `);
                if (res.rows.length > 0) {
                  blockedObserved = true;
                  observedLock = res.rows[0];
                  break;
                }
                await new Promise((r) => setTimeout(r, 20));
              }

              return eligible;
            },
          };
          return operation(wrappedTxRepo);
        }, options);
      };

      // 5th report triggers maybeOpenJuryCase and commits governance transaction
      const reportRes = await govService.submitPollReport(pollId, reporterId(4), 'spam_or_ads', null);
      expect(reportRes.reported).toBe(true);

      // Assert that hook fired once and PG blocking was actively observed with specific waiter/blocker causality
      expect(hookCount).toBe(1);
      expect(blockedObserved).toBe(true);
      expect(observedLock).not.toBeNull();
      expect(observedLock?.waiter_app).toBe('test_g6_vote_tx');
      expect(observedLock?.blocker_app).toBe('test_g6_gov_tx');
      expect(observedLock?.waiter_wait_event_type).toBe('Lock');

      // After governance transaction releases its lock and commits, await unblocked votePromise
      expect(votePromise).not.toBeNull();
      const voteRes = await votePromise!;
      expect(voteRes.voted).toBe(true);

      // Verify final state:
      // 1. Governance transaction committed first: jury case opened with 7 seats, candidate was seated
      const juryCase = await govRepo.findJuryCase(pollId, 'spam_or_ads', 1);
      expect(juryCase).not.toBeNull();
      const seatsRes = await govPool.query<{ user_id: string }>(
        'SELECT user_id FROM poll_jury_seats WHERE case_id = $1',
        [juryCase!.id],
      );
      expect(seatsRes.rows).toHaveLength(7);
      expect(seatsRes.rows.some((r) => r.user_id === candidate)).toBe(true);

      // 2. Official vote service unblocked and committed second: vote token exists
      const voteTokenRes = await govPool.query(
        'SELECT 1 FROM poll_vote_tokens WHERE poll_id = $1 AND user_id = $2',
        [pollId, candidate],
      );
      expect(voteTokenRes.rowCount).toBe(1);
    } finally {
      // Ensure all started promises are settled and dedicated pools closed
      if (votePromise) {
        await Promise.allSettled([votePromise]);
      }
      await govPool.end();
      await votePool.end();
      await observerPool.end();
    }
  });

  async function seedSeatedJuror() {
    const pollRepo = createPgPollRepository(pool);
    const pollService = createPollService(pollRepo, {
      now: () => testStartTime,
      pickSeatIds: (ids, count) => ids.slice(0, count),
    });

    await addOfficialUser(pool, pollRepo, creatorId, 'Creator User');

    const poll = await pollService.createPoll(
      {
        creatorId,
        title: 'PG Jury Concurrent Judgment Test Poll',
        description: 'Description for PG test poll',
        category: 'general',
        options: ['Option A', 'Option B'],
        eligibleRuleId: null,
        closesAt: testClosesAt,
        publish: true,
      },
      'Creator User',
    );
    const pollId = poll.poll_id;

    for (let i = 0; i < 5; i += 1) {
      await addOfficialUser(pool, pollRepo, reporterId(i), `Reporter ${i}`);
    }
    for (let i = 0; i < 7; i += 1) {
      await addOfficialUser(pool, pollRepo, jurorId(i), `Juror Candidate ${i}`);
    }

    // 5 reports to open jury case
    for (let i = 0; i < 5; i += 1) {
      await pollService.submitPollReport(pollId, reporterId(i), 'spam_or_ads', null);
    }

    const seatedJuror = jurorId(0);
    const assignment = await pollRepo.findOpenJuryAssignment(pollId, seatedJuror);
    expect(assignment).not.toBeNull();
    return { pollRepo, pollService, pollId, seatedJuror, caseId: assignment!.case_id };
  }

  it('D3: a seated active juror can cast an official vote and submit a judgment concurrently', async () => {
    const { pollService, pollId, seatedJuror } = await seedSeatedJuror();
    const [vote, judgment] = await Promise.all([
      pollService.castOfficialVoteByIndex(pollId, seatedJuror, 0),
      pollService.submitJuryJudgment(pollId, seatedJuror, 'uphold'),
    ]);
    expect(vote).toEqual({ status: 'voted', voted: true });
    expect(judgment).toEqual({ recorded: true });
  });

  it('D3: a suspension that holds the user lock first blocks the seventh judgment', async () => {
    const { pollRepo, pollService, pollId, seatedJuror, caseId } = await seedSeatedJuror();
    for (let i = 1; i < 7; i += 1) {
      await pollService.submitJuryJudgment(pollId, jurorId(i), 'reject');
    }
    const earlierJudgments = await pollRepo.listJuryJudgments(caseId);
    const suspender = await pool.connect();
    try {
      const { rows: [actor] } = await suspender.query<{ pid: number }>('SELECT pg_backend_pid() AS pid');
      await suspender.query('BEGIN');
      await suspender.query("UPDATE users SET status = 'suspended' WHERE id = $1", [seatedJuror]);
      const result = Promise.allSettled([judgingService.submitJuryJudgment(pollId, seatedJuror, 'reject')]);

      await waitForBlockedBy(pool, judgePid, actor!.pid);
      await suspender.query('COMMIT');
      expect(await result).toMatchObject([
        { status: 'rejected', reason: { code: 'POLL_FORBIDDEN', statusCode: 403 } },
      ]);
    } finally {
      await suspender.query('ROLLBACK');
      suspender.release();
    }

    const judgments = await pollRepo.listJuryJudgments(caseId);
    expect(judgments).toHaveLength(6);
    expect(judgments).toEqual(expect.arrayContaining(earlierJudgments));
    expect(await pollRepo.findOpenJuryAssignment(pollId, seatedJuror)).toMatchObject({ case_id: caseId });
    expect(await pollRepo.findJuryCase(pollId, 'spam_or_ads', 1))
      .toMatchObject({ status: 'open', outcome: null });
    expect(await pollRepo.findJuryCase(pollId, 'spam_or_ads', 2)).toBeNull();
    const { rows: [counts] } = await pool.query(
      `SELECT (SELECT COUNT(*)::int FROM poll_jury_seats WHERE case_id = $1) AS seats,
              (SELECT COUNT(*)::int FROM public_governance_events WHERE poll_id = $2) AS events`,
      [caseId, pollId],
    );
    expect(counts).toEqual({ seats: 7, events: 0 });
  });

  it('D3: a judgment that locks the active user first commits and survives suspension', async () => {
    const { pollRepo, pollId, seatedJuror, caseId } = await seedSeatedJuror();
    const seatLocker = await pool.connect();
    const suspender = await pool.connect();
    let suspension: Promise<PromiseSettledResult<pg.QueryResult>[]> | undefined;
    try {
      const { rows: [locker] } = await seatLocker.query<{ pid: number }>('SELECT pg_backend_pid() AS pid');
      const { rows: [actor] } = await suspender.query<{ pid: number }>('SELECT pg_backend_pid() AS pid');
      // Pause the service's judgment insert at its seat foreign key.
      await seatLocker.query('BEGIN');
      await seatLocker.query(
        'SELECT 1 FROM poll_jury_seats WHERE case_id = $1 AND user_id = $2 FOR UPDATE',
        [caseId, seatedJuror],
      );
      const result = Promise.allSettled([judgingService.submitJuryJudgment(pollId, seatedJuror, 'uphold')]);
      await waitForBlockedBy(pool, judgePid, locker!.pid);

      suspension = Promise.allSettled([
        suspender.query("UPDATE users SET status = 'suspended' WHERE id = $1", [seatedJuror]),
      ]);
      await waitForBlockedBy(pool, actor!.pid, judgePid);
      await seatLocker.query('COMMIT');

      expect(await result).toEqual([{ status: 'fulfilled', value: { recorded: true } }]);
      expect(await suspension).toMatchObject([{ status: 'fulfilled', value: { rowCount: 1 } }]);
    } finally {
      await seatLocker.query('ROLLBACK');
      seatLocker.release();
      await suspension;
      suspender.release();
    }

    expect(await pollRepo.findUserById(seatedJuror)).toMatchObject({ status: 'suspended' });
    expect(await pollRepo.listJuryJudgments(caseId)).toMatchObject([
      { user_id: seatedJuror, judgment: 'uphold' },
    ]);
  });
});
