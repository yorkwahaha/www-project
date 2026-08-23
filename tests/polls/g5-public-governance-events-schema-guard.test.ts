import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const G5_MIGRATION = 'migrations/016_g5_public_governance_events.sql';

async function readMigration(): Promise<string> {
  return readFile(join(process.cwd(), G5_MIGRATION), 'utf8');
}

function extractCreateTable(sql: string, tableName: string): string {
  const table = sql
    .toLowerCase()
    .match(new RegExp(`create\\s+table\\s+${tableName}\\s*\\(([\\s\\S]*?)\\);`))?.[1];
  expect(table).toBeTruthy();
  return table!;
}

describe('G5 public governance events schema guard', () => {
  it('stores only poll, codes, emergency flag, and time', async () => {
    const table = extractCreateTable(await readMigration(), 'public_governance_events');

    expect(table).toMatch(/poll_id\s+uuid\s+not\s+null\s+references\s+polls\s*\(\s*id\s*\)/);
    expect(table).toContain('rule_code');
    expect(table).toContain('action_code');
    expect(table).toContain('is_emergency');
    expect(table).toContain('occurred_at');
    expect(table).toContain("'admin_typo_correction'");
    expect(table).toContain("'applied'");
  });

  it('does not store reporter, juror, option, vote, or risk fields', async () => {
    const table = extractCreateTable(await readMigration(), 'public_governance_events');
    for (const forbidden of [
      'option_id',
      'option_text',
      'reporter_id',
      'user_id',
      'jury_id',
      'vote_count',
      'risk_score',
      'title',
      'body',
      'reason',
    ]) {
      expect(table).not.toContain(forbidden);
    }
    expect(table).not.toMatch(/references\s+poll_options\b/);
    expect(table).not.toMatch(/references\s+users\b/);
  });
});
