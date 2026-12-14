import { randomInt } from 'node:crypto';
import {
  OfficialVoteDuplicateError,
  PublishedPollImmutableError,
  PollForbiddenError,
  PollNotFoundError,
  PollReportDailyLimitError,
  PollReportDuplicateError,
  PollValidationError,
  JuryNotAssignedError,
  JuryJudgmentDuplicateError,
  JuryJudgmentInvalidError,
  QualityFeedbackDuplicateError,
  QualityFeedbackNotVotedError,
  ReferenceAnswerDuplicateError,
} from './errors.js';
import type { PollRepository } from './repository.js';
import {
  isJuryJudgment,
  maybeOpenJuryCase,
  pickSecureRandomIds,
  resolveJuryCaseIfComplete,
} from './jury.js';
import type {
  CreatePollInput,
  CreatePollResult,
  CurrentUserIdentity,
  CreatorOwnedPollListResult,
  CancelPollResult,
  DeletePollResult,
  AdvancePublicLifecycleResult,
  PollDetail,
  PollOptionVoteAggregateRow,
  PollRow,
  QualityBadge,
  QualityFeedbackAggregateRow,
  QualityFeedbackResult,
  QualityFeedbackTag,
  PollResultDisplay,
  PublicFeedQuery,
  PublicFeedResult,
  HomeFeedItem,
  HomeFeedResult,
  HomeFeedResultSummary,
  RevealPollResult,
  OfficialVoteResult,
  PollReportReasonCode,
  PollReportResult,
  JuryAssignmentResult,
  UserOpenJuryAssignment,
  JuryJudgment,
  JuryJudgmentResult,
  ReferenceAnswerResult,
  UnpublishPollResult,
  UpdateUserProfileInput,
  UserProfile,
  UserAccountExport,
  UserAccountDeletionResult,
} from './types.js';
import { POLL_REPORT_REASON_CODES } from './types.js';
import {
  decodeFeedCursor,
  encodeFeedCursor,
  parseFeedCategory,
  parseFeedLimit,
  parseFeedQuery,
} from './feed-cursor.js';
import {
  INVALID_REFERENCE_ANSWER_OPTION_MESSAGE,
  REFERENCE_ANSWER_LOW_TRUST_ONLY_MESSAGE,
} from './reference-answer-messages.js';
import { SHARD_COUNT } from './vote-config.js';
import { isLowTrustUser, isOfficialVoteUser } from './trust.js';
import {
  isParticipationAllowed,
  isPublicAggregateResultsReadable,
  isPublicDirectReadable,
  isPublicFeedEligible,
  isPublicHiddenPoll,
  isPublicResultsReadable,
  participationRejectionMessage,
} from './public-visibility.js';
import { deriveQualityBadge } from './quality-badge.js';
import { validateCreatePollInput } from './validation.js';

export type PollService = {
  createPoll(input: CreatePollInput, displayName: string): Promise<CreatePollResult>;
  createCreatorPoll(input: CreatePollInput): Promise<CreatePollResult>;
  getCreatorOwnedPolls(creatorId: string): Promise<CreatorOwnedPollListResult>;
  getPollById(pollId: string): Promise<PollDetail>;
  getPollResults(pollId: string): Promise<PollResultDisplay>;
  getPublicFeed(query?: PublicFeedQuery): Promise<PublicFeedResult>;
  getHomeFeed(query?: PublicFeedQuery): Promise<HomeFeedResult>;
  getCurrentUserIdentity(userId: string): Promise<CurrentUserIdentity>;
  getUserProfile(userId: string): Promise<UserProfile>;
  updateUserProfile(userId: string, input: UpdateUserProfileInput): Promise<UserProfile>;
  getUserAccountExport(userId: string): Promise<UserAccountExport>;
  deleteUserAccount(userId: string): Promise<UserAccountDeletionResult>;
  deletePoll(pollId: string, creatorId: string): Promise<DeletePollResult>;
  cancelPoll(pollId: string, creatorId: string): Promise<CancelPollResult>;
  closePoll(pollId: string, creatorId: string): Promise<RevealPollResult>;
  revealPoll(pollId: string): Promise<RevealPollResult>;
  advancePublicLifecycle(pollId: string): Promise<AdvancePublicLifecycleResult>;
  unpublishPoll(pollId: string, creatorId: string): Promise<UnpublishPollResult>;
  submitReferenceAnswer(
    pollId: string,
    userId: string,
    optionId: string,
  ): Promise<ReferenceAnswerResult>;
  castOfficialVote(
    pollId: string,
    userId: string,
    optionId: string,
  ): Promise<OfficialVoteResult>;
  castOfficialVoteByIndex(
    pollId: string,
    userId: string,
    optionIndex: number,
  ): Promise<OfficialVoteResult>;
  submitQualityFeedback(
    pollId: string,
    userId: string,
    feedbackTag: QualityFeedbackTag,
  ): Promise<QualityFeedbackResult>;
  submitPollReport(
    pollId: string,
    userId: string,
    reasonCode: PollReportReasonCode,
    reasonText: string | null,
  ): Promise<PollReportResult>;
  getJuryAssignment(pollId: string, userId: string): Promise<JuryAssignmentResult>;
  listJuryAssignments(userId: string): Promise<UserOpenJuryAssignment[]>;
  submitJuryJudgment(
    pollId: string,
    userId: string,
    judgment: JuryJudgment,
  ): Promise<JuryJudgmentResult>;
  assertCreatorCannotEditPublishedPoll(): never;
};

