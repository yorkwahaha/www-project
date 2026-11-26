import { describe, expect, it } from 'vitest';
import type { Pool } from 'pg';
import { createInMemoryPollRepository } from '../../src/polls/in-memory-repository.js';
import { createPgPollRepository } from '../../src/polls/repository.js';
import { createPollService } from '../../src/polls/service.js';
import { JuryResampleExhaustedError, JurySeatVerificationError } from '../../src/polls/errors.js';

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
  repository: ReturnType<typeof createInMemoryPollRepository>,
  userId: string,
  name: string,
) {
  await repository.ensureUser(userId, name);
  repository.setUserTrustLevel(userId, 'official');
  repository.setUserCreatedAt(userId, new Date(Date.now() - 30 * 86_400_000));
}

async function seedJuryEnvironment(jurorCount = 14) {
  const repository = createInMemoryPollRepository();
  let currentTime = new Date(testStartTime.getTime());
  const service = createPollService(repository, {
    now: () => currentTime,
    pickSeatIds: (ids, count) => ids.slice(0, count),
  });

  await addOfficialUser(repository, creatorId, 'Creator User');

  const poll = await service.createPoll(
    {
      creatorId,
      title: 'Governance Eligibility Test Poll',
      description: 'Description for test poll',
      category: 'general',
      options: ['Option A', 'Option B'],
      eligibleRuleId: null,
      closesAt: testClosesAt,
      publish: true,
    },
    'Creator User',
  );

  // Seed 5 reporters
  for (let i = 0; i < 5; i += 1) {
    await addOfficialUser(repository, reporterId(i), `Reporter ${i}`);
  }

  // Seed candidate jurors
  for (let i = 0; i < jurorCount; i += 1) {
    await addOfficialUser(repository, jurorId(i), `Juror Candidate ${i}`);
  }

  return {
    repository,
    service,
    pollId: poll.poll_id,
    currentTime,
    setTime: (t: Date) => {
      currentTime = t;
    },
  };
}

