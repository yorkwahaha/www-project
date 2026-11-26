export const HOURS_24_MS = 24 * 60 * 60 * 1000;
export const DAYS_7_MS = 7 * 24 * 60 * 60 * 1000;

export type SpreadScoreFields = {
  spreadScoreAtSubmit: number;
  requiresDualAdmin: boolean;
  spreadScoreLockedUntil: Date;
  validUntil: Date;
};

/** Backward-compatibility alias */
export type SpreadScoreStubFields = SpreadScoreFields;

/**
 * Calculates Spread Score: score = min(N, 100).
 * BigInt/large integer safe.
 */
export function calculateSpreadScore(officialVoteCount: bigint | number): number {
  if (typeof officialVoteCount === 'bigint') {
    if (officialVoteCount < 0n) {
      throw new Error('Vote count cannot be negative');
    }
    return officialVoteCount > 100n ? 100 : Number(officialVoteCount);
  }
  if (!Number.isFinite(officialVoteCount) || officialVoteCount < 0) {
    throw new Error('Vote count must be a non-negative finite number');
  }
  return Math.min(Math.floor(officialVoteCount), 100);
}

/**
 * Evaluates internal high_spread status: score >= 100.
 * In D1, score = min(N, 100), so score >= 100 is equivalent to score === 100.
 */
export function isHighSpread(score: number): boolean {
  return score >= 100;
}

/**
 * Builds Spread Score fields for a newly submitted correction request.
 * score = min(N, 100), requiresDualAdmin = true, locked 24h, valid 7d.
 */
export function calculateSpreadScoreFields(
  officialVoteCount: bigint | number,
  submittedAt: Date,
): SpreadScoreFields {
  const score = calculateSpreadScore(officialVoteCount);
  return {
    spreadScoreAtSubmit: score,
    requiresDualAdmin: true,
    spreadScoreLockedUntil: new Date(submittedAt.getTime() + HOURS_24_MS),
    validUntil: new Date(submittedAt.getTime() + DAYS_7_MS),
  };
}

/** MVP stub: fixed score and dual-admin until real Spread Score inputs exist (Phase 6B.4+). */
export function buildSpreadScoreStubFields(submittedAt: Date): SpreadScoreFields {
  return calculateSpreadScoreFields(0, submittedAt);
}
