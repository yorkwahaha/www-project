import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';

async function loadUi() {
  const url = pathToFileURL(join(process.cwd(), 'public/frontend/public-mvp-ui.js'))
    .href;
  return import(/* @vite-ignore */ url);
}

async function loadVotePage() {
  const url = pathToFileURL(join(process.cwd(), 'public/frontend/vote-page.js')).href;
  return import(/* @vite-ignore */ url);
}

describe('G0 public demo chrome guard', () => {
  it('allows demo chrome only on localhost, 127.0.0.1, or missing hostname', async () => {
    const { isPublicDemoChromeAllowed } = await loadUi();
    expect(isPublicDemoChromeAllowed('localhost')).toBe(true);
    expect(isPublicDemoChromeAllowed('127.0.0.1')).toBe(true);
    expect(isPublicDemoChromeAllowed('')).toBe(true);
    expect(isPublicDemoChromeAllowed('example.com')).toBe(false);
    expect(isPublicDemoChromeAllowed('www.whatwewonder.example')).toBe(false);
  });

  it('uses live vote reminder for real poll ids and demo reminder otherwise', async () => {
    const votePage = await loadVotePage();
    const ui = await loadUi();
    const reminder = { textContent: '' };
    const documentObject = {
      getElementById(id: string) {
        return id === 'vote-page-reminder-lead' ? reminder : null;
      },
    };

    votePage.syncVotePageLeadParagraphs(documentObject);
    expect(reminder.textContent).toBe(ui.PUBLIC_VOTE_PAGE_REMINDER_LEAD);

    votePage.syncVotePageLeadParagraphs(documentObject, { pollId: 'demo' });
    expect(reminder.textContent).toBe(ui.PUBLIC_VOTE_PAGE_REMINDER_LEAD);

    votePage.syncVotePageLeadParagraphs(documentObject, {
      pollId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    });
    expect(reminder.textContent).toBe(ui.PUBLIC_VOTE_PAGE_LIVE_REMINDER_LEAD);
    expect(ui.PUBLIC_VOTE_PAGE_LIVE_REMINDER_LEAD).not.toContain('/vote/demo');
    expect(ui.PUBLIC_VOTE_PAGE_LIVE_REMINDER_LEAD).not.toContain('示範問卷');
  });

  it('keeps vote.html demo nav switch hidden until local chrome unhides it', async () => {
    const voteHtml = await readFile(join(process.cwd(), 'public/vote.html'), 'utf8');
    expect(voteHtml).toContain('class="mvp-demo-nav-switch"');
    expect(voteHtml).toMatch(/class="mvp-demo-nav-switch"[^>]*\bhidden\b/);
  });
});
