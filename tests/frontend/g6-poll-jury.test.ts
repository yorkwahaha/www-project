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

describe('G6 poll jury UI', () => {
  it('posts only judgment without option linkage', async () => {
    const { submitJuryJudgment, POLL_JURY_JUDGMENT_OPTIONS } = await loadPollJuryModule();
    const fetchImpl = vi.fn(async () => ({ ok: true }));
    await submitJuryJudgment({
      pollId: '11111111-1111-4111-8111-111111111111',
      judgment: 'uphold',
      userId: 'user-1',
      fetchImpl,
      hostname: 'example.com',
    });
    expect(fetchImpl).toHaveBeenCalledOnce();
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe('/polls/11111111-1111-4111-8111-111111111111/jury-judgments');
    expect(init.credentials).toBe('same-origin');
    expect(init.headers['X-User-Id']).toBeUndefined();
    expect(JSON.parse(init.body)).toEqual({ judgment: 'uphold' });
    expect(init.body).not.toMatch(/option_id|option_index|selected_option/);
    expect(POLL_JURY_JUDGMENT_OPTIONS.map((item: { code: string }) => item.code)).toEqual([
      'uphold',
      'reject',
      'insufficient',
    ]);
  });

  it('never sends a client-supplied X-User-Id header', async () => {
    const { submitJuryJudgment } = await loadPollJuryModule();
    const fetchImpl = vi.fn(async () => ({ ok: true }));
    await submitJuryJudgment({
      pollId: '11111111-1111-4111-8111-111111111111',
      judgment: 'reject',
      userId: 'demo-user',
      fetchImpl,
      hostname: 'localhost',
    });
    expect(fetchImpl.mock.calls[0]![1].headers['X-User-Id']).toBeUndefined();
  });

  it('mounts a jury panel and vote page wires the module', async () => {
    const { mountPollJury } = await loadPollJuryModule();
    const { documentObject, createElement } = createDocumentMock();
    const parent = createElement('section');
    parent.ownerDocument = documentObject;
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      json: async () => ({ assigned: false }),
    }));
    const wrap = mountPollJury(parent, {
      pollId: '11111111-1111-4111-8111-111111111111',
      fetchImpl,
    });
    expect(wrap.getAttribute('data-poll-jury')).toBe('assignment');
    expect(parent.children[0]).toBe(wrap);

    const votePage = await readFile(join(process.cwd(), 'public/frontend/vote-page.js'), 'utf8');
    const voteHtml = await readFile(join(process.cwd(), 'public/vote.html'), 'utf8');
    expect(votePage).not.toContain("from './poll-jury.js'");
    expect(votePage).not.toContain('mountPollJury');
    expect(voteHtml).not.toContain('id="poll-jury-root"');
    expect(votePage).not.toMatch(/option_id|selected_option/);
  });
});
