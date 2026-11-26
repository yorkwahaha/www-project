import type { PollOptionRow, PollRow } from '../polls/types.js';
import type {
  CorrectionRepository,
  CreateCorrectionRequestAtomicParams,
} from './correction-repository.js';
import {
  AdminForbiddenError,
  CorrectionConflictError,
  CorrectionPollNotEligibleError,
  CorrectionPollNotFoundError,
  CorrectionScoreUnavailableError,
} from './errors.js';
import { isPollEligibleForCorrectionRequest } from './poll-correction-eligibility.js';
import { prepareCorrectionRequestFields } from './correction-request-fields.js';
import { calculateSpreadScoreFields } from './spread-score-stub.js';
import type {
  AdminUserRow,
  CorrectionRequestRow,
  InsertCorrectionRequestRow,
  PollRowForCorrection,
} from './types.js';

export type InMemoryVoteCounterRow = {
  optionId: string;
  shardId: number;
  voteCount: bigint | null;
};

export type InMemoryCorrectionRepository = CorrectionRepository & {
  readonly admins: Map<string, AdminUserRow>;
  readonly polls: Map<string, PollRow>;
  readonly optionsByPollId: Map<string, PollOptionRow[]>;
  readonly correctionRequests: Map<string, CorrectionRequestRow>;
  readonly voteCountersByPollId: Map<string, InMemoryVoteCounterRow[]>;
  readonly decisionLogs: unknown[];
  readonly correctionLogs: unknown[];
  readonly publicNotices: unknown[];
  readonly governanceEvents: unknown[];
  ensureAdmin(userId: string, status?: AdminUserRow['status']): AdminUserRow;
  setPoll(poll: PollRow): void;
  setOptions(pollId: string, options: PollOptionRow[]): void;
  setOfficialVoteCount(pollId: string, count: bigint | number | null): void;
  setRawVoteCounters(pollId: string, counters: InMemoryVoteCounterRow[]): void;
};

