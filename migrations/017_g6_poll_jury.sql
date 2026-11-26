-- G6: poll jury sampling and blind judgments.
-- Stores juror user_id and judgment only. No option linkage. No ranking.

CREATE TABLE poll_jury_cases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  poll_id UUID NOT NULL REFERENCES polls (id) ON DELETE CASCADE,
  reason_code TEXT NOT NULL,
  round INTEGER NOT NULL,
  status TEXT NOT NULL,
  outcome TEXT,
  opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  CONSTRAINT poll_jury_cases_reason_code_check CHECK (
    reason_code IN (
      'personal_data',
      'hate_or_harassment',
      'category_mismatch',
      'duplicate',
      'misleading_typo',
      'spam_or_ads'
    )
  ),
  CONSTRAINT poll_jury_cases_round_check CHECK (round IN (1, 2)),
  CONSTRAINT poll_jury_cases_status_check CHECK (status IN ('open', 'completed')),
  CONSTRAINT poll_jury_cases_outcome_check CHECK (
    outcome IS NULL
    OR outcome IN ('upheld', 'rejected')
  ),
  CONSTRAINT poll_jury_cases_poll_reason_round_unique UNIQUE (poll_id, reason_code, round)
);

CREATE TABLE poll_jury_seats (
  case_id UUID NOT NULL REFERENCES poll_jury_cases (id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users (id),
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (case_id, user_id)
);

CREATE TABLE poll_jury_judgments (
  case_id UUID NOT NULL REFERENCES poll_jury_cases (id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users (id),
  judgment TEXT NOT NULL,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (case_id, user_id),
  CONSTRAINT poll_jury_judgments_judgment_check CHECK (
    judgment IN ('uphold', 'reject', 'insufficient')
  ),
  CONSTRAINT poll_jury_judgments_seat_fk
    FOREIGN KEY (case_id, user_id) REFERENCES poll_jury_seats (case_id, user_id)
);

CREATE INDEX poll_jury_seats_user_id_idx
  ON poll_jury_seats (user_id);

CREATE INDEX poll_jury_cases_poll_id_status_idx
  ON poll_jury_cases (poll_id, status);
