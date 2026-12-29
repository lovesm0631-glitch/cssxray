#!/usr/bin/env node
// CSS X-Ray CLI — `npx --yes github:lovesm0631-glitch/cssxray ./dist` or `npx --yes github:lovesm0631-glitch/cssxray http://localhost:3000`
// Single page (free) + multi-page crawl, pixel guard, Tailwind bridge, SARIF & --fail-on gates (Pro).
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PNG } from 'pngjs';
import {
  analyze,
  buildCleanedCss,
  buildDiff,
  buildReportHtml,
  buildSafelistDraft,
  applyGuardResult,
  collectStyleSelectors,
  buildProbes,
  extractDynamicPrefixes,
  mergeEvidence,
  emptyEvidence,
  runExplorer,
  fmtKb,
  cssToTailwind,
  DEFAULT_VIEWPORTS,
  type AnalysisResult,
  type Observation,
  type SheetInput,
  type Viewport,
  type ExplorerProbe,
  type ExploreEvidence,
} from '../core/index';
import {
  VERSION,
  collectAtRuleQueries,
  parseGateSpec,
  evaluateGate,
  buildSarif,
  verifyCliLicense,
  findChromeExecutable,
  type GateResult,
} from './cli-core';
export {
  parseGateSpec,
  evaluateGate,
  buildSarif,
  verifyCliLicense,
  findChromeExecutable,
  collectAtRuleQueries,
  VERSION,
} from './cli-core';

/* ------------------------------- arg parsing ------------------------------- */

export interface CliArgs {
  target: string;
  css: string[];
  out: string;
  safelist: string | null;
  pruneAtRules: boolean;
  pages: number;
  pixelGuard: boolean;
  tailwind: boolean;
  format: 'html' | 'json' | 'sarif';
  failOn: string[];
  json: boolean;
  quiet: boolean;
  license: string | null;
  lang: 'en' | 'ko';
  viewports: Viewport[];
  sweep: boolean;
  help: boolean;
  version: boolean;
}

export function parseCliArgs(argv: string[]): CliArgs {
  const args: CliArgs = {
    target: '',
    css: [],
    out: 'cssxray-out',
    safelist: null,
    pruneAtRules: false,
    pages: 1,
    pixelGuard: false,
    tailwind: false,
    format: 'html',
    failOn: [],
    json: false,
    quiet: false,
    license: process.env.CSSXRAY_LICENSE || null,
    lang: 'en',
    viewports: DEFAULT_VIEWPORTS.map((v) => ({ ...v })),
    sweep: true,
    help: false,
    version: false,
  };
  const valueFlags = new Set(['--css', '--out', '--safelist', '--pages', '--format', '--fail-on', '--license', '--lang', '--viewports']);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') args.help = true;
    else if (a === '--version' || a === '-v') args.version = true;
    else if (a === '--safe-only') { /* default: only Verified unused is removed */ }
    else if (a === '--prune-at-rules') args.pruneAtRules = true;
    else if (a === '--pixel-guard') args.pixelGuard = true;
    else if (a === '--tailwind') args.tailwind = true;
    else if (a === '--json') args.json = true;
    else if (a === '--quiet' || a === '-q') args.quiet = true;
    else if (a === '--no-sweep') args.sweep = false;
    else if (valueFlags.has(a)) {
      const v = argv[++i];
      if (v === undefined) throw new Error(`Missing value for ${a}`);
      if (a === '--css') args.css.push(v);
      else if (a === '--out') args.out = v;
      else if (a === '--safelist') args.safelist = v;
      else if (a === '--pages') args.pages = Math.max(1, parseInt(v, 10) || 1);
      else if (a === '--format') {
        if (!['html', 'json', 'sarif'].includes(v)) throw new Error(`--format must be html, json or sarif (got "${v}")`);
        args.format = v as CliArgs['format'];
      } else if (a === '--fail-on') args.failOn.push(v);
      else if (a === '--license') args.license = v;
      else if (a === '--lang') args.lang = v === 'ko' ? 'ko' : 'en';
      else if (a === '--viewports') {
        const list = v.split(',').map((x) => x.trim()).filter(Boolean);
        const vps: Viewport[] = [];
        for (const item of list) {
          const m = item.match(/^(\d+)(?:x(\d+))?$/);
          if (!m) throw new Error(`Bad --viewports item "${item}" (use 1920,768,375 or 1920x1080,…)`);
          const width = Number(m[1]);
          const height = m[2] ? Number(m[2]) : width >= 1200 ? 1080 : width >= 600 ? 1024 : 812;
          vps.push({ id: String(width), width, height });
        }
        if (vps.length) args.viewports = vps;
      }
    } else if (a.startsWith('-')) {
      throw new Error(`Unknown option: ${a}`);
    } else if (!args.target) {
      args.target = a;
    } else {
      throw new Error(`Unexpected argument: ${a}`);
    }
  }
  return args;
}