export const CREATOR_OWNED_POLL_LIST_LIMIT = 50;

const POLL_REPORT_DAILY_LIMIT = 5;
const POLL_REPORT_MIN_ACCOUNT_AGE_MS = 24 * 60 * 60 * 1000;
const POLL_REPORT_REASON_TEXT_MAX_LENGTH = 500;
const POLL_REPORT_REASON_CODE_SET = new Set<string>(POLL_REPORT_REASON_CODES);
const POLL_REPORT_INVALID_REASON_MESSAGE = '請選擇有效的檢舉理由。';
const POLL_REPORT_REASON_TEXT_TOO_LONG_MESSAGE = '補充說明最多 500 字。';
const POLL_REPORT_OFFICIAL_IDENTITY_MESSAGE = '需具備正式投票資格才能檢舉。';
const POLL_REPORT_ACCOUNT_AGE_MESSAGE = '帳號建立未滿 24 小時，暫不能檢舉。';
const POLL_REPORT_OWN_POLL_MESSAGE = '不能檢舉自己發起的問卷。';

export function createPollService(
  repository: PollRepository,
  options: {
    selectShardId?: () => number;
    now?: () => Date;
    pickSeatIds?: (ids: readonly string[], count: number) => string[];
  } = {},
): PollService {
  const selectShardId = options.selectShardId ?? (() => randomInt(0, SHARD_COUNT));
  const now = options.now ?? (() => new Date());
  const pickSeatIds = options.pickSeatIds ?? pickSecureRandomIds;
  return {
    async createPoll(input, displayName) {
      validatePollCreation(input);
      await repository.ensureUser(input.creatorId, displayName);
      const poll = await repository.createPollWithOptions(input);
      return {
        poll_id: poll.id,
        status: poll.status,
        created_at: poll.created_at.toISOString(),
      };
    },

    async getPollById(pollId) {
      const poll = await repository.findPollById(pollId);
      if (!poll || !isPublicDirectReadable(poll)) {
        throw new PollNotFoundError();
      }
      const [options, aggregates] = await Promise.all([
        repository.listOptionsByPollId(pollId),
        repository.listQualityFeedbackAggregatesByPollId(pollId),
      ]);
      return toPollDetail(poll, options, deriveQualityBadge(aggregates));
    },

    async getPollResults(pollId) {
      const poll = await repository.findPollById(pollId);
      if (!poll || !isPublicResultsReadable(poll)) {
        throw new PollNotFoundError();
      }
      const aggregates = await repository.listQualityFeedbackAggregatesByPollId(pollId);
      const qualityBadge = deriveQualityBadge(aggregates);
      if (!isPublicAggregateResultsReadable(poll)) {
        const options = await repository.listOptionsByPollId(pollId);
        return toPollResultShell(
          poll.id,
          poll.public_lifecycle_state,
          options,
          qualityBadge,
        );
      }
      const options = await repository.listVoteAggregatesByPollId(pollId);
      return toPollResultDisplay(
        pollId,
        poll.public_lifecycle_state,
        options,
        qualityBadge,
      );
    },

    async getPublicFeed(query = {}) {
      const limit = parseFeedLimit(query.limit);
      const cursor = query.cursor === undefined ? undefined : decodeFeedCursor(query.cursor);
      const searchQuery = parseFeedQuery(query.q);
      const category = parseFeedCategory(query.category);
      const rows = await repository.listPublicFeedPolls({ limit, cursor, query: searchQuery, category });
      const hasMore = rows.length > limit;
      const pageRows = hasMore ? rows.slice(0, limit) : rows;
      const lastRow = pageRows.at(-1);
      const pollIds = pageRows.map((poll) => poll.id);
      const aggregates = await repository.listQualityFeedbackAggregatesByPollIds(pollIds);
      const aggregatesByPollId = groupQualityFeedbackAggregatesByPollId(aggregates);
      return {
        polls: pageRows.map((poll) => ({
          poll_id: poll.id,
          title: poll.title,
          category: poll.category,
          status: poll.status,
          published_display: '最近發布',
          result_page_url: `/results/${poll.id}`,
          quality_badge: deriveQualityBadge(aggregatesByPollId.get(poll.id) ?? []),
        })),
        next_cursor:
          hasMore && lastRow
            ? encodeFeedCursor(lastRow.published_at, lastRow.id)
            : null,
      };
    },

    async getHomeFeed(query = {}) {
      const limit = parseFeedLimit(query.limit);
      const cursor =
        query.cursor === undefined ? undefined : decodeFeedCursor(query.cursor);
      const now = new Date();
      const searchQuery = parseFeedQuery(query.q);
      const category = parseFeedCategory(query.category);
      const rows = await repository.listPublicHomeFeedPolls({ limit, cursor, query: searchQuery, category });
      const hasMore = rows.length > limit;
      const pageRows = hasMore ? rows.slice(0, limit) : rows;
      const lastRow = pageRows.at(-1);
      const pollIds = pageRows.map((poll) => poll.id);
      const aggregates =
        await repository.listQualityFeedbackAggregatesByPollIds(pollIds);
      const aggregatesByPollId = groupQualityFeedbackAggregatesByPollId(aggregates);

      const items: HomeFeedItem[] = [];
      for (const poll of pageRows) {
        // Revealed branch: gated by the SAME rule the public results page uses.
        if (isPublicAggregateResultsReadable(poll)) {
          const options = await repository.listVoteAggregatesByPollId(poll.id);
          const resultSummary = toHomeRevealedResultSummary(options);
          // Omit revealed polls whose display-safe tier has no presentable
          // bucket yet (total < 30 → '收集中' tier). They stay reachable on
          // their results page; the home shows no misleading "result". (FU-303-01)
          if (resultSummary) {
            items.push({
              state: 'revealed',
              poll_id: poll.id,
              title: poll.title,
              category: poll.category,
              lifecycle_label: revealedLifecycleLabel(poll.public_lifecycle_state),
              published_display: '最近發布',
              result_page_url: `/results/${poll.id}`,
              result_summary: resultSummary,
              quality_badge: deriveQualityBadge(aggregatesByPollId.get(poll.id) ?? []),
            });
          }
          continue;
        }
        // Collecting branch: question-only card, no aggregate fields at all.
        if (isPublicFeedEligible(poll, now)) {
          items.push({
            state: 'collecting',
            poll_id: poll.id,
            title: poll.title,
            category: poll.category,
            lifecycle_label: '收集中',
            published_display: '最近發布',
            vote_page_url: `/vote/${poll.id}`,
          });
        }
        // Any other poll is dropped (fail closed).
      }

      return {
        items,
        next_cursor:
          hasMore && lastRow && lastRow.published_at
            ? encodeFeedCursor(lastRow.published_at, lastRow.id)
            : null,
      };
    },

    async getCurrentUserIdentity(userId) {
      const user = await repository.findUserById(userId);
      if (!user || user.status !== 'active') {
        throw new PollForbiddenError('Active user is required');
      }
      return toCurrentUserIdentity(user);
    },

    async getUserProfile(userId) {
      const user = await repository.findUserById(userId);
      if (!user || user.status !== 'active') {
        throw new PollForbiddenError('Active user is required');
      }
      return toUserProfile(user);
    },

    async updateUserProfile(userId, input) {
      const existing = await repository.findUserById(userId);
      if (!existing || existing.status !== 'active') {
        throw new PollForbiddenError('Active user is required');
      }
      const updated = await repository.updateUserProfile(userId, input);
      if (!updated) {
        throw new PollForbiddenError('Active user is required');
      }
      return toUserProfile(updated);
    },

    async getUserAccountExport(userId) {
      const user = await repository.findUserById(userId);
      if (!user || user.status !== 'active') {
        throw new PollForbiddenError('Active user is required');
      }
      return {
        user_id: user.id,
        display_name: user.display_name,
        trust_level: user.trust_level,
        status: user.status,
        created_at: user.created_at.toISOString(),
        updated_at: user.updated_at.toISOString(),
        profile: toUserProfile(user),
      };
    },

    async deleteUserAccount(userId) {
      // Idempotent: an already-anonymized suspended row re-anonymizes to the
      // same state so retries (e.g. after a session-revoke failure) succeed.
      const existing = await repository.findUserById(userId);
      if (!existing) {
        throw new PollForbiddenError('Active user is required');
      }
      const updated = await repository.anonymizeAndSuspendUser(userId, now());
      if (!updated) {
        throw new PollForbiddenError('Active user is required');
      }
      return { deleted: true, anonymized: true, user_id: userId };
    },

    async deletePoll(pollId, creatorId) {
      const existing = await repository.findPollById(pollId);
      if (!existing || existing.status === 'deleted') {
        throw new PollNotFoundError();
      }
      if (existing.creator_id !== creatorId) {
        throw new PollForbiddenError('Only the creator may delete this poll');
      }
      const deleted = await repository.softDeletePoll(pollId, creatorId);
      if (!deleted) {
        throw new PollNotFoundError();
      }
      return {
        poll_id: deleted.id,
        status: 'deleted',
        deleted_at: deleted.deleted_at!.toISOString(),
      };
    },

    async createCreatorPoll(input) {
      validatePollCreation(input);
      const creator = await repository.findUserById(input.creatorId);
      if (!creator || creator.status !== 'active') {
        throw new PollForbiddenError('Active creator is required');
      }
      const poll = await repository.createPollWithOptions(input);
      return {
        poll_id: poll.id,
        status: poll.status,
        created_at: poll.created_at.toISOString(),
      };
    },

    async getCreatorOwnedPolls(creatorId) {
      const rows = await repository.listCreatorOwnedPolls(
        creatorId,
        CREATOR_OWNED_POLL_LIST_LIMIT,
      );
      return {
        polls: rows.map((poll) => ({
          poll_id: poll.id,
          title: poll.title,
          category: poll.category,
          public_lifecycle_state: poll.public_lifecycle_state,
          closes_at: poll.closes_at.toISOString(),
          revealed_at: poll.revealed_at?.toISOString() ?? null,
          public_lock_ends_at: poll.public_lock_ends_at?.toISOString() ?? null,
          cancelled_at: poll.cancelled_at?.toISOString() ?? null,
          unpublished_at: poll.unpublished_at?.toISOString() ?? null,
        })),
      };
    },

    async cancelPoll(pollId, creatorId) {
      await repository.cancelPoll(pollId, creatorId);
      return {
        public_lifecycle_state: 'cancelled',
        message: '問卷已取消，不會產生公開結果。',
      };
    },

    async closePoll(pollId, creatorId) {
      return toRevealPollResult(await repository.revealPoll(pollId, creatorId));
    },

    async revealPoll(pollId) {
      return toRevealPollResult(await repository.revealPoll(pollId));
    },

    async advancePublicLifecycle(pollId) {
      const poll = await repository.advancePublicLifecycle(pollId);
      return {
        public_lifecycle_state: poll.public_lifecycle_state as 'locked' | 'post_lock',
        revealed_at: poll.revealed_at!.toISOString(),
        public_lock_ends_at: poll.public_lock_ends_at!.toISOString(),
      };
    },

    async unpublishPoll(pollId, creatorId) {
      await repository.unpublishPoll(pollId, creatorId);
      return {
        public_lifecycle_state: 'unpublished',
        user_message: '此問卷已結束公開鎖定期，並由發起者下架。',
      };
    },

    async submitReferenceAnswer(pollId, userId, optionId) {
      const user = await repository.findUserById(userId);
      if (!user || user.status !== 'active') {
        throw new PollForbiddenError('Active user is required');
      }
      if (!isLowTrustUser(user)) {
        throw new PollForbiddenError(REFERENCE_ANSWER_LOW_TRUST_ONLY_MESSAGE);
      }
      const poll = await repository.findPollById(pollId);
      if (!poll || isPublicHiddenPoll(poll)) {
        throw new PollNotFoundError();
      }
      if (!isParticipationAllowed(poll)) {
        throw new PollValidationError(participationRejectionMessage(poll));
      }
      if (!optionId || !(await repository.optionBelongsToPoll(pollId, optionId))) {
        throw new PollValidationError(INVALID_REFERENCE_ANSWER_OPTION_MESSAGE);
      }
      const answeredAt = truncateToMinute(new Date());
      try {
        await repository.createReferenceAnswerToken(
          userId,
          pollId,
          answeredAt,
          poll.closes_at,
        );
      } catch (err) {
        if (isUniqueViolation(err)) {
          throw new ReferenceAnswerDuplicateError();
        }
        throw err;
      }
      return { status: 'recorded', reference_answered: true };
    },

    async castOfficialVote(pollId, userId, optionId) {
      const votedAtMinute = truncateToMinute(new Date());
      try {
        await repository.castOfficialVote(
          userId,
          pollId,
          optionId,
          votedAtMinute,
          selectShardId,
        );
      } catch (err) {
        if (isUniqueViolation(err)) {
          throw new OfficialVoteDuplicateError();
        }
        throw err;
      }
      return { status: 'voted', voted: true };
    },

    async castOfficialVoteByIndex(pollId, userId, optionIndex) {
      const votedAtMinute = truncateToMinute(new Date());
      try {
        await repository.castOfficialVoteByIndex(
          userId,
          pollId,
          optionIndex,
          votedAtMinute,
          selectShardId,
        );
      } catch (err) {
        if (isUniqueViolation(err)) {
          throw new OfficialVoteDuplicateError();
        }
        throw err;
      }
      return { status: 'voted', voted: true };
    },

    async submitQualityFeedback(pollId, userId, feedbackTag) {
      const poll = await repository.findPollById(pollId);
      if (!poll) {
        throw new PollNotFoundError();
      }
      const user = await repository.findUserById(userId);
      if (!user || user.status !== 'active') {
        throw new PollForbiddenError('Active user is required');
      }
      try {
        await repository.recordQualityFeedback({
          pollId,
          userId,
          feedbackTag,
          submittedAt: now(),
        });
      } catch (err) {
        if (err instanceof QualityFeedbackNotVotedError) {
          throw err;
        }
        if (isUniqueViolation(err)) {
          throw new QualityFeedbackDuplicateError();
        }
        throw err;
      }
      return { ok: true };
    },

    async submitPollReport(pollId, userId, reasonCode, reasonText) {
      if (!POLL_REPORT_REASON_CODE_SET.has(reasonCode)) {
        throw new PollValidationError(POLL_REPORT_INVALID_REASON_MESSAGE);
      }
      if (reasonText !== null && reasonText.length > POLL_REPORT_REASON_TEXT_MAX_LENGTH) {
        throw new PollValidationError(POLL_REPORT_REASON_TEXT_TOO_LONG_MESSAGE);
      }

      const poll = await repository.findPollById(pollId);
      if (!poll || !isPublicDirectReadable(poll)) {
        throw new PollNotFoundError();
      }

      const user = await repository.findUserById(userId);
      if (!user || user.status !== 'active' || !isOfficialVoteUser(user)) {
        throw new PollForbiddenError(POLL_REPORT_OFFICIAL_IDENTITY_MESSAGE);
      }

      const currentTime = now();
      if (currentTime.getTime() - user.created_at.getTime() < POLL_REPORT_MIN_ACCOUNT_AGE_MS) {
        throw new PollForbiddenError(POLL_REPORT_ACCOUNT_AGE_MESSAGE);
      }
      if (poll.creator_id === userId) {
        throw new PollForbiddenError(POLL_REPORT_OWN_POLL_MESSAGE);
      }

      const executeInTx = async (txRepo: PollRepository): Promise<PollReportResult> => {
        const reportsToday = await txRepo.countReporterPollReportsSince(
          userId,
          utcDayStart(currentTime),
        );
        if (reportsToday >= POLL_REPORT_DAILY_LIMIT) {
          throw new PollReportDailyLimitError();
        }

        try {
          await txRepo.insertPollReport({
            pollId,
            reporterId: userId,
            reasonCode,
            reasonText,
            createdAt: currentTime,
          });
        } catch (err) {
          if (isUniqueViolation(err)) {
            throw new PollReportDuplicateError();
          }
          throw err;
        }
        await maybeOpenJuryCase(txRepo, poll, reasonCode, currentTime, pickSeatIds);
        return { reported: true };
      };

      if (repository.withGovernanceTransaction) {
        return repository.withGovernanceTransaction(pollId, executeInTx, { reporterId: userId });
      }
      return withLocalReporterQuotaMutex(userId, () =>
        withLocalPollGovernanceMutex(pollId, () => executeInTx(repository)),
      );
    },

    async getJuryAssignment(pollId, userId) {
      const poll = await repository.findPollById(pollId);
      if (!poll || !isPublicDirectReadable(poll)) {
        throw new PollNotFoundError();
      }
      const assignment = await repository.findOpenJuryAssignment(pollId, userId);
      if (!assignment) {
        return { assigned: false };
      }
      return {
        assigned: true,
        poll_id: assignment.poll_id,
        reason_code: assignment.reason_code,
      };
    },

    async listJuryAssignments(userId) {
      return repository.listOpenJuryAssignments(userId);
    },

    async submitJuryJudgment(pollId, userId, judgment) {
      if (!isJuryJudgment(judgment)) {
        throw new JuryJudgmentInvalidError();
      }
      const poll = await repository.findPollById(pollId);
      if (!poll || !isPublicDirectReadable(poll)) {
        throw new PollNotFoundError();
      }
      const executeInTx = async (txRepo: PollRepository): Promise<JuryJudgmentResult> => {
        const assignment = await txRepo.findOpenJuryAssignment(pollId, userId, true, true);
        if (!assignment) {
          throw new JuryNotAssignedError();
        }
        const submittedAt = now();
        try {
          await txRepo.insertJuryJudgment({
            caseId: assignment.case_id,
            userId,
            judgment,
            submittedAt,
          });
        } catch (err) {
          if (isUniqueViolation(err)) {
            throw new JuryJudgmentDuplicateError();
          }
          throw err;
        }
        await resolveJuryCaseIfComplete(
          txRepo,
          poll,
          assignment.case_id,
          assignment.reason_code,
          assignment.round,
          submittedAt,
          pickSeatIds,
        );
        return { recorded: true };
      };

      if (repository.withGovernanceTransaction) {
        return repository.withGovernanceTransaction(pollId, executeInTx);
      }
      return withLocalPollGovernanceMutex(pollId, () => executeInTx(repository));
    },

    assertCreatorCannotEditPublishedPoll(): never {
      throw new PublishedPollImmutableError();
    },
  };
}

