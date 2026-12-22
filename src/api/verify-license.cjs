'use strict';

/**
 * /api/verify-license — Gumroad license verification for CSS X-Ray Pro.
 *
 * A Vercel Node.js function (CommonJS). The key is checked against Gumroad's
 * /v2/licenses/verify with `increment_uses_count=false`; a valid, non-refunded purchase gets a
 * signed, http-only cookie (`cx_pro`, 1 year). Only the buyer's e-mail and purchase id live in the
 * cookie — never the key. HTML/CSS files never reach this endpoint; it sees only the key and the
 * product id.
 *
 * Fail closed: when GUMROAD_PRODUCT_ID or PRO_COOKIE_SECRET is missing, Pro cannot be activated
 * (422 not_configured) and existing cookies are not trusted. There is no default product id and no
 * default secret, so a half-configured deployment can never hand out Pro by accident. The Gumroad
 * call gives up after 12 s (AbortSignal.timeout) instead of hanging until the function is killed.
 */

const { createHmac, timingSafeEqual } = require('node:crypto');

const GUMROAD_VERIFY_URL = 'https://api.gumroad.com/v2/licenses/verify';
const PRO_COOKIE = 'cx_pro';
const PRO_COOKIE_MAX_AGE = 60 * 60 * 24 * 365; // 1 year
const MAX_KEY_LENGTH = 128;
const VERIFY_TIMEOUT_MS = 12000;
const MAX_BODY_BYTES = 4096;

const MESSAGES = {
  en: {
    not_found: 'That license key does not exist for this product.',
    refunded: 'This purchase was refunded.',
    chargebacked: 'This purchase was charged back.',
    ended: 'This subscription has ended.',
    not_configured: 'Pro is not available right now. Please try again later.',
    failed: 'Could not reach Gumroad. Please try again in a moment.',
  },
  ko: {
    not_found: '이 제품의 라이선스 키가 아닙니다. 키를 다시 확인하세요.',
    refunded: '환불된 구매입니다.',
    chargebacked: '지불이 취소된 구매입니다.',
    ended: '종료된 구독입니다.',
    not_configured: '지금은 Pro를 열 수 없습니다. 잠시 후 다시 시도하세요.',
    failed: 'Gumroad에 연결하지 못했습니다. 잠시 후 다시 시도하세요.',
  },
};

function productId(env = process.env) {
  return String(env.GUMROAD_PRODUCT_ID || '').trim();
}

function proSecret(env = process.env) {
  return String(env.PRO_COOKIE_SECRET || '').trim();
}

function isConfigured(env = process.env) {
  return !!(productId(env) && proSecret(env));
}

function b64url(text) {
  return Buffer.from(text, 'utf8').toString('base64url');
}

function hmac(raw, secret) {
  if (!secret) return null;
  return createHmac('sha256', secret).update(raw).digest('base64url');
}

function signProToken(payload, now = Date.now(), env = process.env) {
  const secret = proSecret(env);
  if (!secret) throw new Error('PRO_COOKIE_SECRET is not configured');
  const data = {
    v: 1,
    email: payload.email || '',
    pid: payload.purchaseId || '',
    exp: now + PRO_COOKIE_MAX_AGE * 1000,
  };
  const raw = b64url(JSON.stringify(data));
  return `${raw}.${hmac(raw, secret)}`;
}

function readProToken(token, now = Date.now(), env = process.env) {
  if (!isConfigured(env)) return { pro: false };
  if (!token || typeof token !== 'string') return { pro: false };
  const dot = token.lastIndexOf('.');
  if (dot <= 0) return { pro: false };
  const raw = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expected = hmac(raw, proSecret(env));
  if (!expected) return { pro: false };
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { pro: false };
  try {
    const data = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
    if (!data || data.v !== 1) return { pro: false };
    if (typeof data.exp !== 'number' || data.exp < now) return { pro: false };
    return { pro: true, email: data.email || undefined, expiresAt: data.exp };
  } catch {
    return { pro: false };
  }
}

