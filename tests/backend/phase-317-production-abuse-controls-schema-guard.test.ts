import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const migrationPath = join(
  process.cwd(),
  'migrations',
  '013_phase317_production_abuse_controls_foundation.sql',
);

function extractCreateTable(sql: string, tableName: string): string {
  const match = sql.match(new RegExp(`CREATE TABLE ${tableName} \\(([\\s\\S]*?)\\n\\);`, 'i'));
  if (!match) {
    throw new Error(`Missing CREATE TABLE ${tableName}`);
  }
  return match[1]!.toLowerCase();
}

describe('Phase 317 production abuse controls schema guard', () => {
  it('adds shared HTTP rate-limit counters keyed by bucket and hashed client', async () => {
    const sql = (await readFile(migrationPath, 'utf8')).toLowerCase();
    const table = extractCreateTable(sql, 'http_rate_limit_counters');

    expect(table).toContain('bucket text not null');
    expect(table).toContain('client_key_sha256 text not null');
    expect(table).toContain('window_start_ms bigint not null');
    expect(table).toContain('request_count integer not null');
    expect(table).toContain('primary key (bucket, client_key_sha256)');
    expect(sql).toContain('http_rate_limit_counters_expires_at_idx');
  });

  it('records coarse abuse audit events without vote option linkage', async () => {
    const sql = (await readFile(migrationPath, 'utf8')).toLowerCase();
    const table = extractCreateTable(sql, 'abuse_audit_events');

    for (const expected of [
      'rate_limit_exceeded',
      'suspicious_vote_velocity',
      'duplicate_vote_rejected',
      'coordinated_attack_report',
      'malicious_poll_report',
      'moderation_appeal',
      'client_key_sha256',
      'actor_user_id_hash',
      'metadata jsonb',
      'abuse_audit_events_no_vote_option_linkage_check',
    ]) {
      expect(table).toContain(expected);
    }

    expect(table).not.toMatch(/\bpoll_option_id\s+uuid\b/);
    expect(table).not.toMatch(/\boption_id\s+uuid\b/);
    expect(table).not.toMatch(/\boption_index\s+integer\b/);
  });

  it('models manual review cases, actions, appeals, and event links', async () => {
    const sql = (await readFile(migrationPath, 'utf8')).toLowerCase();
    const cases = extractCreateTable(sql, 'abuse_review_cases');
    const actions = extractCreateTable(sql, 'abuse_review_actions');
    const links = extractCreateTable(sql, 'abuse_review_case_events');

    for (const expected of [
      'vote_abuse',
      'coordinated_attack',
      'malicious_poll',
      'appeal',
      'appeal_of_case_id uuid references abuse_review_cases',
      'opened_by_admin_id uuid references admin_users',
      'assigned_admin_id uuid references admin_users',
    ]) {
      expect(cases).toContain(expected);
    }

    for (const expected of ['warn', 'limit', 'suspend', 'restore', 'dismiss', 'appeal_received']) {
      expect(actions).toContain(expected);
    }

    expect(links).toContain('case_id uuid not null references abuse_review_cases');
    expect(links).toContain('event_id uuid not null references abuse_audit_events');
    expect(sql).not.toMatch(/create table .*option.*audit/i);
  });
});