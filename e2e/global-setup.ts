import pg from 'pg';
import { E2E_ADMIN_ID, E2E_DATABASE_URL, e2eDatabaseName } from './env.js';

// Keep in sync with tests/helpers/pg-integration.ts BUSINESS_TABLES.
const BUSINESS_TABLES = [
  'poll_quality_feedback_receipts',
  'poll_reports',
  'poll_jury_judgments',
  'poll_jury_seats',
  'poll_jury_cases',
  'abuse_review_case_events',
  'abuse_review_actions',
  'abuse_review_cases',
  'abuse_audit_events',
  'http_rate_limit_counters',
  'poll_quality_feedback_aggregate',
  'user_sessions',
  'creator_sessions',
  'poll_eligibility_rules',
  'admin_decision_logs',
  'poll_correction_logs',
  'poll_correction_requests',
  'public_governance_events',
  'public_notices',
  'admin_users',
  'poll_option_vote_counters',
  'poll_vote_tokens',
  'poll_reference_answer_tokens',
  'poll_options',
  'polls',
  'users',
] as const;

/**
 * E2E runs against a disposable database only: truncate every business
 * table, then seed the active admin_users row the abuse-review flow
 * requires. Refuses non-disposable database names outright.
 */
export default async function globalSetup(): Promise<void> {
  const database = e2eDatabaseName(E2E_DATABASE_URL);
  if (!/e2e|_test$|_test_/.test(database)) {
    throw new Error(
      `Refusing to run E2E global setup against non-disposable database "${database}". ` +
        'Point E2E_DATABASE_URL at a disposable database (e.g. www_test).',
    );
  }

  const pool = new pg.Pool({ connectionString: E2E_DATABASE_URL });
  pool.on('error', () => {});
  try {
    await pool.query(
      `TRUNCATE TABLE ${BUSINESS_TABLES.join(', ')} RESTART IDENTITY CASCADE`,
    );
    await pool.query('INSERT INTO users (id, display_name) VALUES ($1, $2)', [
      E2E_ADMIN_ID,
      'E2E Admin',
    ]);
    await pool.query("INSERT INTO admin_users (user_id, role) VALUES ($1, 'admin')", [
      E2E_ADMIN_ID,
    ]);
  } finally {
    await pool.end();
  }
}
