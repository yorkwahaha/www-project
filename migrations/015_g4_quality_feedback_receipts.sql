-- G4: quality feedback is bound to a successful official vote.
-- Receipts store only user+poll (one person, one poll, once).
-- Tags stay in poll_quality_feedback_aggregate. No option linkage.

CREATE TABLE poll_quality_feedback_receipts (
  user_id UUID NOT NULL REFERENCES users (id),
  poll_id UUID NOT NULL REFERENCES polls (id) ON DELETE CASCADE,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, poll_id)
);
