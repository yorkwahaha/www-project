import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';

async function loadModule(relativePath: string) {
  const url = pathToFileURL(join(process.cwd(), relativePath)).href;
  return import(/* @vite-ignore */ url);
}

type FakeElement = {
  tagName: string;
  className: string;
  textContent: string;
  href: string;
  children: FakeElement[];
  attrs: Record<string, string>;
  append: (...nodes: FakeElement[]) => void;
  setAttribute: (name: string, value: string) => void;
  ownerDocument?: unknown;
};

function fakeDocument() {
  const make = (tag: string): FakeElement => {
    const element: FakeElement = {
      tagName: tag,
      className: '',
      textContent: '',
      href: '',
      children: [],
      attrs: {},
      append: (...nodes: FakeElement[]) => {
        element.children.push(...nodes);
      },
      setAttribute: (name: string, value: string) => {
        element.attrs[name] = value;
      },
    };
    element.ownerDocument = doc;
    return element;
  };
  const doc: {
    createElement: typeof make;
    createElementNS: (ns: string, tag: string) => FakeElement;
    body: FakeElement;
    querySelector: () => null;
  } = {
    createElement: make,
    createElementNS: (_ns: string, tag: string) => make(tag),
    body: undefined as unknown as FakeElement,
    querySelector: () => null,
  };
  doc.body = make('body');
  return doc;
}

describe('mobile app shell', () => {
  it('renders bottom tab bar with a raised create FAB and active tab', async () => {
    const layout = await loadModule('public/frontend/public-mvp-layout.js');
    const doc = fakeDocument();

    const nav = layout.renderBottomTabBar(doc, 'explore');

    expect(nav).not.toBeNull();
    expect(nav.className).toBe('mvp-tabbar');
    expect(nav.children).toHaveLength(4);
    const labels = nav.children.map((link: FakeElement) =>
      link.children.map((child: FakeElement) => child.textContent).join(''),
    );
    expect(labels).toEqual(['首頁', '探索', '建立', '我的']);
    expect(nav.children[2].className).toContain('mvp-tabbar-fab');
    expect(nav.children[1].attrs['aria-current']).toBe('page');
    expect(doc.body.children).toContain(nav);
  });

  it('does not mount the auth banner from site chrome', async () => {
    const source = await readFile(
      join(process.cwd(), 'public/frontend/public-mvp-layout.js'),
      'utf8',
    );
    const mountStart = source.indexOf('export function mountSiteChrome');
    expect(mountStart).toBeGreaterThan(-1);
    expect(source.slice(mountStart)).not.toContain('renderAuthStateBanner(');
  });

  it('keeps the bottom tab bar mobile-only in CSS', async () => {
    const css = await readFile(
      join(process.cwd(), 'public/frontend/public-mvp.css'),
      'utf8',
    );

    expect(css).toContain('.mvp-tabbar {');
    expect(css).toContain('@media (max-width: 719px)');
    expect(css).toContain('.mvp-demo-nav-switch');
    expect(css).toContain('linear-gradient(135deg, #17b3a2, #2f766d)');
  });

  it('keeps page leads to one short line', async () => {
    const copy = await loadModule('public/frontend/public-page-copy.js');

    expect(copy.PUBLIC_EXPLORE_PAGE_LEAD).toBe('最新問卷，點一張去投票。');
    expect(copy.PUBLIC_CREATE_POLL_PAGE_LEAD).toBe('寫一句問題，加幾個選項就能發佈。');
    expect(copy.PUBLIC_EXPLORE_PAGE_LEAD.length).toBeLessThan(20);
  });
});
