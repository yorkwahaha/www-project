import { describe, expect, it } from 'vitest';
import {
  adminAuthHeaders,
  adminRequest,
  createAdminHttpFixture,
  createAdminHttpServer,
  createPendingCorrectionRequest,
  withServer,
} from './helpers/admin-http-fixture.js';

describe('HTTP proposer decision RED', () => {
  it('RED proposer reject returns 403 and leaves the request pending', async () => {
    const fixture = createAdminHttpFixture();
    const server = createAdminHttpServer(fixture);

    await withServer(server, async (baseUrl) => {
      const requestId = await createPendingCorrectionRequest(baseUrl, fixture);
      const response = await adminRequest(
        baseUrl,
        'POST',
        `/admin/correction-requests/${requestId}/decisions`,
        {
          headers: adminAuthHeaders(fixture.adminId),
          body: { decision: 'reject', reason_code: 'SELF' },
        },
      );

      expect(response.status).toBe(403);
      expect(response.body.request_status).toBeUndefined();
      expect(fixture.correctionRepo.correctionRequests.get(requestId)!.status).toBe('pending');
      expect(fixture.correctionRepo.decisionLogs).toHaveLength(0);
    });
  });
});
