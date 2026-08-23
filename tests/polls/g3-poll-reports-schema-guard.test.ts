import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const G3_MIGRATION = 'migrations/014_g3_poll_reports.sql';

const REASON_CODES = [
  'personal_data',
  'hate_or_harassment',
  'category_mismatch',
  'duplicate',
  'misleading_typo',
  'spam_or_ads',
] as const;

async function readMigration(): Promise<string> {
  return readFile(join(process.cwd(), G3_MIGRATION), 'utf8');
}

function extractCreateTable(sql: string, tableName: string): string {
  const table = sql
    .toLowerCase()
    .match(new RegExp(`create\\s+table\\s+${tableName}\\s*\\(([\\s\\S]*?)\\);`))?.[1];
  expect(table).toBeTruthy();
  return table!;
}

describe('G3 poll_reports schema guard', () => {
  it('creates a question-level report table with uniqueness and reason codes', async () => {
    const migration = await readMigration();
    const table = extractCreateTable(migration, 'poll_reports');

    expect(table).toMatch(/poll_id\s+uuid\s+not\s+null\s+references\s+polls\s*\(\s*id\s*\)/);
    expect(table).toMatch(/reporter_id\s+uuid\s+not\s+null\s+references\s+users\s*\(\s*id\s*\)/);
    expect(table).toMatch(/reason_code\s+text\s+not\s+null/);
    expect(table).toMatch(/reason_text\s+text/);
    expect(table).toMatch(/created_at\s+timestamptz\s+not\s+null/);
    expect(table).toMatch(/unique\s*\(\s*poll_id\s*,\s*reporter_id\s*\)/);
    expect(table).toMatch(/char_length\s*\(\s*reason_text\s*\)\s*<=\s*500/);

    for (const code of REASON_CODES) {
      expect(table).toContain(`'${code}'`);
    }
  });

  it('does not store option linkage or ranking fields', async () => {
    const table = extractCreateTable(await readMigration(), 'poll_reports');
    for (const forbidden of [
      'option_id',
      'option_text',
      'option_index',
      'selected_option',
      'vote_token',
      'shard_id',
      'session_id',
      'device',
      'ip_address',
      'user_agent',
      'trace_id',
      'ranking',
      'jury',
    ]) {
      expect(table).not.toContain(forbidden);
    }
    expect(table).not.toMatch(/references\s+poll_options\b/);
  });
});
