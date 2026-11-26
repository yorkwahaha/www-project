import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it, vi } from 'vitest';

async function loadJuryPageModule() {
  const url = pathToFileURL(join(process.cwd(), 'public/frontend/jury-page.js')).href;
  return import(/* @vite-ignore */ url);
}

async function loadLayoutModule() {
  const url = pathToFileURL(join(process.cwd(), 'public/frontend/public-mvp-layout.js')).href;
  return import(/* @vite-ignore */ url);
}

function createDocumentMock() {
  function createElement(tagName: string) {
    const element = {
      tagName: tagName.toUpperCase(),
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
      get href() { return this.attributes.get('href') ?? ''; },
      set href(v: string) { this.attributes.set('href', v); },
      dataset: {} as Record<string, string>,
      attributes: new Map<string, string>(),
      children: [] as ReturnType<typeof createElement>[],
      listeners: new Map<string, Array<(event?: { preventDefault(): void }) => unknown>>(),
      setAttribute(name: string, value: string) {
        this.attributes.set(name, value);
      },
      getAttribute(name: string) {
        return this.attributes.get(name) ?? null;
      },
      removeAttribute(name: string) {
        this.attributes.delete(name);
      },
      addEventListener(type: string, listener: (event?: { preventDefault(): void }) => unknown) {
        this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
      },
      append(...nodes: ReturnType<typeof createElement>[]) {
        this.children.push(...nodes);
      },
      replaceChildren(...nodes: ReturnType<typeof createElement>[]) {
        this.children.splice(0, this.children.length, ...nodes);
      },
      querySelector(selector: string): ReturnType<typeof createElement> | null {
        let found: ReturnType<typeof createElement> | null = null;
        walk(this, (node) => {
          if (found) return;
          if (selector.startsWith('.') && node.className.includes(selector.slice(1))) {
            found = node;
          }
          if (selector.startsWith('#') && node.id === selector.slice(1)) {
            found = node;
          }
          if (selector.includes('a[href="/jury"]') && node.tagName === 'A' && (node.href === '/jury' || node.attributes.get('href') === '/jury')) {
            found = node;
          }
        });
        return found;
      },
      insertBefore(newNode: ReturnType<typeof createElement>, refNode: ReturnType<typeof createElement>) {
        const idx = this.children.indexOf(refNode);
        if (idx >= 0) {
          this.children.splice(idx, 0, newNode);
        } else {
          this.children.push(newNode);
        }
      },
    };
    return element;
  }
  const documentObject = {
    createElement,
    getElementById(id: string) {
      return null;
    },
  };
  return { documentObject, createElement };
}

type MockNode = ReturnType<ReturnType<typeof createDocumentMock>['createElement']>;

function walk(node: MockNode, visit: (node: MockNode) => void) {
  visit(node);
  for (const child of node.children) {
    walk(child, visit);
  }
}

function renderedText(node: MockNode): string {
  const parts: string[] = [];
  walk(node, (item) => {
    if (item.textContent) {
      parts.push(item.textContent);
    }
  });
  return parts.join('\n');
}

