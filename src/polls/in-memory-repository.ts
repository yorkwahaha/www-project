import type { PollRepository } from './repository.js';
import type {
  CreatePollInput,
  PollOptionRow,
  PollOptionVoteCounterRow,
  PollEligibilityRuleRow,
  QualityFeedbackAggregateRow,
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
  PollStatus,
  ListPublicFeedPollsParams,
  PollVoteTokenRow,
  UserRow,
} from './types.js';
import { ANONYMIZED_USER_DISPLAY_NAME } from './types.js';
import type { TrustLevel } from './trust.js';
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
  INVALID_OFFICIAL_VOTE_OPTION_MESSAGE,
  OFFICIAL_VOTE_ELIGIBILITY_MESSAGE,
} from './official-vote-messages.js';
import { isProfileEligibleForOfficialVote } from './profile-eligibility.js';
import {
  isParticipationAllowed,
  isPublicFeedEligible,
  isPublicHiddenPoll,
  isPublicHomeFeedEligible,
  participationRejectionMessage,
} from './public-visibility.js';
import { derivedTrustLevel, isOfficialVoteUser } from './trust.js';

const TEST_OFFICIAL_BIRTH_YEAR_MONTH = new Date('1990-01-01T00:00:00.000Z');
const TEST_OFFICIAL_RESIDENTIAL_REGION = 'TW-TPE';

/** In-memory repository for unit tests (no PostgreSQL required). */
export type InMemoryPollRepository = PollRepository & {
  readonly polls: Map<string, PollRow>;
  readonly options: Map<string, PollOptionRow[]>;
  readonly referenceAnswerTokens: Map<string, PollReferenceAnswerTokenRow>;
  readonly eligibilityRules: Map<string, PollEligibilityRuleRow>;
  readonly qualityFeedbackAggregates: Map<string, QualityFeedbackAggregateRow>;
  readonly qualityFeedbackReceipts: Map<string, { user_id: string; poll_id: string; submitted_at: Date }>;
  readonly pollReports: Map<string, PollReportRow>;
  readonly voteTokens: Map<string, PollVoteTokenRow>;
  readonly voteCounters: Map<string, PollOptionVoteCounterRow>;
  readonly juryCases: Map<string, JuryCaseRow>;
  readonly jurySeats: Map<string, { case_id: string; user_id: string; assigned_at: Date }>;
  readonly juryJudgments: Map<string, JuryJudgmentRow>;
  readonly publicGovernanceEvents: InsertPublicGovernanceEventInput[];
  setUserTrustLevel(userId: string, trustLevel: TrustLevel): void;
  setUserProfile(
    userId: string,
    profile: Pick<UserRow, 'birth_year_month' | 'residential_region'>,
  ): void;
  setUserCreatedAt(userId: string, createdAt: Date): void;
  setPollEligibilityRule(rule: PollEligibilityRuleRow): void;
  failNextVoteTokenInsert(): void;
  failNextVoteCounterIncrement(): void;
};

