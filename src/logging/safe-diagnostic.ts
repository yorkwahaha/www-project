import {
  payloadContainsForbiddenKey,
  scrubLogPayload,
  scrubOfficialVoteRequestBody,
  scrubReferenceAnswerRequestBody,
} from './scrubber.js';

/**
 * Test-only observation buffer.
 * Production (APP_ENV=production) never retains records.
 * There is no stdout, logger, or APM sink.
 */
const diagnosticSink: unknown[] = [];

/** null follows Vitest; true/false is an explicit test override. */
let testCaptureOverride: boolean | null = null;

function diagnosticCaptureEnabled(): boolean {
  if (process.env.APP_ENV === 'production') {
    return false;
  }
  if (testCaptureOverride !== null) {
    return testCaptureOverride;
  }
  return process.env.VITEST === 'true';
}

/** Test-only: retain subsequent scrubbed diagnostics in memory. */
export function enableDiagnosticCaptureForTests(): void {
  testCaptureOverride = true;
}

/** Test-only: stop retention and drop buffered records. */
export function disableDiagnosticCaptureForTests(): void {
  testCaptureOverride = false;
  diagnosticSink.length = 0;
}

/** Test-only: return to the Vitest default without keeping a forced mode. */
export function resetDiagnosticCaptureModeForTests(): void {
  testCaptureOverride = null;
}

/**
 * Accept a scrubbed diagnostic. Forbidden keys still fail closed.
 * Records are kept only for explicit test observation.
 */
export function emitSafeDiagnostic(scrubbedPayload: unknown): void {
  if (payloadContainsForbiddenKey(scrubbedPayload)) {
    throw new Error('emitSafeDiagnostic: payload must be scrubbed before emission');
  }
  if (!diagnosticCaptureEnabled()) {
    return;
  }
  diagnosticSink.push(scrubbedPayload);
}

export type ReferenceAnswerDiagnosticInput = {
  pollId: string;
  userId: string;
  phase: 'request_received' | 'success' | 'error';
  requestBody?: unknown;
  error?: { code: string; message: string };
};

export type OfficialVoteDiagnosticInput = {
  pollId: string;
  userId: string;
  phase: 'request_received' | 'success' | 'error';
  requestBody?: unknown;
  error?: { code: string; message: string };
};

/** Build and emit a scrubbed Reference Answer diagnostic record. */
export function recordReferenceAnswerDiagnostic(
  input: ReferenceAnswerDiagnosticInput,
): unknown {
  const scrubbedRequest = input.requestBody === undefined
    ? undefined
    : scrubReferenceAnswerRequestBody(input.requestBody);

  const payload = scrubLogPayload(
    {
      route: 'POST /polls/:id/reference-answer',
      poll_id: input.pollId,
      user_id: input.userId,
      phase: input.phase,
      ...(scrubbedRequest === undefined ? {} : { request: scrubbedRequest }),
      ...(input.error === undefined ? {} : { error: input.error }),
    },
    { strict: true },
  );

  emitSafeDiagnostic(payload);
  return payload;
}

/** Build and emit a scrubbed Official Vote diagnostic record. */
export function recordOfficialVoteDiagnostic(
  input: OfficialVoteDiagnosticInput,
): unknown {
  const scrubbedRequest = input.requestBody === undefined
    ? undefined
    : scrubOfficialVoteRequestBody(input.requestBody);

  const payload = scrubLogPayload(
    {
      route: 'POST /polls/:id/vote',
      poll_id: input.pollId,
      user_id: input.userId,
      phase: input.phase,
      ...(scrubbedRequest === undefined ? {} : { request: scrubbedRequest }),
      ...(input.error === undefined ? {} : { error: input.error }),
    },
    { strict: true },
  );

  emitSafeDiagnostic(payload);
  return payload;
}

export type PollReportDiagnosticInput = {
  pollId: string;
  userId: string;
  reasonCode?: string;
  phase: 'request_received' | 'success' | 'error';
  error?: { code: string; message: string };
};

/** Build and emit a poll-report diagnostic. Never include reason_text. */
export function recordPollReportDiagnostic(
  input: PollReportDiagnosticInput,
): unknown {
  const payload = scrubLogPayload(
    {
      route: 'POST /polls/:id/reports',
      poll_id: input.pollId,
      user_id: input.userId,
      phase: input.phase,
      ...(input.reasonCode === undefined ? {} : { reason_code: input.reasonCode }),
      ...(input.error === undefined ? {} : { error: input.error }),
    },
    { strict: true },
  );

  emitSafeDiagnostic(payload);
  return payload;
}

export type JuryDiagnosticInput = {
  pollId: string;
  userId: string;
  phase: 'request_received' | 'success' | 'error';
  error?: { code: string; message: string };
};

/** Jury diagnostic. Never include judgment, reason_text, option fields, or other jurors. */
export function recordJuryDiagnostic(
  input: JuryDiagnosticInput,
): unknown {
  const payload = scrubLogPayload(
    {
      route: 'poll-jury',
      poll_id: input.pollId,
      user_id: input.userId,
      phase: input.phase,
      ...(input.error === undefined ? {} : { error: input.error }),
    },
    { strict: true },
  );

  emitSafeDiagnostic(payload);
  return payload;
}

export type QualityFeedbackDiagnosticInput = {
  pollId: string;
  userId: string;
  phase: 'request_received' | 'success' | 'error';
  error?: { code: string; message: string };
};

/** Quality-feedback diagnostic. Never include feedback_tag. */
export function recordQualityFeedbackDiagnostic(
  input: QualityFeedbackDiagnosticInput,
): unknown {
  const payload = scrubLogPayload(
    {
      route: 'POST /polls/:id/quality-feedback',
      poll_id: input.pollId,
      user_id: input.userId,
      phase: input.phase,
      ...(input.error === undefined ? {} : { error: input.error }),
    },
    { strict: true },
  );

  emitSafeDiagnostic(payload);
  return payload;
}

/** Test-only: read emitted diagnostics. */
export function getDiagnosticRecordsForTests(): readonly unknown[] {
  return diagnosticSink;
}

/** Test-only: reset diagnostic sink between tests. */
export function clearDiagnosticRecordsForTests(): void {
  diagnosticSink.length = 0;
}
