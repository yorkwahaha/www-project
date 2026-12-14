import type { Pool, PoolClient } from 'pg';
import type {
  CreatePollInput,
  CreatorOwnedPollRow,
  PollOptionRow,
  PollOptionVoteAggregateRow,
  PollOptionVoteCounterRow,
  PollEligibilityRuleRow,
  QualityFeedbackAggregateRow,
  QualityFeedbackTag,
  PollReportReasonCode,
  PollReportRow,
  InsertPublicGovernanceEventInput,
  JuryAssignment,
  UserOpenJuryAssignment,
  JuryCaseOutcome,
  JuryCaseRow,
  JuryJudgment,
  JuryJudgmentRow,
  PollReferenceAnswerTokenRow,
  PollRow,
  PublicLifecycleState,
  PollStatus,
  PollVoteTokenRow,
  UpdateUserProfileInput,
  ListPublicFeedPollsParams,
  PublicFeedPollRow,
  UserRow,
} from './types.js';
import { ANONYMIZED_USER_DISPLAY_NAME } from './types.js';
import {
  PollAlreadyCancelledError,
  PollAlreadyUnpublishedError,
  PollForbiddenError,
  PollLifecycleConflictError,
  PollLockedPeriodConflictError,
  PollNotFoundError,
  PollValidationError,
  QualityFeedbackNotVotedError,
  JurySeatVerificationError,
} from './errors.js';
import {
  isParticipationAllowed,
  isPublicHiddenPoll,
  participationRejectionMessage,
} from './public-visibility.js';
import {
  INVALID_OFFICIAL_VOTE_OPTION_MESSAGE,
  OFFICIAL_VOTE_ELIGIBILITY_MESSAGE,
} from './official-vote-messages.js';
import { isProfileEligibleForOfficialVote } from './profile-eligibility.js';
import { isOfficialVoteUser } from './trust.js';

export type PollRepository = {
  ensureUser(userId: string, displayName: string): Promise<UserRow>;
  createRegisteredUser(input: {
    userId: string;
    displayName: string;
    birthYearMonth: Date;
    residentialRegion: string;
  }): Promise<UserRow | null>;
  findUserById(userId: string): Promise<UserRow | null>;
  updateUserProfile(userId: string, input: UpdateUserProfileInput): Promise<UserRow | null>;
  anonymizeAndSuspendUser(userId: string, now: Date): Promise<UserRow | null>;
  createPollWithOptions(input: CreatePollInput): Promise<PollRow>;
  findPollById(pollId: string): Promise<PollRow | null>;
  listOptionsByPollId(pollId: string): Promise<PollOptionRow[]>;
  listVoteAggregatesByPollId(pollId: string): Promise<PollOptionVoteAggregateRow[]>;
  listQualityFeedbackAggregatesByPollId(
    pollId: string,
  ): Promise<QualityFeedbackAggregateRow[]>;
  listQualityFeedbackAggregatesByPollIds(
    pollIds: string[],
  ): Promise<QualityFeedbackAggregateRow[]>;
  listPublicFeedPolls(params: ListPublicFeedPollsParams): Promise<PublicFeedPollRow[]>;
  listPublicHomeFeedPolls(params: ListPublicFeedPollsParams): Promise<PollRow[]>;
  listCreatorOwnedPolls(creatorId: string, limit: number): Promise<CreatorOwnedPollRow[]>;
  listPublicLifecycleSchedulerCandidateIds(limit: number): Promise<string[]>;
  optionBelongsToPoll(pollId: string, optionId: string): Promise<boolean>;
  softDeletePoll(pollId: string, creatorId: string): Promise<PollRow | null>;
  cancelPoll(pollId: string, creatorId: string): Promise<PollRow>;
  revealPoll(pollId: string, creatorId?: string): Promise<PollRow>;
  advancePublicLifecycle(pollId: string): Promise<PollRow>;
  unpublishPoll(pollId: string, creatorId: string): Promise<PollRow>;
  createReferenceAnswerToken(
    userId: string,
    pollId: string,
    answeredAt: Date,
    expiresAt: Date,
  ): Promise<PollReferenceAnswerTokenRow>;
  castOfficialVote(
    userId: string,
    pollId: string,
    optionId: string,
    votedAtMinute: Date,
    selectShardId: () => number,
  ): Promise<PollVoteTokenRow>;
  castOfficialVoteByIndex(
    userId: string,
    pollId: string,
    optionIndex: number,
    votedAtMinute: Date,
    selectShardId: () => number,
  ): Promise<PollVoteTokenRow>;
  incrementQualityFeedbackAggregate(
    pollId: string,
    feedbackTag: QualityFeedbackTag,
  ): Promise<QualityFeedbackAggregateRow>;
  recordQualityFeedback(input: {
    pollId: string;
    userId: string;
    feedbackTag: QualityFeedbackTag;
    submittedAt: Date;
  }): Promise<QualityFeedbackAggregateRow>;
  insertPollReport(input: {
    pollId: string;
    reporterId: string;
    reasonCode: PollReportReasonCode;
    reasonText: string | null;
    createdAt: Date;
  }): Promise<PollReportRow>;
  countReporterPollReportsSince(reporterId: string, since: Date): Promise<number>;
  countPollReportsForReason(
    pollId: string,
    reasonCode: PollReportReasonCode,
  ): Promise<number>;
  listJuryEligibleUserIds(pollId: string, creatorId: string): Promise<string[]>;
  verifyJuryCandidates(
    pollId: string,
    creatorId: string,
    candidateIds: string[],
  ): Promise<string[]>;
  findJuryCase(
    pollId: string,
    reasonCode: PollReportReasonCode,
    round: number,
  ): Promise<JuryCaseRow | null>;
  createJuryCase(input: {
    pollId: string;
    reasonCode: PollReportReasonCode;
    round: number;
    openedAt: Date;
    seatUserIds: string[];
  }): Promise<JuryCaseRow>;
  findOpenJuryAssignment(
    pollId: string,
    userId: string,
    includeSubmitted?: boolean,
    forUpdate?: boolean,
  ): Promise<JuryAssignment | null>;
  listOpenJuryAssignments(userId: string): Promise<UserOpenJuryAssignment[]>;
  insertJuryJudgment(input: {
    caseId: string;
    userId: string;
    judgment: JuryJudgment;
    submittedAt: Date;
  }): Promise<void>;
  listJuryJudgments(caseId: string): Promise<JuryJudgmentRow[]>;
  completeJuryCase(
    caseId: string,
    outcome: JuryCaseOutcome,
    completedAt: Date,
    governanceEvent?: InsertPublicGovernanceEventInput,
  ): Promise<boolean>;
  insertPublicGovernanceEvent(input: InsertPublicGovernanceEventInput): Promise<void>;
  withGovernanceTransaction?<T>(
    pollId: string,
    operation: (txRepo: PollRepository) => Promise<T>,
    options?: { reporterId?: string },
  ): Promise<T>;
};

type PgClientQueryable = Pool | PoolClient;

