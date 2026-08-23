import type { PublicGovernanceEventRepository } from './repository.js';
import type { PublicGovernanceEventList } from './types.js';

export type PublicGovernanceEventService = {
  listVisibleRecentEvents(): Promise<PublicGovernanceEventList>;
  listVisibleEventsByPollId(pollId: string): Promise<PublicGovernanceEventList>;
};

export function createPublicGovernanceEventService(
  repository: PublicGovernanceEventRepository,
): PublicGovernanceEventService {
  return {
    async listVisibleRecentEvents() {
      const rows = await repository.listVisibleRecentEvents();
      return { events: rows.map(toPublicEvent) };
    },
    async listVisibleEventsByPollId(pollId) {
      const rows = await repository.listVisibleEventsByPollId(pollId);
      return { events: rows.map(toPublicEvent) };
    },
  };
}

function toPublicEvent(
  row: Awaited<
    ReturnType<PublicGovernanceEventRepository['listVisibleRecentEvents']>
  >[number],
) {
  return {
    event_id: row.id,
    poll_id: row.poll_id,
    rule_code: row.rule_code,
    action_code: row.action_code,
    is_emergency: row.is_emergency,
    occurred_at: row.occurred_at.toISOString(),
  };
}
