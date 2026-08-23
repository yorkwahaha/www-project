-- G5: public governance event log.
-- Stores only poll id, rule/action codes, emergency flag, and time.
-- No reporter, juror, option, vote count, risk score, or free text.

CREATE TABLE public_governance_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  poll_id UUID NOT NULL REFERENCES polls (id) ON DELETE CASCADE,
  rule_code TEXT NOT NULL,
  action_code TEXT NOT NULL,
  is_emergency BOOLEAN NOT NULL DEFAULT FALSE,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT public_governance_events_rule_code_check CHECK (
    rule_code IN (
      'admin_typo_correction',
      'emergency_safety',
      'community_report_jury'
    )
  ),
  CONSTRAINT public_governance_events_action_code_check CHECK (
    action_code IN (
      'applied',
      'poll_hidden',
      'poll_restored',
      'upheld',
      'rejected'
    )
  )
);

CREATE INDEX public_governance_events_occurred_at_idx
  ON public_governance_events (occurred_at DESC, id DESC);

CREATE INDEX public_governance_events_poll_id_occurred_at_idx
  ON public_governance_events (poll_id, occurred_at DESC, id DESC);
