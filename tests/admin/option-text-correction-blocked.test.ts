import type { PoolClient } from 'pg';
import { describe, expect, it } from 'vitest';
import { applyTargetTextUpdate, assertApplyTargetShape } from '../../src/admin/correction-apply-target.js';
import { CorrectionValidationError } from '../../src/admin/errors.js';
import { OPTION_TEXT_CORRECTION_BLOCKED_MESSAGE } from '../../src/admin/typo-guard.js';
import type { CorrectionRequestRow } from '../../src/admin/types.js';

const submittedAt = new Date('2026-06-15T10:00:00.000Z');

function optionRequest(): CorrectionRequestRow {
  return {
    id: 'abababab-abab-4aba-8aba-abababababab',
    poll_id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    requester_admin_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    correction_target_field: 'option_text',
    correction_target_id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
    original_text: 'Option A label',
    proposed_text: 'Option A lable',
    reason: 'Historical typo',
    status: 'approved',
    requires_dual_admin: true,
    spread_score_at_submit: 0,
    spread_score_locked_until: submittedAt,
    valid_until: submittedAt,
    submitted_at: submittedAt,
    created_at: submittedAt,
    updated_at: submittedAt,
  };
}

describe('option text correction write gates', () => {
  it('rejects the shared apply shape and the direct SQL helper', async () => {
    const request = optionRequest();
    expect(() => assertApplyTargetShape(request)).toThrow(CorrectionValidationError);

    let queried = false;
    const client = {
      query() {
        queried = true;
        return Promise.reject(new Error('query must not run'));
      },
    } as unknown as PoolClient;

    await expect(applyTargetTextUpdate(client, request, submittedAt)).rejects.toMatchObject({
      code: 'CORRECTION_VALIDATION',
      message: OPTION_TEXT_CORRECTION_BLOCKED_MESSAGE,
    });
    expect(queried).toBe(false);
    expect(OPTION_TEXT_CORRECTION_BLOCKED_MESSAGE).not.toContain(request.correction_target_id);
    expect(OPTION_TEXT_CORRECTION_BLOCKED_MESSAGE).not.toContain(request.proposed_text);
  });
});
