import type { Pool } from 'pg';

export type AbuseAuditEventType =
  | 'rate_limit_exceeded'
  | 'suspicious_vote_velocity'
  | 'duplicate_vote_rejected'
  | 'coordinated_attack_report'
  | 'malicious_poll_report'
  | 'moderation_appeal'
  | 'admin_user_sessions_revoked';

export type AbuseAuditTargetType =
  | 'http_client'
  | 'poll'
  | 'user'
  | 'creator'
  | 'admin'
  | 'system';

export type AbuseAuditSeverity = 'info' | 'warning' | 'critical';

export type AbuseAuditEventInput = {
  eventType: AbuseAuditEventType;
  targetType: AbuseAuditTargetType;
  targetId?: string | null;
  pollId?: string | null;
  actorUserIdHash?: string | null;
  clientKeyHash?: string | null;
  severity?: AbuseAuditSeverity;
  metadata?: Record<string, unknown>;
};

export type AbuseAuditEventRepository = {
  recordEvent(input: AbuseAuditEventInput): Promise<void>;
};

export function createPgAbuseAuditEventRepository(
  pool: Pick<Pool, 'query'>,
): AbuseAuditEventRepository {
  return {
    async recordEvent(input) {
      await pool.query(
        `INSERT INTO abuse_audit_events (
           event_type,
           target_type,
           target_id,
           poll_id,
           actor_user_id_hash,
           client_key_sha256,
           severity,
           metadata
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
        [
          input.eventType,
          input.targetType,
          input.targetId ?? null,
          input.pollId ?? null,
          input.actorUserIdHash ?? null,
          input.clientKeyHash ?? null,
          input.severity ?? 'warning',
          JSON.stringify(input.metadata ?? {}),
        ],
      );
    },
  };
}