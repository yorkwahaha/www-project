import { describe, expect, it } from 'vitest';
import { createInMemoryAbuseReviewRepository } from '../../src/abuse/in-memory-review-repository.js';
import {
  AbuseReviewError,
  type CreateAbuseCaseInput,
} from '../../src/abuse/review-repository.js';

const adminId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const adminBId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const revokedAdminId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const eventId = '11111111-1111-4111-8111-111111111111';
const eventId2 = '22222222-2222-4222-8222-222222222222';
const unknownEventId = '33333333-3333-4333-8333-333333333333';

function baseInput(overrides: Partial<CreateAbuseCaseInput> = {}): CreateAbuseCaseInput {
  return {
    caseType: 'vote_abuse',
    targetType: 'poll',
    targetId: null,
    pollId: '44444444-4444-4444-8444-444444444444',
    summary: 'Repeated rate-limit events against one poll',
    appealOfCaseId: null,
    eventIds: [],
    openedByAdminId: adminId,
    now: new Date('2026-06-06T10:00:00.000Z'),
    ...overrides,
  };
}

function seededRepository() {
  const repository = createInMemoryAbuseReviewRepository();
  repository.ensureAdmin(adminId);
  repository.ensureAdmin(adminBId);
  repository.ensureAdmin(revokedAdminId, 'revoked');
  repository.seedAuditEvent(eventId);
  repository.seedAuditEvent(eventId2);
  return repository;
}

