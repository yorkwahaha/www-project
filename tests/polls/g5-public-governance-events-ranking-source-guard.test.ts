import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('G5 public governance events ranking source guard', () => {
  it('does not use public governance events in public feed ranking queries', async () => {
    const repository = await readFile(
      join(process.cwd(), 'src/polls/repository.ts'),
      'utf8',
    );

    const publicFeedStart = repository.indexOf(
      'async function listPublicFeedPolls',
    );
    const homeFeedStart = repository.indexOf(
      'async function listPublicHomeFeedPolls',
    );
    const ownedStart = repository.indexOf('async function listCreatorOwnedPolls');

    expect(publicFeedStart).toBeGreaterThan(-1);
    expect(homeFeedStart).toBeGreaterThan(-1);
    expect(ownedStart).toBeGreaterThan(-1);

    const publicFeed = repository.slice(publicFeedStart, homeFeedStart);
    const homeFeed = repository.slice(homeFeedStart, ownedStart);

    expect(publicFeed).toMatch(/FROM polls/i);
    expect(publicFeed).not.toContain('public_governance_events');
    expect(homeFeed).not.toContain('public_governance_events');
  });
});
