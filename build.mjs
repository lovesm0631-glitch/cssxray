// CSS X-Ray — static build:
//   lib/ (npm core + CLI) → sample assertion → dist/ assets, pages, sitemap, robots, vercel.json, API function.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import {
  esc,
  themeBoot,
  themeScript,
  headerHtml,
  footerHtml,
  writeRoutes,
  writeSitemap,
  writeRobots,
  writeVercel,
  hashFiles,
  buildCss,
  copyIfExists,
  TOKENS_CSS,
  BASE_CSS,
  proPageBody,
  privacyPageBody,
  guideBody,
} from '../_shared/redesign-v2/kit.mjs';
import { buildLib } from './scripts/build-lib.mjs';
import {
  SITE,
  UI,
  GUIDES,
  SAMPLE,
  HERO_NOTE,
  PRICE_LINE,
  guidePath,
} from './src/content.mjs';
import { SAMPLE_PAGES } from './src/web/sample.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(ROOT, 'src');
const DIST = path.join(ROOT, 'dist');
const DOMAIN = SITE.domain;
const THEME_KEY = 'cx_theme';

const SAMPLE_EXPECT = { rulesTotal: 93, unused: 28, review: 11, used: 54, savedPercent: 26.6, bytesBefore: 7245, bytesAfter: 5321 };

/* ------------------------------ lib + sample run --------------------------- */

async function buildAndSample() {
  await buildLib();
  const core = await import(pathToFileURL(path.join(ROOT, 'lib/core/index.js')).href + `?t=${Date.now()}`);
  const obs = JSON.parse(fs.readFileSync(path.join(SRC, 'web/sample-observation.json'), 'utf8'));
  const runs = {};
  for (const lang of ['en', 'ko']) {
    runs[lang] = core.analyze([{ name: SAMPLE.cssName, css: SAMPLE_PAGES[lang].css }], obs[lang], { viewports: core.DEFAULT_VIEWPORTS });
  }
  assertSample(runs);
  return { core, runs, obs };
}

function assertSample(runs) {
  for (const lang of ['en', 'ko']) {
    const t = runs[lang].totals;
    const e = SAMPLE_EXPECT;
    for (const k of Object.keys(e)) {
      if (t[k] !== e[k]) {
        throw new Error(`sample expectation drift (${lang}): ${k} got ${t[k]}, want ${e[k]}`);
      }
    }
  }
  // EN and KO samples share the CSS, so their verdicts must match exactly.
  const a = runs.en.sheets[0].rules.map((r) => `${r.selector}:${r.verdict}:${r.reason}`).join('|');
  const b = runs.ko.sheets[0].rules.map((r) => `${r.selector}:${r.verdict}:${r.reason}`).join('|');
  if (a !== b) throw new Error('EN and KO sample verdicts drifted apart');
}

/* --------------------------------- markup ---------------------------------- */

const t = (lang) => UI[lang];

function kpiLine(n, label) {
  return `<li class="summary-card ${label.cls}"><span class="sc-label">${esc(label.label)}</span><b class="sc-num" id="${label.id}">${label.initial}</b>${label.sub ? `<span class="sc-sub" id="${label.subId}">${esc(label.sub)}</span>` : ''}</li>`;
}

function summaryGrid(lang) {
  const rl = t(lang).result;
  const ko = lang === 'ko';
  return [
    `<li class="summary-card"><span class="sc-label">${esc(rl.before)}</span><b class="sc-num" id="sumBefore">—</b></li>`,
    `<li class="summary-card"><span class="sc-label">${esc(rl.after)}</span><b class="sc-num" id="sumAfter">—</b></li>`,
    `<li class="summary-card is-saved"><span class="sc-label">${esc(rl.saved)}</span><b class="sc-num" id="sumSaved">—</b><span class="sc-sub" id="sumSavedSub"></span></li>`,
    `<li class="summary-card is-unused"><span class="sc-label">${esc(rl.unused)}</span><b class="sc-num" id="sumUnused">0</b></li>`,
    `<li class="summary-card is-review"><span class="sc-label">${esc(rl.review)}</span><b class="sc-num" id="sumReview">0</b></li>`,
    `<li class="summary-card is-used"><span class="sc-label">${esc(rl.used)}</span><b class="sc-num" id="sumUsed">0</b></li>`,
  ].join('\n          ');
}

