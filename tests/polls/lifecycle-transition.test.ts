import { describe, expect, it } from 'vitest';
import { createInMemoryPollRepository } from '../../src/polls/in-memory-repository.js';
import { createPollService } from '../../src/polls/service.js';

const creatorId = '11111111-1111-4111-8111-111111111111';
const otherUserId = '22222222-2222-4222-8222-222222222222';

async function setup() {
  const repository = createInMemoryPollRepository();
  const service = createPollService(repository);
  const created = await service.createPoll(
    {
      creatorId,
      title: 'Lifecycle transitions',
      description: '',
      category: 'general',
      options: ['A', 'B'],
      eligibleRuleId: null,
      closesAt: new Date(Date.now() + 86_400_000),
      publish: true,
    },
    'Creator',
  );
  return { repository, service, pollId: created.poll_id };
}

describe('poll lifecycle transitions', () => {
  it('cancels collecting polls without aggregate access and blocks repeat cancel', async () => {
    const { repository, service, pollId } = await setup();
    repository.listVoteAggregatesByPollId = async () => {
      throw new Error('cancelled result shell must not query aggregates');
    };

    await expect(service.cancelPoll(pollId, otherUserId)).rejects.toMatchObject({
      code: 'POLL_FORBIDDEN',
    });
    await expect(service.cancelPoll(pollId, creatorId)).resolves.toEqual({
      public_lifecycle_state: 'cancelled',
      message: '問卷已取消，不會產生公開結果。',
    });
    expect(repository.polls.get(pollId)).toMatchObject({
      public_lifecycle_state: 'cancelled',
      cancelled_at: expect.any(Date),
    });
    await expect(service.getPollResults(pollId)).resolves.toMatchObject({
      public_lifecycle_state: 'cancelled',
      display_mode: 'unavailable',
    });
    await expect(service.cancelPoll(pollId, creatorId)).rejects.toMatchObject({
      code: 'ALREADY_CANCELLED',
    });
  });

  it('reveals only through explicit close at or after closes_at', async () => {
    const { repository, service, pollId } = await setup();
    const poll = repository.polls.get(pollId)!;
    poll.status = 'closed';
    repository.voteCounters.set(`${pollId}:threshold:0`, {
      poll_id: pollId,
      option_id: repository.options.get(pollId)![0]!.id,
      shard_id: 0,
      vote_count: 30,
    });

    await expect(service.getPollResults(pollId)).resolves.toMatchObject({
      public_lifecycle_state: 'collecting',
      display_mode: 'collecting',
    });
    await expect(service.closePoll(pollId, creatorId)).rejects.toMatchObject({
      code: 'POLL_VALIDATION',
    });

    poll.closes_at = new Date(Date.now() - 1_000);
    const revealed = await service.closePoll(pollId, creatorId);
    expect(revealed.public_lifecycle_state).toBe('revealed');
    expect(
      new Date(revealed.public_lock_ends_at).getTime() -
        new Date(revealed.revealed_at).getTime(),
    ).toBe(5 * 24 * 60 * 60 * 1000);
    await expect(service.getPollResults(pollId)).resolves.toMatchObject({
      public_lifecycle_state: 'revealed',
      display_mode: 'bucketed_percentage',
    });
  });

  it.each(['revealed', 'locked', 'post_lock'] as const)(
    'rejects creator DELETE while aggregate results are %s',
    async (publicLifecycleState) => {
      const { repository, service, pollId } = await setup();
      repository.polls.get(pollId)!.public_lifecycle_state = publicLifecycleState;

      await expect(service.deletePoll(pollId, creatorId)).rejects.toMatchObject({
        code: 'LIFECYCLE_CONFLICT',
      });
      expect(repository.polls.get(pollId)).toMatchObject({
        status: 'active',
        deleted_at: null,
      });
    },
  );

  it.each(['revealed_at', 'public_lock_ends_at'] as const)(
    'fails closed when advancing malformed revealed poll with null %s',
    async (missingTimestamp) => {
      const { repository, service, pollId } = await setup();
      const poll = repository.polls.get(pollId)!;
      poll.public_lifecycle_state = 'revealed';
      poll.revealed_at = new Date();
      poll.public_lock_ends_at = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);
      poll[missingTimestamp] = null;

      await expect(service.advancePublicLifecycle(pollId)).rejects.toMatchObject({
        code: 'LIFECYCLE_CONFLICT',
      });
      expect(repository.polls.get(pollId)!.public_lifecycle_state).toBe('revealed');
    },
  );

  it('advances revealed to locked to post_lock before creator unpublish', async () => {
    const { repository, service, pollId } = await setup();
    repository.polls.get(pollId)!.closes_at = new Date(Date.now() - 1_000);
    await service.revealPoll(pollId);
    const revealed = repository.polls.get(pollId)!;
    const revealedAt = revealed.revealed_at;
    const publicLockEndsAt = revealed.public_lock_ends_at;

    await expect(service.advancePublicLifecycle(pollId)).resolves.toMatchObject({
      public_lifecycle_state: 'locked',
    });
    expect(repository.polls.get(pollId)).toMatchObject({
      revealed_at: revealedAt,
      public_lock_ends_at: publicLockEndsAt,
    });
    await expect(service.advancePublicLifecycle(pollId)).rejects.toMatchObject({
      code: 'LOCKED_PERIOD_CONFLICT',
    });

    repository.polls.get(pollId)!.public_lock_ends_at = new Date(Date.now() - 1_000);
    await expect(service.advancePublicLifecycle(pollId)).resolves.toMatchObject({
      public_lifecycle_state: 'post_lock',
    });
    await expect(service.unpublishPoll(pollId, otherUserId)).rejects.toMatchObject({
      code: 'POLL_FORBIDDEN',
    });
    await expect(service.unpublishPoll(pollId, creatorId)).resolves.toEqual({
      public_lifecycle_state: 'unpublished',
      user_message: '此問卷已結束公開鎖定期，並由發起者下架。',
    });
    repository.listVoteAggregatesByPollId = async () => {
      throw new Error('unpublished result shell must not query aggregates');
    };
    await expect(service.getPollResults(pollId)).resolves.toMatchObject({
      public_lifecycle_state: 'unpublished',
      display_mode: 'unavailable',
    });
    await expect(service.unpublishPoll(pollId, creatorId)).rejects.toMatchObject({
      code: 'ALREADY_UNPUBLISHED',
    });
  });

  it('cancels inside the inclusive 10 minute window when no official vote exists', async () => {
    const { repository, service, pollId } = await setup();
    const poll = repository.polls.get(pollId)!;
    poll.published_at = new Date(Date.now() - TEN_MINUTES_MS + 1_500);
    const before = contentSnapshot(repository, pollId);

    await expect(service.cancelPoll(pollId, creatorId)).resolves.toEqual({
      public_lifecycle_state: 'cancelled',
      message: '問卷已取消，不會產生公開結果。',
    });
    expect(contentSnapshot(repository, pollId)).toEqual(before);
    expect(repository.polls.get(pollId)?.public_lifecycle_state).toBe('cancelled');
  });

  it('rejects cancel one millisecond past 10 minutes and when published_at is missing or future', async () => {
    const outside = await setup();
    outside.repository.polls.get(outside.pollId)!.published_at = new Date(
      Date.now() - TEN_MINUTES_MS - 1,
    );
    await expect(outside.service.cancelPoll(outside.pollId, creatorId)).rejects.toMatchObject({
      code: 'LIFECYCLE_CONFLICT',
    });
    expect(outside.repository.polls.get(outside.pollId)?.public_lifecycle_state).toBe(
      'collecting',
    );

    const missing = await setup();
    missing.repository.polls.get(missing.pollId)!.published_at = null;
    await expect(missing.service.cancelPoll(missing.pollId, creatorId)).rejects.toMatchObject({
      code: 'LIFECYCLE_CONFLICT',
    });
    expect(missing.repository.polls.get(missing.pollId)?.published_at).toBeNull();

    const future = await setup();
    const futurePublishedAt = new Date(Date.now() + 60_000);
    future.repository.polls.get(future.pollId)!.published_at = futurePublishedAt;
    await expect(future.service.cancelPoll(future.pollId, creatorId)).rejects.toMatchObject({
      code: 'LIFECYCLE_CONFLICT',
    });
    expect(future.repository.polls.get(future.pollId)?.published_at).toEqual(futurePublishedAt);
  });

  it('rejects cancel after an official vote and still allows cancel after only a reference answer', async () => {
    const voted = await setup();
    const before = contentSnapshot(voted.repository, voted.pollId);
    await voted.repository.ensureUser(otherUserId, 'Voter');
    voted.repository.setUserTrustLevel(otherUserId, 'official');
    const optionId = voted.repository.options.get(voted.pollId)![0]!.id;
    await voted.service.castOfficialVote(voted.pollId, otherUserId, optionId);

    await expect(voted.service.cancelPoll(voted.pollId, creatorId)).rejects.toMatchObject({
      code: 'LIFECYCLE_CONFLICT',
    });
    expect(voted.repository.polls.get(voted.pollId)?.public_lifecycle_state).toBe('collecting');
    expect(voted.repository.polls.get(voted.pollId)?.cancelled_at).toBeNull();
    expect(contentSnapshot(voted.repository, voted.pollId)).toEqual(before);
    expect(voted.repository.voteTokens.size).toBe(1);

    const referenced = await setup();
    await referenced.repository.createReferenceAnswerToken(
      otherUserId,
      referenced.pollId,
      new Date(),
      new Date(Date.now() + 86_400_000),
    );
    await expect(referenced.service.cancelPoll(referenced.pollId, creatorId)).resolves.toMatchObject({
      public_lifecycle_state: 'cancelled',
    });
  });
});

const TEN_MINUTES_MS = 10 * 60 * 1000;

function contentSnapshot(
  repository: ReturnType<typeof createInMemoryPollRepository>,
  pollId: string,
) {
  const poll = repository.polls.get(pollId)!;
  return {
    title: poll.title,
    description: poll.description,
    category: poll.category,
    closes_at: poll.closes_at.toISOString(),
    eligible_rule_id: poll.eligible_rule_id,
    published_at: poll.published_at?.toISOString() ?? null,
    options: (repository.options.get(pollId) ?? []).map((option) => option.option_text),
  };
}
