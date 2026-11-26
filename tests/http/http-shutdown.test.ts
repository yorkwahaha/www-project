import { createServer } from 'node:http';
import { describe, expect, it } from 'vitest';
import { drainHttpServer, readShutdownDrainMs } from '../../src/index.js';

describe('HTTP drain', () => {
  it('uses a 10 second default and ignores invalid drain values', () => {
    expect(readShutdownDrainMs({})).toBe(10_000);
    expect(readShutdownDrainMs({ WWW_SHUTDOWN_DRAIN_MS: '2500' })).toBe(2500);
    expect(readShutdownDrainMs({ WWW_SHUTDOWN_DRAIN_MS: '0' })).toBe(10_000);
    expect(readShutdownDrainMs({ WWW_SHUTDOWN_DRAIN_MS: 'nope' })).toBe(10_000);
  });

  it('stops listening and releases the pool once', async () => {
    const server = createServer((_req, res) => {
      res.end('ok');
    });
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    let releases = 0;

    await drainHttpServer(server, 1_000, async () => {
      releases += 1;
    });

    expect(releases).toBe(1);
    expect(server.listening).toBe(false);
  });

  it('finishes a blocked request by closing only this server', async () => {
    const server = createServer((_req, res) => {
      void res;
    });
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('failed to bind test server');
    }
    const hanging = fetch(`http://127.0.0.1:${address.port}/hold`).catch(() => undefined);
    let released = false;

    await drainHttpServer(server, 30, async () => {
      released = true;
    });
    await hanging;

    expect(released).toBe(true);
    expect(server.listening).toBe(false);
  });
});
