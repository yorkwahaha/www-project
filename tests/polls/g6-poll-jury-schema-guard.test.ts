import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const G6_MIGRATION = 'migrations/017_g6_poll_jury.sql';

async function readMigration(): Promise<string> {
  return readFile(join(process.cwd(), G6_MIGRATION), 'utf8');
}

function extractCreateTable(sql: string, tableName: string): string {
  const table = sql
    .toLowerCase()
    .match(new RegExp(`create\\s+table\\s+${tableName}\\s*\\(([\\s\\S]*?)\\);`))?.[1];
  expect(table).toBeTruthy();
  return table!;
}

describe('G6 poll jury schema guard', () => {
  it('stores case, seat, and judgment tables without option linkage', async () => {
    const migration = await readMigration();
    const cases = extractCreateTable(migration, 'poll_jury_cases');
    const seats = extractCreateTable(migration, 'poll_jury_seats');
    const judgments = extractCreateTable(migration, 'poll_jury_judgments');

    expect(cases).toMatch(/poll_id\s+uuid\s+not\s+null\s+references\s+polls/);
    expect(cases).toContain('reason_code');
    expect(cases).toContain('round');
    expect(seats).toContain('user_id');
    expect(judgments).toContain('judgment');
    expect(judgments).toContain("'uphold'");
    expect(judgments).toContain("'reject'");
    expect(judgments).toContain("'insufficient'");

    for (const table of [cases, seats, judgments]) {
      for (const forbidden of [
        'option_id',
        'option_text',
        'option_index',
        'selected_option',
        'shard_id',
        'session_id',
        'ip_address',
        'ranking',
      ]) {
        expect(table).not.toContain(forbidden);
      }
      expect(table).not.toMatch(/references\s+poll_options\b/);
    }
  });
});
