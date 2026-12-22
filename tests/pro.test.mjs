// CSS X-Ray — Tailwind bridge, Pro license endpoint (fail-closed) and CLI helper tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import {
  declToUtilities,
  cssToTailwind,
  tailwindToCss,
  extractClassTokens,
  utilityToDecls,
  analyze,
  buildCleanedCss,
} from '../lib/core/index.js';
import {
  parseGateSpec,
  evaluateGate,
  buildSarif,
  verifyCliLicense,
  VERSION,
} from '../lib/cli/index.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
// dist/api/verify-license.js is CommonJS (Vercel Node function) while this package is ESM, so load
// a .cjs copy from the temp directory — the same way Vercel and tests/dev-server.mjs execute it.
const fsTmp = await import('node:fs');
const osTmp = await import('node:os');
const apiTmp = path.join(osTmp.tmpdir(), `cssxray-api-test-${process.pid}.cjs`);
fsTmp.writeFileSync(apiTmp, fsTmp.readFileSync(path.join(ROOT, 'dist/api/verify-license.js'), 'utf8'));
const api = createRequire(import.meta.url)(apiTmp);

/* ------------------------------ Tailwind: CSS → ---------------------------- */

test('declToUtilities: display flex → flex', () => {
  assert.deepEqual(declToUtilities('display', 'flex'), ['flex']);
});

test('declToUtilities: display none → hidden', () => {
  assert.deepEqual(declToUtilities('display', 'none'), ['hidden']);
});

test('declToUtilities: padding 16px → p-4', () => {
  assert.deepEqual(declToUtilities('padding', '16px'), ['p-4']);
});

test('declToUtilities: margin 8px 16px → my-2 mx-4', () => {
  assert.deepEqual(declToUtilities('margin', '8px 16px'), ['my-2', 'mx-4']);
});

test('declToUtilities: padding shorthand 4 values', () => {
  assert.deepEqual(declToUtilities('padding', '4px 8px 12px 16px'), ['pt-1', 'pr-2', 'pb-3', 'pl-4']);
});

test('declToUtilities: negative margin-top → -mt-2', () => {
  assert.deepEqual(declToUtilities('margin-top', '-8px'), ['-mt-2']);
});

test('declToUtilities: odd pixel value falls back to arbitrary value', () => {
  assert.deepEqual(declToUtilities('padding', '17px'), ['p-[17px]']);
});

test('declToUtilities: position absolute', () => {
  assert.deepEqual(declToUtilities('position', 'absolute'), ['absolute']);
});

test('declToUtilities: color hex maps to a palette class', () => {
  assert.deepEqual(declToUtilities('color', '#2563eb'), ['text-blue-600']);
  assert.deepEqual(declToUtilities('background-color', '#ffffff'), ['bg-white']);
});

test('declToUtilities: rgb() color normalises to hex palette', () => {
  assert.deepEqual(declToUtilities('color', 'rgb(37, 99, 235)'), ['text-blue-600']);
});

test('declToUtilities: font-size 14px → text-sm', () => {
  assert.deepEqual(declToUtilities('font-size', '14px'), ['text-sm']);
});

test('declToUtilities: font-size with line-height 16px/24px → text-base + leading-normal', () => {
  assert.deepEqual(declToUtilities('font-size', '16px/24px'), ['text-base', 'leading-[24px]']);
});

test('declToUtilities: font-weight 700 → font-bold', () => {
  assert.deepEqual(declToUtilities('font-weight', '700'), ['font-bold']);
});

test('declToUtilities: width 50% → w-1/2 and 100% → w-full', () => {
  assert.deepEqual(declToUtilities('width', '50%'), ['w-1/2']);
  assert.deepEqual(declToUtilities('width', '100%'), ['w-full']);
});

test('declToUtilities: max-width 16rem → max-w-64, unknown size → arbitrary', () => {
  assert.deepEqual(declToUtilities('max-width', '16rem'), ['max-w-64']);
  assert.deepEqual(declToUtilities('max-width', '37rem'), ['max-w-[37rem]']);
});

