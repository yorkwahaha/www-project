import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it, vi } from 'vitest';

async function loadPollJuryModule() {
  const url = pathToFileURL(join(process.cwd(), 'public/frontend/poll-jury.js')).href;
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
      attributes: new Map<string, string>(),
      children: [] as ReturnType<typeof createElement>[],
      listeners: new Map<string, Array<(event?: { preventDefault(): void }) => unknown>>(),
      setAttribute(name: string, value: string) {
        this.attributes.set(name, value);
      },
      getAttribute(name: string) {
        return this.attributes.get(name) ?? null;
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
    };
    return element;
  }
  const documentObject = { createElement };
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

async function renderAssignment(round: 1 | 2) {
  const { mountPollJury } = await loadPollJuryModule();
  const { documentObject, createElement } = createDocumentMock();
  const parent = createElement('section');
  parent.ownerDocument = documentObject;
  const pollId = '11111111-1111-4111-8111-111111111111';
  const fetchImpl = vi.fn(async () => ({
    ok: true,
    json: async () => ({
      assigned: true,
      poll_id: pollId,
      reason_code: 'spam_or_ads',
      round,
    }),
  }));
  const wrap = mountPollJury(parent, {
    pollId,
    fetchImpl,
    hostname: 'example.com',
  }) as MockNode;
  await fetchImpl.mock.results[0]!.value;
  for (let step = 0; step < 20 && !renderedText(wrap).includes('廣告'); step += 1) {
    await Promise.resolve();
  }
  return wrap;
}

function assertPanelHidesRound(wrap: MockNode) {
  const text = renderedText(wrap);
  expect(text).toContain('廣告、洗版或無關內容');
  expect(text).not.toMatch(/第\s*\d+\s*輪/);
  expect(text).not.toContain('審議輪次');
  const classes: string[] = [];
  walk(wrap, (node) => {
    if (node.className) {
      classes.push(node.className);
    }
  });
  expect(classes.join(' ')).not.toContain('mvp-poll-jury-round');
  return classes;
}

describe('G6 F06 blind UI RED', () => {
  it('RED round 1 panel shows the reason and no round', async () => {
    assertPanelHidesRound(await renderAssignment(1));
  });

  it('RED round 2 panel shows the reason and no round', async () => {
    assertPanelHidesRound(await renderAssignment(2));
  });

  it('RED the vote page does not import or mount the jury panel', async () => {
    const votePage = await readFile(join(process.cwd(), 'public/frontend/vote-page.js'), 'utf8');
    expect(votePage).not.toContain('mountPollJury');
    expect(votePage).not.toContain("from './poll-jury.js'");
  });

  it('RED vote.html does not host the jury root', async () => {
    const voteHtml = await readFile(join(process.cwd(), 'public/vote.html'), 'utf8');
    expect(voteHtml).not.toContain('poll-jury-root');
    expect(voteHtml).not.toContain('問卷陪審');
  });
});
