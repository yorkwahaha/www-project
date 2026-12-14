import {
  CorrectionAlreadyAppliedError,
  CorrectionExpiredError,
  CorrectionPollNotCorrectionPendingError,
  CorrectionPollNotFoundError,
  CorrectionPollNotSuspendedError,
  CorrectionRequestNotApprovedError,
  CorrectionRequestNotFoundError,
  CorrectionStaleTargetError,
} from './errors.js';
import { assertApplyTargetShape } from './correction-apply-target.js';
import { assertOptionTextCorrectionBlocked } from './typo-guard.js';
import type {
  CreateSuspendedCorrectionRequestParams,
  ApplySuspendedCorrectionRequestParams,
  SuspendedCorrectionRepository,
} from './suspended-correction-repository.js';
import type { InMemoryCorrectionRepository } from './in-memory-correction-repository.js';
import { isPollEligibleForSuspendedCorrectionApply } from './poll-correction-eligibility.js';
import { calculateSpreadScore, calculateSpreadScoreFields } from './spread-score-stub.js';
import {
  GOVERNANCE_ACTION_APPLIED,
  GOVERNANCE_RULE_ADMIN_TYPO_CORRECTION,
} from '../governance/types.js';
import { buildSuspendedCorrectionPublicNotice } from './public-notice-content.js';
import { restorePollToSuspendedIfCorrectionPendingInMemory } from './suspended-correction-poll-recovery.js';
import type {
  ApplySuspendedCorrectionRequestResult,
  CorrectionRequestRow,
  CreateSuspendedCorrectionRequestResult,
  InsertCorrectionRequestRow,
  PollCorrectionLogRow,
} from './types.js';

export function createInMemorySuspendedCorrectionRepository(
  base: InMemoryCorrectionRepository,
): SuspendedCorrectionRepository {
  return {
    findActiveAdminByUserId: (userId) => base.findActiveAdminByUserId(userId),
    findPollByIdForCorrection: (pollId) => base.findPollByIdForCorrection(pollId),
    findOptionTextForPoll: (pollId, optionId) => base.findOptionTextForPoll(pollId, optionId),
    findPendingCorrectionRequest: (params) => base.findPendingCorrectionRequest(params),
    sumOfficialVoteCount: (pollId) => base.sumOfficialVoteCount(pollId),
    insertCorrectionRequest: (row) => base.insertCorrectionRequest(row),
    createCorrectionRequestAtomic: (params) => base.createCorrectionRequestAtomic(params),
    createSuspendedCorrectionRequestAtomic: (params) =>
      createSuspendedInMemory(base, params),
    applySuspendedCorrectionRequestAtomic: (params) => applySuspendedInMemory(base, params),
  };
}

function resolveAppliedAt(params: ApplySuspendedCorrectionRequestParams): Date {
  if (params.now) {
    return params.now();
  }
  return params.appliedAt ?? new Date();
}

async function createSuspendedInMemory(
  base: InMemoryCorrectionRepository,
  params: CreateSuspendedCorrectionRequestParams,
) {
  const row = params.row;
  const poll = base.polls.get(row.poll_id);
  if (!poll) {
    throw new CorrectionPollNotFoundError();
  }
  if (poll.status !== 'suspended') {
    throw new CorrectionPollNotSuspendedError();
  }

  const voteCount = await base.sumOfficialVoteCount(row.poll_id);
  const spread = calculateSpreadScoreFields(voteCount, row.submitted_at);
  row.spread_score_at_submit = spread.spreadScoreAtSubmit;
  row.requires_dual_admin = spread.requiresDualAdmin;
  row.spread_score_locked_until = spread.spreadScoreLockedUntil;
  row.valid_until = spread.validUntil;

  // All spread fields are filled above inside this create path.
  const inserted = await base.insertCorrectionRequest(row as InsertCorrectionRequestRow);
  poll.status = 'correction_pending';
  poll.updated_at = row.submitted_at;
  base.polls.set(poll.id, poll);

  const result: CreateSuspendedCorrectionRequestResult = {
    request_id: inserted.id,
    status: 'pending',
    requires_dual_admin: inserted.requires_dual_admin,
    spread_score_at_submit: inserted.spread_score_at_submit,
    valid_until: inserted.valid_until.toISOString(),
  };
  return result;
}

