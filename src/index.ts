import type { Server } from 'node:http';
import { pathToFileURL } from 'node:url';
import { createApp } from './app.js';
import { closePool } from './db/client.js';
import type { HealthStatus } from './milestone.js';

const DEFAULT_SHUTDOWN_DRAIN_MS = 10_000;

type DrainEnv = {
  WWW_SHUTDOWN_DRAIN_MS?: string;
};

/**
 * Ten seconds lets in-flight requests finish without waiting forever.
 * Non-positive or non-integer values fall back to the default.
 */
export function readShutdownDrainMs(env: DrainEnv = process.env): number {
  const raw = env.WWW_SHUTDOWN_DRAIN_MS;
  if (raw === undefined || raw.trim() === '') {
    return DEFAULT_SHUTDOWN_DRAIN_MS;
  }
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    return DEFAULT_SHUTDOWN_DRAIN_MS;
  }
  return value;
}

/**
 * Stop accepting connections, wait up to drainMs, then release the pool.
 * On timeout only this server's sockets are closed. No process kill.
 */
export async function drainHttpServer(
  server: Server,
  drainMs: number,
  releasePool: () => Promise<void> = closePool,
): Promise<void> {
  await new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      if (typeof server.closeAllConnections === 'function') {
        server.closeAllConnections();
      }
      finish();
    }, drainMs);
    server.close(() => {
      finish();
    });
  });
  try {
    await releasePool();
  } catch {
    // Pool shutdown must not print driver errors.
  }
}

export function main(): HealthStatus {
  const app = createApp();
  const port = Number(process.env.PORT ?? 3000);
  const server = app.startHttpServer(port);
  if (isDirectRun) {
    installGracefulShutdown(server);
  }
  console.log(`WWW Project listening on port ${port}`);
  return app.health();
}

const isDirectRun =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  main();
}

function installGracefulShutdown(server: Server): void {
  let started = false;
  const shutdown = () => {
    if (started) {
      return;
    }
    started = true;
    void drainHttpServer(server, readShutdownDrainMs()).then(
      () => {
        process.exit(0);
      },
      () => {
        process.exit(1);
      },
    );
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}
