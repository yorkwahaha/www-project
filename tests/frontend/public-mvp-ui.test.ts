import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it, vi } from 'vitest';

async function loadPublicMvpUiModule() {
  const url = pathToFileURL(
    join(process.cwd(), 'public/frontend/public-mvp-ui.js'),
  ).href;
  return import(/* @vite-ignore */ url);
}

describe('public MVP UI helpers', () => {
  it('accepts only UUID poll ids on public page routes (demo slug retired)', async () => {
    const ui = await loadPublicMvpUiModule();
    const { isPublicMvpPagePollId } = ui;
    expect(ui.PUBLIC_MVP_DEMO_POLL_SLUG).toBeUndefined();
    expect(isPublicMvpPagePollId('demo')).toBe(false);
    expect(
      isPublicMvpPagePollId('11111111-1111-4111-8111-111111111111'),
    ).toBe(true);
    expect(isPublicMvpPagePollId('not-a-poll')).toBe(false);
  });

  it('marks error panels as alerts', async () => {
    const { renderPublicErrorPanel } = await loadPublicMvpUiModule();
    let documentObject: {
      createElement(tagName: string): ReturnType<typeof createElement>;
    };
    function createElement(tagName: string) {
      return {
        tagName,
        ownerDocument: documentObject,
        hidden: false,
        textContent: '',
        className: '',
        attributes: new Map<string, string>(),
        setAttribute(name: string, value: string) {
          this.attributes.set(name, value);
        },
        append() {},
        replaceChildren() {},
      };
    }
    documentObject = { createElement };
    const root = createElement('section');

    renderPublicErrorPanel(root, {
      title: '無法載入',
      message: '找不到此問卷。',
      showNav: false,
    });

    expect(root.attributes.get('role')).toBe('alert');
  });

  it('maps poll-not-found API errors without echoing backend English', async () => {
    const { messageForPollLoadFailure } = await loadPublicMvpUiModule();

    expect(
      messageForPollLoadFailure({
        status: 404,
        errorCode: 'POLL_NOT_FOUND',
        message: 'Poll not found',
      }),
    ).toBe('找不到此問卷，可能已刪除、尚未公開，或連結有誤。');
  });

  it('copies via clipboard when available', async () => {
    const { copyTextToClipboard } = await loadPublicMvpUiModule();
    const writeText = vi.fn(async () => undefined);

    const result = await copyTextToClipboard('https://example.test/vote/x', {
      clipboard: { writeText },
    });

    expect(result.ok).toBe(true);
    expect(writeText).toHaveBeenCalledWith('https://example.test/vote/x');
  });

  it('renders absolute share URLs without sensitive query parameters', async () => {
    const { renderPollSharePanel } = await loadPublicMvpUiModule();
    let documentObject: {
      createElement(tagName: string): ReturnType<typeof createElement>;
    };
    function createElement(tagName: string) {
      return {
        tagName,
        ownerDocument: documentObject,
        className: '',
        textContent: '',
        hidden: false,
        children: [] as ReturnType<typeof createElement>[],
        attributes: new Map<string, string>(),
        setAttribute(name: string, value: string) {
          this.attributes.set(name, value);
        },
        addEventListener() {},
        append(child: ReturnType<typeof createElement>) {
          this.children.push(child);
        },
        replaceChildren() {
          this.children = [];
        },
      };
    }
    documentObject = { createElement };
    const root = createElement('section');
    const pollId = '33333333-3333-4333-8333-333333333333';

    function collectByClass(
      element: ReturnType<typeof createElement>,
      className: string,
    ): ReturnType<typeof createElement>[] {
      const matches: ReturnType<typeof createElement>[] = [];
      if (element.className === className) {
        matches.push(element);
      }
      for (const child of element.children) {
        matches.push(...collectByClass(child, className));
      }
      return matches;
    }

    renderPollSharePanel(root, pollId, {
      locationObject: { origin: 'https://share.example' },
    });

    const urls = collectByClass(root, 'share-url').map((child) => child.textContent);
    expect(urls).toEqual([
      `https://share.example/vote/${pollId}`,
      `https://share.example/results/${pollId}`,
    ]);
    expect(urls.join(' ')).not.toMatch(
      /option_id|token|shard|user_id|session|device|admin/i,
    );
  });

  it('falls back gracefully when clipboard is unavailable', async () => {
    const { copyTextToClipboard } = await loadPublicMvpUiModule();
    const prompt = vi.fn();

    const result = await copyTextToClipboard('https://example.test/results/x', {
      clipboard: undefined,
      documentObject: {
        createElement: () => ({
          style: {},
          select: () => undefined,
          remove: () => undefined,
        }),
        body: { append: () => undefined },
        execCommand: () => false,
      },
      prompt,
    });

    expect(result.ok).toBe(false);
    expect(prompt).toHaveBeenCalled();
  });

  it('does not expose seeded demo voter identities', async () => {
    const ui = await loadPublicMvpUiModule();

    expect(ui.LOCAL_DEMO_VOTER_USER_ID).toBeUndefined();
    expect(ui.LOCAL_DEMO_VOTER_B_USER_ID).toBeUndefined();
    expect(ui.resolvePublicMvpUserId).toBeUndefined();
  });
});
