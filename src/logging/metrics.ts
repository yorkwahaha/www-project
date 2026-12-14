/**
 * Minimal process-local request metrics.
 *
 * Keys are derived from the bounded route-pattern mapping in
 * request-log.ts, so identifiers (poll ids, user ids, session ids) and
 * query strings can never enter a metric key. Counters reset on restart;
 * this is an operational signal only, not a durable record.
 */

export type RequestMetricsSnapshot = {
  started_at: string;
  uptime_seconds: number;
  requests_total: number;
  routes: Record<
    string,
    { total: number; '2xx': number; '3xx': number; '4xx': number; '5xx': number }
  >;
};

type RouteCounters = { total: number; '2xx': number; '3xx': number; '4xx': number; '5xx': number };

function emptyCounters(): RouteCounters {
  return { total: 0, '2xx': 0, '3xx': 0, '4xx': 0, '5xx': 0 };
}

function statusClass(statusCode: number): '2xx' | '3xx' | '4xx' | '5xx' {
  if (statusCode >= 200 && statusCode < 300) return '2xx';
  if (statusCode >= 300 && statusCode < 400) return '3xx';
  if (statusCode >= 500) return '5xx';
  return '4xx';
}

export function createRequestMetrics(startedAt: Date = new Date()) {
  const routes = new Map<string, RouteCounters>();
  let requestsTotal = 0;

  return {
    record(method: string, routePattern: string, statusCode: number): void {
      const key = `${method} ${routePattern}`;
      let counters = routes.get(key);
      if (!counters) {
        counters = emptyCounters();
        routes.set(key, counters);
      }
      counters.total += 1;
      counters[statusClass(statusCode)] += 1;
      requestsTotal += 1;
    },

    snapshot(now: Date = new Date()): RequestMetricsSnapshot {
      const snapshotRoutes: RequestMetricsSnapshot['routes'] = {};
      for (const key of [...routes.keys()].sort()) {
        snapshotRoutes[key] = { ...routes.get(key)! };
      }
      return {
        started_at: startedAt.toISOString(),
        uptime_seconds: Math.max(0, Math.floor((now.getTime() - startedAt.getTime()) / 1000)),
        requests_total: requestsTotal,
        routes: snapshotRoutes,
      };
    },
  };
}

export type RequestMetrics = ReturnType<typeof createRequestMetrics>;

function escapeLabelValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
}

/**
 * Prometheus text exposition for the same counters. Keys remain the
 * bounded route patterns; no identifiers can appear.
 */
export function formatPrometheusMetrics(snapshot: RequestMetricsSnapshot): string {
  const lines: string[] = [
    '# HELP www_requests_total Total HTTP requests by route pattern and status class.',
    '# TYPE www_requests_total counter',
  ];
  for (const key of Object.keys(snapshot.routes)) {
    const splitAt = key.indexOf(' ');
    const method = splitAt === -1 ? '' : key.slice(0, splitAt);
    const route = splitAt === -1 ? key : key.slice(splitAt + 1);
    const counters = snapshot.routes[key]!;
    for (const statusClass of ['2xx', '3xx', '4xx', '5xx'] as const) {
      const count = counters[statusClass];
      if (count > 0) {
        lines.push(
          `www_requests_total{method="${escapeLabelValue(method)}",route="${escapeLabelValue(route)}",status_class="${statusClass}"} ${count}`,
        );
      }
    }
  }
  lines.push('# HELP www_uptime_seconds Process uptime in seconds.');
  lines.push('# TYPE www_uptime_seconds gauge');
  lines.push(`www_uptime_seconds ${snapshot.uptime_seconds}`);
  return `${lines.join('\n')}\n`;
}
