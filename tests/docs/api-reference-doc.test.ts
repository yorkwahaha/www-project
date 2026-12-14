import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Canonical endpoint list for docs/api-reference-v1.md.
 * Keep in sync with src/http/server.ts when routes change; this guard
 * fails if a routed endpoint disappears from the reference.
 */
const ENDPOINTS = [
  'GET /health',
  'GET /health/live',
  'GET /health/ready',
  'GET /metrics',
  'POST /registration',
  'POST /login/session',
  'DELETE /login/session',
  'GET /users/me',
  'GET /users/me/profile',
  'PUT /users/me/profile',
  'GET /users/me/sessions',
  'DELETE /users/me/sessions/:sessionId',
  'POST /users/me/sessions/revoke-others',
  'GET /users/me/export',
  'DELETE /users/me',
  'POST /creator/session',
  'GET /creator/session',
  'DELETE /creator/session',
  'POST /creator/polls',
  'GET /creator/polls',
  'DELETE /creator/polls/:pollId',
  'POST /creator/polls/:pollId/cancel',
  'POST /creator/polls/:pollId/close',
  'POST /creator/polls/:pollId/unpublish',
  'POST /polls',
  'GET /polls/:pollId',
  'DELETE /polls/:pollId',
  'POST /polls/:pollId/cancel',
  'POST /polls/:pollId/close',
  'POST /polls/:pollId/unpublish',
  'GET /polls/feed',
  'GET /home/feed',
  'GET /polls/:pollId/results',
  'GET /polls/:pollId/public-notices',
  'GET /polls/:pollId/governance-events',
  'GET /governance-events',
  'POST /polls/:pollId/vote',
  'POST /polls/:pollId/vote-by-index',
  'POST /polls/:pollId/reference-answer',
  'POST /polls/:pollId/quality-feedback',
  'POST /polls/:pollId/reports',
  'GET /polls/:pollId/jury-assignment',
  'POST /polls/:pollId/jury-judgments',
  'GET /jury-assignments',
  'POST /admin/correction-requests',
  'POST /admin/suspended-correction-requests',
  'GET /admin/correction-audit',
  'GET /admin/polls/:pollId/correction-audit',
  'GET /admin/correction-requests/:requestId/review-context',
  'GET /admin/correction-requests/:requestId/audit-record',
  'POST /admin/correction-requests/:requestId/decisions',
  'POST /admin/correction-requests/:requestId/apply',
  'POST /admin/suspended-correction-requests/:requestId/apply',
  'POST /admin/users/:userId/revoke-sessions',
  'GET /admin/abuse-cases',
  'POST /admin/abuse-cases',
  'GET /admin/abuse-cases/:caseId',
  'POST /admin/abuse-cases/:caseId/actions',
  'POST /admin/abuse-cases/:caseId/events',
] as const;

describe('API reference doc', () => {
  it('lists every canonical endpoint', async () => {
    const doc = await readFile(
      join(process.cwd(), 'docs', 'api-reference-v1.md'),
      'utf8',
    );
    for (const endpoint of ENDPOINTS) {
      // Table cells are rendered as `GET` | `/path`, so match the two
      // parts adjacently rather than the joined string.
      const [method, path] = endpoint.split(' ', 2) as [string, string];
      expect(doc, endpoint).toContain(
        `| ${method} | \`${path}\``,
      );
    }
  });

  it('documents the paused-submission boundary', async () => {
    const doc = await readFile(
      join(process.cwd(), 'docs', 'api-reference-v1.md'),
      'utf8',
    );
    expect(doc).toContain('submissionsPaused: true');
    expect(doc).toContain('LEGACY_CREATOR_WRITE_RETIRED');
  });
});
