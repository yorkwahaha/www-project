import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';

async function loadModule(relativePath: string) {
  const url = pathToFileURL(join(process.cwd(), relativePath)).href;
  return import(/* @vite-ignore */ url);
}

describe('explore search frontend', () => {
  it('builds feed URLs with q only when non-blank', async () => {
    const explore = await loadModule('public/frontend/explore-page.js');

    const plain = explore.buildExploreFeedRequestUrl({}).toString();
    expect(plain).not.toContain('q=');

    const searched = explore
      .buildExploreFeedRequestUrl({ query: ' apple pie ', cursor: 'v1.abc' })
      .toString();
    expect(searched).toContain('q=apple+pie');
    expect(searched).toContain('cursor=v1.abc');

    const blank = explore.buildExploreFeedRequestUrl({ query: '   ' }).toString();
    expect(blank).not.toContain('q=');

    const categorized = explore
      .buildExploreFeedRequestUrl({ category: 'life', query: 'bus' })
      .toString();
    expect(categorized).toContain('category=life');
    expect(categorized).toContain('q=bus');

    const noCategory = explore.buildExploreFeedRequestUrl({ category: '  ' }).toString();
    expect(noCategory).not.toContain('category=');
  });

  it('passes q through fetchExploreFeedPage', async () => {
    const explore = await loadModule('public/frontend/explore-page.js');
    let requestedUrl = '';
    const fetchImpl = async (url: string) => {
      requestedUrl = url;
      return {
        ok: true,
        json: async () => ({ polls: [], next_cursor: null }),
      };
    };

    await explore.fetchExploreFeedPage({ fetchImpl, query: ' transit ' });

    expect(requestedUrl).toContain('q=transit');
  });

  it('keeps the search term out of storage', async () => {
    const source = await readFile(
      join(process.cwd(), 'public/frontend/explore-page.js'),
      'utf8',
    );

    expect(source).not.toContain('localStorage');
    expect(source).not.toContain('sessionStorage');
    expect(source).toContain('explore-search-input');
  });
});