function isPurchaseActive(purchase) {
  if (!purchase || typeof purchase !== 'object') return { active: false, reason: 'not_found' };
  if (purchase.refunded) return { active: false, reason: 'refunded' };
  if (purchase.chargebacked || purchase.disputed) return { active: false, reason: 'chargebacked' };
  if (purchase.subscription_ended_at) return { active: false, reason: 'ended' };
  return { active: true };
}

function reasonFromMessage(message, status) {
  const text = typeof message === 'string' ? message.toLowerCase() : '';
  if (text.includes('refund')) return 'refunded';
  if (text.includes('chargeback') || text.includes('charge back') || text.includes('dispute')) {
    return 'chargebacked';
  }
  if (text.includes('ended') || text.includes('expired')) return 'ended';
  if (status >= 500) return 'failed';
  return 'not_found';
}

/**
 * Calls Gumroad /v2/licenses/verify and maps the answer to a verdict.
 * @param {{ licenseKey?: string, productId?: string, fetchImpl?: Function, endpoint?: string, env?: object, timeoutMs?: number }} [options]
 */
async function verifyLicense({ licenseKey, productId: pidArg, fetchImpl, endpoint, env = process.env, timeoutMs = VERIFY_TIMEOUT_MS } = {}) {
  const key = String(licenseKey || '').trim();
  const pid = pidArg || productId(env);
  if (!key || !pid) return { valid: false, reason: 'not_found' };

  const body = new URLSearchParams({
    product_id: pid,
    license_key: key,
    increment_uses_count: 'false',
  });

  const doFetch = fetchImpl || fetch;
  let res;
  try {
    // Gumroad occasionally takes > 45 s to answer a wrong key; fail closed after 12 s instead of
    // leaving the dialog on "Checking the key…" until the function is killed.
    const signal = AbortSignal.timeout ? AbortSignal.timeout(timeoutMs) : undefined;
    res = await doFetch(endpoint || GUMROAD_VERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: body.toString(),
      cache: 'no-store',
      signal,
    });
  } catch {
    return { valid: false, reason: 'failed' };
  }

  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  const payload = data || {};
  if (!res.ok || !payload.success) {
    return { valid: false, reason: reasonFromMessage(payload.message, res.status) };
  }
  const state = isPurchaseActive(payload.purchase);
  if (!state.active) return { valid: false, reason: state.reason };

  return {
    valid: true,
    email: payload.purchase && payload.purchase.email,
    purchaseId: payload.purchase && payload.purchase.id,
  };
}

/* ------------------------------- http plumbing ------------------------------ */

