// CSS X-Ray — browser app (static, 0 uploads):
// load HTML + CSS (drop / picker / paste / sample) → sandboxed iframe exploration at 3 viewports →
// core analysis → evidence list, cleaned CSS, diff, safelist, self-contained HTML report, Pro features.

import { SITE, UI, FREE_LIMITS, limitLine } from '../content.mjs';
import {
  analyze,
  parseCss,
  collectStyleSelectors,
  buildProbes,
  runExplorer,
  mergeEvidence,
  emptyEvidence,
  extractDynamicPrefixes,
  buildCleanedCss,
  buildDiff,
  buildSafelistDraft,
  buildReportHtml,
  cssToTailwind,
  tailwindToCss,
  applyGuardResult,
  reasonText,
  byteLength,
  fmtKb,
  escapeHtml,
  DEFAULT_VIEWPORTS,
  type AnalysisResult,
  type Observation,
  type SheetInput,
  type RuleVerdict,
  type SelectorVerdict,
  type Verdict,
} from '../core/index';
import { SAMPLE_PAGES } from './sample.mjs';
import {
  toast,
  createPro,
  openUpgradeModal,
  initShortcuts,
  downloadBytes,
  stamp,
  reduceMotion,
} from '../../../_shared/redesign-v2/client-v2.js';

const lang: 'en' | 'ko' = document.documentElement.lang === 'ko' ? 'ko' : 'en';
const ko = lang === 'ko';
const ui: any = UI[lang];
const tl = ui.tool;
const rl = ui.result;

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
const MAX_FILE_BYTES = 5 * 1024 * 1024;

const CSP =
  "default-src 'none'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src 'none'";

type FileKind = 'html' | 'css' | 'source';
interface LoadedFile {
  id: number;
  name: string;
  kind: FileKind;
  text: string;
}

const state = {
  files: [] as LoadedFile[],
  nextId: 1,
  viewportId: '1920',
  sheets: [] as SheetInput[],
  pages: [] as { name: string; html: string }[],
  result: null as AnalysisResult | null,
  cleaned: [] as string[],
  diffs: [] as string[],
  reportHtml: '',
  json: null as any,
  activeSheet: 0,
  filter: 'unused' as 'unused' | 'review' | 'used' | 'all',
  busy: false,
  sample: false,
  previewMode: 'orig' as 'orig' | 'cleaned',
  guard: { ran: false, passed: true, changed: 0, elements: 0, downgraded: false } as { ran: boolean; passed: boolean; changed: number; elements: number; downgraded?: boolean },
  tailwindText: '',
  progressKey: 0,
};

const pro: any = createPro({ ui, site: SITE, onUnlocked: onProUnlocked });
const upgradeModal: any = openUpgradeModal as any;
function isPro(): boolean {
  return !!pro.state.active;
}

const frame = () => $('stage') as HTMLIFrameElement;

/* ------------------------------- small helpers ------------------------------ */

function setStep(n: number): void {
  document.querySelectorAll('.step-item').forEach((el) => {
    const i = Number((el as HTMLElement).dataset.step);
    const st = el.querySelector('.step-state');
    const s = el as HTMLElement;
    s.dataset.state = i < n ? 'done' : i === n ? 'current' : 'todo';
    if (st) st.textContent = i < n ? tl.stepStateDone : i === n ? tl.stepStateCurrent : tl.stepStateTodo;
  });
}

function setRail(text: string): void {
  const el = $('railLabel');
  if (el) el.textContent = text;
}

function announce(msg: string): void {
  const el = $('progress');
  if (el) el.textContent = msg;
  const live = $('liveStatus');
  if (live) live.textContent = msg;
}

function showNotice(msg: string, kind: 'warn' | 'bad' | 'ok' | 'info' = 'warn'): void {
  const box = $('notice');
  if (!box) return;
  box.className = `notice is-${kind}`;
  box.textContent = msg;
  box.hidden = false;
}

function hideNotice(): void {
  const box = $('notice');
  if (box) box.hidden = true;
}

function kindOf(name: string): FileKind {
  const lower = name.toLowerCase();
  if (/\.html?$/.test(lower)) return 'html';
  if (/\.css$/.test(lower)) return 'css';
  return 'source';
}

function fileKindLabel(kind: FileKind): string {
  return kind === 'html' ? tl.kindHtml : kind === 'css' ? tl.kindCss : tl.kindSource;
}

function firstHtml(): LoadedFile | null {
  return state.files.find((f) => f.kind === 'html') || null;
}

function htmlFiles(): LoadedFile[] {
  return state.files.filter((f) => f.kind === 'html');
}

function cssText(): string {
  return state.files
    .filter((f) => f.kind === 'css')
    .map((f) => f.text)
    .join('\n');
}

function sourceTextFor(): string {
  // HTML (all pages, even ones free mode won't analyze) + JS/JSON source files. CSS is NOT part of the source corpus.
  return state.files
    .filter((f) => f.kind !== 'css')
    .map((f) => f.text)
    .join('\n');
}

/* ------------------------------ files & preview ----------------------------- */

function addLoaded(names: { name: string; text: string }[]): void {
  let added = 0;
  for (const item of names) {
    const text = String(item.text || '');
    if (!text.trim()) continue;
    const name = item.name || `file-${state.nextId}`;
    if (byteLength(text) > MAX_FILE_BYTES) {
      toast(ko ? `${name} 이 5MB를 넘어 건너뛰었어요.` : `${name} is over 5MB and was skipped.`);
      continue;
    }
    // replace an existing file with the same name (re-upload / re-paste)
    const existing = state.files.findIndex((f) => f.name === name);
    const file: LoadedFile = { id: state.nextId++, name, kind: kindOf(name), text };
    if (existing >= 0) state.files[existing] = file;
    else state.files.push(file);
    added += 1;
  }
  if (added) {
    state.sample = false;
    clearResult(false);
    hideNotice();
    renderFiles();
    renderPreviewFromFiles();
    refreshReadyState();
  }
}

