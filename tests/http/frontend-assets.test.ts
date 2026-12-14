import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createHttpServer } from '../../src/http/server.js';
import { createInMemoryPollRepository } from '../../src/polls/in-memory-repository.js';
import { createPollService } from '../../src/polls/service.js';
import { withServer } from './helpers/admin-http-fixture.js';

describe('frontend static assets', () => {
  it('serves every file present in public/frontend and 404s unknown assets', async () => {
    const files = (await readdir(join(process.cwd(), 'public', 'frontend'))).sort();
    expect(files.length).toBeGreaterThan(0);

    const server = createHttpServer({
      pollService: createPollService(createInMemoryPollRepository()),
    });

    await withServer(server, async (baseUrl) => {
      for (const file of files) {
        const response = await fetch(`${baseUrl}/frontend/${file}`);
        expect(response.status, file).toBe(200);
        expect(response.headers.get('x-content-type-options')).toBe('nosniff');
        const expectedType = file.endsWith('.css')
          ? 'text/css; charset=utf-8'
          : 'text/javascript; charset=utf-8';
        expect(response.headers.get('content-type'), file).toBe(expectedType);
      }

      const unknown = await fetch(`${baseUrl}/frontend/does-not-exist.js`);
      expect(unknown.status).toBe(404);

      const traversal = await fetch(`${baseUrl}/frontend/%2e%2e%2fsecret.js`);
      expect(traversal.status).toBe(404);
    });
  });

  it('serves the static pages table', async () => {
    const server = createHttpServer({
      pollService: createPollService(createInMemoryPollRepository()),
    });

    await withServer(server, async (baseUrl) => {
      for (const path of [
        '/',
        '/polls/new',
        '/profile',
        '/login',
        '/explore',
        '/faq',
        '/governance',
        '/admin',
        '/trust-levels',
        '/my-polls',
        '/jury',
        '/registration',
      ]) {
        const response = await fetch(`${baseUrl}${path}`);
        expect(response.status, path).toBe(200);
        expect(response.headers.get('content-type'), path).toContain('text/html');
        expect(response.headers.get('x-content-type-options'), path).toBe('nosniff');
      }
    });
  });
});