export function createPgPollRepository(pool: Pool): PollRepository {
  return {
    ensureUser: (userId, displayName) => ensureUser(pool, userId, displayName),
    createRegisteredUser: (input) => createRegisteredUser(pool, input),
    findUserById: (userId) => findUserById(pool, userId),
    updateUserProfile: (userId, input) => updateUserProfile(pool, userId, input),
    anonymizeAndSuspendUser: (userId, now) => anonymizeAndSuspendUser(pool, userId, now),
    createPollWithOptions: (input) => createPollWithOptions(pool, input),
    findPollById: (pollId) => findPollById(pool, pollId),
    listOptionsByPollId: (pollId) => listOptionsByPollId(pool, pollId),
    listVoteAggregatesByPollId: (pollId) => listVoteAggregatesByPollId(pool, pollId),
    listQualityFeedbackAggregatesByPollId: (pollId) =>
      listQualityFeedbackAggregatesByPollId(pool, pollId),
    listQualityFeedbackAggregatesByPollIds: (pollIds) =>
      listQualityFeedbackAggregatesByPollIds(pool, pollIds),
    listPublicFeedPolls: (params) => listPublicFeedPolls(pool, params),
    listPublicHomeFeedPolls: (params) => listPublicHomeFeedPolls(pool, params),
    listCreatorOwnedPolls: (creatorId, limit) => listCreatorOwnedPolls(pool, creatorId, limit),
    listPublicLifecycleSchedulerCandidateIds: (limit) =>
      listPublicLifecycleSchedulerCandidateIds(pool, limit),
    optionBelongsToPoll: (pollId, optionId) => optionBelongsToPoll(pool, pollId, optionId),
    softDeletePoll: (pollId, creatorId) => softDeletePoll(pool, pollId, creatorId),
    cancelPoll: (pollId, creatorId) => cancelPoll(pool, pollId, creatorId),
    revealPoll: (pollId, creatorId) => revealPoll(pool, pollId, creatorId),
    advancePublicLifecycle: (pollId) => advancePublicLifecycle(pool, pollId),
    unpublishPoll: (pollId, creatorId) => unpublishPoll(pool, pollId, creatorId),
    createReferenceAnswerToken: (userId, pollId, answeredAt, expiresAt) =>
      createReferenceAnswerToken(pool, userId, pollId, answeredAt, expiresAt),
    castOfficialVote: (userId, pollId, optionId, votedAtMinute, selectShardId) =>
      castOfficialVote(
        pool,
        userId,
        pollId,
        { optionId },
        votedAtMinute,
        selectShardId,
      ),
    castOfficialVoteByIndex: (userId, pollId, optionIndex, votedAtMinute, selectShardId) =>
      castOfficialVote(
        pool,
        userId,
        pollId,
        { optionIndex },
        votedAtMinute,
        selectShardId,
      ),
    incrementQualityFeedbackAggregate: (pollId, feedbackTag) =>
      incrementQualityFeedbackAggregate(pool, pollId, feedbackTag),
    recordQualityFeedback: (input) => recordQualityFeedback(pool, input),
    insertPollReport: (input) => insertPollReportWithClient(pool, input),
    countReporterPollReportsSince: (reporterId, since) =>
      countReporterPollReportsSinceWithClient(pool, reporterId, since),
    countPollReportsForReason: (pollId, reasonCode) =>
      countPollReportsForReasonWithClient(pool, pollId, reasonCode),
    listJuryEligibleUserIds: (pollId, creatorId) =>
      listJuryEligibleUserIdsWithClient(pool, pollId, creatorId),
    verifyJuryCandidates: (pollId, creatorId, candidateIds) =>
      verifyJuryCandidatesWithClient(pool, pollId, creatorId, candidateIds),
    findJuryCase: (pollId, reasonCode, round) =>
      findJuryCaseWithClient(pool, pollId, reasonCode, round),
    createJuryCase: (input) => createJuryCase(pool, input),
    findOpenJuryAssignment: (pollId, userId, includeSubmitted, forUpdate) =>
      findOpenJuryAssignmentWithClient(pool, pollId, userId, includeSubmitted, forUpdate),
    listOpenJuryAssignments: (userId) => listOpenJuryAssignmentsWithClient(pool, userId),
    insertJuryJudgment: (input) => insertJuryJudgmentWithClient(pool, input),
    listJuryJudgments: (caseId) => listJuryJudgmentsWithClient(pool, caseId),
    completeJuryCase: (caseId, outcome, completedAt, governanceEvent) =>
      completeJuryCase(pool, caseId, outcome, completedAt, governanceEvent),
    insertPublicGovernanceEvent: (input) => insertPublicGovernanceEventOnClient(pool, input),
    withGovernanceTransaction: (pollId, operation, options) =>
      withGovernanceTransaction(pool, pollId, operation, options),
  };
}

type OfficialVoteOptionSelector =
  | { optionId: string }
  | { optionIndex: number };

async function castOfficialVote(
  pool: Pool,
  userId: string,
  pollId: string,
  optionSelector: OfficialVoteOptionSelector,
  votedAtMinute: Date,
  selectShardId: () => number,
): Promise<PollVoteTokenRow> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const user = await findUserByIdWithClient(client, userId);
    if (!user || user.status !== 'active' || !isOfficialVoteUser(user)) {
      throw new PollForbiddenError(OFFICIAL_VOTE_ELIGIBILITY_MESSAGE);
    }
    const poll = await findPollByIdWithClient(client, pollId, true);
    if (isPublicHiddenPoll(poll)) {
      throw new PollNotFoundError();
    }
    if (!poll || !isParticipationAllowed(poll)) {
      if (!poll) {
        throw new PollNotFoundError();
      }
      throw new PollValidationError(participationRejectionMessage(poll));
    }
    const eligibilityRule = await findPollEligibilityRuleWithClient(client, poll.id);
    if (!isProfileEligibleForOfficialVote(user, eligibilityRule)) {
      throw new PollForbiddenError(OFFICIAL_VOTE_ELIGIBILITY_MESSAGE);
    }
    const optionId = await resolveOfficialVoteOptionIdWithClient(
      client,
      pollId,
      optionSelector,
    );
    if (!optionId) {
      throw new PollValidationError(INVALID_OFFICIAL_VOTE_OPTION_MESSAGE);
    }
    const token = await insertVoteToken(
      client,
      userId,
      pollId,
      votedAtMinute,
      poll.closes_at,
    );
    const shardId = selectShardId();
    await incrementVoteCounter(client, pollId, optionId, shardId);
    await client.query('COMMIT');
    return token;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function resolveOfficialVoteOptionIdWithClient(
  client: PgClientQueryable,
  pollId: string,
  selector: OfficialVoteOptionSelector,
): Promise<string | null> {
  if ('optionId' in selector) {
    return (await optionBelongsToPollWithClient(client, pollId, selector.optionId))
      ? selector.optionId
      : null;
  }
  if (!Number.isInteger(selector.optionIndex) || selector.optionIndex < 0) {
    return null;
  }
  const result = await client.query<{ id: string }>(
    `SELECT id
     FROM poll_options
     WHERE poll_id = $1 AND option_order = $2`,
    [pollId, selector.optionIndex],
  );
  return result.rows[0]?.id ?? null;
}

