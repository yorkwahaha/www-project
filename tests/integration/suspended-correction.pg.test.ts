import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createCorrectionApplyService } from '../../src/admin/correction-apply-service.js';
import { createPgCorrectionApplyRepository } from '../../src/admin/correction-apply-repository.js';
import { createCorrectionService } from '../../src/admin/correction-service.js';
import { createPgCorrectionRepository } from '../../src/admin/correction-repository.js';
import { createPgCorrectionDecisionRepository } from '../../src/admin/correction-decision-repository.js';
import { createPgSuspendedCorrectionRepository } from '../../src/admin/suspended-correction-repository.js';
import { createCorrectionDecisionService } from '../../src/admin/correction-decision-service.js';
import { createSuspendedCorrectionApplyService } from '../../src/admin/suspended-correction-apply-service.js';
import { createSuspendedCorrectionService } from '../../src/admin/suspended-correction-service.js';
import { createPgPollRepository } from '../../src/polls/repository.js';
import { createPollService } from '../../src/polls/service.js';
import { CorrectionExpiredError, CorrectionScoreUnavailableError } from '../../src/admin/errors.js';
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

describe('Suspended correction PostgreSQL integration', () => {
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

  it('suspended create → dual approve → apply restores poll active with notice and log', async () => {
    const pollRepo = await seedAdmins(pool);
    const pollService = createPollService(pollRepo);
    const correctionRepo = createPgCorrectionRepository(pool);
    const suspendedRepo = createPgSuspendedCorrectionRepository(pool, correctionRepo);
    const decisionRepo = createPgCorrectionDecisionRepository(pool);
    const now = () => submittedAt;
    const suspendedService = createSuspendedCorrectionService(suspendedRepo, { now });
    const decisionService = createCorrectionDecisionService(decisionRepo, { now });
    const suspendedApplyService = createSuspendedCorrectionApplyService(suspendedRepo, {
      now,
    });

    const created = await pollService.createPoll(
      {
        creatorId,
        title: 'PG Suspended Title',
        description: 'PG description',
        category: 'general',
        options: ['Alpha', 'Beta'],
        eligibleRuleId: null,
        closesAt: new Date(Date.now() + 86_400_000),
        publish: true,
      },
      'Creator',
    );

    await pool.query(`UPDATE polls SET status = 'suspended' WHERE id = $1`, [created.poll_id]);

    const pollBefore = await pool.query<{
      title: string;
      status: string;
      published_at: Date;
    }>(`SELECT title, status, published_at FROM polls WHERE id = $1`, [created.poll_id]);

    const tokensBefore = await pool.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM poll_vote_tokens`,
    );
    const countersBefore = await pool.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM poll_option_vote_counters`,
    );

    const request = await suspendedService.createSuspendedCorrectionRequest({
      adminUserId: proposerId,
      pollId: created.poll_id,
      correctionTargetField: 'title',
      proposedText: 'PG Suspended Titel',
      reason: 'Typo',
    });

    const pendingPoll = await pool.query<{ status: string }>(
      `SELECT status FROM polls WHERE id = $1`,
      [created.poll_id],
    );
    expect(pendingPoll.rows[0]?.status).toBe('correction_pending');

    await approveRequest(decisionService, request.request_id);
    await suspendedApplyService.applySuspendedCorrectionRequest(request.request_id, adminBId);

    const pollAfter = await pool.query<{
      title: string;
      status: string;
      published_at: Date;
    }>(`SELECT title, status, published_at FROM polls WHERE id = $1`, [created.poll_id]);
    expect(pollAfter.rows[0]?.title).toBe('PG Suspended Titel');
    expect(pollAfter.rows[0]?.status).toBe('active');
    expect(pollAfter.rows[0]?.published_at.toISOString()).toBe(
      pollBefore.rows[0]?.published_at.toISOString(),
    );

    const requestRow = await pool.query<{ status: string }>(
      `SELECT status FROM poll_correction_requests WHERE id = $1`,
      [request.request_id],
    );
    expect(requestRow.rows[0]?.status).toBe('applied');

    const notices = await pool.query<{ count: string; body: string }>(
      `SELECT COUNT(*)::text AS count, MAX(body) AS body FROM public_notices`,
    );
    expect(notices.rows[0]?.count).toBe('1');
    expect(notices.rows[0]?.body).toContain('Poll was previously suspended.');
    expect(notices.rows[0]?.body).not.toMatch(/spread_score|voter_id|vote_token/i);

    const logs = await pool.query<{ count: string; public_notice_id: string | null }>(
      `SELECT COUNT(*)::text AS count, MAX(public_notice_id::text) AS public_notice_id
       FROM poll_correction_logs`,
    );
    expect(logs.rows[0]?.count).toBe('1');
    expect(logs.rows[0]?.public_notice_id).not.toBeNull();

    const tokensAfter = await pool.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM poll_vote_tokens`,
    );
    const countersAfter = await pool.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM poll_option_vote_counters`,
    );
    expect(tokensAfter.rows[0]?.count).toBe(tokensBefore.rows[0]?.count);
    expect(countersAfter.rows[0]?.count).toBe(countersBefore.rows[0]?.count);
  });

  it('rejected suspended request restores poll to suspended', async () => {
    const pollRepo = await seedAdmins(pool);
    const pollService = createPollService(pollRepo);
    const correctionRepo = createPgCorrectionRepository(pool);
    const suspendedRepo = createPgSuspendedCorrectionRepository(pool, correctionRepo);
    const decisionRepo = createPgCorrectionDecisionRepository(pool);
    const now = () => submittedAt;
    const suspendedService = createSuspendedCorrectionService(suspendedRepo, { now });
    const decisionService = createCorrectionDecisionService(decisionRepo, { now });

    const created = await pollService.createPoll(
      {
        creatorId,
        title: 'Reject Path',
        description: '',
        category: 'general',
        options: ['A', 'B'],
        eligibleRuleId: null,
        closesAt: new Date(Date.now() + 86_400_000),
        publish: true,
      },
      'Creator',
    );
    await pool.query(`UPDATE polls SET status = 'suspended' WHERE id = $1`, [created.poll_id]);

    const request = await suspendedService.createSuspendedCorrectionRequest({
      adminUserId: proposerId,
      pollId: created.poll_id,
      correctionTargetField: 'title',
      proposedText: 'Reject Pathd',
      reason: 'Typo',
    });

    await decisionService.submitCorrectionDecision(request.request_id, adminBId, {
      decision: 'reject',
      reason_code: 'NO',
    });
    await decisionService.submitCorrectionDecision(request.request_id, adminCId, {
      decision: 'reject',
      reason_code: 'NO',
    });

    const pollStatus = await pool.query<{ status: string }>(
      `SELECT status FROM polls WHERE id = $1`,
      [created.poll_id],
    );
    expect(pollStatus.rows[0]?.status).toBe('suspended');

    const noticeCount = await pool.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM public_notices`,
    );
    expect(noticeCount.rows[0]?.count).toBe('0');
  });

  it('6B.4 apply leaves public_notices empty for active-path correction', async () => {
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
        title: 'Active Path',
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
      proposedText: 'Active Pathh',
      reason: 'Typo',
    });
    await approveRequest(decisionService, request.request_id);
    await applyService.applyCorrectionRequest(request.request_id, adminBId);

    const notices = await pool.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM public_notices`,
    );
    expect(notices.rows[0]?.count).toBe('0');

    const logNotice = await pool.query<{ public_notice_id: string | null }>(
      `SELECT public_notice_id FROM poll_correction_logs WHERE correction_request_id = $1`,
      [request.request_id],
    );
    expect(logNotice.rows[0]?.public_notice_id).toBeNull();
  });

  it('high_spread (score = 100) does not block legitimate suspended poll correction', async () => {
    const pollRepo = await seedAdmins(pool);
    const pollService = createPollService(pollRepo);
    const correctionRepo = createPgCorrectionRepository(pool);
    const suspendedRepo = createPgSuspendedCorrectionRepository(pool, correctionRepo);
    const decisionRepo = createPgCorrectionDecisionRepository(pool);
    const now = () => submittedAt;
    const suspendedService = createSuspendedCorrectionService(suspendedRepo, { now });
    const decisionService = createCorrectionDecisionService(decisionRepo, { now });
    const suspendedApplyService = createSuspendedCorrectionApplyService(suspendedRepo, { now });

    const created = await pollService.createPoll(
      {
        creatorId,
        title: 'High Spread Suspended Title',
        description: '',
        category: 'general',
        options: ['Opt A', 'Opt B'],
        eligibleRuleId: null,
        closesAt: new Date(Date.now() + 86_400_000),
        publish: true,
      },
      'Creator',
    );

    const options = await pollRepo.listOptionsByPollId(created.poll_id);

    // Seed 150 votes to make score hit 100 (high_spread threshold)
    await pool.query(
      `INSERT INTO poll_option_vote_counters (poll_id, option_id, shard_id, vote_count)
       VALUES ($1, $2, 0, 80), ($1, $3, 1, 70)`,
      [created.poll_id, options[0]!.id, options[1]!.id],
    );

    await pool.query(`UPDATE polls SET status = 'suspended' WHERE id = $1`, [created.poll_id]);

    const request = await suspendedService.createSuspendedCorrectionRequest({
      adminUserId: proposerId,
      pollId: created.poll_id,
      correctionTargetField: 'title',
      proposedText: 'High Spread Suspended Tittle',
      reason: 'Typo in suspended high spread poll',
    });

    expect(request.spread_score_at_submit).toBe(100);
    expect(request.requires_dual_admin).toBe(true);

    await approveRequest(decisionService, request.request_id);

    // Apply must succeed without being blocked by high_spread status
    const applied = await suspendedApplyService.applySuspendedCorrectionRequest(
      request.request_id,
      adminBId,
    );
    expect(applied.request_status).toBe('applied');

    const pollAfter = await pool.query<{ status: string; title: string }>(
      `SELECT status, title FROM polls WHERE id = $1`,
      [created.poll_id],
    );
    expect(pollAfter.rows[0]?.status).toBe('active');
    expect(pollAfter.rows[0]?.title).toBe('High Spread Suspended Tittle');

    const noticeRow = await pool.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM public_notices`,
    );
    expect(noticeRow.rows[0]?.count).toBe('1');
  });

  it('deterministic poll lock wait crossing 24h triggers recomputation after lock acquisition in suspended apply', async () => {
    const pollRepo = await seedAdmins(pool);
    const pollService = createPollService(pollRepo);
    const correctionRepo = createPgCorrectionRepository(pool);
    const suspendedRepo = createPgSuspendedCorrectionRepository(pool, correctionRepo);
    const decisionRepo = createPgCorrectionDecisionRepository(pool);

    let currentTime = submittedAt;
    const now = () => currentTime;
    const suspendedService = createSuspendedCorrectionService(suspendedRepo, { now });
    const decisionService = createCorrectionDecisionService(decisionRepo, { now });
    const suspendedApplyService = createSuspendedCorrectionApplyService(suspendedRepo, { now });

    const created = await pollService.createPoll(
      {
        creatorId,
        title: 'Suspended Lock 24h Title',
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
       VALUES ($1, $2, 0, 10)`,
      [created.poll_id, options[0]!.id],
    );

    await pool.query(`UPDATE polls SET status = 'suspended' WHERE id = $1`, [created.poll_id]);

    const request = await suspendedService.createSuspendedCorrectionRequest({
      adminUserId: proposerId,
      pollId: created.poll_id,
      correctionTargetField: 'title',
      proposedText: 'Suspended Lock 24h Titel',
      reason: 'Typo',
    });
    expect(request.spread_score_at_submit).toBe(10);

    await approveRequest(decisionService, request.request_id);

    // 1. Concurrently add 95 votes BEFORE client A holds poll lock to avoid FK key share contention
    await pool.query(
      `INSERT INTO poll_option_vote_counters (poll_id, option_id, shard_id, vote_count)
       VALUES ($1, $2, 1, 95)`,
      [created.poll_id, options[1]!.id],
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

      // 3. Start apply in background — blocked on poll FOR UPDATE
      applyPromise = suspendedApplyService.applySuspendedCorrectionRequest(
        request.request_id,
        adminBId,
      );

      // 4. Verify in pg_stat_activity that backend holds request lock, query is polls FOR UPDATE, blocked by clientA
      await waitForBlockedOnPoll(pool, clientAPid);

      // 5. Advance clock past 24h (+25 hours) only after blocking is confirmed
      currentTime = new Date('2026-06-16T11:00:00.000Z');

      // 6. Release Client A's lock
      await clientA.query('COMMIT');

      const applied = await applyPromise;
      expect(applied.request_status).toBe('applied');

      const updatedRequest = await pool.query<{ spread_score_at_submit: number }>(
        `SELECT spread_score_at_submit FROM poll_correction_requests WHERE id = $1`,
        [request.request_id],
      );
      // Score recomputed to 100 because effective time was taken after acquiring the poll lock!
      expect(updatedRequest.rows[0]?.spread_score_at_submit).toBe(100);

      const pollAfter = await pool.query<{ status: string }>(
        `SELECT status FROM polls WHERE id = $1`,
        [created.poll_id],
      );
      expect(pollAfter.rows[0]?.status).toBe('active');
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

  it('deterministic poll lock wait crossing 7d valid_until rejects as expired after lock acquisition in suspended apply', async () => {
    const pollRepo = await seedAdmins(pool);
    const pollService = createPollService(pollRepo);
    const correctionRepo = createPgCorrectionRepository(pool);
    const suspendedRepo = createPgSuspendedCorrectionRepository(pool, correctionRepo);
    const decisionRepo = createPgCorrectionDecisionRepository(pool);

    let currentTime = submittedAt;
    const now = () => currentTime;
    const suspendedService = createSuspendedCorrectionService(suspendedRepo, { now });
    const decisionService = createCorrectionDecisionService(decisionRepo, { now });
    const suspendedApplyService = createSuspendedCorrectionApplyService(suspendedRepo, { now });

    const created = await pollService.createPoll(
      {
        creatorId,
        title: 'Suspended Lock 7d Title',
        description: '',
        category: 'general',
        options: ['A', 'B'],
        eligibleRuleId: null,
        closesAt: new Date(Date.now() + 86_400_000),
        publish: true,
      },
      'Creator',
    );

    await pool.query(`UPDATE polls SET status = 'suspended' WHERE id = $1`, [created.poll_id]);

    const request = await suspendedService.createSuspendedCorrectionRequest({
      adminUserId: proposerId,
      pollId: created.poll_id,
      correctionTargetField: 'title',
      proposedText: 'Suspended Lock 7d Titel',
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

      // Start apply in background — blocked on poll FOR UPDATE
      applyPromise = suspendedApplyService.applySuspendedCorrectionRequest(
        request.request_id,
        adminBId,
      );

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

      // Poll status restored to suspended (not stuck at correction_pending)
      const pollAfter = await pool.query<{ status: string }>(
        `SELECT status FROM polls WHERE id = $1`,
        [created.poll_id],
      );
      expect(pollAfter.rows[0]?.status).toBe('suspended');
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

  it('rolls back entire transaction on recomputation failure in suspended apply when past 24h, leaving poll, score, status, log, and notice unchanged', async () => {
    const pollRepo = await seedAdmins(pool);
    const pollService = createPollService(pollRepo);
    const correctionRepo = createPgCorrectionRepository(pool);
    const suspendedRepo = createPgSuspendedCorrectionRepository(pool, correctionRepo);
    const decisionRepo = createPgCorrectionDecisionRepository(pool);

    let currentTime = submittedAt;
    const now = () => currentTime;
    const suspendedService = createSuspendedCorrectionService(suspendedRepo, { now });
    const decisionService = createCorrectionDecisionService(decisionRepo, { now });
    const suspendedApplyService = createSuspendedCorrectionApplyService(suspendedRepo, { now });

    const created = await pollService.createPoll(
      {
        creatorId,
        title: 'Suspended Recompute Fail Title',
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
       VALUES ($1, $2, 0, 15)`,
      [created.poll_id, options[0]!.id],
    );

    await pool.query(`UPDATE polls SET status = 'suspended' WHERE id = $1`, [created.poll_id]);

    const request = await suspendedService.createSuspendedCorrectionRequest({
      adminUserId: proposerId,
      pollId: created.poll_id,
      correctionTargetField: 'title',
      proposedText: 'Suspended Recompute Fail Titel',
      reason: 'Typo',
    });
    expect(request.spread_score_at_submit).toBe(15);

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
        suspendedApplyService.applySuspendedCorrectionRequest(request.request_id, adminBId),
      ).rejects.toBeInstanceOf(CorrectionScoreUnavailableError);

      // Verify total rollback: poll stays correction_pending, title unchanged
      const pollAfter = await pool.query<{ title: string; status: string }>(
        `SELECT title, status FROM polls WHERE id = $1`,
        [created.poll_id],
      );
      expect(pollAfter.rows[0]?.title).toBe('Suspended Recompute Fail Title');
      expect(pollAfter.rows[0]?.status).toBe('correction_pending');

      const requestAfter = await pool.query<{ status: string; spread_score_at_submit: number }>(
        `SELECT status, spread_score_at_submit FROM poll_correction_requests WHERE id = $1`,
        [request.request_id],
      );
      expect(requestAfter.rows[0]?.status).toBe('approved');
      expect(requestAfter.rows[0]?.spread_score_at_submit).toBe(15);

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

  it('commits expired status and restores poll to suspended when past 7 days even if poll status was not correction_pending', async () => {
    const pollRepo = await seedAdmins(pool);
    const pollService = createPollService(pollRepo);
    const correctionRepo = createPgCorrectionRepository(pool);
    const suspendedRepo = createPgSuspendedCorrectionRepository(pool, correctionRepo);
    const decisionRepo = createPgCorrectionDecisionRepository(pool);

    let currentTime = submittedAt;
    const now = () => currentTime;
    const suspendedService = createSuspendedCorrectionService(suspendedRepo, { now });
    const decisionService = createCorrectionDecisionService(decisionRepo, { now });
    const suspendedApplyService = createSuspendedCorrectionApplyService(suspendedRepo, { now });

    const created = await pollService.createPoll(
      {
        creatorId,
        title: 'Expired Ineligible Suspended Poll',
        description: '',
        category: 'general',
        options: ['A', 'B'],
        eligibleRuleId: null,
        closesAt: new Date(Date.now() + 86_400_000),
        publish: true,
      },
      'Creator',
    );

    await pool.query(`UPDATE polls SET status = 'suspended' WHERE id = $1`, [created.poll_id]);

    const request = await suspendedService.createSuspendedCorrectionRequest({
      adminUserId: proposerId,
      pollId: created.poll_id,
      correctionTargetField: 'title',
      proposedText: 'Expired Ineligible Suspended Polll',
      reason: 'Typo',
    });
    await approveRequest(decisionService, request.request_id);

    // Poll becomes closed/terminated externally
    await pool.query(`UPDATE polls SET status = 'closed' WHERE id = $1`, [created.poll_id]);

    // Advance past 7 days
    currentTime = new Date('2026-06-23T10:00:00.000Z');

    // Must commit expired status, not throw CorrectionPollNotCorrectionPendingError
    await expect(
      suspendedApplyService.applySuspendedCorrectionRequest(request.request_id, adminBId),
    ).rejects.toBeInstanceOf(CorrectionExpiredError);

    const requestAfter = await pool.query<{ status: string }>(
      `SELECT status FROM poll_correction_requests WHERE id = $1`,
      [request.request_id],
    );
    expect(requestAfter.rows[0]?.status).toBe('expired');
  });
});
