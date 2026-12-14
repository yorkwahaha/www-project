import type { Pool, PoolClient } from 'pg';

/**
 * Abuse review queue (migration 013 tables, wired in batch 11).
 *
 * Cases record reviewer decisions only. Recording a `suspend`/`restore`
 * action does NOT change poll or user state in this revision; enforcement
 * side effects are a separate governance design (D-vote-5).
 * Records never contain option/vote-choice data (runbook privacy boundary).
 */

export const ABUSE_CASE_TYPES = [
  'vote_abuse',
  'coordinated_attack',
  'malicious_poll',
  'account_abuse',
  'appeal',
] as const;
export type AbuseCaseType = (typeof ABUSE_CASE_TYPES)[number];

export const ABUSE_CASE_STATUSES = [
  'open',
  'investigating',
  'actioned',
  'dismissed',
  'appealed',
  'resolved',
] as const;
export type AbuseCaseStatus = (typeof ABUSE_CASE_STATUSES)[number];

export const ABUSE_CASE_TARGET_TYPES = [
  'http_client',
  'poll',
  'user',
  'creator',
  'admin',
  'system',
] as const;
export type AbuseCaseTargetType = (typeof ABUSE_CASE_TARGET_TYPES)[number];

export const ABUSE_CASE_ACTION_TYPES = [
  'assign',
  'request_context',
  'warn',
  'limit',
  'suspend',
  'restore',
  'dismiss',
  'escalate',
  'resolve',
  'appeal_received',
] as const;
export type AbuseCaseActionType = (typeof ABUSE_CASE_ACTION_TYPES)[number];

export type AbuseReviewCaseRow = {
  id: string;
  case_type: AbuseCaseType;
  status: AbuseCaseStatus;
  target_type: AbuseCaseTargetType;
  target_id: string | null;
  poll_id: string | null;
  opened_by_admin_id: string | null;
  assigned_admin_id: string | null;
  appeal_of_case_id: string | null;
  summary: string;
  created_at: Date;
  updated_at: Date;
  resolved_at: Date | null;
};

export type AbuseReviewActionRow = {
  id: string;
  case_id: string;
  admin_id: string | null;
  action_type: string;
  reason_code: string;
  reason_text: string;
  created_at: Date;
};

export type CreateAbuseCaseInput = {
  caseType: AbuseCaseType;
  targetType: AbuseCaseTargetType;
  targetId: string | null;
  pollId: string | null;
  summary: string;
  appealOfCaseId: string | null;
  eventIds: string[];
  openedByAdminId: string;
  now: Date;
};

export type RecordAbuseCaseActionInput = {
  caseId: string;
  adminId: string;
  actionType: AbuseCaseActionType;
  reasonCode: string;
  reasonText: string;
  assignedAdminId: string | null;
  now: Date;
};

export type ListAbuseCasesParams = {
  status: AbuseCaseStatus | null;
  limit: number;
  cursor: string | null;
};

export type AbuseCaseDetail = {
  case: AbuseReviewCaseRow;
  actions: AbuseReviewActionRow[];
  event_ids: string[];
};

export class AbuseReviewError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly statusCode: number,
  ) {
    super(message);
    this.name = 'AbuseReviewError';
  }
}

export type AbuseReviewRepository = {
  findActiveAdminByUserId(adminId: string): Promise<boolean>;
  createCase(input: CreateAbuseCaseInput): Promise<AbuseReviewCaseRow>;
  listCases(
    params: ListAbuseCasesParams,
  ): Promise<{ cases: AbuseReviewCaseRow[]; next_cursor: string | null }>;
  getCaseById(caseId: string): Promise<AbuseCaseDetail | null>;
  recordAction(input: RecordAbuseCaseActionInput): Promise<AbuseReviewCaseRow>;
  linkEvents(
    caseId: string,
    eventIds: string[],
  ): Promise<{ case_id: string; linked: number }>;
};

const CASE_COLUMNS = `
  id, case_type, status, target_type, target_id, poll_id,
  opened_by_admin_id, assigned_admin_id, appeal_of_case_id, summary,
  created_at, updated_at, resolved_at`;

const TERMINAL_STATUSES: ReadonlySet<AbuseCaseStatus> = new Set(['dismissed', 'resolved']);

function nextStatusForAction(
  current: AbuseCaseStatus,
  actionType: AbuseCaseActionType,
): AbuseCaseStatus {
  switch (actionType) {
    case 'assign':
    case 'request_context':
      return 'investigating';
    case 'warn':
    case 'limit':
    case 'suspend':
    case 'restore':
      return 'actioned';
    case 'escalate':
      return current === 'open' ? 'investigating' : current;
    case 'dismiss':
      return 'dismissed';
    case 'resolve':
      return 'resolved';
    case 'appeal_received':
      return 'appealed';
  }
}