async function findUserByIdWithClient(
  client: PgClientQueryable,
  userId: string,
): Promise<UserRow | null> {
  const result = await client.query<UserRow>(
    `SELECT
       id, display_name, trust_level, status,
       birth_year_month, residential_region,
       created_at, updated_at
     FROM users WHERE id = $1`,
    [userId],
  );
  return result.rows[0] ?? null;
}

async function findPollEligibilityRuleWithClient(
  client: PgClientQueryable,
  pollId: string,
): Promise<PollEligibilityRuleRow | null> {
  const result = await client.query<PollEligibilityRuleRow>(
    `SELECT
       poll_id, rule_type, min_birth_year_month, max_birth_year_month,
       allowed_regions, created_at, updated_at
     FROM poll_eligibility_rules
     WHERE poll_id = $1`,
    [pollId],
  );
  return result.rows[0] ?? null;
}

async function findPollByIdWithClient(
  client: PgClientQueryable,
  pollId: string,
  forUpdate = false,
): Promise<PollRow | null> {
  const result = await client.query<PollRow>(
    `SELECT
       id, creator_id, title, description, category, status,
       public_lifecycle_state, eligible_rule_id, published_at, archived_at, closes_at,
       revealed_at, public_lock_ends_at, cancelled_at, unpublished_at, deleted_at,
       created_at, updated_at
     FROM polls
     WHERE id = $1
     ${forUpdate ? 'FOR UPDATE' : ''}`,
    [pollId],
  );
  return result.rows[0] ?? null;
}

async function optionBelongsToPollWithClient(
  client: PgClientQueryable,
  pollId: string,
  optionId: string,
): Promise<boolean> {
  const result = await client.query(
    `SELECT 1
     FROM poll_options
     WHERE poll_id = $1 AND id = $2`,
    [pollId, optionId],
  );
  return result.rows.length > 0;
}

async function insertVoteToken(
  client: PgClientQueryable,
  userId: string,
  pollId: string,
  votedAtMinute: Date,
  closesAt: Date,
): Promise<PollVoteTokenRow> {
  const expiresAt = new Date(closesAt.getTime() + 180 * 24 * 60 * 60 * 1000);
  const result = await client.query<PollVoteTokenRow>(
    `INSERT INTO poll_vote_tokens (
       user_id, poll_id, voted_at_minute, expires_at
     )
     VALUES ($1, $2, $3, $4)
     RETURNING id, user_id, poll_id, voted_at_minute, expires_at, created_at`,
    [userId, pollId, votedAtMinute, expiresAt],
  );
  return result.rows[0]!;
}

async function incrementVoteCounter(
  client: PgClientQueryable,
  pollId: string,
  optionId: string,
  shardId: number,
): Promise<PollOptionVoteCounterRow> {
  const result = await client.query<PollOptionVoteCounterRow>(
    `INSERT INTO poll_option_vote_counters (
       poll_id, option_id, shard_id, vote_count
     )
     VALUES ($1, $2, $3, 1)
     ON CONFLICT (poll_id, option_id, shard_id)
     DO UPDATE SET vote_count = poll_option_vote_counters.vote_count + 1
     RETURNING poll_id, option_id, shard_id, vote_count`,
    [pollId, optionId, shardId],
  );
  return result.rows[0]!;
}

async function incrementQualityFeedbackAggregate(
  db: Pool | PoolClient,
  pollId: string,
  feedbackTag: QualityFeedbackTag,
): Promise<QualityFeedbackAggregateRow> {
  const result = await db.query<QualityFeedbackAggregateRow>(
    `INSERT INTO poll_quality_feedback_aggregate (
       poll_id, feedback_tag, aggregate_count, updated_at
     )
     VALUES ($1, $2, 1, NOW())
     ON CONFLICT (poll_id, feedback_tag)
     DO UPDATE
       SET aggregate_count = poll_quality_feedback_aggregate.aggregate_count + 1,
           updated_at = NOW()
     RETURNING poll_id, feedback_tag, aggregate_count, updated_at`,
    [pollId, feedbackTag],
  );
  return result.rows[0]!;
}

async function recordQualityFeedback(
  pool: Pool,
  input: {
    pollId: string;
    userId: string;
    feedbackTag: QualityFeedbackTag;
    submittedAt: Date;
  },
): Promise<QualityFeedbackAggregateRow> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const vote = await client.query(
      `SELECT 1
         FROM poll_vote_tokens
        WHERE user_id = $1
          AND poll_id = $2
        LIMIT 1`,
      [input.userId, input.pollId],
    );
    if ((vote.rowCount ?? 0) === 0) {
      throw new QualityFeedbackNotVotedError();
    }
    await client.query(
      `INSERT INTO poll_quality_feedback_receipts (
         user_id, poll_id, submitted_at
       )
       VALUES ($1, $2, $3)`,
      [input.userId, input.pollId, input.submittedAt],
    );
    const aggregate = await incrementQualityFeedbackAggregate(
      client,
      input.pollId,
      input.feedbackTag,
    );
    await client.query('COMMIT');
    return aggregate;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function insertPollReportWithClient(
  client: PgClientQueryable,
  input: {
    pollId: string;
    reporterId: string;
    reasonCode: PollReportReasonCode;
    reasonText: string | null;
    createdAt: Date;
  },
): Promise<PollReportRow> {
  const result = await client.query<PollReportRow>(
    `INSERT INTO poll_reports (
       poll_id, reporter_id, reason_code, reason_text, created_at
     )
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, poll_id, reporter_id, reason_code, reason_text, created_at`,
    [
      input.pollId,
      input.reporterId,
      input.reasonCode,
      input.reasonText,
      input.createdAt,
    ],
  );
  return result.rows[0]!;
}

async function countReporterPollReportsSinceWithClient(
  client: PgClientQueryable,
  reporterId: string,
  since: Date,
): Promise<number> {
  const result = await client.query<{ report_count: string }>(
    `SELECT COUNT(*)::text AS report_count
     FROM poll_reports
     WHERE reporter_id = $1
       AND created_at >= $2`,
    [reporterId, since],
  );
  return Number(result.rows[0]?.report_count ?? 0);
}

async function countPollReportsForReasonWithClient(
  client: PgClientQueryable,
  pollId: string,
  reasonCode: PollReportReasonCode,
): Promise<number> {
  const result = await client.query<{ report_count: string }>(
    `SELECT COUNT(*)::text AS report_count
     FROM poll_reports
     WHERE poll_id = $1
       AND reason_code = $2`,
    [pollId, reasonCode],
  );
  return Number(result.rows[0]?.report_count ?? 0);
}

async function listJuryEligibleUserIdsWithClient(
  client: PgClientQueryable,
  pollId: string,
  creatorId: string,
): Promise<string[]> {
  const result = await client.query<{ id: string }>(
    `SELECT u.id
       FROM users u
      WHERE u.status = 'active'
        AND u.birth_year_month IS NOT NULL
        AND NULLIF(BTRIM(u.residential_region), '') IS NOT NULL
        AND u.id <> $2
        AND NOT EXISTS (
          SELECT 1 FROM poll_reports r
           WHERE r.poll_id = $1 AND r.reporter_id = u.id
        )
        AND NOT EXISTS (
          SELECT 1 FROM poll_vote_tokens t
           WHERE t.poll_id = $1 AND t.user_id = u.id
        )
        AND NOT EXISTS (
          SELECT 1
            FROM poll_jury_seats s
            INNER JOIN poll_jury_cases c ON c.id = s.case_id
           WHERE c.poll_id = $1 AND s.user_id = u.id
        )`,
    [pollId, creatorId],
  );
  return result.rows.map((row) => row.id);
}