describe('G6 F07-B2 Confirmed Spec Defects (Sampling to Seat Write Interleaving)', () => {
  it('SCENARIO 1A [CONFIRMED SPEC DEFECT]: candidate casts official vote between sampling read and seat write, must NOT end up seated on that poll', async () => {
    const { service, repository, pollId } = await seedJuryEnvironment(14);
    const targetCandidate = jurorId(0);

    // Seed 4 initial reports
    for (let i = 0; i < 4; i += 1) {
      await service.submitPollReport(pollId, reporterId(i), 'spam_or_ads', null);
    }

    // Hook listJuryEligibleUserIds to simulate race window:
    // After eligible candidate list is read (containing targetCandidate),
    // targetCandidate casts an official vote on the same poll before createJuryCase executes.
    const originalListEligible = repository.listJuryEligibleUserIds.bind(repository);
    repository.listJuryEligibleUserIds = async (pId, cId) => {
      const eligible = await originalListEligible(pId, cId);
      // Candidate casts official vote in the middle of opening window
      await service.castOfficialVoteByIndex(pollId, targetCandidate, 0);
      return eligible;
    };

    // 5th report triggers maybeOpenJuryCase
    const reportRes = await service.submitPollReport(pollId, reporterId(4), 'spam_or_ads', null);
    expect(reportRes.reported).toBe(true);

    // Verify targetCandidate did vote
    expect(repository.voteTokens.has(targetCandidate + ':' + pollId)).toBe(true);

    // Spec Rule §7 Explicit: A user who has an official vote token MUST NOT be assigned as a juror on that poll.
    // Resampling detects that targetCandidate voted, skips candidate, and seats another qualified candidate!
    const assignment = await repository.findOpenJuryAssignment(pollId, targetCandidate);
    expect(assignment).toBeNull();

    // The case must have exactly 7 valid non-voter seats
    const caseRow = await repository.findJuryCase(pollId, 'spam_or_ads', 1);
    expect(caseRow).not.toBeNull();
    if (caseRow) {
      const seats = [...repository.jurySeats.values()].filter((s) => s.case_id === caseRow.id);
      expect(seats).toHaveLength(7);
      for (const s of seats) {
        expect(s.user_id).not.toBe(targetCandidate);
        expect(repository.voteTokens.has(s.user_id + ':' + pollId)).toBe(false);
      }
    }
  });

  it('SCENARIO 1B [CONFIRMED SPEC DEFECT]: candidate is suspended/deactivated between sampling read and seat write, must NOT end up seated', async () => {
    const { service, repository, pollId } = await seedJuryEnvironment(14);
    const targetCandidate = jurorId(1);

    // Seed 4 initial reports
    for (let i = 0; i < 4; i += 1) {
      await service.submitPollReport(pollId, reporterId(i), 'spam_or_ads', null);
    }

    // Hook listJuryEligibleUserIds to simulate race window:
    // After list is read, targetCandidate is suspended before seats are written.
    const originalListEligible = repository.listJuryEligibleUserIds.bind(repository);
    repository.listJuryEligibleUserIds = async (pId, cId) => {
      const eligible = await originalListEligible(pId, cId);
      const user = await repository.findUserById(targetCandidate);
      if (user) {
        user.status = 'suspended';
      }
      return eligible;
    };

    // 5th report triggers maybeOpenJuryCase
    const reportRes = await service.submitPollReport(pollId, reporterId(4), 'spam_or_ads', null);
    expect(reportRes.reported).toBe(true);

    // Target candidate must not be assigned
    const assignment = await repository.findOpenJuryAssignment(pollId, targetCandidate);
    expect(assignment).toBeNull();

    // The case must have exactly 7 valid active seats
    const caseRow = await repository.findJuryCase(pollId, 'spam_or_ads', 1);
    expect(caseRow).not.toBeNull();
    if (caseRow) {
      const seats = [...repository.jurySeats.values()].filter((s) => s.case_id === caseRow.id);
      expect(seats).toHaveLength(7);
      for (const s of seats) {
        expect(s.user_id).not.toBe(targetCandidate);
        const user = await repository.findUserById(s.user_id);
        expect(user?.status).toBe('active');
      }
    }
  });

  it('SCENARIO 1C [CONFIRMED SPEC DEFECT]: candidate inspection budget exhausted while unchecked candidates remain in pool -> must throw technical error and abort/rollback', async () => {
    // 30 candidate jurors in system
    const { service, repository, pollId } = await seedJuryEnvironment(30);

    // Candidates 0..20 have voted (so they fail verification)
    for (let i = 0; i < 21; i += 1) {
      await service.castOfficialVoteByIndex(pollId, jurorId(i), 0);
    }

    // Hook listJuryEligibleUserIds to return all 30 candidate IDs
    const all30Ids = Array.from({ length: 30 }, (_, i) => jurorId(i));
    repository.listJuryEligibleUserIds = async () => all30Ids;

    // 4 reports
    for (let i = 0; i < 4; i += 1) {
      await service.submitPollReport(pollId, reporterId(i), 'spam_or_ads', null);
    }

    // When 5th report is submitted:
    // With MAX_CANDIDATES_TO_CHECK = 21, the system examines the first 21 candidates (0..20), all of whom fail.
    // At this point confirmedSeatIds < 7, but 9 uninspected candidates remain in the pool (21..29).
    // The pool is NOT proven to be exhausted; this is a technical budget exhaustion.
    // It MUST throw JuryResampleExhaustedError and ROLLBACK!
    await expect(
      service.submitPollReport(pollId, reporterId(4), 'spam_or_ads', null),
    ).rejects.toThrow(JuryResampleExhaustedError);

    // Verify 5th report rolled back due to error (report count remains 4)
    const reportCount = await repository.countPollReportsForReason(pollId, 'spam_or_ads');
    expect(reportCount).toBe(4);

    // Verify no case was opened
    const caseRow = await repository.findJuryCase(pollId, 'spam_or_ads', 1);
    expect(caseRow).toBeNull();
  });

  it('SCENARIO 1D [CONFIRMED SPEC DEFECT]: candidate pool provably exhausted (< 7 total eligible candidates in system) -> quiet return, 0 cases opened, 5th report committed', async () => {
    // Only 5 candidate jurors in entire system (< 7)
    const { service, repository, pollId } = await seedJuryEnvironment(5);

    // 4 reports
    for (let i = 0; i < 4; i += 1) {
      await service.submitPollReport(pollId, reporterId(i), 'spam_or_ads', null);
    }

    // 5th report submitted
    const reportRes = await service.submitPollReport(pollId, reporterId(4), 'spam_or_ads', null);
    expect(reportRes.reported).toBe(true);

    // 0 cases opened
    const caseRow = await repository.findJuryCase(pollId, 'spam_or_ads', 1);
    expect(caseRow).toBeNull();

    // 5th report is safely preserved in repository
    const reportCount = await repository.countPollReportsForReason(pollId, 'spam_or_ads');
    expect(reportCount).toBe(5);
  });

  it('SCENARIO 1E [CONFIRMED SPEC DEFECT]: atomic seat write statement verification (candidate votes after resampling selection but right before seat write) -> must reject seat insertion and rollback', async () => {
    const { service, repository, pollId } = await seedJuryEnvironment(14);
    const targetCandidate = jurorId(0);

    // 4 reports
    for (let i = 0; i < 4; i += 1) {
      await service.submitPollReport(pollId, reporterId(i), 'spam_or_ads', null);
    }

    // Hook createJuryCase to simulate TOCTOU:
    // After candidates are selected by resampling, but right before seat write statement executes,
    // targetCandidate casts an official vote and commits!
    const originalCreateJuryCase = repository.createJuryCase.bind(repository);
    repository.createJuryCase = async (input) => {
      // Concurrent vote commits right before seat write statement snapshot
      await service.castOfficialVoteByIndex(pollId, targetCandidate, 0);
      return originalCreateJuryCase(input);
    };

    // The final write statement re-verifies all 7 candidates atomically.
    // Because targetCandidate became ineligible, it throws JurySeatVerificationError and ROLLBACK!
    await expect(
      service.submitPollReport(pollId, reporterId(4), 'spam_or_ads', null),
    ).rejects.toThrow(JurySeatVerificationError);

    // Target candidate must NOT have an open assignment
    const assignment = await repository.findOpenJuryAssignment(pollId, targetCandidate);
    expect(assignment).toBeNull();

    // 5th report rolled back due to error
    const reportCount = await repository.countPollReportsForReason(pollId, 'spam_or_ads');
    expect(reportCount).toBe(4);
  });
});

