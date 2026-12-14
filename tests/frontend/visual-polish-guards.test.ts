import { once } from 'node:events';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createHttpServer } from '../../src/http/server.js';
import { createInMemoryPollRepository } from '../../src/polls/in-memory-repository.js';
import { createPollService } from '../../src/polls/service.js';

describe('visual polish guards', () => {
  it('defines a dark-mode token override', async () => {
    const css = await readFile(
      join(process.cwd(), 'public/frontend/public-mvp.css'),
      'utf8',
    );

    expect(css).toContain('@media (prefers-color-scheme: dark)');
    expect(css).toContain('color-scheme: dark');
    expect(css).toContain('--mvp-bg: #14202b');
    expect(css).toContain('--mvp-text: #eef6fb');
  });

  it('colors badges by poll status and dots by category', async () => {
    const css = await readFile(
      join(process.cwd(), 'public/frontend/public-mvp.css'),
      'utf8',
    );

    // Revealed uses the sky family so it is distinct from collecting mint.
    expect(css).toContain('.mvp-badge-revealed');
    expect(css).toContain('background: var(--mvp-sky-soft)');
    expect(css).toContain('color: var(--mvp-sky-text)');
    expect(css).toContain('--mvp-sky-text: #1d5f8f');
    // Locked uses the butter/amber family via banner tokens.
    expect(css).toContain('color: var(--mvp-banner-text)');
    // Light-mode small text tokens meet WCAG AA (>=4.5:1 measured).
    expect(css).toContain('--mvp-muted: #4f6d7d');
    expect(css).toContain('--mvp-danger: #bc3a22');
    // Collecting badge carries a pulsing dot (second channel besides color).
    expect(css).toContain('.mvp-badge-collecting::before');
    expect(css).toContain('@keyframes mvp-badge-pulse');
    // Home card backgrounds stay neutral; badge color carries the signal.
    expect(css).toContain('.home-swipe-card:not(.home-swipe-card--skeleton)');
    // Category dots keyed off the card data-category attribute.
    expect(css).toContain("[data-category='general']");
    expect(css).toContain("[data-category='life']");
    expect(css).toContain("[data-category='workplace']");
  });

  it('styles the explore search row and admin forms instead of browser defaults', async () => {
    const css = await readFile(
      join(process.cwd(), 'public/frontend/public-mvp.css'),
      'utf8',
    );
    expect(css).toContain('.mvp-search-form');
    expect(css).toContain('#admin-token-form');
    expect(css).toContain('#admin-review-panel');

    const exploreHtml = await readFile(join(process.cwd(), 'public/explore.html'), 'utf8');
    expect(exploreHtml).toContain('class="mvp-search-form"');
    expect(exploreHtml).toContain('explore-category-select');

    const adminHtml = await readFile(join(process.cwd(), 'public/admin.html'), 'utf8');
    expect(adminHtml).toContain('id="admin-token-form" class="mvp-form"');
    expect(adminHtml).toContain('id="admin-create-form" class="mvp-form"');
    expect(adminHtml).toContain('id="admin-decision-form" class="mvp-form"');
  });

  it('ships a favicon linked from every public page and served by the app', async () => {
    const publicDir = join(process.cwd(), 'public');
    const htmlFiles = (await readdir(publicDir)).filter((name) => name.endsWith('.html'));
    expect(htmlFiles.length).toBeGreaterThanOrEqual(14);
    for (const file of htmlFiles) {
      const html = await readFile(join(publicDir, file), 'utf8');
      expect(html, file).toContain('href="/favicon.svg"');
    }

    const server = createHttpServer({
      pollService: createPollService(createInMemoryPollRepository()),
    });
    server.listen(0, '127.0.0.1');
    try {
      await once(server, 'listening');
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('missing listener');
      const response = await fetch(`http://127.0.0.1:${address.port}/favicon.svg`);
      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toContain('image/svg+xml');
      expect(await response.text()).toContain('<svg');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
