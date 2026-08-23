import type { Pool, PoolClient } from 'pg';
import {
  PUBLIC_GOVERNANCE_EVENT_LIST_LIMIT,
  type InsertPublicGovernanceEventRow,
  type PublicGovernanceEventRow,
} from './types.js';

const PUBLIC_GOVERNANCE_EVENT_SELECT = `SELECT
  event.id,
  event.poll_id,
  event.rule_code,
  event.action_code,
  event.is_emergency,
  event.occurred_at
FROM public_governance_events AS event
INNER JOIN polls AS poll ON poll.id = event.poll_id
WHERE poll.status IN ('active', 'closed')`;

export type PublicGovernanceEventRepository = {
  listVisibleRecentEvents(): Promise<PublicGovernanceEventRow[]>;
  listVisibleEventsByPollId(pollId: string): Promise<PublicGovernanceEventRow[]>;
};

export async function insertPublicGovernanceEvent(
  client: PoolClient,
  row: InsertPublicGovernanceEventRow,
): Promise<void> {
  await client.query(
    `INSERT INTO public_governance_events (
       id, poll_id, rule_code, action_code, is_emergency, occurred_at
     )
     VALUES (
       COALESCE($1::uuid, gen_random_uuid()),
       $2, $3, $4, $5, $6
     )`,
    [
      row.id ?? null,
      row.poll_id,
      row.rule_code,
      row.action_code,
      row.is_emergency,
      row.occurred_at,
    ],
  );
}

export function createPgPublicGovernanceEventRepository(
  pool: Pool,
): PublicGovernanceEventRepository {
  return {
    async listVisibleRecentEvents() {
      const result = await pool.query<PublicGovernanceEventRow>(
        `${PUBLIC_GOVERNANCE_EVENT_SELECT}
         ORDER BY event.occurred_at DESC, event.id DESC
         LIMIT $1`,
        [PUBLIC_GOVERNANCE_EVENT_LIST_LIMIT],
      );
      return result.rows;
    },

    async listVisibleEventsByPollId(pollId) {
      const result = await pool.query<PublicGovernanceEventRow>(
        `${PUBLIC_GOVERNANCE_EVENT_SELECT}
           AND event.poll_id = $1
         ORDER BY event.occurred_at DESC, event.id DESC
         LIMIT $2`,
        [pollId, PUBLIC_GOVERNANCE_EVENT_LIST_LIMIT],
      );
      return result.rows;
    },
  };
}
