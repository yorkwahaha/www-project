-- Admin user-session revocation audit event type.
-- Extends the abuse_audit_events event_type allowlist so a dynamic admin
-- session revocation (POST /admin/users/:userId/revoke-sessions) can be
-- recorded long-term. No new tables or columns; metadata still may not
-- contain vote/option linkage (existing check unchanged).
-- Rollback: restore the previous CHECK list (without
-- 'admin_user_sessions_revoked') after deleting/retaining rows of that type
-- per operator policy; no data migration is required for application code
-- that keeps submissions paused.

ALTER TABLE abuse_audit_events
  DROP CONSTRAINT abuse_audit_events_event_type_check;

ALTER TABLE abuse_audit_events
  ADD CONSTRAINT abuse_audit_events_event_type_check
  CHECK (
    event_type IN (
      'rate_limit_exceeded',
      'suspicious_vote_velocity',
      'duplicate_vote_rejected',
      'coordinated_attack_report',
      'malicious_poll_report',
      'moderation_appeal',
      'admin_user_sessions_revoked'
    )
  );