describe('in-memory abuse review repository', () => {
  it('creates a case with an open action and linked audit events', async () => {
    const repository = seededRepository();

    const created = await repository.createCase(
      baseInput({ eventIds: [eventId, eventId2] }),
    );
    expect(created.status).toBe('open');
    expect(created.opened_by_admin_id).toBe(adminId);

    const detail = await repository.getCaseById(created.id);
    expect(detail?.actions).toHaveLength(1);
    expect(detail?.actions[0]).toMatchObject({
      action_type: 'open',
      reason_code: 'case_opened',
      admin_id: adminId,
    });
    expect(detail?.event_ids).toEqual([eventId, eventId2]);
  });

  it('rejects creation by a non-active admin and with unknown audit events', async () => {
    const repository = seededRepository();

    await expect(
      repository.createCase(baseInput({ openedByAdminId: revokedAdminId })),
    ).rejects.toMatchObject({ code: 'ADMIN_NOT_ACTIVE', statusCode: 403 });

    await expect(
      repository.createCase(baseInput({ eventIds: [unknownEventId] })),
    ).rejects.toMatchObject({ code: 'EVENT_NOT_FOUND', statusCode: 400 });

    const listed = await repository.listCases({ status: null, limit: 50, cursor: null });
    expect(listed.cases).toEqual([]);
  });

  it('assign requires an active assignee and moves the case to investigating', async () => {
    const repository = seededRepository();
    const created = await repository.createCase(baseInput());
    const now = new Date('2026-06-06T11:00:00.000Z');

    await expect(
      repository.recordAction({
        caseId: created.id,
        adminId,
        actionType: 'assign',
        reasonCode: 'triage',
        reasonText: 'Assigning',
        assignedAdminId: null,
        now,
      }),
    ).rejects.toMatchObject({ code: 'ASSIGNED_ADMIN_REQUIRED', statusCode: 400 });

    await expect(
      repository.recordAction({
        caseId: created.id,
        adminId,
        actionType: 'assign',
        reasonCode: 'triage',
        reasonText: 'Assigning',
        assignedAdminId: revokedAdminId,
        now,
      }),
    ).rejects.toMatchObject({ code: 'ASSIGNED_ADMIN_NOT_ACTIVE', statusCode: 400 });

    const updated = await repository.recordAction({
      caseId: created.id,
      adminId,
      actionType: 'assign',
      reasonCode: 'triage',
      reasonText: 'Assigning to second reviewer',
      assignedAdminId: adminBId,
      now,
    });
    expect(updated.status).toBe('investigating');
    expect(updated.assigned_admin_id).toBe(adminBId);
  });

  it('terminal states reject further actions except appeal_received, which reopens', async () => {
    const repository = seededRepository();
    const created = await repository.createCase(baseInput());
    const t1 = new Date('2026-06-06T11:00:00.000Z');
    const t2 = new Date('2026-06-06T12:00:00.000Z');
    const t3 = new Date('2026-06-06T13:00:00.000Z');
    const t4 = new Date('2026-06-06T14:00:00.000Z');

    const dismissed = await repository.recordAction({
      caseId: created.id,
      adminId,
      actionType: 'dismiss',
      reasonCode: 'shared_network',
      reasonText: 'Shared network behavior',
      assignedAdminId: null,
      now: t1,
    });
    expect(dismissed.status).toBe('dismissed');
    expect(dismissed.resolved_at).toEqual(t1);

    await expect(
      repository.recordAction({
        caseId: created.id,
        adminId,
        actionType: 'warn',
        reasonCode: 'late',
        reasonText: 'Too late',
        assignedAdminId: null,
        now: t2,
      }),
    ).rejects.toMatchObject({ code: 'CASE_CLOSED', statusCode: 409 });

    const appealed = await repository.recordAction({
      caseId: created.id,
      adminId: adminBId,
      actionType: 'appeal_received',
      reasonCode: 'appeal',
      reasonText: 'Subject appealed the dismissal',
      assignedAdminId: null,
      now: t3,
    });
    expect(appealed.status).toBe('appealed');
    expect(appealed.resolved_at).toBeNull();

    const resolved = await repository.recordAction({
      caseId: created.id,
      adminId: adminBId,
      actionType: 'resolve',
      reasonCode: 'appeal_upheld',
      reasonText: 'Dismissal stands after review',
      assignedAdminId: null,
      now: t4,
    });
    expect(resolved.status).toBe('resolved');
    expect(resolved.resolved_at).toEqual(t4);
  });

  it('lists with status filter and cursor pagination, newest first', async () => {
    const repository = seededRepository();
    await repository.createCase(
      baseInput({ summary: 'first', now: new Date('2026-06-06T10:00:00.000Z') }),
    );
    await repository.createCase(
      baseInput({ summary: 'second', now: new Date('2026-06-06T11:00:00.000Z') }),
    );
    const third = await repository.createCase(
      baseInput({ summary: 'third', now: new Date('2026-06-06T12:00:00.000Z') }),
    );
    await repository.recordAction({
      caseId: third.id,
      adminId,
      actionType: 'dismiss',
      reasonCode: 'no_issue',
      reasonText: 'No issue found',
      assignedAdminId: null,
      now: new Date('2026-06-06T12:30:00.000Z'),
    });

    const page1 = await repository.listCases({ status: null, limit: 2, cursor: null });
    expect(page1.cases.map((row) => row.summary)).toEqual(['third', 'second']);
    expect(page1.next_cursor).not.toBeNull();

    const page2 = await repository.listCases({
      status: null,
      limit: 2,
      cursor: page1.next_cursor,
    });
    expect(page2.cases.map((row) => row.summary)).toEqual(['first']);
    expect(page2.next_cursor).toBeNull();

    const dismissedOnly = await repository.listCases({
      status: 'dismissed',
      limit: 50,
      cursor: null,
    });
    expect(dismissedOnly.cases.map((row) => row.summary)).toEqual(['third']);

    await expect(
      repository.listCases({ status: null, limit: 10, cursor: '!!!not-a-cursor!!!' }),
    ).rejects.toBeInstanceOf(AbuseReviewError);
  });

  it('links events idempotently and validates case and event existence', async () => {
    const repository = seededRepository();
    const created = await repository.createCase(baseInput());

    await expect(repository.linkEvents(created.id, [eventId])).resolves.toEqual({
      case_id: created.id,
      linked: 1,
    });
    await expect(repository.linkEvents(created.id, [eventId])).resolves.toEqual({
      case_id: created.id,
      linked: 0,
    });
    await expect(repository.linkEvents(created.id, [unknownEventId])).rejects.toMatchObject({
      code: 'EVENT_NOT_FOUND',
    });
    await expect(
      repository.linkEvents('99999999-9999-4999-8999-999999999999', [eventId]),
    ).rejects.toMatchObject({ code: 'CASE_NOT_FOUND', statusCode: 404 });
  });
});
