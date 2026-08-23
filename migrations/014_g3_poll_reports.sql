-- G3: community poll reports. Question-level reports only.
-- No option linkage. No ranking. No jury workflow.

CREATE TABLE poll_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  poll_id UUID NOT NULL REFERENCES polls (id) ON DELETE CASCADE,
  reporter_id UUID NOT NULL REFERENCES users (id),
  reason_code TEXT NOT NULL,
  reason_text TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT poll_reports_reason_code_check CHECK (
    reason_code IN (
      'personal_data',
      'hate_or_harassment',
      'category_mismatch',
      'duplicate',
      'misleading_typo',
      'spam_or_ads'
    )
  ),
  CONSTRAINT poll_reports_reason_text_length_check CHECK (
    reason_text IS NULL OR char_length(reason_text) <= 500
  ),
  CONSTRAINT poll_reports_poll_reporter_unique UNIQUE (poll_id, reporter_id)
);

CREATE INDEX poll_reports_poll_reason_idx
  ON poll_reports (poll_id, reason_code);

CREATE INDEX poll_reports_reporter_created_idx
  ON poll_reports (reporter_id, created_at);
