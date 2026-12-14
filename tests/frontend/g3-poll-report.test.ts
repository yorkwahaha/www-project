import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it, vi } from 'vitest';

async function loadPollReportModule() {
  const url = pathToFileURL(join(process.cwd(), 'public/frontend/poll-report.js')).href;
  return import(/* @vite-ignore */ url);
}

function createDocumentMock() {
  function createElement(tagName: string) {
    const element = {
      tagName,
      ownerDocument: documentObject,
      className: '',
      textContent: '',
      hidden: false,
      disabled: false,
      required: false,
      type: '',
      id: '',
      name: '',
      value: '',
      maxLength: 0,
      rows: 0,
      attributes: new Map<string, string>(),
      children: [] as ReturnType<typeof createElement>[],
      listeners: new Map<string, Array<(event?: { preventDefault(): void }) => unknown>>(),
      setAttribute(name: string, value: string) {
        this.attributes.set(name, value);
      },
      getAttribute(name: string) {
        return this.attributes.get(name);
      },
      addEventListener(type: string, listener: (event?: { preventDefault(): void }) => unknown) {
        this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
      },
      append(...nodes: ReturnType<typeof createElement>[]) {
        this.children.push(...nodes);
      },
    };
    return element;
  }
  const documentObject = { createElement };
  return { documentObject, createElement };
}

describe('G3 poll report UI', () => {
  it('posts reason_code without option linkage', async () => {
    const { submitPollReport, POLL_REPORT_REASON_OPTIONS } = await loadPollReportModule();
    const fetchImpl = vi.fn(async () => ({ ok: true }));

    await submitPollReport({
      pollId: '11111111-1111-4111-8111-111111111111',
      reasonCode: 'spam_or_ads',
      reasonText: '看起來像廣告',
      userId: 'user-1',
      fetchImpl,
      hostname: 'example.com',
    });

    expect(fetchImpl).toHaveBeenCalledOnce();
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe('/polls/11111111-1111-4111-8111-111111111111/reports');
    expect(init.credentials).toBe('same-origin');
    expect(init.headers['X-User-Id']).toBeUndefined();
    expect(JSON.parse(init.body)).toEqual({
      reason_code: 'spam_or_ads',
      reason_text: '看起來像廣告',
    });
    expect(init.body).not.toMatch(/option_id|option_index|selected_option/);
    expect(POLL_REPORT_REASON_OPTIONS.map((item: { code: string }) => item.code)).toEqual([
      'personal_data',
      'hate_or_harassment',
      'category_mismatch',
      'duplicate',
      'misleading_typo',
      'spam_or_ads',
    ]);
  });

  it('never sends a client-supplied X-User-Id header', async () => {
    const { submitPollReport } = await loadPollReportModule();
    const fetchImpl = vi.fn(async () => ({ ok: true }));

    await submitPollReport({
      pollId: '11111111-1111-4111-8111-111111111111',
      reasonCode: 'duplicate',
      userId: 'demo-user',
      fetchImpl,
      hostname: 'localhost',
    });

    expect(fetchImpl.mock.calls[0]![1].headers['X-User-Id']).toBeUndefined();
  });

  it('mounts a report form and vote page wires the module', async () => {
    const { mountPollReport } = await loadPollReportModule();
    const { documentObject, createElement } = createDocumentMock();
    const parent = createElement('section');
    parent.ownerDocument = documentObject;

    const wrap = mountPollReport(parent, {
      pollId: '11111111-1111-4111-8111-111111111111',
    });
    expect(wrap.getAttribute('data-poll-report')).toBe('question');
    expect(parent.children[0]).toBe(wrap);

    const votePage = await readFile(join(process.cwd(), 'public/frontend/vote-page.js'), 'utf8');
    const voteHtml = await readFile(join(process.cwd(), 'public/vote.html'), 'utf8');
    expect(votePage).toContain("from './poll-report.js'");
    expect(votePage).toContain('mountPollReport');
    expect(voteHtml).toContain('id="poll-report-root"');
    expect(votePage).not.toMatch(/option_id|selected_option/);
  });
});