function validatePollCreation(input: CreatePollInput): void {
  validateCreatePollInput({
    title: input.title,
    description: input.description,
    category: input.category,
    options: input.options,
    closesAt: input.closesAt,
    publish: input.publish,
  });
}

function toRevealPollResult(poll: PollRow): RevealPollResult {
  return {
    public_lifecycle_state: 'revealed',
    revealed_at: poll.revealed_at!.toISOString(),
    public_lock_ends_at: poll.public_lock_ends_at!.toISOString(),
  };
}

function truncateToMinute(value: Date): Date {
  value.setSeconds(0, 0);
  return value;
}

function toUserProfile(user: {
  birth_year_month: Date | null;
  residential_region: string | null;
}): UserProfile {
  return {
    birth_year_month: user.birth_year_month
      ? formatBirthYearMonth(user.birth_year_month)
      : null,
    residential_region: user.residential_region,
  };
}

function toCurrentUserIdentity(user: {
  id: string;
  display_name: string;
}): CurrentUserIdentity {
  return {
    user_id: user.id,
    display_name: user.display_name,
  };
}

function formatBirthYearMonth(value: Date): string {
  const year = value.getFullYear().toString().padStart(4, '0');
  const month = (value.getMonth() + 1).toString().padStart(2, '0');
  return `${year}-${month}`;
}

