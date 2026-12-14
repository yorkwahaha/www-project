import { describe, expect, it } from 'vitest';
import { createRequestMetrics } from '../../src/logging/metrics.js';
import {
  buildRequestLogRecord,
  emitRequestLogRecord,
  toHttpRoutePattern,
} from '../../src/logging/request-log.js';

const pollId = '11111111-1111-4111-8111-111111111111';
const sessionId = '22222222-2222-4222-8222-222222222222';

describe('toHttpRoutePattern', () => {
  it('replaces concrete identifiers with bounded patterns', () => {
    expect(toHttpRoutePattern(`/polls/${pollId}/vote`)).toBe('/polls/:id/vote');
    expect(toHttpRoutePattern(`/polls/${pollId}/vote-by-index`)).toBe('/polls/:id/vote-by-index');
    expect(toHttpRoutePattern(`/polls/${pollId}/results`)).toBe('/polls/:id/results');
    expect(toHttpRoutePattern(`/polls/${pollId}/cancel`)).toBe('/polls/:id/lifecycle-transition');
    expect(toHttpRoutePattern(`/users/me/sessions/${sessionId}`)).toBe('/users/me/sessions/:sessionId');
    expect(toHttpRoutePattern(`/vote/${pollId}`)).toBe('/vote/:id');
    expect(toHttpRoutePattern('/frontend/profile-page.js')).toBe('/frontend/asset');
    expect(toHttpRoutePattern('/health/ready')).toBe('/health/ready');
    expect(toHttpRoutePattern('/users/me/sessions/revoke-others')).toBe(
      '/users/me/sessions/revoke-others',
    );
    expect(toHttpRoutePattern('/totally/unknown/path')).toBe('other');
    expect(toHttpRoutePattern('/admin/something/secret')).toBe('/admin/route');
  });

  it('never embeds identifiers or query-like segments', () => {
    const patterns = [
      toHttpRoutePattern(`/polls/${pollId}/vote`),
      toHttpRoutePattern(`/users/me/sessions/${sessionId}`),
      toHttpRoutePattern(`/admin/users/${pollId}/revoke-sessions`),
    ];
    for (const pattern of patterns) {
      expect(pattern).not.toContain(pollId);
      expect(pattern).not.toContain(sessionId);
      expect(pattern).not.toContain('option');
    }
  });
});

describe('buildRequestLogRecord / emitRequestLogRecord', () => {
  it('builds a scrubbed record with only safe fields', () => {
    const record = buildRequestLogRecord({
      method: 'POST',
      routePattern: '/polls/:id/vote',
      statusCode: 201,
      durationMs: 12.9,
      now: new Date('2026-06-06T10:15:42.000Z'),
    });

    expect(record).toEqual({
      event: 'http_request',
      method: 'POST',
      route: '/polls/:id/vote',
      status_code: 201,
      result: 'success',
      duration_ms: 12,
      minute_bucket: '2026-06-06T10:15',
    });
    const serialized = JSON.stringify(record);
    expect(serialized).not.toContain('user_id');
    expect(serialized).not.toContain('option_id');
    expect(serialized).not.toContain(pollId);
  });

  it('clamps negative duration and marks errors', () => {
    const record = buildRequestLogRecord({
      method: 'GET',
      routePattern: '/polls/:id/results',
      statusCode: 404,
      durationMs: -5,
      now: new Date('2026-06-06T10:15:00.000Z'),
    }) as { duration_ms: number; result: string };
    expect(record.duration_ms).toBe(0);
    expect(record.result).toBe('error');
  });

  it('drops payloads containing forbidden keys (fail closed)', () => {
    const lines: string[] = [];
    const emitted = emitRequestLogRecord(
      { event: 'http_request', option_id: 'x' },
      (line) => lines.push(line),
    );
    expect(emitted).toBe(false);
    expect(lines).toEqual([]);
  });

  it('emits one JSON line for a clean record', () => {
    const lines: string[] = [];
    const record = buildRequestLogRecord({
      method: 'GET',
      routePattern: '/health',
      statusCode: 200,
      durationMs: 1,
      now: new Date('2026-06-06T10:15:00.000Z'),
    });
    expect(emitRequestLogRecord(record, (line) => lines.push(line))).toBe(true);
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0]!)).toMatchObject({ route: '/health' });
  });
});

describe('createRequestMetrics', () => {
  it('aggregates by method + pattern + status class', () => {
    const metrics = createRequestMetrics(new Date('2026-06-06T10:00:00.000Z'));
    metrics.record('GET', '/health', 200);
    metrics.record('GET', '/health', 200);
    metrics.record('POST', '/polls/:id/vote', 503);
    metrics.record('GET', '/polls/:id/results', 404);

    const snapshot = metrics.snapshot(new Date('2026-06-06T10:01:30.000Z'));
    expect(snapshot.requests_total).toBe(4);
    expect(snapshot.uptime_seconds).toBe(90);
    expect(snapshot.routes['GET /health']).toEqual({
      total: 2,
      '2xx': 2,
      '3xx': 0,
      '4xx': 0,
      '5xx': 0,
    });
    expect(snapshot.routes['POST /polls/:id/vote']?.['5xx']).toBe(1);
    expect(snapshot.routes['GET /polls/:id/results']?.['4xx']).toBe(1);
    expect(JSON.stringify(snapshot)).not.toContain(pollId);
  });
});