export function createInMemoryPollRepository(): InMemoryPollRepository {
  const users = new Map<string, UserRow>();
  const polls = new Map<string, PollRow>();
  const options = new Map<string, PollOptionRow[]>();
  const referenceAnswerTokens = new Map<string, PollReferenceAnswerTokenRow>();
  const eligibilityRules = new Map<string, PollEligibilityRuleRow>();
  const qualityFeedbackAggregates = new Map<string, QualityFeedbackAggregateRow>();
  const qualityFeedbackReceipts = new Map<
    string,
    { user_id: string; poll_id: string; submitted_at: Date }
  >();
  const pollReports = new Map<string, PollReportRow>();
  const voteTokens = new Map<string, PollVoteTokenRow>();
  const voteCounters = new Map<string, PollOptionVoteCounterRow>();
  const juryCases = new Map<string, JuryCaseRow>();
  const jurySeats = new Map<string, { case_id: string; user_id: string; assigned_at: Date }>();
  const juryJudgments = new Map<string, JuryJudgmentRow>();
  const publicGovernanceEvents: InsertPublicGovernanceEventInput[] = [];
  let failVoteTokenInsert = false;
  let failVoteCounterIncrement = false;
  const pollGovernanceLocks = new Map<string, Promise<void>>();
  const reporterQuotaLocks = new Map<string, Promise<void>>();

  async function withReporterQuotaLock<T>(reporterId: string, fn: () => Promise<T>): Promise<T> {
    const previous = reporterQuotaLocks.get(reporterId) ?? Promise.resolve();
    let releaseLock: () => void = () => {};
    const lockPromise = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });
    reporterQuotaLocks.set(reporterId, previous.then(() => lockPromise, () => lockPromise));
    await previous;
    try {
      return await fn();
    } finally {
      releaseLock();
    }
  }

  async function withPollGovernanceLock<T>(pollId: string, fn: () => Promise<T>): Promise<T> {
    const previous = pollGovernanceLocks.get(pollId) ?? Promise.resolve();
    let releaseLock: () => void = () => {};
    const lockPromise = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });
    pollGovernanceLocks.set(pollId, previous.then(() => lockPromise, () => lockPromise));
    await previous;
    try {
      return await fn();
    } finally {
      releaseLock();
    }
  }

  const repo: InMemoryPollRepository = {
    polls,
    options,
    referenceAnswerTokens,
    eligibilityRules,
    qualityFeedbackAggregates,
    qualityFeedbackReceipts,
    pollReports,
    voteTokens,
    voteCounters,
    juryCases,
    jurySeats,
    juryJudgments,
    publicGovernanceEvents,

    setUserTrustLevel(userId, trustLevel) {
      const user = users.get(userId);
      if (!user) {
        return;
      }
      if (trustLevel === 'official') {
        user.birth_year_month ??= TEST_OFFICIAL_BIRTH_YEAR_MONTH;
        user.residential_region ??= TEST_OFFICIAL_RESIDENTIAL_REGION;
      } else {
        user.birth_year_month = null;
        user.residential_region = null;
      }
      user.trust_level = derivedTrustLevel(user);
    },

    setUserProfile(userId, profile) {
      const user = users.get(userId);
      if (!user) {
        return;
      }
      user.birth_year_month = profile.birth_year_month;
      user.residential_region = profile.residential_region;
      user.trust_level = derivedTrustLevel(user);
    },

    setUserCreatedAt(userId, createdAt) {
      const user = users.get(userId);
      if (!user) {
        return;
      }
      user.created_at = createdAt;
    },

    setPollEligibilityRule(rule) {
      eligibilityRules.set(rule.poll_id, rule);
    },

    failNextVoteTokenInsert() {
      failVoteTokenInsert = true;
    },

    failNextVoteCounterIncrement() {
      failVoteCounterIncrement = true;
    },

    async ensureUser(userId, displayName) {
      const existing = users.get(userId);
      if (existing) {
        return existing;
      }
      const now = new Date();
      const user: UserRow = {
        id: userId,
        display_name: displayName,
        trust_level: 'low',
        status: 'active',
        birth_year_month: null,
        residential_region: null,
        created_at: now,
        updated_at: now,
      };
      users.set(userId, user);
      return user;
    },

    async createRegisteredUser(input) {
      if (users.has(input.userId)) {
        return null;
      }
      const now = new Date();
      const user: UserRow = {
        id: input.userId,
        display_name: input.displayName,
        trust_level: derivedTrustLevel({
          birth_year_month: input.birthYearMonth,
          residential_region: input.residentialRegion,
        }),
        status: 'active',
        birth_year_month: input.birthYearMonth,
        residential_region: input.residentialRegion,
        created_at: now,
        updated_at: now,
      };
      users.set(input.userId, user);
      return user;
    },

    async updateUserProfile(userId, input) {
      const user = users.get(userId);
      if (!user) {
        return null;
      }
      user.birth_year_month = input.birth_year_month;
      user.residential_region = input.residential_region;
      user.trust_level = derivedTrustLevel(user);
      user.updated_at = new Date();
      return user;
    },

    async anonymizeAndSuspendUser(userId, now) {
      const user = users.get(userId);
      if (!user) {
        return null;
      }
      user.display_name = ANONYMIZED_USER_DISPLAY_NAME;
      user.birth_year_month = null;
      user.residential_region = null;
      user.trust_level = 'low';
      user.status = 'suspended';
      user.updated_at = now;
      return user;
    },

    async createPollWithOptions(input) {
      const now = new Date();
      const status: PollStatus = input.publish ? 'active' : 'draft';
      const poll: PollRow = {
        id: crypto.randomUUID(),
        creator_id: input.creatorId,
        title: input.title.trim(),
        description: input.description.trim(),
        category: input.category.trim(),
        status,
        public_lifecycle_state: input.publish ? 'collecting' : 'draft',
        eligible_rule_id: input.eligibleRuleId,
        published_at: input.publish ? now : null,
        archived_at: null,
        closes_at: input.closesAt,
        revealed_at: null,
        public_lock_ends_at: null,
        cancelled_at: null,
        unpublished_at: null,
        deleted_at: null,
        final_review_declared_at:
          input.publish && input.finalReviewDeclared === true ? now : null,
        created_at: now,
        updated_at: now,
      };
      polls.set(poll.id, poll);
      const pollOptions: PollOptionRow[] = input.options.map((text, order) => ({
        id: crypto.randomUUID(),
        poll_id: poll.id,
        option_order: order,
        option_text: text.trim(),
        created_at: now,
        updated_at: now,
      }));
      options.set(poll.id, pollOptions);
      return poll;
    },

    async findUserById(userId) {
      return users.get(userId) ?? null;
    },

    async findPollById(pollId) {
      return polls.get(pollId) ?? null;
    },

    async listOptionsByPollId(pollId) {
      return [...(options.get(pollId) ?? [])].sort(
        (a, b) => a.option_order - b.option_order,
      );
    },

    async listVoteAggregatesByPollId(pollId) {
      return (options.get(pollId) ?? [])
        .map((option) => ({
          option_id: option.id,
          option_order: option.option_order,
          option_text: option.option_text,
          vote_count: [...voteCounters.values()]
            .filter((counter) => (
              counter.poll_id === pollId && counter.option_id === option.id
            ))
            .reduce((total, counter) => total + counter.vote_count, 0)
            .toString(),
        }))
        .sort((a, b) => a.option_order - b.option_order);
    },

    async listQualityFeedbackAggregatesByPollId(pollId) {
      return [...qualityFeedbackAggregates.values()].filter(
        (row) => row.poll_id === pollId,
      );
    },

    async listQualityFeedbackAggregatesByPollIds(pollIds) {
      const pollIdSet = new Set(pollIds);
      return [...qualityFeedbackAggregates.values()].filter((row) =>
        pollIdSet.has(row.poll_id),
      );
    },

    async listPublicFeedPolls(params: ListPublicFeedPollsParams) {
      return [...polls.values()]
        .filter((poll) => isPublicFeedEligible(poll))
        .filter((poll) => matchesFeedQuery(poll, params.query))
        .filter((poll) => matchesFeedCategory(poll, params.category))
        .filter((poll) => (
          !params.cursor || isPublicFeedRowAfterCursor(poll, params.cursor)
        ))
        .sort((a, b) => (
          b.published_at!.getTime() - a.published_at!.getTime() ||
          a.id.localeCompare(b.id)
        ))
        .slice(0, params.limit + 1)
        .map((poll) => ({
          id: poll.id,
          title: poll.title,
          category: poll.category,
          status: 'active' as const,
          published_at: poll.published_at!,
        }));
    },

    async listPublicHomeFeedPolls(params: ListPublicFeedPollsParams) {
      return [...polls.values()]
        .filter((poll) => isPublicHomeFeedEligible(poll))
        .filter((poll) => matchesFeedQuery(poll, params.query))
        .filter((poll) => matchesFeedCategory(poll, params.category))
        .filter((poll) => (
          !params.cursor || isPublicFeedRowAfterCursor(poll, params.cursor)
        ))
        .sort((a, b) => (
          b.published_at!.getTime() - a.published_at!.getTime() ||
          a.id.localeCompare(b.id)
        ))
        .slice(0, params.limit + 1);
    },

    async listCreatorOwnedPolls(creatorId, limit) {
      return [...polls.values()]
        .filter((poll) => (
          poll.creator_id === creatorId &&
          poll.status !== 'deleted' &&
          poll.status !== 'suspended' &&
          poll.status !== 'correction_pending' &&
          poll.archived_at === null
        ))
        .sort((a, b) => (
          b.created_at.getTime() - a.created_at.getTime() ||
          a.id.localeCompare(b.id)
        ))
        .slice(0, limit)
        .map((poll) => ({
          id: poll.id,
          title: poll.title,
          category: poll.category,
          public_lifecycle_state: poll.public_lifecycle_state,
          closes_at: poll.closes_at,
          revealed_at: poll.revealed_at,
          public_lock_ends_at: poll.public_lock_ends_at,
          cancelled_at: poll.cancelled_at,
          unpublished_at: poll.unpublished_at,
          created_at: poll.created_at,
        }));
    },

    async listPublicLifecycleSchedulerCandidateIds(limit) {
      const now = Date.now();
      return [...polls.values()]
        .filter((poll) => (
          poll.status === 'active' || poll.status === 'closed'
        ))
        .filter((poll) => (
          (
            poll.public_lifecycle_state === 'revealed' &&
            (
              poll.revealed_at === null ||
              poll.public_lock_ends_at === null ||
              poll.revealed_at.getTime() <= now
            )
          ) ||
          (
            poll.public_lifecycle_state === 'locked' &&
            (
              poll.revealed_at === null ||
              poll.public_lock_ends_at === null ||
              poll.public_lock_ends_at.getTime() <= now
            )
          )
        ))
        .sort((a, b) => a.id.localeCompare(b.id))
        .slice(0, limit)
        .map((poll) => poll.id);
    },

    async softDeletePoll(pollId, creatorId) {
      const poll = polls.get(pollId);
      if (!poll || poll.creator_id !== creatorId || poll.status === 'deleted') {
        return null;
      }
      assertCreatorDeleteAllowed(poll);
      const deleted: PollRow = {
        ...poll,
        status: 'deleted',
        deleted_at: new Date(),
        updated_at: new Date(),
      };
      polls.set(pollId, deleted);
      return deleted;
    },

    async optionBelongsToPoll(pollId, optionId) {
      return (options.get(pollId) ?? []).some((option) => option.id === optionId);
    },

    async cancelPoll(pollId, creatorId) {
      const poll = requireCreatorTransitionPoll(polls, pollId, creatorId);
      if (poll.public_lifecycle_state === 'cancelled') {
        throw new PollAlreadyCancelledError();
      }
      assertLifecycleState(poll, 'collecting');
      const now = new Date();
      const publishedAt = poll.published_at;
      if (
        publishedAt === null ||
        publishedAt.getTime() > now.getTime() ||
        now.getTime() > publishedAt.getTime() + 10 * 60 * 1000
      ) {
        throw new PollLifecycleConflictError();
      }
      for (const token of voteTokens.values()) {
        if (token.poll_id === pollId) {
          throw new PollLifecycleConflictError();
        }
      }
      return updatePoll(polls, poll, {
        public_lifecycle_state: 'cancelled',
        cancelled_at: new Date(),
      });
    },

    async revealPoll(pollId, creatorId) {
      const poll = requireTransitionPoll(polls, pollId);
      if (creatorId !== undefined) {
        assertCreator(poll, creatorId);
      }
      assertLifecycleState(poll, 'collecting');
      const now = new Date();
      if (poll.closes_at.getTime() > now.getTime()) {
        throw new PollValidationError('Poll cannot be revealed before closes_at');
      }
      return updatePoll(polls, poll, {
        public_lifecycle_state: 'revealed',
        revealed_at: now,
        public_lock_ends_at: new Date(now.getTime() + 5 * 24 * 60 * 60 * 1000),
      });
    },

    async advancePublicLifecycle(pollId) {
      const poll = requireTransitionPoll(polls, pollId);
      if (poll.public_lifecycle_state === 'revealed') {
        assertLifecycleTimestampsPresent(poll);
        if (poll.revealed_at.getTime() > Date.now()) {
          throw new PollLifecycleConflictError('Poll revealed_at has not been reached');
        }
        return updatePoll(polls, poll, { public_lifecycle_state: 'locked' });
      }
      if (poll.public_lifecycle_state === 'locked') {
        assertLifecycleTimestampsPresent(poll);
        if (poll.public_lock_ends_at.getTime() > Date.now()) {
          throw new PollLockedPeriodConflictError();
        }
        return updatePoll(polls, poll, { public_lifecycle_state: 'post_lock' });
      }
      throw new PollLifecycleConflictError();
    },

    async unpublishPoll(pollId, creatorId) {
      const poll = requireCreatorTransitionPoll(polls, pollId, creatorId);
      if (poll.public_lifecycle_state === 'unpublished') {
        throw new PollAlreadyUnpublishedError();
      }
      assertLifecycleState(poll, 'post_lock');
      const now = new Date();
      if (
        poll.public_lock_ends_at === null ||
        poll.public_lock_ends_at.getTime() > now.getTime()
      ) {
        throw new PollLockedPeriodConflictError();
      }
      return updatePoll(polls, poll, {
        public_lifecycle_state: 'unpublished',
        unpublished_at: now,
      });
    },

    async createReferenceAnswerToken(userId, pollId, answeredAt, expiresAt) {
      const key = `${userId}:${pollId}`;
      if (referenceAnswerTokens.has(key)) {
        const error = new Error('duplicate reference answer token') as Error & {
          code: string;
        };
        error.code = '23505';
        throw error;
      }
      const token: PollReferenceAnswerTokenRow = {
        id: crypto.randomUUID(),
        user_id: userId,
        poll_id: pollId,
        answered_at: answeredAt,
        expires_at: expiresAt,
        created_at: new Date(),
      };
      referenceAnswerTokens.set(key, token);
      return token;
    },

    async castOfficialVote(userId, pollId, optionId, votedAtMinute, selectShardId) {
      const user = users.get(userId);
      if (!user || user.status !== 'active' || !isOfficialVoteUser(user)) {
        throw new PollForbiddenError(OFFICIAL_VOTE_ELIGIBILITY_MESSAGE);
      }
      const poll = polls.get(pollId);
      if (isPublicHiddenPoll(poll)) {
        throw new PollNotFoundError();
      }
      if (!poll || !isParticipationAllowed(poll)) {
        if (!poll) {
          throw new PollNotFoundError();
        }
        throw new PollValidationError(participationRejectionMessage(poll));
      }
      if (!isProfileEligibleForOfficialVote(user, eligibilityRules.get(pollId) ?? null)) {
        throw new PollForbiddenError(OFFICIAL_VOTE_ELIGIBILITY_MESSAGE);
      }
      if (!(options.get(pollId) ?? []).some((option) => option.id === optionId)) {
        throw new PollValidationError(INVALID_OFFICIAL_VOTE_OPTION_MESSAGE);
      }

      const tokenKey = `${userId}:${pollId}`;
      if (failVoteTokenInsert) {
        failVoteTokenInsert = false;
        throw new Error('simulated vote token insert failure');
      }
      if (voteTokens.has(tokenKey)) {
        const error = new Error('duplicate vote token') as Error & { code: string };
        error.code = '23505';
        throw error;
      }

      const token: PollVoteTokenRow = {
        id: crypto.randomUUID(),
        user_id: userId,
        poll_id: pollId,
        voted_at_minute: votedAtMinute,
        expires_at: new Date(poll.closes_at.getTime() + 180 * 24 * 60 * 60 * 1000),
        created_at: new Date(),
      };
      const shardId = selectShardId();
      const counterKey = `${pollId}:${optionId}:${shardId}`;
      const existingCounter = voteCounters.get(counterKey);
      const counter: PollOptionVoteCounterRow = {
        poll_id: pollId,
        option_id: optionId,
        shard_id: shardId,
        vote_count: (existingCounter?.vote_count ?? 0) + 1,
      };

      if (failVoteCounterIncrement) {
        failVoteCounterIncrement = false;
        throw new Error('simulated vote counter increment failure');
      }

      voteTokens.set(tokenKey, token);
      voteCounters.set(counterKey, counter);
      return token;
    },

    async castOfficialVoteByIndex(
      userId,
      pollId,
      optionIndex,
      votedAtMinute,
      selectShardId,
    ) {
      const user = users.get(userId);
      if (!user || user.status !== 'active' || !isOfficialVoteUser(user)) {
        throw new PollForbiddenError(OFFICIAL_VOTE_ELIGIBILITY_MESSAGE);
      }
      const poll = polls.get(pollId);
      if (isPublicHiddenPoll(poll)) {
        throw new PollNotFoundError();
      }
      if (!poll || !isParticipationAllowed(poll)) {
        if (!poll) {
          throw new PollNotFoundError();
        }
        throw new PollValidationError(participationRejectionMessage(poll));
      }
      if (!isProfileEligibleForOfficialVote(user, eligibilityRules.get(pollId) ?? null)) {
        throw new PollForbiddenError(OFFICIAL_VOTE_ELIGIBILITY_MESSAGE);
      }
      const optionId = Number.isInteger(optionIndex) && optionIndex >= 0
        ? (options.get(pollId) ?? [])
          .find((option) => option.option_order === optionIndex)?.id
        : undefined;
      if (!optionId) {
        throw new PollValidationError(INVALID_OFFICIAL_VOTE_OPTION_MESSAGE);
      }
      return this.castOfficialVote(
        userId,
        pollId,
        optionId,
        votedAtMinute,
        selectShardId,
      );
    },

    async incrementQualityFeedbackAggregate(pollId, feedbackTag) {
      const key = `${pollId}:${feedbackTag}`;
      const existing = qualityFeedbackAggregates.get(key);
      const row: QualityFeedbackAggregateRow = {
        poll_id: pollId,
        feedback_tag: feedbackTag,
        aggregate_count: (existing?.aggregate_count ?? 0) + 1,
        updated_at: new Date(),
      };
      qualityFeedbackAggregates.set(key, row);
      return row;
    },

    async recordQualityFeedback(input) {
      const voteKey = `${input.userId}:${input.pollId}`;
      if (!voteTokens.has(voteKey)) {
        throw new QualityFeedbackNotVotedError();
      }
      const receiptKey = `${input.userId}:${input.pollId}`;
      if (qualityFeedbackReceipts.has(receiptKey)) {
        const error = new Error('duplicate quality feedback') as Error & { code: string };
        error.code = '23505';
        throw error;
      }
      qualityFeedbackReceipts.set(receiptKey, {
        user_id: input.userId,
        poll_id: input.pollId,
        submitted_at: input.submittedAt,
      });
      return this.incrementQualityFeedbackAggregate(input.pollId, input.feedbackTag);
    },

    async insertPollReport(input) {
      const key = `${input.pollId}:${input.reporterId}`;
      if (pollReports.has(key)) {
        const error = new Error('duplicate poll report') as Error & { code: string };
        error.code = '23505';
        throw error;
      }
      const row: PollReportRow = {
        id: crypto.randomUUID(),
        poll_id: input.pollId,
        reporter_id: input.reporterId,
        reason_code: input.reasonCode,
        reason_text: input.reasonText,
        created_at: input.createdAt,
      };
      pollReports.set(key, row);
      return row;
    },

    async countReporterPollReportsSince(reporterId, since) {
      return [...pollReports.values()].filter(
        (row) => row.reporter_id === reporterId && row.created_at.getTime() >= since.getTime(),
      ).length;
    },

    async countPollReportsForReason(pollId, reasonCode) {
      return [...pollReports.values()].filter(
        (row) => row.poll_id === pollId && row.reason_code === reasonCode,
      ).length;
    },

    async listJuryEligibleUserIds(pollId, creatorId) {
      const seated = new Set(
        [...jurySeats.values()]
          .filter((seat) => {
            const juryCase = juryCases.get(seat.case_id);
            return juryCase?.poll_id === pollId;
          })
          .map((seat) => seat.user_id),
      );
      const reporters = new Set(
        [...pollReports.values()]
          .filter((row) => row.poll_id === pollId)
          .map((row) => row.reporter_id),
      );
      const ids: string[] = [];
      for (const user of users.values()) {
        if (user.status !== 'active' || !isOfficialVoteUser(user)) {
          continue;
        }
        if (user.id === creatorId || reporters.has(user.id) || seated.has(user.id)) {
          continue;
        }
        if (voteTokens.has(user.id + ':' + pollId)) {
          continue;
        }
        ids.push(user.id);
      }
      return ids;
    },

    async verifyJuryCandidates(pollId, creatorId, candidateIds) {
      const reporters = new Set(
        [...pollReports.values()]
          .filter((row) => row.poll_id === pollId)
          .map((row) => row.reporter_id),
      );
      const seated = new Set(
        [...jurySeats.values()]
          .filter((seat) => {
            const c = juryCases.get(seat.case_id);
            return c && c.poll_id === pollId;
          })
          .map((seat) => seat.user_id),
      );
      const uniqueCandidateIds = Array.from(new Set(candidateIds));
      const verified: string[] = [];
      for (const id of uniqueCandidateIds) {
        const user = users.get(id);
        if (!user || user.status !== 'active' || !isOfficialVoteUser(user)) {
          continue;
        }
        if (user.id === creatorId || reporters.has(user.id) || seated.has(user.id)) {
          continue;
        }
        if (voteTokens.has(user.id + ':' + pollId)) {
          continue;
        }
        verified.push(user.id);
      }
      return verified;
    },

    async findJuryCase(pollId, reasonCode, round) {
      return (
        [...juryCases.values()].find(
          (row) =>
            row.poll_id === pollId &&
            row.reason_code === reasonCode &&
            row.round === round,
        ) ?? null
      );
    },

    async createJuryCase(input) {
      const existing = [...juryCases.values()].find(
        (row) =>
          row.poll_id === input.pollId &&
          row.reason_code === input.reasonCode &&
          row.round === input.round,
      );
      if (existing) {
        return existing;
      }
      const uniqueSeatUserIds = Array.from(new Set(input.seatUserIds));
      if (uniqueSeatUserIds.length !== 7) {
        throw new JurySeatVerificationError('Jury case requires exactly 7 distinct candidate user IDs');
      }
      const poll = polls.get(input.pollId);
      const creatorId = poll ? poll.creator_id : '';
      const verifiedIds = await this.verifyJuryCandidates(input.pollId, creatorId, uniqueSeatUserIds);
      if (verifiedIds.length !== 7) {
        throw new JurySeatVerificationError('Jury candidate verification failed during seat creation');
      }
      const row: JuryCaseRow = {
        id: crypto.randomUUID(),
        poll_id: input.pollId,
        reason_code: input.reasonCode,
        round: input.round === 2 ? 2 : 1,
        status: 'open',
        outcome: null,
        opened_at: input.openedAt,
        completed_at: null,
      };
      juryCases.set(row.id, row);
      for (const userId of verifiedIds) {
        jurySeats.set(row.id + ':' + userId, {
          case_id: row.id,
          user_id: userId,
          assigned_at: input.openedAt,
        });
      }
      return row;
    },

    async listOpenJuryAssignments(userId) {
      const results: UserOpenJuryAssignment[] = [];
      const seenPollIds = new Set<string>();
      for (const juryCase of juryCases.values()) {
        if (juryCase.status !== 'open') {
          continue;
        }
        if (seenPollIds.has(juryCase.poll_id)) {
          continue;
        }
        const seat = jurySeats.get(juryCase.id + ':' + userId);
        if (!seat) {
          continue;
        }
        if (juryJudgments.has(juryCase.id + ':' + userId)) {
          continue;
        }
        const poll = polls.get(juryCase.poll_id);
        if (!poll || (poll.status !== 'active' && poll.status !== 'closed')) {
          continue;
        }
        seenPollIds.add(juryCase.poll_id);
        results.push({
          poll_id: juryCase.poll_id,
          title: poll.title,
          reason_code: juryCase.reason_code,
        });
      }
      return results;
    },
    async findOpenJuryAssignment(pollId, userId, includeSubmitted = false, _forUpdate = false) {
      for (const juryCase of juryCases.values()) {
        if (juryCase.poll_id !== pollId || juryCase.status !== 'open') {
          continue;
        }
        const seat = jurySeats.get(juryCase.id + ':' + userId);
        if (!seat) {
          continue;
        }
        if (!includeSubmitted && juryJudgments.has(juryCase.id + ':' + userId)) {
          continue;
        }
        return {
          case_id: juryCase.id,
          poll_id: juryCase.poll_id,
          reason_code: juryCase.reason_code,
          round: juryCase.round,
        };
      }
      return null;
    },

    async insertJuryJudgment(input) {
      if (users.get(input.userId)?.status !== 'active') {
        throw new PollForbiddenError('Active user is required');
      }
      const key = input.caseId + ':' + input.userId;
      if (!jurySeats.has(key)) {
        const error = new Error('jury seat missing') as Error & { code: string };
        error.code = '23503';
        throw error;
      }
      if (juryJudgments.has(key)) {
        const error = new Error('duplicate jury judgment') as Error & { code: string };
        error.code = '23505';
        throw error;
      }
      juryJudgments.set(key, {
        case_id: input.caseId,
        user_id: input.userId,
        judgment: input.judgment,
        submitted_at: input.submittedAt,
      });
    },

    async listJuryJudgments(caseId) {
      return [...juryJudgments.values()].filter((row) => row.case_id === caseId);
    },

    async completeJuryCase(caseId, outcome, completedAt, governanceEvent) {
      const juryCase = juryCases.get(caseId);
      if (!juryCase || juryCase.status !== 'open') {
        return false;
      }
      juryCases.set(caseId, {
        ...juryCase,
        status: 'completed',
        outcome,
        completed_at: completedAt,
      });
      if (governanceEvent) {
        publicGovernanceEvents.push(governanceEvent);
      }
      return true;
    },

    async insertPublicGovernanceEvent(input) {
      publicGovernanceEvents.push(input);
    },

    async withGovernanceTransaction(pollId, operation, options) {
      const runTx = async () => {
        const pollReportsSnapshot = new Map(pollReports);
        const juryCasesSnapshot = new Map(juryCases);
        const jurySeatsSnapshot = new Map(jurySeats);
        const juryJudgmentsSnapshot = new Map(juryJudgments);
        const publicGovernanceEventsSnapshot = [...publicGovernanceEvents];

        try {
          return await operation(repo);
        } catch (err) {
          pollReports.clear();
          for (const [k, v] of pollReportsSnapshot) pollReports.set(k, v);

          juryCases.clear();
          for (const [k, v] of juryCasesSnapshot) juryCases.set(k, v);

          jurySeats.clear();
          for (const [k, v] of jurySeatsSnapshot) jurySeats.set(k, v);

          juryJudgments.clear();
          for (const [k, v] of juryJudgmentsSnapshot) juryJudgments.set(k, v);

          publicGovernanceEvents.length = 0;
          publicGovernanceEvents.push(...publicGovernanceEventsSnapshot);

          throw err;
        }
      };

      if (options?.reporterId) {
        return withReporterQuotaLock(options.reporterId, () =>
          withPollGovernanceLock(pollId, runTx),
        );
      }
      return withPollGovernanceLock(pollId, runTx);
    },
  };

  return repo;
}

