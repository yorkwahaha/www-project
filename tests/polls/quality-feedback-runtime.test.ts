import { describe, expect, it } from 'vitest';
import {
  PollNotFoundError,
  QualityFeedbackDuplicateError,
  QualityFeedbackNotVotedError,
} from '../../src/polls/errors.js';
import { createInMemoryPollRepository } from '../../src/polls/in-memory-repository.js';
import { createPollService } from '../../src/polls/service.js';

const creatorId = '11111111-1111-4111-8111-111111111111';
const voterA = '33333333-3333-4333-8333-333333333333';
const voterB = '44444444-4444-4444-8444-444444444444';

function futureDate(): Date {
  return new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
}

async function seedPoll() {
  const repository = createInMemoryPollRepository();
  const service = createPollService(repository);
  const created = await service.createPoll(
    {
      creatorId,
      title: 'Quality feedback aggregate',
      description: '',
      category: 'general',
      options: ['A', 'B'],
      eligibleRuleId: null,
      closesAt: futureDate(),
      publish: true,
    },
    'Creator',
  );
  return { repository, service, pollId: created.poll_id };
}

async function addOfficialVoter(
  repository: ReturnType<typeof createInMemoryPollRepository>,
  userId: string,
) {
  await repository.ensureUser(userId, 'Voter');
  repository.setUserTrustLevel(userId, 'official');
}

async function voteAs(
  service: ReturnType<typeof createPollService>,
  repository: ReturnType<typeof createInMemoryPollRepository>,
  pollId: string,
  userId: string,
) {
  await addOfficialVoter(repository, userId);
  await service.castOfficialVoteByIndex(pollId, userId, 0);
}

describe('Quality feedback aggregate runtime', () => {
  it('requires an official vote before writing a receipt and aggregate', async () => {
    const { repository, service, pollId } = await seedPoll();
    await addOfficialVoter(repository, voterA);

    await expect(
      service.submitQualityFeedback(pollId, voterA, '表達清楚'),
    ).rejects.toBeInstanceOf(QualityFeedbackNotVotedError);

    expect(repository.qualityFeedbackAggregates.size).toBe(0);
    expect(repository.qualityFeedbackReceipts.size).toBe(0);

    await service.castOfficialVoteByIndex(pollId, voterA, 0);
    await expect(
      service.submitQualityFeedback(pollId, voterA, '表達清楚'),
    ).resolves.toEqual({ ok: true });

    expect([...repository.qualityFeedbackAggregates.values()]).toEqual([
      expect.objectContaining({
        poll_id: pollId,
        feedback_tag: '表達清楚',
        aggregate_count: 1,
      }),
    ]);
    const receipt = [...repository.qualityFeedbackReceipts.values()][0];
    expect(receipt).toMatchObject({
      user_id: voterA,
      poll_id: pollId,
    });
    expect(receipt).not.toHaveProperty('feedback_tag');
    expect(receipt).not.toHaveProperty('option_id');
  });

  it('rejects a second feedback from the same voter without incrementing again', async () => {
    const { repository, service, pollId } = await seedPoll();
    await voteAs(service, repository, pollId, voterA);

    await service.submitQualityFeedback(pollId, voterA, '表達清楚');
    await expect(
      service.submitQualityFeedback(pollId, voterA, '值得思考'),
    ).rejects.toBeInstanceOf(QualityFeedbackDuplicateError);

    expect(repository.qualityFeedbackAggregates.get(`${pollId}:表達清楚`)).toMatchObject({
      aggregate_count: 1,
    });
    expect(repository.qualityFeedbackAggregates.has(`${pollId}:值得思考`)).toBe(false);
    expect(repository.qualityFeedbackReceipts.size).toBe(1);
  });

  it('lets a second voter increment the same tag without storing who chose it', async () => {
    const { repository, service, pollId } = await seedPoll();
    await voteAs(service, repository, pollId, voterA);
    await voteAs(service, repository, pollId, voterB);

    await service.submitQualityFeedback(pollId, voterA, '表達清楚');
    await service.submitQualityFeedback(pollId, voterB, '表達清楚');

    expect(repository.qualityFeedbackAggregates.get(`${pollId}:表達清楚`)).toMatchObject({
      aggregate_count: 2,
    });
    expect(repository.qualityFeedbackReceipts.size).toBe(2);
    for (const receipt of repository.qualityFeedbackReceipts.values()) {
      expect(receipt).not.toHaveProperty('feedback_tag');
    }
  });

  it('checks poll existence without writing extra vote, token, or option-selection data', async () => {
    const { repository, service } = await seedPoll();
    const voteTokensBefore = repository.voteTokens.size;

    await expect(
      service.submitQualityFeedback(
        '99999999-9999-4999-8999-999999999999',
        voterA,
        '期待結果',
      ),
    ).rejects.toBeInstanceOf(PollNotFoundError);

    expect(repository.qualityFeedbackAggregates.size).toBe(0);
    expect(repository.qualityFeedbackReceipts.size).toBe(0);
    expect(repository.referenceAnswerTokens.size).toBe(0);
    expect(repository.voteTokens.size).toBe(voteTokensBefore);
    expect(repository.voteCounters.size).toBe(0);
  });
});
