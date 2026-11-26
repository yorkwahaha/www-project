import { describe, expect, it } from 'vitest';
import { createCorrectionDecisionService } from '../../src/admin/correction-decision-service.js';
import { createCorrectionService } from '../../src/admin/correction-service.js';
import { createInMemoryCorrectionDecisionRepository } from '../../src/admin/in-memory-correction-decision-repository.js';
import { createInMemoryCorrectionRepository } from '../../src/admin/in-memory-correction-repository.js';
import { createInMemorySuspendedCorrectionRepository } from '../../src/admin/in-memory-suspended-correction-repository.js';
import { createSuspendedCorrectionService } from '../../src/admin/suspended-correction-service.js';
import { ProposerCannotApproveError } from '../../src/admin/errors.js';
import { POLL_CORRECTION_REQUEST_TARGET_TYPE } from '../../src/admin/types.js';
import type { AdminDecisionRow, CorrectionRequestRow } from '../../src/admin/types.js';
import type { PollRow } from '../../src/polls/types.js';

const proposerId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const adminBId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const adminCId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const pollId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const now = new Date('2026-06-15T10:00:00.000Z');
const validUntil = new Date('2026-06-22T10:00:00.000Z');

function basePoll(status: PollRow['status']): PollRow {
  const created = new Date('2026-06-01T12:00:00.000Z');
  return {
    id: pollId,
    creator_id: '11111111-1111-4111-8111-111111111111',
    title: 'Original Title',
    description: 'Original description',
    category: 'general',
    status,
    public_lifecycle_state: 'collecting',
    eligible_rule_id: null,
    published_at: created,
    archived_at: null,
    closes_at: new Date('2026-12-31T12:00:00.000Z'),
    revealed_at: null,
    public_lock_ends_at: null,
    cancelled_at: null,
    unpublished_at: null,
    deleted_at: null,
    created_at: created,
    updated_at: created,
  };
}

function setup(status: PollRow['status'] = 'active') {
  const correctionRepo = createInMemoryCorrectionRepository();
  correctionRepo.ensureAdmin(proposerId);
  correctionRepo.ensureAdmin(adminBId);
  correctionRepo.ensureAdmin(adminCId);
  correctionRepo.setPoll(basePoll(status));
  const decisionRepo = createInMemoryCorrectionDecisionRepository(correctionRepo);
  const correctionService = createCorrectionService(correctionRepo, { now: () => now });
  const suspendedService = createSuspendedCorrectionService(
    createInMemorySuspendedCorrectionRepository(correctionRepo),
    { now: () => now },
  );
  const decisionService = createCorrectionDecisionService(decisionRepo, { now: () => now });
  return { correctionRepo, decisionRepo, correctionService, suspendedService, decisionService };
}

async function createTitle(correctionService: ReturnType<typeof createCorrectionService>) {
  const created = await correctionService.createCorrectionRequest({
    adminUserId: proposerId,
    pollId,
    correctionTargetField: 'title',
    proposedText: 'Original Titel',
    reason: 'Typo',
  });
  return created.request_id;
}

describe('proposer cannot decide RED', () => {
  it('CONTROL proposer approve writes nothing', async () => {
    const { correctionRepo, decisionService, correctionService } = setup();
    const requestId = await createTitle(correctionService);
    const updatedAt = correctionRepo.correctionRequests.get(requestId)!.updated_at.toISOString();

    await expect(
      decisionService.submitCorrectionDecision(requestId, proposerId, {
        decision: 'approve',
        reason_code: 'SELF',
      }),
    ).rejects.toBeInstanceOf(ProposerCannotApproveError);

    expect(correctionRepo.decisionLogs).toHaveLength(0);
    expect(correctionRepo.correctionRequests.get(requestId)!.status).toBe('pending');
    expect(correctionRepo.correctionRequests.get(requestId)!.updated_at.toISOString()).toBe(
      updatedAt,
    );
  });

  it('RED proposer reject is refused before any decision log, status, or restore', async () => {
    const { correctionRepo, suspendedService, decisionService, decisionRepo } = setup('suspended');
    const created = await suspendedService.createSuspendedCorrectionRequest({
      adminUserId: proposerId,
      pollId,
      correctionTargetField: 'title',
      proposedText: 'Suspended Titel',
      reason: 'Typo',
    });
    const requestId = created.request_id;
    const updatedAt = correctionRepo.correctionRequests.get(requestId)!.updated_at.toISOString();
    expect(correctionRepo.polls.get(pollId)!.status).toBe('correction_pending');

    await expect(
      decisionRepo.submitCorrectionDecisionAtomic({
        requestId,
        adminId: proposerId,
        decision: 'reject',
        reason_code: 'SELF',
        reason_text: '',
        submittedAt: now,
      }),
    ).rejects.toMatchObject({ statusCode: 403 });

    expect(correctionRepo.decisionLogs).toHaveLength(0);
    expect(correctionRepo.correctionRequests.get(requestId)!.status).toBe('pending');
    expect(correctionRepo.correctionRequests.get(requestId)!.updated_at.toISOString()).toBe(
      updatedAt,
    );
    expect(correctionRepo.polls.get(pollId)!.status).toBe('correction_pending');
  });

  it('RED a historical proposer approve does not count toward quorum', async () => {
    const { correctionRepo, decisionService } = setup();
    const requestId = '11111111-1111-4111-8111-111111111111';
    const request: CorrectionRequestRow = {
      id: requestId,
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
      submitted_at: now,
      created_at: now,
      updated_at: now,
    };
    correctionRepo.correctionRequests.set(requestId, request);
    const historical: AdminDecisionRow = {
      id: 'abababab-abab-4aba-8aba-abababababab',
      admin_id: proposerId,
      target_type: POLL_CORRECTION_REQUEST_TARGET_TYPE,
      target_id: requestId,
      decision: 'approve',
      reason_code: 'OLD',
      reason_text: '',
      submitted_at: now,
      metadata_json: {},
      created_at: now,
    };
    correctionRepo.decisionLogs.push(historical);

    const first = await decisionService.submitCorrectionDecision(requestId, adminBId, {
      decision: 'approve',
      reason_code: 'OK',
    });
    expect(first.request_status).toBe('pending');
    expect(correctionRepo.correctionRequests.get(requestId)!.updated_at.toISOString()).toBe(
      now.toISOString(),
    );

    const second = await decisionService.submitCorrectionDecision(requestId, adminCId, {
      decision: 'approve',
      reason_code: 'OK',
    });
    expect(second.request_status).toBe('approved');
    expect(correctionRepo.polls.get(pollId)!.status).toBe('active');
  });
});