function clearResult(repaint = true): void {
  state.result = null;
  state.cleaned = [];
  state.diffs = [];
  state.reportHtml = '';
  state.json = null;
  state.guard = { ran: false, passed: true, changed: 0, elements: 0 };
  state.tailwindText = '';
  const sec = $('resultSection');
  if (sec) sec.hidden = true;
  if (repaint) {
    setStep(1);
    setRail(state.files.length ? tl.railReady(state.files.length) : tl.railIdle);
  }
}

function refreshReadyState(): void {
  const n = state.files.length;
  if (!state.busy) {
    setRail(n ? tl.railReady(n) : tl.railIdle);
    if (n) setStep(2);
    else setStep(1);
  }
  const hint = $('runHint');
  if (hint) hint.textContent = tl.runHint;
}

function renderFiles(): void {
  const list = $('fileList');
  const empty = $('fileEmpty');
  if (!list) return;
  if (!state.files.length) {
    list.innerHTML = '';
    if (empty) empty.hidden = false;
    return;
  }
  if (empty) empty.hidden = true;
  list.innerHTML = state.files
    .map(
      (f) => `<li class="file-chip" data-kind="${f.kind}" data-file="${escapeHtml(f.name)}">
        <span class="kind-tag">${escapeHtml(fileKindLabel(f.kind))}</span>
        <span class="file-name">${escapeHtml(f.name)}</span>
        <span class="file-size">${escapeHtml(fmtKb(byteLength(f.text)))}</span>
        <button type="button" class="file-remove" data-remove="${f.id}" aria-label="${escapeHtml(tl.fileRemove)} ${escapeHtml(f.name)}">×</button>
      </li>`
    )
    .join('');
}

function removeFile(id: number): void {
  const before = state.files.length;
  state.files = state.files.filter((f) => f.id !== id);
  if (state.files.length !== before) {
    clearResult(false);
    renderFiles();
    renderPreviewFromFiles();
    refreshReadyState();
    if (!state.files.length) hideNotice();
  }
}

function previewClean(html: string): string {
  // Preview only (never the source corpus):
  // - scripts can't run in the sandbox anyway → strip them + inline handlers + javascript: URLs
  // - stylesheets are re-injected as one <style id="cssxray-style"> → strip the page's own <link>/<style>
  //   (so the cleaned-preview swap and the render guard act on ALL CSS, and nothing fetches /style.css)
  // - media src/srcset/poster become 1-byte data URLs so the preview never makes a network request
  return String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<link\b[^>]*>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s(srcset)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, ' $1="data:,"')
    .replace(/\s(src|poster)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, (m, attr) => ` ${attr}="data:,"`)
    .replace(/,\s*(src|href)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '');
}

function srcdocFor(html: string, css: string): string {
  // Pin <base href="about:srcdoc"> so #fragment links stay inside the frame and exercise :target
  // instead of navigating to the parent site.
  const clean = previewClean(html);
  const inject = `<meta http-equiv="Content-Security-Policy" content="${CSP}"><base href="about:srcdoc"><style data-cssxray="orig" id="cssxray-style">\n${css}\n</style>`;
  if (/<\/head>/i.test(clean)) return clean.replace(/<\/head>/i, `${inject}\n</head>`);
  if (/<html[^>]*>/i.test(clean)) return clean.replace(/<html[^>]*>/i, (m) => `${m}\n<head>${inject}</head>`);
  return `<!doctype html><html><head>${inject}</head><body>${clean}</body></html>`;
}

/** Keep links/forms inside the preview from navigating the frame while the user is just looking. */
function attachPreviewGuards(doc: Document): void {
  if ((doc as any).__cssxrayGuarded) return;
  (doc as any).__cssxrayGuarded = true;
  doc.addEventListener(
    'click',
    (ev: any) => {
      try {
        const a = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
        if (a) {
          const href = a.getAttribute('href') || '';
          if (href.charAt(0) !== '#') ev.preventDefault();
        }
      } catch {
        /* ignore */
      }
    },
    true
  );
  doc.addEventListener('submit', (ev: any) => ev.preventDefault(), true);
}

function viewport(): { id: string; width: number; height: number } {
  return DEFAULT_VIEWPORTS.find((v) => v.id === state.viewportId) || DEFAULT_VIEWPORTS[0];
}

function applyFrameSize(): void {
  const f = frame();
  const wrap = $('stageWrap');
  const vp = viewport();
  if (!f || !wrap) return;
  f.style.width = `${vp.width}px`;
  f.style.height = `${vp.height}px`;
  const w = wrap.clientWidth || 720;
  const scale = Math.min(1, w / vp.width);
  f.style.transform = `scale(${scale})`;
  wrap.style.height = `${Math.round(vp.height * scale)}px`;
  const lbl = $('previewLabel');
  if (lbl) lbl.textContent = `${vp.width} × ${vp.height}`;
}

function waitForFrameLoad(f: HTMLIFrameElement, ms = 4000): Promise<void> {
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    f.addEventListener('load', finish, { once: true });
    setTimeout(finish, ms);
  });
}

async function loadPreview(html: string, css: string, viewportId?: string): Promise<boolean> {
  if (viewportId) state.viewportId = viewportId;
  const f = frame();
  const wrap = $('stageWrap');
  const empty = $('previewEmpty');
  if (!f || !wrap) return false;
  if (empty) empty.hidden = true;
  wrap.hidden = false;
  applyFrameSize();
  const loaded = waitForFrameLoad(f);
  f.srcdoc = srcdocFor(html, css);
  await loaded;
  // One frame for layout / media queries to settle.
  try {
    await new Promise<void>((r) => requestAnimationFrame(() => r()));
  } catch {
    /* ignore */
  }
  try {
    if (f.contentDocument) attachPreviewGuards(f.contentDocument);
  } catch {
    /* ignore */
  }
  return true;
}

function renderPreviewFromFiles(viewportId?: string): void {
  const page = firstHtml();
  const empty = $('previewEmpty');
  const wrap = $('stageWrap');
  if (!page) {
    if (empty) empty.hidden = false;
    if (wrap) wrap.hidden = true;
    return;
  }
  state.previewMode = 'orig';
  paintPreviewMode();
  loadPreview(page.text, cssText(), viewportId);
}