export async function verifyJuryCandidatesWithClient(
  client: PgClientQueryable,
  pollId: string,
  creatorId: string,
  candidateIds: string[],
): Promise<string[]> {
  if (candidateIds.length === 0) {
    return [];
  }
  const result = await client.query<{ id: string }>(
    `SELECT u.id
       FROM users u
      WHERE u.id = ANY($1::uuid[])
        AND u.status = 'active'
        AND u.birth_year_month IS NOT NULL
        AND NULLIF(BTRIM(u.residential_region), '') IS NOT NULL
        AND u.id <> $2::uuid
        AND NOT EXISTS (
          SELECT 1 FROM poll_reports r
           WHERE r.poll_id = $3::uuid AND r.reporter_id = u.id
        )
        AND NOT EXISTS (
          SELECT 1 FROM poll_vote_tokens t
           WHERE t.poll_id = $3::uuid AND t.user_id = u.id
        )
        AND NOT EXISTS (
          SELECT 1
            FROM poll_jury_seats s
            INNER JOIN poll_jury_cases c ON c.id = s.case_id
           WHERE c.poll_id = $3::uuid AND s.user_id = u.id
        )
      ORDER BY u.id ASC
      FOR SHARE`,
    [candidateIds, creatorId, pollId],
  );
  return result.rows.map((row) => row.id);
}

function mapJuryCaseRow(row: {
  id: string;
  poll_id: string;
  reason_code: PollReportReasonCode;
  round: number;
  status: JuryCaseRow['status'];
  outcome: JuryCaseOutcome | null;
  opened_at: Date;
  completed_at: Date | null;
}): JuryCaseRow {
  return {
    id: row.id,
    poll_id: row.poll_id,
    reason_code: row.reason_code,
    round: row.round === 2 ? 2 : 1,
    status: row.status,
    outcome: row.outcome,
    opened_at: row.opened_at,
    completed_at: row.completed_at,
  };
}

async function findJuryCaseWithClient(
  client: PgClientQueryable,
  pollId: string,
  reasonCode: PollReportReasonCode,
  round: number,
): Promise<JuryCaseRow | null> {
  const result = await client.query<Parameters<typeof mapJuryCaseRow>[0]>(
    `SELECT id, poll_id, reason_code, round, status, outcome, opened_at, completed_at
       FROM poll_jury_cases
      WHERE poll_id = $1
        AND reason_code = $2
        AND round = $3`,
    [pollId, reasonCode, round],
  );
  const row = result.rows[0];
  return row ? mapJuryCaseRow(row) : null;
}

export async function createJuryCaseOnClient(
  client: PgClientQueryable,
  input: {
    pollId: string;
    reasonCode: PollReportReasonCode;
    round: number;
    openedAt: Date;
    seatUserIds: string[];
  },
): Promise<JuryCaseRow> {
  const uniqueSeatUserIds = Array.from(new Set(input.seatUserIds));
  if (uniqueSeatUserIds.length !== 7) {
    throw new JurySeatVerificationError('Jury case requires exactly 7 distinct candidate user IDs');
  }

  const result = await client.query<
    Parameters<typeof mapJuryCaseRow>[0] & { verified_candidate_count: number }
  >(
    `WITH verified_candidates AS (
       SELECT u.id
         FROM users u
        WHERE u.id = ANY($1::uuid[])
          AND u.status = 'active'
          AND u.birth_year_month IS NOT NULL
          AND NULLIF(BTRIM(u.residential_region), '') IS NOT NULL
          AND u.id <> (SELECT creator_id FROM polls WHERE id = $2::uuid)
          AND NOT EXISTS (
            SELECT 1 FROM poll_reports r
             WHERE r.poll_id = $2::uuid AND r.reporter_id = u.id
          )
          AND NOT EXISTS (
            SELECT 1 FROM poll_vote_tokens t
             WHERE t.poll_id = $2::uuid AND t.user_id = u.id
          )
          AND NOT EXISTS (
            SELECT 1
              FROM poll_jury_seats s
              INNER JOIN poll_jury_cases c ON c.id = s.case_id
             WHERE c.poll_id = $2::uuid AND s.user_id = u.id
          )
        ORDER BY u.id ASC
        FOR SHARE
     ),
     candidate_count AS (
       SELECT COUNT(*)::int AS cnt FROM verified_candidates
     ),
     inserted_case AS (
       INSERT INTO poll_jury_cases (
         poll_id, reason_code, round, status, opened_at
       )
       SELECT $2, $3, $4, 'open', $5
        WHERE (SELECT cnt FROM candidate_count) = 7
       ON CONFLICT (poll_id, reason_code, round) DO NOTHING
       RETURNING id, poll_id, reason_code, round, status, outcome, opened_at, completed_at
     ),
     inserted_seats AS (
       INSERT INTO poll_jury_seats (case_id, user_id, assigned_at)
       SELECT ic.id, vc.id, $5
         FROM inserted_case ic
        CROSS JOIN verified_candidates vc
       RETURNING case_id, user_id
     )
     SELECT ic.id, ic.poll_id, ic.reason_code, ic.round, ic.status, ic.outcome, ic.opened_at, ic.completed_at,
            (SELECT cnt FROM candidate_count) AS verified_candidate_count
       FROM inserted_case ic`,
    [input.seatUserIds, input.pollId, input.reasonCode, input.round, input.openedAt],
  );

  const row = result.rows[0];
  if (row) {
    return mapJuryCaseRow(row);
  }

  const existing = await findJuryCaseWithClient(client, input.pollId, input.reasonCode, input.round);
  if (existing) {
    return existing;
  }

  throw new JurySeatVerificationError('Jury candidate verification failed during seat creation');
}

async function createJuryCase(
  pool: Pool,
  input: {
    pollId: string;
    reasonCode: PollReportReasonCode;
    round: number;
    openedAt: Date;
    seatUserIds: string[];
  },
): Promise<JuryCaseRow> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const row = await createJuryCaseOnClient(client, input);
    await client.query('COMMIT');
    return row;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function listOpenJuryAssignmentsWithClient(
  client: PgClientQueryable,
  userId: string,
): Promise<UserOpenJuryAssignment[]> {
  const result = await client.query<{ poll_id: string; title: string; reason_code: PollReportReasonCode }>(
    `WITH ranked_cases AS (
       SELECT c.poll_id,
              p.title,
              c.reason_code,
              c.opened_at,
              c.id AS case_id,
              ROW_NUMBER() OVER (
                PARTITION BY c.poll_id
                ORDER BY c.opened_at ASC, c.id ASC
              ) AS rn
         FROM poll_jury_cases c
        INNER JOIN poll_jury_seats s ON s.case_id = c.id
        INNER JOIN polls p ON p.id = c.poll_id
        WHERE s.user_id = $1
          AND c.status = 'open'
          AND p.status IN ('active', 'closed')
          AND NOT EXISTS (
            SELECT 1 FROM poll_jury_judgments j
             WHERE j.case_id = c.id AND j.user_id = $1
          )
     )
     SELECT poll_id,
            title,
            reason_code
       FROM ranked_cases
      WHERE rn = 1
      ORDER BY opened_at ASC, case_id ASC`,
    [userId],
  );
  return result.rows.map((row) => ({
    poll_id: row.poll_id,
    title: row.title,
    reason_code: row.reason_code,
  }));
}

