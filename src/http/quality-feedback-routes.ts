import type { IncomingMessage, ServerResponse } from 'node:http';
import { recordQualityFeedbackDiagnostic } from '../logging/safe-diagnostic.js';
import { PollError, PollValidationError } from '../polls/errors.js';
import type { PollService } from '../polls/service.js';
import {
  QUALITY_FEEDBACK_TAGS,
  type QualityFeedbackTag,
} from '../polls/types.js';
import { readJsonBody, sendJson } from './json.js';

type QualityFeedbackBody = {
  feedback_tag?: unknown;
};

const FEEDBACK_TAG_SET = new Set<string>(QUALITY_FEEDBACK_TAGS);
const INVALID_BODY_MESSAGE = 'Quality feedback body must contain only feedback_tag';
const INVALID_TAG_MESSAGE = 'Quality feedback tag is invalid';

export async function handlePostQualityFeedback(
  req: IncomingMessage,
  res: ServerResponse,
  pollId: string,
  pollService: PollService,
  requirePublicVoteUserAuth: (req: IncomingMessage) => Promise<string>,
): Promise<void> {
  let userId: string | undefined;
  try {
    userId = await requirePublicVoteUserAuth(req);
    const body = await readJsonBody<QualityFeedbackBody>(req);
    const feedbackTag = parseQualityFeedbackTag(body);

    recordQualityFeedbackDiagnostic({
      pollId,
      userId,
      phase: 'request_received',
    });

    const result = await pollService.submitQualityFeedback(pollId, userId, feedbackTag);

    recordQualityFeedbackDiagnostic({
      pollId,
      userId,
      phase: 'success',
    });
    sendJson(res, 201, result);
  } catch (err) {
    handleQualityFeedbackRouteError(res, err, { pollId, userId });
  }
}

function parseQualityFeedbackTag(body: QualityFeedbackBody): QualityFeedbackTag {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new PollValidationError(INVALID_BODY_MESSAGE);
  }
  const keys = Object.keys(body);
  if (keys.length !== 1 || keys[0] !== 'feedback_tag') {
    throw new PollValidationError(INVALID_BODY_MESSAGE);
  }
  const value = body.feedback_tag;
  if (typeof value !== 'string' || value.trim() === '') {
    throw new PollValidationError(INVALID_TAG_MESSAGE);
  }
  if (!FEEDBACK_TAG_SET.has(value)) {
    throw new PollValidationError(INVALID_TAG_MESSAGE);
  }
  return value as QualityFeedbackTag;
}

function handleQualityFeedbackRouteError(
  res: ServerResponse,
  err: unknown,
  ctx: { pollId: string; userId?: string },
): void {
  const response = mapRouteError(err);
  recordQualityFeedbackDiagnostic({
    pollId: ctx.pollId,
    userId: ctx.userId ?? 'unknown',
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