test('declToUtilities: border-radius 8px → rounded-lg', () => {
  assert.deepEqual(declToUtilities('border-radius', '8px'), ['rounded-lg']);
  assert.deepEqual(declToUtilities('border-radius', '9999px'), ['rounded-full']);
});

test('declToUtilities: border shorthand width/style/color', () => {
  assert.deepEqual(declToUtilities('border', '1px solid #dde5e3'), ['border', 'border-[#dde5e3]']);
  assert.deepEqual(declToUtilities('border', '2px dashed #2563eb'), ['border-2', 'border-dashed', 'border-blue-600']);
});

test('declToUtilities: flex layout helpers', () => {
  assert.deepEqual(declToUtilities('justify-content', 'space-between'), ['justify-between']);
  assert.deepEqual(declToUtilities('align-items', 'center'), ['items-center']);
  assert.deepEqual(declToUtilities('flex-direction', 'column'), ['flex-col']);
  assert.deepEqual(declToUtilities('gap', '12px'), ['gap-3']);
});

test('declToUtilities: grid-template-columns repeat(3, 1fr) → grid-cols-3', () => {
  assert.deepEqual(declToUtilities('grid-template-columns', 'repeat(3, 1fr)'), ['grid-cols-3']);
});

test('declToUtilities: box-shadow none → shadow-none, other → arbitrary', () => {
  assert.deepEqual(declToUtilities('box-shadow', 'none'), ['shadow-none']);
  assert.deepEqual(declToUtilities('box-shadow', '0 1px 2px rgba(0,0,0,.1)'), ['shadow-[0_1px_2px_rgba(0,0,0,.1)]']);
});

test('declToUtilities: unknown property falls back to an arbitrary property', () => {
  assert.deepEqual(declToUtilities('mask-type', 'luminance'), ['[mask-type:luminance]']);
});

test('declToUtilities: custom property stays as an arbitrary property', () => {
  assert.deepEqual(declToUtilities('--brand', '#0a7496'), ['[--brand:#0a7496]']);
});

test('declToUtilities: opacity 0.5 → opacity-50', () => {
  assert.deepEqual(declToUtilities('opacity', '0.5'), ['opacity-50']);
});

test('declToUtilities: letter-spacing / text-transform / text-align', () => {
  assert.deepEqual(declToUtilities('letter-spacing', '0.05em'), ['tracking-wider']);
  assert.deepEqual(declToUtilities('text-transform', 'uppercase'), ['uppercase']);
  assert.deepEqual(declToUtilities('text-align', 'center'), ['text-center']);
});

test('cssToTailwind maps rules into class suggestions with line numbers', () => {
  const css = '.btn { display: inline-flex; padding: 8px 16px; border-radius: 8px; background: #2563eb; color: #fff; }';
  const res = cssToTailwind(css);
  assert.equal(res.items.length, 1);
  assert.equal(res.items[0].selector, '.btn');
  assert.equal(res.items[0].line, 1);
  assert.deepEqual(res.items[0].classes, ['inline-flex', 'py-2', 'px-4', 'rounded-lg', 'bg-blue-600', 'text-white']);
  assert.ok(res.text.includes('inline-flex'));
});

test('cssToTailwind adds hover variant + media variant prefixes', () => {
  const css = '.btn:hover { background: #1d4ed8; } @media (min-width: 768px) { .cards { display: grid; grid-template-columns: repeat(3, 1fr); } }';
  const res = cssToTailwind(css);
  const hover = res.items.find((i) => i.selector === '.btn:hover');
  assert.deepEqual(hover.classes, ['hover:bg-blue-700']);
  const md = res.items.find((i) => i.selector === '.cards');
  assert.deepEqual(md.classes, ['md:grid', 'md:grid-cols-3']);
});

test('cssToTailwind flags unrepresentable at-rules in a note instead of failing', () => {
  const res = cssToTailwind('@supports (display:grid){ .g { display: grid; } }');
  assert.equal(res.items.length, 1);
  assert.ok(/at-rule|complex|selector/i.test(res.items[0].note || ''));
});

test('cssToTailwind on invalid CSS returns a comment, not a throw', () => {
  const res = cssToTailwind('.a { color: red');
  assert.equal(res.items.length, 0);
  assert.ok(res.text.includes('could not parse'));
});