async function findOpenJuryAssignmentWithClient(
  client: PgClientQueryable,
  pollId: string,
  userId: string,
  includeSubmitted = false,
  forUpdate = false,
): Promise<JuryAssignment | null> {
  const lockClause = forUpdate ? ' FOR UPDATE OF c' : '';
  const result = await client.query<JuryAssignment>(
    `SELECT c.id AS case_id,
            c.poll_id,
            c.reason_code,
            c.round
       FROM poll_jury_cases c
       INNER JOIN poll_jury_seats s ON s.case_id = c.id
      WHERE c.poll_id = $1
        AND s.user_id = $2
        AND c.status = 'open'
        AND (
          $3::boolean
          OR NOT EXISTS (
            SELECT 1 FROM poll_jury_judgments j
             WHERE j.case_id = c.id AND j.user_id = $2
          )
        )
      ORDER BY c.opened_at ASC, c.id ASC
      LIMIT 1${lockClause}`,
    [pollId, userId, includeSubmitted],
  );
  const row = result.rows[0];
  if (!row) {
    return null;
  }
  return {
    case_id: row.case_id,
    poll_id: row.poll_id,
    reason_code: row.reason_code,
    round: row.round === 2 ? 2 : 1,
  };
}

async function insertJuryJudgmentWithClient(
  client: PgClientQueryable,
  input: {
    caseId: string;
    userId: string;
    judgment: JuryJudgment;
    submittedAt: Date;
  },
): Promise<void> {
  // Keep the active check locked through the judgment and any jury case updates.
  const result = await client.query(
    `INSERT INTO poll_jury_judgments (case_id, user_id, judgment, submitted_at)
     SELECT $1, id, $3, $4
       FROM users
      WHERE id = $2 AND status = 'active'
      FOR SHARE`,
    [input.caseId, input.userId, input.judgment, input.submittedAt],
  );
  if (result.rowCount === 0) {
    throw new PollForbiddenError('Active user is required');
  }
}

async function listJuryJudgmentsWithClient(
  client: PgClientQueryable,
  caseId: string,
): Promise<JuryJudgmentRow[]> {
  const result = await client.query<JuryJudgmentRow>(
    `SELECT case_id, user_id, judgment, submitted_at
       FROM poll_jury_judgments
      WHERE case_id = $1`,
    [caseId],
  );
  return result.rows;
}

export async function insertPublicGovernanceEventOnClient(
  client: PgClientQueryable,
  input: InsertPublicGovernanceEventInput,
): Promise<void> {
  await client.query(
    `INSERT INTO public_governance_events (
       poll_id, rule_code, action_code, is_emergency, occurred_at
     )
     VALUES ($1, $2, $3, $4, $5)`,
    [
      input.pollId,
      input.ruleCode,
      input.actionCode,
      input.isEmergency,
      input.occurredAt,
    ],
  );
}

export async function completeJuryCaseOnClient(
  client: PgClientQueryable,
  caseId: string,
  outcome: JuryCaseOutcome,
  completedAt: Date,
  governanceEvent?: InsertPublicGovernanceEventInput,
): Promise<boolean> {
  const updated = await client.query<{ id: string }>(
    `UPDATE poll_jury_cases
        SET status = 'completed',
            outcome = $2,
            completed_at = $3
      WHERE id = $1
        AND status = 'open'
    RETURNING id`,
    [caseId, outcome, completedAt],
  );
  if ((updated.rowCount ?? 0) === 0) {
    return false;
  }
  if (governanceEvent) {
    await insertPublicGovernanceEventOnClient(client, governanceEvent);
  }
  return true;
}

async function completeJuryCase(
  pool: Pool,
  caseId: string,
  outcome: JuryCaseOutcome,
  completedAt: Date,
  governanceEvent?: InsertPublicGovernanceEventInput,
): Promise<boolean> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const ok = await completeJuryCaseOnClient(client, caseId, outcome, completedAt, governanceEvent);
    await client.query('COMMIT');
    return ok;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function withGovernanceTransaction<T>(
  pool: Pool,
  pollId: string,
  operation: (txRepo: PollRepository) => Promise<T>,
  options?: { reporterId?: string },
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL lock_timeout = '2000ms'");
    await client.query("SET LOCAL statement_timeout = '3000ms'");
    if (options?.reporterId) {
      await client.query(
        "SELECT pg_advisory_xact_lock(hashtext('www_poll_report_quota'), hashtext($1::text))",
        [options.reporterId],
      );
    }
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtext('www_poll_jury'), hashtext($1::text))",
      [pollId],
    );
    const baseRepo = createPgPollRepository(pool);
    const txRepo = createPgGovernanceTxRepository(client, baseRepo);
    const result = await operation(txRepo);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {}
    throw err;
  } finally {
    client.release();
  }
}

export function createPgGovernanceTxRepository(
  client: PgClientQueryable,
  baseRepo: PollRepository,
): PollRepository {
  return {
    ...baseRepo,
    insertPollReport: (input) => insertPollReportWithClient(client, input),
    countReporterPollReportsSince: (reporterId, since) =>
      countReporterPollReportsSinceWithClient(client, reporterId, since),
    countPollReportsForReason: (pollId, reasonCode) =>
      countPollReportsForReasonWithClient(client, pollId, reasonCode),
    listJuryEligibleUserIds: (pollId, creatorId) =>
      listJuryEligibleUserIdsWithClient(client, pollId, creatorId),
    verifyJuryCandidates: (pollId, creatorId, candidateIds) =>
      verifyJuryCandidatesWithClient(client, pollId, creatorId, candidateIds),
    findJuryCase: (pollId, reasonCode, round) =>
      findJuryCaseWithClient(client, pollId, reasonCode, round),
    createJuryCase: (input) => createJuryCaseOnClient(client, input),
    findOpenJuryAssignment: (pollId, userId, includeSubmitted, forUpdate) =>
      findOpenJuryAssignmentWithClient(client, pollId, userId, includeSubmitted, forUpdate),
    listOpenJuryAssignments: (userId) => listOpenJuryAssignmentsWithClient(client, userId),
    insertJuryJudgment: (input) => insertJuryJudgmentWithClient(client, input),
    listJuryJudgments: (caseId) => listJuryJudgmentsWithClient(client, caseId),
    completeJuryCase: (caseId, outcome, completedAt, governanceEvent) =>
      completeJuryCaseOnClient(client, caseId, outcome, completedAt, governanceEvent),
    insertPublicGovernanceEvent: (input) => insertPublicGovernanceEventOnClient(client, input),
    withGovernanceTransaction: (_pollId, operation) =>
      operation(createPgGovernanceTxRepository(client, baseRepo)),
  };
}


