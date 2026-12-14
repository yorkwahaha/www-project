import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it, vi } from 'vitest';

async function loadModule(relativePath: string) {
  const url = pathToFileURL(join(process.cwd(), relativePath)).href;
  return import(/* @vite-ignore */ url);
}

describe('Final Review declaration frontend', () => {
  it('create page requires the declaration checkbox in markup', async () => {
    const html = await readFile(join(process.cwd(), 'public/create-poll.html'), 'utf8');

    expect(html).toContain('id="poll-final-review"');
    expect(html).toContain('Final Review 宣告');
    expect(html).toContain('高敏感度');
  });

  it('sends final_review_declared from the form values', async () => {
    const page = await loadModule('public/frontend/create-poll-page.js');
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      json: async () => ({ poll_id: 'p1', status: 'active', created_at: 'now' }),
    }));

    await page.submitCreatePoll({
      formValues: {
        title: 'Declared Poll',
        description: '',
        options: ['A', 'B'],
        finalReviewDeclared: true,
      },
      fetchImpl,
    });

    const body = JSON.parse(String(fetchImpl.mock.calls[0]?.[1]?.body));
    expect(body.final_review_declared).toBe(true);
    expect(body).not.toHaveProperty('finalReviewDeclared');
  });

  it('defaults the declaration to false when absent', async () => {
    const page = await loadModule('public/frontend/create-poll-page.js');
    const normalized = page.normalizeCreatePollForm({
      title: 'Plain Poll',
      options: ['A', 'B'],
    });

    expect(normalized.finalReviewDeclared).toBe(false);
  });
});
