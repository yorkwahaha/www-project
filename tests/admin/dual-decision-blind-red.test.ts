import { describe, expect, it } from 'vitest';
import { createCorrectionAuditReadService } from '../../src/admin/correction-audit-read-service.js';
import { createCorrectionDecisionService } from '../../src/admin/correction-decision-service.js';
import { createCorrectionService } from '../../src/admin/correction-service.js';
import { createInMemoryCorrectionAuditReadRepository } from '../../src/admin/in-memory-correction-audit-read-repository.js';
import { createInMemoryCorrectionDecisionRepository } from '../../src/admin/in-memory-correction-decision-repository.js';
import { createInMemoryCorrectionRepository } from '../../src/admin/in-memory-correction-repository.js';
import { createInMemorySuspendedCorrectionRepository } from '../../src/admin/in-memory-suspended-correction-repository.js';
import { createSuspendedCorrectionService } from '../../src/admin/suspended-correction-service.js';
import {
  CorrectionDecisionAlreadySubmittedError,
  ProposerCannotApproveError,
} from '../../src/admin/errors.js';
import type { PollRow } from '../../src/polls/types.js';

const proposerId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const adminBId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const adminCId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const pollId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const createdAt = new Date('2026-06-15T10:00:00.000Z');
const decisionAt = new Date('2026-06-15T11:00:00.000Z');

