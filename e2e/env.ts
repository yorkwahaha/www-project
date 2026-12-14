// Shared E2E constants. Tokens are test-only values for the disposable
// E2E database; the server only ever receives their SHA-256 digests.
export const E2E_BASE_URL = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:31017';
export const E2E_USER_ID = '11111111-1111-4111-8111-111111111111';
export const E2E_ADMIN_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
export const E2E_USER_TOKEN = 'e2e-user-credential-token';
export const E2E_ADMIN_TOKEN = 'e2e-admin-token';
export const E2E_USER_DISPLAY_NAME = 'E2E User';
export const E2E_DATABASE_URL =
  process.env.E2E_DATABASE_URL ??
  process.env.DATABASE_URL ??
  'postgres://postgres:postgres@127.0.0.1:5432/www_test';

export function e2eDatabaseName(connectionString: string): string {
  const url = new URL(connectionString);
  return decodeURIComponent(url.pathname.replace(/^\//, ''));
}