/* ------------------------------ Tailwind: → CSS ---------------------------- */

test('utilityToDecls: p-4 → padding 1rem', () => {
  assert.deepEqual(utilityToDecls('p-4').decls, [{ prop: 'padding', value: '1rem' }]);
});

test('utilityToDecls: px-2 py-1 → padding-left/right/top/bottom', () => {
  const d = utilityToDecls('px-2').decls.map((x) => `${x.prop}:${x.value}`);
  assert.deepEqual(d, ['padding-left:0.5rem', 'padding-right:0.5rem']);
  const y = utilityToDecls('py-1').decls.map((x) => `${x.prop}:${x.value}`);
  assert.deepEqual(y, ['padding-top:0.25rem', 'padding-bottom:0.25rem']);
});

test('utilityToDecls: -mt-2 → negative margin-top', () => {
  assert.deepEqual(utilityToDecls('-mt-2').decls, [{ prop: 'margin-top', value: '-0.5rem' }]);
});

test('utilityToDecls: text-red-500 → color', () => {
  assert.deepEqual(utilityToDecls('text-red-500').decls, [{ prop: 'color', value: '#ef4444' }]);
});

test('utilityToDecls: text-sm → font-size + line-height', () => {
  assert.deepEqual(utilityToDecls('text-sm').decls, [{ prop: 'font-size', value: '0.875rem' }, { prop: 'line-height', value: '1.25rem' }]);
});

test('utilityToDecls: bg-blue-600 and hover handled by variants', () => {
  assert.deepEqual(utilityToDecls('bg-blue-600').decls, [{ prop: 'background-color', value: '#2563eb' }]);
});

test('utilityToDecls: rounded-lg → border-radius 0.5rem', () => {
  assert.deepEqual(utilityToDecls('rounded-lg').decls, [{ prop: 'border-radius', value: '0.5rem' }]);
  assert.deepEqual(utilityToDecls('rounded').decls, [{ prop: 'border-radius', value: '0.25rem' }]);
});

test('utilityToDecls: flex helpers', () => {
  assert.deepEqual(utilityToDecls('flex').decls, [{ prop: 'display', value: 'flex' }]);
  assert.deepEqual(utilityToDecls('hidden').decls, [{ prop: 'display', value: 'none' }]);
  assert.deepEqual(utilityToDecls('items-center').decls, [{ prop: 'align-items', value: 'center' }]);
  assert.deepEqual(utilityToDecls('justify-between').decls, [{ prop: 'justify-content', value: 'space-between' }]);
  assert.deepEqual(utilityToDecls('flex-col').decls, [{ prop: 'flex-direction', value: 'column' }]);
});

test('utilityToDecls: arbitrary value p-[17px]', () => {
  assert.deepEqual(utilityToDecls('p-[17px]').decls, [{ prop: 'padding', value: '17px' }]);
});

test('utilityToDecls: arbitrary property [gap:14px]', () => {
  assert.deepEqual(utilityToDecls('[gap:14px]').decls, [{ prop: 'gap', value: '14px' }]);
});

test('utilityToDecls: w-1/2 → 50% and w-full → 100%', () => {
  assert.deepEqual(utilityToDecls('w-1/2').decls, [{ prop: 'width', value: '50%' }]);
  assert.deepEqual(utilityToDecls('w-full').decls, [{ prop: 'width', value: '100%' }]);
});

test('utilityToDecls: border + border-red-500', () => {
  const b = utilityToDecls('border').decls;
  assert.ok(b.some((d) => d.prop === 'border-top-width' && d.value === '1px'));
  assert.deepEqual(utilityToDecls('border-red-500').decls, [{ prop: 'border-color', value: '#ef4444' }]);
});

test('utilityToDecls: unknown token is flagged unknown', () => {
  assert.equal(utilityToDecls('my-custom-thing').unknown, true);
  assert.equal(utilityToDecls('btn').unknown, true);
});

