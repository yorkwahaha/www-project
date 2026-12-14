import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import {
  applyMigrations,
  createIntegrationPool,
  truncateBusinessTables,
} from '../helpers/pg-integration.js';
import { createPgAbuseReviewRepository } from '../../src/abuse/review-repository.js';

const adminId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const adminBId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const revokedAdminId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const creatorId = '11111111-1111-4111-8111-111111111111';
const pollId = '44444444-4444-4444-8444-444444444444';

async function seedEvent(pool: ReturnType<typeof createIntegrationPool>): Promise<string> {
  const result = await pool.query<{ id: string }>(
    `INSERT INTO abuse_audit_events (event_type, target_type, severity, metadata)
     VALUES ('rate_limit_exceeded', 'http_client', 'warning', '{}'::jsonb)
     RETURNING id`,
  );
  return result.rows[0]!.id;
}

describe('abuse review PostgreSQL repository', () => {
  const pool = createIntegrationPool();

  beforeAll(async () => {
    await applyMigrations();
  });

  beforeEach(async () => {
    await truncateBusinessTables(pool);
    await pool.query(
      `INSERT INTO users (id, display_name) VALUES
         ($1, 'Creator'), ($2, 'Admin One'), ($3, 'Admin Two'), ($4, 'Revoked Admin')`,
      [creatorId, adminId, adminBId, revokedAdminId],
    );
    await pool.query(
      `INSERT INTO admin_users (user_id, role, status, revoked_at) VALUES
         ($1, 'admin', 'active', NULL),
         ($2, 'admin', 'active', NULL),
         ($3, 'admin', 'revoked', NOW())`,
      [adminId, adminBId, revokedAdminId],
    );
    await pool.query(
      `INSERT INTO polls (id, creator_id, title, category, status, closes_at)
       VALUES ($1, $2, 'Review target poll', 'general', 'active', NOW() + INTERVAL '1 day')`,
      [pollId, creatorId],
    );
  });

  afterAll(async () => {
    await pool.end();
  });

  it('creates a case with linked events and records the reviewer flow transactionally', async () => {
    const repository = createPgAbuseReviewRepository(pool);
    const eventId = await seedEvent(pool);
    const now = new Date('2026-06-06T10:00:00.000Z');

    const created = await repository.createCase({
      caseType: 'vote_abuse',
      targetType: 'poll',
      targetId: null,
      pollId,
      summary: 'Repeated rate-limit events against one poll',
      appealOfCaseId: null,
      eventIds: [eventId],
      openedByAdminId: adminId,
      now,
    });
    expect(created.status).toBe('open');
    expect(created.id).toMatch(/^[0-9a-f-]{36}$/i);

    let detail = await repository.getCaseById(created.id);
    expect(detail?.actions.map((a) => a.action_type)).toEqual(['open']);
    expect(detail?.event_ids).toEqual([eventId]);

    const secondEventId = await seedEvent(pool);
    await expect(repository.linkEvents(created.id, [secondEventId])).resolves.toEqual({
      case_id: created.id,
      linked: 1,
    });
    await expect(repository.linkEvents(created.id, [secondEventId])).resolves.toEqual({
      case_id: created.id,
      linked: 0,
    });

    const assigned = await repository.recordAction({
      caseId: created.id,
      adminId,
      actionType: 'assign',
      reasonCode: 'triage',
      reasonText: 'Assigning to second reviewer',
      assignedAdminId: adminBId,
      now: new Date('2026-06-06T11:00:00.000Z'),
    });
    expect(assigned.status).toBe('investigating');
    expect(assigned.assigned_admin_id).toBe(adminBId);

    const dismissed = await repository.recordAction({
      caseId: created.id,
      adminId: adminBId,
      actionType: 'dismiss',
      reasonCode: 'shared_network',
      reasonText: 'Shared network behavior',
      assignedAdminId: null,
      now: new Date('2026-06-06T12:00:00.000Z'),
    });
    expect(dismissed.status).toBe('dismissed');
    expect(dismissed.resolved_at).not.toBeNull();

    detail = await repository.getCaseById(created.id);
    expect(detail?.actions.map((a) => a.action_type)).toEqual([
      'open',
      'assign',
      'dismiss',
    ]);
    expect(detail?.event_ids).toEqual([eventId, secondEventId]);
  });

  it('rejects non-active acting admins and unknown audit events', async () => {
    const repository = createPgAbuseReviewRepository(pool);
    const now = new Date('2026-06-06T10:00:00.000Z');

    await expect(
      repository.createCase({
        caseType: 'account_abuse',
        targetType: 'user',
        targetId: creatorId,
        pollId: null,
        summary: 'Revoked admin tries to open a case',
        appealOfCaseId: null,
        eventIds: [],
        openedByAdminId: revokedAdminId,
        now,
      }),
    ).rejects.toMatchObject({ code: 'ADMIN_NOT_ACTIVE', statusCode: 403 });

    await expect(
      repository.createCase({
        caseType: 'account_abuse',
        targetType: 'user',
        targetId: creatorId,
        pollId: null,
        summary: 'Links a missing event',
        appealOfCaseId: null,
        eventIds: [randomUUID()],
        openedByAdminId: adminId,
        now,
      }),
    ).rejects.toMatchObject({ code: 'EVENT_NOT_FOUND', statusCode: 400 });

    const listed = await repository.listCases({ status: null, limit: 50, cursor: null });
    expect(listed.cases).toEqual([]);
  });

  it('lists cases by status with cursor pagination', async () => {
    const repository = createPgAbuseReviewRepository(pool);
    const base = new Date('2026-06-06T10:00:00.000Z');
    for (let i = 0; i < 3; i += 1) {
      await repository.createCase({
        caseType: 'malicious_poll',
        targetType: 'poll',
        targetId: null,
        pollId,
        summary: `case ${i}`,
        appealOfCaseId: null,
        eventIds: [],
        openedByAdminId: adminId,
        now: new Date(base.getTime() + i * 1000),
      });
    }

    const page1 = await repository.listCases({ status: 'open', limit: 2, cursor: null });
    expect(page1.cases.map((row) => row.summary)).toEqual(['case 2', 'case 1']);
    expect(page1.next_cursor).not.toBeNull();

    const page2 = await repository.listCases({
      status: 'open',
      limit: 2,
      cursor: page1.next_cursor,
    });
    expect(page2.cases.map((row) => row.summary)).toEqual(['case 0']);
    expect(page2.next_cursor).toBeNull();
  });
});