export function createInMemoryCorrectionRepository(): InMemoryCorrectionRepository {
  const admins = new Map<string, AdminUserRow>();
  const polls = new Map<string, PollRow>();
  const optionsByPollId = new Map<string, PollOptionRow[]>();
  const correctionRequests = new Map<string, CorrectionRequestRow>();
  const voteCountersByPollId = new Map<string, InMemoryVoteCounterRow[]>();
  const decisionLogs: unknown[] = [];
  const correctionLogs: unknown[] = [];
  const publicNotices: unknown[] = [];
  const governanceEvents: unknown[] = [];

  const repo: InMemoryCorrectionRepository = {
    admins,
    polls,
    optionsByPollId,
    correctionRequests,
    voteCountersByPollId,
    decisionLogs,
    correctionLogs,
    publicNotices,
    governanceEvents,

    ensureAdmin(userId, status = 'active') {
      const now = new Date();
      const admin: AdminUserRow = {
        user_id: userId,
        role: 'admin',
        status,
        created_at: now,
        revoked_at: status === 'revoked' ? now : null,
      };
      admins.set(userId, admin);
      return admin;
    },

    setPoll(poll) {
      polls.set(poll.id, poll);
    },

    setOptions(pollId, options) {
      optionsByPollId.set(pollId, options);
    },

    setOfficialVoteCount(pollId, count) {
      if (count === null) {
        voteCountersByPollId.set(pollId, [
          { optionId: crypto.randomUUID(), shardId: 0, voteCount: null },
        ]);
        return;
      }
      voteCountersByPollId.set(pollId, [
        { optionId: crypto.randomUUID(), shardId: 0, voteCount: BigInt(count) },
      ]);
    },

    setRawVoteCounters(pollId, counters) {
      voteCountersByPollId.set(pollId, counters);
    },

    async findActiveAdminByUserId(userId) {
      const admin = admins.get(userId);
      if (!admin || admin.status !== 'active') {
        return null;
      }
      return admin;
    },

    async findPollByIdForCorrection(pollId) {
      const poll = polls.get(pollId);
      if (!poll) {
        return null;
      }
      const row: PollRowForCorrection = {
        id: poll.id,
        title: poll.title,
        description: poll.description,
        status: poll.status,
      };
      return row;
    },

    async findOptionTextForPoll(pollId, optionId) {
      const options = optionsByPollId.get(pollId) ?? [];
      const option = options.find((row) => row.id === optionId);
      return option?.option_text ?? null;
    },

    async findPendingCorrectionRequest(params) {
      for (const request of correctionRequests.values()) {
        if (
          request.poll_id === params.pollId &&
          request.correction_target_field === params.correctionTargetField &&
          request.status === 'pending' &&
          request.correction_target_id === params.correctionTargetId
        ) {
          return request;
        }
      }
      return null;
    },

    async sumOfficialVoteCount(pollId) {
      const poll = polls.get(pollId);
      if (!poll) {
        throw new CorrectionPollNotFoundError();
      }

      const counters = voteCountersByPollId.get(pollId);
      if (!counters || counters.length === 0) {
        return 0n;
      }

      let sum = 0n;
      for (const counter of counters) {
        if (counter.voteCount === null) {
          throw new CorrectionScoreUnavailableError(
            'NULL vote count detected in counter rows',
          );
        }
        sum += counter.voteCount;
      }
      return sum;
    },

    async insertCorrectionRequest(row) {
      const now = row.submitted_at;
      const inserted: CorrectionRequestRow = {
        id: crypto.randomUUID(),
        poll_id: row.poll_id,
        requester_admin_id: row.requester_admin_id,
        correction_target_field: row.correction_target_field,
        correction_target_id: row.correction_target_id,
        original_text: row.original_text,
        proposed_text: row.proposed_text,
        reason: row.reason,
        status: row.status,
        requires_dual_admin: row.requires_dual_admin,
        spread_score_at_submit: row.spread_score_at_submit,
        spread_score_locked_until: row.spread_score_locked_until,
        valid_until: row.valid_until,
        submitted_at: row.submitted_at,
        created_at: now,
        updated_at: now,
      };
      correctionRequests.set(inserted.id, inserted);
      return inserted;
    },

    async createCorrectionRequestAtomic(params: CreateCorrectionRequestAtomicParams) {
      const admin = await repo.findActiveAdminByUserId(params.adminUserId);
      if (!admin) {
        throw new AdminForbiddenError();
      }

      const poll = await repo.findPollByIdForCorrection(params.pollId);
      if (!poll) {
        throw new CorrectionPollNotFoundError();
      }
      if (!isPollEligibleForCorrectionRequest(poll.status)) {
        throw new CorrectionPollNotEligibleError();
      }

      const fields = await prepareCorrectionRequestFields(repo, params, poll);

      const pending = await repo.findPendingCorrectionRequest({
        pollId: params.pollId,
        correctionTargetField: params.correctionTargetField,
        correctionTargetId: fields.correctionTargetId,
      });
      if (pending) {
        throw new CorrectionConflictError();
      }

      const voteCount = await repo.sumOfficialVoteCount(params.pollId);
      const spread = calculateSpreadScoreFields(voteCount, params.submittedAt);

      const row: InsertCorrectionRequestRow = {
        poll_id: params.pollId,
        requester_admin_id: params.adminUserId,
        correction_target_field: params.correctionTargetField,
        correction_target_id: fields.correctionTargetId,
        original_text: fields.originalText,
        proposed_text: fields.proposedText,
        reason: fields.reason,
        status: 'pending',
        requires_dual_admin: spread.requiresDualAdmin,
        spread_score_at_submit: spread.spreadScoreAtSubmit,
        spread_score_locked_until: spread.spreadScoreLockedUntil,
        valid_until: spread.validUntil,
        submitted_at: params.submittedAt,
      };

      return repo.insertCorrectionRequest(row);
    },
  };

  return repo;
}