function isUniqueViolation(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    err.code === '23505'
  );
}

function utcDayStart(value: Date): Date {
  return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
}

function groupQualityFeedbackAggregatesByPollId(
  aggregates: QualityFeedbackAggregateRow[],
): Map<string, QualityFeedbackAggregateRow[]> {
  const grouped = new Map<string, QualityFeedbackAggregateRow[]>();
  for (const row of aggregates) {
    const existing = grouped.get(row.poll_id) ?? [];
    existing.push(row);
    grouped.set(row.poll_id, existing);
  }
  return grouped;
}

function toPollDetail(
  poll: {
    id: string;
    title: string;
    description: string;
    category: string;
    status: PollDetail['status'];
    public_lifecycle_state: PollDetail['public_lifecycle_state'];
    closes_at: Date;
    created_at: Date;
    published_at: Date | null;
  },
  options: Array<{ option_order: number; option_text: string }>,
  qualityBadge: QualityBadge,
): PollDetail {
  return {
    poll_id: poll.id,
    public_lifecycle_state: poll.public_lifecycle_state,
    title: poll.title,
    description: poll.description,
    category: poll.category,
    status: poll.status,
    closes_at: poll.closes_at.toISOString(),
    created_at: poll.created_at.toISOString(),
    published_at: poll.published_at?.toISOString() ?? null,
    options: options.map((option) => ({
      option_index: option.option_order,
      label: option.option_text,
    })),
    user_participation_state: null,
    quality_badge: qualityBadge,
  };
}