describe('G6 F07-B2 Policy Exploration Tests (Seated Juror Mid-Case Actions & Concurrency Baseline)', () => {
  it('SCENARIO 2A [POLICY EXPLORATION]: mid-case voting before judgment submission is permitted under current policy baseline', async () => {
    const { service, repository, pollId } = await seedJuryEnvironment(14);
    const seatedJuror = jurorId(0);

    // 5 reports to cleanly open the jury case
    for (let i = 0; i < 5; i += 1) {
      await service.submitPollReport(pollId, reporterId(i), 'spam_or_ads', null);
    }

    // Verify seatedJuror is indeed assigned
    const initialAssignment = await repository.findOpenJuryAssignment(pollId, seatedJuror);
    expect(initialAssignment).not.toBeNull();
    expect(initialAssignment?.case_id).toBeDefined();

    // While seated, juror casts an official vote
    await service.castOfficialVoteByIndex(pollId, seatedJuror, 0);
    expect(repository.voteTokens.has(seatedJuror + ':' + pollId)).toBe(true);

    // POLICY EXPLORATION: Under current rules, §7 specifies excluding existing voters during sampling,
    // but does NOT explicitly ban post-seating voting or disqualify judgments.
    // Confirms that current policy baseline permits judgment submission:
    const res = await service.submitJuryJudgment(pollId, seatedJuror, 'uphold');
    expect(res.recorded).toBe(true);
  });

  it('D3: suspension blocks the seventh judgment and preserves earlier judgments and all seats', async () => {
    const { service, repository, pollId } = await seedJuryEnvironment(7);
    const finalJuror = jurorId(6);

    // 5 reports to open jury case
    for (let i = 0; i < 5; i += 1) {
      await service.submitPollReport(pollId, reporterId(i), 'spam_or_ads', null);
    }

    const assignment = await repository.findOpenJuryAssignment(pollId, finalJuror);
    expect(assignment).not.toBeNull();
    for (let i = 0; i < 6; i += 1) {
      await service.submitJuryJudgment(pollId, jurorId(i), 'reject');
    }
    const judgments = await repository.listJuryJudgments(assignment!.case_id);
    const seats = [...repository.jurySeats];
    expect(judgments).toHaveLength(6);
    expect(seats).toHaveLength(7);

    (await repository.findUserById(jurorId(0)))!.status = 'suspended';
    (await repository.findUserById(finalJuror))!.status = 'suspended';

    await expect(service.submitJuryJudgment(pollId, finalJuror, 'reject'))
      .rejects.toMatchObject({ code: 'POLL_FORBIDDEN', statusCode: 403 });
    expect(await repository.listJuryJudgments(assignment!.case_id)).toEqual(judgments);
    expect([...repository.jurySeats]).toEqual(seats);
    expect(await repository.findJuryCase(pollId, 'spam_or_ads', 1))
      .toMatchObject({ status: 'open', outcome: null });
    expect(await repository.findJuryCase(pollId, 'spam_or_ads', 2)).toBeNull();
    expect(repository.publicGovernanceEvents).toHaveLength(0);
  });

  it('SCENARIO 3 [POLICY EXPLORATION]: concurrent official vote and jury judgment from same seated juror both succeed under uncoordinated architecture', async () => {
    const { service, repository, pollId } = await seedJuryEnvironment(14);
    const seatedJuror = jurorId(2);

    // Open jury case
    for (let i = 0; i < 5; i += 1) {
      await service.submitPollReport(pollId, reporterId(i), 'spam_or_ads', null);
    }

    const assignment = await repository.findOpenJuryAssignment(pollId, seatedJuror);
    expect(assignment).not.toBeNull();

    // Concurrently invoke official vote and jury judgment
    const [voteRes, judgmentRes] = await Promise.allSettled([
      service.castOfficialVoteByIndex(pollId, seatedJuror, 0),
      service.submitJuryJudgment(pollId, seatedJuror, 'uphold'),
    ]);

    const fulfilled = [voteRes, judgmentRes].filter((r) => r.status === 'fulfilled');

    // POLICY EXPLORATION: Documents that without mutual exclusion locks between vote and judgment,
    // both succeed concurrently:
    expect(fulfilled).toHaveLength(2);
  });
});

