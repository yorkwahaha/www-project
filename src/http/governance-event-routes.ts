import type { IncomingMessage, ServerResponse } from 'node:http';
import type { PublicGovernanceEventService } from '../governance/service.js';
import { sendJson } from './json.js';

export function createGovernanceEventRouteHandlers(
  publicGovernanceEventService: PublicGovernanceEventService,
) {
  return {
    async handleGetRecentGovernanceEvents(
      _req: IncomingMessage,
      res: ServerResponse,
    ): Promise<void> {
      const result = await publicGovernanceEventService.listVisibleRecentEvents();
      sendJson(res, 200, result);
    },
    async handleGetPollGovernanceEvents(
      _req: IncomingMessage,
      res: ServerResponse,
      pollId: string,
    ): Promise<void> {
      const result =
        await publicGovernanceEventService.listVisibleEventsByPollId(pollId);
      sendJson(res, 200, result);
    },
  };
}
