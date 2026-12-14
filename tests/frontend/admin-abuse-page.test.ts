import { afterEach, describe, expect, it, vi } from 'vitest';
import * as page from '../../public/frontend/admin-page.js';

afterEach(() => {
  page.clearAdminToken();
});

describe('admin abuse review frontend helpers', () => {
  it('lists cases with an optional status filter and bearer auth (no credentials)', async () => {
    page.setAdminToken('test-admin-token');
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      json: async () => ({ cases: [], next_cursor: null }),
    }));

    await page.listAbuseCases({ status: 'open' }, { fetchImpl });

    const [url, options] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/admin/abuse-cases?status=open');
    expect(options.credentials).toBe('omit');
    expect((options.headers as Record<string, string>).Authorization).toBe(
      'Bearer test-admin-token',
    );
  });

  it('creates a case and records an action through the abuse endpoints', async () => {
    page.setAdminToken('test-admin-token');
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      json: async () => ({ case_id: 'case-1', status: 'open' }),
    }));

    await page.createAbuseCase(
      {
        case_type: 'vote_abuse',
        target_type: 'poll',
        summary: 'Repeated rate-limit events',
        event_ids: ['11111111-1111-4111-8111-111111111111'],
      },
      { fetchImpl },
    );
    let [url, options] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/admin/abuse-cases');
    expect(options.method).toBe('POST');
    expect(JSON.parse(String(options.body))).toMatchObject({
      case_type: 'vote_abuse',
      event_ids: ['11111111-1111-4111-8111-111111111111'],
    });

    await page.recordAbuseCaseAction(
      'case-1',
      { action_type: 'dismiss', reason_code: 'shared_network', reason_text: 'Shared network' },
      { fetchImpl },
    );
    [url, options] = fetchImpl.mock.calls[1] as unknown as [string, RequestInit];
    expect(url).toBe('/admin/abuse-cases/case-1/actions');
    expect(JSON.parse(String(options.body))).toMatchObject({ action_type: 'dismiss' });
  });

  it('throws a generic error on non-ok responses without leaking server detail', async () => {
    page.setAdminToken('test-admin-token');
    const fetchImpl = vi.fn(async () => ({
      ok: false,
      json: async () => ({ error: 'ADMIN_FORBIDDEN', message: 'secret detail' }),
    }));

    await expect(page.listAbuseCases({}, { fetchImpl })).rejects.toThrow(
      'Unable to load abuse cases',
    );
  });
});
