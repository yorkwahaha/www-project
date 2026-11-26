import { randomInt } from 'node:crypto';
import { JuryResampleExhaustedError } from './errors.js';
import type { PollRepository } from './repository.js';
import {
  JURY_JUDGMENTS,
  type JuryJudgment,
  type PollReportReasonCode,
  type PollRow,
} from './types.js';

export const JURY_SEAT_COUNT = 7;
export const JURY_UPHOLD_QUORUM = 5;
export const JURY_REPORT_OPEN_THRESHOLD = 5;

export { JURY_JUDGMENTS };
export type { JuryJudgment };

const JURY_JUDGMENT_SET = new Set<string>(JURY_JUDGMENTS);

export function isJuryJudgment(value: string): value is JuryJudgment {
  return JURY_JUDGMENT_SET.has(value);
}

export function pickSecureRandomIds(
  ids: readonly string[],
  count: number,
): string[] {
  if (ids.length < count) {
    return [];
  }
  const copy = [...ids];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swapIndex = randomInt(index + 1);
    const current = copy[index]!;
    copy[index] = copy[swapIndex]!;
    copy[swapIndex] = current;
  }
  return copy.slice(0, count);
}

export async function maybeOpenJuryCase(
  repository: PollRepository,
  poll: PollRow,
  reasonCode: PollReportReasonCode,
  openedAt: Date,
  pickSeatIds: (ids: readonly string[], count: number) => string[] = pickSecureRandomIds,
  round = 1,
): Promise<void> {
  const reportCount = await repository.countPollReportsForReason(poll.id, reasonCode);
  if (reportCount < JURY_REPORT_OPEN_THRESHOLD) {
    return;
  }
  const existing = await repository.findJuryCase(poll.id, reasonCode, round);
  if (existing) {
    return;
  }
  const eligibleIds = await repository.listJuryEligibleUserIds(poll.id, poll.creator_id);
  if (eligibleIds.length < JURY_SEAT_COUNT) {
    return;
  }
  const shuffled = pickSeatIds(eligibleIds, eligibleIds.length);
  const maxCandidatesToCheck = Math.min(shuffled.length, 21);
  const confirmedSeatIds: string[] = [];
  let cursor = 0;

  while (confirmedSeatIds.length < JURY_SEAT_COUNT && cursor < maxCandidatesToCheck) {
    const needed = JURY_SEAT_COUNT - confirmedSeatIds.length;
    const batchSize = Math.min(needed, maxCandidatesToCheck - cursor);
    const batchCandidateIds = shuffled.slice(cursor, cursor + batchSize);
    cursor += batchCandidateIds.length;

    const verifiedIds = await repository.verifyJuryCandidates(
      poll.id,
      poll.creator_id,
      batchCandidateIds,
    );
    confirmedSeatIds.push(...verifiedIds);
  }

  if (confirmedSeatIds.length === JURY_SEAT_COUNT) {
    try {
      await repository.createJuryCase({
        pollId: poll.id,
        reasonCode,
        round,
        openedAt,
        seatUserIds: confirmedSeatIds,
      });
    } catch (err) {
      if (isUniqueViolation(err)) {
        return;
      }
      throw err;
    }
    return;
  }

  if (cursor >= shuffled.length) {
    // Proven pool shortage (< 7 eligible candidates in system pool)
    return;
  }

  // Technical check budget exhausted while uninspected candidates remain in pool
  throw new JuryResampleExhaustedError();
}

export async function resolveJuryCaseIfComplete(
  repository: PollRepository,
  poll: PollRow,
  caseId: string,
  reasonCode: PollReportReasonCode,
  round: number,
  completedAt: Date,
  pickSeatIds: (ids: readonly string[], count: number) => string[],
): Promise<void> {
  const judgments = await repository.listJuryJudgments(caseId);
  if (judgments.length < JURY_SEAT_COUNT) {
    return;
  }
  const upholdCount = judgments.filter((row) => row.judgment === 'uphold').length;
  const outcome = upholdCount >= JURY_UPHOLD_QUORUM ? 'upheld' : 'rejected';
  const governanceEvent =
    round === 1 && outcome === 'upheld'
      ? undefined
      : {
          pollId: poll.id,
          ruleCode: 'community_report_jury' as const,
          actionCode: outcome as 'upheld' | 'rejected',
          isEmergency: false as const,
          occurredAt: completedAt,
        };
  const completed = await repository.completeJuryCase(
    caseId,
    outcome,
    completedAt,
    governanceEvent,
  );
  if (!completed) {
    return;
  }
  if (round === 1 && outcome === 'upheld') {
    await maybeOpenJuryCase(
      repository,
      poll,
      reasonCode,
      completedAt,
      pickSeatIds,
      2,
    );
  }
}

function isUniqueViolation(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    err.code === '23505'
  );
}
