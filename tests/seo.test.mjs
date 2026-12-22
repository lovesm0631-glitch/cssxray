// CSS X-Ray — static site / SEO / packaging checks against the built dist/.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const DIST = path.join(ROOT, 'dist');
const DOMAIN = 'https://cssxray.vercel.app';

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

const files = walk(DIST);
const pages = files
  .filter((f) => f.endsWith('index.html') || path.basename(f) === '404.html')
  .map((f) => {
    const rel = path.relative(DIST, f).replace(/\\/g, '/');
    let route = '/' + rel.replace(/index\.html$/, '').replace(/\/$/, '');
    if (route === '/404.html') route = '/404';
    return { file: f, route, html: fs.readFileSync(f, 'utf8') };
  });

const ROUTES = ['/', '/ko', '/pro', '/ko/pro', '/privacy', '/ko/privacy', '/guides', '/ko/guides'];

test('all required routes were built', () => {
  for (const r of ROUTES) assert.ok(pages.some((p) => p.route === r), `missing route ${r}`);
});

test('every page declares <html lang> en or ko', () => {
  for (const p of pages) {
    assert.match(p.html, /<html lang="(en|ko)">/, p.route);
  }
});

test('every page has a title between 20 and 75 characters', () => {
  for (const p of pages) {
    const m = p.html.match(/<title>([^<]*)<\/title>/);
    assert.ok(m, `title missing: ${p.route}`);
    const text = m[1].replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
    assert.ok(text.length >= 20 && text.length <= 75, `${p.route}: title length ${text.length} ("${text}")`);
  }
});

test('every page has a meta description between 60 and 170 characters', () => {
  for (const p of pages) {
    const m = p.html.match(/<meta name="description" content="([^"]*)">/);
    assert.ok(m, `description missing: ${p.route}`);
    assert.ok(m[1].length >= 60 && m[1].length <= 170, `${p.route}: description length ${m[1].length}`);
  }
});

test('every indexable page has a canonical URL and hreflang alternates', () => {
  for (const p of pages) {
    if (p.route === '/404') continue;
    assert.ok(p.html.includes(`<link rel="canonical" href="${DOMAIN}${p.route}">`), `canonical ${p.route}`);
    assert.ok(p.html.includes('hreflang="en"'), `hreflang en ${p.route}`);
    assert.ok(p.html.includes('hreflang="ko"'), `hreflang ko ${p.route}`);
    assert.ok(p.html.includes('hreflang="x-default"'), `hreflang x-default ${p.route}`);
  }
});

test('every page has Open Graph + Twitter Card meta', () => {
  for (const p of pages) {
    for (const prop of ['og:type', 'og:title', 'og:description', 'og:url', 'og:image', 'og:locale']) {
      assert.ok(p.html.includes(`property="${prop}"`), `${p.route}: missing ${prop}`);
    }
    assert.ok(p.html.includes('name="twitter:card"'), p.route);
  }
});

test('Korean pages use the Korean OG image and English pages the English one', () => {
  for (const p of pages) {
    if (p.route === '/404') continue;
    const isKo = p.html.includes('<html lang="ko">');
    const m = p.html.match(/property="og:image" content="([^"]+)"/);
    assert.ok(m, p.route);
    const want = isKo ? '/og.png' : '/og-en.png';
    assert.ok(m[1].endsWith(want), `${p.route}: og:image ${m[1]} should end with ${want}`);
  }
});

