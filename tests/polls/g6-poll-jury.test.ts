import { describe, expect, it } from 'vitest';
import { createInMemoryPollRepository } from '../../src/polls/in-memory-repository.js';
import { createPollService } from '../../src/polls/service.js';
import {
  JuryNotAssignedError,
  JuryJudgmentDuplicateError,
} from '../../src/polls/errors.js';

const creatorId = '11111111-1111-4111-8111-111111111111';
const now = new Date(Date.now() + 60_000);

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
  extraEligible = 7,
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

describe('G6 poll jury service', () => {
  it('opens seven seats after five same-reason reports and excludes creator, reporters, and voters', async () => {
    const { repository, service, pollId } = await seedPoll();
    const voterId = uid(99);
    await addOfficialUser(repository, voterId, 'Voter');
    const optionId = repository.options.get(pollId)![0]!.id;
    await service.castOfficialVote(pollId, voterId, optionId);
    await openRoundOne(service, repository, pollId, 8);

    const cases = [...repository.juryCases.values()];
    expect(cases).toHaveLength(1);
    expect(cases[0]).toMatchObject({
      poll_id: pollId,
      reason_code: 'spam_or_ads',
      round: 1,
      status: 'open',
    });
    const seats = [...repository.jurySeats.values()].filter((row) => row.case_id === cases[0]!.id);
    expect(seats).toHaveLength(7);
    const seatIds = seats.map((row) => row.user_id);
    expect(seatIds).not.toContain(creatorId);
    expect(seatIds).not.toContain(voterId);
    for (let index = 1; index <= 5; index += 1) {
      expect(seatIds).not.toContain(uid(index));
    }
    expect(JSON.stringify(cases[0])).not.toMatch(/option_id|option_text|option_index/);
  });

  it('does not open a case when fewer than seven eligible users remain', async () => {
    const { repository, service, pollId } = await seedPoll();
    await openRoundOne(service, repository, pollId, 6);
    expect(repository.juryCases.size).toBe(0);
  });

  it('keeps assignment blind and records a judgment without option linkage', async () => {
    const { repository, service, pollId } = await seedPoll();
    await openRoundOne(service, repository, pollId, 7);
    const jurorId = uid(10);
    await expect(service.getJuryAssignment(pollId, jurorId)).resolves.toEqual({
      assigned: true,
      poll_id: pollId,
      reason_code: 'spam_or_ads',
    });
    const assignment = await service.getJuryAssignment(pollId, jurorId);
    expect(assignment).not.toHaveProperty('case_id');
    expect(JSON.stringify(assignment)).not.toMatch(/user_id|judgment|option_id/);

    await expect(service.getJuryAssignment(pollId, creatorId)).resolves.toEqual({
      assigned: false,
    });
    await expect(
      service.submitJuryJudgment(pollId, creatorId, 'uphold'),
    ).rejects.toBeInstanceOf(JuryNotAssignedError);

    await expect(service.submitJuryJudgment(pollId, jurorId, 'uphold')).resolves.toEqual({
      recorded: true,
    });
    await expect(
      service.submitJuryJudgment(pollId, jurorId, 'reject'),
    ).rejects.toBeInstanceOf(JuryJudgmentDuplicateError);
    expect(JSON.stringify([...repository.juryJudgments.values()])).not.toMatch(
      /option_id|option_text/,
    );
  });

  it('writes public rejected after round one lacks five upholds and does not open round two', async () => {
    const { repository, service, pollId } = await seedPoll();
    await openRoundOne(service, repository, pollId, 7);
    for (let index = 0; index < 7; index += 1) {
      const judgment = index < 4 ? 'uphold' : 'reject';
      await service.submitJuryJudgment(pollId, uid(10 + index), judgment);
    }
    const roundOne = [...repository.juryCases.values()].find((row) => row.round === 1)!;
    expect(roundOne).toMatchObject({ status: 'completed', outcome: 'rejected' });
    expect([...repository.juryCases.values()].some((row) => row.round === 2)).toBe(false);
    expect(repository.publicGovernanceEvents).toEqual([
      {
        pollId,
        ruleCode: 'community_report_jury',
        actionCode: 'rejected',
        isEmergency: false,
        occurredAt: now,
      },
    ]);
  });

  it('opens round two after five upholds and writes public upheld only after the second round', async () => {
    const { repository, service, pollId } = await seedPoll();
    await openRoundOne(service, repository, pollId, 14);
    for (let index = 0; index < 7; index += 1) {
      const judgment = index < 5 ? 'uphold' : 'reject';
      await service.submitJuryJudgment(pollId, uid(10 + index), judgment);
    }
    const roundOne = [...repository.juryCases.values()].find((row) => row.round === 1)!;
    const roundTwo = [...repository.juryCases.values()].find((row) => row.round === 2)!;
    expect(roundOne.outcome).toBe('upheld');
    expect(roundTwo).toMatchObject({ round: 2, status: 'open' });
    expect(repository.publicGovernanceEvents).toEqual([]);
    const roundTwoSeats = [...repository.jurySeats.values()].filter(
      (row) => row.case_id === roundTwo.id,
    );
    expect(roundTwoSeats).toHaveLength(7);
    const roundOneIds = [...repository.jurySeats.values()]
      .filter((row) => row.case_id === roundOne.id)
      .map((row) => row.user_id);
    for (const seat of roundTwoSeats) {
      expect(roundOneIds).not.toContain(seat.user_id);
    }
    for (let index = 0; index < 7; index += 1) {
      const judgment = index < 5 ? 'uphold' : 'insufficient';
      await service.submitJuryJudgment(pollId, uid(17 + index), judgment);
    }
    expect(repository.juryCases.get(roundTwo.id)).toMatchObject({ status: 'completed' });
    expect(repository.publicGovernanceEvents).toEqual([
      {
        pollId,
        ruleCode: 'community_report_jury',
        actionCode: 'upheld',
        isEmergency: false,
        occurredAt: now,
      },
    ]);
  });

  it('does not write public upheld when round two cannot seat seven jurors', async () => {
    const { repository, service, pollId } = await seedPoll();
    await openRoundOne(service, repository, pollId, 7);
    for (let index = 0; index < 7; index += 1) {
      const judgment = index < 5 ? 'uphold' : 'reject';
      await service.submitJuryJudgment(pollId, uid(10 + index), judgment);
    }
    expect([...repository.juryCases.values()].some((row) => row.round === 2)).toBe(false);
    expect(repository.publicGovernanceEvents).toEqual([]);
  });
});
