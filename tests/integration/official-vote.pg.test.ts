import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createPgPollRepository } from '../../src/polls/repository.js';
import { createPollService } from '../../src/polls/service.js';
import {
  applyMigrations,
  createIntegrationPool,
  listTableColumns,
  setUserTrustLevel,
  truncateBusinessTables,
  waitForBlockedPollLocks,
} from '../helpers/pg-integration.js';
import { OFFICIAL_VOTE_ELIGIBILITY_MESSAGE } from '../../src/polls/official-vote-messages.js';

const FIXED_SHARD_ID = 3;
const creatorId = '11111111-1111-4111-8111-111111111111';
const officialUserId = '22222222-2222-4222-8222-222222222222';

describe('Official Vote PostgreSQL integration', () => {
  const pool = createIntegrationPool();

  beforeAll(async () => {
    await applyMigrations();
  });

  beforeEach(async () => {
    await truncateBusinessTables(pool);
  });

  afterAll(async () => {
    await pool.end();
  });

  it('writes option-free vote token and aggregate counter; blocks duplicate vote', async () => {
    const repository = createPgPollRepository(pool);
    const service = createPollService(repository, {
      selectShardId: () => FIXED_SHARD_ID,
    });

    await repository.ensureUser(creatorId, 'Creator');
    await repository.ensureUser(officialUserId, 'Official voter');
    await setUserTrustLevel(pool, officialUserId, 'official');

    const created = await service.createPoll(
      {
        creatorId,
        title: 'PG Official Vote',
        description: '',
        category: 'general',
        options: ['A', 'B'],
        eligibleRuleId: null,
        closesAt: new Date(Date.now() + 86_400_000),
        publish: true,
      },
      'Creator',
    );

    const [option] = await repository.listOptionsByPollId(created.poll_id);
    if (!option) {
      throw new Error('expected poll option');
    }

    await expect(
      service.castOfficialVote(created.poll_id, officialUserId, option.id),
    ).resolves.toEqual({ status: 'voted', voted: true });

    const tokenColumns = await listTableColumns(pool, 'poll_vote_tokens');
    expect(tokenColumns).not.toContain('option_id');

    const tokens = await pool.query<{ user_id: string; poll_id: string }>(
      `SELECT user_id, poll_id
       FROM poll_vote_tokens
       WHERE poll_id = $1`,
      [created.poll_id],
    );
    expect(tokens.rows).toHaveLength(1);
    expect(tokens.rows[0]).toEqual({
      user_id: officialUserId,
      poll_id: created.poll_id,
    });

    const counters = await pool.query<{
      poll_id: string;
      option_id: string;
      shard_id: number;
      vote_count: string;
    }>(
      `SELECT poll_id, option_id, shard_id, vote_count::text AS vote_count
       FROM poll_option_vote_counters
       WHERE poll_id = $1`,
      [created.poll_id],
    );
    expect(counters.rows).toEqual([
      {
        poll_id: created.poll_id,
        option_id: option.id,
        shard_id: FIXED_SHARD_ID,
        vote_count: '1',
      },
    ]);

    await expect(
      service.castOfficialVote(created.poll_id, officialUserId, option.id),
    ).rejects.toMatchObject({ code: 'OFFICIAL_VOTE_DUPLICATE' });

    const countersAfterDuplicate = await pool.query<{ vote_count: string }>(
      `SELECT vote_count::text AS vote_count
       FROM poll_option_vote_counters
       WHERE poll_id = $1`,
      [created.poll_id],
    );
    expect(countersAfterDuplicate.rows).toEqual([{ vote_count: '1' }]);
  });

  it('maps a public option index inside the official vote transaction', async () => {
    const repository = createPgPollRepository(pool);
    const service = createPollService(repository, {
      selectShardId: () => FIXED_SHARD_ID,
    });

    await repository.ensureUser(creatorId, 'Creator');
    await repository.ensureUser(officialUserId, 'Official voter');
    await setUserTrustLevel(pool, officialUserId, 'official');

    const created = await service.createPoll(
      {
        creatorId,
        title: 'PG Official Vote By Index',
        description: '',
        category: 'general',
        options: ['A', 'B'],
        eligibleRuleId: null,
        closesAt: new Date(Date.now() + 86_400_000),
        publish: true,
      },
      'Creator',
    );
    const options = await repository.listOptionsByPollId(created.poll_id);

    await expect(
      service.castOfficialVoteByIndex(created.poll_id, officialUserId, 1),
    ).resolves.toEqual({ status: 'voted', voted: true });

    const tokens = await pool.query<{ user_id: string; poll_id: string }>(
      `SELECT user_id, poll_id
       FROM poll_vote_tokens
       WHERE poll_id = $1`,
      [created.poll_id],
    );
    expect(tokens.rows).toEqual([{ user_id: officialUserId, poll_id: created.poll_id }]);

    const counters = await pool.query<{
      poll_id: string;
      option_id: string;
      shard_id: number;
      vote_count: string;
    }>(
      `SELECT poll_id, option_id, shard_id, vote_count::text AS vote_count
       FROM poll_option_vote_counters
       WHERE poll_id = $1`,
      [created.poll_id],
    );
    expect(counters.rows).toEqual([
      {
        poll_id: created.poll_id,
        option_id: options[1]!.id,
        shard_id: FIXED_SHARD_ID,
        vote_count: '1',
      },
    ]);
  });

  it('checks profile eligibility before vote-by-index option resolution and writes nothing', async () => {
    const repository = createPgPollRepository(pool);
    const service = createPollService(repository, {
      selectShardId: () => FIXED_SHARD_ID,
    });

    await repository.ensureUser(creatorId, 'Creator');
    await repository.ensureUser(officialUserId, 'Official voter');
    await setUserTrustLevel(pool, officialUserId, 'official');

    const created = await service.createPoll(
      {
        creatorId,
        title: 'PG Official Vote Profile Eligibility',
        description: '',
        category: 'general',
        options: ['A', 'B'],
        eligibleRuleId: null,
        closesAt: new Date(Date.now() + 86_400_000),
        publish: true,
      },
      'Creator',
    );
    await pool.query(
      `INSERT INTO poll_eligibility_rules (poll_id, rule_type, allowed_regions)
       VALUES ($1, 'region', ARRAY['TW-KHH']::TEXT[])`,
      [created.poll_id],
    );

    const validIndex = await service.castOfficialVoteByIndex(created.poll_id, officialUserId, 0)
      .then(() => null)
      .catch((err: unknown) => err);
    const nonexistentIndex = await service.castOfficialVoteByIndex(
      created.poll_id,
      officialUserId,
      99,
    )
      .then(() => null)
      .catch((err: unknown) => err);

    expect(validIndex).toMatchObject({
      code: 'POLL_FORBIDDEN',
      message: OFFICIAL_VOTE_ELIGIBILITY_MESSAGE,
    });
    expect(nonexistentIndex).toMatchObject({
      code: 'POLL_FORBIDDEN',
      message: OFFICIAL_VOTE_ELIGIBILITY_MESSAGE,
    });

    const tokens = await pool.query(
      `SELECT 1 FROM poll_vote_tokens WHERE poll_id = $1`,
      [created.poll_id],
    );
    const counters = await pool.query(
      `SELECT 1 FROM poll_option_vote_counters WHERE poll_id = $1`,
      [created.poll_id],
    );
    expect(tokens.rows).toHaveLength(0);
    expect(counters.rows).toHaveLength(0);
  });

  it('rejects Official Vote outside collecting lifecycle without writing token or counter', async () => {
    const repository = createPgPollRepository(pool);
    const service = createPollService(repository, {
      selectShardId: () => FIXED_SHARD_ID,
    });

    await repository.ensureUser(creatorId, 'Creator');
    await repository.ensureUser(officialUserId, 'Official voter');
    await setUserTrustLevel(pool, officialUserId, 'official');

    const created = await service.createPoll(
      {
        creatorId,
        title: 'PG Official Vote Lifecycle Guard',
        description: '',
        category: 'general',
        options: ['A', 'B'],
        eligibleRuleId: null,
        closesAt: new Date(Date.now() + 86_400_000),
        publish: true,
      },
      'Creator',
    );
    const [option] = await repository.listOptionsByPollId(created.poll_id);
    await pool.query(
      `UPDATE polls
       SET public_lifecycle_state = 'revealed'
       WHERE id = $1`,
      [created.poll_id],
    );

    await expect(
      service.castOfficialVote(created.poll_id, officialUserId, option!.id),
    ).rejects.toMatchObject({
      code: 'POLL_VALIDATION',
      message: 'Poll is not collecting responses',
    });

    const tokens = await pool.query(
      `SELECT 1 FROM poll_vote_tokens WHERE poll_id = $1`,
      [created.poll_id],
    );
    const counters = await pool.query(
      `SELECT 1 FROM poll_option_vote_counters WHERE poll_id = $1`,
      [created.poll_id],
    );
    expect(tokens.rows).toHaveLength(0);
    expect(counters.rows).toHaveLength(0);
  });

  it.each(['cancel', 'reveal'] as const)(
    'serializes Official Vote with queued %s lifecycle transition',
    async (transition) => {
      const repository = createPgPollRepository(pool);
      const service = createPollService(repository, {
        selectShardId: () => FIXED_SHARD_ID,
      });
      await repository.ensureUser(creatorId, 'Creator');
      await repository.ensureUser(officialUserId, 'Official voter');
      await setUserTrustLevel(pool, officialUserId, 'official');
      const created = await service.createPoll(
        {
          creatorId,
          title: 'PG Official Vote lifecycle race',
          description: '',
          category: 'general',
          options: ['A', 'B'],
          eligibleRuleId: null,
          closesAt: new Date(Date.now() + 86_400_000),
          publish: true,
        },
        'Creator',
      );
      const [option] = await repository.listOptionsByPollId(created.poll_id);
      const blocker = await pool.connect();
      let released = false;
      try {
        await blocker.query('BEGIN');
        const pidResult = await blocker.query<{ pid: number }>(
          `SELECT pg_backend_pid() AS pid`,
        );
        const blockerPid = pidResult.rows[0]!.pid;
        await blocker.query(`SELECT 1 FROM polls WHERE id = $1 FOR UPDATE`, [
          created.poll_id,
        ]);
        if (transition === 'reveal') {
          await blocker.query(
            `UPDATE polls
             SET closes_at = NOW() - INTERVAL '1 second'
             WHERE id = $1`,
            [created.poll_id],
          );
        }

        const transitionAssertion = transition === 'cancel'
          ? expect(service.cancelPoll(created.poll_id, creatorId)).resolves.toMatchObject({
              public_lifecycle_state: 'cancelled',
            })
          : expect(service.revealPoll(created.poll_id)).resolves.toMatchObject({
              public_lifecycle_state: 'revealed',
            });
        await waitForBlockedPollLocks(pool, blockerPid, 1);
        const voteAssertion = expect(
          service.castOfficialVote(created.poll_id, officialUserId, option!.id),
        ).rejects.toMatchObject({
          code: 'POLL_VALIDATION',
          message: 'Poll is not collecting responses',
        });
        await waitForBlockedPollLocks(pool, blockerPid, 2);
        await blocker.query('COMMIT');
        released = true;
        await Promise.all([transitionAssertion, voteAssertion]);
      } finally {
        if (!released) {
          await blocker.query('ROLLBACK');
        }
        blocker.release();
      }

      const tokens = await pool.query(
        `SELECT 1 FROM poll_vote_tokens WHERE poll_id = $1`,
        [created.poll_id],
      );
      const counters = await pool.query(
        `SELECT 1 FROM poll_option_vote_counters WHERE poll_id = $1`,
        [created.poll_id],
      );
      expect(tokens.rows).toHaveLength(0);
      expect(counters.rows).toHaveLength(0);
    },
  );

  it('G7 vote-first rejects cancel and keeps the official vote', async () => {
    const repository = createPgPollRepository(pool);
    const service = createPollService(repository, {
      selectShardId: () => FIXED_SHARD_ID,
    });
    await repository.ensureUser(creatorId, 'Creator');
    await repository.ensureUser(officialUserId, 'Official voter');
    await setUserTrustLevel(pool, officialUserId, 'official');
    const created = await service.createPoll(
      {
        creatorId,
        title: 'G7 vote first',
        description: 'unchanged',
        category: 'general',
        options: ['A', 'B'],
        eligibleRuleId: null,
        closesAt: new Date(Date.now() + 86_400_000),
        publish: true,
      },
      'Creator',
    );
    const [option] = await repository.listOptionsByPollId(created.poll_id);
    const before = await pool.query<{
      title: string;
      description: string;
      category: string;
      published_at: Date;
    }>(
      `SELECT title, description, category, published_at
         FROM polls
        WHERE id = $1`,
      [created.poll_id],
    );
    const blocker = await pool.connect();
    let released = false;
    try {
      await blocker.query('BEGIN');
      const pidResult = await blocker.query<{ pid: number }>(
        `SELECT pg_backend_pid() AS pid`,
      );
      const blockerPid = pidResult.rows[0]!.pid;
      await blocker.query(`SELECT 1 FROM polls WHERE id = $1 FOR UPDATE`, [
        created.poll_id,
      ]);
      const voteAssertion = expect(
        service.castOfficialVote(created.poll_id, officialUserId, option!.id),
      ).resolves.toMatchObject({ voted: true });
      await waitForBlockedPollLocks(pool, blockerPid, 1);
      const cancelAssertion = expect(
        service.cancelPoll(created.poll_id, creatorId),
      ).rejects.toMatchObject({ code: 'LIFECYCLE_CONFLICT' });
      await waitForBlockedPollLocks(pool, blockerPid, 2);
      await blocker.query('COMMIT');
      released = true;
      await voteAssertion;
      await cancelAssertion;
    } finally {
      if (!released) {
        await blocker.query('ROLLBACK');
      }
      blocker.release();
    }

    const after = await pool.query<{
      title: string;
      description: string;
      category: string;
      published_at: Date;
      public_lifecycle_state: string;
    }>(
      `SELECT title, description, category, published_at, public_lifecycle_state
         FROM polls
        WHERE id = $1`,
      [created.poll_id],
    );
    expect(after.rows[0]).toMatchObject({
      title: before.rows[0]!.title,
      description: before.rows[0]!.description,
      category: before.rows[0]!.category,
      public_lifecycle_state: 'collecting',
    });
    expect(after.rows[0]!.published_at.toISOString()).toBe(
      before.rows[0]!.published_at.toISOString(),
    );
    const tokens = await pool.query<{ total: number }>(
      `SELECT COUNT(*)::int AS total FROM poll_vote_tokens WHERE poll_id = $1`,
      [created.poll_id],
    );
    const counters = await pool.query<{ total: number }>(
      `SELECT COALESCE(SUM(vote_count), 0)::int AS total
         FROM poll_option_vote_counters
        WHERE poll_id = $1`,
      [created.poll_id],
    );
    expect(tokens.rows[0]!.total).toBe(1);
    expect(counters.rows[0]!.total).toBe(1);
  });

  it('G7 cancel-first rejects the official vote without token or counter side effects', async () => {
    const repository = createPgPollRepository(pool);
    const service = createPollService(repository, {
      selectShardId: () => FIXED_SHARD_ID,
    });
    await repository.ensureUser(creatorId, 'Creator');
    await repository.ensureUser(officialUserId, 'Official voter');
    await setUserTrustLevel(pool, officialUserId, 'official');
    const created = await service.createPoll(
      {
        creatorId,
        title: 'G7 cancel first',
        description: 'unchanged',
        category: 'general',
        options: ['A', 'B'],
        eligibleRuleId: null,
        closesAt: new Date(Date.now() + 86_400_000),
        publish: true,
      },
      'Creator',
    );
    const [option] = await repository.listOptionsByPollId(created.poll_id);
    const blocker = await pool.connect();
    let released = false;
    try {
      await blocker.query('BEGIN');
      const pidResult = await blocker.query<{ pid: number }>(
        `SELECT pg_backend_pid() AS pid`,
      );
      const blockerPid = pidResult.rows[0]!.pid;
      await blocker.query(`SELECT 1 FROM polls WHERE id = $1 FOR UPDATE`, [
        created.poll_id,
      ]);
      const cancelAssertion = expect(
        service.cancelPoll(created.poll_id, creatorId),
      ).resolves.toMatchObject({ public_lifecycle_state: 'cancelled' });
      await waitForBlockedPollLocks(pool, blockerPid, 1);
      const voteAssertion = expect(
        service.castOfficialVote(created.poll_id, officialUserId, option!.id),
      ).rejects.toMatchObject({
        code: 'POLL_VALIDATION',
        message: 'Poll is not collecting responses',
      });
      await waitForBlockedPollLocks(pool, blockerPid, 2);
      await blocker.query('COMMIT');
      released = true;
      await Promise.all([cancelAssertion, voteAssertion]);
    } finally {
      if (!released) {
        await blocker.query('ROLLBACK');
      }
      blocker.release();
    }

    const tokens = await pool.query<{ total: number }>(
      `SELECT COUNT(*)::int AS total FROM poll_vote_tokens WHERE poll_id = $1`,
      [created.poll_id],
    );
    const counters = await pool.query<{ total: number }>(
      `SELECT COALESCE(SUM(vote_count), 0)::int AS total
         FROM poll_option_vote_counters
        WHERE poll_id = $1`,
      [created.poll_id],
    );
    expect(tokens.rows[0]!.total).toBe(0);
    expect(counters.rows[0]!.total).toBe(0);
  });

  it(
    'G7 rejects cancel when the lock wait outlasts the withdrawal window',
    async () => {
      const repository = createPgPollRepository(pool);
      const service = createPollService(repository, {
        selectShardId: () => FIXED_SHARD_ID,
      });
      await repository.ensureUser(creatorId, 'Creator');
      const created = await service.createPoll(
        {
          creatorId,
          title: 'G7 lock-wait window',
          description: 'unchanged',
          category: 'general',
          options: ['A', 'B'],
          eligibleRuleId: null,
          closesAt: new Date(Date.now() + 86_400_000),
          publish: true,
        },
        'Creator',
      );
      await pool.query(
        `UPDATE polls
            SET published_at = clock_timestamp() - interval '10 minutes' + interval '12 seconds'
          WHERE id = $1`,
        [created.poll_id],
      );
      expect(await withdrawalWindowExpired(pool, created.poll_id)).toBe(false);

      const blocker = await pool.connect();
      let released = false;
      try {
        await blocker.query('BEGIN');
        const pidResult = await blocker.query<{ pid: number }>(
          `SELECT pg_backend_pid() AS pid`,
        );
        const blockerPid = pidResult.rows[0]!.pid;
        await blocker.query(`SELECT 1 FROM polls WHERE id = $1 FOR UPDATE`, [
          created.poll_id,
        ]);
        const cancelAssertion = expect(
          service.cancelPoll(created.poll_id, creatorId),
        ).rejects.toMatchObject({ code: 'LIFECYCLE_CONFLICT' });
        await waitForBlockedPollLocks(pool, blockerPid, 1);
        expect(await withdrawalWindowExpired(pool, created.poll_id)).toBe(false);
        const expiredWhileWaiting = await waitUntilWithdrawalWindowExpired(
          pool,
          created.poll_id,
        );
        expect(expiredWhileWaiting).toBe(true);
        await waitForBlockedPollLocks(pool, blockerPid, 1);
        await blocker.query('COMMIT');
        released = true;
        await cancelAssertion;
      } finally {
        if (!released) {
          await blocker.query('ROLLBACK');
        }
        blocker.release();
      }

      const after = await pool.query<{ public_lifecycle_state: string; cancelled_at: Date | null }>(
        `SELECT public_lifecycle_state, cancelled_at
           FROM polls
          WHERE id = $1`,
        [created.poll_id],
      );
      expect(after.rows[0]).toEqual({
        public_lifecycle_state: 'collecting',
        cancelled_at: null,
      });
    },
    30_000,
  );
});

async function withdrawalWindowExpired(
  pool: ReturnType<typeof createIntegrationPool>,
  pollId: string,
): Promise<boolean> {
  const result = await pool.query<{ expired: boolean }>(
    `SELECT clock_timestamp() > published_at + interval '10 minutes' AS expired
       FROM polls
      WHERE id = $1`,
    [pollId],
  );
  return result.rows[0]!.expired;
}

async function waitUntilWithdrawalWindowExpired(
  pool: ReturnType<typeof createIntegrationPool>,
  pollId: string,
): Promise<boolean> {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    if (await withdrawalWindowExpired(pool, pollId)) {
      return true;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return false;
}
