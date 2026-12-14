// Automated backup/restore drill.
// Dumps DATABASE_URL's database with pg_dump (custom format), restores it
// into a disposable www_drill_<timestamp> database, re-runs migrations
// against the restored database (idempotent), compares row counts on a
// fixed set of operational tables, then drops the drill database.
// Assumes the source database is quiesced (or the comparison is taken as
// best-effort): counts are read from the source after the dump.
// Requires pg_dump and pg_restore on PATH. The connection string and its
// password are never printed; tools receive connection parts via PG* env.
// Usage: node scripts/restore-drill.mjs [--keep]
// Exit codes: 0 drill passed, 1 drill failed, 2 required tool unavailable.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DRILL_DB_PATTERN = /^www_drill_\d{14}$/;
const COMPARE_TABLES = [
  'users',
  'polls',
  'user_sessions',
  'abuse_audit_events',
  'abuse_review_cases',
];

function parseArgs(argv) {
  if (argv.length === 0) {
    return { keep: false };
  }
  if (argv.length === 1 && argv[0] === '--keep') {
    return { keep: true };
  }
  return null;
}

function drillDatabaseName(date = new Date()) {
  const stamp = date.toISOString().replace(/[-:T]/g, '').slice(0, 14);
  return `www_drill_${stamp}`;
}

function pgEnvFromUrl(url, database) {
  return {
    ...process.env,
    PGHOST: url.hostname || '127.0.0.1',
    PGPORT: url.port || '5432',
    PGUSER: decodeURIComponent(url.username || 'postgres'),
    PGPASSWORD: decodeURIComponent(url.password || ''),
    PGDATABASE: database,
  };
}

function runTool(command, args, env) {
  const result = spawnSync(command, args, { encoding: 'utf8', env, maxBuffer: 16 * 1024 * 1024 });
  if (result.error) {
    return { missing: result.error.code === 'ENOENT', status: 1 };
  }
  return { missing: false, status: result.status ?? 1, stdout: result.stdout ?? '' };
}

class DrillExit extends Error {
  constructor(code) {
    super(`exit ${code}`);
    this.code = code;
  }
}

