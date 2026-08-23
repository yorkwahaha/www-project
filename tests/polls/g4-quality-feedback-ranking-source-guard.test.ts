import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('G4 quality feedback ranking source guard', () => {
  it('does not use quality feedback receipts or aggregates in public feed ranking queries', async () => {
    const repository = await readFile(
      join(process.cwd(), 'src/polls/repository.ts'),
      'utf8',
    );
    const service = await readFile(join(process.cwd(), 'src/polls/service.ts'), 'utf8');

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
    expect(publicFeed).not.toContain('poll_quality_feedback_receipts');
    expect(publicFeed).not.toContain('poll_quality_feedback_aggregate');
    expect(homeFeed).not.toContain('poll_quality_feedback_receipts');
    expect(homeFeed).not.toContain('poll_quality_feedback_aggregate');

    const feedbackStart = service.lastIndexOf('async submitQualityFeedback');
    const feedbackEnd = service.indexOf('async submitPollReport', feedbackStart);
    expect(feedbackStart).toBeGreaterThan(-1);
    expect(feedbackEnd).toBeGreaterThan(feedbackStart);
    const feedbackBlock = service.slice(feedbackStart, feedbackEnd);
    expect(feedbackBlock).not.toContain('listPublicFeedPolls');
    expect(feedbackBlock).not.toContain('listPublicHomeFeedPolls');
  });
});