function requireTransitionPoll(
  polls: Map<string, PollRow>,
  pollId: string,
): PollRow {
  const poll = polls.get(pollId);
  if (isPublicHiddenPoll(poll)) {
    throw new PollNotFoundError();
  }
  return poll!;
}

function requireCreatorTransitionPoll(
  polls: Map<string, PollRow>,
  pollId: string,
  creatorId: string,
): PollRow {
  const poll = requireTransitionPoll(polls, pollId);
  assertCreator(poll, creatorId);
  return poll;
}

function assertCreator(poll: PollRow, creatorId: string): void {
  if (poll.creator_id !== creatorId) {
    throw new PollForbiddenError('Only the creator may change poll lifecycle');
  }
}

function assertLifecycleState(
  poll: PollRow,
  expected: PollRow['public_lifecycle_state'],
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

function updatePoll(
  polls: Map<string, PollRow>,
  poll: PollRow,
  updates: Partial<PollRow>,
): PollRow {
  const updated = { ...poll, ...updates, updated_at: new Date() };
  polls.set(poll.id, updated);
  return updated;
}

function matchesFeedCategory(poll: PollRow, category: string | undefined): boolean {
  if (!category) {
    return true;
  }
  return poll.category.trim().toLowerCase() === category;
}

function matchesFeedQuery(poll: PollRow, query: string | undefined): boolean {
  if (!query) {
    return true;
  }
  const needle = query.toLowerCase();
  return (
    poll.title.toLowerCase().includes(needle) ||
    poll.description.toLowerCase().includes(needle)
  );
}

function isPublicFeedRowAfterCursor(
  poll: PollRow,
  cursor: NonNullable<ListPublicFeedPollsParams['cursor']>,
): boolean {
  const publishedAt = poll.published_at!.getTime();
  const cursorPublishedAt = cursor.publishedAt.getTime();
  if (publishedAt < cursorPublishedAt) {
    return true;
  }
  if (publishedAt > cursorPublishedAt) {
    return false;
  }
  return poll.id > cursor.pollId;
}
