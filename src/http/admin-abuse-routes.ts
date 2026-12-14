import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  ABUSE_CASE_ACTION_TYPES,
  ABUSE_CASE_STATUSES,
  ABUSE_CASE_TARGET_TYPES,
  ABUSE_CASE_TYPES,
  AbuseReviewError,
  type AbuseCaseActionType,
  type AbuseReviewRepository,
} from '../abuse/review-repository.js';
import type { AdminAuth, AdminPrincipal } from './admin-auth.js';
import { AdminRouteError, handleAdminRouteError } from './admin-error.js';
import { readJsonBody, sendJson } from './json.js';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const LIST_QUERY_PARAMS = new Set(['status', 'limit', 'cursor']);
const CREATE_BODY_KEYS = new Set([
  'case_type',
  'target_type',
  'target_id',
  'poll_id',
  'summary',
  'appeal_of_case_id',
  'event_ids',
]);
const ACTION_BODY_KEYS = new Set([
  'action_type',
  'reason_code',
  'reason_text',
  'assigned_admin_id',
]);
const EVENTS_BODY_KEYS = new Set(['event_ids']);

export type AdminAbuseRouteOptions = {
  reviewRepository: AbuseReviewRepository;
  adminAuth: AdminAuth;
  now?: () => Date;
};

type CreateCaseBody = {
  case_type?: unknown;
  target_type?: unknown;
  target_id?: unknown;
  poll_id?: unknown;
  summary?: unknown;
  appeal_of_case_id?: unknown;
  event_ids?: unknown;
};

type ActionBody = {
  action_type?: unknown;
  reason_code?: unknown;
  reason_text?: unknown;
  assigned_admin_id?: unknown;
};

type EventsBody = {
  event_ids?: unknown;
};

