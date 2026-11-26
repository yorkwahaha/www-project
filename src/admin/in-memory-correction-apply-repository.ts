import type { CorrectionApplyRepository, ApplyCorrectionRequestParams } from './correction-apply-repository.js';
import { assertApplyTargetShape as assertSharedApplyTargetShape } from './correction-apply-target.js';
import {
  CorrectionAlreadyAppliedError,
  CorrectionExpiredError,
  CorrectionPollNotEligibleError,
  CorrectionPollNotFoundError,
  CorrectionRequestNotApprovedError,
  CorrectionRequestNotFoundError,
  CorrectionStaleTargetError,
} from './errors.js';
import { assertOptionTextCorrectionBlocked } from './typo-guard.js';
import type { InMemoryCorrectionRepository } from './in-memory-correction-repository.js';
import { isPollEligibleForCorrectionRequest } from './poll-correction-eligibility.js';
import { calculateSpreadScore } from './spread-score-stub.js';
import type {
  ApplyCorrectionRequestResult,
  PollCorrectionLogRow,
  CorrectionRequestRow,
} from './types.js';

export function createInMemoryCorrectionApplyRepository(
  base: InMemoryCorrectionRepository,
): CorrectionApplyRepository {
  return {
    findActiveAdminByUserId: (userId) => base.findActiveAdminByUserId(userId),
    applyCorrectionRequestAtomic: (params) => applyInMemory(base, params),
  };
}

function resolveAppliedAt(params: ApplyCorrectionRequestParams): Date {
  if (params.now) {
    return params.now();
  }
  return params.appliedAt ?? new Date();
}

async function applyInMemory(
  base: InMemoryCorrectionRepository,
  params: ApplyCorrectionRequestParams,
): Promise<ApplyCorrectionRequestResult> {
  // 1. Check request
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

  // 2. Check poll
  const poll = base.polls.get(request.poll_id);
  if (!poll) {
    throw new CorrectionPollNotFoundError();
  }

  // 3. Obtain single fresh effective time AFTER obtaining necessary poll and request
  const effectiveAppliedAt = resolveAppliedAt(params);

  // 4. 7-day expiration check (committed before checking poll status eligibility)
  if (effectiveAppliedAt.getTime() > request.valid_until.getTime()) {
    request.status = 'expired';
    request.updated_at = effectiveAppliedAt;
    base.correctionRequests.set(request.id, request);
    throw new CorrectionExpiredError('Correction request has expired', true);
  }

  // 5. Poll eligibility check (only for non-expired requests)
  if (!isPollEligibleForCorrectionRequest(poll.status)) {
    throw new CorrectionPollNotEligibleError();
  }

  // 5. Spread Score recomputation guard (> 24h & <= 7d, before all apply side-effects)
  let recomputedScore: number | undefined;
  if (effectiveAppliedAt.getTime() > request.spread_score_locked_until.getTime()) {
    const voteSum = await base.sumOfficialVoteCount(request.poll_id);
    recomputedScore = calculateSpreadScore(voteSum);
  }

  // 6. Apply side-effects
  const updated = applyTargetTextInMemory(base, request, effectiveAppliedAt);
  if (!updated) {
    throw new CorrectionStaleTargetError();
  }

  if (recomputedScore !== undefined) {
    request.spread_score_at_submit = recomputedScore;
  }

  const log: PollCorrectionLogRow = {
    id: crypto.randomUUID(),
    correction_request_id: request.id,
    poll_id: request.poll_id,
    applied_by_admin_id: params.appliedByAdminId,
    correction_target_field: request.correction_target_field,
    correction_target_id: request.correction_target_id,
    original_text: request.original_text,
    applied_text: request.proposed_text,
    public_notice_id: null,
    applied_at: effectiveAppliedAt,
    created_at: effectiveAppliedAt,
  };
  base.correctionLogs.push(log);

  request.status = 'applied';
  request.updated_at = effectiveAppliedAt;
  base.correctionRequests.set(request.id, request);

  return {
    request_id: request.id,
    request_status: 'applied',
    correction_log_id: log.id,
    poll_id: request.poll_id,
    correction_target_field: request.correction_target_field,
  };
}

function assertApplyTargetShape(request: CorrectionRequestRow): void {
  assertSharedApplyTargetShape(request);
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