function failTooMissing(tool) {
  console.error(`restore-drill: ${tool} not found on PATH`);
  throw new DrillExit(2);
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options === null) {
    console.error('restore-drill: usage: node scripts/restore-drill.mjs [--keep]');
    process.exit(1);
  }
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error('restore-drill: DATABASE_URL is not set; drill stopped before connecting');
    process.exit(1);
  }

  let sourceUrl;
  try {
    sourceUrl = new URL(databaseUrl);
  } catch {
    console.error('restore-drill: DATABASE_URL is invalid');
    process.exit(1);
  }
  const sourceDatabase = decodeURIComponent(sourceUrl.pathname.replace(/^\//, ''));
  if (!sourceDatabase) {
    console.error('restore-drill: DATABASE_URL has no database name');
    process.exit(1);
  }

  const pgModule = await import('pg').catch(() => null);
  if (!pgModule?.default) {
    console.error('restore-drill: pg module is not available');
    process.exit(2);
  }
  const { Pool } = pgModule.default;
  // Idle pooled clients emit 'error' when the server terminates them
  // (e.g. DROP DATABASE ... WITH (FORCE) during cleanup). Without a
  // handler that crashes the process after a successful drill.
  const makePool = (connectionString) => {
    const pool = new Pool({ connectionString });
    pool.on('error', () => {});
    return pool;
  };

  const drillDb = drillDatabaseName();
  if (!DRILL_DB_PATTERN.test(drillDb) || drillDb === sourceDatabase) {
    console.error('restore-drill: unsafe drill database name');
    process.exit(1);
  }
  const adminUrl = new URL(databaseUrl);
  adminUrl.pathname = '/postgres';
  const drillUrl = new URL(databaseUrl);
  drillUrl.pathname = `/${drillDb}`;

  const tmpRoot = await mkdtemp(join(tmpdir(), 'www-restore-drill-'));
  const dumpPath = join(tmpRoot, 'drill.dump');
  let adminPool = null;
  let drillCreated = false;

  try {
    const sourceEnv = pgEnvFromUrl(sourceUrl, sourceDatabase);
    const dump = runTool(
      'pg_dump',
      ['--format=custom', '--no-owner', '--file', dumpPath],
      sourceEnv,
    );
    if (dump.missing) failTooMissing('pg_dump');
    if (dump.status !== 0) {
      console.error('restore-drill: pg_dump failed');
      throw new DrillExit(1);
    }

    const dumpBytes = (await stat(dumpPath)).size;
    const digest = createHash('sha256').update(await readFile(dumpPath)).digest('hex');
    const listing = runTool('pg_restore', ['--list', dumpPath], sourceEnv);
    if (listing.missing) failTooMissing('pg_restore');
    if (listing.status !== 0) {
      console.error('restore-drill: pg_restore --list failed');
      throw new DrillExit(1);
    }
    const tocEntries = listing.stdout.split('\n').filter((line) => /^\d+;/.test(line)).length;
    if (tocEntries === 0 || dumpBytes === 0) {
      console.error('restore-drill: dump is empty');
      throw new DrillExit(1);
    }

    adminPool = makePool(adminUrl.toString());
    await adminPool.query(`CREATE DATABASE "${drillDb}"`);
    drillCreated = true;

    const restoreDb = runTool(
      'pg_restore',
      ['--dbname', drillDb, '--no-owner', '--exit-on-error', dumpPath],
      pgEnvFromUrl(drillUrl, drillDb),
    );
    if (restoreDb.missing) failTooMissing('pg_restore');
    if (restoreDb.status !== 0) {
      console.error('restore-drill: pg_restore failed');
      throw new DrillExit(1);
    }

    const migrateScript = fileURLToPath(new URL('./migrate.mjs', import.meta.url));
    const migrate = spawnSync(process.execPath, [migrateScript], {
      encoding: 'utf8',
      env: { ...process.env, DATABASE_URL: drillUrl.toString() },
    });
    if (migrate.status !== 0) {
      console.error('restore-drill: migrate against restored database failed');
      throw new DrillExit(1);
    }

    const drillPool = makePool(drillUrl.toString());
    const sourcePool = makePool(databaseUrl);
    try {
      const migrationFiles = (await readdir(fileURLToPath(new URL('../migrations', import.meta.url))))
        .filter((name) => name.endsWith('.sql')).length;
      const appliedResult = await drillPool.query('SELECT COUNT(*)::int AS count FROM schema_migrations');
      const applied = appliedResult.rows[0].count;

      const tables = {};
      let countsMatch = true;
      for (const table of COMPARE_TABLES) {
        const [sourceCount, drillCount] = await Promise.all([
          sourcePool.query(`SELECT COUNT(*)::int AS count FROM "${table}"`),
          drillPool.query(`SELECT COUNT(*)::int AS count FROM "${table}"`),
        ]);
        const source = sourceCount.rows[0].count;
        const restored = drillCount.rows[0].count;
        tables[table] = { source, restored };
        if (source !== restored) countsMatch = false;
      }

      const ok = countsMatch && applied === migrationFiles;
      console.log(
        JSON.stringify({
          ok,
          dump_bytes: dumpBytes,
          sha256: digest,
          toc_entries: tocEntries,
          restored_db: drillDb,
          migrations: { files: migrationFiles, applied },
          tables,
          kept: options.keep,
        }),
      );
      process.exitCode = ok ? 0 : 1;
    } finally {
      await sourcePool.end().catch(() => undefined);
      await drillPool.end().catch(() => undefined);
    }
  } finally {
    if (adminPool) {
      if (drillCreated && !options.keep) {
        await adminPool
          .query(`DROP DATABASE IF EXISTS "${drillDb}" WITH (FORCE)`)
          .catch(() => undefined);
      }
      await adminPool.end().catch(() => undefined);
    }
    if (!options.keep) {
      await rm(tmpRoot, { recursive: true, force: true }).catch(() => undefined);
    }
  }
}

try {
  await main();
} catch (err) {
  if (err instanceof DrillExit) {
    process.exitCode = err.code;
  } else {
    console.error('restore-drill: failed');
    process.exitCode = 1;
  }
}
