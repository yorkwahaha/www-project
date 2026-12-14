// F05 read-only audit for legacy jury/report split rows (policy D2).
// Detects the three deferred shapes without repairing anything:
//   1. a jury case still open although it already has 7 judgments
//   2. a completed round-1 upheld case with no round-2 case
//   3. a (poll, reason) group with >= 5 reports but no round-1 case
// Output contains poll/case ids and counts only. It never reads reporter
// or juror identities, report text, or any vote data.
// Usage: DATABASE_URL=... node scripts/audit-f05-split-rows.mjs [--strict]
// Exit codes: 0 = audit ran clean, 1 = config/connection failure,
//             2 = findings present (only with --strict).

const QUERIES = {
  open_case_with_7_judgments: `
    SELECT c.id AS case_id, c.poll_id, c.reason_code, c.round,
           COUNT(*)::int AS judgment_count
    FROM poll_jury_cases c
    JOIN poll_jury_judgments j ON j.case_id = c.id
    WHERE c.status = 'open'
    GROUP BY c.id, c.poll_id, c.reason_code, c.round
    HAVING COUNT(*) >= 7
    ORDER BY c.poll_id, c.id`,
  round1_upheld_without_round2: `
    SELECT c.id AS case_id, c.poll_id, c.reason_code, c.completed_at
    FROM poll_jury_cases c
    WHERE c.round = 1 AND c.status = 'completed' AND c.outcome = 'upheld'
      AND NOT EXISTS (
        SELECT 1 FROM poll_jury_cases r
        WHERE r.poll_id = c.poll_id AND r.reason_code = c.reason_code AND r.round = 2
      )
    ORDER BY c.poll_id, c.id`,
  reports_without_round1_case: `
    SELECT r.poll_id, r.reason_code, COUNT(*)::int AS report_count
    FROM poll_reports r
    WHERE NOT EXISTS (
      SELECT 1 FROM poll_jury_cases c
      WHERE c.poll_id = r.poll_id AND c.reason_code = r.reason_code AND c.round = 1
    )
    GROUP BY r.poll_id, r.reason_code
    HAVING COUNT(*) >= 5
    ORDER BY r.poll_id, r.reason_code`,
};

async function main() {
  const strict = process.argv.includes('--strict');
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error('audit-f05: DATABASE_URL is not set; audit stopped before connecting');
    process.exit(1);
  }
  const { default: pg } = await import('pg');
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query('BEGIN TRANSACTION READ ONLY');
    const findings = {};
    let total = 0;
    for (const [name, sql] of Object.entries(QUERIES)) {
      const { rows } = await client.query(sql);
      findings[name] = rows;
      total += rows.length;
    }
    await client.query('COMMIT');
    console.log(JSON.stringify({ audit: 'f05-split-rows', total_findings: total, findings }, null, 2));
    if (strict && total > 0) {
      process.exit(2);
    }
  } catch {
    await client.query('ROLLBACK').catch(() => undefined);
    console.error('audit-f05: audit failed');
    process.exit(1);
  } finally {
    await client.end().catch(() => undefined);
  }
}

await main();
