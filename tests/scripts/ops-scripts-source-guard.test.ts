import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const AUDIT = 'scripts/audit-f05-split-rows.mjs';
const PURGE = 'scripts/purge-expired-data.mjs';

async function readScript(relativePath: string): Promise<string> {
  return readFile(join(process.cwd(), relativePath), 'utf8');
}

function runWithoutDatabaseUrl(relativePath: string): Promise<{ code: number; output: string }> {
  return new Promise((resolve) => {
    const env = { ...process.env };
    delete env.DATABASE_URL;
    execFile(
      process.execPath,
      [join(process.cwd(), relativePath)],
      { env },
      (error, stdout, stderr) => {
        resolve({
          code: error && typeof error.code === 'number' ? error.code : 0,
          output: `${stdout}${stderr}`,
        });
      },
    );
  });
}

describe('F05 split-row audit script', () => {
  it('is read-only and never touches identities, report text, or vote data', async () => {
    const source = await readScript(AUDIT);

    expect(source).toContain('BEGIN TRANSACTION READ ONLY');
    expect(source).not.toMatch(/\bDELETE\s+FROM\b/i);
    expect(source).not.toMatch(/\bUPDATE\s+\w+\s+SET\b/i);
    expect(source).not.toMatch(/\bINSERT\s+INTO\b/i);
    expect(source).not.toContain('reporter_id');
    expect(source).not.toContain('reason_text');
    expect(source).not.toContain('option_id');
    expect(source).not.toContain('user_id');
  });

  it('checks all three deferred split-row shapes', async () => {
    const source = await readScript(AUDIT);

    expect(source).toContain("c.status = 'open'");
    expect(source).toContain('COUNT(*) >= 7');
    expect(source).toContain("c.outcome = 'upheld'");
    expect(source).toContain('r.round = 2');
    expect(source).toContain('COUNT(*) >= 5');
    expect(source).toContain('--strict');
  });

  it('fails closed before connecting when DATABASE_URL is unset', async () => {
    const result = await runWithoutDatabaseUrl(AUDIT);

    expect(result.code).toBe(1);
    expect(result.output).toContain('DATABASE_URL is not set');
  });
});

describe('expired-data purge script', () => {
  it('is dry-run by default and deletes only expired rows in scope', async () => {
    const source = await readScript(PURGE);

    expect(source).toContain("'--apply'");
    expect(source).toContain("mode: 'dry-run'");
    expect(source).toContain('expires_at <= NOW()');
    for (const table of [
      'user_sessions',
      'creator_sessions',
      'poll_reference_answer_tokens',
      'poll_vote_tokens',
    ]) {
      expect(source).toContain(`'${table}'`);
    }
    expect(source).toContain('DELETE FROM ${table}');
    const deleteTargets = [...source.matchAll(/DELETE FROM (\S+)/gi)].map((m) => m[1]);
    expect(deleteTargets).toEqual(['${table}']);
    expect(source).not.toContain('poll_option_vote_counters');
    expect(source).not.toContain('option_id');
    expect(source).not.toContain('reason_text');
    expect(source).not.toMatch(/DELETE FROM polls\b/);
    expect(source).not.toMatch(/DELETE FROM users\b/);
  });

  it('fails closed before connecting when DATABASE_URL is unset', async () => {
    const result = await runWithoutDatabaseUrl(PURGE);

    expect(result.code).toBe(1);
    expect(result.output).toContain('DATABASE_URL is not set');
  });
});
