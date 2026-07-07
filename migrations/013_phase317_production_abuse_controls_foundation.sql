-- Phase 317: production abuse controls foundation.
-- Shared HTTP rate-limit counters plus coarse abuse audit and manual review workflow.

CREATE TABLE http_rate_limit_counters (
  bucket TEXT NOT NULL,
  client_key_sha256 TEXT NOT NULL,
  window_start_ms BIGINT NOT NULL,
  request_count INTEGER NOT NULL DEFAULT 1,
  expires_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT http_rate_limit_counters_bucket_check
    CHECK (bucket IN ('auth', 'account_write', 'creator_write', 'poll_write', 'admin_write')),
  CONSTRAINT http_rate_limit_counters_key_hash_check
    CHECK (client_key_sha256 ~ '^[0-9a-f]{64}$'),
  CONSTRAINT http_rate_limit_counters_window_start_check
    CHECK (window_start_ms >= 0),
  CONSTRAINT http_rate_limit_counters_request_count_check
    CHECK (request_count > 0),
  CONSTRAINT http_rate_limit_counters_primary
    PRIMARY KEY (bucket, client_key_sha256)
);

CREATE INDEX http_rate_limit_counters_expires_at_idx
  ON http_rate_limit_counters (expires_at);

CREATE TABLE abuse_audit_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id UUID,
  poll_id UUID REFERENCES polls (id) ON DELETE SET NULL,
  actor_user_id_hash TEXT,
  client_key_sha256 TEXT,
  severity TEXT NOT NULL DEFAULT 'warning',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT abuse_audit_events_event_type_check
    CHECK (
      event_type IN (
        'rate_limit_exceeded',
        'suspicious_vote_velocity',
        'duplicate_vote_rejected',
        'coordinated_attack_report',
        'malicious_poll_report',
        'moderation_appeal'
      )
    ),
  CONSTRAINT abuse_audit_events_target_type_check
    CHECK (target_type IN ('http_client', 'poll', 'user', 'creator', 'admin', 'system')),
  CONSTRAINT abuse_audit_events_actor_hash_check
    CHECK (actor_user_id_hash IS NULL OR actor_user_id_hash ~ '^[0-9a-f]{64}$'),
  CONSTRAINT abuse_audit_events_client_key_hash_check
    CHECK (client_key_sha256 IS NULL OR client_key_sha256 ~ '^[0-9a-f]{64}$'),
  CONSTRAINT abuse_audit_events_severity_check
    CHECK (severity IN ('info', 'warning', 'critical')),
  CONSTRAINT abuse_audit_events_no_vote_option_linkage_check
    CHECK (
      NOT (metadata ? 'option_id')
      AND NOT (metadata ? 'option_index')
      AND NOT (metadata ? 'poll_option_id')
      AND NOT (metadata ? 'selected_option')
    )
);

CREATE INDEX abuse_audit_events_poll_time_idx
  ON abuse_audit_events (poll_id, occurred_at DESC);

CREATE INDEX abuse_audit_events_target_time_idx
  ON abuse_audit_events (target_type, target_id, occurred_at DESC);

CREATE TABLE abuse_review_cases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  target_type TEXT NOT NULL,
  target_id UUID,
  poll_id UUID REFERENCES polls (id) ON DELETE SET NULL,
  opened_by_admin_id UUID REFERENCES admin_users (user_id) ON DELETE SET NULL,
  assigned_admin_id UUID REFERENCES admin_users (user_id) ON DELETE SET NULL,
  appeal_of_case_id UUID REFERENCES abuse_review_cases (id) ON DELETE SET NULL,
  summary TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ,
  CONSTRAINT abuse_review_cases_case_type_check
    CHECK (
      case_type IN (
        'vote_abuse',
        'coordinated_attack',
        'malicious_poll',
        'account_abuse',
        'appeal'
      )
    ),
  CONSTRAINT abuse_review_cases_status_check
    CHECK (status IN ('open', 'investigating', 'actioned', 'dismissed', 'appealed', 'resolved')),
  CONSTRAINT abuse_review_cases_target_type_check
    CHECK (target_type IN ('http_client', 'poll', 'user', 'creator', 'admin', 'system')),
  CONSTRAINT abuse_review_cases_summary_check
    CHECK (char_length(trim(summary)) BETWEEN 1 AND 2000),
  CONSTRAINT abuse_review_cases_resolved_at_check
    CHECK (
      (status IN ('dismissed', 'resolved') AND resolved_at IS NOT NULL)
      OR (status NOT IN ('dismissed', 'resolved'))
    )
);

CREATE INDEX abuse_review_cases_status_created_idx
  ON abuse_review_cases (status, created_at DESC);

CREATE INDEX abuse_review_cases_poll_created_idx
  ON abuse_review_cases (poll_id, created_at DESC);

CREATE TABLE abuse_review_actions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id UUID NOT NULL REFERENCES abuse_review_cases (id) ON DELETE CASCADE,
  admin_id UUID REFERENCES admin_users (user_id) ON DELETE SET NULL,
  action_type TEXT NOT NULL,
  reason_code TEXT NOT NULL,
  reason_text TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT abuse_review_actions_action_type_check
    CHECK (
      action_type IN (
        'open',
        'assign',
        'request_context',
        'warn',
        'limit',
        'suspend',
        'restore',
        'dismiss',
        'escalate',
        'resolve',
        'appeal_received'
      )
    ),
  CONSTRAINT abuse_review_actions_reason_code_check
    CHECK (char_length(trim(reason_code)) BETWEEN 1 AND 80),
  CONSTRAINT abuse_review_actions_reason_text_check
    CHECK (char_length(trim(reason_text)) BETWEEN 1 AND 4000)
);

CREATE INDEX abuse_review_actions_case_created_idx
  ON abuse_review_actions (case_id, created_at ASC);

CREATE TABLE abuse_review_case_events (
  case_id UUID NOT NULL REFERENCES abuse_review_cases (id) ON DELETE CASCADE,
  event_id UUID NOT NULL REFERENCES abuse_audit_events (id) ON DELETE CASCADE,
  linked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT abuse_review_case_events_primary
    PRIMARY KEY (case_id, event_id)
);