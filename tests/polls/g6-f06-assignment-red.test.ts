import { describe, expect, it } from 'vitest';
import { createInMemoryPollRepository } from '../../src/polls/in-memory-repository.js';
import { createPollService } from '../../src/polls/service.js';

const creatorId = '11111111-1111-4111-8111-111111111111';
const now = new Date(Date.now() + 60_000);
const projectionKeys = ['assigned', 'poll_id', 'reason_code'];

function uid(n: number): string {
  return `33333333-3333-4333-8333-${n.toString().padStart(12, '0')}`;
}

async function seedPoll() {
  const repository = createInMemoryPollRepository();
  const service = createPollService(repository, {
    now: () => now,
    pickSeatIds: (ids, count) => [...ids].slice(0, count),
  });
  const created = await service.createPoll(
    {
      creatorId,
      title: 'G6 jury poll',
      description: 'Jury context stays on the poll, not on the vote push.',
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

async function addOfficialUser(
  repository: ReturnType<typeof createInMemoryPollRepository>,
  userId: string,
  name: string,
) {
  await repository.ensureUser(userId, name);
  repository.setUserTrustLevel(userId, 'official');
  repository.setUserCreatedAt(userId, new Date(now.getTime() - 25 * 60 * 60 * 1000));
}

async function openRoundOne(
  service: ReturnType<typeof createPollService>,
  repository: ReturnType<typeof createInMemoryPollRepository>,
  pollId: string,
  extraEligible: number,
) {
  for (let index = 1; index <= 5; index += 1) {
    await addOfficialUser(repository, uid(index), `Reporter ${index}`);
  }
  for (let index = 0; index < extraEligible; index += 1) {
    await addOfficialUser(repository, uid(10 + index), `Juror ${index}`);
  }
  for (let index = 1; index <= 5; index += 1) {
    await service.submitPollReport(pollId, uid(index), 'spam_or_ads', null);
  }
}

function assertBlindProjection(body: Record<string, unknown>, pollId: string) {
  expect(Object.keys(body).sort()).toEqual([...projectionKeys].sort());
  expect(body).toEqual({
    assigned: true,
    poll_id: pollId,
    reason_code: 'spam_or_ads',
  });
  expect(JSON.stringify(body)).not.toMatch(
    /round|opened_at|completed_at|case_id|outcome|upheld|rejected|user_id|judgment|option_id|option_text|option_index/,
  );
}

describe('G6 F06 assignment projection RED', () => {
  it('RED round 1 assignment omits round and matches the shared projection', async () => {
    const { repository, service, pollId } = await seedPoll();
    await openRoundOne(service, repository, pollId, 7);
    const body = await service.getJuryAssignment(pollId, uid(10));
    assertBlindProjection(body as Record<string, unknown>, pollId);
  });

  it('RED round 2 assignment uses the same projection and omits round', async () => {
    const { repository, service, pollId } = await seedPoll();
    await openRoundOne(service, repository, pollId, 14);
    for (let index = 0; index < 7; index += 1) {
      const judgment = index < 5 ? 'uphold' : 'reject';
      await service.submitJuryJudgment(pollId, uid(10 + index), judgment);
    }
    const roundOne = await service.getJuryAssignment(pollId, uid(10));
    const roundTwo = await service.getJuryAssignment(pollId, uid(17));
    expect(roundOne).toEqual({ assigned: false });
    assertBlindProjection(roundTwo as Record<string, unknown>, pollId);
  });

  it('CONTROL final governance events stay, and errors do not carry round or outcome', async () => {
    const { repository, service, pollId } = await seedPoll();
    await openRoundOne(service, repository, pollId, 7);
    await expect(service.getJuryAssignment(pollId, creatorId)).resolves.toEqual({
      assigned: false,
    });
    await expect(service.submitJuryJudgment(pollId, creatorId, 'uphold')).rejects.toMatchObject({
      code: 'JURY_NOT_ASSIGNED',
      message: '你不是本題的陪審成員。',
    });

    for (let index = 0; index < 7; index += 1) {
      const judgment = index < 4 ? 'uphold' : 'reject';
      await service.submitJuryJudgment(pollId, uid(10 + index), judgment);
    }
    expect(repository.publicGovernanceEvents).toEqual([
      {
        pollId,
        ruleCode: 'community_report_jury',
        actionCode: 'rejected',
        isEmergency: false,
        occurredAt: now,
      },
    ]);

    const upheld = await seedPoll();
    await openRoundOne(upheld.service, upheld.repository, upheld.pollId, 14);
    for (let index = 0; index < 7; index += 1) {
      const judgment = index < 5 ? 'uphold' : 'reject';
      await upheld.service.submitJuryJudgment(upheld.pollId, uid(10 + index), judgment);
    }
    expect(upheld.repository.publicGovernanceEvents).toEqual([]);
    for (let index = 0; index < 7; index += 1) {
      const judgment = index < 5 ? 'uphold' : 'insufficient';
      await upheld.service.submitJuryJudgment(upheld.pollId, uid(17 + index), judgment);
    }
    expect(upheld.repository.publicGovernanceEvents).toEqual([
      {
        pollId: upheld.pollId,
        ruleCode: 'community_report_jury',
        actionCode: 'upheld',
        isEmergency: false,
        occurredAt: now,
      },
    ]);
  });
});
