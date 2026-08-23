import { describe, expect, it } from 'vitest';
import { createInMemoryPublicGovernanceEventRepository } from '../../src/governance/in-memory-repository.js';
import { createPublicGovernanceEventService } from '../../src/governance/service.js';
import { createHttpServer } from '../../src/http/server.js';
import {
  adminBId,
  adminAuthHeaders,
  adminRequest,
  approveCorrectionRequest,
  createAdminHttpFixture,
  createPendingSuspendedCorrectionRequest,
  createSuspendedAdminHttpFixture,
  defaultPollId,
  withServer,
} from './helpers/admin-http-fixture.js';

const DENIED_KEYS = [
  'admin_id',
  'created_by_admin_id',
  'requester_admin_id',
  'applied_by_admin_id',
  'reporter_id',
  'jury_id',
  'option_id',
  'user_id',
  'session_id',
  'device_id',
  'request_id',
  'vote_count',
  'risk_score',
  'title',
  'body',
  'reason',
] as const;

function createServer(fixture: ReturnType<typeof createAdminHttpFixture>) {
  return createHttpServer({
    pollService: fixture.pollService,
    adminCorrection: fixture.adminCorrection,
    adminAuth: fixture.adminAuth,
    publicGovernanceEventService: createPublicGovernanceEventService(
      createInMemoryPublicGovernanceEventRepository(
        fixture.correctionRepo.polls,
        fixture.correctionRepo.governanceEvents,
      ),
    ),
  });
}

function assertNoDeniedKeys(value: unknown): void {
  if (Array.isArray(value)) {
    for (const item of value) {
      assertNoDeniedKeys(item);
    }
    return;
  }
  if (typeof value !== 'object' || value === null) {
    return;
  }
  for (const [key, nestedValue] of Object.entries(value)) {
    expect(DENIED_KEYS).not.toContain(key);
    assertNoDeniedKeys(nestedValue);
  }
}

describe('G5 public governance event routes', () => {
  it('returns coded events after suspended correction apply', async () => {
    const fixture = createSuspendedAdminHttpFixture();
    const server = createServer(fixture);

    await withServer(server, async (baseUrl) => {
      const requestId = await createPendingSuspendedCorrectionRequest(
        baseUrl,
        fixture,
      );
      await approveCorrectionRequest(baseUrl, requestId);
      const applied = await adminRequest(
        baseUrl,
        'POST',
        `/admin/suspended-correction-requests/${requestId}/apply`,
        { headers: adminAuthHeaders(adminBId) },
      );
      expect(applied.status).toBe(200);

      const pollEvents = await adminRequest(
        baseUrl,
        'GET',
        `/polls/${fixture.pollId}/governance-events`,
      );
      const siteEvents = await adminRequest(baseUrl, 'GET', '/governance-events');

      expect(pollEvents.status).toBe(200);
      expect(pollEvents.body.events).toEqual([
        {
          event_id: expect.any(String),
          poll_id: fixture.pollId,
          rule_code: 'admin_typo_correction',
          action_code: 'applied',
          is_emergency: false,
          occurred_at: '2026-06-15T10:00:00.000Z',
        },
      ]);
      expect(siteEvents.status).toBe(200);
      expect(siteEvents.body.events).toEqual(pollEvents.body.events);
      assertNoDeniedKeys(pollEvents.body);
      assertNoDeniedKeys(siteEvents.body);
    });
  });

  it('hides events for non-public polls and strips extra stored fields', async () => {
    const fixture = createSuspendedAdminHttpFixture();
    fixture.correctionRepo.governanceEvents.push({
      id: '11111111-1111-4111-8111-111111111111',
      poll_id: fixture.pollId,
      rule_code: 'emergency_safety',
      action_code: 'poll_hidden',
      is_emergency: true,
      occurred_at: new Date('2026-06-15T10:00:00.000Z'),
      reporter_id: '22222222-2222-4222-8222-222222222222',
      option_id: '33333333-3333-4333-8333-333333333333',
      vote_count: 7,
      risk_score: 99,
    });
    const server = createServer(fixture);

    await withServer(server, async (baseUrl) => {
      const pollEvents = await adminRequest(
        baseUrl,
        'GET',
        `/polls/${fixture.pollId}/governance-events`,
      );
      const siteEvents = await adminRequest(baseUrl, 'GET', '/governance-events');
      expect(pollEvents.status).toBe(200);
      expect(pollEvents.body).toEqual({ events: [] });
      expect(siteEvents.body).toEqual({ events: [] });
      assertNoDeniedKeys(pollEvents.body);
    });
  });

  it('returns an empty list for unknown or event-free polls', async () => {
    const fixture = createAdminHttpFixture();
    const server = createServer(fixture);
    await withServer(server, async (baseUrl) => {
      const none = await adminRequest(
        baseUrl,
        'GET',
        `/polls/${defaultPollId}/governance-events`,
      );
      const unknown = await adminRequest(
        baseUrl,
        'GET',
        `/polls/${crypto.randomUUID()}/governance-events`,
      );
      expect(none.status).toBe(200);
      expect(none.body).toEqual({ events: [] });
      expect(unknown.status).toBe(200);
      expect(unknown.body).toEqual({ events: [] });
    });
  });

  it('returns 400 INVALID_POLL_ID for an invalid poll id', async () => {
    const fixture = createAdminHttpFixture();
    const server = createServer(fixture);
    await withServer(server, async (baseUrl) => {
      const response = await adminRequest(
        baseUrl,
        'GET',
        '/polls/not-a-uuid/governance-events',
      );
      expect(response.status).toBe(400);
      expect(response.body.error).toBe('INVALID_POLL_ID');
    });
  });
});
