import { describe, expect, it } from 'vitest';
import { createCorrectionApplyService } from '../../src/admin/correction-apply-service.js';
import {
  CorrectionExpiredError,
  CorrectionValidationError,
} from '../../src/admin/errors.js';
import { createInMemoryCorrectionApplyRepository } from '../../src/admin/in-memory-correction-apply-repository.js';
import { createInMemoryCorrectionRepository } from '../../src/admin/in-memory-correction-repository.js';
import { createInMemorySuspendedCorrectionRepository } from '../../src/admin/in-memory-suspended-correction-repository.js';
import { createSuspendedCorrectionApplyService } from '../../src/admin/suspended-correction-apply-service.js';
import type { CorrectionRequestRow } from '../../src/admin/types.js';
import type { PollOptionRow, PollRow } from '../../src/polls/types.js';

const proposerId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const applierId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const pollId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const optionAId = '11111111-1111-4111-8111-111111111111';
const appliedAt = new Date('2026-06-15T10:00:00.000Z');
const expiredAt = new Date('2026-06-14T00:00:00.000Z');
const stillValidAt = new Date('2026-06-22T10:00:00.000Z');

function poll(status: PollRow['status']): PollRow {
  const now = new Date('2026-06-01T12:00:00.000Z');
  return {
    id: pollId,
    creator_id: '33333333-3333-4333-8333-333333333333',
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

function options(): PollOptionRow[] {
  const now = new Date('2026-06-01T12:00:00.000Z');
  return [
    {
      id: optionAId,
      poll_id: pollId,
      option_order: 0,
      option_text: 'Option A label',
      created_at: now,
      updated_at: now,
    },
  ];
}

function request(
  field: 'option_text' | 'title',
  validUntil: Date,
): CorrectionRequestRow {
  return {
    id: 'abababab-abab-4aba-8aba-abababababab',
    poll_id: pollId,
    requester_admin_id: proposerId,
    correction_target_field: field,
    correction_target_id: field === 'option_text' ? optionAId : null,
    original_text: field === 'option_text' ? 'Option A label' : 'Original Title',
    proposed_text: field === 'option_text' ? 'Option A lable' : 'Original Titel',
    reason: 'Historical',
    status: 'approved',
    requires_dual_admin: true,
    spread_score_at_submit: 0,
    spread_score_locked_until: stillValidAt,
    valid_until: validUntil,
    submitted_at: appliedAt,
    created_at: appliedAt,
    updated_at: appliedAt,
  };
}

function normalApply(status: PollRow['status'] = 'active') {
  const correctionRepo = createInMemoryCorrectionRepository();
  correctionRepo.ensureAdmin(proposerId);
  correctionRepo.ensureAdmin(applierId);
  correctionRepo.setPoll(poll(status));
  correctionRepo.setOptions(pollId, options());
  const applyService = createCorrectionApplyService(
    createInMemoryCorrectionApplyRepository(correctionRepo),
    { now: () => appliedAt },
  );
  return { correctionRepo, applyService };
}

function suspendedApply() {
  const correctionRepo = createInMemoryCorrectionRepository();
  correctionRepo.ensureAdmin(proposerId);
  correctionRepo.ensureAdmin(applierId);
  correctionRepo.setPoll(poll('correction_pending'));
  correctionRepo.setOptions(pollId, options());
  const applyService = createSuspendedCorrectionApplyService(
    createInMemorySuspendedCorrectionRepository(correctionRepo),
    { now: () => appliedAt },
  );
  return { correctionRepo, applyService };
}

describe('option_text expiry gate before status writes', () => {
  it('RED normal: expired approved option_text is rejected before expiry is stored', async () => {
    const { correctionRepo, applyService } = normalApply();
    const row = request('option_text', expiredAt);
    correctionRepo.correctionRequests.set(row.id, row);

    await expect(
      applyService.applyCorrectionRequest(row.id, applierId),
    ).rejects.toBeInstanceOf(CorrectionValidationError);

    expect(correctionRepo.correctionRequests.get(row.id)!.status).toBe('approved');
    expect(correctionRepo.polls.get(pollId)!.status).toBe('active');
    expect(correctionRepo.polls.get(pollId)!.title).toBe('Original Title');
    expect(correctionRepo.optionsByPollId.get(pollId)![0]!.option_text).toBe('Option A label');
    expect(correctionRepo.correctionLogs).toHaveLength(0);
  });

  it('CONTROL normal: expired approved title still expires without a text change', async () => {
    const { correctionRepo, applyService } = normalApply();
    const row = request('title', expiredAt);
    correctionRepo.correctionRequests.set(row.id, row);

    await expect(
      applyService.applyCorrectionRequest(row.id, applierId),
    ).rejects.toBeInstanceOf(CorrectionExpiredError);

    expect(correctionRepo.correctionRequests.get(row.id)!.status).toBe('expired');
    expect(correctionRepo.polls.get(pollId)!.title).toBe('Original Title');
    expect(correctionRepo.correctionLogs).toHaveLength(0);
  });

  it('keeps unexpired approved option_text rejected with no status write', async () => {
    const { correctionRepo, applyService } = normalApply();
    const row = request('option_text', stillValidAt);
    correctionRepo.correctionRequests.set(row.id, row);

    await expect(
      applyService.applyCorrectionRequest(row.id, applierId),
    ).rejects.toBeInstanceOf(CorrectionValidationError);

    expect(correctionRepo.correctionRequests.get(row.id)!.status).toBe('approved');
    expect(correctionRepo.optionsByPollId.get(pollId)![0]!.option_text).toBe('Option A label');
    expect(correctionRepo.correctionLogs).toHaveLength(0);
  });

  it('RED suspended: expired approved option_text does not expire or unsuspend', async () => {
    const { correctionRepo, applyService } = suspendedApply();
    const row = request('option_text', expiredAt);
    correctionRepo.correctionRequests.set(row.id, row);

    await expect(
      applyService.applySuspendedCorrectionRequest(row.id, applierId),
    ).rejects.toBeInstanceOf(CorrectionValidationError);

    expect(correctionRepo.correctionRequests.get(row.id)!.status).toBe('approved');
    expect(correctionRepo.polls.get(pollId)!.status).toBe('correction_pending');
    expect(correctionRepo.optionsByPollId.get(pollId)![0]!.option_text).toBe('Option A label');
    expect(correctionRepo.correctionLogs).toHaveLength(0);
    expect(correctionRepo.publicNotices).toHaveLength(0);
    expect(correctionRepo.governanceEvents).toHaveLength(0);
  });

  it('CONTROL suspended: expired approved title still expires and restores suspension', async () => {
    const { correctionRepo, applyService } = suspendedApply();
    const row = request('title', expiredAt);
    correctionRepo.correctionRequests.set(row.id, row);

    await expect(
      applyService.applySuspendedCorrectionRequest(row.id, applierId),
    ).rejects.toBeInstanceOf(CorrectionExpiredError);

    expect(correctionRepo.correctionRequests.get(row.id)!.status).toBe('expired');
    expect(correctionRepo.polls.get(pollId)!.status).toBe('suspended');
    expect(correctionRepo.polls.get(pollId)!.title).toBe('Original Title');
    expect(correctionRepo.correctionLogs).toHaveLength(0);
    expect(correctionRepo.publicNotices).toHaveLength(0);
    expect(correctionRepo.governanceEvents).toHaveLength(0);
  });
});
