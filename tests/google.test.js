// The server part that keeps Google Drive connected. Google itself is replaced by a stub.
import test from 'node:test';
import assert from 'node:assert/strict';
import handler, { seal, unseal } from '../api/google.js';

const SECRET = 'test-only-value';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';

async function call({ method = 'POST', body, headers = {}, secret = SECRET, google } = {}) {
  const sent = [];
  const realFetch = globalThis.fetch;
  const before = process.env.GOOGLE_CLIENT_SECRET;
  process.env.GOOGLE_CLIENT_SECRET = secret;
  globalThis.fetch = async (url, options) => {
    sent.push([url, Object.fromEntries(options.body)]);
    const { status = 200, data = {} } = google?.(url) || {};
    return { ok: status < 400, json: async () => data };
  };
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(text) { this.body = JSON.parse(text); } };
  const base = { host: 'app.test', origin: 'https://app.test', 'x-pb-request': '1' };
  try {
    await handler({ method, body, headers: { ...base, ...headers } }, res);
  } finally {
    globalThis.fetch = realFetch;
    if (before === undefined) delete process.env.GOOGLE_CLIENT_SECRET;
    else process.env.GOOGLE_CLIENT_SECRET = before;
  }
  return { status: res.statusCode, body: res.body, cookie: res.headers['Set-Cookie'] || '', sent };
}

test('the stored token is encrypted and tampering is rejected', () => {
  const sealed = seal('refresh-value', SECRET);
  assert.ok(!sealed.includes('refresh-value'));
  assert.equal(unseal(sealed, SECRET), 'refresh-value');
  assert.equal(unseal(sealed, 'another'), '');
  assert.equal(unseal(`${sealed.slice(0, -2)}xx`, SECRET), '');
});

test('reports whether the server part is set up, without revealing anything', async () => {
  assert.deepEqual((await call({ method: 'GET' })).body, { available: true });
  assert.deepEqual((await call({ method: 'GET', secret: '' })).body, { available: false });
});

test('other websites cannot use it', async () => {
  assert.equal((await call({ body: { action: 'token' }, headers: { origin: 'https://evil.test' } })).status, 403);
  assert.equal((await call({ body: { action: 'token' }, headers: { 'x-pb-request': undefined } })).status, 403);
});

test('connect keeps the long-lived token in a locked cookie only', async () => {
  const result = await call({
    body: { action: 'connect', code: 'abc' },
    google: () => ({ data: { access_token: 'short', refresh_token: 'long', expires_in: 3599, scope: SCOPE } })
  });
  assert.deepEqual(result.body, { access_token: 'short', expires_in: 3599 });
  assert.match(result.cookie, /^__Host-pb_drive=.+; Path=\/; Max-Age=\d+; HttpOnly; Secure; SameSite=Strict$/);
  assert.ok(!result.cookie.includes('long'));
  assert.equal(result.sent[0][1].redirect_uri, 'postmessage');
});

test('without a long-lived token the approval is reset so the next try works', async () => {
  const result = await call({
    body: { action: 'connect', code: 'abc' },
    google: url => ({ data: url.endsWith('/token') ? { access_token: 'short', scope: SCOPE } : {} })
  });
  assert.equal(result.body.error, 'retry');
  assert.match(result.sent[1][0], /revoke$/);
});

test('renewing uses the cookie, and a withdrawn approval clears it', async () => {
  const headers = { cookie: `other=1; __Host-pb_drive=${seal('long', SECRET)}` };
  const renewed = await call({ body: { action: 'token' }, headers, google: () => ({ data: { access_token: 'next', expires_in: 3599 } }) });
  assert.equal(renewed.body.access_token, 'next');
  assert.equal(renewed.sent[0][1].refresh_token, 'long');

  const gone = await call({ body: { action: 'token' }, headers, google: () => ({ status: 400, data: { error: 'invalid_grant' } }) });
  assert.equal(gone.status, 401);
  assert.match(gone.cookie, /Max-Age=0/);

  assert.equal((await call({ body: { action: 'token' } })).status, 401);
});

test('disconnect forgets this device only', async () => {
  const result = await call({ body: { action: 'disconnect' } });
  assert.match(result.cookie, /Max-Age=0/);
  assert.equal(result.sent.length, 0);
});