function paintPreviewMode(): void {
  document.querySelectorAll('.pv-btn').forEach((b) => {
    const el = b as HTMLElement;
    const active = el.dataset.mode === state.previewMode;
    el.setAttribute('aria-pressed', active ? 'true' : 'false');
    (el as HTMLButtonElement).disabled = el.dataset.mode === 'cleaned' && !state.result;
  });
}

function combinedCleanedCss(): string {
  return state.cleaned.map((c, i) => `/* ${state.sheets[i]?.name || 'style.css'} */\n${c}`).join('\n');
}

function applyPreviewMode(mode: 'orig' | 'cleaned'): void {
  if (mode === 'cleaned' && !state.result) {
    toast(ko ? '먼저 X-Ray를 실행해 주세요.' : 'Run the X-Ray first.');
    return;
  }
  state.previewMode = mode;
  paintPreviewMode();
  try {
    const doc = frame().contentDocument;
    const st = doc && doc.getElementById('cssxray-style');
    if (st) st.textContent = mode === 'cleaned' ? combinedCleanedCss() : cssText();
  } catch {
    /* re-render below if the frame is not accessible for any reason */
    const page = firstHtml();
    if (page) loadPreview(page.text, mode === 'cleaned' ? combinedCleanedCss() : cssText());
  }
}

/* ------------------------------ drop / input / paste ----------------------- */

async function readFiles(fileList: File[]): Promise<void> {
  const out: { name: string; text: string }[] = [];
  for (const f of fileList) {
    try {
      const text = await f.text();
      out.push({ name: f.name, text });
    } catch {
      toast(ko ? `${f.name} 을(를) 읽지 못했어요.` : `Could not read ${f.name}.`);
    }
  }
  addLoaded(out);
}

async function readEntry(entry: any, prefix = ''): Promise<{ name: string; file: File }[]> {
  if (!entry) return [];
  if (entry.isFile) {
    return new Promise((resolve) => {
      entry.file(
        (file: File) => resolve([{ name: prefix + file.name, file }]),
        () => resolve([])
      );
    });
  }
  if (entry.isDirectory) {
    const reader = entry.createReader();
    const all: any[] = [];
    for (;;) {
      const batch: any[] = await new Promise((resolve) => reader.readEntries(resolve, () => resolve([])));
      if (!batch.length) break;
      all.push(...batch);
    }
    const out: { name: string; file: File }[] = [];
    for (const child of all) out.push(...(await readEntry(child, prefix + entry.name + '/')));
    return out;
  }
  return [];
}

async function handleDrop(ev: DragEvent): Promise<void> {
  ev.preventDefault();
  const drop = $('drop');
  if (drop) drop.classList.remove('is-drag');
  const dt = ev.dataTransfer;
  if (!dt) return;
  let handledEntries = false;
  if (dt.items && dt.items.length && typeof (dt.items[0] as any).webkitGetAsEntry === 'function') {
    const entries: any[] = [];
    for (let i = 0; i < dt.items.length; i++) {
      const en = (dt.items[i] as any).webkitGetAsEntry();
      if (en) entries.push(en);
    }
    if (entries.length) {
      handledEntries = true;
      const collected: { name: string; text: string }[] = [];
      for (const en of entries) {
        const files = await readEntry(en);
        for (const { name, file } of files) {
          if (file.size > MAX_FILE_BYTES) {
            toast(ko ? `${name} 이 5MB를 넘어 건너뛰었어요.` : `${name} is over 5MB and was skipped.`);
            continue;
          }
          try {
            collected.push({ name, text: await file.text() });
          } catch {
            /* skip unreadable */
          }
        }
      }
      addLoaded(collected);
    }
  }
  if (!handledEntries && dt.files && dt.files.length) {
    await readFiles(Array.from(dt.files));
  }
}

/* --------------------------------- running --------------------------------- */

interface RunProgress {
  key: number;
}