describe('G6 F06 portal frontend UI and navigation tests', () => {
  it('renders list view with user assignments and links', async () => {
    const { mountJuryPage } = await loadJuryPageModule();
    const { documentObject, createElement } = createDocumentMock();
    const root = createElement('section');
    root.ownerDocument = documentObject;

    const fetchImpl = vi.fn(async (url: string) => {
      if (url === '/jury-assignments') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            assignments: [
              {
                poll_id: '11111111-1111-4111-8111-111111111111',
                title: '測試檢舉問卷',
                reason_code: 'spam_or_ads',
              },
            ],
          }),
        };
      }
      throw new Error(`Unexpected url: ${url}`);
    });

    mountJuryPage(root, {
      pathname: '/jury',
      userId: 'test-user',
      fetchImpl: fetchImpl as unknown as typeof fetch,
      hostname: 'example.com',
    });

    await fetchImpl.mock.results[0]!.value;
    for (let i = 0; i < 20 && !renderedText(root).includes('測試檢舉問卷'); i += 1) {
      await Promise.resolve();
    }

    const text = renderedText(root);
    expect(text).toContain('待審理案件');
    expect(text).toContain('測試檢舉問卷');
    expect(text).toContain('廣告、洗版或無關內容');
    expect(text).toContain('進入審理');
    expect(text).not.toMatch(/第\s*\d+\s*輪|審議輪次|票數|百分比/);
  });

  it('renders empty list view when no open assignments', async () => {
    const { mountJuryPage } = await loadJuryPageModule();
    const { documentObject, createElement } = createDocumentMock();
    const root = createElement('section');
    root.ownerDocument = documentObject;

    const fetchImpl = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ assignments: [] }),
    }));

    mountJuryPage(root, {
      pathname: '/jury',
      userId: 'test-user',
      fetchImpl: fetchImpl as unknown as typeof fetch,
      hostname: 'example.com',
    });

    await fetchImpl.mock.results[0]!.value;
    for (let i = 0; i < 20 && !renderedText(root).includes('目前沒有待處理'); i += 1) {
      await Promise.resolve();
    }

    const text = renderedText(root);
    expect(text).toContain('目前沒有待處理的陪審案件。');
  });

  it('hearing view for unassigned user shows note and hides reason and form', async () => {
    const { mountJuryPage } = await loadJuryPageModule();
    const { documentObject, createElement } = createDocumentMock();
    const root = createElement('section');
    root.ownerDocument = documentObject;
    const pollId = '11111111-1111-4111-8111-111111111111';

    const fetchImpl = vi.fn(async (url: string) => {
      if (url.includes('/jury-assignment')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ assigned: false }),
        };
      }
      throw new Error(`Unexpected url: ${url}`);
    });

    mountJuryPage(root, {
      pathname: `/jury/${pollId}`,
      userId: 'outsider-user',
      fetchImpl: fetchImpl as unknown as typeof fetch,
      hostname: 'example.com',
    });

    await fetchImpl.mock.results[0]!.value;
    for (let i = 0; i < 20 && !renderedText(root).includes('未被指派'); i += 1) {
      await Promise.resolve();
    }

    const text = renderedText(root);
    expect(text).toContain('目前未被指派為本案陪審員。');
    expect(text).toContain('你不是本題的陪審成員，無待處理的判定。');
    // Must NOT show reason or judgment form
    expect(text).not.toContain('檢舉理由');
    expect(text).not.toContain('你的判定');
    expect(text).not.toContain('送出判定');
  });

  it('hearing view for assigned user shows title, description, category, reason and form', async () => {
    const { mountJuryPage } = await loadJuryPageModule();
    const { documentObject, createElement } = createDocumentMock();
    const root = createElement('section');
    root.ownerDocument = documentObject;
    const pollId = '11111111-1111-4111-8111-111111111111';

    const fetchImpl = vi.fn(async (url: string) => {
      if (url.includes('/jury-assignment')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            assigned: true,
            poll_id: pollId,
            reason_code: 'hate_or_harassment',
          }),
        };
      }
      if (url.includes(`/polls/${pollId}`)) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            poll_id: pollId,
            title: '審理題目示範',
            description: '題目詳細說明在此',
            category: 'general',
            status: 'active',
          }),
        };
      }
      throw new Error(`Unexpected url: ${url}`);
    });

    mountJuryPage(root, {
      pathname: `/jury/${pollId}`,
      userId: 'juror-user',
      fetchImpl: fetchImpl as unknown as typeof fetch,
      hostname: 'example.com',
    });

    await fetchImpl.mock.results[0]!.value;
    for (let i = 0; i < 30 && !renderedText(root).includes('仇恨'); i += 1) {
      await Promise.resolve();
    }

    const text = renderedText(root);
    expect(text).toContain('分類：general');
    expect(text).toContain('審理題目示範');
    expect(text).toContain('題目詳細說明在此');
    expect(text).toContain('檢舉理由：仇恨、騷擾或針對特定對象攻擊');
    expect(text).toContain('陪審判定');
    expect(text).toContain('你的判定');
    expect(text).toContain('送出判定');
    // Absolute ban on round, leading option, percentages, or timestamps
    expect(text).not.toMatch(/第\s*\d+\s*輪|審議輪次|leading|票數|百分比/);
  });

  it('hearing view shows error and blocks judgment form when poll context fails or is invalid', async () => {
    const { mountJuryPage, JURY_PAGE_LOAD_ERROR_MESSAGE } = await loadJuryPageModule();
    const { documentObject, createElement } = createDocumentMock();
    const root = createElement('section');
    root.ownerDocument = documentObject;
    const pollId = '11111111-1111-4111-8111-111111111111';

    const fetchImpl = vi.fn(async (url: string) => {
      if (url.includes('/jury-assignment')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            assigned: true,
            poll_id: pollId,
            reason_code: 'hate_or_harassment',
          }),
        };
      }
      if (url.includes(`/polls/${pollId}`)) {
        return {
          ok: false,
          status: 500,
          json: async () => ({ error: 'INTERNAL_ERROR' }),
        };
      }
      throw new Error(`Unexpected url: ${url}`);
    });

    mountJuryPage(root, {
      pathname: `/jury/${pollId}`,
      userId: 'juror-user',
      fetchImpl: fetchImpl as unknown as typeof fetch,
      hostname: 'example.com',
    });

    await fetchImpl.mock.results[0]!.value;
    for (let i = 0; i < 30; i += 1) {
      await Promise.resolve();
    }

    const text = renderedText(root);
    // Must NOT render judgment form or placeholder "審理問卷"
    expect(text).not.toContain('陪審判定');
    expect(text).not.toContain('你的判定');
    expect(text).not.toContain('送出判定');
    expect(text).not.toContain('審理問卷');
    // Must display explicit error message
    expect(text).toContain(JURY_PAGE_LOAD_ERROR_MESSAGE);
  });

  it('hearing view does not impersonate auth required on 500 or network error', async () => {
    const { mountJuryPage, JURY_PAGE_HEARING_AUTH_REQUIRED_MESSAGE, JURY_PAGE_LOAD_ERROR_MESSAGE } = await loadJuryPageModule();
    const { documentObject, createElement } = createDocumentMock();
    const root = createElement('section');
    root.ownerDocument = documentObject;
    const pollId = '11111111-1111-4111-8111-111111111111';

    const fetchImpl = vi.fn(async (url: string) => {
      if (url.includes('/jury-assignment')) {
        return {
          ok: false,
          status: 500,
          json: async () => ({ error: 'INTERNAL_ERROR' }),
        };
      }
      throw new Error(`Unexpected url: ${url}`);
    });

    mountJuryPage(root, {
      pathname: `/jury/${pollId}`,
      userId: 'juror-user',
      fetchImpl: fetchImpl as unknown as typeof fetch,
      hostname: 'example.com',
    });

    await fetchImpl.mock.results[0]!.value;
    for (let i = 0; i < 20; i += 1) {
      await Promise.resolve();
    }

    const text = renderedText(root);
    // 500 must NOT show login prompt
    expect(text).not.toContain(JURY_PAGE_HEARING_AUTH_REQUIRED_MESSAGE);
    expect(text).not.toContain('前往登入');
    expect(text).toContain(JURY_PAGE_LOAD_ERROR_MESSAGE);
  });

  it('hearing view allows valid poll with legal empty description to render judgment form', async () => {
    const { mountJuryPage } = await loadJuryPageModule();
    const { documentObject, createElement } = createDocumentMock();
    const root = createElement('section');
    root.ownerDocument = documentObject;
    const pollId = '11111111-1111-4111-8111-111111111111';

    const fetchImpl = vi.fn(async (url: string) => {
      if (url.includes('/jury-assignment')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            assigned: true,
            poll_id: pollId,
            reason_code: 'hate_or_harassment',
          }),
        };
      }
      if (url.includes(`/polls/${pollId}`)) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            poll_id: pollId,
            title: '合法無說明問卷',
            description: '',
            category: 'lifestyle',
            status: 'active',
          }),
        };
      }
      throw new Error(`Unexpected url: ${url}`);
    });

    mountJuryPage(root, {
      pathname: `/jury/${pollId}`,
      userId: 'juror-user',
      fetchImpl: fetchImpl as unknown as typeof fetch,
      hostname: 'example.com',
    });

    await fetchImpl.mock.results[0]!.value;
    for (let i = 0; i < 30 && !renderedText(root).includes('陪審判定'); i += 1) {
      await Promise.resolve();
    }

    const text = renderedText(root);
    expect(text).toContain('分類：lifestyle');
    expect(text).toContain('合法無說明問卷');
    expect(text).toContain('陪審判定');
    expect(text).toContain('你的判定');
    expect(text).toContain('送出判定');
  });

  it('site header navigation includes jury link for logged-in users', async () => {
    const { renderSiteHeader } = await loadLayoutModule();
    const { documentObject, createElement } = createDocumentMock();
    const mount = createElement('header');
    mount.ownerDocument = documentObject;

    renderSiteHeader(mount, { nav: 'logged-in-mock', hostname: 'localhost' });

    let juryLink: MockNode | null = null;
    walk(mount, (node) => {
      if (node.tagName === 'A' && node.attributes.get('href') === '/jury') {
        juryLink = node;
      }
    });

    expect(juryLink).toBeTruthy();
    expect(juryLink!.textContent).toBe('陪審');
    // Ensure no badge, counter, or push indicator
    expect(juryLink!.children.length).toBe(0);
  });
});
