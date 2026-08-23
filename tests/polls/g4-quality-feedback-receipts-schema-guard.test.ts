import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const G4_MIGRATION = 'migrations/015_g4_quality_feedback_receipts.sql';

async function readMigration(): Promise<string> {
  return readFile(join(process.cwd(), G4_MIGRATION), 'utf8');
}

function extractCreateTable(sql: string, tableName: string): string {
  const table = sql
    .toLowerCase()
    .match(new RegExp(`create\\s+table\\s+${tableName}\\s*\\(([\\s\\S]*?)\\);`))?.[1];
  expect(table).toBeTruthy();
  return table!;
}

describe('G4 quality feedback receipts schema guard', () => {
  it('stores only user, poll, and submitted_at with a unique pair', async () => {
    const migration = await readMigration();
    const table = extractCreateTable(migration, 'poll_quality_feedback_receipts');

    expect(table).toMatch(/user_id\s+uuid\s+not\s+null\s+references\s+users\s*\(\s*id\s*\)/);
    expect(table).toMatch(/poll_id\s+uuid\s+not\s+null\s+references\s+polls\s*\(\s*id\s*\)/);
    expect(table).toMatch(/submitted_at\s+timestamptz\s+not\s+null/);
    expect(table).toMatch(/primary\s+key\s*\(\s*user_id\s*,\s*poll_id\s*\)/);
    expect(table).not.toContain('feedback_tag');
    expect(table).not.toContain('option_id');
    expect(table).not.toContain('option_index');
    expect(table).not.toContain('selected_option');
    expect(table).not.toContain('vote_token');
    expect(table).not.toContain('shard_id');
    expect(table).not.toMatch(/references\s+poll_options\b/);
  });
});