async function runXray(): Promise<void> {
  if (state.busy) return;
  hideNotice();
  const pages = htmlFiles();
  if (!pages.length) {
    showNotice(tl.needFiles, 'warn');
    return;
  }

  // CSS = uploaded .css files + inline <style> blocks found in the HTML pages.
  const sheetNames = new Set<string>();
  const cssSheets: SheetInput[] = [];
  for (const f of state.files.filter((x) => x.kind === 'css')) {
    sheetNames.add(f.name);
    cssSheets.push({ name: f.name, css: f.text });
  }
  for (const p of pages) {
    const re = /<style[^>]*>([\s\S]*?)<\/style>/gi;
    let m: RegExpExecArray | null;
    let i = 0;
    while ((m = re.exec(p.text))) {
      const css = m[1] || '';
      if (!css.trim()) continue;
      i += 1;
      const base = p.name.replace(/\.html?$/i, '') + (i > 1 ? `-${i}` : '') + '.inline.css';
      let name = base;
      let n = 2;
      while (sheetNames.has(name)) name = `${base.replace(/\.css$/, '')}-${n++}.css`;
      sheetNames.add(name);
      cssSheets.push({ name, css });
    }
  }
  if (!cssSheets.length) {
    showNotice(tl.cssMissing, 'warn');
    return;
  }

  // Parse check first (a syntax error should never crash the run).
  for (const s of cssSheets) {
    try {
      parseCss(s.css);
    } catch (err: any) {
      showNotice(tl.parseError(err && err.message ? err.message : 'CSS syntax error'), 'bad');
      return;
    }
  }

  const analyzePages = isPro() ? pages : pages.slice(0, 1);
  if (pages.length > 1 && !isPro()) {
    showNotice(tl.proPagesNotice(pages.length), 'info');
  }

  state.busy = true;
  const runKey = ++state.progressKey;
  const runBtn = $('runBtn') as HTMLButtonElement;
  if (runBtn) runBtn.disabled = true;
  setStep(2);
  setRail(tl.railRunning);
  const started = performance.now();

  try {
    // Build probes from every selector in every sheet.
    const selectors: string[] = [];
    const mediaSet = new Set<string>();
    const supportsSet = new Set<string>();
    for (const s of cssSheets) {
      selectors.push(...collectStyleSelectors(s.css, DEFAULT_VIEWPORTS));
      try {
        const root = parseCss(s.css);
        root.walkAtRules((at: any) => {
          const nm = String(at.name || '').toLowerCase();
          const pr = String(at.params || '').trim();
          if (!pr) return;
          if (nm === 'media') mediaSet.add(pr);
          if (nm === 'supports') supportsSet.add(pr);
        });
      } catch {
        /* already validated above */
      }
    }
    const probes = buildProbes(selectors);
    const mediaQueries = Array.from(mediaSet);
    const supportsQueries = Array.from(supportsSet);
    const allCss = cssSheets.map((s) => s.css).join('\n');

    let obs: Partial<Observation> = emptyEvidence(DEFAULT_VIEWPORTS.map((v) => v.id));
    const order = [...DEFAULT_VIEWPORTS].reverse(); // 375 → 768 → 1920: small screens first, desktop last
    for (const page of analyzePages) {
      for (const vp of order) {
        if (runKey !== state.progressKey) return;
        announce(tl.progress.rendering(vp.id));
        await loadPreview(page.text, allCss, vp.id);
        announce(tl.progress.exploring(vp.id));
        const doc = frame().contentDocument;
        const win = frame().contentWindow;
        if (!doc || !win) continue;
        const ev = await runExplorer(doc, win, {
          viewportId: vp.id,
          mode: 'static',
          probes,
          mediaQueries,
          supportsQueries,
          stateSweep: true,
          maxTriggers: 24,
          settleMs: 0,
        });
        obs = mergeEvidence(obs, ev);
      }
    }
    announce(tl.progress.analyzing);

    const src = sourceTextFor();
    obs.sourceText = src;
    obs.dynamicPrefixes = extractDynamicPrefixes(src);
    obs.pages = analyzePages.length;
    obs.scriptsBlocked = true;
    obs.stateSweep = true;
    obs.hasDomEvidence = true;
    obs.viewports = DEFAULT_VIEWPORTS.map((v) => v.id);
    // mergeEvidence accumulates the hover count only in CLI; the browser frame never moves a real pointer.

    state.sheets = cssSheets;
    state.pages = analyzePages.map((p) => ({ name: p.name, html: p.text }));
    const result = analyze(cssSheets, obs, { viewports: DEFAULT_VIEWPORTS });
    state.result = result;
    state.cleaned = cssSheets.map((s, i) => buildCleanedCss(s.css, result, i));
    state.diffs = cssSheets.map((s, i) => buildDiff(s.name, s.css, state.cleaned[i]));
    state.activeSheet = 0;
    state.filter = 'unused';
    state.guard = { ran: false, passed: true, changed: 0, elements: 0 };
    state.tailwindText = isPro() ? cssToTailwind(combinedCleanedCss()).text : '';
    const sourceLabel = state.sample ? SAMPLE_PAGES[lang].name : analyzePages.map((p) => p.name).join(', ');
    state.reportHtml = buildReportHtml(result, { lang, generatedAt: new Date().toISOString(), sourceLabel });
    state.json = {
      tool: 'cssxray',
      version: SITE.version,
      generatedAt: new Date().toISOString(),
      source: sourceLabel,
      viewports: DEFAULT_VIEWPORTS.map((v) => v.id),
      totals: result.totals,
      observation: result.observation,
      warnings: result.warnings,
      sheets: result.sheets,
    };

    renderResult();
    const sec = $('resultSection');
    if (sec) {
      sec.hidden = false;
    }
    setStep(3);
    setRail(tl.railDone(result.totals.unused, result.totals.review));
    announce(`${tl.progress.done} · ${Math.round(performance.now() - started)}ms`);
    const ms = $('resultMs');
    if (ms) ms.textContent = `${Math.round(performance.now() - started)} ms`;

    // Restore the preview at the user's selected viewport with the original CSS.
    state.previewMode = 'orig';
    paintPreviewMode();
    const page0 = analyzePages[0];
    if (page0) await loadPreview(page0.text, allCss, state.viewportId);
    try {
      if (sec && !reduceMotion()) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
      else if (sec) sec.scrollIntoView();
    } catch {
      /* ignore */
    }
  } catch (err: any) {
    showNotice(String(err && err.message ? err.message : err), 'bad');
    setRail(tl.railIdle);
  } finally {
    state.busy = false;
    if (runBtn) runBtn.disabled = false;
  }
}

/* -------------------------------- rendering -------------------------------- */

function verdictLabel(v: Verdict): string {
  return rl.verdicts[v];
}

function evidenceForSelector(sv: SelectorVerdict): string {
  const rows: [string, string][] = [];
  if (sv.matched !== null) rows.push([rl.evidenceMatched, String(sv.matched)]);
  if (sv.baseMatched !== null && sv.baseMatched > 0 && sv.reason !== 'matched') rows.push([rl.evidenceBase, String(sv.baseMatched)]);
  rows.push([rl.evidenceSource, sv.inSource ? rl.yes : rl.no]);
  if (sv.dynamicPrefix) rows.push([rl.evidenceDynamic, sv.dynamicPrefix + '*']);
  if (sv.safelisted) rows.push([rl.evidenceSafelisted, rl.yes]);
  return rows
    .map(([k, v]) => `<div class="ev-kv"><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd></div>`)
    .join('');
}