function toPollResultDisplay(
  pollId: string,
  lifecycleState: PollRow['public_lifecycle_state'],
  options: PollOptionVoteAggregateRow[],
  qualityBadge: QualityBadge,
): PollResultDisplay {
  const counts = options.map((option) => BigInt(option.vote_count));
  const total = counts.reduce((sum, count) => sum + count, 0n);
  const tier = getResultTier(total);
  return {
    poll_id: pollId,
    public_lifecycle_state: lifecycleState,
    display_mode: tier.displayMode,
    total_votes_display: tier.totalVotesDisplay,
    collecting: total < 30n,
    options: options.map((option, index) => ({
      option_index: option.option_order,
      display_label: option.option_text,
      display_percentage: formatPercentage(counts[index]!, total),
      display_count: formatCount(counts[index]!, total),
    })),
    updated_display: '最近更新',
    quality_badge: qualityBadge,
  };
}

/**
 * Phase 303 — build the display-safe home revealed result summary from the
 * SAME bucketed model the public results page uses. Returns `null` when the
 * tier is not yet presentable (total < 30), so the home omits the item rather
 * than showing a misleading result. Never exposes raw counts or option linkage.
 */
function toHomeRevealedResultSummary(
  options: PollOptionVoteAggregateRow[],
): HomeFeedResultSummary | null {
  const counts = options.map((option) => BigInt(option.vote_count));
  const total = counts.reduce((sum, count) => sum + count, 0n);
  const tier = getResultTier(total);
  let displayMode: HomeFeedResultSummary['display_mode'];
  let totalVotesDisplay: HomeFeedResultSummary['total_votes_display'];
  if (tier.displayMode === 'bucketed_percentage') {
    displayMode = 'bucketed_percentage';
    totalVotesDisplay = '30–99';
  } else if (tier.displayMode === 'rounded_with_bucketed_votes') {
    displayMode = 'rounded_with_bucketed_votes';
    totalVotesDisplay = '100–499';
  } else if (tier.displayMode === 'precise') {
    displayMode = 'precise';
    totalVotesDisplay = '500+';
  } else {
    return null;
  }

  const leadingIndex = findUniqueLeadingIndex(counts, total);
  let leadingOption: HomeFeedResultSummary['leading_option'] = null;
  if (leadingIndex !== null) {
    const displayPercentage = formatPercentage(counts[leadingIndex]!, total);
    if (displayPercentage !== null) {
      leadingOption = {
        display_label: options[leadingIndex]!.option_text,
        display_percentage: displayPercentage,
      };
    }
  }

  return {
    display_mode: displayMode,
    total_votes_display: totalVotesDisplay,
    leading_option: leadingOption,
  };
}