async function listQualityFeedbackAggregatesByPollId(
  pool: Pool,
  pollId: string,
): Promise<QualityFeedbackAggregateRow[]> {
  const result = await pool.query<QualityFeedbackAggregateRow>(
    `SELECT poll_id, feedback_tag, aggregate_count, updated_at
     FROM poll_quality_feedback_aggregate
     WHERE poll_id = $1`,
    [pollId],
  );
  return result.rows;
}

async function listQualityFeedbackAggregatesByPollIds(
  pool: Pool,
  pollIds: string[],
): Promise<QualityFeedbackAggregateRow[]> {
  if (pollIds.length === 0) {
    return [];
  }
  const result = await pool.query<QualityFeedbackAggregateRow>(
    `SELECT poll_id, feedback_tag, aggregate_count, updated_at
     FROM poll_quality_feedback_aggregate
     WHERE poll_id = ANY($1::uuid[])`,
    [pollIds],
  );
  return result.rows;
}

async function findUserById(pool: Pool, userId: string): Promise<UserRow | null> {
  const result = await pool.query<UserRow>(
    `SELECT
       id, display_name, trust_level, status,
       birth_year_month, residential_region,
       created_at, updated_at
     FROM users WHERE id = $1`,
    [userId],
  );
  return result.rows[0] ?? null;
}

async function updateUserProfile(
  pool: Pool,
  userId: string,
  input: UpdateUserProfileInput,
): Promise<UserRow | null> {
  const birthDate = input.birth_year_month?.toISOString().slice(0, 10) ?? null;
  const result = await pool.query<UserRow>(
    `UPDATE users
     SET birth_year_month = $2,
         residential_region = $3,
         trust_level = CASE
           WHEN $2::date IS NOT NULL AND $3::text IS NOT NULL AND btrim($3) <> '' THEN 'official'
           ELSE 'low'
         END,
         updated_at = now()
     WHERE id = $1
     RETURNING
       id, display_name, trust_level, status,
       birth_year_month, residential_region,
       created_at, updated_at`,
    [userId, birthDate, input.residential_region],
  );
  return result.rows[0] ?? null;
}

async function anonymizeAndSuspendUser(
  pool: Pool,
  userId: string,
  now: Date,
): Promise<UserRow | null> {
  const result = await pool.query<UserRow>(
    `UPDATE users
     SET display_name = $2,
         birth_year_month = NULL,
         residential_region = NULL,
         trust_level = 'low',
         status = 'suspended',
         updated_at = $3
     WHERE id = $1
     RETURNING
       id, display_name, trust_level, status,
       birth_year_month, residential_region,
       created_at, updated_at`,
    [userId, ANONYMIZED_USER_DISPLAY_NAME, now],
  );
  return result.rows[0] ?? null;
}

async function ensureUser(
  pool: Pool,
  userId: string,
  displayName: string,
): Promise<UserRow> {
  const existing = await pool.query<UserRow>(
    `SELECT
       id, display_name, trust_level, status,
       birth_year_month, residential_region,
       created_at, updated_at
     FROM users WHERE id = $1`,
    [userId],
  );
  if (existing.rows[0]) {
    return existing.rows[0];
  }
  const inserted = await pool.query<UserRow>(
    `INSERT INTO users (id, display_name)
     VALUES ($1, $2)
      RETURNING
        id, display_name, trust_level, status,
        birth_year_month, residential_region,
        created_at, updated_at`,
    [userId, displayName],
  );
  return inserted.rows[0]!;
}

async function createRegisteredUser(
  pool: Pool,
  input: {
    userId: string;
    displayName: string;
    birthYearMonth: Date;
    residentialRegion: string;
  },
): Promise<UserRow | null> {
  const inserted = await pool.query<UserRow>(
    `INSERT INTO users (
       id,
       display_name,
       birth_year_month,
       residential_region,
       trust_level
     )
     VALUES ($1, $2, $3, $4, 'official')
     ON CONFLICT (id) DO NOTHING
     RETURNING
       id, display_name, trust_level, status,
       birth_year_month, residential_region,
       created_at, updated_at`,
    [
      input.userId,
      input.displayName,
      input.birthYearMonth.toISOString().slice(0, 10),
      input.residentialRegion,
    ],
  );
  return inserted.rows[0] ?? null;
}

async function createPollWithOptions(
  pool: Pool,
  input: CreatePollInput,
): Promise<PollRow> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const poll = await insertPoll(client, input);
    await insertOptions(client, poll.id, input.options);
    await client.query('COMMIT');
    return poll;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function insertPoll(
  client: PgClientQueryable,
  input: CreatePollInput,
): Promise<PollRow> {
  const status: PollStatus = input.publish ? 'active' : 'draft';
  const publishedAt = input.publish ? new Date() : null;
  const finalReviewDeclaredAt =
    input.publish && input.finalReviewDeclared === true ? publishedAt : null;
  const result = await client.query<PollRow>(
    `INSERT INTO polls (
       creator_id, title, description, category, status,
       eligible_rule_id, published_at, closes_at, final_review_declared_at
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING
       id, creator_id, title, description, category, status,
       public_lifecycle_state, eligible_rule_id, published_at, archived_at, closes_at,
       revealed_at, public_lock_ends_at, cancelled_at, unpublished_at, deleted_at,
       final_review_declared_at,
       created_at, updated_at`,
    [
      input.creatorId,
      input.title.trim(),
      input.description.trim(),
      input.category.trim(),
      status,
      input.eligibleRuleId,
      publishedAt,
      input.closesAt,
      finalReviewDeclaredAt,
    ],
  );
  return result.rows[0]!;
}

async function insertOptions(
  client: PgClientQueryable,
  pollId: string,
  options: string[],
): Promise<void> {
  for (let index = 0; index < options.length; index += 1) {
    await client.query(
      `INSERT INTO poll_options (poll_id, option_order, option_text)
       VALUES ($1, $2, $3)`,
      [pollId, index, options[index]!.trim()],
    );
  }
}

async function findPollById(pool: Pool, pollId: string): Promise<PollRow | null> {
  const result = await pool.query<PollRow>(
    `SELECT
       id, creator_id, title, description, category, status,
       public_lifecycle_state, eligible_rule_id, published_at, archived_at, closes_at,
       revealed_at, public_lock_ends_at, cancelled_at, unpublished_at, deleted_at,
       created_at, updated_at
     FROM polls
     WHERE id = $1`,
    [pollId],
  );
  return result.rows[0] ?? null;
}

async function listOptionsByPollId(
  pool: Pool,
  pollId: string,
): Promise<PollOptionRow[]> {
  const result = await pool.query<PollOptionRow>(
    `SELECT id, poll_id, option_order, option_text, created_at, updated_at
     FROM poll_options
     WHERE poll_id = $1
     ORDER BY option_order ASC`,
    [pollId],
  );
  return result.rows;
}

async function listVoteAggregatesByPollId(
  pool: Pool,
  pollId: string,
): Promise<PollOptionVoteAggregateRow[]> {
  const result = await pool.query<PollOptionVoteAggregateRow>(
    `SELECT
       options.id AS option_id,
       options.option_order,
       options.option_text,
       COALESCE(SUM(counters.vote_count), 0)::text AS vote_count
     FROM poll_options AS options
     LEFT JOIN poll_option_vote_counters AS counters
       ON counters.poll_id = options.poll_id
      AND counters.option_id = options.id
     WHERE options.poll_id = $1
     GROUP BY options.id, options.option_order, options.option_text
     ORDER BY options.option_order ASC`,
    [pollId],
  );
  return result.rows;
}