test('utilityToDecls: space-y-4 adds a child selector', () => {
  const r = utilityToDecls('space-y-4');
  assert.equal(r.extraSelector, ' > :not([hidden]) ~ :not([hidden])');
  assert.deepEqual(r.decls, [{ prop: 'margin-top', value: '1rem' }]);
});

test('utilityToDecls: truncate and sr-only expand to multiple declarations', () => {
  assert.equal(utilityToDecls('truncate').decls.length, 3);
  assert.equal(utilityToDecls('sr-only').decls.length, 9);
});

test('tailwindToCss expands hover variant into an escaped selector', () => {
  const res = tailwindToCss('<button class="bg-blue-600 hover:bg-blue-700">Go</button>');
  assert.ok(res.css.includes('.bg-blue-600 { background-color: #2563eb; }'));
  assert.ok(res.css.includes('.hover\\:bg-blue-700:hover { background-color: #1d4ed8; }'));
  assert.equal(res.classes.length, 2);
});

test('tailwindToCss wraps responsive variants in @media', () => {
  const res = tailwindToCss('md:grid-cols-3 p-4');
  assert.ok(res.css.includes('@media (min-width: 768px)'));
  assert.ok(res.css.includes('grid-template-columns: repeat(3, minmax(0, 1fr));'));
  assert.ok(res.css.includes('.p-4 { padding: 1rem; }'));
});

test('tailwindToCss lists unknown classes untouched', () => {
  const res = tailwindToCss('p-4 my-btn');
  assert.deepEqual(res.unknown, ['my-btn']);
  assert.ok(res.css.includes('my-btn'));
});

test('tailwindToCss handles dark: variant as prefers-color-scheme', () => {
  const res = tailwindToCss('dark:bg-gray-900');
  assert.ok(res.css.includes('@media (prefers-color-scheme: dark)'));
});

test('extractClassTokens reads class and className attributes from HTML/JSX', () => {
  const tokens = extractClassTokens('<div class="p-4 text-sm">x</div><span className="font-bold text-red-500">y</span>');
  assert.deepEqual(tokens.sort(), ['font-bold', 'p-4', 'text-red-500', 'text-sm']);
});

test('extractClassTokens treats a plain string as a class list', () => {
  assert.deepEqual(extractClassTokens('p-4  rounded-lg\tbg-white'), ['p-4', 'rounded-lg', 'bg-white']);
});

test('tailwindToCss ignores template-literal fragments with ${}', () => {
  const tokens = extractClassTokens('<div class="p-4 ${active ? \'is-on\' : \'\'}">');
  assert.ok(!tokens.some((t) => t.includes('${')));
  assert.ok(tokens.includes('p-4'));
});

/* ------------------------------ license endpoint --------------------------- */

function mockRes() {
  return {
    statusCode: 0,
    headers: {},
    body: '',
    setHeader(k, v) {
      this.headers[String(k).toLowerCase()] = v;
    },
    end(b) {
      this.body = b ? String(b) : '';
    },
    json() {
      return JSON.parse(this.body);
    },
  };
}

const ENV_KEYS = ['GUMROAD_PRODUCT_ID', 'PRO_COOKIE_SECRET', 'PRO_TEST_KEY', 'PRO_LOCAL_VERIFY', 'VERCEL_ENV'];
function withEnv(vars, fn) {
  const saved = {};
  for (const k of ENV_KEYS) saved[k] = process.env[k];
  for (const k of ENV_KEYS) {
    if (vars[k] === undefined) delete process.env[k];
    else process.env[k] = vars[k];
  }
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      for (const k of ENV_KEYS) {
        if (saved[k] === undefined) delete process.env[k];
        else process.env[k] = saved[k];
      }
    });
}

const CONFIGURED = { GUMROAD_PRODUCT_ID: 'prod-1', PRO_COOKIE_SECRET: 'secret-32-bytes-long-enough-000', PRO_TEST_KEY: 'CX-TEST-KEY-2026', PRO_LOCAL_VERIFY: 'not_found' };

test('license: signProToken / readProToken roundtrip', () => {
  const token = api.signProToken({ email: 'a@b.c', purchaseId: 'p1' }, 1000, CONFIGURED);
  const state = api.readProToken(token, 1000 + 1000, CONFIGURED);
  assert.equal(state.pro, true);
  assert.equal(state.email, 'a@b.c');
});