function revealedLifecycleLabel(
  lifecycleState: PollRow['public_lifecycle_state'],
): '已公開' | '公開鎖定期' | '鎖定期已結束' {
  if (lifecycleState === 'locked') {
    return '公開鎖定期';
  }
  if (lifecycleState === 'post_lock') {
    return '鎖定期已結束';
  }
  return '已公開';
}

function toPollResultShell(
  pollId: string,
  lifecycleState: PollRow['public_lifecycle_state'],
  options: Array<{ option_order: number; option_text: string }>,
  qualityBadge: QualityBadge,
): PollResultDisplay {
  const collecting = lifecycleState === 'collecting';
  return {
    poll_id: pollId,
    public_lifecycle_state: lifecycleState,
    display_mode: collecting ? 'collecting' : 'unavailable',
    total_votes_display: collecting ? '收集中' : '結果不可用',
    collecting,
    options: options.map((option) => ({
      option_index: option.option_order,
      display_label: option.option_text,
      display_percentage: null,
      display_count: null,
    })),
    updated_display: '最近更新',
    quality_badge: qualityBadge,
    ...(collecting ? {} : { user_message: unavailableResultMessage(lifecycleState) }),
  };
}

function unavailableResultMessage(
  lifecycleState: PollRow['public_lifecycle_state'],
): string {
  if (lifecycleState === 'cancelled') {
    return '問卷已取消，不會產生公開結果。';
  }
  if (lifecycleState === 'unpublished') {
    return '此問卷已結束公開鎖定期，並由發起者下架。';
  }
  return '此問卷目前沒有可公開顯示的結果。';
}