export function encodeAbuseCaseCursor(row: { created_at: Date; id: string }): string {
  return Buffer.from(JSON.stringify({ created_at: row.created_at.toISOString(), id: row.id }))
    .toString('base64url');
}

function decodeAbuseCaseCursor(cursor: string): { createdAt: Date; id: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
  } catch {
    throw new AbuseReviewError('INVALID_CURSOR', 'Invalid cursor', 400);
  }
  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    typeof (parsed as { created_at?: unknown }).created_at !== 'string' ||
    typeof (parsed as { id?: unknown }).id !== 'string'
  ) {
    throw new AbuseReviewError('INVALID_CURSOR', 'Invalid cursor', 400);
  }
  const createdAt = new Date((parsed as { created_at: string }).created_at);
  if (Number.isNaN(createdAt.getTime())) {
    throw new AbuseReviewError('INVALID_CURSOR', 'Invalid cursor', 400);
  }
  return { createdAt, id: (parsed as { id: string }).id };
}

export function createPgAbuseReviewRepository(pool: Pool): AbuseReviewRepository {
  return {
    findActiveAdminByUserId: (adminId) => findActiveAdmin(pool, adminId),

    async createCase(input) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        if (!(await findActiveAdmin(client, input.openedByAdminId))) {
          throw new AbuseReviewError('ADMIN_NOT_ACTIVE', 'Active admin is required', 403);
        }
        if (input.appealOfCaseId !== null) {
          const appealed = await client.query(
            'SELECT id FROM abuse_review_cases WHERE id = $1',
            [input.appealOfCaseId],
          );
          if (!appealed.rows[0]) {
            throw new AbuseReviewError('CASE_NOT_FOUND', 'Case not found', 404);
          }
        }
        if (input.eventIds.length > 0) {
          await assertAuditEventsExist(client, input.eventIds);
        }
        const inserted = await client.query<AbuseReviewCaseRow>(
          `INSERT INTO abuse_review_cases (
             case_type, status, target_type, target_id, poll_id,
             opened_by_admin_id, appeal_of_case_id, summary, created_at, updated_at
           ) VALUES ($1, 'open', $2, $3, $4, $5, $6, $7, $8, $8)
           RETURNING ${CASE_COLUMNS}`,
          [
            input.caseType,
            input.targetType,
            input.targetId,
            input.pollId,
            input.openedByAdminId,
            input.appealOfCaseId,
            input.summary,
            input.now,
          ],
        );
        const created = inserted.rows[0]!;
        await client.query(
          `INSERT INTO abuse_review_actions (
             case_id, admin_id, action_type, reason_code, reason_text, created_at
           ) VALUES ($1, $2, 'open', 'case_opened', $3, $4)`,
          [created.id, input.openedByAdminId, input.summary, input.now],
        );
        for (const eventId of input.eventIds) {
          await client.query(
            `INSERT INTO abuse_review_case_events (case_id, event_id)
             VALUES ($1, $2) ON CONFLICT DO NOTHING`,
            [created.id, eventId],
          );
        }
        await client.query('COMMIT');
        return created;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw err;
      } finally {
        client.release();
      }
    },

    async listCases(params) {
      const boundedLimit = Math.min(Math.max(Math.floor(params.limit) || 50, 1), 100);
      const cursor = params.cursor ? decodeAbuseCaseCursor(params.cursor) : null;
      const result = await pool.query<AbuseReviewCaseRow>(
        `SELECT ${CASE_COLUMNS}
         FROM abuse_review_cases
         WHERE ($1::text IS NULL OR status = $1)
           AND ($2::timestamptz IS NULL OR (created_at, id) < ($2::timestamptz, $3::uuid))
         ORDER BY created_at DESC, id DESC
         LIMIT $4`,
        [params.status, cursor?.createdAt ?? null, cursor?.id ?? null, boundedLimit + 1],
      );
      const hasMore = result.rows.length > boundedLimit;
      const cases = hasMore ? result.rows.slice(0, boundedLimit) : result.rows;
      const last = cases[cases.length - 1];
      return {
        cases,
        next_cursor: hasMore && last ? encodeAbuseCaseCursor(last) : null,
      };
    },

    async getCaseById(caseId) {
      const found = await pool.query<AbuseReviewCaseRow>(
        `SELECT ${CASE_COLUMNS} FROM abuse_review_cases WHERE id = $1`,
        [caseId],
      );
      const caseRow = found.rows[0];
      if (!caseRow) {
        return null;
      }
      const actions = await pool.query<AbuseReviewActionRow>(
        `SELECT id, case_id, admin_id, action_type, reason_code, reason_text, created_at
         FROM abuse_review_actions
         WHERE case_id = $1
         ORDER BY created_at ASC, id ASC`,
        [caseId],
      );
      const events = await pool.query<{ event_id: string }>(
        `SELECT event_id FROM abuse_review_case_events
         WHERE case_id = $1 ORDER BY linked_at ASC, event_id ASC`,
        [caseId],
      );
      return {
        case: caseRow,
        actions: actions.rows,
        event_ids: events.rows.map((row) => row.event_id),
      };
    },

    async recordAction(input) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        if (!(await findActiveAdmin(client, input.adminId))) {
          throw new AbuseReviewError('ADMIN_NOT_ACTIVE', 'Active admin is required', 403);
        }
        const locked = await client.query<AbuseReviewCaseRow>(
          `SELECT ${CASE_COLUMNS} FROM abuse_review_cases WHERE id = $1 FOR UPDATE`,
          [input.caseId],
        );
        const current = locked.rows[0];
        if (!current) {
          throw new AbuseReviewError('CASE_NOT_FOUND', 'Case not found', 404);
        }
        if (
          TERMINAL_STATUSES.has(current.status) &&
          input.actionType !== 'appeal_received'
        ) {
          throw new AbuseReviewError('CASE_CLOSED', 'Case is closed', 409);
        }
        if (input.actionType === 'assign') {
          if (input.assignedAdminId === null) {
            throw new AbuseReviewError(
              'ASSIGNED_ADMIN_REQUIRED',
              'assigned_admin_id is required for assign actions',
              400,
            );
          }
          if (!(await findActiveAdmin(client, input.assignedAdminId))) {
            throw new AbuseReviewError(
              'ASSIGNED_ADMIN_NOT_ACTIVE',
              'Assigned admin is not an active admin',
              400,
            );
          }
        }
        const nextStatus = nextStatusForAction(current.status, input.actionType);
        const resolvedAt =
          nextStatus === 'dismissed' || nextStatus === 'resolved'
            ? input.now
            : nextStatus === 'appealed'
              ? null
              : current.resolved_at;
        const updated = await client.query<AbuseReviewCaseRow>(
          `UPDATE abuse_review_cases
           SET status = $2,
               assigned_admin_id = COALESCE($3, assigned_admin_id),
               resolved_at = $4,
               updated_at = $5
           WHERE id = $1
           RETURNING ${CASE_COLUMNS}`,
          [input.caseId, nextStatus, input.assignedAdminId, resolvedAt, input.now],
        );
        await client.query(
          `INSERT INTO abuse_review_actions (
             case_id, admin_id, action_type, reason_code, reason_text, created_at
           ) VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            input.caseId,
            input.adminId,
            input.actionType,
            input.reasonCode,
            input.reasonText,
            input.now,
          ],
        );
        await client.query('COMMIT');
        return updated.rows[0]!;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw err;
      } finally {
        client.release();
      }
    },

    async linkEvents(caseId, eventIds) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const found = await client.query(
          'SELECT id FROM abuse_review_cases WHERE id = $1',
          [caseId],
        );
        if (!found.rows[0]) {
          throw new AbuseReviewError('CASE_NOT_FOUND', 'Case not found', 404);
        }
        if (eventIds.length > 0) {
          await assertAuditEventsExist(client, eventIds);
        }
        let linked = 0;
        for (const eventId of eventIds) {
          const result = await client.query(
            `INSERT INTO abuse_review_case_events (case_id, event_id)
             VALUES ($1, $2) ON CONFLICT DO NOTHING`,
            [caseId, eventId],
          );
          linked += result.rowCount ?? 0;
        }
        await client.query('COMMIT');
        return { case_id: caseId, linked };
      } catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw err;
      } finally {
        client.release();
      }
    },
  };
}

async function findActiveAdmin(
  queryable: Pool | PoolClient,
  adminId: string,
): Promise<boolean> {
  const result = await queryable.query(
    `SELECT 1 FROM admin_users WHERE user_id = $1 AND status = 'active'`,
    [adminId],
  );
  return result.rows.length > 0;
}

async function assertAuditEventsExist(
  queryable: Pool | PoolClient,
  eventIds: string[],
): Promise<void> {
  const unique = [...new Set(eventIds)];
  const result = await queryable.query<{ id: string }>(
    'SELECT id FROM abuse_audit_events WHERE id = ANY($1::uuid[])',
    [unique],
  );
  if (result.rows.length !== unique.length) {
    throw new AbuseReviewError('EVENT_NOT_FOUND', 'Audit event not found', 400);
  }
}
