import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createHttpServer } from '../../src/http/server.js';
import { createInMemoryPollRepository } from '../../src/polls/in-memory-repository.js';
import { createPollService } from '../../src/polls/service.js';

const ADMIN_PAGE_JS = 'public/frontend/admin-page.js';

async function loadModule(relativePath: string) {
  const url = pathToFileURL(join(process.cwd(), relativePath)).href;
  return import(/* @vite-ignore */ url);
}

type FakeElement = {
  tagName: string;
  className: string;
  textContent: string;
  type: string;
  hidden: boolean;
  children: FakeElement[];
  listeners: Record<string, Array<() => void>>;
  ownerDocument: { createElement: (tag: string) => FakeElement };
  append: (...nodes: FakeElement[]) => void;
  replaceChildren: () => void;
  addEventListener: (name: string, fn: () => void) => void;
};

function fakeDocument() {
  const createElement = (tag: string): FakeElement => {
    const element: FakeElement = {
      tagName: tag,
      className: '',
      textContent: '',
      type: '',
      hidden: false,
      children: [],
      listeners: {},
      ownerDocument: { createElement },
      append: (...nodes: FakeElement[]) => {
        element.children.push(...nodes);
      },
      replaceChildren: () => {
        element.children = [];
      },
      addEventListener: (name: string, fn: () => void) => {
        (element.listeners[name] ??= []).push(fn);
      },
    };
    return element;
  };
  return { createElement };
}

function collectText(element: FakeElement): string {
  return [element.textContent, ...element.children.map(collectText)].join('\n');
}

function collectButtons(element: FakeElement): FakeElement[] {
  return [
    ...(element.tagName === 'button' ? [element] : []),
    ...element.children.flatMap(collectButtons),
  ];
}