function getResultTier(total: bigint): {
  displayMode: PollResultDisplay['display_mode'];
  totalVotesDisplay: PollResultDisplay['total_votes_display'];
} {
  if (total < 30n) {
    return { displayMode: 'collecting', totalVotesDisplay: '收集中' };
  }
  if (total < 100n) {
    return { displayMode: 'bucketed_percentage', totalVotesDisplay: '30–99' };
  }
  if (total < 500n) {
    return {
      displayMode: 'rounded_with_bucketed_votes',
      totalVotesDisplay: '100–499',
    };
  }
  return { displayMode: 'precise', totalVotesDisplay: '500+' };
}

/**
 * Numeric percentage step shared by result text and the home leader.
 * 30–99: 10-point floor. 100–499: rounded whole percent. 500+: tenths.
 * Home leadership compares this step, never the formatted string or raw count.
 */
function percentageStep(count: bigint, total: bigint): bigint | null {
  if (total < 30n) {
    return null;
  }
  if (total < 100n) {
    return (count * 100n / total / 10n) * 10n;
  }
  if (total < 500n) {
    return (count * 100n + total / 2n) / total;
  }
  return (count * 1_000n + total / 2n) / total;
}

function formatPercentage(count: bigint, total: bigint): string | null {
  const step = percentageStep(count, total);
  if (step === null) {
    return null;
  }
  if (total < 100n) {
    const upper = step + 10n > 100n ? 100n : step + 10n;
    return step === upper ? '約 100%' : `約 ${step}–${upper}%`;
  }
  if (total < 500n) {
    return `約 ${step}%`;
  }
  return `${step / 10n}.${step % 10n}%`;
}

