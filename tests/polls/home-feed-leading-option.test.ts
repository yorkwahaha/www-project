import { describe, expect, it } from 'vitest';
import { createInMemoryPollRepository } from '../../src/polls/in-memory-repository.js';
import { createPollService } from '../../src/polls/service.js';

const creatorId = '11111111-1111-4111-8111-111111111111';

async function createPoll(
  service: ReturnType<typeof createPollService>,
  title: string,
  options: string[],
) {
  return service.createPoll(
    {
      creatorId,
      title,
      description: '',
      category: 'general',
      options,
      eligibleRuleId: null,
      closesAt: new Date(Date.now() + 86_400_000),
      publish: true,
    },
    'Creator',
  );
}

async function setVoteCounts(
  repository: ReturnType<typeof createInMemoryPollRepository>,
  pollId: string,
  distribution: number[],
) {
  const options = await repository.listOptionsByPollId(pollId);
  options.forEach((option, index) => {
    repository.voteCounters.set(`${pollId}:${option.id}`, {
      poll_id: pollId,
      option_id: option.id,
      shard_id: 1,
      vote_count: distribution[index] ?? 0,
    });
  });
}

function reveal(
  repository: ReturnType<typeof createInMemoryPollRepository>,
  pollId: string,
) {
  repository.polls.get(pollId)!.public_lifecycle_state = 'revealed';
}

async function revealedFeedItem(
  title: string,
  options: string[],
  counts: number[],
) {
  const repository = createInMemoryPollRepository();
  const service = createPollService(repository);
  const poll = await createPoll(service, title, options);
  await setVoteCounts(repository, poll.poll_id, counts);
  reveal(repository, poll.poll_id);
  const feed = await service.getHomeFeed();
  const item = feed.items.find((entry) => entry.poll_id === poll.poll_id);
  const result = await service.getPollResults(poll.poll_id);
  return { item, result };
}

describe('home feed leading option display precision', () => {
  it('does not name a leader for 99 votes at 33/32/17/17', async () => {
    const { item, result } = await revealedFeedItem(
      'Same bucket',
      ['A', 'B', 'C', 'D'],
      [33, 32, 17, 17],
    );

    expect(result.display_mode).toBe('bucketed_percentage');
    expect(result.total_votes_display).toBe('30–99');
    expect(result.collecting).toBe(false);
    expect(result.options.map((option) => option.display_percentage)).toEqual([
      '約 30–40%',
      '約 30–40%',
      '約 10–20%',
      '約 10–20%',
    ]);
    expect(result.options.every((option) => option.display_count === null)).toBe(true);
    expect(item?.state).toBe('revealed');
    if (item?.state === 'revealed') {
      expect(item.result_summary.leading_option).toBeNull();
    }
    const visible = JSON.stringify({
      options: result.options,
      leading_option: item?.state === 'revealed' ? item.result_summary.leading_option : null,
    });
    expect(visible).not.toMatch(/vote_count|"33"|"32"/);
  });

  it('does not use option order to break equal display steps', async () => {
    const first = await revealedFeedItem('Order A', ['First', 'Second'], [15, 15]);
    const second = await revealedFeedItem('Order B', ['Second', 'First'], [15, 15]);

    expect(first.item?.state).toBe('revealed');
    expect(second.item?.state).toBe('revealed');
    if (first.item?.state === 'revealed' && second.item?.state === 'revealed') {
      expect(first.item.result_summary.leading_option).toBeNull();
      expect(second.item.result_summary.leading_option).toBeNull();
    }
  });

  it('names a leader only when the display step is unique', async () => {
    const { item } = await revealedFeedItem('Clear lead', ['Ahead', 'Behind'], [40, 20]);

    expect(item?.state).toBe('revealed');
    if (item?.state === 'revealed') {
      expect(item.result_summary.leading_option).toEqual({
        display_label: 'Ahead',
        display_percentage: '約 60–70%',
      });
    }
  });

  it('keeps the 29, 30, 99, 100, 499, and 500 boundaries', async () => {
    const below = await revealedFeedItem('29', ['A', 'B'], [20, 9]);
    const at30 = await revealedFeedItem('30', ['A', 'B'], [20, 10]);
    const at99 = await revealedFeedItem('99', ['A', 'B'], [66, 33]);
    const at100 = await revealedFeedItem('100', ['A', 'B'], [70, 30]);
    const at499 = await revealedFeedItem('499', ['A', 'B'], [300, 199]);
    const at500 = await revealedFeedItem('500', ['A', 'B'], [400, 100]);

    expect(below.result).toMatchObject({
      display_mode: 'collecting',
      total_votes_display: '收集中',
      collecting: true,
    });
    expect(below.result.options.every((option) => option.display_percentage === null)).toBe(
      true,
    );
    expect(below.item).toBeUndefined();

    expect(at30.result).toMatchObject({
      display_mode: 'bucketed_percentage',
      total_votes_display: '30–99',
      collecting: false,
    });
    expect(at30.item?.state).toBe('revealed');

    expect(at99.result.display_mode).toBe('bucketed_percentage');
    expect(at99.result.total_votes_display).toBe('30–99');

    expect(at100.result).toMatchObject({
      display_mode: 'rounded_with_bucketed_votes',
      total_votes_display: '100–499',
      collecting: false,
    });
    expect(at100.result.options.map((option) => option.display_percentage)).toEqual([
      '約 70%',
      '約 30%',
    ]);
    expect(at100.item?.state).toBe('revealed');
    if (at100.item?.state === 'revealed') {
      expect(at100.item.result_summary.leading_option).toEqual({
        display_label: 'A',
        display_percentage: '約 70%',
      });
    }

    expect(at499.result.display_mode).toBe('rounded_with_bucketed_votes');
    expect(at499.result.total_votes_display).toBe('100–499');
    expect(at500.result).toMatchObject({
      display_mode: 'precise',
      total_votes_display: '500+',
      collecting: false,
    });
    expect(at500.result.options.map((option) => option.display_percentage)).toEqual([
      '80.0%',
      '20.0%',
    ]);
    if (at500.item?.state === 'revealed') {
      expect(at500.item.result_summary.leading_option).toEqual({
        display_label: 'A',
        display_percentage: '80.0%',
      });
    }
  });

  it('does not break a precise-tier display tie with the raw count or option order', async () => {
    const higherFirst = await revealedFeedItem('Raw higher first', ['A', 'B'], [501, 500]);
    const higherSecond = await revealedFeedItem('Raw higher second', ['A', 'B'], [500, 501]);

    for (const entry of [higherFirst, higherSecond]) {
      expect(entry.result.display_mode).toBe('precise');
      expect(entry.result.options.map((option) => option.display_percentage)).toEqual([
        '50.0%',
        '50.0%',
      ]);
      expect(entry.item?.state).toBe('revealed');
      if (entry.item?.state === 'revealed') {
        expect(entry.item.result_summary.leading_option).toBeNull();
      }
    }
  });

  it('does not show a result summary while the poll is still collecting', async () => {
    const repository = createInMemoryPollRepository();
    const service = createPollService(repository);
    const poll = await createPoll(service, 'Still collecting', ['A', 'B']);
    await setVoteCounts(repository, poll.poll_id, [400, 100]);

    const feed = await service.getHomeFeed();
    const item = feed.items.find((entry) => entry.poll_id === poll.poll_id);
    const result = await service.getPollResults(poll.poll_id);

    expect(item?.state).toBe('collecting');
    expect(item).not.toHaveProperty('result_summary');
    expect(result.collecting).toBe(true);
    expect(result.options.every((option) => option.display_percentage === null)).toBe(true);
  });
});