function ruleItemHtml(rule: RuleVerdict, sheetName: string): string {
  const primary = rule.selectorVerdicts.find((s) => s.verdict === rule.verdict) || rule.selectorVerdicts[0];
  const why = primary ? reasonText(lang, primary.reason, { prefix: primary.dynamicPrefix }) : reasonText(lang, rule.reason);
  const selectorDisplay =
    rule.kind === 'rule' && rule.selectorVerdicts.length > 1 ? rule.selectorVerdicts.map((s) => s.selector).join(', ') : rule.selector;
  const selRows =
    rule.selectorVerdicts.length > 1
      ? `<ul class="sv-list">${rule.selectorVerdicts
          .map(
            (sv) =>
              `<li class="sv-row" data-verdict="${sv.verdict}"><span class="v-pill v-${sv.verdict}">${escapeHtml(verdictLabel(sv.verdict))}</span><code>${escapeHtml(sv.selector)}</code><span class="sv-why">${escapeHtml(reasonText(lang, sv.reason, { prefix: sv.dynamicPrefix }))}</span></li>`
          )
          .join('')}</ul>`
      : '';
  const detailRows: [string, string][] = [];
  detailRows.push([rl.evidenceLine, `${sheetName}:${rule.line}`]);
  if (rule.atRules.length) detailRows.push([rl.evidenceAtRule, rule.atRules.join(' › ')]);
  if (primary) {
    if (primary.matched !== null) detailRows.push([rl.evidenceMatched, String(primary.matched)]);
    if (primary.baseMatched !== null && primary.baseMatched > 0 && primary.reason !== 'matched') detailRows.push([rl.evidenceBase, String(primary.baseMatched)]);
    detailRows.push([rl.evidenceSource, primary.inSource ? rl.yes : rl.no]);
    if (primary.dynamicPrefix) detailRows.push([rl.evidenceDynamic, primary.dynamicPrefix + '*']);
  }
  if (rule.removedSelectors.length) detailRows.push([rl.evidenceRemoved, rule.removedSelectors.join(', ')]);
  if (rule.removedSelectors.length && rule.keptSelectors.length) detailRows.push([rl.evidenceKept, rule.keptSelectors.join(', ')]);
  return `<details class="rule" data-verdict="${rule.verdict}" data-reason="${escapeHtml(primary ? primary.reason : rule.reason)}" data-kind="${rule.kind}">
    <summary class="rule-sum">
      <span class="v-pill v-${rule.verdict}">${escapeHtml(verdictLabel(rule.verdict))}</span>
      <code class="rule-sel">${escapeHtml(selectorDisplay)}</code>
      <span class="rule-bytes">${rule.bytes} B</span>
    </summary>
    <div class="rule-body">
      <p class="rule-why">${escapeHtml(why)}</p>
      ${selRows}
      <dl class="ev-grid">
        ${detailRows.map(([k, v]) => `<div class="ev-kv"><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd></div>`).join('')}
        <div class="ev-kv"><dt>${escapeHtml(rl.ruleMeta(rule.declarations, rule.bytes))}</dt><dd></dd></div>
      </dl>
    </div>
  </details>`;
}

function filterRules(): RuleVerdict[] {
  const sheet = state.result?.sheets[state.activeSheet];
  if (!sheet) return [];
  if (state.filter === 'all') return sheet.rules;
  return sheet.rules.filter((r) => r.verdict === state.filter);
}

function renderRuleList(): void {
  const list = $('ruleList');
  if (!list || !state.result) return;
  const rules = filterRules();
  const sheet = state.result.sheets[state.activeSheet];
  if (!rules.length) {
    const emptyMsg = state.filter === 'unused' ? rl.emptyUnused : state.filter === 'review' ? rl.emptyReview : state.filter === 'used' ? rl.emptyUsed : '';
    list.innerHTML = `<p class="empty-note">${escapeHtml(emptyMsg)}</p>`;
    return;
  }
  list.innerHTML = rules.map((r) => ruleItemHtml(r, sheet.name)).join('');
}

function renderSheetTabs(): void {
  const wrap = $('sheetTabs');
  if (!wrap || !state.result) return;
  if (state.result.sheets.length <= 1) {
    wrap.hidden = true;
    wrap.innerHTML = '';
    return;
  }
  wrap.hidden = false;
  wrap.innerHTML = state.result.sheets
    .map(
      (s, i) =>
        `<button type="button" class="sheet-tab" data-sheet="${i}" aria-pressed="${i === state.activeSheet ? 'true' : 'false'}">${escapeHtml(s.name)} <span class="tab-count">${s.counts.unused}</span></button>`
    )
    .join('');
}

function primaryKb(): string {
  return state.result ? fmtKb(state.result.totals.bytesBefore) : '—';
}

function renderDownloads(): void {
  const wrap = $('dlCleanedWrap');
  if (!wrap || !state.result) return;
  wrap.innerHTML = state.sheets
    .map((s, i) => {
      const base = s.name.replace(/\.css$/i, '');
      return `<button type="button" class="btn btn-primary dl-btn" data-dl="cleaned-${i}">${escapeHtml(rl.dlCleaned(base + '.cleaned.css'))}</button>`;
    })
    .join('');
  const pdf = $('dlPdf');
  if (pdf) {
    const lock = pdf.querySelector('.lock-tag') as HTMLElement | null;
    if (lock) lock.hidden = isPro();
  }
  const guardBtn = $('guardBtn');
  if (guardBtn) {
    const lock = guardBtn.querySelector('.lock-tag') as HTMLElement | null;
    if (lock) lock.hidden = isPro();
  }
}

