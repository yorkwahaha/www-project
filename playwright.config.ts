import { createHash } from 'node:crypto';
import { defineConfig } from '@playwright/test';
import {
  E2E_ADMIN_ID,
  E2E_ADMIN_TOKEN,
  E2E_BASE_URL,
  E2E_DATABASE_URL,
  E2E_USER_ID,
  E2E_USER_TOKEN,
} from './e2e/env.js';

const sha256 = (value: string) =>
  createHash('sha256').update(value, 'utf8').digest('hex');

export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  expect: { timeout: 10_000 },
  workers: 1,
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: E2E_BASE_URL,
    trace: 'retain-on-failure',
  },
  globalSetup: './e2e/global-setup.ts',
  webServer: {
    command: 'npm run build && node dist/index.js',
    url: `${E2E_BASE_URL}/health/ready`,
    reuseExistingServer: false,
    timeout: 180_000,
    env: {
      APP_ENV: 'production',
      PORT: '31017',
      WWW_BIND_HOST: '127.0.0.1',
      DATABASE_URL: E2E_DATABASE_URL,
      USER_AUTH_CREDENTIALS_JSON: JSON.stringify([
        {
          user_id: E2E_USER_ID,
          token_sha256: sha256(E2E_USER_TOKEN),
          expires_at: '2035-01-01T00:00:00.000Z',
          revoked_at: null,
        },
      ]),
      ADMIN_AUTH_CREDENTIALS_JSON: JSON.stringify([
        {
          token_sha256: sha256(E2E_ADMIN_TOKEN),
          admin_user_id: E2E_ADMIN_ID,
          role: 'admin',
          permissions: [
            'correction:read',
            'correction:write',
            'user:write',
            'abuse:read',
            'abuse:write',
          ],
        },
      ]),
      LOGIN_SESSION_ALLOWED_ORIGINS_JSON: JSON.stringify([E2E_BASE_URL]),
      CREATOR_SESSION_ALLOWED_ORIGINS_JSON: JSON.stringify([E2E_BASE_URL]),
      WWW_METRICS_TOKEN: '',
    },
  },
});
