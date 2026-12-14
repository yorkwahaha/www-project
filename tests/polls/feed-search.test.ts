import { once } from 'node:events';
import { describe, expect, it } from 'vitest';
import { createHttpServer } from '../../src/http/server.js';
import { InvalidFeedQueryError } from '../../src/polls/errors.js';
import { createInMemoryPollRepository } from '../../src/polls/in-memory-repository.js';
import { createPollService } from '../../src/polls/service.js';

const creatorId = '11111111-1111-4111-8111-111111111111';

async function createPoll(
  service: ReturnType<typeof createPollService>,
  title: string,
  description: string,
  publishedAt: string,
  category = 'general',
) {
  const created = await service.createPoll(
    {
      creatorId,
      title,
      description,
      category,
      options: ['Option A', 'Option B'],
      eligibleRuleId: null,
      closesAt: new Date(Date.now() + 86_400_000),
      publish: true,
    },
    'Creator',
  );
  return created.poll_id;
}

async function seedService() {
  const repository = createInMemoryPollRepository();
  const service = createPollService(repository);
  const apple = await createPoll(service, 'Favorite Apple Pie', 'Baking at home', '2026-01-01');
  const banana = await createPoll(service, 'Lunch Menu', 'contains APPLE slices', '2026-02-01');
  const other = await createPoll(service, 'Transit Survey', 'bus routes', '2026-03-01', 'Life');
  repository.polls.get(apple)!.published_at = new Date('2026-01-01T00:00:00.000Z');
  repository.polls.get(banana)!.published_at = new Date('2026-02-01T00:00:00.000Z');
  repository.polls.get(other)!.published_at = new Date('2026-03-01T00:00:00.000Z');
  return { service, apple, banana, other };
}

describe('feed search (q)', () => {
  it('matches title and description case-insensitively, freshness order kept', async () => {
    const { service, apple, banana } = await seedService();

    const feed = await service.getPublicFeed({ q: 'apple' });

    expect(feed.polls.map((poll) => poll.poll_id)).toEqual([banana, apple]);
  });

  it('trims whitespace and treats blank query as no filter', async () => {
    const { service, apple, banana, other } = await seedService();

    const trimmed = await service.getPublicFeed({ q: '  apple  ' });
    expect(trimmed.polls.map((poll) => poll.poll_id)).toEqual([banana, apple]);

    const blank = await service.getPublicFeed({ q: '   ' });
    expect(blank.polls.map((poll) => poll.poll_id)).toEqual([other, banana, apple]);
  });

  it('applies the same filter to the home feed', async () => {
    const { service, apple, banana } = await seedService();

    const home = await service.getHomeFeed({ q: 'apple' });

    expect(home.items.map((item) => item.poll_id)).toEqual([banana, apple]);
  });

  it('filters by category case-insensitively and combines with q', async () => {
    const { service, apple, banana, other } = await seedService();

    const lifeOnly = await service.getPublicFeed({ category: 'life' });
    expect(lifeOnly.polls.map((poll) => poll.poll_id)).toEqual([other]);

    const combined = await service.getPublicFeed({ q: 'apple', category: 'GENERAL' });
    expect(combined.polls.map((poll) => poll.poll_id)).toEqual([banana, apple]);

    const homeLife = await service.getHomeFeed({ category: 'LiFe' });
    expect(homeLife.items.map((item) => item.poll_id)).toEqual([other]);
  });

  it('rejects overlong queries', async () => {
    const { service } = await seedService();

    await expect(service.getPublicFeed({ q: 'x'.repeat(101) })).rejects.toBeInstanceOf(
      InvalidFeedQueryError,
    );
  });

  it('accepts q over HTTP and rejects overlong q with 400', async () => {
    const { service, apple, banana } = await seedService();
    const server = createHttpServer({ pollService: service });
    server.listen(0, '127.0.0.1');
    try {
      await once(server, 'listening');
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('missing listener');
      const origin = `http://127.0.0.1:${address.port}`;

      const response = await fetch(`${origin}/polls/feed?q=apple`);
      expect(response.status).toBe(200);
      const body = (await response.json()) as { polls: Array<{ poll_id: string }> };
      expect(body.polls.map((poll) => poll.poll_id)).toEqual([banana, apple]);

      const overlong = await fetch(`${origin}/polls/feed?q=${'x'.repeat(101)}`);
      expect(overlong.status).toBe(400);
      await expect(overlong.json()).resolves.toEqual({
        error: 'INVALID_FEED_QUERY',
        message: 'Feed query must be at most 100 characters',
      });
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