function renderResult(): void {
  const result = state.result;
  const card = $('resultCard');
  if (!result || !card) return;
  const t = result.totals;
  card.dataset.resultUnused = String(t.unused);
  card.dataset.resultReview = String(t.review);
  card.dataset.resultUsed = String(t.used);
  card.dataset.resultSaved = String(t.savedPercent);
  card.dataset.resultBefore = String(t.bytesBefore);
  card.dataset.pro = isPro() ? '1' : '0';
  card.dataset.guard = state.guard.ran ? (state.guard.passed ? 'passed' : 'failed') : 'idle';

  const set = (id: string, text: string) => {
    const el = $(id);
    if (el) el.textContent = text;
  };
  set('sumBefore', fmtKb(t.bytesBefore));
  set('sumAfter', fmtKb(t.bytesAfter));
  set('sumSaved', `${t.savedPercent}%`);
  set('sumSavedSub', rl.savedSub(fmtKb(t.savedBytes), t.savedPercent));
  set('sumUnused', String(t.unused));
  set('sumReview', String(t.review));
  set('sumUsed', String(t.used));
  set('obsLine', rl.obsLine(result.observation, result.viewports.join(' / ')));
  const note = $('obsNote');
  if (note) note.textContent = result.observation.scriptsBlocked ? rl.scriptsBlockedNote : '';

  document.querySelectorAll('.filter-btn').forEach((b) => {
    const el = b as HTMLElement;
    const f = el.dataset.filter;
    const count = f === 'unused' ? t.unused : f === 'review' ? t.review : f === 'used' ? t.used : t.rulesTotal;
    const c = el.querySelector('.f-count');
    if (c) c.textContent = String(count);
    el.setAttribute('aria-pressed', f === state.filter ? 'true' : 'false');
  });

  renderSheetTabs();
  renderRuleList();
  renderDownloads();

  const banner = $('resultBanner');
  if (banner) {
    banner.className = `banner ${isPro() ? 'is-pro' : 'is-free'}`;
    banner.textContent = isPro()
      ? ko
        ? 'Pro가 켜져 있어요 — 멀티페이지, Tailwind ↔ CSS, 렌더 가드, PDF 리포트가 열려 있어요.'
        : 'Pro is on — multi-page, Tailwind ↔ CSS, the render guard and the PDF report are unlocked.'
      : limitLine(lang);
  }

  const guardRes = $('guardResult');
  if (guardRes) {
    if (state.guard.ran) {
      guardRes.hidden = false;
      guardRes.className = `guard-result ${state.guard.passed ? 'is-ok' : 'is-bad'}`;
      guardRes.textContent = state.guard.passed
        ? rl.guard.passed(state.guard.elements)
        : rl.guard.failed(state.guard.changed);
    } else if (state.guard.downgraded) {
      guardRes.hidden = false;
      guardRes.className = 'guard-result is-bad';
      guardRes.textContent = rl.guard.failed(state.guard.changed);
    } else {
      guardRes.hidden = true;
      guardRes.textContent = '';
    }
  }

  const twOut = $('twOut');
  if (twOut) twOut.textContent = isPro() ? state.tailwindText || cssToTailwind(combinedCleanedCss()).text : '';

  const dis = $('disclaimer');
  if (dis) dis.textContent = rl.disclaimer;
  const sec = $('resultSection');
  if (sec) sec.dataset.ready = '1';
}

/* ------------------------------ render guard (Pro) -------------------------- */

function styleSignature(doc: Document, win: Window): string[] {
  const props = [
    'display', 'position', 'visibility', 'opacity', 'color', 'background-color', 'font-size', 'font-family',
    'font-weight', 'line-height', 'letter-spacing', 'text-align', 'text-transform', 'margin-top', 'margin-right',
    'margin-bottom', 'margin-left', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'border-top-width',
    'border-top-color', 'border-top-style', 'border-radius', 'width', 'height', 'box-shadow', 'transform', 'flex-direction',
    'justify-content', 'align-items', 'gap', 'grid-template-columns', 'overflow-x', 'overflow-y', 'z-index', 'text-decoration-line',
  ];
  const els = doc.querySelectorAll('*');
  const sigs: string[] = [];
  const cs = (win as any).getComputedStyle ? (win as any).getComputedStyle.bind(win) : getComputedStyle;
  for (let i = 0; i < els.length; i++) {
    try {
      const st = cs(els[i]);
      sigs.push(props.map((p) => String(st.getPropertyValue(p))).join('|'));
    } catch {
      sigs.push('?');
    }
  }
  return sigs;
}

async function runStyleGuard(): Promise<void> {
  if (!state.result) return;
  if (!isPro()) {
    upgradeModal({ ui, site: SITE, pro, reason: 'guard', detail: rl.guard.lockedDetail, onUnlocked: onProUnlocked });
    return;
  }
  const btn = $('guardBtn') as HTMLButtonElement;
  const res = $('guardResult');
  if (btn) btn.disabled = true;
  if (res) {
    res.hidden = false;
    res.className = 'guard-result is-info';
    res.textContent = rl.guard.running;
  }
  const pages = state.pages.length ? state.pages : firstHtml() ? [{ name: firstHtml()!.name, html: firstHtml()!.text }] : [];
  const origCss = state.sheets.map((s) => s.css).join('\n');
  const cleanedCss = combinedCleanedCss();
  let changed = 0;
  let total = 0;
  let crash = false;
  try {
    for (const page of pages) {
      for (const vp of DEFAULT_VIEWPORTS) {
        await loadPreview(page.html, origCss, vp.id);
        const doc1 = frame().contentDocument;
        const win1 = frame().contentWindow;
        if (!doc1 || !win1) continue;
        const before = styleSignature(doc1, win1);
        const st = doc1.getElementById('cssxray-style');
        if (st) st.textContent = cleanedCss;
        // force a style recalculation
        const after = styleSignature(doc1, win1);
        total += before.length;
        const n = Math.max(before.length, after.length);
        for (let i = 0; i < n; i++) if (before[i] !== after[i]) changed += 1;
      }
    }
  } catch {
    crash = true;
  }
  // restore preview
  const page0 = pages[0];
  if (page0) await loadPreview(page0.html, origCss, state.viewportId);
  if (btn) btn.disabled = false;

  if (crash || changed > 0) {
    // Guard failed → every Verified-unused verdict is downgraded to Review for safety.
    const n = crash ? Math.max(1, changed) : changed;
    state.result = applyGuardResult(state.result, { passed: false, changed: n, detail: 'browser style guard' });
    state.cleaned = state.sheets.map((s, i) => buildCleanedCss(s.css, state.result!, i));
    state.diffs = state.sheets.map((s, i) => buildDiff(s.name, s.css, state.cleaned[i]));
    state.reportHtml = buildReportHtml(state.result, { lang, generatedAt: new Date().toISOString(), sourceLabel: state.sample ? SAMPLE_PAGES[lang].name : pages.map((p) => p.name).join(', ') });
    state.guard = { ran: true, passed: false, changed: n, elements: total, downgraded: false };
    state.tailwindText = isPro() ? cssToTailwind(combinedCleanedCss()).text : '';
    renderResult();
    toast(rl.guard.failed(n), 6000);
  } else {
    state.guard = { ran: true, passed: true, changed: 0, elements: total, downgraded: false };
    renderResult();
    toast(rl.guard.passed(total), 5000);
  }
}

/* ------------------------------- Pro hooks --------------------------------- */

function onProUnlocked(): void {
  renderResult();
  paintProBits();
  if (htmlFiles().length > 1 && state.result) {
    toast(ko ? 'Pro가 켜졌어요. X-Ray를 다시 실행하면 모든 페이지를 포함합니다.' : 'Pro is on. Run X-Ray again to include every page.', 5000);
  } else {
    toast(rl.guard ? ui.modal.ok : ui.modal.ok);
  }
}