function heroProof(lang, run) {
  const ko = lang === 'ko';
  const h = t(lang).hero;
  const total = run.totals;
  const afterPct = Math.round((total.bytesAfter / total.bytesBefore) * 1000) / 10;
  return `<aside class="hero-proof" id="heroProof" data-proof-unused="${total.unused}" data-proof-review="${total.review}" data-proof-used="${total.used}" data-proof-saved="${total.savedPercent}" data-proof-before="${total.bytesBefore}" data-proof-after="${total.bytesAfter}" data-proof-rules="${total.rulesTotal}" aria-label="${esc(h.proofHead)}">
          <div class="proof-head">
            <span class="proof-title">${esc(h.proofHead)}</span>
            <span class="badge badge-ok">${esc(h.proofBadge)}</span>
          </div>
          <div class="proof-big"><span class="pct">−${total.savedPercent}%</span><span class="kb">${(total.bytesBefore / 1024).toFixed(1)} KB → ${(total.bytesAfter / 1024).toFixed(1)} KB</span></div>
          <div class="proof-bars" aria-hidden="true">
            <div class="proof-bar-row"><span>Before</span><div class="proof-bar"><i style="width:100%"></i></div><span class="num">${(total.bytesBefore / 1024).toFixed(1)} KB</span></div>
            <div class="proof-bar-row is-after"><span>After</span><div class="proof-bar"><i style="width:${afterPct}%"></i></div><span class="num">${(total.bytesAfter / 1024).toFixed(1)} KB</span></div>
          </div>
          <ul class="proof-kpis">
            <li class="is-unused"><b>${total.unused}</b><span>${esc(t(lang).result.unused)}</span></li>
            <li class="is-review"><b>${total.review}</b><span>${esc(t(lang).result.review)}</span></li>
            <li class="is-used"><b>${total.used}</b><span>${esc(t(lang).result.used)}</span></li>
            <li><b>${total.rulesTotal}</b><span>${ko ? '규칙' : 'Rules'}</span></li>
          </ul>
          <div class="proof-foot"><span class="aha">${esc(SAMPLE.aha[lang])}</span></div>
        </aside>`;
}

