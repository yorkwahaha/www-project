import { once } from 'node:events';
import { expect, it, vi } from 'vitest';
import { createHttpServer } from '../../src/http/server.js';
import { createInMemoryPollRepository } from '../../src/polls/in-memory-repository.js';
import { createPollService } from '../../src/polls/service.js';

it('rejects both vote formats and reference answers before auth, quota or parsing', async () => {
  const resolveUserAuth = vi.fn();
  const check = vi.fn();
  const service = createPollService(createInMemoryPollRepository());
  const handlers = [
    vi.spyOn(service, 'castOfficialVote'),
    vi.spyOn(service, 'castOfficialVoteByIndex'),
    vi.spyOn(service, 'submitReferenceAnswer'),
  ];
  const server = createHttpServer({
    pollService: service,
    userAuthResolver: { mode: 'test', resolveUserAuth },
    submissionsPaused: true,
    rateLimit: { check },
  });
  server.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('missing listener');
    const origin = 'http://127.0.0.1:' + addr.port;
    const id = '11111111-1111-4111-8111-111111111111';
    for (const route of ['vote', 'vote-by-index', 'reference-answer']) {
      const res = await fetch(origin + '/polls/' + id + '/' + route, { method: 'POST', body: '{' });
      expect(res.status).toBe(503);
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect(await res.json()).toEqual({ error: 'SUBMISSIONS_PAUSED', message: '本次驗收暫停投票與參考回答。' });
    }
    const page = await fetch(origin + '/vote/' + id);
    expect(page.status).toBe(503);
    expect(await page.text()).toBe('本次驗收暫停投票與參考回答。');
    expect(resolveUserAuth).not.toHaveBeenCalled();
    expect(check).not.toHaveBeenCalled();
    for (const handler of handlers) expect(handler).not.toHaveBeenCalled();
    expect((await fetch(origin + '/health')).status).toBe(200);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