export function createAdminAbuseRouteHandlers(options: AdminAbuseRouteOptions) {
  const repository = options.reviewRepository;
  const now = options.now ?? (() => new Date());

  return {
    async handleGetAbuseCases(
      req: IncomingMessage,
      res: ServerResponse,
      principal: AdminPrincipal,
      searchParams: URLSearchParams,
    ): Promise<void> {
      try {
        options.adminAuth.requirePermission(principal, 'abuse:read');
        for (const key of searchParams.keys()) {
          if (!LIST_QUERY_PARAMS.has(key)) {
            throw new AdminRouteError(
              'UNSUPPORTED_QUERY_PARAMS',
              'Unsupported query parameters',
              400,
            );
          }
        }
        const statusRaw = searchParams.get('status');
        let status: (typeof ABUSE_CASE_STATUSES)[number] | null = null;
        if (statusRaw !== null) {
          if (
            !(ABUSE_CASE_STATUSES as readonly string[]).includes(statusRaw)
          ) {
            throw new AdminRouteError('INVALID_STATUS', 'Invalid status', 400);
          }
          status = statusRaw as (typeof ABUSE_CASE_STATUSES)[number];
        }
        const limitRaw = searchParams.get('limit');
        let limit = 50;
        if (limitRaw !== null) {
          const parsed = Number(limitRaw);
          if (!Number.isInteger(parsed) || parsed < 1 || parsed > 100) {
            throw new AdminRouteError('INVALID_LIMIT', 'Invalid limit', 400);
          }
          limit = parsed;
        }
        const result = await repository.listCases({
          status,
          limit,
          cursor: searchParams.get('cursor'),
        });
        sendJson(res, 200, {
          cases: result.cases.map(serializeCase),
          next_cursor: result.next_cursor,
        });
      } catch (err) {
        handleAbuseRouteError(res, err);
      }
    },

    async handlePostAbuseCase(
      req: IncomingMessage,
      res: ServerResponse,
      principal: AdminPrincipal,
    ): Promise<void> {
      try {
        const adminId = options.adminAuth.requirePermission(principal, 'abuse:write');
        const body = await readJsonBody<CreateCaseBody>(req);
        const input = parseCreateCaseBody(body);
        const created = await repository.createCase({
          ...input,
          openedByAdminId: adminId,
          now: now(),
        });
        sendJson(res, 201, { case_id: created.id, status: created.status });
      } catch (err) {
        handleAbuseRouteError(res, err);
      }
    },

    async handleGetAbuseCase(
      _req: IncomingMessage,
      res: ServerResponse,
      principal: AdminPrincipal,
      caseId: string,
    ): Promise<void> {
      try {
        options.adminAuth.requirePermission(principal, 'abuse:read');
        const detail = await repository.getCaseById(caseId);
        if (!detail) {
          throw new AbuseReviewError('CASE_NOT_FOUND', 'Case not found', 404);
        }
        sendJson(res, 200, {
          case: serializeCase(detail.case),
          actions: detail.actions.map((action) => ({
            action_id: action.id,
            admin_id: action.admin_id,
            action_type: action.action_type,
            reason_code: action.reason_code,
            reason_text: action.reason_text,
            created_at: action.created_at.toISOString(),
          })),
          event_ids: detail.event_ids,
        });
      } catch (err) {
        handleAbuseRouteError(res, err);
      }
    },

    async handlePostAbuseCaseAction(
      req: IncomingMessage,
      res: ServerResponse,
      principal: AdminPrincipal,
      caseId: string,
    ): Promise<void> {
      try {
        const adminId = options.adminAuth.requirePermission(principal, 'abuse:write');
        const body = await readJsonBody<ActionBody>(req);
        const input = parseActionBody(body);
        const updated = await repository.recordAction({
          caseId,
          adminId,
          actionType: input.actionType,
          reasonCode: input.reasonCode,
          reasonText: input.reasonText,
          assignedAdminId: input.assignedAdminId,
          now: now(),
        });
        sendJson(res, 200, { case_id: updated.id, status: updated.status });
      } catch (err) {
        handleAbuseRouteError(res, err);
      }
    },

    async handlePostAbuseCaseEvents(
      req: IncomingMessage,
      res: ServerResponse,
      principal: AdminPrincipal,
      caseId: string,
    ): Promise<void> {
      try {
        options.adminAuth.requirePermission(principal, 'abuse:write');
        const body = await readJsonBody<EventsBody>(req);
        const eventIds = parseEventIdsBody(body, EVENTS_BODY_KEYS);
        const result = await repository.linkEvents(caseId, eventIds);
        sendJson(res, 200, result);
      } catch (err) {
        handleAbuseRouteError(res, err);
      }
    },
  };
}

function serializeCase(row: {
  id: string;
  case_type: string;
  status: string;
  target_type: string;
  target_id: string | null;
  poll_id: string | null;
  opened_by_admin_id: string | null;
  assigned_admin_id: string | null;
  appeal_of_case_id: string | null;
  summary: string;
  created_at: Date;
  updated_at: Date;
  resolved_at: Date | null;
}): Record<string, unknown> {
  return {
    case_id: row.id,
    case_type: row.case_type,
    status: row.status,
    target_type: row.target_type,
    target_id: row.target_id,
    poll_id: row.poll_id,
    opened_by_admin_id: row.opened_by_admin_id,
    assigned_admin_id: row.assigned_admin_id,
    appeal_of_case_id: row.appeal_of_case_id,
    summary: row.summary,
    created_at: row.created_at.toISOString(),
    updated_at: row.updated_at.toISOString(),
    resolved_at: row.resolved_at?.toISOString() ?? null,
  };
}

