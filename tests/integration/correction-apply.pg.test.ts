import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createPgCorrectionApplyRepository } from '../../src/admin/correction-apply-repository.js';
import { createCorrectionApplyService } from '../../src/admin/correction-apply-service.js';
import { createPgCorrectionRepository } from '../../src/admin/correction-repository.js';
import { createPgCorrectionDecisionRepository } from '../../src/admin/correction-decision-repository.js';
import { createCorrectionService } from '../../src/admin/correction-service.js';
import { createCorrectionDecisionService } from '../../src/admin/correction-decision-service.js';
import { CorrectionExpiredError, CorrectionScoreUnavailableError } from '../../src/admin/errors.js';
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
const submittedAt = new Date('2026-06-15T10:00:00.000Z');

async function seedAdmins(pool: ReturnType<typeof createIntegrationPool>) {
  const pollRepo = createPgPollRepository(pool);
  await pollRepo.ensureUser(creatorId, 'Creator');
  for (const adminId of [proposerId, adminBId, adminCId]) {
    await pollRepo.ensureUser(adminId, `Admin ${adminId.slice(0, 8)}`);
    await pool.query(
      `INSERT INTO admin_users (user_id, role, status)
       VALUES ($1, 'admin', 'active')`,
      [adminId],
    );
  }
  return pollRepo;
}

async function approveRequest(
  decisionService: ReturnType<typeof createCorrectionDecisionService>,
  requestId: string,
) {
  await decisionService.submitCorrectionDecision(requestId, adminBId, {
    decision: 'approve',
    reason_code: 'OK',
  });
  await decisionService.submitCorrectionDecision(requestId, adminCId, {
    decision: 'approve',
    reason_code: 'OK',
  });
}

async function waitForBlockedOnPoll(
  pool: ReturnType<typeof createIntegrationPool>,
  blockingPid: number,
  timeoutMs = 5000,
): Promise<number> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const res = await pool.query<{ pid: number }>(
      `SELECT a.pid
       FROM pg_stat_activity a
       WHERE a.state = 'active'
         AND $1 = ANY(pg_blocking_pids(a.pid))
         AND a.query ILIKE '%polls%FOR UPDATE%'
         AND EXISTS (
           SELECT 1
           FROM pg_locks l
           JOIN pg_class c ON c.oid = l.relation
           WHERE l.pid = a.pid
             AND c.relname = 'poll_correction_requests'
             AND l.mode = 'RowShareLock'
             AND l.granted = true
         )`,
      [blockingPid],
    );
    if (res.rows.length > 0 && res.rows[0]) {
      return res.rows[0].pid;
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error(`Timeout waiting for backend to be blocked on poll lock by PID ${blockingPid}`);
}

