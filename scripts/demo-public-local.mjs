import { randomBytes } from 'node:crypto';
import pg from 'pg';
import {
  LOCAL_TEST_DATABASE_URL,
  assertLocalTestDatabaseUrl,
  localTestEnv,
  runLocalMigrations,
  runNpm,
  startLocalTestPg,
} from './local-test-pg.mjs';
import {
  LOCAL_DEMO_READ_TOKEN,
  LOCAL_DEMO_USER_A_ID,
  LOCAL_DEMO_USER_B_ID,
  localDemoAdminCredentialsJson,
  localDemoUserCredentialsJson,
  seedLocalDemoAdmin,
} from './local-public-demo-fixtures.mjs';

const { Client } = pg;

assertLocalTestDatabaseUrl();

const port = Number(process.env.PORT ?? 3000);
const baseUrl = `http://127.0.0.1:${port}`;
// Ephemeral local-only invite tokens (printed once, valid 7 days).
const tokenA = randomBytes(32).toString('base64url');
const tokenB = randomBytes(32).toString('base64url');

console.log('WWW Project — local public MVP demo (production-mode login)');
console.log(`Database: ${LOCAL_TEST_DATABASE_URL} (refuses non-www_test)`);
console.log('');

startLocalTestPg();
runLocalMigrations();
runNpm(['run', 'build'], localTestEnv);

const client = new Client({ connectionString: LOCAL_TEST_DATABASE_URL });
await client.connect();
let server;
let closePool;

try {
  await seedLocalDemoAdmin(client);

  process.env.APP_ENV = 'production';
  process.env.DATABASE_URL = LOCAL_TEST_DATABASE_URL;
  process.env.ADMIN_AUTH_CREDENTIALS_JSON = localDemoAdminCredentialsJson();
  process.env.USER_AUTH_CREDENTIALS_JSON = localDemoUserCredentialsJson([
    { userId: LOCAL_DEMO_USER_A_ID, token: tokenA },
    { userId: LOCAL_DEMO_USER_B_ID, token: tokenB },
  ]);
  process.env.LOGIN_SESSION_ALLOWED_ORIGINS_JSON = JSON.stringify([baseUrl]);
  process.env.CREATOR_SESSION_ALLOWED_ORIGINS_JSON = JSON.stringify([baseUrl]);
  process.env.PORT = String(port);

  const { createApp } = await import('../dist/app.js');
  ({ closePool } = await import('../dist/db/client.js'));
  server = createApp().startHttpServer(port);
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', (error) => {
      if (error && typeof error === 'object' && error.code === 'EADDRINUSE') {
        reject(
          new Error(
            `Port ${port} is already in use. Stop the other server or run: $env:PORT=3001; npm run demo:public:local`,
          ),
        );
        return;
      }
      reject(error);
    });
  });

  console.log(`Open: ${baseUrl}/`);
  console.log('Local-only demo invite credentials (7 days, do not share):');
  console.log(`  User A token: ${tokenA}`);
  console.log(`  User B token: ${tokenB}`);
  console.log(`  Admin (read-only /admin): ${LOCAL_DEMO_READ_TOKEN}`);
  console.log('');
  console.log('Flow: /registration (token A) -> /login (same token) -> /polls/new -> success links');
  console.log('Second voter: incognito window -> /registration + /login with token B (voting stays paused in this build).');
  console.log('If registration says already registered (earlier demo run), just log in with the token above.');
  console.log('');
  console.log('Stop: Ctrl+C in this terminal.');
  console.log('');

  await new Promise((resolve) => {
    const shutdown = () => {
      server.close(() => resolve());
    };
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
  });
} finally {
  await client.end().catch(() => {});
  if (closePool) {
    await closePool().catch(() => {});
  }
}

console.log('\nDemo server stopped. Docker test Postgres left running.');
