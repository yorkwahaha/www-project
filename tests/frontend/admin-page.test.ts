import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createHttpServer } from '../../src/http/server.js';
import { createInMemoryPollRepository } from '../../src/polls/in-memory-repository.js';
import { createPollService } from '../../src/polls/service.js';

const ADMIN_PAGE_JS = 'public/frontend/admin-page.js';

async function loadModule(relativePath: string) {
  const url = pathToFileURL(join(process.cwd(), relativePath)).href;
  return import(/* @vite-ignore */ url);
}

describe('admin audit page module', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads the audit queue with the bearer token in memory only', async () => {
    const page = await loadModule(ADMIN_PAGE_JS);
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      json: async () => ({ items: [], next_cursor: null }),
    }));

    page.setAdminToken('test-admin-token');
    const result = await page.loadCorrectionAudit({ fetchImpl });

    expect(result).toEqual({ items: [], next_cursor: null });
    expect(fetchImpl).toHaveBeenCalledWith('/admin/correction-audit', {
      method: 'GET',
      credentials: 'omit',
      cache: 'no-store',
      headers: { Authorization: 'Bearer test-admin-token' },
    });

    page.clearAdminToken();
  });

  it('never writes the token to storage, cookies, or URLs', async () => {
    const source = await readFile(join(process.cwd(), ADMIN_PAGE_JS), 'utf8');

    expect(source).not.toContain('localStorage');
    expect(source).not.toContain('sessionStorage');
    expect(source).not.toContain('document.cookie');
    expect(source).not.toContain('indexedDB');
    expect(source).not.toContain('innerHTML');
    expect(source).toContain('pagehide');
  });

  it('serves GET /admin and its module script', async () => {
    const server = createHttpServer({
      pollService: createPollService(createInMemoryPollRepository()),
    });
    server.listen(0, '127.0.0.1');
    try {
      await once(server, 'listening');
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('missing listener');
      const origin = `http://127.0.0.1:${address.port}`;

      const pageResponse = await fetch(`${origin}/admin`);
      expect(pageResponse.status).toBe(200);
      expect(await pageResponse.text()).toContain('管理稽核');

      const scriptResponse = await fetch(`${origin}/frontend/admin-page.js`);
      expect(scriptResponse.status).toBe(200);
      expect(await scriptResponse.text()).toContain('loadCorrectionAudit');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
