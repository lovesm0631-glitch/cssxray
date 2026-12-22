// Captures the observation for the built-in sample using the exact sandboxed-iframe setup the web app
// uses (iframe sandbox="allow-same-origin" + srcdoc + CSP, scripts blocked).
// Output: src/web/sample-observation.json  (used by build.mjs hero proof + unit tests)
//
// Run: node scripts/capture-sample-observation.mjs   (after `node scripts/build-lib.mjs`)
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import {
  collectStyleSelectors,
  buildProbes,
  runExplorer,
  mergeEvidence,
  emptyEvidence,
  parseCss,
  DEFAULT_VIEWPORTS,
} from '../lib/core/index.js';
import { SAMPLE_PAGES } from '../src/web/sample.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

function findChrome() {
  const cache = path.join(os.homedir(), '.cache/ms-playwright');
  try {
    for (const e of fs.readdirSync(cache)) {
      if (!/^chromium-\d+$/.test(e)) continue;
      for (const c of [
        path.join(cache, e, 'chrome-linux64/chrome'),
        path.join(cache, e, 'chrome-linux/chrome'),
      ]) {
        if (fs.existsSync(c)) return c;
      }
    }
  } catch {
    /* ignore */
  }
  for (const c of ['/usr/bin/chromium', '/usr/bin/google-chrome']) if (fs.existsSync(c)) return c;
  return null;
}

function atQueries(css) {
  const media = new Set();
  const supports = new Set();
  const root = parseCss(css);
  root.walkAtRules((at) => {
    const n = String(at.name || '').toLowerCase();
    const p = String(at.params || '').trim();
    if (!p) return;
    if (n === 'media') media.add(p);
    if (n === 'supports') supports.add(p);
  });
  return { media: Array.from(media), supports: Array.from(supports) };
}

const CSP =
  "default-src 'none'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:";

function srcdocFor(html, css) {
  // Must match previewClean() + srcdocFor() in src/web/main.ts exactly.
  const clean = String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<link\b[^>]*>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s(srcset)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, ' $1="data:,"')
    .replace(/\s(src|poster)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, (m, attr) => ` ${attr}="data:,"`)
    .replace(/,\s*(src|href)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '');
  const inject = `<meta http-equiv="Content-Security-Policy" content="${CSP}"><base href="about:srcdoc"><style data-cssxray="orig" id="cssxray-style">\n${css}\n</style>`;
  if (/<\/head>/i.test(clean)) return clean.replace(/<\/head>/i, `${inject}\n</head>`);
  if (/<html[^>]*>/i.test(clean)) return clean.replace(/<html[^>]*>/i, (m) => `${m}\n<head>${inject}</head>`);
  return `<!doctype html><html><head>${inject}</head><body>${clean}</body></html>`;
}

const browser = await chromium.launch({
  headless: true,
  executablePath: findChrome(),
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
});
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });

const out = {};
for (const lang of ['en', 'ko']) {
  const sample = SAMPLE_PAGES[lang];
  const selectors = collectStyleSelectors(sample.css, DEFAULT_VIEWPORTS);
  const probes = buildProbes(selectors);
  const q = atQueries(sample.css);
  let obs = emptyEvidence(DEFAULT_VIEWPORTS.map((v) => v.id));
  for (const vp of DEFAULT_VIEWPORTS) {
    await page.setContent(
      `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0}iframe{border:0;display:block}</style></head><body><iframe id="f" sandbox="allow-same-origin" style="width:${vp.width}px;height:${vp.height}px"></iframe></body></html>`
    );
    await page.evaluate(
      ({ doc }) =>
        new Promise((resolve) => {
          const f = document.getElementById('f');
          f.addEventListener('load', () => resolve(true), { once: true });
          f.srcdoc = doc;
        }),
      { doc: srcdocFor(sample.html, sample.css) }
    );
    const ev = await page.evaluate(
      async ({ src, opts }) => {
        const run = (0, eval)('(' + src + ')');
        const f = document.getElementById('f');
        return await run(f.contentDocument, f.contentWindow, opts);
      },
      {
        src: runExplorer.toString(),
        opts: {
          viewportId: vp.id,
          mode: 'static',
          probes,
          mediaQueries: q.media,
          supportsQueries: q.supports,
          stateSweep: true,
          maxTriggers: 24,
          settleMs: 0,
        },
      }
    );
    obs = mergeEvidence(obs, ev);
  }
  obs.sourceText = sample.html;
  obs.pages = 1;
  obs.scriptsBlocked = true;
  obs.stateSweep = true;
  obs.hasDomEvidence = true;
  out[lang] = obs;
  console.log(lang, 'matched keys', Object.keys(obs.matched).length, 'clicks', obs.clicks, 'focuses', obs.focuses, 'viewports', obs.viewports.join(','));
}
await browser.close();

const dest = path.join(ROOT, 'src/web/sample-observation.json');
fs.writeFileSync(dest, JSON.stringify(out, null, 1) + '\n');
console.log('wrote', dest, (fs.statSync(dest).size / 1024).toFixed(1) + 'KB');