async function applySuspendedInMemory(
  base: InMemoryCorrectionRepository,
  params: ApplySuspendedCorrectionRequestParams,
) {
  const request = base.correctionRequests.get(params.requestId);
  if (!request) {
    throw new CorrectionRequestNotFoundError();
  }
  if (request.status === 'applied') {
    throw new CorrectionAlreadyAppliedError();
  }
  if (request.status !== 'approved') {
    throw new CorrectionRequestNotApprovedError();
  }

  assertApplyTargetShape(request);

  const poll = base.polls.get(request.poll_id);
  if (!poll) {
    throw new CorrectionPollNotFoundError();
  }

  // Obtain single fresh effective time AFTER obtaining necessary poll and request
  const effectiveAppliedAt = resolveAppliedAt(params);

  // 7-day expiration check (committed before checking poll status eligibility)
  if (effectiveAppliedAt.getTime() > request.valid_until.getTime()) {
    request.status = 'expired';
    request.updated_at = effectiveAppliedAt;
    base.correctionRequests.set(request.id, request);
    restorePollToSuspendedIfCorrectionPendingInMemory(
      base,
      request.poll_id,
      effectiveAppliedAt,
    );
    throw new CorrectionExpiredError('Correction request has expired', true);
  }

  // Poll eligibility check (only for non-expired requests)
  if (!isPollEligibleForSuspendedCorrectionApply(poll.status)) {
    throw new CorrectionPollNotCorrectionPendingError();
  }

  // Spread Score recomputation guard (> 24h & <= 7d, before all apply side-effects)
  let recomputedScore: number | undefined;
  if (effectiveAppliedAt.getTime() > request.spread_score_locked_until.getTime()) {
    const voteSum = await base.sumOfficialVoteCount(request.poll_id);
    recomputedScore = calculateSpreadScore(voteSum);
  }

  const updated = applyTargetTextInMemory(base, request, effectiveAppliedAt);
  if (!updated) {
    throw new CorrectionStaleTargetError();
  }

  if (recomputedScore !== undefined) {
    request.spread_score_at_submit = recomputedScore;
  }

  const noticeContent = buildSuspendedCorrectionPublicNotice(effectiveAppliedAt);
  const notice = {
    id: crypto.randomUUID(),
    poll_id: request.poll_id,
    ...noticeContent,
    created_by_admin_id: params.appliedByAdminId,
    created_at: effectiveAppliedAt,
  };
  base.publicNotices.push(notice);
  base.governanceEvents.push({
    id: crypto.randomUUID(),
    poll_id: request.poll_id,
    rule_code: GOVERNANCE_RULE_ADMIN_TYPO_CORRECTION,
    action_code: GOVERNANCE_ACTION_APPLIED,
    is_emergency: false,
    occurred_at: effectiveAppliedAt,
  });

  const log: PollCorrectionLogRow = {
    id: crypto.randomUUID(),
    correction_request_id: request.id,
    poll_id: request.poll_id,
    applied_by_admin_id: params.appliedByAdminId,
    correction_target_field: request.correction_target_field,
    correction_target_id: request.correction_target_id,
    original_text: request.original_text,
    applied_text: request.proposed_text,
    public_notice_id: notice.id,
    applied_at: effectiveAppliedAt,
    created_at: effectiveAppliedAt,
  };
  base.correctionLogs.push(log);

  poll.status = 'active';
  poll.updated_at = effectiveAppliedAt;
  base.polls.set(poll.id, poll);

  request.status = 'applied';
  request.updated_at = effectiveAppliedAt;
  base.correctionRequests.set(request.id, request);

  const result: ApplySuspendedCorrectionRequestResult = {
    request_id: request.id,
    request_status: 'applied',
    correction_log_id: log.id,
    poll_id: request.poll_id,
    correction_target_field: request.correction_target_field,
    public_notice_id: notice.id,
  };
  return result;
}

function applyTargetTextInMemory(
  base: InMemoryCorrectionRepository,
  request: CorrectionRequestRow,
  appliedAt: Date,
): boolean {
  const poll = base.polls.get(request.poll_id);
  if (!poll) {
    return false;
  }

  if (request.correction_target_field === 'title') {
    if (poll.title !== request.original_text) {
      return false;
    }
    poll.title = request.proposed_text;
    poll.updated_at = appliedAt;
    base.polls.set(poll.id, poll);
    return true;
  }

  if (request.correction_target_field === 'description') {
    if (poll.description !== request.original_text) {
      return false;
    }
    poll.description = request.proposed_text;
    poll.updated_at = appliedAt;
    base.polls.set(poll.id, poll);
    return true;
  }

  assertOptionTextCorrectionBlocked(request.correction_target_field);
  return false;
}
