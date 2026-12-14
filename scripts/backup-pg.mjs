// PostgreSQL backup with retention pruning.
// Creates a pg_dump custom-format file named www-<UTC timestamp>.dump in
// WWW_BACKUP_DIR (default ./backups) plus a .sha256 sidecar, then deletes
// only files matching that naming scheme older than
// WWW_BACKUP_RETENTION_DAYS (default 14). When WWW_BACKUP_OFFSITE_DIR is
// set, the dump and its sidecar are also copied there (mount that path to
// separate storage / sync it off-host in the deployment environment).
// Requires: DATABASE_URL set and pg_dump on PATH.
// Usage: node scripts/backup-pg.mjs [--dry-run]
// The connection string is never printed.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, readdir, stat, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const BACKUP_NAME_PATTERN = /^www-\d{8}T\d{6}Z\.dump$/;

function parseArgs(argv) {
  const unknown = argv.filter((a) => a !== '--dry-run');
  if (unknown.length > 0) {
    return null;
  }
  return { dryRun: argv.includes('--dry-run') };
}

function backupFileName(date) {
  const stamp = date.toISOString().replace(/[-:]/g, '').replace(/\..*$/, 'Z');
  return `www-${stamp}.dump`;
}

function parseRetentionDays(raw) {
  if (raw === undefined || raw.trim() === '') {
    return 14;
  }
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isInteger(parsed) || parsed < 1) {
    return null;
  }
  return parsed;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options === null) {
    console.error('backup-pg: unsupported arguments; use --dry-run');
    process.exit(1);
  }
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error('backup-pg: DATABASE_URL is not set; backup stopped before connecting');
    process.exit(1);
  }
  const retentionDays = parseRetentionDays(process.env.WWW_BACKUP_RETENTION_DAYS);
  if (retentionDays === null) {
    console.error('backup-pg: WWW_BACKUP_RETENTION_DAYS must be a positive integer');
    process.exit(1);
  }
  const backupDir = process.env.WWW_BACKUP_DIR?.trim() || 'backups';
  const offsiteDir = process.env.WWW_BACKUP_OFFSITE_DIR?.trim() || '';
  const targetName = backupFileName(new Date());
  const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000;

  let existing = [];
  try {
    existing = await readdir(backupDir);
  } catch {
    existing = [];
  }
  const prunable = [];
  for (const name of existing) {
    if (!BACKUP_NAME_PATTERN.test(name)) {
      continue;
    }
    const info = await stat(join(backupDir, name));
    if (info.mtimeMs < cutoff) {
      prunable.push(name);
    }
  }

  if (options.dryRun) {
    console.log(
      JSON.stringify(
        {
          mode: 'dry-run',
          would_create: targetName,
          retention_days: retentionDays,
          would_prune: prunable,
          offsite_enabled: offsiteDir !== '',
        },
        null,
        2,
      ),
    );
    return;
  }

  try {
    await mkdir(backupDir, { recursive: true });
  } catch {
    console.error('backup-pg: failed to prepare backup directory');
    process.exit(1);
  }
  const targetPath = join(backupDir, targetName);
  const dump = spawnSync('pg_dump', ['--format=custom', '--no-owner', '--file', targetPath, databaseUrl], {
    encoding: 'utf8',
  });
  if (dump.error) {
    console.error(
      dump.error.code === 'ENOENT'
        ? 'backup-pg: pg_dump not found on PATH'
        : 'backup-pg: failed to start pg_dump',
    );
    process.exit(1);
  }
  if (dump.status !== 0) {
    console.error('backup-pg: pg_dump failed');
    process.exit(1);
  }

  const created = await stat(targetPath);
  const digest = createHash('sha256')
    .update(await readFile(targetPath))
    .digest('hex');
  const sidecarName = `${targetName}.sha256`;
  const sidecarPath = `${targetPath}.sha256`;
  await writeFile(sidecarPath, `${digest}  ${targetName}\n`, 'utf8');

  if (offsiteDir !== '') {
    try {
      await mkdir(offsiteDir, { recursive: true });
      await copyFile(targetPath, join(offsiteDir, targetName));
      await copyFile(sidecarPath, join(offsiteDir, sidecarName));
    } catch {
      console.error('backup-pg: offsite copy failed');
      process.exit(1);
    }
  }

  let pruned = 0;
  for (const name of prunable) {
    await unlink(join(backupDir, name));
    await unlink(join(backupDir, `${name}.sha256`)).catch(() => undefined);
    pruned += 1;
  }
  console.log(
    JSON.stringify(
      {
        mode: 'apply',
        created: targetName,
        bytes: created.size,
        sha256: digest,
        retention_days: retentionDays,
        pruned,
        offsite_enabled: offsiteDir !== '',
      },
      null,
      2,
    ),
  );
}

await main();
