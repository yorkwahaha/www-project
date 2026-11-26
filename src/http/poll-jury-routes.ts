import type { IncomingMessage, ServerResponse } from 'node:http';
import { recordJuryDiagnostic } from '../logging/safe-diagnostic.js';
import { PollError, PollValidationError } from '../polls/errors.js';
import { isJuryJudgment } from '../polls/jury.js';
import type { PollService } from '../polls/service.js';
import type { JuryJudgment } from '../polls/types.js';
import { readJsonBody, sendJson } from './json.js';

type JuryJudgmentBody = {
  judgment?: unknown;
};

const INVALID_BODY_MESSAGE = 'Jury judgment body must contain only judgment';
const INVALID_JUDGMENT_MESSAGE = '請選擇有效的陪審判定。';

export async function handleListJuryAssignments(
  req: IncomingMessage,
  res: ServerResponse,
  pollService: PollService,
  requirePublicVoteUserAuth: (req: IncomingMessage) => Promise<string>,
): Promise<void> {
  let userId: string | undefined;
  try {
    userId = await requirePublicVoteUserAuth(req);
    const assignments = await pollService.listJuryAssignments(userId);
    res.setHeader('Cache-Control', 'no-store');
    sendJson(res, 200, { assignments });
  } catch (err) {
    handleJuryRouteError(res, err, { pollId: '', userId });
  }
}

export async function handleGetJuryAssignment(
  req: IncomingMessage,
  res: ServerResponse,
  pollId: string,
  pollService: PollService,
  requirePublicVoteUserAuth: (req: IncomingMessage) => Promise<string>,
): Promise<void> {
  let userId: string | undefined;
  try {
    userId = await requirePublicVoteUserAuth(req);
    recordJuryDiagnostic({
      pollId,
      userId,
      phase: 'request_received',
    });
    const result = await pollService.getJuryAssignment(pollId, userId);
    recordJuryDiagnostic({
      pollId,
      userId,
      phase: 'success',
    });
    res.setHeader('Cache-Control', 'no-store');
    sendJson(res, 200, result);
  } catch (err) {
    handleJuryRouteError(res, err, { pollId, userId });
  }
}

export async function handlePostJuryJudgment(
  req: IncomingMessage,
  res: ServerResponse,
  pollId: string,
  pollService: PollService,
  requirePublicVoteUserAuth: (req: IncomingMessage) => Promise<string>,
): Promise<void> {
  let userId: string | undefined;
  try {
    userId = await requirePublicVoteUserAuth(req);
    const body = await readJsonBody<JuryJudgmentBody>(req);
    const judgment = parseJuryJudgmentBody(body);
    recordJuryDiagnostic({
      pollId,
      userId,
      phase: 'request_received',
    });
    const result = await pollService.submitJuryJudgment(pollId, userId, judgment);
    recordJuryDiagnostic({
      pollId,
      userId,
      phase: 'success',
    });
    sendJson(res, 201, result);
  } catch (err) {
    handleJuryRouteError(res, err, { pollId, userId });
  }
}

function parseJuryJudgmentBody(body: JuryJudgmentBody): JuryJudgment {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new PollValidationError(INVALID_BODY_MESSAGE);
  }
  const keys = Object.keys(body);
  if (keys.length !== 1 || keys[0] !== 'judgment') {
    throw new PollValidationError(INVALID_BODY_MESSAGE);
  }
  const value = body.judgment;
  if (typeof value !== 'string' || !isJuryJudgment(value)) {
    throw new PollValidationError(INVALID_JUDGMENT_MESSAGE);
  }
  return value;
}

function handleJuryRouteError(
  res: ServerResponse,
  err: unknown,
  ctx: { pollId: string; userId?: string },
): void {
  const response = mapRouteError(err);
  if (ctx.pollId) {
    recordJuryDiagnostic({
      pollId: ctx.pollId,
      userId: ctx.userId ?? 'unknown',
      phase: 'error',
      error: { code: response.error, message: response.message },
    });
  }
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