function feedSearchPattern(query: string): string {
  return `%${query.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_')}%`;
}

async function listPublicFeedPolls(
  pool: Pool,
  params: ListPublicFeedPollsParams,
): Promise<PublicFeedPollRow[]> {
  const feedOpenAt = new Date();
  const conditions = [
    "status = 'active'",
    "public_lifecycle_state = 'collecting'",
    'published_at IS NOT NULL',
    'archived_at IS NULL',
    'closes_at > $1',
  ];
  const values: unknown[] = [feedOpenAt];

  if (params.cursor) {
    values.push(params.cursor.publishedAt, params.cursor.pollId);
    conditions.push(
      `(published_at < $${values.length - 1} OR (published_at = $${values.length - 1} AND id > $${values.length}))`,
    );
  }

  if (params.query) {
    values.push(feedSearchPattern(params.query));
    conditions.push(
      `(title ILIKE $${values.length} ESCAPE '\\' OR description ILIKE $${values.length} ESCAPE '\\')`,
    );
  }

  if (params.category) {
    values.push(params.category);
    conditions.push(`lower(category) = $${values.length}`);
  }

  values.push(params.limit + 1);
  const result = await pool.query<PublicFeedPollRow>(
    `SELECT id, title, category, status, published_at
     FROM polls
     WHERE ${conditions.join(' AND ')}
     ORDER BY published_at DESC, id ASC
     LIMIT $${values.length}`,
    values,
  );
  return result.rows;
}

/**
 * Phase 303 — coarse page of polls eligible for the public home mixed feed:
 * collecting-feed-eligible polls OR publicly aggregate-readable (revealed /
 * locked / post_lock) polls, freshness-ordered with the same keyset cursor.
 * The service re-checks each visibility gate per poll before emitting an item.
 * Reuses the same column set as findPollById so the service can run the gates.
 */
async function listPublicHomeFeedPolls(
  pool: Pool,
  params: ListPublicFeedPollsParams,
): Promise<PollRow[]> {
  const feedOpenAt = new Date();
  const conditions = [
    'published_at IS NOT NULL',
    `(
      (status = 'active' AND public_lifecycle_state = 'collecting'
        AND archived_at IS NULL AND closes_at > $1)
      OR
      (status IN ('active', 'closed')
        AND public_lifecycle_state IN ('revealed', 'locked', 'post_lock'))
    )`,
  ];
  const values: unknown[] = [feedOpenAt];

  if (params.cursor) {
    values.push(params.cursor.publishedAt, params.cursor.pollId);
    conditions.push(
      `(published_at < $${values.length - 1} OR (published_at = $${values.length - 1} AND id > $${values.length}))`,
    );
  }

  if (params.query) {
    values.push(feedSearchPattern(params.query));
    conditions.push(
      `(title ILIKE $${values.length} ESCAPE '\\' OR description ILIKE $${values.length} ESCAPE '\\')`,
    );
  }

  if (params.category) {
    values.push(params.category);
    conditions.push(`lower(category) = $${values.length}`);
  }

  values.push(params.limit + 1);
  const result = await pool.query<PollRow>(
    `SELECT
       id, creator_id, title, description, category, status,
       public_lifecycle_state, eligible_rule_id, published_at, archived_at, closes_at,
       revealed_at, public_lock_ends_at, cancelled_at, unpublished_at, deleted_at,
       created_at, updated_at
     FROM polls
     WHERE ${conditions.join(' AND ')}
     ORDER BY published_at DESC, id ASC
     LIMIT $${values.length}`,
    values,
  );
  return result.rows;
}

async function listCreatorOwnedPolls(
  pool: Pool,
  creatorId: string,
  limit: number,
): Promise<CreatorOwnedPollRow[]> {
  const result = await pool.query<CreatorOwnedPollRow>(
    `SELECT
       id, title, category, public_lifecycle_state, closes_at,
       revealed_at, public_lock_ends_at, cancelled_at, unpublished_at, created_at
     FROM polls
     WHERE creator_id = $1
       AND status NOT IN ('deleted', 'suspended', 'correction_pending')
       AND archived_at IS NULL
     ORDER BY created_at DESC, id ASC
     LIMIT $2`,
    [creatorId, limit],
  );
  return result.rows;
}

async function listPublicLifecycleSchedulerCandidateIds(
  pool: Pool,
  limit: number,
): Promise<string[]> {
  const result = await pool.query<{ id: string }>(
    `SELECT id
     FROM polls
     WHERE status IN ('active', 'closed')
       AND (
         (
           public_lifecycle_state = 'revealed'
           AND (
             revealed_at IS NULL
             OR public_lock_ends_at IS NULL
             OR revealed_at <= NOW()
           )
         )
         OR (
           public_lifecycle_state = 'locked'
           AND (
             revealed_at IS NULL
             OR public_lock_ends_at IS NULL
             OR public_lock_ends_at <= NOW()
           )
         )
       )
     ORDER BY id ASC
     LIMIT $1`,
    [limit],
  );
  return result.rows.map((row) => row.id);
}

async function softDeletePoll(
  pool: Pool,
  pollId: string,
  creatorId: string,
): Promise<PollRow | null> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const poll = await findPollByIdWithClient(client, pollId, true);
    if (!poll || poll.creator_id !== creatorId || poll.status === 'deleted') {
      await client.query('COMMIT');
      return null;
    }
    assertCreatorDeleteAllowed(poll);
    const result = await client.query<PollRow>(
      `UPDATE polls
       SET status = 'deleted', deleted_at = NOW(), updated_at = NOW()
       WHERE id = $1
       RETURNING
         id, creator_id, title, description, category, status,
         public_lifecycle_state, eligible_rule_id, published_at, archived_at, closes_at,
         revealed_at, public_lock_ends_at, cancelled_at, unpublished_at, deleted_at,
         created_at, updated_at`,
      [pollId],
    );
    await client.query('COMMIT');
    return result.rows[0] ?? null;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function cancelPoll(
  pool: Pool,
  pollId: string,
  creatorId: string,
): Promise<PollRow> {
  return withLockedPoll(pool, pollId, async (client, poll) => {
    assertCreatorTransitionPoll(poll, creatorId);
    if (poll.public_lifecycle_state === 'cancelled') {
      throw new PollAlreadyCancelledError();
    }
    assertLifecycleState(poll, 'collecting');
    const nowResult = await client.query<{ now: Date }>(
      `SELECT clock_timestamp() AS now`,
    );
    const now = nowResult.rows[0]!.now;
    const publishedAt = poll.published_at;
    if (
      publishedAt === null ||
      publishedAt.getTime() > now.getTime() ||
      now.getTime() > publishedAt.getTime() + 10 * 60 * 1000
    ) {
      throw new PollLifecycleConflictError();
    }
    const vote = await client.query<{ has_official_vote: boolean }>(
      `SELECT EXISTS (
         SELECT 1
           FROM poll_vote_tokens
          WHERE poll_id = $1
       ) AS has_official_vote`,
      [pollId],
    );
    if (vote.rows[0]!.has_official_vote) {
      throw new PollLifecycleConflictError();
    }
    await client.query(
      `UPDATE polls
       SET public_lifecycle_state = 'cancelled',
           cancelled_at = NOW(),
           updated_at = NOW()
       WHERE id = $1`,
      [pollId],
    );
    return requirePollByIdWithClient(client, pollId);
  });
}

