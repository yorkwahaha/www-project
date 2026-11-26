import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

function runMigrate(args: string[] = []) {
  const env = { ...process.env };
  delete env.DATABASE_URL;
  return spawnSync(process.execPath, ['scripts/migrate.mjs', ...args], {
    env,
    encoding: 'utf8',
  });
}

describe('migrate apply without DATABASE_URL', () => {
  it('exits non-zero and does not claim SQL was applied', () => {
    const result = runMigrate();
    const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;

    expect(result.status).toBe(1);
    expect(output).toMatch(/DATABASE_URL is not set/);
    expect(output).toMatch(/before any SQL execution/);
    expect(output).not.toMatch(/migrate: applied /);
  });

  it('checks migration files without a database and does not claim SQL apply success', () => {
    const result = runMigrate(['--check']);
    const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;

    expect(result.status).toBe(0);
    expect(output).toMatch(/validated; SQL was not applied/);
    expect(output).not.toMatch(/migrate: applied /);
  });
});
