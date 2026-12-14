import { describe, expect, it, vi } from 'vitest';
import { createHttpServer } from '../../src/http/server.js';
import { createInMemoryPollRepository } from '../../src/polls/in-memory-repository.js';
import { createPollService } from '../../src/polls/service.js';
import { withServer } from './helpers/admin-http-fixture.js';

const pollId = '11111111-1111-4111-8111-111111111111';

describe('metrics endpoint and request log sink', () => {
  it('returns 404 for /metrics when not enabled', async () => {
    const server = createHttpServer({
      pollService: createPollService(createInMemoryPollRepository()),
    });

    await withServer(server, async (baseUrl) => {
      const response = await fetch(`${baseUrl}/metrics`);
      expect(response.status).toBe(404);
    });
  });

  it('returns aggregated counters keyed by route pattern only', async () => {
    const server = createHttpServer({
      pollService: createPollService(createInMemoryPollRepository()),
      metrics: true,
    });

    await withServer(server, async (baseUrl) => {
      await fetch(`${baseUrl}/health`);
      await fetch(`${baseUrl}/polls/${pollId}/results`);

      const first = await (await fetch(`${baseUrl}/metrics`)).json() as {
        requests_total: number;
        routes: Record<string, { total: number }>;
      };
      expect(first.requests_total).toBeGreaterThanOrEqual(2);
      expect(first.routes['GET /health']?.total).toBe(1);
      expect(first.routes['GET /polls/:id/results']?.total).toBe(1);
      expect(JSON.stringify(first)).not.toContain(pollId);
    });
  });

  it('requires the bearer token for /metrics when one is configured', async () => {
    const server = createHttpServer({
      pollService: createPollService(createInMemoryPollRepository()),
      metrics: true,
      metricsToken: 'test-metrics-token',
    });

    await withServer(server, async (baseUrl) => {
      const noToken = await fetch(`${baseUrl}/metrics`);
      expect(noToken.status).toBe(404);

      const wrongToken = await fetch(`${baseUrl}/metrics`, {
        headers: { Authorization: 'Bearer wrong-token' },
      });
      expect(wrongToken.status).toBe(404);

      const ok = await fetch(`${baseUrl}/metrics`, {
        headers: { Authorization: 'Bearer test-metrics-token' },
      });
      expect(ok.status).toBe(200);
    });
  });

  it('serves Prometheus text exposition via Accept header and ?format=prometheus', async () => {
    const server = createHttpServer({
      pollService: createPollService(createInMemoryPollRepository()),
      metrics: true,
    });

    await withServer(server, async (baseUrl) => {
      await fetch(`${baseUrl}/health`);

      const byAccept = await fetch(`${baseUrl}/metrics`, {
        headers: { Accept: 'text/plain; version=0.0.4' },
      });
      expect(byAccept.status).toBe(200);
      expect(byAccept.headers.get('content-type')).toContain('text/plain');
      const acceptBody = await byAccept.text();
      expect(acceptBody).toContain('# TYPE www_requests_total counter');
      expect(acceptBody).toContain(
        'www_requests_total{method="GET",route="/health",status_class="2xx"} 1',
      );
      expect(acceptBody).toContain('# TYPE www_uptime_seconds gauge');

      const byQuery = await fetch(`${baseUrl}/metrics?format=prometheus`);
      expect(byQuery.status).toBe(200);
      expect(await byQuery.text()).toContain('www_requests_total{');

      // JSON stays available for non-Prometheus callers.
      const json = await (await fetch(`${baseUrl}/metrics`)).json() as {
        routes: Record<string, unknown>;
      };
      expect(json.routes['GET /health']).toBeTruthy();
    });
  });

  it('emits scrubbed request log records through the configured sink', async () => {
    const records: unknown[] = [];
    const server = createHttpServer({
      pollService: createPollService(createInMemoryPollRepository()),
      requestLog: (record) => {
        records.push(record);
      },
    });

    await withServer(server, async (baseUrl) => {
      await fetch(`${baseUrl}/polls/${pollId}/results?option_id=secret`);
      await vi.waitFor(() => {
        expect(records.length).toBeGreaterThan(0);
      });

      const serialized = JSON.stringify(records);
      expect(serialized).not.toContain(pollId);
      expect(serialized).not.toContain('option_id');
      expect(serialized).not.toContain('secret');
      expect(records).toContainEqual(
        expect.objectContaining({
          event: 'http_request',
          method: 'GET',
          route: '/polls/:id/results',
        }),
      );
    });
  });
});