test('license: tampered token is rejected', () => {
  const token = api.signProToken({ email: 'a@b.c', purchaseId: 'p1' }, 1000, CONFIGURED);
  const tampered = token.slice(0, -2) + (token.endsWith('aa') ? 'bb' : 'aa');
  assert.equal(api.readProToken(tampered, 2000, CONFIGURED).pro, false);
});

test('license: expired token is rejected', () => {
  const token = api.signProToken({ email: 'a@b.c', purchaseId: 'p1' }, 1000, CONFIGURED);
  const late = 1000 + (366 * 24 * 3600 + 10) * 1000;
  assert.equal(api.readProToken(token, late, CONFIGURED).pro, false);
});

test('license: fail closed — unconfigured env rejects tokens and POST', async () => {
  await withEnv({}, async () => {
    assert.equal(api.isConfigured(), false);
    assert.equal(api.readProToken('anything', Date.now(), {}).pro, false);
    const res = mockRes();
    await api({ method: 'POST', headers: {}, body: { key: 'CX-TEST-KEY-2026' } }, res);
    assert.equal(res.statusCode, 422);
    assert.equal(res.json().error, 'not_configured');
  });
});

test('license: missing secret is also not configured (no partial config)', async () => {
  await withEnv({ GUMROAD_PRODUCT_ID: 'prod-1' }, async () => {
    assert.equal(api.isConfigured(), false);
  });
});

test('license: GET without cookie → pro false', async () => {
  await withEnv(CONFIGURED, async () => {
    const res = mockRes();
    await api({ method: 'GET', headers: {} }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().pro, false);
    assert.equal(res.json().configured, true);
  });
});

test('license: POST empty key → 400 empty', async () => {
  await withEnv(CONFIGURED, async () => {
    const res = mockRes();
    await api({ method: 'POST', headers: {}, body: { key: '   ' } }, res);
    assert.equal(res.statusCode, 400);
    assert.equal(res.json().error, 'empty');
  });
});

test('license: POST wrong key (local verify) → 422 not_found', async () => {
  await withEnv(CONFIGURED, async () => {
    const res = mockRes();
    await api({ method: 'POST', headers: { 'accept-language': 'ko-KR' }, body: { key: 'WRONG-KEY' } }, res);
    assert.equal(res.statusCode, 422);
    assert.equal(res.json().error, 'not_found');
    assert.ok(res.json().message.includes('라이선스'));
  });
});

test('license: POST test key → 200, http-only cookie, then GET reads it back', async () => {
  await withEnv(CONFIGURED, async () => {
    const res = mockRes();
    await api({ method: 'POST', headers: {}, body: { key: 'CX-TEST-KEY-2026' } }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().pro, true);
    const cookie = res.headers['set-cookie'];
    assert.ok(cookie.includes('cx_pro='));
    assert.ok(cookie.includes('HttpOnly'));
    assert.ok(cookie.includes('SameSite=Lax'));
    assert.ok(!cookie.includes('CX-TEST-KEY-2026'), 'the license key must never be stored in the cookie');
    const value = cookie.split(';')[0];
    const getRes = mockRes();
    await api({ method: 'GET', headers: { cookie: value } }, getRes);
    assert.equal(getRes.json().pro, true);
    assert.equal(getRes.json().email, 'test@cssxray.local');
  });
});

test('license: test key is refused in a Vercel production deployment', async () => {
  await withEnv({ ...CONFIGURED, VERCEL_ENV: 'production', PRO_LOCAL_VERIFY: '' }, async () => {
    const res = mockRes();
    await api({ method: 'POST', headers: {}, body: { key: 'CX-TEST-KEY-2026' } }, res);
    assert.equal(res.statusCode, 422);
  });
});

test('license: DELETE clears the cookie', async () => {
  await withEnv(CONFIGURED, async () => {
    const res = mockRes();
    await api({ method: 'DELETE', headers: {} }, res);
    assert.equal(res.statusCode, 200);
    assert.ok(res.headers['set-cookie'].includes('Max-Age=0'));
  });
});

