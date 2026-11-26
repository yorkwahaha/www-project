import type { Pool, PoolClient } from 'pg';
import {
  AdminForbiddenError,
  CorrectionConflictError,
  CorrectionPollNotEligibleError,
  CorrectionPollNotFoundError,
  CorrectionScoreUnavailableError,
  CorrectionValidationError,
} from './errors.js';
import { isPollEligibleForCorrectionRequest } from './poll-correction-eligibility.js';
import { calculateSpreadScoreFields } from './spread-score-stub.js';
import {
  assertNonEmptyReason,
  assertOptionTextCorrectionBlocked,
  assertTypoOnlyProposedChange,
  assertValidCorrectionTargetId,
} from './typo-guard.js';
import type {
  AdminUserRow,
  CorrectionRequestRow,
  CorrectionTargetField,
  InsertCorrectionRequestRow,
  PollRowForCorrection,
} from './types.js';

export const POLL_COUNTER_SUM_SQL = `SELECT
  COUNT(*) AS total_rows,
  COUNT(vote_count) AS non_null_rows,
  COALESCE(SUM(vote_count), 0)::text AS vote_sum
FROM poll_option_vote_counters
WHERE poll_id = $1`;

export async function queryPollOfficialVoteCount(
  clientOrPool: Pool | PoolClient,
  pollId: string,
): Promise<bigint> {
  let result;
  try {
    result = await clientOrPool.query<{
      total_rows: string | number;
      non_null_rows: string | number;
      vote_sum: string;
    }>(POLL_COUNTER_SUM_SQL, [pollId]);
  } catch (error) {
    if (error instanceof CorrectionScoreUnavailableError) {
      throw error;
    }
    throw new CorrectionScoreUnavailableError('Failed to query official vote counters');
  }

  const row = result.rows[0];
  if (!row) {
    return 0n;
  }

  const totalRows = Number(row.total_rows);
  const nonNullRows = Number(row.non_null_rows);

  if (totalRows > nonNullRows) {
    throw new CorrectionScoreUnavailableError('NULL vote count detected in counter rows');
  }

  if (totalRows === 0) {
    return 0n;
  }

  return BigInt(row.vote_sum);
}

export type CreateCorrectionRequestAtomicParams = {
  adminUserId: string;
  pollId: string;
  correctionTargetField: CorrectionTargetField;
  correctionTargetId?: string | null;
  proposedText: string;
  reason: string;
  submittedAt: Date;
};

export type CorrectionRepository = {
  findActiveAdminByUserId(userId: string): Promise<AdminUserRow | null>;
  findPollByIdForCorrection(pollId: string): Promise<PollRowForCorrection | null>;
  findOptionTextForPoll(pollId: string, optionId: string): Promise<string | null>;
  findPendingCorrectionRequest(params: {
    pollId: string;
    correctionTargetField: CorrectionTargetField;
    correctionTargetId: string | null;
  }): Promise<CorrectionRequestRow | null>;
  sumOfficialVoteCount(pollId: string): Promise<bigint>;
  insertCorrectionRequest(row: InsertCorrectionRequestRow): Promise<CorrectionRequestRow>;
  createCorrectionRequestAtomic(
    params: CreateCorrectionRequestAtomicParams,
  ): Promise<CorrectionRequestRow>;
};

export function createPgCorrectionRepository(pool: Pool): CorrectionRepository {
  return {
    findActiveAdminByUserId: (userId) => findActiveAdminByUserId(pool, userId),
    findPollByIdForCorrection: (pollId) => findPollByIdForCorrection(pool, pollId),
    findOptionTextForPoll: (pollId, optionId) => findOptionTextForPoll(pool, pollId, optionId),
    findPendingCorrectionRequest: (params) => findPendingCorrectionRequest(pool, params),
    sumOfficialVoteCount: (pollId) => queryPollOfficialVoteCount(pool, pollId),
    insertCorrectionRequest: (row) => insertCorrectionRequest(pool, row),
    createCorrectionRequestAtomic: (params) => createCorrectionRequestAtomic(pool, params),
  };
}

async function findActiveAdminByUserId(
  pool: Pool,
  userId: string,
): Promise<AdminUserRow | null> {
  const result = await pool.query<AdminUserRow>(
    `SELECT user_id, role, status, created_at, revoked_at
     FROM admin_users
     WHERE user_id = $1 AND status = 'active'`,
    [userId],
  );
  return result.rows[0] ?? null;
}

async function findPollByIdForCorrection(
  pool: Pool,
  pollId: string,
): Promise<PollRowForCorrection | null> {
  const result = await pool.query<PollRowForCorrection>(
    `SELECT id, title, description, status
     FROM polls
     WHERE id = $1`,
    [pollId],
  );
  return result.rows[0] ?? null;
}

async function findOptionTextForPoll(
  pool: Pool,
  pollId: string,
  optionId: string,
): Promise<string | null> {
  const result = await pool.query<{ option_text: string }>(
    `SELECT option_text
     FROM poll_options
     WHERE poll_id = $1 AND id = $2`,
    [pollId, optionId],
  );
  return result.rows[0]?.option_text ?? null;
}

