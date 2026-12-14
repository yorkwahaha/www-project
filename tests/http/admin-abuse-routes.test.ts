import { describe, expect, it } from 'vitest';
import { createInMemoryAbuseReviewRepository } from '../../src/abuse/in-memory-review-repository.js';
import { createUserAuthResolver } from '../../src/auth/user-auth-resolver.js';
import { createHttpServer } from '../../src/http/server.js';
import { createTestAdminAuth } from '../helpers/admin-auth.js';
import {
  adminAuthHeaders,
  adminRequest,
  createAdminHttpFixture,
  defaultAdminId,
  nonAdminCredentialId,
  readOnlyAdminId,
  withServer,
  adminBId,
} from './helpers/admin-http-fixture.js';

const eventId = '11111111-1111-4111-8111-111111111111';
const unknownCaseId = '99999999-9999-4999-8999-999999999999';

async function makeServer() {
  const fixture = createAdminHttpFixture();
  const reviewRepository = createInMemoryAbuseReviewRepository();
  reviewRepository.ensureAdmin(defaultAdminId);
  reviewRepository.ensureAdmin(adminBId);
  reviewRepository.seedAuditEvent(eventId);
  const adminAuth = createTestAdminAuth([
    {
      adminId: defaultAdminId,
      permissions: ['correction:read', 'correction:write', 'abuse:read', 'abuse:write'],
    },
    { adminId: readOnlyAdminId, permissions: ['abuse:read'] },
    { adminId: nonAdminCredentialId, permissions: ['correction:read'] },
  ]);
  const server = createHttpServer({
    pollService: fixture.pollService,
    adminCorrection: fixture.adminCorrection,
    adminAuth,
    abuseReviewRepository: reviewRepository,
    userAuthResolver: createUserAuthResolver({ mode: 'production' }),
  });
  return { server, reviewRepository };
}

describe('admin abuse review routes', () => {
  it('requires authentication and abuse:read for the queue', async () => {
    const { server } = await makeServer();

    await withServer(server, async (baseUrl) => {
      const unauthenticated = await fetch(`${baseUrl}/admin/abuse-cases`);
      expect(unauthenticated.status).toBe(401);

      const correctionOnly = await adminRequest(baseUrl, 'GET', '/admin/abuse-cases', {
        headers: adminAuthHeaders(nonAdminCredentialId),
      });
      expect(correctionOnly.status).toBe(403);
      expect(correctionOnly.body.error).toBe('ADMIN_FORBIDDEN');

      const ok = await adminRequest(baseUrl, 'GET', '/admin/abuse-cases', {
        headers: adminAuthHeaders(readOnlyAdminId),
      });
      expect(ok.status).toBe(200);
      expect(ok.body.cases).toEqual([]);
    });
  });

  it('creates a case, links events, assigns, and dismisses (full flow)', async () => {
    const { server } = await makeServer();

    await withServer(server, async (baseUrl) => {
      const headers = adminAuthHeaders(defaultAdminId);
      const created = await adminRequest(baseUrl, 'POST', '/admin/abuse-cases', {
        headers,
        body: {
          case_type: 'vote_abuse',
          target_type: 'poll',
          poll_id: '44444444-4444-4444-8444-444444444444',
          summary: 'Repeated rate-limit events against one poll',
          event_ids: [eventId],
        },
      });
      expect(created.status).toBe(201);
      const caseId = created.body.case_id as string;
      expect(created.body.status).toBe('open');

      const detail = await adminRequest(baseUrl, 'GET', `/admin/abuse-cases/${caseId}`, {
        headers,
      });
      expect(detail.status).toBe(200);
      expect(detail.body.event_ids).toEqual([eventId]);
      expect(detail.body.actions).toHaveLength(1);

      const assigned = await adminRequest(
        baseUrl,
        'POST',
        `/admin/abuse-cases/${caseId}/actions`,
        {
          headers,
          body: {
            action_type: 'assign',
            reason_code: 'triage',
            reason_text: 'Assigning to second reviewer',
            assigned_admin_id: adminBId,
          },
        },
      );
      expect(assigned.body).toMatchObject({ status: 'investigating' });

      const dismissed = await adminRequest(
        baseUrl,
        'POST',
        `/admin/abuse-cases/${caseId}/actions`,
        {
          headers,
          body: {
            action_type: 'dismiss',
            reason_code: 'shared_network',
            reason_text: 'Shared network behavior',
          },
        },
      );
      expect(dismissed.body).toMatchObject({ status: 'dismissed' });

      const lateWarn = await adminRequest(
        baseUrl,
        'POST',
        `/admin/abuse-cases/${caseId}/actions`,
        {
          headers,
          body: {
            action_type: 'warn',
            reason_code: 'late',
            reason_text: 'Too late',
          },
        },
      );
      expect(lateWarn.status).toBe(409);
      expect(lateWarn.body.error).toBe('CASE_CLOSED');
    });
  });

  it('enforces write permission, body validation, and event existence', async () => {
    const { server } = await makeServer();

    await withServer(server, async (baseUrl) => {
      const readOnlyCreate = await adminRequest(baseUrl, 'POST', '/admin/abuse-cases', {
        headers: adminAuthHeaders(readOnlyAdminId),
        body: {
          case_type: 'vote_abuse',
          target_type: 'system',
          summary: 'Tabs on scanner traffic',
        },
      });
      expect(readOnlyCreate.status).toBe(403);

      const headers = adminAuthHeaders(defaultAdminId);
      const badType = await adminRequest(baseUrl, 'POST', '/admin/abuse-cases', {
        headers,
        body: { case_type: 'nope', target_type: 'system', summary: 'x' },
      });
      expect(badType.status).toBe(400);

      const unknownEvent = await adminRequest(baseUrl, 'POST', '/admin/abuse-cases', {
        headers,
        body: {
          case_type: 'vote_abuse',
          target_type: 'system',
          summary: 'Missing event link',
          event_ids: ['22222222-2222-4222-8222-222222222222'],
        },
      });
      expect(unknownEvent.status).toBe(400);
      expect(unknownEvent.body.error).toBe('EVENT_NOT_FOUND');

      const badQuery = await adminRequest(
        baseUrl,
        'GET',
        '/admin/abuse-cases?status=open&bogus=1',
        { headers },
      );
      expect(badQuery.status).toBe(400);
    });
  });

  it('validates case id format and returns 404 for unknown cases', async () => {
    const { server } = await makeServer();

    await withServer(server, async (baseUrl) => {
      const headers = adminAuthHeaders(defaultAdminId);
      const malformed = await adminRequest(baseUrl, 'GET', '/admin/abuse-cases/not-a-uuid', {
        headers,
      });
      expect(malformed.status).toBe(400);
      expect(malformed.body.error).toBe('INVALID_CASE_ID');

      const missing = await adminRequest(
        baseUrl,
        'GET',
        `/admin/abuse-cases/${unknownCaseId}`,
        { headers },
      );
      expect(missing.status).toBe(404);
      expect(missing.body.error).toBe('CASE_NOT_FOUND');
    });
  });
});
