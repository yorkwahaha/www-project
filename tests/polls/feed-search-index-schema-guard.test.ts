import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const MIGRATION = 'migrations/018_feed_search_index.sql';

describe('feed search index migration', () => {
  it('adds trigram and category indexes without touching vote data', async () => {
    const sql = await readFile(join(process.cwd(), MIGRATION), 'utf8');

    expect(sql).toContain('CREATE EXTENSION IF NOT EXISTS pg_trgm');
    expect(sql).toContain('idx_polls_title_trgm');
    expect(sql).toContain('idx_polls_description_trgm');
    expect(sql).toContain('idx_polls_category_lower');
    expect(sql).toContain('gin_trgm_ops');
    expect(sql).not.toMatch(/\bDROP\s+TABLE\b/i);
    expect(sql).not.toMatch(/\bDELETE\s+FROM\b/i);
    expect(sql).not.toMatch(/\bUPDATE\s+\w+\s+SET\b/i);
    expect(sql).not.toContain('option_id');
    expect(sql).not.toContain('poll_vote_tokens');
    expect(sql).not.toContain('poll_option_vote_counters');
  });
});
