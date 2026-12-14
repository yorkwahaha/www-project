// Retention purge for rows whose expires_at has already passed.
// Dry-run by default: prints per-table counts and writes nothing.
// Pass --apply to delete inside a single transaction.
//
// Scope is deliberately narrow — only already-unusable rows:
//   user_sessions / creator_sessions: expired login sessions
//   poll_reference_answer_tokens: participation tokens past closes_at
//   poll_vote_tokens: de-duplication tokens past closes_at + 180 days
// Aggregate vote counters are never touched; results stay readable
// after token expiry. Backups retain their own copies until their
// rotation expires — this script does not rewrite backup history.
// Usage: DATABASE_URL=... node scripts/purge-expired-data.mjs [--apply]

const TABLES = [
  'user_sessions',
  'creator_sessions',
  'poll_reference_answer_tokens',
  'poll_vote_tokens',
];

function parseArgs(argv) {
  const apply = argv.includes('--apply');
  const dryRun = argv.includes('--dry-run');
  const unknown = argv.filter((a) => a !== '--apply' && a !== '--dry-run');
  if (unknown.length > 0 || (apply && dryRun)) {
    return null;
  }
  return { apply };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options === null) {
    console.error('purge-expired: unsupported arguments; use --apply and/or --dry-run');
    process.exit(1);
  }
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error('purge-expired: DATABASE_URL is not set; purge stopped before connecting');
    process.exit(1);
  }
  const { default: pg } = await import('pg');
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    const counts = {};
    if (!options.apply) {
      await client.query('BEGIN TRANSACTION READ ONLY');
      for (const table of TABLES) {
        const { rows } = await client.query(
          `SELECT COUNT(*)::int AS n FROM ${table} WHERE expires_at <= NOW()`,
        );
        counts[table] = rows[0].n;
      }
      await client.query('COMMIT');
      console.log(JSON.stringify({ mode: 'dry-run', expired_counts: counts }, null, 2));
      return;
    }
    await client.query('BEGIN');
    for (const table of TABLES) {
      const result = await client.query(`DELETE FROM ${table} WHERE expires_at <= NOW()`);
      counts[table] = result.rowCount ?? 0;
    }
    await client.query('COMMIT');
    console.log(JSON.stringify({ mode: 'apply', deleted_counts: counts }, null, 2));
  } catch {
    await client.query('ROLLBACK').catch(() => undefined);
    console.error('purge-expired: purge failed; transaction rolled back');
    process.exit(1);
  } finally {
    await client.end().catch(() => undefined);
  }
}

await main();
