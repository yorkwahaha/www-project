import { describe, expect, it } from 'vitest';
import {
  PollForbiddenError,
  PollReportDailyLimitError,
  PollReportDuplicateError,
  PollValidationError,
} from '../../src/polls/errors.js';
import { createInMemoryPollRepository } from '../../src/polls/in-memory-repository.js';
import { createPollService } from '../../src/polls/service.js';

const creatorId = '11111111-1111-4111-8111-111111111111';
const reporterId = '22222222-2222-4222-8222-222222222222';
const now = new Date('2026-08-23T12:00:00.000Z');

async function seedPoll(title = 'G3 report poll') {
  const repository = createInMemoryPollRepository();
  const service = createPollService(repository, { now: () => now });
  const created = await service.createPoll(
    {
      creatorId,
      title,
      description: '',
      category: 'general',
      options: ['One', 'Two'],
      eligibleRuleId: null,
      closesAt: new Date(now.getTime() + 86_400_000),
      publish: true,
    },
    'Creator',
  );
  return { repository, service, pollId: created.poll_id };
}

async function addEligibleReporter(
  repository: ReturnType<typeof createInMemoryPollRepository>,
  userId = reporterId,
) {
  await repository.ensureUser(userId, 'Reporter');
  repository.setUserTrustLevel(userId, 'official');
  repository.setUserCreatedAt(userId, new Date(now.getTime() - 25 * 60 * 60 * 1000));
}

describe('G3 poll report service', () => {
  it('stores a report without option fields', async () => {
    const { repository, service, pollId } = await seedPoll();
    await addEligibleReporter(repository);

    await expect(
      service.submitPollReport(pollId, reporterId, 'spam_or_ads', '看起來像廣告'),
    ).resolves.toEqual({ reported: true });

    const stored = [...repository.pollReports.values()];
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({
      poll_id: pollId,
      reporter_id: reporterId,
      reason_code: 'spam_or_ads',
      reason_text: '看起來像廣告',
    });
    expect(stored[0]).not.toHaveProperty('option_id');
  });

  it('rejects incomplete profile, new accounts, creators, duplicates, and daily overflow', async () => {
    const { repository, service, pollId } = await seedPoll();

    await repository.ensureUser(reporterId, 'New');
    await expect(
      service.submitPollReport(pollId, reporterId, 'duplicate', null),
    ).rejects.toBeInstanceOf(PollForbiddenError);

    repository.setUserTrustLevel(reporterId, 'official');
    await expect(
      service.submitPollReport(pollId, reporterId, 'duplicate', null),
    ).rejects.toMatchObject({ message: '帳號建立未滿 24 小時，暫不能檢舉。' });

    repository.setUserCreatedAt(reporterId, new Date(now.getTime() - 25 * 60 * 60 * 1000));
    repository.setUserTrustLevel(creatorId, 'official');
    repository.setUserCreatedAt(creatorId, new Date(now.getTime() - 25 * 60 * 60 * 1000));
    await expect(
      service.submitPollReport(pollId, creatorId, 'duplicate', null),
    ).rejects.toMatchObject({ message: '不能檢舉自己發起的問卷。' });

    await service.submitPollReport(pollId, reporterId, 'duplicate', null);
    await expect(
      service.submitPollReport(pollId, reporterId, 'spam_or_ads', null),
    ).rejects.toBeInstanceOf(PollReportDuplicateError);

    for (let index = 0; index < 4; index += 1) {
      const extra = await seedExtraPoll(service, index);
      await service.submitPollReport(extra.pollId, reporterId, 'spam_or_ads', null);
    }
    const lastPoll = await seedExtraPoll(service, 8);
    await expect(
      service.submitPollReport(lastPoll.pollId, reporterId, 'spam_or_ads', null),
    ).rejects.toBeInstanceOf(PollReportDailyLimitError);
  });

  it('rejects invalid reason codes and overlong text', async () => {
    const { repository, service, pollId } = await seedPoll();
    await addEligibleReporter(repository);

    await expect(
      service.submitPollReport(pollId, reporterId, 'unfair_result' as never, null),
    ).rejects.toBeInstanceOf(PollValidationError);
    await expect(
      service.submitPollReport(pollId, reporterId, 'spam_or_ads', 'x'.repeat(501)),
    ).rejects.toBeInstanceOf(PollValidationError);
  });
});

async function seedExtraPoll(
  service: ReturnType<typeof createPollService>,
  index: number,
) {
  const created = await service.createPoll(
    {
      creatorId,
      title: `Extra ${index}`,
      description: '',
      category: 'general',
      options: ['A', 'B'],
      eligibleRuleId: null,
      closesAt: new Date(now.getTime() + 86_400_000),
      publish: true,
    },
    'Creator',
  );
  return { pollId: created.poll_id };
}
