import { describe, expect, it } from 'vitest';
import {
  adminBId,
  adminCId,
  adminAuthHeaders,
  adminRequest,
  createAdminHttpFixture,
  createAdminHttpServer,
  createPendingCorrectionRequest,
  withServer,
} from './helpers/admin-http-fixture.js';

describe('HTTP dual decision blind RED', () => {
  it('RED first reject leaves review, audit, and pending queue unchanged for the other admin', async () => {
    const fixture = createAdminHttpFixture();
    const server = createAdminHttpServer(fixture);

    await withServer(server, async (baseUrl) => {
      const requestId = await createPendingCorrectionRequest(baseUrl, fixture);
      const reviewBefore = await adminRequest(
        baseUrl,
        'GET',
        `/admin/correction-requests/${requestId}/review-context`,
        { headers: adminAuthHeaders(adminCId) },
      );
      const auditBefore = await adminRequest(
        baseUrl,
        'GET',
        `/admin/correction-requests/${requestId}/audit-record`,
        { headers: adminAuthHeaders(adminCId) },
      );
      const queueBefore = await adminRequest(baseUrl, 'GET', '/admin/correction-audit?status=pending', {
        headers: adminAuthHeaders(adminCId),
      });

      const decision = await adminRequest(
        baseUrl,
        'POST',
        `/admin/correction-requests/${requestId}/decisions`,
        {
          headers: adminAuthHeaders(adminBId),
          body: { decision: 'reject', reason_code: 'NO' },
        },
      );
      expect(decision.status).toBe(200);
      expect(decision.body.request_status).toBe('pending');

      const reviewAfter = await adminRequest(
        baseUrl,
        'GET',
        `/admin/correction-requests/${requestId}/review-context`,
        { headers: adminAuthHeaders(adminCId) },
      );
      const auditAfter = await adminRequest(
        baseUrl,
        'GET',
        `/admin/correction-requests/${requestId}/audit-record`,
        { headers: adminAuthHeaders(adminCId) },
      );
      const queueAfter = await adminRequest(baseUrl, 'GET', '/admin/correction-audit?status=pending', {
        headers: adminAuthHeaders(adminCId),
      });

      expect(reviewAfter.body).toEqual(reviewBefore.body);
      expect(auditAfter.body).toEqual(auditBefore.body);
      expect(queueAfter.body).toEqual(queueBefore.body);
      expect(JSON.stringify(auditAfter.body)).not.toContain('reject');
    });
  });
});
