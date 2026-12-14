import { execFile } from 'node:child_process';
import { mkdtemp, readFile, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const BACKUP = 'scripts/backup-pg.mjs';
const SYNTAX_CHECK = 'scripts/check-frontend-syntax.mjs';

function runScript(
  relativePath: string,
  args: string[],
  env: Record<string, string | undefined>,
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

describe('backup-pg script', () => {
  it('fails closed when DATABASE_URL is unset', async () => {
    const result = await runScript(BACKUP, [], { DATABASE_URL: undefined });

    expect(result.code).toBe(1);
    expect(result.output).toContain('DATABASE_URL is not set');
  });

  it('dry-run reports the plan without needing pg_dump', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'www-backup-test-'));
    const result = await runScript(BACKUP, ['--dry-run'], {
      DATABASE_URL: 'postgres://postgres:postgres@127.0.0.1:1/unused',
      WWW_BACKUP_DIR: dir,
    });

    expect(result.code).toBe(0);
    expect(result.output).toContain('"mode": "dry-run"');
    expect(result.output).toContain('would_create');
  });

  it('prune candidates in dry-run only match the backup naming scheme', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'www-backup-test-'));
    // Old matching name must be listed; non-matching files must not be.
    await writeFile(join(dir, 'www-20200101T000000Z.dump'), 'old');
    const oldTime = new Date('2020-01-02T00:00:00.000Z');
    await utimes(join(dir, 'www-20200101T000000Z.dump'), oldTime, oldTime);
    await writeFile(join(dir, 'keep-me.txt'), 'keep');

    const result = await runScript(BACKUP, ['--dry-run'], {
      DATABASE_URL: 'postgres://postgres:postgres@127.0.0.1:1/unused',
      WWW_BACKUP_DIR: dir,
      WWW_BACKUP_RETENTION_DAYS: '14',
    });

    expect(result.code).toBe(0);
    expect(result.output).toContain('www-20200101T000000Z.dump');
    expect(result.output).not.toContain('keep-me.txt');
  });

  it('source guard: custom format dump, retention pruning, no secret printing', async () => {
    const source = await readFile(join(process.cwd(), BACKUP), 'utf8');

    expect(source).toContain("'--format=custom'");
    expect(source).toContain('BACKUP_NAME_PATTERN');
    expect(source).not.toContain('console.log(databaseUrl)');
    expect(source).not.toContain('console.error(databaseUrl)');
  });
});

describe('check-frontend-syntax script', () => {
  it('passes on the current public/ tree', async () => {
    const result = await runScript(SYNTAX_CHECK, [], {});

    expect(result.code).toBe(0);
    expect(result.output).toContain('frontend syntax ok');
  });
});
