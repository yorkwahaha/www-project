import { describe, expect, it } from 'vitest';
import { createCorrectionAuditReadService } from '../../src/admin/correction-audit-read-service.js';
import { createCorrectionDecisionService } from '../../src/admin/correction-decision-service.js';
import { decodeCorrectionAuditCursor } from '../../src/admin/correction-audit-cursor.js';
import { createInMemoryCorrectionAuditReadRepository } from '../../src/admin/in-memory-correction-audit-read-repository.js';
import { createInMemoryCorrectionDecisionRepository } from '../../src/admin/in-memory-correction-decision-repository.js';
import { createInMemoryCorrectionRepository } from '../../src/admin/in-memory-correction-repository.js';
import { POLL_CORRECTION_REQUEST_TARGET_TYPE } from '../../src/admin/types.js';
import type { AdminDecisionRow, CorrectionRequestRow } from '../../src/admin/types.js';
import type { PollRow } from '../../src/polls/types.js';

const proposerId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const reviewerId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const unreadReviewerId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const pollId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const historicalId = '11111111-1111-4111-8111-111111111111';
const newerId = '22222222-2222-4222-8222-222222222222';
const submittedAt = new Date('2026-06-15T10:00:00.000Z');
const newerSubmittedAt = new Date('2026-06-15T12:00:00.000Z');
const historicalDecisionAt = new Date('2026-06-15T11:00:00.000Z');
const validUntil = new Date('2026-06-22T10:00:00.000Z');

function poll(): PollRow {
  const now = new Date('2026-06-01T12:00:00.000Z');
  return {
    id: pollId,
    creator_id: '33333333-3333-4333-8333-333333333333',
    title: 'Original Title',
    description: 'Original description',
    category: 'general',
    status: 'active',
    public_lifecycle_state: 'collecting',
    eligible_rule_id: null,
    published_at: now,
    archived_at: null,
    closes_at: new Date('2026-12-31T12:00:00.000Z'),
    revealed_at: null,
    public_lock_ends_at: null,
    cancelled_at: null,
    unpublished_at: null,
    deleted_at: null,
    created_at: now,
    updated_at: now,
  };
}

function pendingRequest(id: string, submitted: Date, updated: Date): CorrectionRequestRow {
  return {
    id,
    poll_id: pollId,
    requester_admin_id: proposerId,
    correction_target_field: 'title',
    correction_target_id: null,
    original_text: 'Original Title',
    proposed_text: 'Original Titel',
    reason: 'Typo',
    status: 'pending',
    requires_dual_admin: true,
    spread_score_at_submit: 0,
    spread_score_locked_until: validUntil,
    valid_until: validUntil,
    submitted_at: submitted,
    created_at: submitted,
    updated_at: updated,
  };
}

function historicalApprove(requestId: string): AdminDecisionRow {
  return {
    id: 'abababab-abab-4aba-8aba-abababababab',
    admin_id: reviewerId,
    target_type: POLL_CORRECTION_REQUEST_TARGET_TYPE,
    target_id: requestId,
    decision: 'approve',
    reason_code: 'OK',
    reason_text: '',
    submitted_at: historicalDecisionAt,
    metadata_json: {},
    created_at: historicalDecisionAt,
  };
}

function setup() {
  const correctionRepo = createInMemoryCorrectionRepository();
  correctionRepo.ensureAdmin(proposerId);
  correctionRepo.ensureAdmin(reviewerId);
  correctionRepo.ensureAdmin(unreadReviewerId);
  correctionRepo.setPoll(poll());
  correctionRepo.correctionRequests.set(
    historicalId,
    pendingRequest(historicalId, submittedAt, historicalDecisionAt),
  );
  correctionRepo.correctionRequests.set(
    newerId,
    pendingRequest(newerId, newerSubmittedAt, newerSubmittedAt),
  );
  correctionRepo.decisionLogs.push(historicalApprove(historicalId));
  const auditService = createCorrectionAuditReadService(
    createInMemoryCorrectionAuditReadRepository(correctionRepo),
  );
  const decisionService = createCorrectionDecisionService(
    createInMemoryCorrectionDecisionRepository(correctionRepo),
    { now: () => historicalDecisionAt },
  );
  return { auditService, decisionService };
}

describe('historical pending first-decision projection', () => {
  it('RED audit record hides a historical first approve from an unsubmitted reviewer', async () => {
    const { auditService } = setup();
    const record = await auditService.getAuditRecord(historicalId, unreadReviewerId);

    expect(record.request_status).toBe('pending');
    expect(record.decision_summary).toEqual({ state: 'pending_blind' });
    expect(record.timeline).toEqual([
      { event: 'submitted', at: submittedAt.toISOString() },
    ]);
    expect(record.updated_at).toBe(submittedAt.toISOString());
    expect(JSON.stringify(record)).not.toContain(historicalDecisionAt.toISOString());
  });

  it('EVIDENCE review context has no activity timestamp for the unsubmitted reviewer', async () => {
    const { decisionService } = setup();
    const review = await decisionService.getReviewContext(historicalId, unreadReviewerId);

    expect(review.request_status).toBe('pending');
    expect(review.viewer_has_submitted).toBe(false);
    expect(review.decision_summary).toEqual({ state: 'pending_blind' });
    expect(review).not.toHaveProperty('updated_at');
    expect(JSON.stringify(review)).not.toContain(historicalDecisionAt.toISOString());
  });

  it('EVIDENCE queue order and cursor follow submitted_at, not the historical updated_at', async () => {
    const { auditService } = setup();
    const page = await auditService.listPollCorrectionAudit(pollId, unreadReviewerId, {
      limit: '1',
    });

    expect(page.items.map((item) => item.request_id)).toEqual([newerId]);
    expect(JSON.stringify(page)).not.toContain(historicalDecisionAt.toISOString());
    const cursor = decodeCorrectionAuditCursor(page.next_cursor ?? '');
    expect(cursor.submittedAt.toISOString()).toBe(newerSubmittedAt.toISOString());
    expect(cursor.requestId).toBe(newerId);
  });
});