function findUniqueLeadingIndex(counts: bigint[], total: bigint): number | null {
  let bestIndex: number | null = null;
  let bestStep: bigint | null = null;
  let unique = false;
  counts.forEach((count, index) => {
    const step = percentageStep(count, total);
    if (step === null) {
      return;
    }
    if (bestStep === null || bestIndex === null) {
      bestStep = step;
      bestIndex = index;
      unique = true;
      return;
    }
    if (step > bestStep) {
      bestStep = step;
      bestIndex = index;
      unique = true;
      return;
    }
    if (step === bestStep) {
      unique = false;
    }
  });
  return unique ? bestIndex : null;
}

function formatCount(count: bigint, total: bigint): string | null {
  if (total < 100n) {
    return null;
  }
  if (total < 500n) {
    const lower = (count / 50n) * 50n;
    const upper = lower + 50n;
    return `約 ${lower}–${upper} 票`;
  }
  return `約 ${((count + 5n) / 10n) * 10n} 票`;
}

const localReporterQuotaMutexes = new Map<string, Promise<void>>();

async function withLocalReporterQuotaMutex<T>(
  reporterId: string,
  operation: () => Promise<T>,
): Promise<T> {
  const previous = localReporterQuotaMutexes.get(reporterId) ?? Promise.resolve();
  let release: () => void = () => {};
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  localReporterQuotaMutexes.set(reporterId, previous.then(() => current, () => current));
  await previous;
  try {
    return await operation();
  } finally {
    release();
  }
}

const localPollGovernanceMutexes = new Map<string, Promise<void>>();

async function withLocalPollGovernanceMutex<T>(
  pollId: string,
  operation: () => Promise<T>,
): Promise<T> {
  const previous = localPollGovernanceMutexes.get(pollId) ?? Promise.resolve();
  let release: () => void = () => {};
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  localPollGovernanceMutexes.set(pollId, previous.then(() => current, () => current));
  await previous;
  try {
    return await operation();
  } finally {
    release();
  }
}
