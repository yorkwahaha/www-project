// Verify a pg_dump custom-format backup without restoring it:
// checks the file exists, its SHA-256 sidecar (when present), and that
// pg_restore can list a non-empty table of contents.
// Usage: node scripts/verify-backup.mjs <dump-file>
// Exit codes: 0 verified, 1 verification failed, 2 pg_restore unavailable.
// Prints only a JSON summary (name, size, digest, TOC entry count).
// The connection string is never required or printed.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { basename } from 'node:path';

function parseArgs(argv) {
  if (argv.length !== 1 || argv[0].startsWith('-')) {
    return null;
  }
  return { file: argv[0] };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options === null) {
    console.error('verify-backup: usage: node scripts/verify-backup.mjs <dump-file>');
    process.exit(1);
  }

  let info;
  try {
    info = await stat(options.file);
  } catch {
    console.log(JSON.stringify({ file: basename(options.file), ok: false, error: 'NOT_FOUND' }));
    process.exit(1);
  }
  if (!info.isFile() || info.size === 0) {
    console.log(JSON.stringify({ file: basename(options.file), ok: false, error: 'EMPTY_FILE' }));
    process.exit(1);
  }

  const digest = createHash('sha256')
    .update(await readFile(options.file))
    .digest('hex');

  let sidecarOk = null;
  try {
    const sidecar = await readFile(`${options.file}.sha256`, 'utf8');
    const recorded = sidecar.trim().split(/\s+/)[0]?.toLowerCase();
    sidecarOk = recorded === digest;
  } catch {
    sidecarOk = null;
  }
  if (sidecarOk === false) {
    console.log(
      JSON.stringify({
        file: basename(options.file),
        bytes: info.size,
        sha256: digest,
        sidecar_ok: false,
        ok: false,
        error: 'CHECKSUM_MISMATCH',
      }),
    );
    process.exit(1);
  }

  const listing = spawnSync('pg_restore', ['--list', options.file], {
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });
  if (listing.error) {
    console.error('verify-backup: pg_restore not found on PATH');
    process.exit(2);
  }
  if (listing.status !== 0) {
    console.log(
      JSON.stringify({
        file: basename(options.file),
        bytes: info.size,
        sha256: digest,
        sidecar_ok: sidecarOk,
        ok: false,
        error: 'PG_RESTORE_LIST_FAILED',
      }),
    );
    process.exit(1);
  }

  const tocEntries = listing.stdout
    .split('\n')
    .filter((line) => /^\d+;/.test(line)).length;

  const ok = tocEntries > 0;
  console.log(
    JSON.stringify({
      file: basename(options.file),
      bytes: info.size,
      sha256: digest,
      sidecar_ok: sidecarOk,
      toc_entries: tocEntries,
      ok,
    }),
  );
  process.exit(ok ? 0 : 1);
}

await main();