async function findPendingCorrectionRequest(
  pool: Pool,
  params: {
    pollId: string;
    correctionTargetField: CorrectionTargetField;
    correctionTargetId: string | null;
  },
): Promise<CorrectionRequestRow | null> {
  const result = await pool.query<CorrectionRequestRow>(
    `SELECT
       id, poll_id, requester_admin_id, correction_target_field, correction_target_id,
       original_text, proposed_text, reason, status, requires_dual_admin,
       spread_score_at_submit, spread_score_locked_until, valid_until,
       submitted_at, created_at, updated_at
     FROM poll_correction_requests
     WHERE poll_id = $1
       AND correction_target_field = $2
       AND status = 'pending'
       AND correction_target_id IS NOT DISTINCT FROM $3
     LIMIT 1`,
    [params.pollId, params.correctionTargetField, params.correctionTargetId],
  );
  return result.rows[0] ?? null;
}

async function insertCorrectionRequest(
  pool: Pool,
  row: InsertCorrectionRequestRow,
): Promise<CorrectionRequestRow> {
  const result = await pool.query<CorrectionRequestRow>(
    `INSERT INTO poll_correction_requests (
       poll_id,
       requester_admin_id,
       correction_target_field,
       correction_target_id,
       original_text,
       proposed_text,
       reason,
       status,
       requires_dual_admin,
       spread_score_at_submit,
       spread_score_locked_until,
       valid_until,
       submitted_at,
       created_at,
       updated_at
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $13, $13)
     RETURNING
       id, poll_id, requester_admin_id, correction_target_field, correction_target_id,
       original_text, proposed_text, reason, status, requires_dual_admin,
       spread_score_at_submit, spread_score_locked_until, valid_until,
       submitted_at, created_at, updated_at`,
    [
      row.poll_id,
      row.requester_admin_id,
      row.correction_target_field,
      row.correction_target_id,
      row.original_text,
      row.proposed_text,
      row.reason,
      row.status,
      row.requires_dual_admin,
      row.spread_score_at_submit,
      row.spread_score_locked_until,
      row.valid_until,
      row.submitted_at,
    ],
  );
  return result.rows[0]!;
}

async function createCorrectionRequestAtomic(
  pool: Pool,
  params: CreateCorrectionRequestAtomicParams,
): Promise<CorrectionRequestRow> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const admin = await client.query<AdminUserRow>(
      `SELECT user_id, role, status, created_at, revoked_at
       FROM admin_users
       WHERE user_id = $1 AND status = 'active'`,
      [params.adminUserId],
    );
    if (!admin.rows[0]) {
      throw new AdminForbiddenError();
    }

    const pollLock = await client.query<PollRowForCorrection>(
      `SELECT id, title, description, status
       FROM polls
       WHERE id = $1
       FOR UPDATE`,
      [params.pollId],
    );
    const poll = pollLock.rows[0];
    if (!poll) {
      throw new CorrectionPollNotFoundError();
    }
    if (!isPollEligibleForCorrectionRequest(poll.status)) {
      throw new CorrectionPollNotEligibleError();
    }

    assertOptionTextCorrectionBlocked(params.correctionTargetField);
    assertValidCorrectionTargetId(params.correctionTargetField, params.correctionTargetId);

    let originalText: string;
    let targetId: string | null = null;
    if (params.correctionTargetField === 'title') {
      originalText = poll.title;
    } else if (params.correctionTargetField === 'description') {
      originalText = poll.description;
    } else {
      throw new CorrectionValidationError('Invalid correction target field');
    }

    const proposedText = assertTypoOnlyProposedChange(originalText, params.proposedText);
    const reason = assertNonEmptyReason(params.reason);

    const pending = await client.query<CorrectionRequestRow>(
      `SELECT id
       FROM poll_correction_requests
       WHERE poll_id = $1
         AND correction_target_field = $2
         AND status = 'pending'
         AND correction_target_id IS NOT DISTINCT FROM $3
       LIMIT 1
       FOR UPDATE`,
      [params.pollId, params.correctionTargetField, targetId],
    );
    if (pending.rows[0]) {
      throw new CorrectionConflictError();
    }

    const voteCount = await queryPollOfficialVoteCount(client, params.pollId);
    const spread = calculateSpreadScoreFields(voteCount, params.submittedAt);

    const inserted = await client.query<CorrectionRequestRow>(
      `INSERT INTO poll_correction_requests (
         poll_id,
         requester_admin_id,
         correction_target_field,
         correction_target_id,
         original_text,
         proposed_text,
         reason,
         status,
         requires_dual_admin,
         spread_score_at_submit,
         spread_score_locked_until,
         valid_until,
         submitted_at,
         created_at,
         updated_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending', $8, $9, $10, $11, $12, $12, $12)
       RETURNING
         id, poll_id, requester_admin_id, correction_target_field, correction_target_id,
         original_text, proposed_text, reason, status, requires_dual_admin,
         spread_score_at_submit, spread_score_locked_until, valid_until,
         submitted_at, created_at, updated_at`,
      [
        params.pollId,
        params.adminUserId,
        params.correctionTargetField,
        targetId,
        originalText,
        proposedText,
        reason,
        spread.requiresDualAdmin,
        spread.spreadScoreAtSubmit,
        spread.spreadScoreLockedUntil,
        spread.validUntil,
        params.submittedAt,
      ],
    );

    await client.query('COMMIT');
    return inserted.rows[0]!;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