function paintProBits(): void {
  const card = $('resultCard');
  if (card) card.dataset.pro = isPro() ? '1' : '0';
  document.querySelectorAll('.lock-tag').forEach((el) => {
    (el as HTMLElement).hidden = isPro();
  });
}

function openProModal(reason: string, detail = ''): void {
  upgradeModal({ ui, site: SITE, pro, reason, detail, onUnlocked: onProUnlocked });
}

/* ------------------------------- downloads --------------------------------- */

function downloadCleaned(index: number): void {
  if (!state.result) return;
  const sheet = state.sheets[index];
  if (!sheet) return;
  const base = sheet.name.replace(/\.css$/i, '');
  downloadBytes(`${base}.cleaned.css`, state.cleaned[index] || '', 'text/css;charset=utf-8');
  toast(ko ? `${base}.cleaned.css 내려받기 시작` : `Downloading ${base}.cleaned.css`);
}

function downloadDiff(): void {
  if (!state.result) return;
  const text = state.diffs.filter(Boolean).join('\n');
  const name = `cssxray-${stamp()}.diff`;
  downloadBytes(name, text || '# no differences\n', 'text/plain;charset=utf-8');
  toast(ko ? '차이점(.diff)을 내려받았어요' : 'Diff downloaded');
}

function downloadSafelist(): void {
  if (!state.result) return;
  const draft = buildSafelistDraft(state.result);
  downloadBytes('.cssxray.json', JSON.stringify(draft, null, 2) + '\n', 'application/json');
  toast(ko ? 'safelist 초안(.cssxray.json)을 내려받았어요' : 'Safelist draft (.cssxray.json) downloaded');
}

function downloadReport(): void {
  if (!state.result) return;
  downloadBytes('cssxray-report.html', state.reportHtml, 'text/html;charset=utf-8');
  toast(ko ? '자체 완결 HTML 리포트를 내려받았어요' : 'Self-contained HTML report downloaded');
}

function downloadJson(): void {
  if (!state.result) return;
  downloadBytes('cssxray-result.json', JSON.stringify(state.json, null, 2) + '\n', 'application/json');
  toast('JSON result downloaded');
}

async function copyCleaned(): Promise<void> {
  if (!state.result) return;
  const text = state.cleaned[state.activeSheet] || state.cleaned[0] || '';
  try {
    await navigator.clipboard.writeText(text);
    toast(rl.copied);
  } catch {
    toast(ko ? '복사할 수 없어요 — 내려받기를 이용해 주세요.' : 'Copy failed — use the download button.');
  }
}

