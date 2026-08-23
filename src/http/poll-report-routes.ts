import type { IncomingMessage, ServerResponse } from 'node:http';
import { recordPollReportDiagnostic } from '../logging/safe-diagnostic.js';
import { PollError, PollValidationError } from '../polls/errors.js';
import type { PollService } from '../polls/service.js';
import {
  POLL_REPORT_REASON_CODES,
  type PollReportReasonCode,
} from '../polls/types.js';
import { readJsonBody, sendJson } from './json.js';

type PollReportBody = {
  reason_code?: unknown;
  reason_text?: unknown;
};

const REASON_CODE_SET = new Set<string>(POLL_REPORT_REASON_CODES);
const INVALID_BODY_MESSAGE = 'Report body must contain only reason_code and optional reason_text';
const INVALID_REASON_MESSAGE = '請選擇有效的檢舉理由。';
const REASON_TEXT_TOO_LONG_MESSAGE = '補充說明最多 500 字。';
const REASON_TEXT_MAX_LENGTH = 500;

export async function handlePostPollReport(
  req: IncomingMessage,
  res: ServerResponse,
  pollId: string,
  pollService: PollService,
  requirePublicVoteUserAuth: (req: IncomingMessage) => Promise<string>,
): Promise<void> {
  let userId: string | undefined;
  let reasonCode: PollReportReasonCode | undefined;

  try {
    userId = await requirePublicVoteUserAuth(req);
    const body = await readJsonBody<PollReportBody>(req);
    const parsed = parsePollReportBody(body);
    reasonCode = parsed.reasonCode;

    recordPollReportDiagnostic({
      pollId,
      userId,
      reasonCode,
      phase: 'request_received',
    });

    const result = await pollService.submitPollReport(
      pollId,
      userId,
      parsed.reasonCode,
      parsed.reasonText,
    );

    recordPollReportDiagnostic({
      pollId,
      userId,
      reasonCode,
      phase: 'success',
    });

    sendJson(res, 201, result);
  } catch (err) {
    handlePollReportRouteError(res, err, { pollId, userId, reasonCode });
  }
}

function parsePollReportBody(body: PollReportBody): {
  reasonCode: PollReportReasonCode;
  reasonText: string | null;
} {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new PollValidationError(INVALID_BODY_MESSAGE);
  }
  const keys = Object.keys(body);
  if (
    keys.length < 1 ||
    keys.length > 2 ||
    !keys.includes('reason_code') ||
    keys.some((key) => key !== 'reason_code' && key !== 'reason_text')
  ) {
    throw new PollValidationError(INVALID_BODY_MESSAGE);
  }
  const reasonCode = body.reason_code;
  if (typeof reasonCode !== 'string' || !REASON_CODE_SET.has(reasonCode)) {
    throw new PollValidationError(INVALID_REASON_MESSAGE);
  }

  let reasonText: string | null = null;
  if (keys.includes('reason_text')) {
    if (typeof body.reason_text !== 'string') {
      throw new PollValidationError(INVALID_BODY_MESSAGE);
    }
    const trimmed = body.reason_text.trim();
    if (trimmed.length > REASON_TEXT_MAX_LENGTH) {
      throw new PollValidationError(REASON_TEXT_TOO_LONG_MESSAGE);
    }
    reasonText = trimmed === '' ? null : trimmed;
  }

  return {
    reasonCode: reasonCode as PollReportReasonCode,
    reasonText,
  };
}

function handlePollReportRouteError(
  res: ServerResponse,
  err: unknown,
  ctx: {
    pollId: string;
    userId?: string;
    reasonCode?: PollReportReasonCode;
  },
): void {
  const response = mapRouteError(err);
  recordPollReportDiagnostic({
    pollId: ctx.pollId,
    userId: ctx.userId ?? 'unknown',
    reasonCode: ctx.reasonCode,
    phase: 'error',
    error: { code: response.error, message: response.message },
  });
  sendJson(res, response.statusCode, {
    error: response.error,
    message: response.message,
  });
}

function mapRouteError(err: unknown): {
  statusCode: number;
  error: string;
  message: string;
} {
  if (err instanceof PollError) {
    return { statusCode: err.statusCode, error: err.code, message: err.message };
  }
  if (err instanceof SyntaxError) {
    return { statusCode: 400, error: 'INVALID_JSON', message: 'Invalid JSON body' };
  }
  return { statusCode: 500, error: 'INTERNAL_ERROR', message: 'Internal server error' };
}
