import { randomUUID } from 'node:crypto';
import {
  AbuseReviewError,
  encodeAbuseCaseCursor,
  type AbuseCaseDetail,
  type AbuseReviewActionRow,
  type AbuseReviewCaseRow,
  type AbuseReviewRepository,
} from './review-repository.js';

export type InMemoryAbuseReviewRepository = AbuseReviewRepository & {
  ensureAdmin(adminId: string, status?: string): void;
  seedAuditEvent(eventId: string): void;
};

const TERMINAL_STATUSES = new Set(['dismissed', 'resolved']);

export function createInMemoryAbuseReviewRepository(): InMemoryAbuseReviewRepository {
  const admins = new Map<string, string>();
  const auditEventIds = new Set<string>();
  const cases = new Map<string, AbuseReviewCaseRow>();
  const actionsByCase = new Map<string, AbuseReviewActionRow[]>();
  const eventsByCase = new Map<string, Set<string>>();

  function isActiveAdmin(adminId: string): boolean {
    return admins.get(adminId) === 'active';
  }

  function assertEventsExist(eventIds: string[]): void {
    for (const eventId of new Set(eventIds)) {
      if (!auditEventIds.has(eventId)) {
        throw new AbuseReviewError('EVENT_NOT_FOUND', 'Audit event not found', 400);
      }
    }
  }

  return {
    ensureAdmin(adminId, status = 'active') {
      admins.set(adminId, status);
    },

    seedAuditEvent(eventId) {
      auditEventIds.add(eventId);
    },

    async findActiveAdminByUserId(adminId) {
      return isActiveAdmin(adminId);
    },

    async createCase(input) {
      if (!isActiveAdmin(input.openedByAdminId)) {
        throw new AbuseReviewError('ADMIN_NOT_ACTIVE', 'Active admin is required', 403);
      }
      if (input.appealOfCaseId !== null && !cases.has(input.appealOfCaseId)) {
        throw new AbuseReviewError('CASE_NOT_FOUND', 'Case not found', 404);
      }
      assertEventsExist(input.eventIds);

      const created: AbuseReviewCaseRow = {
        id: randomUUID(),
        case_type: input.caseType,
        status: 'open',
        target_type: input.targetType,
        target_id: input.targetId,
        poll_id: input.pollId,
        opened_by_admin_id: input.openedByAdminId,
        assigned_admin_id: null,
        appeal_of_case_id: input.appealOfCaseId,
        summary: input.summary,
        created_at: input.now,
        updated_at: input.now,
        resolved_at: null,
      };
      cases.set(created.id, created);
      actionsByCase.set(created.id, [
        {
          id: randomUUID(),
          case_id: created.id,
          admin_id: input.openedByAdminId,
          action_type: 'open',
          reason_code: 'case_opened',
          reason_text: input.summary,
          created_at: input.now,
        },
      ]);
      eventsByCase.set(created.id, new Set(input.eventIds));
      return created;
    },

    async listCases(params) {
      const boundedLimit = Math.min(Math.max(Math.floor(params.limit) || 50, 1), 100);
      let cursorCreatedAt: Date | null = null;
      let cursorId: string | null = null;
      if (params.cursor) {
        let parsed: { created_at: string; id: string };
        try {
          parsed = JSON.parse(
            Buffer.from(params.cursor, 'base64url').toString('utf8'),
          ) as { created_at: string; id: string };
        } catch {
          throw new AbuseReviewError('INVALID_CURSOR', 'Invalid cursor', 400);
        }
        cursorCreatedAt = new Date(parsed.created_at);
        cursorId = parsed.id;
        if (Number.isNaN(cursorCreatedAt.getTime()) || typeof cursorId !== 'string') {
          throw new AbuseReviewError('INVALID_CURSOR', 'Invalid cursor', 400);
        }
      }

      const filtered = [...cases.values()]
        .filter((row) => params.status === null || row.status === params.status)
        .filter(
          (row) =>
            cursorCreatedAt === null ||
            row.created_at.getTime() < cursorCreatedAt.getTime() ||
            (row.created_at.getTime() === cursorCreatedAt.getTime() &&
              row.id < (cursorId as string)),
        )
        .sort((a, b) => {
          const byTime = b.created_at.getTime() - a.created_at.getTime();
          return byTime !== 0 ? byTime : b.id.localeCompare(a.id);
        });

      const page = filtered.slice(0, boundedLimit);
      const last = page[page.length - 1];
      return {
        cases: page,
        next_cursor:
          filtered.length > boundedLimit && last ? encodeAbuseCaseCursor(last) : null,
      };
    },

    async getCaseById(caseId): Promise<AbuseCaseDetail | null> {
      const caseRow = cases.get(caseId);
      if (!caseRow) {
        return null;
      }
      return {
        case: caseRow,
        actions: [...(actionsByCase.get(caseId) ?? [])],
        event_ids: [...(eventsByCase.get(caseId) ?? [])],
      };
    },

    async recordAction(input) {
      if (!isActiveAdmin(input.adminId)) {
        throw new AbuseReviewError('ADMIN_NOT_ACTIVE', 'Active admin is required', 403);
      }
      const current = cases.get(input.caseId);
      if (!current) {
        throw new AbuseReviewError('CASE_NOT_FOUND', 'Case not found', 404);
      }
      if (TERMINAL_STATUSES.has(current.status) && input.actionType !== 'appeal_received') {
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
        if (!isActiveAdmin(input.assignedAdminId)) {
          throw new AbuseReviewError(
            'ASSIGNED_ADMIN_NOT_ACTIVE',
            'Assigned admin is not an active admin',
            400,
          );
        }
      }

      let nextStatus = current.status;
      switch (input.actionType) {
        case 'assign':
        case 'request_context':
          nextStatus = 'investigating';
          break;
        case 'warn':
        case 'limit':
        case 'suspend':
        case 'restore':
          nextStatus = 'actioned';
          break;
        case 'escalate':
          nextStatus = current.status === 'open' ? 'investigating' : current.status;
          break;
        case 'dismiss':
          nextStatus = 'dismissed';
          break;
        case 'resolve':
          nextStatus = 'resolved';
          break;
        case 'appeal_received':
          nextStatus = 'appealed';
          break;
      }

      const updated: AbuseReviewCaseRow = {
        ...current,
        status: nextStatus,
        assigned_admin_id: input.assignedAdminId ?? current.assigned_admin_id,
        resolved_at:
          nextStatus === 'dismissed' || nextStatus === 'resolved'
            ? input.now
            : nextStatus === 'appealed'
              ? null
              : current.resolved_at,
        updated_at: input.now,
      };
      cases.set(input.caseId, updated);
      actionsByCase.get(input.caseId)?.push({
        id: randomUUID(),
        case_id: input.caseId,
        admin_id: input.adminId,
        action_type: input.actionType,
        reason_code: input.reasonCode,
        reason_text: input.reasonText,
        created_at: input.now,
      });
      return updated;
    },

    async linkEvents(caseId, eventIds) {
      if (!cases.has(caseId)) {
        throw new AbuseReviewError('CASE_NOT_FOUND', 'Case not found', 404);
      }
      assertEventsExist(eventIds);
      const linkedSet = eventsByCase.get(caseId) ?? new Set<string>();
      eventsByCase.set(caseId, linkedSet);
      let linked = 0;
      for (const eventId of eventIds) {
        if (!linkedSet.has(eventId)) {
          linkedSet.add(eventId);
          linked += 1;
        }
      }
      return { case_id: caseId, linked };
    },
  };
}
