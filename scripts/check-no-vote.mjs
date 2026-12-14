// With a URL, use only anonymous GETs. With --build, verify the staged app before packaging.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const target = process.argv[2];
const build = target === '--build';
let server;
try {
  let origin;
  if (build) {
    process.env.APP_ENV = 'production';
    process.env.WWW_BIND_HOST = '127.0.0.1';
    process.env.DATABASE_URL = 'postgres://unused@127.0.0.1:1/unused';
    process.env.ADMIN_AUTH_CREDENTIALS_JSON = JSON.stringify([{
      admin_user_id: '00000000-0000-4000-8000-000000000001',
      role: 'admin', permissions: [], token_sha256: '0'.repeat(64),
    }]);
    const { createApp } = await import(pathToFileURL(resolve('dist/app.js')).href);
    server = createApp().startHttpServer(0);
    await once(server, 'listening');
    origin = 'http://127.0.0.1:' + server.address().port;
  } else {
    assert.ok(URL.canParse(target), 'Supply an HTTPS origin only.');
    const url = new URL(target);
    assert.ok(url.protocol === 'https:' && !url.username && !url.password &&
      url.pathname === '/' && !url.search && !url.hash, 'Supply an HTTPS origin only.');
    origin = url.origin;
  }
  const probe = (path, method = 'GET') => fetch(origin + path, {
    method, redirect: 'error', signal: AbortSignal.timeout(5000),
  });
  assert.equal((await probe('/health')).status, 200);
  const page = await probe('/vote/demo');
  assert.equal(page.status, 503);
  assert.equal(page.headers.get('cache-control'), 'no-store');
  assert.ok(await page.text() === '本次驗收暫停投票與參考回答。', 'Unexpected vote page.');
  if (build) {
    for (const name of ['vote', 'vote-by-index', 'reference-answer']) {
      const res = await probe('/polls/00000000-0000-4000-8000-000000000001/' + name, 'POST');
      assert.equal(res.status, 503);
      assert.ok((await res.json()).error === 'SUBMISSIONS_PAUSED', 'Unexpected submission response.');
    }
  } else {
    assert.equal((await probe('/health/ready')).status, 200);
    const me = await probe('/users/me');
    assert.equal(me.status, 401);
    assert.match(me.headers.get('cache-control') ?? '', /no-store/);
  }
  console.log(build ? 'Compiled no-vote entry verified.' : 'HTTPS read-only checks passed.');
} finally {
  if (server) await new Promise((done) => server.close(done));
}
