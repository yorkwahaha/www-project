import { isPublicDirectReadable } from '../polls/public-visibility.js';
import type { PollRow } from '../polls/types.js';
import type { PublicGovernanceEventRepository } from './repository.js';
import {
  GOVERNANCE_ACTION_CODES,
  GOVERNANCE_RULE_CODES,
  PUBLIC_GOVERNANCE_EVENT_LIST_LIMIT,
  type GovernanceActionCode,
  type GovernanceRuleCode,
  type PublicGovernanceEventRow,
} from './types.js';

export function createInMemoryPublicGovernanceEventRepository(
  polls: ReadonlyMap<string, PollRow> = new Map(),
  events: readonly unknown[] = [],
): PublicGovernanceEventRepository {
  return {
    async listVisibleRecentEvents() {
      return visibleEvents(polls, events, null);
    },
    async listVisibleEventsByPollId(pollId) {
      return visibleEvents(polls, events, pollId);
    },
  };
}

function visibleEvents(
  polls: ReadonlyMap<string, PollRow>,
  events: readonly unknown[],
  pollId: string | null,
): PublicGovernanceEventRow[] {
  return events
    .filter(isPublicGovernanceEventRow)
    .filter((event) => {
      if (pollId !== null && event.poll_id !== pollId) {
        return false;
      }
      const poll = polls.get(event.poll_id);
      return Boolean(poll && isPublicDirectReadable(poll));
    })
    .sort(
      (a, b) =>
        b.occurred_at.getTime() - a.occurred_at.getTime() || b.id.localeCompare(a.id),
    )
    .slice(0, PUBLIC_GOVERNANCE_EVENT_LIST_LIMIT)
    .map(toPublicGovernanceEventRow);
}

function isPublicGovernanceEventRow(
  value: unknown,
): value is PublicGovernanceEventRow {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  return (
    'id' in value &&
    typeof value.id === 'string' &&
    'poll_id' in value &&
    typeof value.poll_id === 'string' &&
    'rule_code' in value &&
    typeof value.rule_code === 'string' &&
    (GOVERNANCE_RULE_CODES as readonly string[]).includes(value.rule_code) &&
    'action_code' in value &&
    typeof value.action_code === 'string' &&
    (GOVERNANCE_ACTION_CODES as readonly string[]).includes(value.action_code) &&
    'is_emergency' in value &&
    typeof value.is_emergency === 'boolean' &&
    'occurred_at' in value &&
    value.occurred_at instanceof Date
  );
}

function toPublicGovernanceEventRow(
  event: PublicGovernanceEventRow,
): PublicGovernanceEventRow {
  return {
    id: event.id,
    poll_id: event.poll_id,
    rule_code: event.rule_code as GovernanceRuleCode,
    action_code: event.action_code as GovernanceActionCode,
    is_emergency: event.is_emergency,
    occurred_at: event.occurred_at,
  };
}
