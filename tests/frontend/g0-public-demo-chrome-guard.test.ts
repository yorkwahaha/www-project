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
  it('does not expose a demo chrome gate helper', async () => {
    const ui = await loadUi();
    expect(ui.isPublicDemoChromeAllowed).toBeUndefined();
  });

  it('uses live vote reminder for all poll ids', async () => {
    const votePage = await loadVotePage();
    const ui = await loadUi();
    const reminder = { textContent: '' };
    const documentObject = {
      getElementById(id: string) {
        return id === 'vote-page-reminder-lead' ? reminder : null;
      },
    };

    votePage.syncVotePageLeadParagraphs(documentObject);
    expect(reminder.textContent).toBe(ui.PUBLIC_VOTE_PAGE_LIVE_REMINDER_LEAD);

    votePage.syncVotePageLeadParagraphs(documentObject, { pollId: 'demo' });
    expect(reminder.textContent).toBe(ui.PUBLIC_VOTE_PAGE_LIVE_REMINDER_LEAD);

    votePage.syncVotePageLeadParagraphs(documentObject, {
      pollId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    });
    expect(reminder.textContent).toBe(ui.PUBLIC_VOTE_PAGE_LIVE_REMINDER_LEAD);
    expect(ui.PUBLIC_VOTE_PAGE_LIVE_REMINDER_LEAD).not.toContain('/vote/demo');
    expect(ui.PUBLIC_VOTE_PAGE_LIVE_REMINDER_LEAD).not.toContain('示範問卷');
  });

  it('keeps vote.html free of the demo nav switch', async () => {
    const voteHtml = await readFile(join(process.cwd(), 'public/vote.html'), 'utf8');
    expect(voteHtml).not.toContain('mvp-demo-nav-switch');
  });
});
