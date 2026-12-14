import { expect, test } from '@playwright/test';
import {
  E2E_ADMIN_TOKEN,
  E2E_USER_DISPLAY_NAME,
  E2E_USER_TOKEN,
} from './env.js';

/**
 * Production-mode browser flow (no demo modes):
 * register via UI -> login via UI -> create poll (creator API, Bearer) ->
 * vote paused (503) -> collecting results shell -> profile session center ->
 * admin abuse case (API + /admin UI) -> logout.
 */
test('production registration, login, poll, paused voting, sessions, and abuse queue', async ({
  page,
}) => {
  // Registration (UI form; does not log in).
  await page.goto('/registration');
  await page.fill('#registration-display-name', E2E_USER_DISPLAY_NAME);
  await page.fill('#registration-birth-year-month', '1998-07');
  await page.selectOption('#registration-residential-region', 'TW-TPE');
  await page.fill('#registration-credential', E2E_USER_TOKEN);
  await page.click('#registration-submit');
  await expect(page.locator('#registration-success')).toBeVisible();

  // Login (UI form; establishes the www_session cookie and header state).
  await page.goto('/login');
  await page.fill('#login-credential', E2E_USER_TOKEN);
  await page.click('#login-shell-submit');
  await expect(page.locator('#site-header')).toContainText(E2E_USER_DISPLAY_NAME);

  // Create a poll through the browser UI (live-first default, no ?live=1).
  await page.goto('/polls/new');
  await page.fill('#poll-title', 'E2E production poll');
  await page.fill('#poll-description', 'Created by the Playwright production flow.');
  await page.fill('#poll-option-1', 'Alpha');
  await page.fill('#poll-option-2', 'Beta');
  await page.check('#poll-final-review');
  await page.click('#create-poll-submit');
  await expect(page.locator('#success-panel')).toBeVisible();
  const pollId = await page.evaluate(() => {
    const links = [...document.querySelectorAll('#success-panel a')].map(
      (anchor) => anchor.getAttribute('href') ?? '',
    );
    const href = links.find((value) => /\/vote\/[0-9a-f-]{36}/i.test(value));
    return href?.match(/[0-9a-f-]{36}/i)?.[0] ?? null;
  });
  expect(pollId).toMatch(/^[0-9a-f-]{36}$/i);

  // Voting is paused at the app entry: page and both vote APIs return 503
  // before any body/auth handling.
  const votePageResponse = await page.goto(`/vote/${pollId}`);
  expect(votePageResponse?.status()).toBe(503);
  await expect(page.locator('body')).toContainText('本次驗收暫停投票與參考回答');

  const voteApiResponse = await page.request.post(`/polls/${pollId}/vote-by-index`, {
    headers: { Authorization: `Bearer ${E2E_USER_TOKEN}` },
    data: { option_index: 0 },
  });
  expect(voteApiResponse.status()).toBe(503);
  expect(((await voteApiResponse.json()) as { error: string }).error).toBe(
    'SUBMISSIONS_PAUSED',
  );

  // Results stay a counter-free collecting shell before reveal.
  await page.goto(`/results/${pollId}`);
  await expect(page.locator('body')).toContainText('結果尚未公開');
  await expect(page.locator('body')).toContainText('目前公開的選項');
  const resultsText = await page.locator('body').innerText();
  expect(resultsText).not.toMatch(/\d+%|option_id|shard/i);

  // Session center lists the login session created above.
  await page.goto('/profile');
  await expect(page.locator('#session-list li').first()).toBeVisible();
  await expect(page.locator('#session-list li').first()).toContainText('建立於');
  await page.click('#revoke-other-sessions');
  await expect(page.locator('#account-center-message')).toContainText(
    '已撤銷其他 0 個登入',
  );

  // Admin abuse case via API, then visible in the /admin queue UI.
  const abuseResponse = await page.request.post('/admin/abuse-cases', {
    headers: { Authorization: `Bearer ${E2E_ADMIN_TOKEN}` },
    data: {
      case_type: 'malicious_poll',
      target_type: 'poll',
      poll_id: pollId,
      summary: 'E2E abuse case from Playwright',
    },
  });
  expect(abuseResponse.status()).toBe(201);

  await page.goto('/admin');
  await page.fill('#admin-token-input', E2E_ADMIN_TOKEN);
  await page.click('#admin-token-form button[type="submit"]');
  await page.click('#admin-abuse-refresh');
  await expect(page.locator('#admin-abuse-cases')).toContainText(
    'E2E abuse case from Playwright',
  );

  // Logout clears the authenticated header state.
  await page.getByRole('button', { name: '登出' }).click();
  await expect(page.locator('#site-header')).not.toContainText(E2E_USER_DISPLAY_NAME);
});

test('health and metrics endpoints respond in production mode', async ({ request }) => {
  const live = await request.get('/health/live');
  expect(live.status()).toBe(200);
  expect(((await live.json()) as { status: string }).status).toBe('ok');

  const ready = await request.get('/health/ready');
  expect(ready.status()).toBe(200);

  const metrics = await request.get('/metrics?format=prometheus');
  expect(metrics.status()).toBe(200);
  const text = await metrics.text();
  expect(text).toContain('# TYPE www_requests_total counter');
  expect(text).toContain('route="/health/live"');
});
