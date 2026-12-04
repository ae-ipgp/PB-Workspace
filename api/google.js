// Keeps Google Drive connected for longer than the browser-only one hour.
//
// Google only gives a long-lived "refresh token" to a server that holds the client secret.
// The secret is read from the GOOGLE_CLIENT_SECRET environment variable (set it in Vercel),
// never from the code. The refresh token is encrypted into an HttpOnly cookie on the device
// that connected, so page scripts cannot read it and nothing is stored in a database.
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { CONFIG } from '../js/config.js';

const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const COOKIE = '__Host-pb_drive';
const MAX_AGE = 400 * 24 * 60 * 60; // the longest browsers keep a cookie; renewed on every use

const keyFrom = secret => Buffer.from(hkdfSync('sha256', secret, 'pb-workspace', 'drive-cookie', 32));

export function seal(text, secret) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keyFrom(secret), iv);
  const body = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url');
}

export function unseal(value, secret) {
  try {
    const data = Buffer.from(value, 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', keyFrom(secret), data.subarray(0, 12));
    decipher.setAuthTag(data.subarray(12, 28));
    return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}

const cookie = (value, maxAge) => `${COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Strict`;
const readCookie = req => String(req.headers.cookie || '').split(';')
  .map(part => part.trim()).find(part => part.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1) || '';

function reply(res, status, body, setCookie) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  if (setCookie) res.setHeader('Set-Cookie', setCookie);
  res.end(JSON.stringify(body));
}

/** Only this site's own pages may call: other sites cannot send the custom header without permission. */
function fromThisSite(req) {
  if (req.headers['x-pb-request'] !== '1') return false;
  const origin = req.headers.origin;
  if (!origin) return true;
  try { return new URL(origin).host === req.headers.host; } catch { return false; }
}

async function readBody(req) {
  if (req.body !== undefined) return typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
  let text = '';
  for await (const chunk of req) {
    text += chunk;
    if (text.length > 4096) throw new Error('too-large');
  }
  return JSON.parse(text || '{}');
}

async function google(url, fields) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(fields)
  });
  const data = await response.json().catch(() => ({}));
  return { ok: response.ok, data };
}

export default async function handler(req, res) {
  const secret = process.env.GOOGLE_CLIENT_SECRET || '';
  const clientId = CONFIG.googleClientId;
  if (req.method === 'GET') return reply(res, 200, { available: Boolean(secret && clientId) });
  if (req.method !== 'POST') return reply(res, 405, { error: 'method' });
  if (!fromThisSite(req)) return reply(res, 403, { error: 'forbidden' });

  let body;
  try { body = await readBody(req); } catch { return reply(res, 400, { error: 'bad-request' }); }
  const action = body?.action;

  // Forgetting this device does not need the secret, and does not disconnect your other devices.
  if (action === 'disconnect') return reply(res, 200, { ok: true }, cookie('', 0));
  if (!secret || !clientId) return reply(res, 503, { error: 'not-configured' });

  try {
    if (action === 'connect') {
      if (typeof body.code !== 'string' || !body.code) return reply(res, 400, { error: 'bad-request' });
      const { ok, data } = await google(TOKEN_URL, {
        code: body.code, client_id: clientId, client_secret: secret,
        redirect_uri: 'postmessage', grant_type: 'authorization_code'
      });
      if (!ok || !data.access_token) return reply(res, 400, { error: data.error || 'exchange-failed' });
      if (!String(data.scope || '').split(' ').includes(SCOPE)) return reply(res, 400, { error: 'scope' });
      if (!data.refresh_token) {
        // Google sends a long-lived token only on a fresh approval: reset it so the next try gets one.
        await google(REVOKE_URL, { token: data.access_token });
        return reply(res, 409, { error: 'retry' });
      }
      return reply(res, 200, { access_token: data.access_token, expires_in: data.expires_in }, cookie(seal(data.refresh_token, secret), MAX_AGE));
    }

    if (action === 'token') {
      const stored = readCookie(req);
      const refreshToken = stored && unseal(stored, secret);
      if (!refreshToken) return reply(res, 401, { error: 'reconnect' }, stored ? cookie('', 0) : undefined);
      const { ok, data } = await google(TOKEN_URL, {
        refresh_token: refreshToken, client_id: clientId, client_secret: secret, grant_type: 'refresh_token'
      });
      if (data.error === 'invalid_grant') return reply(res, 401, { error: 'reconnect' }, cookie('', 0));
      if (!ok || !data.access_token) return reply(res, 502, { error: data.error || 'google' });
      return reply(res, 200, { access_token: data.access_token, expires_in: data.expires_in }, cookie(stored, MAX_AGE));
    }

    return reply(res, 400, { error: 'bad-request' });
  } catch {
    return reply(res, 502, { error: 'google' });
  }
}
