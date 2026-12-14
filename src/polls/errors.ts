export class PollError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly statusCode: number = 400,
  ) {
    super(message);
    this.name = 'PollError';
  }
}

export class PollNotFoundError extends PollError {
  constructor(message = 'Poll not found') {
    super('POLL_NOT_FOUND', message, 404);
  }
}

export class PollForbiddenError extends PollError {
  constructor(message = 'Forbidden') {
    super('POLL_FORBIDDEN', message, 403);
  }
}

export class PollValidationError extends PollError {
  constructor(message: string) {
    super('POLL_VALIDATION', message, 400);
  }
}

export class PollLifecycleConflictError extends PollError {
  constructor(message = 'Poll lifecycle transition is not allowed') {
    super('LIFECYCLE_CONFLICT', message, 409);
  }
}

export class PollAlreadyCancelledError extends PollError {
  constructor(message = 'Poll is already cancelled') {
    super('ALREADY_CANCELLED', message, 409);
  }
}

export class PollAlreadyUnpublishedError extends PollError {
  constructor(message = 'Poll is already unpublished') {
    super('ALREADY_UNPUBLISHED', message, 409);
  }
}

export class PollLockedPeriodConflictError extends PollError {
  constructor(message = 'Poll public lock period has not ended') {
    super('LOCKED_PERIOD_CONFLICT', message, 409);
  }
}

export class InvalidFeedLimitError extends PollError {
  constructor(message = 'Feed limit must be an integer from 1 to 50') {
    super('INVALID_FEED_LIMIT', message, 400);
  }
}

export class InvalidFeedQueryError extends PollError {
  constructor(message = 'Feed query must be at most 100 characters') {
    super('INVALID_FEED_QUERY', message, 400);
  }
}

export class InvalidFeedCursorError extends PollError {
  constructor(message = 'Invalid feed cursor') {
    super('INVALID_FEED_CURSOR', message, 400);
  }
}

export class ReferenceAnswerDuplicateError extends PollError {
  constructor(message = 'Reference Answer already recorded for this poll') {
    super('REFERENCE_ANSWER_DUPLICATE', message, 409);
  }
}

export class OfficialVoteDuplicateError extends PollError {
  constructor(message = 'Official Vote already recorded for this poll') {
    super('OFFICIAL_VOTE_DUPLICATE', message, 409);
  }
}

/** Creator cannot edit poll content after publish (Phase 1+). */
export class PublishedPollImmutableError extends PollError {
  constructor(message = 'Published polls cannot be edited by the creator') {
    super('PUBLISHED_POLL_IMMUTABLE', message, 403);
  }
}

export class PollReportDuplicateError extends PollError {
  constructor(message = '此問卷你已經檢舉過。') {
    super('POLL_REPORT_DUPLICATE', message, 409);
  }
}

export class PollReportDailyLimitError extends PollError {
  constructor(message = '今日檢舉次數已達上限。') {
    super('POLL_REPORT_DAILY_LIMIT', message, 429);
  }
}

export class JuryNotAssignedError extends PollError {
  constructor(message = '你不是本題的陪審成員。') {
    super('JURY_NOT_ASSIGNED', message, 403);
  }
}

export class JuryJudgmentDuplicateError extends PollError {
  constructor(message = '此陪審判定你已經送出。') {
    super('JURY_JUDGMENT_DUPLICATE', message, 409);
  }
}

export class JuryJudgmentInvalidError extends PollError {
  constructor(message = '請選擇有效的陪審判定。') {
    super('JURY_JUDGMENT_INVALID', message, 400);
  }
}

export class QualityFeedbackNotVotedError extends PollError {
  constructor(message = '需先完成正式投票才能回饋。') {
    super('QUALITY_FEEDBACK_NOT_VOTED', message, 403);
  }
}

export class QualityFeedbackDuplicateError extends PollError {
  constructor(message = '此問卷你已經回饋過。') {
    super('QUALITY_FEEDBACK_DUPLICATE', message, 409);
  }
}
export class JuryResampleExhaustedError extends PollError {
  constructor(message = '陪審候選抽樣檢查上限已達，請稍後再試。') {
    super('JURY_RESAMPLE_EXHAUSTED', message, 500);
  }
}

export class JurySeatVerificationError extends PollError {
  constructor(message = '陪審席次寫入資格複核未通過，請稍後再試。') {
    super('JURY_SEAT_VERIFICATION_FAILED', message, 409);
  }
}