test('license: unsupported method → 405 with Allow', async () => {
  await withEnv(CONFIGURED, async () => {
    const res = mockRes();
    await api({ method: 'PUT', headers: {} }, res);
    assert.equal(res.statusCode, 405);
    assert.ok(res.headers.allow.includes('POST'));
  });
});

test('license: overlong key → 422 without calling Gumroad', async () => {
  await withEnv(CONFIGURED, async () => {
    const res = mockRes();
    await api({ method: 'POST', headers: {}, body: { key: 'x'.repeat(api.MAX_KEY_LENGTH + 1) } }, res);
    assert.equal(res.statusCode, 422);
    assert.equal(res.json().error, 'not_found');
  });
});

test('verifyLicense: Gumroad success maps purchase fields', async () => {
  const fakeFetch = async () => ({ ok: true, status: 200, json: async () => ({ success: true, purchase: { email: 'buyer@example.com', id: 'pur-1' } }) });
  const v = await api.verifyLicense({ licenseKey: 'KEY', productId: 'prod-1', fetchImpl: fakeFetch });
  assert.deepEqual(v, { valid: true, email: 'buyer@example.com', purchaseId: 'pur-1' });
});

test('verifyLicense: refunded purchase is rejected with reason refunded', async () => {
  const fakeFetch = async () => ({ ok: true, status: 200, json: async () => ({ success: true, purchase: { email: 'x@y.z', id: 'p', refunded: true } }) });
  const v = await api.verifyLicense({ licenseKey: 'KEY', productId: 'prod-1', fetchImpl: fakeFetch });
  assert.equal(v.valid, false);
  assert.equal(v.reason, 'refunded');
});

test('verifyLicense: chargebacked purchase is rejected', async () => {
  const fakeFetch = async () => ({ ok: true, status: 200, json: async () => ({ success: true, purchase: { chargebacked: true } }) });
  const v = await api.verifyLicense({ licenseKey: 'KEY', productId: 'prod-1', fetchImpl: fakeFetch });
  assert.equal(v.reason, 'chargebacked');
});

test('verifyLicense: network failure fails closed with reason failed', async () => {
  const fakeFetch = async () => {
    throw new Error('network down');
  };
  const v = await api.verifyLicense({ licenseKey: 'KEY', productId: 'prod-1', fetchImpl: fakeFetch });
  assert.equal(v.valid, false);
  assert.equal(v.reason, 'failed');
});

test('verifyLicense: uses increment_uses_count=false and the verify endpoint', async () => {
  let seen = null;
  const fakeFetch = async (url, opts) => {
    seen = { url, opts };
    return { ok: true, status: 200, json: async () => ({ success: true, purchase: { email: 'e', id: 'i' } }) };
  };
  await api.verifyLicense({ licenseKey: ' KEY ', productId: 'prod-1', fetchImpl: fakeFetch });
  assert.ok(seen.url.includes('/v2/licenses/verify'));
  assert.ok(seen.opts.body.includes('increment_uses_count=false'));
  assert.ok(seen.opts.body.includes('license_key=KEY'));
});

test('verifyLicense: 500 from Gumroad maps to failed', async () => {
  const fakeFetch = async () => ({ ok: false, status: 503, json: async () => ({ success: false, message: 'oops' }) });
  const v = await api.verifyLicense({ licenseKey: 'KEY', productId: 'prod-1', fetchImpl: fakeFetch });
  assert.equal(v.reason, 'failed');
});

/* --------------------------------- CLI helpers ------------------------------ */

test('CLI: parseGateSpec parses metric:max', () => {
  assert.deepEqual(parseGateSpec('unused-percent:50'), { metric: 'unused-percent', max: 50 });
  assert.deepEqual(parseGateSpec('unused-rules:10'), { metric: 'unused-rules', max: 10 });
});

test('CLI: parseGateSpec rejects malformed specs', () => {
  assert.throws(() => parseGateSpec('unused-percent'), /Bad --fail-on/);
  assert.throws(() => parseGateSpec('nope:1'), /Unknown --fail-on metric/);
});

