import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const VERIFY = 'scripts/verify-backup.mjs';

function runScript(
  relativePath: string,
  args: string[],
  env: Record<string, string | undefined> = {},
): Promise<{ code: number; output: string }> {
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [join(process.cwd(), relativePath), ...args],
      { env: { ...process.env, ...env } },
      (error, stdout, stderr) => {
        resolve({
          code: error && typeof error.code === 'number' ? error.code : 0,
          output: `${stdout}${stderr}`,
        });
      },
    );
  });
}

describe('verify-backup script', () => {
  it('prints usage and exits 1 without a file argument', async () => {
    const result = await runScript(VERIFY, []);
    expect(result.code).toBe(1);
    expect(result.output).toContain('usage:');
  });

  it('reports NOT_FOUND for a missing dump file', async () => {
    const result = await runScript(VERIFY, ['does-not-exist.dump']);
    expect(result.code).toBe(1);
    expect(result.output).toContain('"error":"NOT_FOUND"');
  });

  it('detects a checksum mismatch against the sidecar before calling pg_restore', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'www-verify-backup-test-'));
    const dumpPath = join(dir, 'www-20260101T000000Z.dump');
    await writeFile(dumpPath, 'fake dump bytes');
    await writeFile(`${dumpPath}.sha256`, `${'0'.repeat(64)}  www-20260101T000000Z.dump\n`);

    const result = await runScript(VERIFY, [dumpPath]);

    expect(result.code).toBe(1);
    expect(result.output).toContain('"error":"CHECKSUM_MISMATCH"');
    expect(result.output).toContain(
      createHash('sha256').update('fake dump bytes').digest('hex'),
    );
  });

  it('source guard: lists TOC via pg_restore --list and never prints a connection string', async () => {
    const source = await readFile(join(process.cwd(), VERIFY), 'utf8');
    expect(source).toContain("'--list'");
    expect(source).toContain('pg_restore');
    expect(source).not.toContain('DATABASE_URL');
    expect(source).not.toContain('console.log(databaseUrl)');
  });
});