describe('admin audit page module', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads the audit queue with the bearer token in memory only', async () => {
    const page = await loadModule(ADMIN_PAGE_JS);
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      json: async () => ({ items: [], next_cursor: null }),
    }));

    page.setAdminToken('test-admin-token');
    const result = await page.loadCorrectionAudit({ fetchImpl });

    expect(result).toEqual({ items: [], next_cursor: null });
    expect(fetchImpl).toHaveBeenCalledWith('/admin/correction-audit', {
      method: 'GET',
      credentials: 'omit',
      cache: 'no-store',
      headers: { Authorization: 'Bearer test-admin-token' },
    });

    page.clearAdminToken();
  });

  it('never writes the token to storage, cookies, or URLs', async () => {
    const source = await readFile(join(process.cwd(), ADMIN_PAGE_JS), 'utf8');

    expect(source).not.toContain('localStorage');
    expect(source).not.toContain('sessionStorage');
    expect(source).not.toContain('document.cookie');
    expect(source).not.toContain('indexedDB');
    expect(source).not.toContain('innerHTML');
    expect(source).toContain('pagehide');
  });

  it('loads review context and submits a blind decision', async () => {
    const page = await loadModule(ADMIN_PAGE_JS);
    page.setAdminToken('test-admin-token');
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      json: async () => ({ request_id: 'req-1' }),
    }));

    await page.loadReviewContext('req-1', { fetchImpl });
    expect(fetchImpl).toHaveBeenCalledWith(
      '/admin/correction-requests/req-1/review-context',
      expect.objectContaining({ method: 'GET', credentials: 'omit' }),
    );

    await page.submitCorrectionDecision(
      'req-1',
      { decision: 'approve', reasonCode: 'TYPO_OK', reasonText: 'clear typo' },
      { fetchImpl },
    );
    const [url, options] = fetchImpl.mock.calls[1] as unknown as [string, RequestInit];
    expect(url).toBe('/admin/correction-requests/req-1/decisions');
    expect(options.method).toBe('POST');
    expect(JSON.parse(String(options.body))).toEqual({
      decision: 'approve',
      reason_code: 'TYPO_OK',
      reason_text: 'clear typo',
    });

    page.clearAdminToken();
  });

  it('applies via the suspended endpoint only for correction_pending polls', async () => {
    const page = await loadModule(ADMIN_PAGE_JS);
    page.setAdminToken('test-admin-token');
    const fetchImpl = vi.fn(async () => ({ ok: true, json: async () => ({}) }));

    await page.applyCorrection('req-1', { suspended: true }, { fetchImpl });
    await page.applyCorrection('req-2', { suspended: false }, { fetchImpl });

    expect(fetchImpl.mock.calls[0][0]).toBe(
      '/admin/suspended-correction-requests/req-1/apply',
    );
    expect(fetchImpl.mock.calls[1][0]).toBe('/admin/correction-requests/req-2/apply');
    page.clearAdminToken();
  });

  it('renders blind state without counts and shows apply only when approved', async () => {
    const page = await loadModule(ADMIN_PAGE_JS);
    const doc = fakeDocument();
    const panel = doc.createElement('section');

    page.renderReviewContext(panel, {
      request_id: 'req-1',
      request_status: 'pending',
      poll_status: 'active',
      correction_target_field: 'title',
      original_text: 'Before',
      proposed_text: 'After',
      valid_until: '2026-06-08T00:00:00.000Z',
      viewer_has_submitted: false,
      decision_summary: { state: 'pending_blind' },
    }, { onApply: () => undefined });
    const blindText = collectText(panel);
    expect(blindText).toContain('盲審中');
    expect(blindText).toContain('Before');
    expect(collectButtons(panel)).toHaveLength(0);

    page.renderReviewContext(panel, {
      request_id: 'req-1',
      request_status: 'approved',
      poll_status: 'active',
      correction_target_field: 'title',
      original_text: 'Before',
      proposed_text: 'After',
      valid_until: '2026-06-08T00:00:00.000Z',
      viewer_has_submitted: true,
      decision_summary: { state: 'pending_blind' },
    }, { onApply: () => undefined });
    const buttons = collectButtons(panel);
    expect(buttons).toHaveLength(1);
    expect(buttons[0].textContent).toBe('套用更正');
  });

  it('creates correction requests via normal and suspended endpoints', async () => {
    const page = await loadModule(ADMIN_PAGE_JS);
    page.setAdminToken('test-admin-token');
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      json: async () => ({ request_id: 'req-new', status: 'pending' }),
    }));

    await page.createCorrectionRequest(
      {
        pollId: '11111111-1111-4111-8111-111111111111',
        correctionTargetField: 'title',
        proposedText: 'Fixed Title',
        reason: 'clear typo',
      },
      { fetchImpl },
    );
    const [normalUrl, normalOptions] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(normalUrl).toBe('/admin/correction-requests');
    expect(normalOptions.method).toBe('POST');
    expect(JSON.parse(String(normalOptions.body))).toEqual({
      poll_id: '11111111-1111-4111-8111-111111111111',
      correction_target_field: 'title',
      proposed_text: 'Fixed Title',
      reason: 'clear typo',
    });

    await page.createCorrectionRequest(
      {
        pollId: '11111111-1111-4111-8111-111111111111',
        correctionTargetField: 'option_text',
        correctionTargetId: '22222222-2222-4222-8222-222222222222',
        proposedText: 'Fixed Option',
        reason: 'clear typo on suspended poll',
        suspended: true,
      },
      { fetchImpl },
    );
    const [suspendedUrl, suspendedOptions] = fetchImpl.mock.calls[1] as unknown as [
      string,
      RequestInit,
    ];
    expect(suspendedUrl).toBe('/admin/suspended-correction-requests');
    expect(JSON.parse(String(suspendedOptions.body))).toEqual(
      expect.objectContaining({
        correction_target_field: 'option_text',
        correction_target_id: '22222222-2222-4222-8222-222222222222',
      }),
    );
    page.clearAdminToken();
  });

  it('serves GET /admin and its module script', async () => {
    const server = createHttpServer({
      pollService: createPollService(createInMemoryPollRepository()),
    });
    server.listen(0, '127.0.0.1');
    try {
      await once(server, 'listening');
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('missing listener');
      const origin = `http://127.0.0.1:${address.port}`;

      const pageResponse = await fetch(`${origin}/admin`);
      expect(pageResponse.status).toBe(200);
      expect(await pageResponse.text()).toContain('管理稽核');

      const scriptResponse = await fetch(`${origin}/frontend/admin-page.js`);
      expect(scriptResponse.status).toBe(200);
      expect(await scriptResponse.text()).toContain('loadCorrectionAudit');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