test('application pages carry JSON-LD (SoftwareApplication + FAQPage)', () => {
  for (const p of pages.filter((x) => x.route === '/' || x.route === '/ko')) {
    const blocks = [...p.html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
    assert.ok(blocks.some((b) => b['@type'] === 'SoftwareApplication'), p.route);
    assert.ok(blocks.some((b) => b['@type'] === 'FAQPage'), p.route);
    const app = blocks.find((b) => b['@type'] === 'SoftwareApplication');
    assert.equal(app.name, 'CSS X-Ray');
    assert.ok(app.offers.some((o) => o.price === '0'));
    assert.ok(app.offers.some((o) => o.price === '9'));
  }
});

test('pro pages carry a Product offer at $9 pointing at Gumroad', () => {
  for (const p of pages.filter((x) => x.route === '/pro' || x.route === '/ko/pro')) {
    const blocks = [...p.html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
    const prod = blocks.find((b) => b['@type'] === 'Product');
    assert.ok(prod, p.route);
    assert.equal(prod.offers.price, '9');
    assert.ok(prod.offers.url.includes('gumroad.com'));
  }
});

test('every indexable page has exactly one <h1>', () => {
  for (const p of pages) {
    if (p.route === '/404') continue;
    const count = (p.html.match(/<h1[\s>]/g) || []).length;
    assert.equal(count, 1, `${p.route}: ${count} h1`);
  }
});

test('404 page is noindex and not in the sitemap', () => {
  const nf = pages.find((p) => p.route === '/404');
  assert.ok(nf && nf.html.includes('name="robots" content="noindex"'));
  const sitemap = fs.readFileSync(path.join(DIST, 'sitemap.xml'), 'utf8');
  assert.ok(!sitemap.includes('/404'));
});

test('pages do not load third-party scripts, styles or images', () => {
  for (const p of pages) {
    const srcRefs = [...p.html.matchAll(/<(?:script|img|iframe|source)[^>]+(?:src|srcset)="(https?:\/\/[^"]+)"/g)].map((m) => m[1]);
    const cssRefs = [...p.html.matchAll(/<link[^>]+rel="stylesheet"[^>]+href="(https?:\/\/[^"]+)"/g)].map((m) => m[1]);
    const ext = [...srcRefs, ...cssRefs].filter((u) => !u.includes('gumroad.com') && !u.includes('github.com') && !u.includes('npmjs.com'));
    assert.deepEqual(ext, [], `${p.route} references external assets: ${ext.join(', ')}`);
  }
});

test('all local asset references in pages resolve to built files', () => {
  for (const p of pages) {
    const refs = [...p.html.matchAll(/(?:src|href)="(\/[^"#?]*)(?:\?[^"]*)?"/g)].map((m) => m[1]);
    for (const ref of refs) {
      if (ref === '/' || ref === '/ko' || ref === '/pro' || ref === '/privacy' || ref === '/guides' || ref.startsWith('/ko/') || ref.startsWith('/guides/')) continue;
      const clean = ref.replace(/^\//, '');
      const candidates = [path.join(DIST, clean), path.join(DIST, clean, 'index.html'), path.join(DIST, `${clean}.html`)];
      assert.ok(candidates.some((c) => fs.existsSync(c)), `${p.route}: asset not found ${ref}`);
    }
  }
});

test('hashed asset URLs exist (app.js, pro.js, styles.css)', () => {
  const home = pages.find((p) => p.route === '/');
  const assets = [...home.html.matchAll(/\/assets\/([a-z.-]+)\?v=([a-f0-9]+)/g)].map((m) => ({ name: m[1], v: m[2] }));
  assert.ok(assets.some((a) => a.name === 'app.js'));
  assert.ok(assets.some((a) => a.name === 'styles.css'));
  for (const a of assets) assert.ok(fs.existsSync(path.join(DIST, 'assets', a.name)), a.name);
});

test('the app bundle contains no external fetch and no analytics hooks', () => {
  const app = fs.readFileSync(path.join(DIST, 'assets/app.js'), 'utf8');
  assert.ok(!app.includes('google-analytics'));
  assert.ok(!app.includes('vercel/insights'));
  assert.ok(!app.includes('googletagmanager'));
});

test('the built API function exists and is fail-closed', () => {
  const apiFile = path.join(DIST, 'api/verify-license.js');
  assert.ok(fs.existsSync(apiFile));
  const src = fs.readFileSync(apiFile, 'utf8');
  assert.ok(src.includes('not_configured'));
  assert.ok(src.includes('cx_pro'));
  assert.ok(src.includes("require('node:crypto')"));
});

test('sitemap lists every indexable route with alternates', () => {
  const sitemap = fs.readFileSync(path.join(DIST, 'sitemap.xml'), 'utf8');
  const indexable = pages.filter((p) => p.route !== '/404').map((p) => p.route);
  const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  assert.equal(locs.length, indexable.length);
  for (const r of indexable) assert.ok(locs.includes(DOMAIN + r), `sitemap missing ${r}`);
  assert.ok(sitemap.includes('hreflang="ko"'));
});

test('robots.txt points at the sitemap', () => {
  const robots = fs.readFileSync(path.join(DIST, 'robots.txt'), 'utf8');
  assert.ok(robots.includes(`Sitemap: ${DOMAIN}/sitemap.xml`));
});

test('vercel.json carries cache, no-store for API and security headers', () => {
  const vj = JSON.parse(fs.readFileSync(path.join(DIST, 'vercel.json'), 'utf8'));
  const headerNames = vj.headers.flatMap((h) => h.headers.map((x) => x.key));
  for (const key of ['X-Content-Type-Options', 'Referrer-Policy', 'X-Frame-Options', 'Permissions-Policy']) {
    assert.ok(headerNames.includes(key), `missing header ${key}`);
  }
  assert.equal(vj.cleanUrls, true);
});

test('OG images are 1200×630 PNGs and favicons exist', () => {
  for (const name of ['og.png', 'og-en.png']) {
    const buf = fs.readFileSync(path.join(DIST, name));
    assert.equal(buf.readUInt32BE(16), 1200, `${name} width`);
    assert.equal(buf.readUInt32BE(20), 630, `${name} height`);
  }
  assert.ok(fs.existsSync(path.join(DIST, 'favicon.svg')));
  assert.ok(fs.existsSync(path.join(DIST, 'favicon.ico')));
});

test('guide pages render localized content and links back to the app', () => {
  const en = pages.find((p) => p.route === '/guides/remove-unused-css-safely');
  const ko = pages.find((p) => p.route === '/ko/guides/remove-unused-css-safely');
  assert.ok(en && en.html.includes('How to remove unused CSS safely'));
  assert.ok(ko && ko.html.includes('미사용 CSS를 지우는 법'));
  assert.ok(ko.html.includes('href="/ko"'));
});

test('KR/EN application pages include the positioning statement (not for new Tailwind v4 projects)', () => {
  const en = pages.find((p) => p.route === '/');
  const ko = pages.find((p) => p.route === '/ko');
  assert.ok(en.html.includes('Not for brand-new Tailwind v4 projects'));
  assert.ok(ko.html.includes('새 Tailwind v4 프로젝트에는 필요 없어요'));
  assert.ok(en.html.includes('id="positionNote"'));
});

test('hero proof numbers in HTML match the built sample result', () => {
  const home = pages.find((p) => p.route === '/');
  const m = home.html.match(/id="heroProof"[^>]*data-proof-unused="(\d+)"[^>]*data-proof-review="(\d+)"[^>]*data-proof-used="(\d+)"[^>]*data-proof-saved="([\d.]+)"/);
  assert.ok(m, 'hero proof attributes missing');
  assert.deepEqual(m.slice(1).map(Number), [28, 11, 54, 26.6]);
});

test('browser app HTML has no inline event handlers (CSP-friendly, scripts bundled)', () => {
  const home = pages.find((p) => p.route === '/');
  const body = home.html.split('<body')[1] || '';
  assert.ok(!/\son[a-z]+\s*=\s*"/i.test(body.replace(/<script[\s\S]*?<\/script>/g, '')));
});