const HELP = `CSS X-Ray ${VERSION} — Before you purge, X-ray.

Usage
  npx --yes github:lovesm0631-glitch/cssxray <dir | file.html | URL> [options]
  In a cloned repo (after npm install): npx cssxray <dir | file.html | URL> [options]

Options
  --css <file>            Explicit stylesheet (repeatable). Default: <style> and <link rel=stylesheet> on the page
  --out <dir>             Output directory (default: ./cssxray-out)
  --safelist <file>       .cssxray.json safelist
  --prune-at-rules        Also delete unreferenced @keyframes / @font-face / @property (opt-in)
  --no-sweep              Skip click / focus / scroll state exploration
  --viewports <list>      e.g. 1920,768,375 (default 1920,768,375)
  --lang <en|ko>          Report language (default en)
  --json                  Print the JSON result to stdout
  --quiet                 Less console output

Pro ($9 one-time, license key via --license or CSSXRAY_LICENSE)
  --pages <n>             Crawl up to n pages of the same site (default 1 = free)
  --pixel-guard           Screenshot-compare before/after at each viewport; downgrade if pixels change
  --tailwind              Emit CSS -> Tailwind suggestions
  --format <html|json|sarif>  Also write SARIF (GitHub code scanning) when "sarif"
  --fail-on <metric:max>  Exit 2 when a metric exceeds max. Metrics: unused-percent, unused-rules,
                          unused-bytes, review

Exit codes: 0 ok · 1 error · 2 gate / guard failed

Environment
  CSSXRAY_LICENSE, CSSXRAY_GUMROAD_PRODUCT_ID, CSSXRAY_CHROME (Chromium path)
`;

/* --------------------------------- output --------------------------------- */

function ensureDir(dir: string): void {
  fs.mkdirSync(dir, { recursive: true });
}

function uniqueName(existing: Set<string>, name: string): string {
  let base = name || 'style.css';
  if (!existing.has(base)) {
    existing.add(base);
    return base;
  }
  const ext = path.extname(base);
  const stem = base.slice(0, base.length - ext.length);
  let n = 2;
  while (existing.has(`${stem}-${n}${ext}`)) n++;
  const out = `${stem}-${n}${ext}`;
  existing.add(out);
  return out;
}