test('CLI: evaluateGate passes when below thresholds and fails when above', () => {
  const res = analyze('.a{color:red}.b{color:blue}', { classes: { a: 1 }, matched: { '.a': 1, '.b': 0 }, hasDomEvidence: true });
  const ok = evaluateGate([{ metric: 'unused-percent', max: 90 }], res);
  assert.equal(ok.passed, true);
  const bad = evaluateGate([{ metric: 'unused-rules', max: 0 }], res);
  assert.equal(bad.passed, false);
  assert.equal(bad.failures.length, 1);
  assert.ok(bad.failures[0].includes('unused-rules 1 > 0'));
});

test('CLI: buildSarif emits a valid SARIF 2.1.0 document with one result per unused selector', () => {
  const sheets = [{ name: 'style.css', css: '.a{color:red}\n.old{color:blue}\n.older{color:green}' }];
  const res = analyze(sheets, { classes: { a: 1 }, matched: { '.a': 1, '.old': 0, '.older': 0 }, hasDomEvidence: true });
  const sarif = buildSarif(res, sheets);
  assert.equal(sarif.version, '2.1.0');
  assert.equal(sarif.runs[0].tool.driver.name, 'CSS X-Ray');
  assert.equal(sarif.runs[0].results.length, 2);
  const r = sarif.runs[0].results[0];
  assert.equal(r.ruleId, 'cssxray/verified-unused');
  assert.equal(r.locations[0].physicalLocation.artifactLocation.uri, 'style.css');
  assert.equal(typeof r.locations[0].physicalLocation.region.startLine, 'number');
});

test('CLI: verifyCliLicense fails closed without a key / product id', async () => {
  assert.equal((await verifyCliLicense('', {}, async () => ({ ok: true, json: async () => ({}) }))).reason, 'not_found');
  assert.equal((await verifyCliLicense('SOMEKEY', {}, async () => ({ ok: true, json: async () => ({}) }))).reason, 'not_configured');
});

test('CLI: verifyCliLicense accepts the local test key only with the test switch', async () => {
  const ok = await verifyCliLicense('CX-TEST-123', { CSSXRAY_LOCAL_LICENSE_OK: '1' }, async () => {
    throw new Error('no network');
  });
  assert.equal(ok.valid, true);
  const no = await verifyCliLicense('CX-TEST-123', {}, async () => {
    throw new Error('no network');
  });
  assert.equal(no.valid, false);
});

test('CLI: verifyCliLicense maps Gumroad answers (ok / refunded / failed)', async () => {
  const env = { CSSXRAY_GUMROAD_PRODUCT_ID: 'cssxray-pro' };
  const v1 = await verifyCliLicense('K', env, async () => ({ ok: true, json: async () => ({ success: true, purchase: { email: 'x@y.z', id: 'i' } }) }));
  assert.equal(v1.valid, true);
  const v2 = await verifyCliLicense('K', env, async () => ({ ok: true, json: async () => ({ success: true, purchase: { refunded: true } }) }));
  assert.equal(v2.reason, 'refunded');
  const v3 = await verifyCliLicense('K', env, async () => {
    throw new Error('down');
  });
  assert.equal(v3.reason, 'failed');
});

test('CLI: VERSION matches package.json', () => {
  const pkg = createRequire(import.meta.url)(path.join(ROOT, 'package.json'));
  assert.equal(VERSION, pkg.version);
});

test('Cleaned CSS + Tailwind bridge work together on the sample', async () => {
  const fs = await import('node:fs');
  const sampleObs = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/web/sample-observation.json'), 'utf8'));
  const { SAMPLE_PAGES } = await import('../src/web/sample.mjs');
  const res = analyze([{ name: 'sample.css', css: SAMPLE_PAGES.en.css }], sampleObs.en);
  const cleaned = buildCleanedCss(SAMPLE_PAGES.en.css, res);
  const tw = cssToTailwind(cleaned);
  assert.ok(tw.items.length > 30);
  assert.ok(tw.text.includes('flex'));
  assert.ok(tw.items.some((i) => i.classes.includes('bg-blue-600') || i.classes.some((c) => c.startsWith('bg-'))));
});