function appBody(lang, run) {
  const ko = lang === 'ko';
  const ui = t(lang);
  const h = ui.hero;
  const tl = ui.tool;
  const rl = ui.result;
  const ex = ui.explain;
  const url = ko ? '/ko' : '/';
  const title = ko
    ? 'CSS X-Ray — 실제 브라우저로 안 쓰는 CSS만 찾아 안전하게 지우기'
    : 'CSS X-Ray — find the CSS you can actually delete, in a real browser';
  const desc = ko
    ? 'HTML과 CSS를 샌드박스에서 3개 뷰포트로 켜 보고, 정말 안 쓰는 규칙만 근거와 함께 찾아 정리 CSS·diff·리포트로 내려받으세요. 업로드 0바이트, 무료.'
    : 'Render HTML + CSS in a sandboxed browser frame across 3 viewports, find truly unused rules with evidence, and download cleaned CSS, a diff and a report. 0 uploads.';
  const ld = [
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: SITE.brand,
      applicationCategory: 'DeveloperApplication',
      operatingSystem: 'Any',
      url: DOMAIN + url,
      description: desc,
      offers: [
        { '@type': 'Offer', price: '0', priceCurrency: 'USD', name: 'Free' },
        { '@type': 'Offer', price: '9', priceCurrency: 'USD', name: 'Pro — one-time' },
      ],
      inLanguage: lang,
      keywords: ko
        ? '미사용 CSS 제거, 안 쓰는 CSS 찾기, PurgeCSS 대안, CSS 정리, CSS to Tailwind, 브라우저 로컬'
        : 'remove unused css, unused css checker, purgecss alternative, css to tailwind converter, dead css remover, css coverage tool',
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: ex.faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
    },
  ];

  const body = `
  <section class="hero-x" id="hero">
    <div class="wrap">
      <div class="hero-grid">
        <div class="hero-copy">
          <p class="kicker-pill">${esc(h.kicker)}</p>
          <h1>${esc(h.h1)}</h1>
          <p class="hero-lead">${esc(h.lead)}</p>
          <div class="hero-cta">
            <button class="btn btn-primary btn-lg" id="sampleBtn" type="button">${esc(h.primary)}</button>
            <button class="btn btn-secondary btn-lg" id="pickBtn" type="button">${esc(h.secondary)}</button>
            <kbd class="kbd" aria-label="S">S</kbd>
          </div>
          <p class="trust-badge"><span class="ico" aria-hidden="true">●</span> ${esc(h.trust)}</p>
          <div class="position-note" id="positionNote">
            <span class="pn-ico" aria-hidden="true">◎</span>
            <span><b>${esc(h.positionLabel)}</b>${esc(h.position)}</span>
          </div>
          <p class="hero-price"><b>${esc(PRICE_LINE[lang])}</b></p>
        </div>
        <div class="hero-side">
          ${heroProof(lang, run)}
        </div>
      </div>
    </div>
  </section>

  <section class="tool-section" id="app" aria-label="${esc(ko ? 'CSS X-Ray 도구' : 'CSS X-Ray tool')}">
    <div class="step-rail">
      <div class="wrap step-rail-inner">
        <ol class="step-list">
          <li class="step-item" data-step="1" data-state="current"><span class="step-num" aria-hidden="true">1</span><span class="step-name">${esc(tl.step1)}</span><span class="step-state">${esc(tl.stepStateCurrent)}</span></li>
          <li class="step-line" aria-hidden="true"></li>
          <li class="step-item" data-step="2" data-state="todo"><span class="step-num" aria-hidden="true">2</span><span class="step-name">${esc(tl.step2)}</span><span class="step-state">${esc(tl.stepStateTodo)}</span></li>
          <li class="step-line" aria-hidden="true"></li>
          <li class="step-item" data-step="3" data-state="todo"><span class="step-num" aria-hidden="true">3</span><span class="step-name">${esc(tl.step3)}</span><span class="step-state">${esc(tl.stepStateTodo)}</span></li>
        </ol>
        <div class="rail-progress"><span id="railLabel">${esc(tl.railIdle)}</span></div>
      </div>
    </div>

    <div class="wrap app-body">
      <p class="sr-only" id="liveStatus" role="status" aria-live="polite"></p>
      <p class="notice" id="notice" role="alert" hidden></p>

      <div class="tool-grid">
        <div class="tool-pane" id="inputPane">
          <div class="pane-head"><h2 class="pane-title">${esc(tl.step1)}</h2></div>
          <p class="pane-sub">${esc(tl.dropLimit)}</p>
          <div class="dropzone" id="drop" role="button" tabindex="0" aria-label="${esc(tl.dropTitle)}">
            <span class="dropzone-title">${esc(tl.dropTitle)}</span>
            <span class="dropzone-hint"><u>${esc(tl.dropHint)}</u></span>
          </div>
          <input type="file" id="fileInput" accept=".html,.htm,.css,.js,.mjs,.jsx,.ts,.tsx,.json,.txt,text/html,text/css,text/javascript" multiple hidden>
          <details class="paste-box" id="pasteBox">
            <summary>${esc(tl.pasteSummary)}</summary>
            <div class="paste-grid">
              <div class="paste-field"><label for="pasteHtml">${esc(tl.pasteHtmlLabel)}</label><textarea id="pasteHtml" class="paste-area" spellcheck="false" placeholder="${esc(tl.pastePhHtml)}"></textarea></div>
              <div class="paste-field"><label for="pasteCss">${esc(tl.pasteCssLabel)}</label><textarea id="pasteCss" class="paste-area" spellcheck="false" placeholder="${esc(tl.pastePhCss)}"></textarea></div>
            </div>
            <div class="paste-actions"><button class="btn btn-secondary btn-sm" id="pasteBtn" type="button">${esc(tl.pasteBtn)}</button></div>
          </details>
          <p class="files-head">${esc(tl.filesHead)}</p>
          <p class="file-empty" id="fileEmpty">${esc(tl.filesEmpty)}</p>
          <ul class="file-list" id="fileList" aria-label="${esc(tl.filesHead)}"></ul>
        </div>

        <div class="preview-panel" id="previewPanel">
          <div class="pv-head">
            <div class="pv-tools">
              <h2 class="pv-title">${esc(tl.previewTitle)}</h2>
              <span class="pv-label" id="previewLabel">1920 × 1080</span>
            </div>
            <div class="pv-toggle" role="group" aria-label="${esc(tl.previewTitle)}">
              <button type="button" class="pv-btn" data-mode="orig" aria-pressed="true">${esc(tl.previewOrig)}</button>
              <button type="button" class="pv-btn" data-mode="cleaned" aria-pressed="false" disabled>${esc(tl.previewCleaned)}</button>
            </div>
          </div>
          <p class="pv-empty" id="previewEmpty">${esc(tl.previewEmpty)}</p>
          <div class="pv-stage" id="stageWrap" hidden>
            <iframe id="stage" title="${esc(tl.iframeTitle)}" sandbox="allow-same-origin" referrerpolicy="no-referrer" loading="eager"></iframe>
          </div>
          <p class="pv-note">${esc(tl.previewNote)}</p>
        </div>
      </div>

      <div class="run-bar">
        <span class="vp-label" id="vpLabel">${esc(tl.viewportLabel)}</span>
        <div class="vp-group" role="group" aria-labelledby="vpLabel">
          <button type="button" class="vp-btn" data-vp="1920" aria-pressed="true">1920</button>
          <button type="button" class="vp-btn" data-vp="768" aria-pressed="false">768</button>
          <button type="button" class="vp-btn" data-vp="375" aria-pressed="false">375</button>
        </div>
        <div class="run-actions">
          <button class="btn btn-primary" id="runBtn" type="button">${esc(tl.runBtn)}</button>
          <button class="btn btn-secondary" id="sampleBtn2" type="button">${esc(tl.sampleBtn)}</button>
          <button class="btn btn-subtle" id="clearBtn" type="button">${esc(tl.clearBtn)}</button>
        </div>
        <span class="run-meta" id="runHint">${esc(tl.runHint)}</span>
      </div>
      <p class="live-line" id="progress" role="status" aria-live="polite"></p>
    </div>
  </section>

  <section class="result-section" id="resultSection" hidden aria-label="${esc(rl.head)}">
    <div class="wrap">
      <div class="result-card" id="resultCard">
        <div class="result-head">
          <h2 id="resultTitle">${esc(rl.head)}</h2>
          <span class="result-meta">${esc(SITE.brand)} · ${esc(ko ? '0바이트 업로드' : '0 bytes uploaded')}</span>
        </div>
        <ul class="summary-grid" aria-label="${esc(rl.head)}">
          ${summaryGrid(lang)}
        </ul>
        <p class="obs-line" id="obsLine"></p>
        <p class="obs-note" id="obsNote"></p>
        <div class="banner" id="resultBanner"></div>
        <div class="sheet-tabs" id="sheetTabs" hidden></div>
        <div class="result-toolbar">
          <div class="filter-bar" role="group" aria-label="${esc(rl.filterLabel)}">
            <button type="button" class="filter-btn" data-filter="unused" aria-pressed="true"><span>${esc(rl.verdicts.unused)}</span><span class="f-count" id="countUnused">0</span></button>
            <button type="button" class="filter-btn" data-filter="review" aria-pressed="false"><span>${esc(rl.verdicts.review)}</span><span class="f-count" id="countReview">0</span></button>
            <button type="button" class="filter-btn" data-filter="used" aria-pressed="false"><span>${esc(rl.verdicts.used)}</span><span class="f-count" id="countUsed">0</span></button>
            <button type="button" class="filter-btn" data-filter="all" aria-pressed="false"><span>${esc(rl.filterAll)}</span><span class="f-count" id="countAll">0</span></button>
          </div>
          <span class="result-ms" id="resultMs"></span>
        </div>
        <div class="rule-list" id="ruleList"></div>

        <div class="btn-row download-row" id="downloadRow" aria-label="${esc(rl.downloadHead)}">
          <span class="btn-row" id="dlCleanedWrap" style="margin-top:0"></span>
          <button class="btn btn-secondary" id="dlDiff" type="button">${esc(rl.dlDiff)}</button>
          <button class="btn btn-secondary" id="dlSafelist" type="button">${esc(rl.dlSafelist)}</button>
          <button class="btn btn-secondary" id="dlReport" type="button">${esc(rl.dlReport)}</button>
          <button class="btn btn-secondary" id="dlJson" type="button">${esc(rl.dlJson)}</button>
          <button class="btn btn-secondary" id="dlPdf" type="button">${esc(ko ? 'PDF 리포트 (인쇄)' : 'PDF report (print)')} <span class="lock-tag">Pro</span></button>
          <button class="btn btn-subtle" id="dlCopy" type="button">${esc(rl.dlCopy)}</button>
        </div>

        <div class="pro-tools">
          <div class="pro-box" id="guardBox">
            <div class="pro-box-head"><h3>${esc(rl.guard.title)}</h3><span class="lock-tag">Pro</span></div>
            <p>${esc(rl.guard.hint)}</p>
            <button class="btn btn-secondary btn-sm" id="guardBtn" type="button">${esc(rl.guard.run)} <span class="lock-tag">Pro</span></button>
            <p class="guard-result" id="guardResult" role="status" aria-live="polite" hidden></p>
          </div>
          <div class="pro-box" id="twBox">
            <div class="pro-box-head"><h3>${esc(rl.tailwind.title)}</h3><span class="lock-tag">Pro</span></div>
            <div class="tw-tabs" role="group" aria-label="${esc(rl.tailwind.title)}">
              <button type="button" class="tw-tab" data-tw="toTailwind" aria-pressed="true">${esc(rl.tailwind.toTailwind)}</button>
              <button type="button" class="tw-tab" data-tw="toCss" aria-pressed="false">${esc(rl.tailwind.toCss)}</button>
            </div>
            <div id="twPanelToTailwind">
              <p>${esc(rl.tailwind.hintToTailwind)}</p>
              <pre class="tw-pre" id="twOut"></pre>
              <div class="tw-bar"><button class="btn btn-secondary btn-sm" id="twCopy" type="button">${esc(rl.tailwind.copy)}</button></div>
            </div>
            <div id="twPanelToCss" hidden>
              <label class="sr-only" for="twIn">${esc(rl.tailwind.toCssLabel)}</label>
              <textarea class="tw-input" id="twIn" spellcheck="false" placeholder="${esc(rl.tailwind.toCssPh)}"></textarea>
              <div class="tw-bar"><button class="btn btn-primary btn-sm" id="twRun" type="button">${esc(rl.tailwind.toCssBtn)}</button><button class="btn btn-secondary btn-sm" id="twCssCopy" type="button">${esc(rl.tailwind.copy)}</button></div>
              <pre class="tw-pre" id="twCssOut"></pre>
            </div>
            <p class="pv-note">${esc(rl.tailwind.note)}</p>
          </div>
        </div>

        <p class="disclaimer" id="disclaimer">${esc(rl.disclaimer)}</p>
        <div class="result-foot"><span>${esc(SITE.brand)} · 0 bytes uploaded</span><span>${esc(ko ? '100% 로컬 분석' : '100% local analysis')}</span></div>
      </div>
    </div>
  </section>

  <section class="wrap block">
    <div class="pro-band">
      <div>
        <h2>${esc(ko ? '멀티페이지·Tailwind 변환·렌더 가드가 필요할 때' : 'Need multi-page, Tailwind and the render guard?')}</h2>
        <p>${esc(ko ? '한 번 $9 — 구독도 계정도 없어요.' : 'One-time $9 — no subscription, no account.')}</p>
        <p class="price"><b>${esc(PRICE_LINE[lang])}</b></p>
      </div>
      <a class="btn btn-primary btn-lg" href="${ko ? '/ko/pro' : '/pro'}">${esc(ko ? 'Pro 구성 보기' : 'See what Pro adds')}</a>
    </div>
  </section>

  <section class="block" id="how">
    <div class="wrap">
      <h2>${esc(ex.howHead)}</h2>
      <p class="section-sub">${esc(ex.howSub)}</p>
      <div class="cards">
        ${ex.cards.map(([ct, cx], i) => `<div class="card"><div class="num">${i + 1}</div><h3>${esc(ct)}</h3><p>${esc(cx)}</p></div>`).join('\n        ')}
      </div>
    </div>
  </section>

  <section class="block" id="compare">
    <div class="wrap">
      <h2>${esc(ko ? 'PurgeCSS·UnusedCSS·Chrome Coverage와 비교' : 'Compared with PurgeCSS, UnusedCSS and Chrome Coverage')}</h2>
      <p class="section-sub">${esc(ko ? 'PurgeCSS는 글자를 보고 지웁니다. CSS X-Ray는 브라우저에서 켜 보고 지웁니다.' : 'PurgeCSS reads your text. CSS X-Ray opens the page in a browser and checks.')}</p>
      <div class="compare-wrap">
        <table class="compare-table">
          <thead><tr>${ex.compareHead.map((c) => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead>
          <tbody>${ex.compareRows.map((row) => `<tr>${row.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody>
        </table>
      </div>
      <h2 style="margin-top:26px">${esc(ex.limitsHead)}</h2>
      <ul class="lim-list">${ex.limits.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
    </div>
  </section>

  <section class="block" id="faq">
    <div class="wrap">
      <h2>${esc(ex.faqHead)}</h2>
      <div class="faq">
        ${ex.faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('\n        ')}
      </div>
    </div>
  </section>`;

  return { title, desc, ld, body, url };
}

function guidesIndexBody(lang) {
  const ko = lang === 'ko';
  const list = GUIDES.filter((g) => g.lang === lang);
  return `<section class="prose wrap">
    <h1>${esc(t(lang).guidesHead)}</h1>
    <p class="lead">${esc(t(lang).guidesSub)}</p>
    <ul class="guide-list">
      ${list.map((g) => `<li><a href="${guidePath(g)}">${esc(g.title)}</a><br><span class="hint">${esc(g.desc)}</span></li>`).join('\n      ')}
    </ul>
  </section>`;
}

/* --------------------------------- page shell ------------------------------ */

function pageHtml({ lang, title, desc, urlPath, enPath, koPath, ogImage, cssHref, body, extraLd = [], noIndex = false, active = 'app', scripts = [] }) {
  const ko = lang === 'ko';
  const ui = t(lang);
  const domain = SITE.domain;
  const canonical = domain + urlPath;
  const alternates = `<link rel="alternate" hreflang="en" href="${domain}${enPath}">
  <link rel="alternate" hreflang="ko" href="${domain}${koPath}">
  <link rel="alternate" hreflang="x-default" href="${domain}${enPath}">`;
  const ld = extraLd.map((o) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`).join('\n  ');
  const nav = [
    { key: 'app', href: ko ? '/ko' : '/', label: ui.nav.app },
    { key: 'pro', href: ko ? '/ko/pro' : '/pro', label: ui.nav.pro },
    { key: 'privacy', href: ko ? '/ko/privacy' : '/privacy', label: ui.nav.privacy },
    { key: 'github', href: SITE.githubUrl, label: 'GitHub' },
  ];
  const footerLinks = [
    { href: ko ? '/ko' : '/', label: ui.nav.app },
    { href: ko ? '/ko/pro' : '/pro', label: ui.nav.pro },
    { href: ko ? '/ko/privacy' : '/privacy', label: ui.nav.privacy },
    { href: ko ? '/ko/guides' : '/guides', label: ui.guidesHead },
    { href: SITE.githubUrl, label: 'GitHub' },
  ];
  const otherHref = ko ? enPath : koPath;
  return `<!doctype html>
<html lang="${lang}">
<head>
  ${themeBoot(THEME_KEY)}
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(desc)}">
  <link rel="canonical" href="${canonical}">
  ${alternates}
  ${noIndex ? '<meta name="robots" content="noindex">' : ''}
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="${esc(SITE.brand)}">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(desc)}">
  <meta property="og:url" content="${canonical}">
  <meta property="og:image" content="${domain}${ogImage || '/og.png'}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:locale" content="${ko ? 'ko_KR' : 'en_US'}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="theme-color" content="#F5F6F8" media="(prefers-color-scheme: light)">
  <meta name="theme-color" content="#141414" media="(prefers-color-scheme: dark)">
  <meta name="color-scheme" content="light dark">
  <link rel="icon" href="/favicon.ico" sizes="48x48">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="${cssHref}">
  <script>(function(){document.addEventListener('click',function(e){var t=e.target&&e.target.closest?e.target.closest('[data-nav-toggle]'):null;if(!t)return;var n=document.getElementById('siteNav');if(!n)return;var open=n.classList.toggle('is-open');t.setAttribute('aria-expanded',String(open));t.setAttribute('aria-label',open?(document.documentElement.lang==='ko'?'메뉴 닫기':'Close menu'):(document.documentElement.lang==='ko'?'메뉴':'Open menu'));});document.addEventListener('keydown',function(e){if(e.key!=='Escape')return;var n=document.getElementById('siteNav');if(n&&n.classList.contains('is-open')){n.classList.remove('is-open');var b=document.querySelector('[data-nav-toggle]');if(b){b.setAttribute('aria-expanded','false');b.setAttribute('aria-label',document.documentElement.lang==='ko'?'메뉴':'Open menu');b.focus();}}});})();</script>
  ${ld}
</head>
<body data-lang="${lang}">
<a class="skip-link" href="#main">${ko ? '본문으로 건너뛰기' : 'Skip to content'}</a>
${headerHtml({ lang, brand: SITE.brand, links: nav, active, otherHref, otherLabel: ui.otherLabel, themeKey: THEME_KEY })}
<main id="main">
${body}
</main>
${footerHtml({ lang, brand: SITE.brand, note: ui.footer.note, madeIn: ui.footer.madeIn, links: footerLinks, email: SITE.email })}
${scripts.map((s) => `<script type="module" src="${s}"></script>`).join('\n')}
${themeScript(THEME_KEY)}
</body>
</html>`;
}

