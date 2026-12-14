import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const DRILL = 'scripts/restore-drill.mjs';

function runScript(
  args: string[],
  env: Record<string, string | undefined> = {},
): Promise<{ code: number; output: string }> {
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [join(process.cwd(), DRILL), ...args],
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

describe('restore-drill script', () => {
  it('fails closed when DATABASE_URL is unset', async () => {
    const result = await runScript([], { DATABASE_URL: undefined });
    expect(result.code).toBe(1);
    expect(result.output).toContain('DATABASE_URL is not set');
  });

  it('rejects unknown arguments', async () => {
    const result = await runScript(['--bogus'], {
      DATABASE_URL: 'postgres://postgres:postgres@127.0.0.1:1/unused',
    });
    expect(result.code).toBe(1);
    expect(result.output).toContain('usage:');
  });

  it('source guard: drill-only database name, forced drop cleanup, no secret printing', async () => {
    const source = await readFile(join(process.cwd(), DRILL), 'utf8');
    expect(source).toContain('www_drill_');
    expect(source).toContain('DRILL_DB_PATTERN');
    expect(source).toContain('DROP DATABASE IF EXISTS');
    expect(source).toContain("'--exit-on-error'");
    expect(source).not.toContain('console.log(databaseUrl)');
    expect(source).not.toContain('console.log(adminUrl');
    expect(source).not.toContain('console.log(drillUrl');
    expect(source).not.toContain('console.error(databaseUrl)');
  });
});
