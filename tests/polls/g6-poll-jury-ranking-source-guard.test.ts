import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('G6 poll jury ranking source guard', () => {
  it('does not use jury tables in public feed ranking queries', async () => {
    const repository = await readFile(join(process.cwd(), 'src/polls/repository.ts'), 'utf8');
    const publicFeedStart = repository.indexOf('async function listPublicFeedPolls');
    const homeFeedStart = repository.indexOf('async function listPublicHomeFeedPolls');
    const ownedStart = repository.indexOf('async function listCreatorOwnedPolls');
    expect(publicFeedStart).toBeGreaterThan(-1);
    expect(homeFeedStart).toBeGreaterThan(-1);
    expect(ownedStart).toBeGreaterThan(-1);
    const publicFeed = repository.slice(publicFeedStart, homeFeedStart);
    const homeFeed = repository.slice(homeFeedStart, ownedStart);
    for (const table of ['poll_jury_cases', 'poll_jury_seats', 'poll_jury_judgments']) {
      expect(publicFeed).not.toContain(table);
      expect(homeFeed).not.toContain(table);
    }
  });
});
