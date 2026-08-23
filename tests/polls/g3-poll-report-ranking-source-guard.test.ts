import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('G3 poll report ranking source guard', () => {
  it('does not use poll_reports in public feed ranking queries', async () => {
    const repository = await readFile(
      join(process.cwd(), 'src/polls/repository.ts'),
      'utf8',
    );
    const inMemory = await readFile(
      join(process.cwd(), 'src/polls/in-memory-repository.ts'),
      'utf8',
    );
    const service = await readFile(
      join(process.cwd(), 'src/polls/service.ts'),
      'utf8',
    );

    const publicFeedStart = Math.max(
      repository.indexOf('async function listPublicFeedPolls'),
      repository.indexOf('async function listPublicFeedPolls'),
    );
    const homeFeedStart = Math.max(
      repository.indexOf('async function listPublicHomeFeedPolls'),
      repository.indexOf('async function listPublicHomeFeedPolls'),
    );
    const ownedStart = Math.max(
      repository.indexOf('async function listCreatorOwnedPolls'),
      repository.indexOf('async function listCreatorOwnedPolls'),
    );

    expect(publicFeedStart).toBeGreaterThan(-1);
    expect(homeFeedStart).toBeGreaterThan(-1);
    expect(ownedStart).toBeGreaterThan(-1);

    const publicFeed = repository.slice(publicFeedStart, homeFeedStart);
    const homeFeed = repository.slice(homeFeedStart, ownedStart);

    expect(publicFeed).toMatch(/FROM polls/i);
    expect(publicFeed).not.toContain('poll_reports');
    expect(homeFeed).not.toContain('poll_reports');
    expect(inMemory).not.toMatch(/listPublicFeedPolls[\s\S]{0,400}pollReports/);
    expect(inMemory).not.toMatch(/listPublicFeedPolls[\s\S]{0,400}pollReports/);
    const reportStart = service.lastIndexOf('async submitPollReport');
    const reportEnd = service.indexOf(
      'assertCreatorCannotEditPublishedPoll(): never {',
      reportStart,
    );
    expect(reportStart).toBeGreaterThan(-1);
    expect(reportEnd).toBeGreaterThan(reportStart);
    const reportBlock = service.slice(reportStart, reportEnd);
    expect(reportBlock).not.toContain('listPublicFeedPolls');
    expect(reportBlock).not.toContain('listPublicFeedPolls');
    expect(reportBlock).not.toContain('poll_reports');
  });
});