function parseCreateCaseBody(body: CreateCaseBody) {
  if (!isPlainObject(body)) {
    throw invalidBody();
  }
  assertAllowedKeys(body, CREATE_BODY_KEYS);
  const caseType = requireEnum(body.case_type, ABUSE_CASE_TYPES, 'case_type');
  const targetType = requireEnum(body.target_type, ABUSE_CASE_TARGET_TYPES, 'target_type');
  const summary = requireTrimmedString(body.summary, 2000, 'summary');
  const targetId = optionalUuid(body.target_id, 'target_id');
  const pollId = optionalUuid(body.poll_id, 'poll_id');
  const appealOfCaseId = optionalUuid(body.appeal_of_case_id, 'appeal_of_case_id');
  if (appealOfCaseId !== null && caseType !== 'appeal') {
    throw invalidBody('appeal_of_case_id requires case_type appeal');
  }
  const eventIds =
    body.event_ids === undefined ? [] : parseEventIdList(body.event_ids);
  return {
    caseType: caseType as (typeof ABUSE_CASE_TYPES)[number],
    targetType: targetType as (typeof ABUSE_CASE_TARGET_TYPES)[number],
    targetId,
    pollId,
    summary,
    appealOfCaseId,
    eventIds,
  };
}

function parseActionBody(body: ActionBody): {
  actionType: AbuseCaseActionType;
  reasonCode: string;
  reasonText: string;
  assignedAdminId: string | null;
} {
  if (!isPlainObject(body)) {
    throw invalidBody();
  }
  assertAllowedKeys(body, ACTION_BODY_KEYS);
  const actionType = requireEnum(body.action_type, ABUSE_CASE_ACTION_TYPES, 'action_type');
  return {
    actionType: actionType as AbuseCaseActionType,
    reasonCode: requireTrimmedString(body.reason_code, 80, 'reason_code'),
    reasonText: requireTrimmedString(body.reason_text, 4000, 'reason_text'),
    assignedAdminId: optionalUuid(body.assigned_admin_id, 'assigned_admin_id'),
  };
}

function parseEventIdsBody(body: EventsBody, allowedKeys: Set<string>): string[] {
  if (!isPlainObject(body)) {
    throw invalidBody();
  }
  assertAllowedKeys(body, allowedKeys);
  if (body.event_ids === undefined) {
    throw invalidBody('event_ids is required');
  }
  return parseEventIdList(body.event_ids);
}

function parseEventIdList(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > 100) {
    throw invalidBody('event_ids must be an array of at most 100 ids');
  }
  const ids: string[] = [];
  for (const entry of value) {
    if (typeof entry !== 'string' || !UUID_PATTERN.test(entry)) {
      throw invalidBody('event_ids entries must be UUIDs');
    }
    ids.push(entry);
  }
  return [...new Set(ids)];
}

function optionalUuid(value: unknown, field: string): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== 'string' || !UUID_PATTERN.test(value)) {
    throw invalidBody(`${field} must be a UUID`);
  }
  return value;
}

function requireEnum(
  value: unknown,
  allowed: readonly string[],
  field: string,
): string {
  if (typeof value !== 'string' || !allowed.includes(value)) {
    throw invalidBody(`${field} is invalid`);
  }
  return value;
}

function requireTrimmedString(value: unknown, maxLength: number, field: string): string {
  if (typeof value !== 'string') {
    throw invalidBody(`${field} is required`);
  }
  const trimmed = value.trim();
  if (trimmed.length < 1 || trimmed.length > maxLength) {
    throw invalidBody(`${field} length is invalid`);
  }
  return trimmed;
}

function assertAllowedKeys(body: Record<string, unknown>, allowed: Set<string>): void {
  for (const key of Object.keys(body)) {
    if (!allowed.has(key)) {
      throw invalidBody(`unsupported field: ${key}`);
    }
  }
}

function invalidBody(message = 'Invalid request body'): AdminRouteError {
  return new AdminRouteError('INVALID_BODY', message, 400);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function handleAbuseRouteError(res: ServerResponse, err: unknown): void {
  if (err instanceof AbuseReviewError) {
    sendJson(res, err.statusCode, { error: err.code, message: err.message });
    return;
  }
  handleAdminRouteError(res, err);
}