describe('Correction apply PostgreSQL integration', () => {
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

  it('create → dual approve → apply updates title and writes one correction log', async () => {
    const pollRepo = await seedAdmins(pool);
    const pollService = createPollService(pollRepo);
    const correctionRepo = createPgCorrectionRepository(pool);
    const decisionRepo = createPgCorrectionDecisionRepository(pool);
    const applyRepo = createPgCorrectionApplyRepository(pool);
    const now = () => submittedAt;
    const correctionService = createCorrectionService(correctionRepo, { now });
    const decisionService = createCorrectionDecisionService(decisionRepo, { now });
    const applyService = createCorrectionApplyService(applyRepo, { now });

    const created = await pollService.createPoll(
      {
        creatorId,
        title: 'PG Apply Title',
        description: 'PG description',
        category: 'general',
        options: ['Alpha', 'Beta'],
        eligibleRuleId: null,
        closesAt: new Date(Date.now() + 86_400_000),
        publish: true,
      },
      'Creator',
    );

    const pollBefore = await pool.query<{
      title: string;
      description: string;
      status: string;
      published_at: Date;
    }>(
      `SELECT title, description, status, published_at FROM polls WHERE id = $1`,
      [created.poll_id],
    );

    const tokensBefore = await pool.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM poll_vote_tokens`,
    );
    const countersBefore = await pool.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM poll_option_vote_counters`,
    );

    const request = await correctionService.createCorrectionRequest({
      adminUserId: proposerId,
      pollId: created.poll_id,
      correctionTargetField: 'title',
      proposedText: 'PG Apply Titel',
      reason: 'Typo',
    });
    await approveRequest(decisionService, request.request_id);

    const applied = await applyService.applyCorrectionRequest(
      request.request_id,
      adminBId,
    );
    expect(applied.request_status).toBe('applied');

    const requestRow = await pool.query<{ status: string }>(
      `SELECT status FROM poll_correction_requests WHERE id = $1`,
      [request.request_id],
    );
    expect(requestRow.rows[0]?.status).toBe('applied');

    const pollAfter = await pool.query<{
      title: string;
      description: string;
      status: string;
      published_at: Date;
    }>(
      `SELECT title, description, status, published_at FROM polls WHERE id = $1`,
      [created.poll_id],
    );
    expect(pollAfter.rows[0]?.title).toBe('PG Apply Titel');
    expect(pollAfter.rows[0]?.description).toBe(pollBefore.rows[0]?.description);
    expect(pollAfter.rows[0]?.status).toBe(pollBefore.rows[0]?.status);
    expect(pollAfter.rows[0]?.published_at.toISOString()).toBe(
      pollBefore.rows[0]?.published_at.toISOString(),
    );

    const logs = await pool.query<{
      count: string;
      public_notice_id: string | null;
      original_text: string;
      applied_text: string;
    }>(
      `SELECT COUNT(*)::text AS count,
              MAX(public_notice_id::text) AS public_notice_id,
              MAX(original_text) AS original_text,
              MAX(applied_text) AS applied_text
       FROM poll_correction_logs
       WHERE correction_request_id = $1`,
      [request.request_id],
    );
    expect(logs.rows[0]?.count).toBe('1');
    expect(logs.rows[0]?.public_notice_id).toBeNull();
    expect(logs.rows[0]?.original_text).toBe('PG Apply Title');
    expect(logs.rows[0]?.applied_text).toBe('PG Apply Titel');

    const notices = await pool.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM public_notices`,
    );
    expect(notices.rows[0]?.count).toBe('0');

    const decisionLogCount = await pool.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM admin_decision_logs`,
    );
    expect(Number(decisionLogCount.rows[0]?.count)).toBe(2);

    const tokensAfter = await pool.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM poll_vote_tokens`,
    );
    const countersAfter = await pool.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM poll_option_vote_counters`,
    );
    expect(tokensAfter.rows[0]?.count).toBe(tokensBefore.rows[0]?.count);
    expect(countersAfter.rows[0]?.count).toBe(countersBefore.rows[0]?.count);
  });

  it('duplicate apply fails after first successful apply', async () => {
    const pollRepo = await seedAdmins(pool);
    const pollService = createPollService(pollRepo);
    const correctionRepo = createPgCorrectionRepository(pool);
    const decisionRepo = createPgCorrectionDecisionRepository(pool);
    const applyRepo = createPgCorrectionApplyRepository(pool);
    const now = () => submittedAt;
    const correctionService = createCorrectionService(correctionRepo, { now });
    const decisionService = createCorrectionDecisionService(decisionRepo, { now });
    const applyService = createCorrectionApplyService(applyRepo, { now });

    const created = await pollService.createPoll(
      {
        creatorId,
        title: 'Dup Apply',
        description: '',
        category: 'general',
        options: ['A', 'B'],
        eligibleRuleId: null,
        closesAt: new Date(Date.now() + 86_400_000),
        publish: true,
      },
      'Creator',
    );

    const request = await correctionService.createCorrectionRequest({
      adminUserId: proposerId,
      pollId: created.poll_id,
      correctionTargetField: 'title',
      proposedText: 'Dup Applly',
      reason: 'Typo',
    });
    await approveRequest(decisionService, request.request_id);
    await applyService.applyCorrectionRequest(request.request_id, adminBId);

    await expect(
      applyService.applyCorrectionRequest(request.request_id, adminCId),
    ).rejects.toMatchObject({ code: 'CORRECTION_ALREADY_APPLIED' });

    const logCount = await pool.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM poll_correction_logs`,
    );
    expect(logCount.rows[0]?.count).toBe('1');
  });

  it('recomputes Spread Score at apply when older than 24 hours in same transaction', async () => {
    const pollRepo = await seedAdmins(pool);
    const pollService = createPollService(pollRepo);
    const correctionRepo = createPgCorrectionRepository(pool);
    const decisionRepo = createPgCorrectionDecisionRepository(pool);
    const applyRepo = createPgCorrectionApplyRepository(pool);
    let currentTime = submittedAt;
    const now = () => currentTime;
    const correctionService = createCorrectionService(correctionRepo, { now });
    const decisionService = createCorrectionDecisionService(decisionRepo, { now });
    const applyService = createCorrectionApplyService(applyRepo, { now });

    const created = await pollService.createPoll(
      {
        creatorId,
        title: 'Recompute Poll',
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

    const request = await correctionService.createCorrectionRequest({
      adminUserId: proposerId,
      pollId: created.poll_id,
      correctionTargetField: 'title',
      proposedText: 'Recompute Polll',
      reason: 'Typo',
    });
    await approveRequest(decisionService, request.request_id);

    // Votes added after 24h: 88 votes
    await pool.query(
      `INSERT INTO poll_option_vote_counters (poll_id, option_id, shard_id, vote_count)
       VALUES ($1, $2, 0, 40), ($1, $3, 1, 48)`,
      [created.poll_id, options[0]!.id, options[1]!.id],
    );

    // Advance time to 25h after submit
    const applyTime = new Date('2026-06-16T11:00:00.000Z');
    currentTime = applyTime;

    const applied = await applyService.applyCorrectionRequest(request.request_id, adminBId);
    expect(applied.request_status).toBe('applied');

    const updatedRequest = await pool.query<{
      spread_score_at_submit: number;
      updated_at: Date;
      spread_score_locked_until: Date;
      valid_until: Date;
    }>(
      `SELECT spread_score_at_submit, updated_at, spread_score_locked_until, valid_until
       FROM poll_correction_requests
       WHERE id = $1`,
      [request.request_id],
    );

    expect(updatedRequest.rows[0]?.spread_score_at_submit).toBe(88);
    expect(updatedRequest.rows[0]?.updated_at.toISOString()).toBe(applyTime.toISOString());
    expect(updatedRequest.rows[0]?.spread_score_locked_until.toISOString()).toBe('2026-06-16T10:00:00.000Z');
    expect(updatedRequest.rows[0]?.valid_until.toISOString()).toBe('2026-06-22T10:00:00.000Z');
  });

  it('keeps original score when apply occurs within 24 hours (does not recompute)', async () => {
    const pollRepo = await seedAdmins(pool);
    const pollService = createPollService(pollRepo);
    const correctionRepo = createPgCorrectionRepository(pool);
    const decisionRepo = createPgCorrectionDecisionRepository(pool);
    const applyRepo = createPgCorrectionApplyRepository(pool);
    let currentTime = submittedAt;
    const now = () => currentTime;
    const correctionService = createCorrectionService(correctionRepo, { now });
    const decisionService = createCorrectionDecisionService(decisionRepo, { now });
    const applyService = createCorrectionApplyService(applyRepo, { now });

    const created = await pollService.createPoll(
      {
        creatorId,
        title: 'Lock Test Poll',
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

    const request = await correctionService.createCorrectionRequest({
      adminUserId: proposerId,
      pollId: created.poll_id,
      correctionTargetField: 'title',
      proposedText: 'Lock Test Polll',
      reason: 'Typo',
    });
    await approveRequest(decisionService, request.request_id);

    // Votes added within 24h: 50 votes
    await pool.query(
      `INSERT INTO poll_option_vote_counters (poll_id, option_id, shard_id, vote_count)
       VALUES ($1, $2, 0, 50)`,
      [created.poll_id, options[0]!.id],
    );

    // Advance time only 2 hours (still locked)
    currentTime = new Date('2026-06-15T12:00:00.000Z');

    const applied = await applyService.applyCorrectionRequest(request.request_id, adminBId);
    expect(applied.request_status).toBe('applied');

    const updatedRequest = await pool.query<{ spread_score_at_submit: number }>(
      `SELECT spread_score_at_submit FROM poll_correction_requests WHERE id = $1`,
      [request.request_id],
    );

    // Retains initial score 0
    expect(updatedRequest.rows[0]?.spread_score_at_submit).toBe(0);
  });

  it('determinstic poll lock wait crossing 24h triggers recomputation after lock acquisition', async () => {
    const pollRepo = await seedAdmins(pool);
    const pollService = createPollService(pollRepo);
    const correctionRepo = createPgCorrectionRepository(pool);
    const decisionRepo = createPgCorrectionDecisionRepository(pool);
    const applyRepo = createPgCorrectionApplyRepository(pool);

    let currentTime = submittedAt;
    const now = () => currentTime;
    const correctionService = createCorrectionService(correctionRepo, { now });
    const decisionService = createCorrectionDecisionService(decisionRepo, { now });
    const applyService = createCorrectionApplyService(applyRepo, { now });

    const created = await pollService.createPoll(
      {
        creatorId,
        title: 'Poll Lock Test',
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

    const request = await correctionService.createCorrectionRequest({
      adminUserId: proposerId,
      pollId: created.poll_id,
      correctionTargetField: 'title',
      proposedText: 'Poll Lock Testt',
      reason: 'Typo',
    });
    await approveRequest(decisionService, request.request_id);

    // 1. Insert 64 votes BEFORE client A holds poll lock to avoid FK key share contention
    await pool.query(
      `INSERT INTO poll_option_vote_counters (poll_id, option_id, shard_id, vote_count)
       VALUES ($1, $2, 0, 64)`,
      [created.poll_id, options[0]!.id],
    );

    // 2. Client A locks the poll row explicitly in a transaction
    const clientA = await pool.connect();
    let applyPromise: Promise<any> | null = null;
    try {
      const clientAPid = (
        await clientA.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')
      ).rows[0]!.pid;

      await clientA.query('BEGIN');
      await clientA.query('SELECT id FROM polls WHERE id = $1 FOR UPDATE', [created.poll_id]);

      // 3. Start apply in background — it acquires request lock then blocks on polls FOR UPDATE
      applyPromise = applyService.applyCorrectionRequest(request.request_id, adminBId);

      // 4. Verify in pg_stat_activity that backend holds request lock, query is polls FOR UPDATE, blocked by clientA
      await waitForBlockedOnPoll(pool, clientAPid);

      // 5. Advance clock to +25 hours only after blocking is confirmed
      currentTime = new Date('2026-06-16T11:00:00.000Z');

      // 6. Release Client A's lock
      await clientA.query('COMMIT');

      const applied = await applyPromise;
      expect(applied.request_status).toBe('applied');

      const updatedRequest = await pool.query<{ spread_score_at_submit: number }>(
        `SELECT spread_score_at_submit FROM poll_correction_requests WHERE id = $1`,
        [request.request_id],
      );
      // Score recomputed because effective time was taken after acquiring the poll lock!
      expect(updatedRequest.rows[0]?.spread_score_at_submit).toBe(64);
    } finally {
      try {
        await clientA.query('ROLLBACK');
      } catch {
        // Ignore if committed
      }
      clientA.release();
      if (applyPromise) {
        await Promise.allSettled([applyPromise]);
      }
    }
  });

  it('determinstic poll lock wait crossing 7d valid_until rejects as expired after lock acquisition', async () => {
    const pollRepo = await seedAdmins(pool);
    const pollService = createPollService(pollRepo);
    const correctionRepo = createPgCorrectionRepository(pool);
    const decisionRepo = createPgCorrectionDecisionRepository(pool);
    const applyRepo = createPgCorrectionApplyRepository(pool);

    let currentTime = submittedAt;
    const now = () => currentTime;
    const correctionService = createCorrectionService(correctionRepo, { now });
    const decisionService = createCorrectionDecisionService(decisionRepo, { now });
    const applyService = createCorrectionApplyService(applyRepo, { now });

    const created = await pollService.createPoll(
      {
        creatorId,
        title: 'Expiry Lock Poll',
        description: '',
        category: 'general',
        options: ['A', 'B'],
        eligibleRuleId: null,
        closesAt: new Date(Date.now() + 86_400_000),
        publish: true,
      },
      'Creator',
    );

    const request = await correctionService.createCorrectionRequest({
      adminUserId: proposerId,
      pollId: created.poll_id,
      correctionTargetField: 'title',
      proposedText: 'Expiry Lock Polll',
      reason: 'Typo',
    });
    await approveRequest(decisionService, request.request_id);

    // Client A locks the poll row explicitly
    const clientA = await pool.connect();
    let applyPromise: Promise<any> | null = null;
    try {
      const clientAPid = (
        await clientA.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')
      ).rows[0]!.pid;

      await clientA.query('BEGIN');
      await clientA.query('SELECT id FROM polls WHERE id = $1 FOR UPDATE', [created.poll_id]);

      // Start apply in background — blocks on SELECT polls FOR UPDATE
      applyPromise = applyService.applyCorrectionRequest(request.request_id, adminBId);

      // Verify backend is blocked on poll lock
      await waitForBlockedOnPoll(pool, clientAPid);

      // Advance clock past 7 days (+8 days) while blocked
      currentTime = new Date('2026-06-23T10:00:00.000Z');

      // Release Client A's lock
      await clientA.query('COMMIT');

      await expect(applyPromise).rejects.toBeInstanceOf(CorrectionExpiredError);

      const updatedRequest = await pool.query<{ status: string }>(
        `SELECT status FROM poll_correction_requests WHERE id = $1`,
        [request.request_id],
      );
      expect(updatedRequest.rows[0]?.status).toBe('expired');

      const pollRow = await pool.query<{ title: string }>(
        `SELECT title FROM polls WHERE id = $1`,
        [created.poll_id],
      );
      expect(pollRow.rows[0]?.title).toBe('Expiry Lock Poll');
    } finally {
      try {
        await clientA.query('ROLLBACK');
      } catch {
        // Ignore if committed
      }
      clientA.release();
      if (applyPromise) {
        await Promise.allSettled([applyPromise]);
      }
    }
  });

  it('rolls back entire transaction on recomputation failure when past 24h, leaving poll, score, status, log, and notice unchanged', async () => {
    const pollRepo = await seedAdmins(pool);
    const pollService = createPollService(pollRepo);
    const correctionRepo = createPgCorrectionRepository(pool);
    const decisionRepo = createPgCorrectionDecisionRepository(pool);
    const applyRepo = createPgCorrectionApplyRepository(pool);

    let currentTime = submittedAt;
    const now = () => currentTime;
    const correctionService = createCorrectionService(correctionRepo, { now });
    const decisionService = createCorrectionDecisionService(decisionRepo, { now });
    const applyService = createCorrectionApplyService(applyRepo, { now });

    const created = await pollService.createPoll(
      {
        creatorId,
        title: 'Recompute Fail Poll',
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

    await pool.query(
      `INSERT INTO poll_option_vote_counters (poll_id, option_id, shard_id, vote_count)
       VALUES ($1, $2, 0, 20)`,
      [created.poll_id, options[0]!.id],
    );

    const request = await correctionService.createCorrectionRequest({
      adminUserId: proposerId,
      pollId: created.poll_id,
      correctionTargetField: 'title',
      proposedText: 'Recompute Fail Polll',
      reason: 'Typo',
    });
    expect(request.spread_score_at_submit).toBe(20);

    await approveRequest(decisionService, request.request_id);

    try {
      // Temporarily drop NOT NULL on vote_count to inject a NULL counter failure
      await pool.query(
        'ALTER TABLE poll_option_vote_counters ALTER COLUMN vote_count DROP NOT NULL',
      );
      await pool.query(
        `INSERT INTO poll_option_vote_counters (poll_id, option_id, shard_id, vote_count)
         VALUES ($1, $2, 1, NULL)`,
        [created.poll_id, options[1]!.id],
      );

      // Advance clock past 24h to trigger recomputation
      currentTime = new Date('2026-06-16T11:00:00.000Z');

      await expect(
        applyService.applyCorrectionRequest(request.request_id, adminBId),
      ).rejects.toBeInstanceOf(CorrectionScoreUnavailableError);

      // Verify total rollback
      const pollAfter = await pool.query<{ title: string; status: string }>(
        `SELECT title, status FROM polls WHERE id = $1`,
        [created.poll_id],
      );
      expect(pollAfter.rows[0]?.title).toBe('Recompute Fail Poll');
      expect(pollAfter.rows[0]?.status).toBe('active');

      const requestAfter = await pool.query<{ status: string; spread_score_at_submit: number }>(
        `SELECT status, spread_score_at_submit FROM poll_correction_requests WHERE id = $1`,
        [request.request_id],
      );
      expect(requestAfter.rows[0]?.status).toBe('approved');
      expect(requestAfter.rows[0]?.spread_score_at_submit).toBe(20);

      const logs = await pool.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM poll_correction_logs WHERE correction_request_id = $1`,
        [request.request_id],
      );
      expect(Number(logs.rows[0]?.count)).toBe(0);

      const notices = await pool.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM public_notices WHERE poll_id = $1`,
        [created.poll_id],
      );
      expect(Number(notices.rows[0]?.count)).toBe(0);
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

  it('commits expired status when past 7 days even if poll status is ineligible', async () => {
    const pollRepo = await seedAdmins(pool);
    const pollService = createPollService(pollRepo);
    const correctionRepo = createPgCorrectionRepository(pool);
    const decisionRepo = createPgCorrectionDecisionRepository(pool);
    const applyRepo = createPgCorrectionApplyRepository(pool);

    let currentTime = submittedAt;
    const now = () => currentTime;
    const correctionService = createCorrectionService(correctionRepo, { now });
    const decisionService = createCorrectionDecisionService(decisionRepo, { now });
    const applyService = createCorrectionApplyService(applyRepo, { now });

    const created = await pollService.createPoll(
      {
        creatorId,
        title: 'Expired Ineligible Poll',
        description: '',
        category: 'general',
        options: ['A', 'B'],
        eligibleRuleId: null,
        closesAt: new Date(Date.now() + 86_400_000),
        publish: true,
      },
      'Creator',
    );

    const request = await correctionService.createCorrectionRequest({
      adminUserId: proposerId,
      pollId: created.poll_id,
      correctionTargetField: 'title',
      proposedText: 'Expired Ineligible Polll',
      reason: 'Typo',
    });
    await approveRequest(decisionService, request.request_id);

    // Poll becomes closed (ineligible for correction apply)
    await pool.query(`UPDATE polls SET status = 'closed' WHERE id = $1`, [created.poll_id]);

    // Advance past 7 days
    currentTime = new Date('2026-06-23T10:00:00.000Z');

    // Must commit expired status, not throw CorrectionPollNotEligibleError
    await expect(
      applyService.applyCorrectionRequest(request.request_id, adminBId),
    ).rejects.toBeInstanceOf(CorrectionExpiredError);

    const requestAfter = await pool.query<{ status: string }>(
      `SELECT status FROM poll_correction_requests WHERE id = $1`,
      [request.request_id],
    );
    expect(requestAfter.rows[0]?.status).toBe('expired');
  });
});