async function revealPoll(
  pool: Pool,
  pollId: string,
  creatorId?: string,
): Promise<PollRow> {
  return withLockedPoll(pool, pollId, async (client, poll) => {
    assertTransitionPoll(poll);
    if (creatorId !== undefined) {
      assertCreator(poll, creatorId);
    }
    assertLifecycleState(poll, 'collecting');
    const now = await getTransactionNow(client);
    if (poll.closes_at.getTime() > now.getTime()) {
      throw new PollValidationError('Poll cannot be revealed before closes_at');
    }
    await client.query(
      `UPDATE polls
       SET public_lifecycle_state = 'revealed',
           revealed_at = NOW(),
           public_lock_ends_at = NOW() + INTERVAL '5 days',
           updated_at = NOW()
       WHERE id = $1`,
      [pollId],
    );
    return requirePollByIdWithClient(client, pollId);
  });
}

async function advancePublicLifecycle(
  pool: Pool,
  pollId: string,
): Promise<PollRow> {
  return withLockedPoll(pool, pollId, async (client, poll) => {
    assertTransitionPoll(poll);
    let publicLifecycleState: PublicLifecycleState;
    if (poll.public_lifecycle_state === 'revealed') {
      assertLifecycleTimestampsPresent(poll);
      const now = await getTransactionNow(client);
      if (poll.revealed_at.getTime() > now.getTime()) {
        throw new PollLifecycleConflictError('Poll revealed_at has not been reached');
      }
      publicLifecycleState = 'locked';
    } else if (poll.public_lifecycle_state === 'locked') {
      assertLifecycleTimestampsPresent(poll);
      const now = await getTransactionNow(client);
      if (poll.public_lock_ends_at.getTime() > now.getTime()) {
        throw new PollLockedPeriodConflictError();
      }
      publicLifecycleState = 'post_lock';
    } else {
      throw new PollLifecycleConflictError();
    }
    await client.query(
      `UPDATE polls
       SET public_lifecycle_state = $2,
           updated_at = NOW()
       WHERE id = $1`,
      [pollId, publicLifecycleState],
    );
    return requirePollByIdWithClient(client, pollId);
  });
}

async function unpublishPoll(
  pool: Pool,
  pollId: string,
  creatorId: string,
): Promise<PollRow> {
  return withLockedPoll(pool, pollId, async (client, poll) => {
    assertCreatorTransitionPoll(poll, creatorId);
    if (poll.public_lifecycle_state === 'unpublished') {
      throw new PollAlreadyUnpublishedError();
    }
    assertLifecycleState(poll, 'post_lock');
    const now = await getTransactionNow(client);
    if (
      poll.public_lock_ends_at === null ||
      poll.public_lock_ends_at.getTime() > now.getTime()
    ) {
      throw new PollLockedPeriodConflictError();
    }
    await client.query(
      `UPDATE polls
       SET public_lifecycle_state = 'unpublished',
           unpublished_at = NOW(),
           updated_at = NOW()
       WHERE id = $1`,
      [pollId],
    );
    return requirePollByIdWithClient(client, pollId);
  });
}

async function withLockedPoll(
  pool: Pool,
  pollId: string,
  transition: (client: PoolClient, poll: PollRow) => Promise<PollRow>,
): Promise<PollRow> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const poll = await findPollByIdWithClient(client, pollId, true);
    const transitioned = await transition(client, poll ?? missingPoll());
    await client.query('COMMIT');
    return transitioned;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

function missingPoll(): never {
  throw new PollNotFoundError();
}

function assertTransitionPoll(poll: PollRow): void {
  if (isPublicHiddenPoll(poll)) {
    throw new PollNotFoundError();
  }
}

function assertCreatorTransitionPoll(poll: PollRow, creatorId: string): void {
  assertTransitionPoll(poll);
  assertCreator(poll, creatorId);
}

function assertCreator(poll: PollRow, creatorId: string): void {
  if (poll.creator_id !== creatorId) {
    throw new PollForbiddenError('Only the creator may change poll lifecycle');
  }
}

function assertLifecycleState(
  poll: PollRow,
  expected: PublicLifecycleState,
): void {
  if (poll.public_lifecycle_state !== expected) {
    throw new PollLifecycleConflictError();
  }
}

function assertCreatorDeleteAllowed(poll: PollRow): void {
  if (
    poll.public_lifecycle_state === 'revealed' ||
    poll.public_lifecycle_state === 'locked' ||
    poll.public_lifecycle_state === 'post_lock'
  ) {
    throw new PollLifecycleConflictError(
      'Creator delete is not allowed after aggregate results are public',
    );
  }
}

function assertLifecycleTimestampsPresent(
  poll: PollRow,
): asserts poll is PollRow & {
  revealed_at: Date;
  public_lock_ends_at: Date;
} {
  if (poll.revealed_at === null || poll.public_lock_ends_at === null) {
    throw new PollLifecycleConflictError('Poll lifecycle timestamps are incomplete');
  }
}

async function getTransactionNow(client: PoolClient): Promise<Date> {
  const result = await client.query<{ now: Date }>(`SELECT NOW() AS now`);
  return result.rows[0]!.now;
}

async function requirePollByIdWithClient(
  client: PgClientQueryable,
  pollId: string,
): Promise<PollRow> {
  return (await findPollByIdWithClient(client, pollId)) ?? missingPoll();
}

async function optionBelongsToPoll(
  pool: Pool,
  pollId: string,
  optionId: string,
): Promise<boolean> {
  const result = await pool.query(
    `SELECT 1
     FROM poll_options
     WHERE poll_id = $1 AND id = $2`,
    [pollId, optionId],
  );
  return result.rows.length > 0;
}

async function createReferenceAnswerToken(
  pool: Pool,
  userId: string,
  pollId: string,
  answeredAt: Date,
  _expiresAt: Date,
): Promise<PollReferenceAnswerTokenRow> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const poll = await findPollByIdWithClient(client, pollId, true);
    if (isPublicHiddenPoll(poll)) {
      throw new PollNotFoundError();
    }
    if (!poll || !isParticipationAllowed(poll)) {
      if (!poll) {
        throw new PollNotFoundError();
      }
      throw new PollValidationError(participationRejectionMessage(poll));
    }
    const result = await client.query<PollReferenceAnswerTokenRow>(
      `INSERT INTO poll_reference_answer_tokens (
         user_id, poll_id, answered_at, expires_at
       )
       VALUES ($1, $2, $3, $4)
       RETURNING id, user_id, poll_id, answered_at, expires_at, created_at`,
      [userId, pollId, answeredAt, poll.closes_at],
    );
    await client.query('COMMIT');
    return result.rows[0]!;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