function readCookie(header, name) {
  if (!header) return undefined;
  const found = String(header)
    .split(';')
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${name}=`));
  if (!found) return undefined;
  try {
    return decodeURIComponent(found.slice(name.length + 1));
  } catch {
    return undefined;
  }
}

function cookieHeader(value, maxAge, env = process.env) {
  const parts = [
    `${PRO_COOKIE}=${value === null ? '' : encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAge}`,
  ];
  if (env.NODE_ENV === 'production' || env.VERCEL) parts.push('Secure');
  return parts.join('; ');
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') {
    if (Buffer.byteLength(req.body) > MAX_BODY_BYTES) return {};
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
    total += buf.length;
    if (total > MAX_BODY_BYTES) return {};
    chunks.push(buf);
  }
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return {};
  }
}

function send(res, status, payload, extraHeaders = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  for (const [k, v] of Object.entries(extraHeaders)) res.setHeader(k, v);
  res.end(JSON.stringify(payload));
}

function langFrom(req) {
  const header = String((req.headers && req.headers['accept-language']) || '');
  // The primary language decides: "ko-KR,ko;q=0.9,en-US;q=0.8" is Korean even though en-US follows.
  return /^\s*en\b/i.test(header) ? 'en' : 'ko';
}

async function handler(req, res) {
  const method = (req.method || 'GET').toUpperCase();

  if (method === 'GET') {
    const state = readProToken(readCookie(req.headers && req.headers.cookie, PRO_COOKIE));
    return send(res, 200, { ok: true, pro: !!state.pro, email: state.email || null, configured: isConfigured() });
  }

  if (method === 'DELETE') {
    return send(res, 200, { ok: true, pro: false }, { 'Set-Cookie': cookieHeader(null, 0) });
  }

  if (method !== 'POST') {
    res.setHeader('Allow', 'GET, POST, DELETE');
    return send(res, 405, { ok: false, error: 'method_not_allowed' });
  }

  const lang = langFrom(req);
  const messages = MESSAGES[lang];
  const body = await readJsonBody(req);
  const key = String((body && (body.key || body.license_key)) || '').trim();

  if (!key) return send(res, 400, { ok: false, pro: false, error: 'empty' });

  // Fail closed: without both environment values there is nothing to verify against.
  if (!isConfigured()) {
    return send(res, 422, { ok: false, pro: false, error: 'not_configured', message: messages.not_configured });
  }

  if (key.length > MAX_KEY_LENGTH) {
    return send(res, 422, { ok: false, pro: false, error: 'not_found', message: messages.not_found });
  }

  // Opt-in test key for local end-to-end checks of the unlock path. Only active outside a Vercel
  // production deployment (VERCEL_ENV !== 'production'); production never enables it.
  const testKey = process.env.PRO_TEST_KEY;
  if (testKey && key === testKey && process.env.VERCEL_ENV !== 'production') {
    let token;
    try {
      token = signProToken({ email: 'test@cssxray.local', purchaseId: 'test' });
    } catch {
      return send(res, 500, { ok: false, pro: false, error: 'server' });
    }
    return send(
      res,
      200,
      { ok: true, pro: true, email: 'test@cssxray.local', test: true },
      { 'Set-Cookie': cookieHeader(token, PRO_COOKIE_MAX_AGE) }
    );
  }

  // Local dev server only: answer a wrong key without calling the real Gumroad API.
  if (process.env.PRO_LOCAL_VERIFY && process.env.VERCEL_ENV !== 'production') {
    const reason = String(process.env.PRO_LOCAL_VERIFY);
    return send(res, reason === 'failed' ? 502 : 422, {
      ok: false,
      pro: false,
      error: reason,
      message: messages[reason] || messages.not_found,
    });
  }

  const verdict = await verifyLicense({ licenseKey: key });
  if (!verdict.valid) {
    const reason = verdict.reason || 'not_found';
    return send(res, reason === 'failed' ? 502 : 422, {
      ok: false,
      pro: false,
      error: reason,
      message: messages[reason] || messages.not_found,
    });
  }

  let token;
  try {
    token = signProToken({ email: verdict.email, purchaseId: verdict.purchaseId });
  } catch {
    return send(res, 500, { ok: false, pro: false, error: 'server' });
  }
  return send(
    res,
    200,
    { ok: true, pro: true, email: verdict.email || null },
    { 'Set-Cookie': cookieHeader(token, PRO_COOKIE_MAX_AGE) }
  );
}

module.exports = handler;
module.exports.handler = handler;
module.exports.verifyLicense = verifyLicense;
module.exports.isPurchaseActive = isPurchaseActive;
module.exports.signProToken = signProToken;
module.exports.readProToken = readProToken;
module.exports.readCookie = readCookie;
module.exports.isConfigured = isConfigured;
module.exports.cookieHeader = cookieHeader;
module.exports.PRO_COOKIE = PRO_COOKIE;
module.exports.MESSAGES = MESSAGES;
module.exports.VERIFY_TIMEOUT_MS = VERIFY_TIMEOUT_MS;
module.exports.MAX_KEY_LENGTH = MAX_KEY_LENGTH;