function basePoll(status: PollRow['status']): PollRow {
  const now = new Date('2026-06-01T12:00:00.000Z');
  return {
    id: pollId,
    creator_id: '11111111-1111-4111-8111-111111111111',
    title: 'Original Title',
    description: 'Original description',
    category: 'general',
    status,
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

function setup(status: PollRow['status'] = 'active') {
  const correctionRepo = createInMemoryCorrectionRepository();
  correctionRepo.ensureAdmin(proposerId);
  correctionRepo.ensureAdmin(adminBId);
  correctionRepo.ensureAdmin(adminCId);
  correctionRepo.setPoll(basePoll(status));
  const decisionRepo = createInMemoryCorrectionDecisionRepository(correctionRepo);
  let now = createdAt;
  const correctionService = createCorrectionService(correctionRepo, { now: () => now });
  const suspendedService = createSuspendedCorrectionService(
    createInMemorySuspendedCorrectionRepository(correctionRepo),
    { now: () => now },
  );
  const decisionService = createCorrectionDecisionService(decisionRepo, { now: () => now });
  const auditService = createCorrectionAuditReadService(
    createInMemoryCorrectionAuditReadRepository(correctionRepo),
  );
  return {
    correctionRepo,
    correctionService,
    suspendedService,
    decisionService,
    auditService,
    atDecisionTime() {
      now = decisionAt;
    },
  };
}

async function createTitleRequest(
  correctionService: ReturnType<typeof createCorrectionService>,
) {
  const created = await correctionService.createCorrectionRequest({
    adminUserId: proposerId,
    pollId,
    correctionTargetField: 'title',
    proposedText: 'Original Titel',
    reason: 'Typo',
  });
  return created.request_id;
}

function blindAudit(record: {
  request_status: string;
  updated_at: string;
  submitted_at: string;
  decision_summary: unknown;
  timeline: unknown;
}) {
  return {
    request_status: record.request_status,
    updated_at: record.updated_at,
    submitted_at: record.submitted_at,
    decision_summary: record.decision_summary,
    timeline: record.timeline,
  };
}

describe('dual decision blind review RED', () => {
  it('RED first approve does not change the other reviewer audit projection', async () => {
    const { correctionService, decisionService, auditService, atDecisionTime } = setup();
    const requestId = await createTitleRequest(correctionService);
    const before = blindAudit(await auditService.getAuditRecord(requestId, adminCId));
    const listBefore = await auditService.listPollCorrectionAudit(pollId, adminCId);
    const queueBefore = await auditService.listGlobalCorrectionAudit(adminCId, {
      status: 'pending',
    });
    atDecisionTime();

    await decisionService.submitCorrectionDecision(requestId, adminBId, {
      decision: 'approve',
      reason_code: 'OK',
    });

    const review = await decisionService.getReviewContext(requestId, adminCId);
    expect(review.request_status).toBe('pending');
    expect(review.viewer_has_submitted).toBe(false);
    expect(review.decision_summary).toEqual({ state: 'pending_blind' });
    expect(blindAudit(await auditService.getAuditRecord(requestId, adminCId))).toEqual(before);
    expect(await auditService.listPollCorrectionAudit(pollId, adminCId)).toEqual(listBefore);
    expect(await auditService.listGlobalCorrectionAudit(adminCId, { status: 'pending' })).toEqual(
      queueBefore,
    );
  });

  it('RED first reject stays pending and does not restore a suspended poll', async () => {
    const { correctionRepo, suspendedService, decisionService, auditService, atDecisionTime } =
      setup('suspended');
    const created = await suspendedService.createSuspendedCorrectionRequest({
      adminUserId: proposerId,
      pollId,
      correctionTargetField: 'title',
      proposedText: 'Suspended Titel',
      reason: 'Typo',
    });
    const requestId = created.request_id;
    expect(correctionRepo.polls.get(pollId)!.status).toBe('correction_pending');
    const before = blindAudit(await auditService.getAuditRecord(requestId, adminCId));
    atDecisionTime();

    const first = await decisionService.submitCorrectionDecision(requestId, adminBId, {
      decision: 'reject',
      reason_code: 'NO',
    });

    expect(first.request_status).toBe('pending');
    expect(correctionRepo.correctionRequests.get(requestId)!.status).toBe('pending');
    expect(correctionRepo.polls.get(pollId)!.status).toBe('correction_pending');
    expect(correctionRepo.decisionLogs).toHaveLength(1);
    const review = await decisionService.getReviewContext(requestId, adminCId);
    expect(review.request_status).toBe('pending');
    expect(review.poll_status).toBe('correction_pending');
    expect(review.viewer_has_submitted).toBe(false);
    expect(review.decision_summary).toEqual({ state: 'pending_blind' });
    expect(blindAudit(await auditService.getAuditRecord(requestId, adminCId))).toEqual(before);
  });

  it('RED reject then approve is rejected only after the second independent decision', async () => {
    const { correctionRepo, suspendedService, decisionService, atDecisionTime } =
      setup('suspended');
    const created = await suspendedService.createSuspendedCorrectionRequest({
      adminUserId: proposerId,
      pollId,
      correctionTargetField: 'title',
      proposedText: 'Suspended Titel',
      reason: 'Typo',
    });
    atDecisionTime();
    await decisionService.submitCorrectionDecision(created.request_id, adminBId, {
      decision: 'reject',
      reason_code: 'NO',
    });
    expect(correctionRepo.polls.get(pollId)!.status).toBe('correction_pending');

    const second = await decisionService.submitCorrectionDecision(created.request_id, adminCId, {
      decision: 'approve',
      reason_code: 'OK',
    });

    expect(second.request_status).toBe('rejected');
    expect(correctionRepo.decisionLogs).toHaveLength(2);
    expect(correctionRepo.polls.get(pollId)!.status).toBe('suspended');
    const finalView = await decisionService.getReviewContext(created.request_id, adminBId);
    expect(finalView.decision_summary).toEqual({
      approve_count: 1,
      reject_count: 1,
      quorum_met: false,
      is_finalized: true,
    });
  });

  it('RED two rejects finalize only after both reviewers submit', async () => {
    const { correctionRepo, decisionService, correctionService, atDecisionTime } = setup();
    const requestId = await createTitleRequest(correctionService);
    atDecisionTime();
    await decisionService.submitCorrectionDecision(requestId, adminBId, {
      decision: 'reject',
      reason_code: 'NO',
    });
    const second = await decisionService.submitCorrectionDecision(requestId, adminCId, {
      decision: 'reject',
      reason_code: 'NO',
    });

    expect(second.request_status).toBe('rejected');
    expect(correctionRepo.decisionLogs).toHaveLength(2);
    expect(correctionRepo.correctionRequests.get(requestId)!.status).toBe('rejected');
  });

  it('RED approve then reject finalizes rejected without an early single-reject close', async () => {
    const { correctionRepo, decisionService, correctionService, atDecisionTime } = setup();
    const requestId = await createTitleRequest(correctionService);
    atDecisionTime();
    const first = await decisionService.submitCorrectionDecision(requestId, adminBId, {
      decision: 'approve',
      reason_code: 'OK',
    });
    expect(first.request_status).toBe('pending');
    const second = await decisionService.submitCorrectionDecision(requestId, adminCId, {
      decision: 'reject',
      reason_code: 'NO',
    });

    expect(second.request_status).toBe('rejected');
    expect(correctionRepo.decisionLogs).toHaveLength(2);
  });

  it('CONTROL two approves become approved and a repeat submit is rejected', async () => {
    const { correctionRepo, decisionService, correctionService, atDecisionTime } = setup();
    const requestId = await createTitleRequest(correctionService);
    atDecisionTime();
    await decisionService.submitCorrectionDecision(requestId, adminBId, {
      decision: 'approve',
      reason_code: 'OK',
    });
    await expect(
      decisionService.submitCorrectionDecision(requestId, adminBId, {
        decision: 'approve',
        reason_code: 'AGAIN',
      }),
    ).rejects.toBeInstanceOf(CorrectionDecisionAlreadySubmittedError);
    const second = await decisionService.submitCorrectionDecision(requestId, adminCId, {
      decision: 'approve',
      reason_code: 'OK',
    });
    expect(second.request_status).toBe('approved');
    expect(correctionRepo.decisionLogs).toHaveLength(2);
  });

  it('CONTROL proposer still cannot approve', async () => {
    const { decisionService, correctionService, atDecisionTime } = setup();
    const requestId = await createTitleRequest(correctionService);
    atDecisionTime();
    await expect(
      decisionService.submitCorrectionDecision(requestId, proposerId, {
        decision: 'approve',
        reason_code: 'SELF',
      }),
    ).rejects.toBeInstanceOf(ProposerCannotApproveError);
  });
});