/* --------------------------------- build ----------------------------------- */

async function main() {
  const { runs } = await buildAndSample();

  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(path.join(DIST, 'assets'), { recursive: true });
  fs.mkdirSync(path.join(DIST, 'api'), { recursive: true });

  const v = hashFiles([
    path.join(SRC, 'web/main.ts'),
    path.join(SRC, 'web/pro-page.ts'),
    path.join(SRC, 'web/sample.mjs'),
    path.join(SRC, 'web/styles.css'),
    path.join(SRC, 'content.mjs'),
    path.join(SRC, 'core/index.ts'),
    path.join(SRC, 'core/analyze.ts'),
    path.join(SRC, 'core/selector.ts'),
    path.join(SRC, 'core/tailwind.ts'),
    path.join(SRC, 'core/clean.ts'),
    path.join(SRC, 'core/explore.ts'),
  ]);
  const APP_V = `/assets/app.js?v=${v}`;
  const PRO_V = `/assets/pro.js?v=${v}`;
  const cssV = `/assets/styles.css?v=${v}`;

  await build({
    entryPoints: {
      app: path.join(SRC, 'web/main.ts'),
      pro: path.join(SRC, 'web/pro-page.ts'),
    },
    bundle: true,
    format: 'esm',
    splitting: false,
    minify: true,
    target: ['es2020'],
    outdir: path.join(DIST, 'assets'),
    entryNames: '[name]',
    logLevel: 'warning',
    legalComments: 'none',
  });

  buildCss({ tokensCss: TOKENS_CSS, baseCss: BASE_CSS, appCss: path.join(SRC, 'web/styles.css'), out: path.join(DIST, 'assets/styles.css') });

  // /api/verify-license — Vercel Node function (CommonJS), fail-closed.
  fs.writeFileSync(path.join(DIST, 'api/verify-license.js'), fs.readFileSync(path.join(SRC, 'api/verify-license.cjs'), 'utf8'));

  copyIfExists(path.join(SRC, 'favicon.svg'), path.join(DIST, 'favicon.svg'));
  copyIfExists(path.join(SRC, 'favicon.ico'), path.join(DIST, 'favicon.ico'));
  copyIfExists(path.join(SRC, 'og.png'), path.join(DIST, 'og.png'));
  copyIfExists(path.join(SRC, 'og-en.png'), path.join(DIST, 'og-en.png'));
  const ogImage = (lang) => (lang === 'ko' ? '/og.png' : '/og-en.png');

  const routes = [];
  const add = (p, html) => routes.push({ path: p, html });

  for (const lang of ['en', 'ko']) {
    const ko = lang === 'ko';
    const a = appBody(lang, runs[lang]);
    add(
      a.url,
      pageHtml({
        lang,
        title: a.title,
        desc: a.desc,
        urlPath: a.url,
        enPath: '/',
        koPath: '/ko',
        ogImage: ogImage(lang),
        cssHref: cssV,
        body: a.body,
        extraLd: a.ld,
        active: 'app',
        scripts: [APP_V],
      })
    );
    add(
      ko ? '/ko/pro' : '/pro',
      pageHtml({
        lang,
        title: `${t(lang).pro.title} — ${SITE.brand}`,
        desc: t(lang).pro.metaDesc || t(lang).pro.lead,
        urlPath: ko ? '/ko/pro' : '/pro',
        enPath: '/pro',
        koPath: '/ko/pro',
        ogImage: ogImage(lang),
        cssHref: cssV,
        body: proPageBody({ lang, ui: UI[lang], site: SITE, extra: `<p class="hint pro-note">${esc(PRICE_LINE[lang])}</p>` }),
        extraLd: [
          {
            '@context': 'https://schema.org',
            '@type': 'Product',
            name: `${SITE.brand} Pro`,
            description: UI[lang].pro.lead,
            brand: { '@type': 'Brand', name: SITE.brand },
            offers: { '@type': 'Offer', price: '9', priceCurrency: 'USD', availability: 'https://schema.org/InStock', url: SITE.gumroadUrl },
          },
        ],
        active: 'pro',
        scripts: [PRO_V],
      })
    );
    add(
      ko ? '/ko/privacy' : '/privacy',
      pageHtml({
        lang,
        title: UI[lang].privacy.title,
        desc: UI[lang].privacy.lead,
        urlPath: ko ? '/ko/privacy' : '/privacy',
        enPath: '/privacy',
        koPath: '/ko/privacy',
        ogImage: ogImage(lang),
        cssHref: cssV,
        body: privacyPageBody({ lang, ui: UI[lang] }),
        active: 'privacy',
      })
    );
    add(
      ko ? '/ko/guides' : '/guides',
      pageHtml({
        lang,
        title: ko
          ? 'CSS X-Ray 가이드 — 미사용 CSS 정리와 Tailwind 마이그레이션'
          : 'CSS X-Ray Guides — remove unused CSS safely, move to Tailwind',
        desc: ko
          ? '미사용 CSS를 안전하게 지우는 워크플로, PurgeCSS 대안 비교, 레거시 CSS를 Tailwind로 옮기는 실전 가이드 모음. 100% 로컬, 업로드 0바이트.'
          : 'Practical guides: remove unused CSS without breaking a site, a PurgeCSS alternative comparison, and moving legacy CSS to Tailwind. 100% local.',
        urlPath: ko ? '/ko/guides' : '/guides',
        enPath: '/guides',
        koPath: '/ko/guides',
        ogImage: ogImage(lang),
        cssHref: cssV,
        body: guidesIndexBody(lang),
        active: 'guides',
      })
    );
  }
  for (const g of GUIDES) {
    add(
      guidePath(g),
      pageHtml({
        lang: g.lang,
        title: g.title,
        desc: g.desc,
        urlPath: guidePath(g),
        enPath: `/guides/${g.slug}`,
        koPath: `/ko/guides/${g.slug}`,
        ogImage: ogImage(g.lang),
        cssHref: cssV,
        body: guideBody({ lang: g.lang, guide: g, ui: UI[g.lang], site: SITE }),
        extraLd: [
          {
            '@context': 'https://schema.org',
            '@type': 'Article',
            headline: g.title,
            description: g.desc,
            datePublished: g.updated,
            dateModified: g.updated,
            inLanguage: g.lang,
            author: { '@type': 'Organization', name: SITE.brand },
            mainEntityOfPage: DOMAIN + guidePath(g),
          },
        ],
        active: 'guides',
      })
    );
  }

  const nf = UI.en;
  fs.writeFileSync(
    path.join(DIST, '404.html'),
    pageHtml({
      lang: 'en',
      title: `${nf.notFoundTitle} — ${SITE.brand}`,
      desc: nf.notFoundBody,
      urlPath: '/404',
      enPath: '/404',
      koPath: '/404',
      cssHref: cssV,
      noIndex: true,
      body: `<section class="prose wrap"><h1>${esc(nf.notFoundTitle)}</h1><p class="lead">${esc(nf.notFoundBody)}</p><p><a class="btn btn-primary" href="/">${esc(nf.guideCta)}</a></p></section>`,
    })
  );

  writeRoutes(DIST, routes);
  writeSitemap({ dist: DIST, domain: DOMAIN, routes: routes.map((r) => ({ path: r.path })) });
  writeRobots({ dist: DIST, domain: DOMAIN });
  writeVercel(DIST);

  // Extra security headers for the deployed site (no third-party scripts or resources are used).
  const vj = JSON.parse(fs.readFileSync(path.join(DIST, 'vercel.json'), 'utf8'));
  vj.headers = vj.headers || [];
  vj.headers.push({
    source: '/(.*)',
    headers: [
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
      { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
    ],
  });
  fs.writeFileSync(path.join(DIST, 'vercel.json'), JSON.stringify(vj, null, 2) + '\n');

  console.log(
    `built ${routes.length} pages (${GUIDES.length} guides) → dist/ · sample: ${runs.en.totals.rulesTotal} rules · ${runs.en.totals.unused} unused · ${runs.en.totals.review} review · ${runs.en.totals.used} used · −${runs.en.totals.savedPercent}%`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