function printReport(): void {
  if (!state.result) return;
  if (!isPro()) {
    openProModal('pdf');
    return;
  }
  const printHtml = state.reportHtml.replace('</body>', '<script>window.addEventListener("load",function(){setTimeout(function(){window.print()},200);});</script></body>');
  const url = URL.createObjectURL(new Blob([printHtml], { type: 'text/html;charset=utf-8' }));
  const w = window.open(url, '_blank', 'noopener');
  if (!w) {
    toast(ko ? '팝업이 막혔어요 — HTML 리포트를 내려받아 인쇄해 주세요.' : 'The pop-up was blocked — download the HTML report and print it.');
    return;
  }
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

/* ---------------------------------- wiring --------------------------------- */

function loadSample(): void {
  const s = SAMPLE_PAGES[lang] || SAMPLE_PAGES.en;
  state.files = [];
  state.nextId = 1;
  state.sample = true;
  const cssName = SAMPLE_PAGES.cssName || 'northwind-dental.css';
  state.files.push({ id: state.nextId++, name: s.name, kind: 'html', text: s.html });
  state.files.push({ id: state.nextId++, name: cssName, kind: 'css', text: s.css });
  clearResult(false);
  hideNotice();
  renderFiles();
  renderPreviewFromFiles();
  setStep(2);
  setRail(tl.railReady(state.files.length));
  state.sample = true;
}

function clearAll(): void {
  state.files = [];
  state.sample = false;
  state.progressKey += 1;
  state.busy = false;
  clearResult(false);
  hideNotice();
  announce('');
  const p = $('progress');
  if (p) p.textContent = '';
  const w = $('pasteHtml') as HTMLTextAreaElement | null;
  if (w) w.value = '';
  const c = $('pasteCss') as HTMLTextAreaElement | null;
  if (c) c.value = '';
  renderFiles();
  renderPreviewFromFiles();
  refreshReadyState();
}

function usePaste(): void {
  const html = ($('pasteHtml') as HTMLTextAreaElement | null)?.value || '';
  const css = ($('pasteCss') as HTMLTextAreaElement | null)?.value || '';
  if (!html.trim() && !css.trim()) {
    showNotice(ko ? 'HTML 또는 CSS를 붙여넣어 주세요.' : 'Paste HTML or CSS first.', 'warn');
    return;
  }
  const items: { name: string; text: string }[] = [];
  if (html.trim()) items.push({ name: 'pasted.html', text: html });
  if (css.trim()) items.push({ name: 'pasted.css', text: css });
  addLoaded(items);
}

function wireEvents(): void {
  // file input + pickers
  const input = $('fileInput') as HTMLInputElement;
  const pick = () => input.click();
  input.addEventListener('change', () => {
    if (input.files && input.files.length) readFiles(Array.from(input.files));
    input.value = '';
  });
  ['pickBtn', 'drop'].forEach((id) => {
    const el = $(id);
    if (!el) return;
    el.addEventListener('click', (ev) => {
      if (id === 'drop' && (ev.target as HTMLElement).closest('.file-chip')) return;
      pick();
    });
    el.addEventListener('keydown', (ev) => {
      const e = ev as KeyboardEvent;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        pick();
      }
    });
  });
  const drop = $('drop');
  if (drop) {
    drop.addEventListener('dragover', (ev) => {
      ev.preventDefault();
      drop.classList.add('is-drag');
    });
    drop.addEventListener('dragleave', () => drop.classList.remove('is-drag'));
    drop.addEventListener('drop', (ev) => handleDrop(ev as DragEvent));
  }
  // avoid the browser navigating when a file is dropped outside the zone
  window.addEventListener('dragover', (ev) => ev.preventDefault());
  window.addEventListener('drop', (ev) => ev.preventDefault());

  // file list (event delegation)
  const list = $('fileList');
  if (list) {
    list.addEventListener('click', (ev) => {
      const btn = (ev.target as HTMLElement).closest('[data-remove]') as HTMLElement | null;
      if (btn) removeFile(Number(btn.dataset.remove));
    });
  }

  // paste
  const pasteBtn = $('pasteBtn');
  if (pasteBtn) pasteBtn.addEventListener('click', usePaste);

  // sample buttons
  ['sampleBtn', 'sampleBtn2'].forEach((id) => {
    const el = $(id);
    if (el) el.addEventListener('click', loadSample);
  });
  const clearBtn = $('clearBtn');
  if (clearBtn) clearBtn.addEventListener('click', clearAll);
  const runBtn = $('runBtn');
  if (runBtn) runBtn.addEventListener('click', () => void runXray());

  // viewports
  document.querySelectorAll('.vp-btn').forEach((b) => {
    b.addEventListener('click', () => {
      const el = b as HTMLElement;
      state.viewportId = el.dataset.vp || '1920';
      document.querySelectorAll('.vp-btn').forEach((x) => x.setAttribute('aria-pressed', (x as HTMLElement).dataset.vp === state.viewportId ? 'true' : 'false'));
      applyFrameSize();
    });
  });

  // preview mode
  document.querySelectorAll('.pv-btn').forEach((b) => {
    b.addEventListener('click', () => applyPreviewMode(((b as HTMLElement).dataset.mode as 'orig' | 'cleaned') || 'orig'));
  });

  // filter buttons
  document.querySelectorAll('.filter-btn').forEach((b) => {
    b.addEventListener('click', () => {
      state.filter = ((b as HTMLElement).dataset.filter as any) || 'unused';
      document.querySelectorAll('.filter-btn').forEach((x) => x.setAttribute('aria-pressed', x === b ? 'true' : 'false'));
      renderRuleList();
    });
  });

  // sheet tabs
  const tabs = $('sheetTabs');
  if (tabs) {
    tabs.addEventListener('click', (ev) => {
      const btn = (ev.target as HTMLElement).closest('.sheet-tab') as HTMLElement | null;
      if (!btn) return;
      state.activeSheet = Number(btn.dataset.sheet || 0);
      renderSheetTabs();
      renderRuleList();
    });
  }

  // downloads
  const dlWrap = $('dlCleanedWrap');
  if (dlWrap) {
    dlWrap.addEventListener('click', (ev) => {
      const btn = (ev.target as HTMLElement).closest('[data-dl]') as HTMLElement | null;
      if (!btn) return;
      const key = btn.dataset.dl || '';
      if (key.startsWith('cleaned-')) downloadCleaned(Number(key.split('-')[1] || 0));
    });
  }
  const bind = (id: string, fn: () => void) => {
    const el = $(id);
    if (el) el.addEventListener('click', fn);
  };
  bind('dlDiff', downloadDiff);
  bind('dlSafelist', downloadSafelist);
  bind('dlReport', downloadReport);
  bind('dlJson', downloadJson);
  bind('dlCopy', () => void copyCleaned());
  bind('dlPdf', printReport);

  // guard
  bind('guardBtn', () => void runStyleGuard());

  // tailwind tabs
  document.querySelectorAll('.tw-tab').forEach((b) => {
    b.addEventListener('click', () => {
      const el = b as HTMLElement;
      const which = el.dataset.tw || 'toTailwind';
      if (!isPro()) {
        openProModal('tailwind', rl.tailwind.lockedDetail);
        return;
      }
      document.querySelectorAll('.tw-tab').forEach((x) => x.setAttribute('aria-pressed', x === b ? 'true' : 'false'));
      const p1 = $('twPanelToTailwind');
      const p2 = $('twPanelToCss');
      if (p1) p1.hidden = which !== 'toTailwind';
      if (p2) p2.hidden = which !== 'toCss';
      const out = $('twOut');
      if (out && which === 'toTailwind') out.textContent = state.tailwindText || cssToTailwind(combinedCleanedCss()).text;
    });
  });
  bind('twRun', () => {
    if (!isPro()) {
      openProModal('tailwind', rl.tailwind.lockedDetail);
      return;
    }
    const input = ($('twIn') as HTMLTextAreaElement | null)?.value || '';
    const out = $('twCssOut');
    if (!input.trim()) {
      if (out) out.textContent = rl.tailwind.toCssEmpty;
      return;
    }
    const res = tailwindToCss(input);
    if (out) out.textContent = res.css;
    toast(res.classes.length ? `${res.classes.length} classes → CSS` : '—');
  });
  const copyText = async (id: string) => {
    const el = $(id);
    if (!el) return;
    try {
      await navigator.clipboard.writeText(el.textContent || '');
      toast(rl.copied);
    } catch {
      toast(ko ? '복사할 수 없어요.' : 'Copy failed.');
    }
  };
  bind('twCopy', () => void copyText('twOut'));
  bind('twCssCopy', () => void copyText('twCssOut'));

  window.addEventListener('resize', () => applyFrameSize());

  initShortcuts({
    onSample: loadSample,
    onRun: () => void runXray(),
    onDownload: () => downloadCleaned(state.activeSheet || 0),
  });
}

function boot(): void {
  wireEvents();
  renderFiles();
  renderPreviewFromFiles();
  paintPreviewMode();
  refreshReadyState();
  paintProBits();
  const hint = $('runHint');
  if (hint) hint.textContent = tl.runHint;
  const dis = $('disclaimer');
  if (dis) dis.textContent = rl.disclaimer;
  pro.refresh().then(() => {
    paintProBits();
    if (state.result) renderResult();
  });
  // Small debug / E2E hook (no secrets).
  (window as any).__cssxray = {
    version: SITE.version,
    state,
    isPro,
    runSample: () => {
      loadSample();
      return runXray();
    },
  };
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