type QueryRecord = { sql: string; params?: unknown[] };

class FakePgClientForEligibility {
  readonly queries: QueryRecord[] = [];
  released = false;
  simulateCaseExists = false;
  simulateQualificationFailure = false;
  simulateDbCrash = false;

  async query<T = unknown>(
    sql: string,
    params?: unknown[],
  ): Promise<{ rows: T[]; rowCount?: number }> {
    this.queries.push({ sql, params });

    if (this.simulateDbCrash) {
      throw new Error('Simulated database connection crash');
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
    if (sql.includes('WITH verified_candidates AS')) {
      if (this.simulateQualificationFailure) {
        return { rows: [], rowCount: 0 };
      }
      return {
        rows: [
          {
            id: 'case-1',
            poll_id: params?.[1],
            reason_code: params?.[2],
            round: params?.[3],
            status: 'open',
            outcome: null,
            opened_at: params?.[4],
            completed_at: null,
            verified_candidate_count: 7,
            inserted_seat_count: 7,
          } as T,
        ],
        rowCount: 1,
      };
    }
    if (sql.includes('FROM poll_jury_cases') && !sql.includes('INSERT INTO')) {
      if (this.simulateCaseExists) {
        return {
          rows: [
            {
              id: 'case-existing',
              poll_id: params?.[0],
              reason_code: params?.[1],
              round: params?.[2],
              status: 'open',
              outcome: null,
              opened_at: new Date(),
              completed_at: null,
            } as T,
          ],
          rowCount: 1,
        };
      }
      return { rows: [], rowCount: 0 };
    }
    if (sql.includes('FROM users')) {
      return {
        rows: Array.from({ length: 7 }, (_, i) => ({ id: jurorId(i) } as T)),
        rowCount: 7,
      };
    }
    return { rows: [], rowCount: 0 };
  }

  release(): void {
    this.released = true;
  }
}

class FakePgPoolForEligibility {
  readonly client = new FakePgClientForEligibility();
  connectCalls = 0;