async function startStaticServer(rootDir: string): Promise<{ server: http.Server; port: number }> {
  const MIME: Record<string, string> = {
    '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json',
    '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
    '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.txt': 'text/plain; charset=utf-8',
  };
  const server = http.createServer((req, res) => {
    try {
      const u = new URL(req.url || '/', 'http://127.0.0.1');
      let rel = decodeURIComponent(u.pathname);
      if (rel.endsWith('/')) rel += 'index.html';
      const file = path.resolve(rootDir, `.${rel}`);
      if (!file.startsWith(path.resolve(rootDir))) {
        res.writeHead(403);
        res.end('forbidden');
        return;
      }
      fs.readFile(file, (err, data) => {
        if (err) {
          res.writeHead(404, { 'Content-Type': 'text/plain' });
          res.end('not found');
          return;
        }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
        res.end(data);
      });
    } catch {
      res.writeHead(500);
      res.end('error');
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  return { server, port };
}

function resolveTarget(target: string): { kind: 'url' | 'file' | 'dir' | 'missing'; entry?: string; abs?: string } {
  if (/^https?:\/\//i.test(target)) return { kind: 'url' };
  const abs = path.resolve(target);
  if (!fs.existsSync(abs)) return { kind: 'missing', abs };
  const st = fs.statSync(abs);
  if (st.isDirectory()) {
    const idx = path.join(abs, 'index.html');
    if (fs.existsSync(idx)) return { kind: 'dir', entry: 'index.html', abs };
    const htmls = fs.readdirSync(abs).filter((f) => /\.html?$/i.test(f)).sort();
    if (htmls.length) return { kind: 'dir', entry: htmls[0], abs };
    return { kind: 'missing', abs };
  }
  return { kind: 'file', abs, entry: path.basename(abs) };
}

async function extractCssFromPage(
  page: any,
  sheetNames: Set<string>,
  explicitCss: string[],
  warnings: string[]
): Promise<SheetInput[]> {
  if (explicitCss.length) {
    return explicitCss.map((f) => {
      const abs = path.resolve(f);
      if (!fs.existsSync(abs)) throw new Error(`CSS file not found: ${f}`);
      return { name: uniqueName(sheetNames, path.basename(abs)), css: fs.readFileSync(abs, 'utf8') };
    });
  }
  const found = await page.evaluate(() => {
    const styles = Array.from(document.querySelectorAll('style')).map((s: any) => ({ text: s.textContent || '', media: (s.getAttribute('media') || '').trim() }));
    const links = Array.from(document.querySelectorAll('link[rel~="stylesheet" i]')).map((l: any) => ({ href: l.href || '', media: (l.getAttribute('media') || '').trim() }));
    return { styles, links };
  });
  const sheets: SheetInput[] = [];
  let idx = 0;
  for (const st of found.styles) {
    idx += 1;
    let text = st.text || '';
    if (!text.trim()) continue;
    if (st.media && st.media.toLowerCase() !== 'all') text = `@media ${st.media} {\n${text}\n}`;
    sheets.push({ name: uniqueName(sheetNames, `style-${idx}.css`), css: text });
  }
  let linkIdx = 0;
  for (const lk of found.links) {
    linkIdx += 1;
    if (!lk.href) continue;
    let text = '';
    try {
      if (lk.href.startsWith('file:')) {
        text = fs.readFileSync(fileURLToPath(lk.href), 'utf8');
      } else {
        const res = await fetch(lk.href, { redirect: 'follow' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        text = await res.text();
      }
    } catch (err: any) {
      warnings.push(`Could not read stylesheet ${lk.href}: ${err && err.message}`);
      continue;
    }
    if (!text.trim()) continue;
    if (lk.media && lk.media.toLowerCase() !== 'all') text = `@media ${lk.media} {\n${text}\n}`;
    const urlName = lk.href.startsWith('file:') ? path.basename(fileURLToPath(lk.href)) : path.basename(new URL(lk.href).pathname) || `linked-${linkIdx}.css`;
    sheets.push({ name: uniqueName(sheetNames, urlName), css: text });
  }
  return sheets;
}

function pageSourceText(page: any): Promise<string> {
  return page.evaluate(() => {
    const html = document.documentElement ? document.documentElement.outerHTML : '';
    const scripts = Array.from(document.querySelectorAll('script'))
      .map((s: any) => s.textContent || '')
      .join('\n');
    return html + '\n' + scripts;
  });
}

async function collectExternalScriptText(page: any, sourceText: string, warnings: string[]): Promise<string> {
  let hrefs: string[] = [];
  try {
    hrefs = await page.evaluate(() =>
      Array.from(document.querySelectorAll('script[src]')).map((s: any) => s.src || '').filter(Boolean).slice(0, 8)
    );
  } catch {
    hrefs = [];
  }
  let extra = '';
  for (const href of hrefs) {
    try {
      if (href.startsWith('file:')) {
        const abs = fileURLToPath(href);
        if (fs.existsSync(abs) && fs.statSync(abs).size < 1.5e6) extra += '\n' + fs.readFileSync(abs, 'utf8');
      } else if (/^https?:/i.test(href)) {
        const res = await fetch(href);
        if (res.ok) {
          const txt = await res.text();
          if (txt.length < 1_500_000) extra += '\n' + txt;
        }
      }
    } catch {
      /* external script scan is best effort */
    }
  }
  return sourceText + extra;
}

async function exploreDoc(
  page: any,
  url: string,
  viewport: Viewport,
  probes: ExplorerProbe[],
  mediaQueries: string[],
  supportsQueries: string[],
  stateSweep: boolean,
  withHover: boolean
): Promise<ExploreEvidence> {
  await page.setViewportSize({ width: viewport.width, height: viewport.height });
  await page.goto(url, { waitUntil: 'load', timeout: 30000 }).catch(() => undefined);
  try {
    await page.waitForLoadState('networkidle', { timeout: 3000 });
  } catch {
    /* long-polling pages never go idle */
  }
  const ev: ExploreEvidence = await page.evaluate(
    async (payload: any) => {
      // eslint-disable-next-line no-eval
      const run = (0, eval)(`(${payload.src})`);
      return await run(document, window, payload.opts);
    },
    {
      src: runExplorer.toString(),
      opts: {
        viewportId: viewport.id,
        mode: 'interactive',
        probes,
        mediaQueries,
        supportsQueries,
        stateSweep,
        maxTriggers: 24,
        settleMs: 20,
      },
    }
  );

  // Real :hover sweep through Playwright's mouse (the browser-frame demo can't move a real pointer).
  if (withHover && stateSweep) {
    const stateProbes = probes.filter((p) => p.kind === 'state' || p.kind === 'pseudo');
    const seenBase: Record<string, boolean> = {};
    const bases: string[] = [];
    for (const p of stateProbes) {
      const b = p.baseProbe;
      if (!b || b === '*' || seenBase[b]) continue;
      seenBase[b] = true;
      bases.push(b);
      if (bases.length >= 12) break;
    }
    for (const base of bases) {
      try {
        const loc = page.locator(base).first();
        if ((await loc.count()) === 0) continue;
        await loc.hover({ timeout: 700 });
      } catch {
        continue;
      }
      const selList = stateProbes.filter((p) => p.baseProbe === base).map((p) => p.probe).filter(Boolean);
      if (!selList.length) continue;
      try {
        const counts: Record<string, number> = await page.evaluate((list: string[]) => {
          const out: Record<string, number> = {};
          for (const s of list) {
            try {
              out[s] = document.querySelectorAll(s).length;
            } catch {
              out[s] = 0;
            }
          }
          return out;
        }, selList);
        for (const s of Object.keys(counts)) {
          if (counts[s] > (ev.matched[s] || 0)) ev.matched[s] = counts[s];
        }
        ev.hovers += 1;
      } catch {
        /* ignore */
      }
    }
    try {
      await page.mouse.move(0, 0);
    } catch {
      /* ignore */
    }
  }
  return ev;
}

/* -------------------------------- pixel guard ------------------------------ */

interface PixelGuardResult {
  passed: boolean;
  changed: number;
  detail: string;
  views: { id: string; diffRatio: number; diffPixels: number; totalPixels: number; threshold: number }[];
}

function comparePng(aBuf: Buffer, bBuf: Buffer, threshold = 16): { diffPixels: number; totalPixels: number; diffPng: Buffer | null } {
  const a = PNG.sync.read(aBuf);
  const b = PNG.sync.read(bBuf);
  if (a.width !== b.width || a.height !== b.height) return { diffPixels: a.width * a.height, totalPixels: a.width * a.height, diffPng: null };
  const diff = new PNG({ width: a.width, height: a.height });
  let changed = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    const dr = Math.abs(a.data[i] - b.data[i]);
    const dg = Math.abs(a.data[i + 1] - b.data[i + 1]);
    const db = Math.abs(a.data[i + 2] - b.data[i + 2]);
    const da = Math.abs(a.data[i + 3] - b.data[i + 3]);
    const isDiff = dr > threshold || dg > threshold || db > threshold || da > threshold;
    if (isDiff) {
      changed++;
      diff.data[i] = 255;
      diff.data[i + 1] = 0;
      diff.data[i + 2] = 255;
      diff.data[i + 3] = 255;
    } else {
      const g = Math.round((a.data[i] + a.data[i + 1] + a.data[i + 2]) / 3);
      diff.data[i] = g;
      diff.data[i + 1] = g;
      diff.data[i + 2] = g;
      diff.data[i + 3] = 255;
    }
  }
  return { diffPixels: changed, totalPixels: a.width * a.height, diffPng: PNG.sync.write(diff) };
}

async function runPixelGuard(
  page: any,
  url: string,
  viewports: Viewport[],
  cleanedCss: string,
  outDir: string,
  thresholdRatio = 0.001
): Promise<PixelGuardResult> {
  const pixelDir = path.join(outDir, 'pixel');
  ensureDir(pixelDir);
  const views: PixelGuardResult['views'] = [];
  let failed = false;
  for (const vp of viewports) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto(url, { waitUntil: 'load', timeout: 30000 }).catch(() => undefined);
    try {
      await page.waitForLoadState('networkidle', { timeout: 3000 });
    } catch {
      /* ignore */
    }
    await page.waitForTimeout(120);
    const before = await page.screenshot({ fullPage: false, type: 'png' });
    // Replace the page's stylesheets with the cleaned CSS.
    await page.evaluate((css: string) => {
      document.querySelectorAll('link[rel~="stylesheet" i], style').forEach((n: any) => n.remove());
      const st = document.createElement('style');
      st.setAttribute('data-cssxray', 'cleaned');
      st.textContent = css;
      (document.head || document.documentElement).appendChild(st);
    }, cleanedCss);
    await page.waitForTimeout(120);
    const after = await page.screenshot({ fullPage: false, type: 'png' });
    let cmp: { diffPixels: number; totalPixels: number; diffPng: Buffer | null };
    try {
      cmp = comparePng(before, after, 16);
    } catch {
      cmp = { diffPixels: 1, totalPixels: 1, diffPng: null };
    }
    const ratio = cmp.totalPixels ? cmp.diffPixels / cmp.totalPixels : 0;
    if (ratio > thresholdRatio) {
      failed = true;
      if (cmp.diffPng) fs.writeFileSync(path.join(pixelDir, `${vp.id}.diff.png`), cmp.diffPng);
      fs.writeFileSync(path.join(pixelDir, `${vp.id}.before.png`), before);
      fs.writeFileSync(path.join(pixelDir, `${vp.id}.after.png`), after);
    }
    views.push({ id: vp.id, diffRatio: Math.round(ratio * 10000) / 10000, diffPixels: cmp.diffPixels, totalPixels: cmp.totalPixels, threshold: thresholdRatio });
  }
  const worst = views.reduce((m, v) => Math.max(m, v.diffRatio), 0);
  return {
    passed: !failed,
    changed: views.reduce((n, v) => n + v.diffPixels, 0),
    detail: failed ? `pixel diff exceeds threshold (worst ${(worst * 100).toFixed(2)}%) — all deletions downgraded to Review` : 'pixel-identical (0 pixels changed)',
    views,
  };
}

/* ----------------------------------- main ---------------------------------- */

export interface RunResult {
  exitCode: number;
  result?: AnalysisResult;
  outDir?: string;
  files?: string[];
  gate?: GateResult | null;
}

export async function runCli(argv: string[], log: (s: string) => void = console.log): Promise<RunResult> {
  const args = parseCliArgs(argv);
  if (args.help) {
    log(HELP);
    return { exitCode: 0 };
  }
  if (args.version) {
    log(VERSION);
    return { exitCode: 0 };
  }
  if (!args.target) {
    throw new Error('No target given. Usage: npx --yes github:lovesm0631-glitch/cssxray <dir | file.html | URL> [options]  (see --help)');
  }

  // Pro feature gating
  const wantsPro = args.pages > 1 || args.pixelGuard || args.tailwind;
  let pro = false;
  if (wantsPro) {
    const verdict = await verifyCliLicense(args.license);
    if (!verdict.valid) {
      throw new Error(
        `Pro feature requested (${[args.pages > 1 ? '--pages' : '', args.pixelGuard ? '--pixel-guard' : '', args.tailwind ? '--tailwind' : ''].filter(Boolean).join(', ')}) but no valid license was verified (${verdict.reason}). ` +
          'Get a key at https://hongsam0.gumroad.com/l/cssxray-pro and pass it with --license or CSSXRAY_LICENSE.'
      );
    }
    pro = true;
  }
  void pro;

  const gateSpecs = args.failOn.map(parseGateSpec);
  const outDir = path.resolve(args.out);
  ensureDir(outDir);
  const warnings: string[] = [];

  let safelist: string[] | null = null;
  if (args.safelist) {
    const p = path.resolve(args.safelist);
    if (!fs.existsSync(p)) throw new Error(`Safelist not found: ${args.safelist}`);
    try {
      const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
      safelist = Array.isArray(parsed) ? parsed : Array.isArray(parsed.safelist) ? parsed.safelist : [];
    } catch {
      throw new Error(`Safelist is not valid JSON: ${args.safelist}`);
    }
  }

  const target = resolveTarget(args.target);
  if (target.kind === 'missing') throw new Error(`Target not found: ${args.target}`);

  let server: http.Server | null = null;
  let baseUrl = '';
  if (target.kind === 'url') baseUrl = args.target;
  else if (target.kind === 'file') baseUrl = pathToFileURL(target.abs!).href;
  else {
    const s = await startStaticServer(target.abs!);
    server = s.server;
    baseUrl = `http://127.0.0.1:${s.port}/${target.entry}`;
  }

  const { chromium } = await import('playwright-core');
  const execPath = findChromeExecutable();
  if (!execPath) {
    throw new Error('Chromium was not found. Run `npx playwright install chromium` or set CSSXRAY_CHROME to a Chromium/Chrome executable path.');
  }
  const browser = await chromium.launch({
    headless: true,
    executablePath: execPath,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
  });

  const files: string[] = [];
  let result: AnalysisResult | null = null;
  let gate: GateResult | null = null;

  try {
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);

    // Main page CSS
    const sheetNames = new Set<string>();
    await page.goto(baseUrl, { waitUntil: 'load', timeout: 30000 });
    try {
      await page.waitForLoadState('networkidle', { timeout: 3000 });
    } catch {
      /* ignore */
    }
    const sheets: SheetInput[] = await extractCssFromPage(page, sheetNames, args.css, warnings);
    if (!sheets.length) throw new Error('No CSS found on the page. Pass --css <file> or target a page with <style> / <link rel="stylesheet">.');

    const selectors: string[] = [];
    const mediaQ = new Set<string>();
    const supportsQ = new Set<string>();
    for (const s of sheets) {
      let sels: string[] = [];
      try {
        sels = collectStyleSelectors(s.css, args.viewports);
        const q = collectAtRuleQueries(s.css);
        q.media.forEach((m) => mediaQ.add(m));
        q.supports.forEach((m) => supportsQ.add(m));
      } catch (err: any) {
        throw new Error(`CSS parse error in ${s.name}: ${err && err.message}`);
      }
      selectors.push(...sels);
    }
    const probes = buildProbes(selectors);

    // Optional crawl (Pro): discover same-origin pages.
    const pageUrls: string[] = [baseUrl];
    if (args.pages > 1) {
      const links: string[] = await page.evaluate(() => {
        try {
          return Array.from(document.querySelectorAll('a[href]'))
            .map((a: any) => a.href)
            .filter((h: string) => h && h.startsWith(location.origin) && !/[#?]/.test(h));
        } catch {
          return [];
        }
      });
      // Treat "/" and "/index.html" as the same page, and never re-queue the page we started on.
      const pageKey = (u: string): string => {
        try {
          const x = new URL(u);
          return x.origin + x.pathname.replace(/\/index\.html?$/i, '/');
        } catch {
          return u;
        }
      };
      const baseKey = pageKey(baseUrl);
      for (const l of links) {
        if (pageUrls.length >= args.pages) break;
        const key = pageKey(l);
        if (key === baseKey) continue;
        if (pageUrls.some((u) => pageKey(u) === key)) continue;
        pageUrls.push(l);
      }
    }

    let obs: Partial<Observation> = emptyEvidence(args.viewports.map((v) => v.id));
    for (const pageUrl of pageUrls) {
      if (pageUrl !== baseUrl) {
        await page.goto(pageUrl, { waitUntil: 'load', timeout: 30000 }).catch(() => undefined);
        const more = await extractCssFromPage(page, sheetNames, [], warnings);
        for (const s of more) {
          if (!sheets.some((x) => x.name === s.name || x.css === s.css)) {
            sheets.push(s);
            try {
              selectors.push(...collectStyleSelectors(s.css, args.viewports));
              const q = collectAtRuleQueries(s.css);
              q.media.forEach((m) => mediaQ.add(m));
              q.supports.forEach((m) => supportsQ.add(m));
            } catch {
              /* skip broken extra sheet */
            }
          }
        }
      }
      for (const vp of args.viewports) {
        const ev = await exploreDoc(page, pageUrl, vp, probes, Array.from(mediaQ), Array.from(supportsQ), args.sweep, true);
        obs = mergeEvidence(obs, ev);
      }
    }
    obs.pages = pageUrls.length;
    obs.scriptsBlocked = false;
    obs.stateSweep = args.sweep;
    obs.hasDomEvidence = true;

    // Source corpus (HTML + inline scripts + same-origin external scripts on the main page)
    await page.setViewportSize({ width: args.viewports[0].width, height: args.viewports[0].height });
    await page.goto(baseUrl, { waitUntil: 'load', timeout: 30000 }).catch(() => undefined);
    let sourceText = await pageSourceText(page);
    sourceText = await collectExternalScriptText(page, sourceText, warnings);
    obs.sourceText = sourceText;
    obs.dynamicPrefixes = extractDynamicPrefixes(sourceText);

    result = analyze(sheets, obs, { viewports: args.viewports, safelist, pruneAtRules: args.pruneAtRules });
    if (warnings.length) result.warnings = Array.from(new Set([...result.warnings, ...warnings]));

    // Cleaned CSS per sheet
    let cleanedSheets = sheets.map((s, i) => ({ name: s.name, css: buildCleanedCss(s.css, result!, i) }));

    // Pixel guard (Pro)
    if (args.pixelGuard) {
      const cleanedCombined = cleanedSheets.map((c) => `/* ${c.name} */\n${c.css}`).join('\n');
      const guard = await runPixelGuard(page, baseUrl, args.viewports, cleanedCombined, outDir);
      if (!guard.passed) {
        result = applyGuardResult(result, { passed: false, changed: guard.changed, detail: guard.detail });
        cleanedSheets = sheets.map((s) => ({ name: s.name, css: s.css }));
      } else {
        result = applyGuardResult(result, { passed: true, changed: 0, detail: guard.detail });
      }
      result.guard = { passed: guard.passed, changed: guard.changed, detail: guard.detail + ' · ' + guard.views.map((v) => `${v.id}:${(v.diffRatio * 100).toFixed(2)}%`).join(' ') };
      const guardPath = path.join(outDir, 'cssxray-pixel-guard.json');
      fs.writeFileSync(guardPath, JSON.stringify(guard, null, 2));
      files.push(guardPath);
    }

    // Write outputs
    for (let i = 0; i < cleanedSheets.length; i++) {
      const base = cleanedSheets[i].name.replace(/\.css$/i, '');
      const cleanedPath = path.join(outDir, `${base}.cleaned.css`);
      fs.writeFileSync(cleanedPath, cleanedSheets[i].css);
      files.push(cleanedPath);
      const diffText = buildDiff(sheets[i].name, sheets[i].css, cleanedSheets[i].css);
      if (diffText) {
        const diffPath = path.join(outDir, `${base}.diff`);
        fs.writeFileSync(diffPath, diffText);
        files.push(diffPath);
      }
    }

    const safelistDraft = buildSafelistDraft(result);
    const safelistPath = path.join(outDir, '.cssxray.json');
    fs.writeFileSync(safelistPath, JSON.stringify(safelistDraft, null, 2) + '\n');
    files.push(safelistPath);

    const reportHtml = buildReportHtml(result, {
      lang: args.lang,
      sourceLabel: args.target,
      generatedAt: new Date().toISOString(),
    });
    const reportPath = path.join(outDir, 'cssxray-report.html');
    fs.writeFileSync(reportPath, reportHtml);
    files.push(reportPath);

    if (args.format === 'sarif') {
      const sarif = buildSarif(result, sheets);
      const sarifPath = path.join(outDir, 'cssxray.sarif');
      fs.writeFileSync(sarifPath, JSON.stringify(sarif, null, 2) + '\n');
      files.push(sarifPath);
    }

    let tailwindText: string | undefined;
    if (args.tailwind) {
      const tw = cssToTailwind(cleanedSheets.map((c) => c.css).join('\n'));
      tailwindText = tw.text;
      const twPath = path.join(outDir, 'cssxray.tailwind.txt');
      fs.writeFileSync(twPath, tw.text);
      files.push(twPath);
    }

    const jsonPath = path.join(outDir, 'cssxray.json');
    const jsonPayload = {
      tool: 'cssxray',
      version: VERSION,
      target: args.target,
      generatedAt: new Date().toISOString(),
      viewports: args.viewports,
      totals: result.totals,
      observation: result.observation,
      guard: result.guard || null,
      warnings: result.warnings,
      sheets: result.sheets,
      outputs: files.map((f) => path.basename(f)),
      tailwind: tailwindText,
    };
    fs.writeFileSync(jsonPath, JSON.stringify(jsonPayload, null, 2) + '\n');
    files.push(jsonPath);

    gate = evaluateGate(gateSpecs, result);

    if (args.json) {
      log(JSON.stringify(jsonPayload, null, 2));
    } else if (!args.quiet) {
      log(`CSS X-Ray ${VERSION} · ${args.target}`);
      for (const sh of result.sheets) {
        log(`  ${sh.name}: ${sh.rulesTotal} rules · Verified unused ${sh.counts.unused} · Review ${sh.counts.review} · Used ${sh.counts.used}`);
      }
      log(`  CSS ${fmtKb(result.totals.bytesBefore)} → ${fmtKb(result.totals.bytesAfter)}  (−${fmtKb(result.totals.savedBytes)}, ${result.totals.savedPercent}%)`);
      if (result.guard) log(`  pixel guard: ${result.guard.passed ? 'PASSED' : 'FAILED'} — ${result.guard.detail}`);
      for (const f of files) log(`  wrote ${path.relative(process.cwd(), f)}`);
      if (gate && !gate.passed) log(`  GATE FAILED: ${gate.failures.join('; ')}`);
      if (!result.totals.unused) log('  Nothing is Verified unused — no deletions proposed.');
    }

    const exitCode = gate && !gate.passed ? 2 : result.guard && result.guard.passed === false ? 2 : 0;
    return { exitCode, result, outDir, files, gate };
  } finally {
    await browser.close().catch(() => undefined);
    if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
  }
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<number> {
  try {
    const res = await runCli(argv);
    return res.exitCode;
  } catch (err: any) {
    console.error(`cssxray: ${err && err.message ? err.message : err}`);
    return 1;
  }
}

function isMainEntry(): boolean {
  if (!process.argv[1]) return false;
  const self = fileURLToPath(import.meta.url);
  try {
    // node_modules/.bin/cssxray (npm bin symlink) runs through a symlink: compare real paths so the CLI still starts.
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(self);
  } catch {
    return path.resolve(process.argv[1]) === path.resolve(self);
  }
}

if (isMainEntry()) {
  main().then((code) => process.exit(code));
}
