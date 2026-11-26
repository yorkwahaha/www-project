import type { PoolClient } from 'pg';
import { CorrectionValidationError } from './errors.js';
import type { CorrectionRequestRow } from './types.js';
import {
  assertOptionTextCorrectionBlocked,
  OPTION_TEXT_CORRECTION_BLOCKED_MESSAGE,
} from './typo-guard.js';

export function assertApplyTargetShape(request: CorrectionRequestRow): void {
  assertOptionTextCorrectionBlocked(request.correction_target_field);
  if (request.correction_target_id !== null) {
    throw new CorrectionValidationError(
      'correction_target_id must not be set for title or description corrections',
    );
  }
}

export async function applyTargetTextUpdate(
  client: PoolClient,
  request: CorrectionRequestRow,
  appliedAt: Date,
): Promise<number> {
  assertOptionTextCorrectionBlocked(request.correction_target_field);
  const field = request.correction_target_field;
  if (field === 'title') {
    const result = await client.query(
      `UPDATE polls
       SET title = $2, updated_at = $3
       WHERE id = $1 AND title = $4`,
      [request.poll_id, request.proposed_text, appliedAt, request.original_text],
    );
    return result.rowCount ?? 0;
  }
  if (field === 'description') {
    const result = await client.query(
      `UPDATE polls
       SET description = $2, updated_at = $3
       WHERE id = $1 AND description = $4`,
      [request.poll_id, request.proposed_text, appliedAt, request.original_text],
    );
    return result.rowCount ?? 0;
  }
  throw new CorrectionValidationError(OPTION_TEXT_CORRECTION_BLOCKED_MESSAGE);
}