  async connect(): Promise<FakePgClientForEligibility> {
    this.connectCalls += 1;
    return this.client;
  }
}

describe('G6 F07-B2 PostgreSQL adapter atomic verification and failure behaviors', () => {
  it('R2: candidate verification stays on the checked-out governance client', async () => {
    const pool = new FakePgPoolForEligibility();
    let poolQueries = 0;
    Object.assign(pool, { query: async () => {
      poolQueries += 1;
      throw new Error('Governance query escaped to pool');
    } });
    const repo = createPgPollRepository(pool as unknown as Pool);
    const pollId = '11111111-2222-4333-8333-999999999999';
    const ids = Array.from({ length: 7 }, (_, i) => jurorId(i));
    await repo.withGovernanceTransaction!(pollId, async (tx) => {
      const verified = await tx.verifyJuryCandidates(pollId, creatorId, ids);
      expect(verified).toEqual(ids);
      await tx.createJuryCase({ pollId, reasonCode: 'spam_or_ads', round: 1,
        openedAt: new Date(), seatUserIds: verified });
    });
    expect(poolQueries).toBe(0);
    expect(pool.connectCalls).toBe(1);
    expect(pool.client.queries.filter((q) => q.sql === 'BEGIN')).toHaveLength(1);
    expect(pool.client.queries.filter((q) => q.sql === 'COMMIT')).toHaveLength(1);
    expect(pool.client.released).toBe(true);
  });

  it('R2: repeated candidate IDs cannot create a one-seat in-memory case', async () => {
    const { repository, pollId } = await seedJuryEnvironment(7);
    await expect(repository.createJuryCase({
      pollId, reasonCode: 'spam_or_ads', round: 1, openedAt: new Date(),
      seatUserIds: Array(7).fill(jurorId(0)),
    })).rejects.toThrow(JurySeatVerificationError);
    expect(repository.juryCases.size).toBe(0);
    expect(repository.jurySeats.size).toBe(0);
  });

  it('ADAPTER SUCCESS: exactly 7 valid UUID candidates atomically write case and 7 seats', async () => {
    const pool = new FakePgPoolForEligibility();
    const repo = createPgPollRepository(pool as unknown as Pool);
    const validSeven = Array.from({ length: 7 }, (_, i) => jurorId(i));

    const result = await repo.createJuryCase({
      pollId: '11111111-2222-4333-8333-999999999999',
      reasonCode: 'spam_or_ads',
      round: 1,
      openedAt: new Date(),
      seatUserIds: validSeven,
    });

    expect(result.id).toBe('case-1');

    const cteQuery = pool.client.queries.find((q) =>
      q.sql.includes('WITH verified_candidates AS'),
    );
    expect(cteQuery).toBeDefined();
    expect(cteQuery?.sql).toContain('(SELECT cnt FROM candidate_count) = 7');
    expect(cteQuery?.sql).toContain('FOR SHARE');
    expect(cteQuery?.sql).toContain('ON CONFLICT (poll_id, reason_code, round) DO NOTHING');
  });

  it('ADAPTER QUALIFICATION FAILURE: candidate count < 7 at write snapshot throws JurySeatVerificationError and rolls back', async () => {
    const pool = new FakePgPoolForEligibility();
    pool.client.simulateQualificationFailure = true;
    const repo = createPgPollRepository(pool as unknown as Pool);
    const validSeven = Array.from({ length: 7 }, (_, i) => jurorId(i));

    await expect(
      repo.createJuryCase({
        pollId: '11111111-2222-4333-8333-999999999999',
        reasonCode: 'spam_or_ads',
        round: 1,
        openedAt: new Date(),
        seatUserIds: validSeven,
      }),
    ).rejects.toThrow(JurySeatVerificationError);
  });

  it('ADAPTER EXISTING CASE CONFLICT: case already exists returns existing case idempotently without error', async () => {
    const pool = new FakePgPoolForEligibility();
    pool.client.simulateQualificationFailure = true;
    pool.client.simulateCaseExists = true;
    const repo = createPgPollRepository(pool as unknown as Pool);
    const validSeven = Array.from({ length: 7 }, (_, i) => jurorId(i));

    const result = await repo.createJuryCase({
      pollId: '11111111-2222-4333-8333-999999999999',
      reasonCode: 'spam_or_ads',
      round: 1,
      openedAt: new Date(),
      seatUserIds: validSeven,
    });

    expect(result.id).toBe('case-existing');
  });

  it('ADAPTER DATABASE FAILURE: raw DB query error is not swallowed and rethrows', async () => {
    const pool = new FakePgPoolForEligibility();
    pool.client.simulateDbCrash = true;
    const repo = createPgPollRepository(pool as unknown as Pool);
    const validSeven = Array.from({ length: 7 }, (_, i) => jurorId(i));

    await expect(
      repo.createJuryCase({
        pollId: '11111111-2222-4333-8333-999999999999',
        reasonCode: 'spam_or_ads',
        round: 1,
        openedAt: new Date(),
        seatUserIds: validSeven,
      }),
    ).rejects.toThrow('Simulated database connection crash');
  });
});
