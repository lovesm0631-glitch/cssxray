// Diff, safelist draft, and self-contained HTML report.
import { createTwoFilesPatch } from 'diff';
import type { AnalysisResult, SafelistFile, SelectorVerdict, Verdict } from './types';
import { byteLength, escapeHtml, fmtKb } from './util';
import { reasonText } from './reasons';

export function buildDiff(fileName: string, before: string, after: string, context = 2): string {
  if (before === after) return '';
  return createTwoFilesPatch(`${fileName} (before)`, `${fileName} (cleaned)`, before, after, '', '', { context });
}

export function buildSafelistDraft(result: AnalysisResult): SafelistFile {
  const patterns = new Set<string>();
  for (const sheet of result.sheets) {
    for (const rule of sheet.rules) {
      for (const sv of rule.selectorVerdicts) {
        if (sv.verdict !== 'review') continue;
        if (sv.reason === 'dynamic-pattern' && sv.dynamicPrefix) patterns.add(`${sv.dynamicPrefix}*`);
        if (sv.reason === 'in-source') {
          for (const c of sv.classes) patterns.add(c);
          for (const id of sv.ids) patterns.add(id);
          for (const a of sv.attrs) patterns.add(a);
        }
      }
    }
  }
  return {
    version: 1,
    generatedBy: 'cssxray',
    note: 'Draft safelist from Review items (dynamic patterns + names found in source). Add your own glob or /regex/ patterns. Pass with --safelist .cssxray.json',
    safelist: Array.from(patterns).sort(),
  };
}

/* --------------------------------- report --------------------------------- */

const REPORT_CSS = `
:root{color-scheme:light dark}
*{box-sizing:border-box}
body{margin:0;font:14px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Noto Sans KR","Apple SD Gothic Neo",sans-serif;color:#1b1a19;background:#f5f6f8}
.wrap{max-width:1040px;margin:0 auto;padding:28px 20px 44px}
header.top{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;border-bottom:1px solid #e3e1df;padding-bottom:14px;margin-bottom:22px}
.brand{display:flex;align-items:center;gap:10px;font-weight:800;font-size:18px;letter-spacing:-.02em}
.logo{width:30px;height:30px;border-radius:8px;background:#2563eb;color:#fff;display:grid;place-items:center;font-size:15px}
.slogan{color:#6b6966;font-size:13px}
h1{font-size:26px;letter-spacing:-.02em;margin:0 0 6px}
h2{font-size:18px;margin:30px 0 10px;letter-spacing:-.01em}
.meta{color:#6b6966;font-size:13px;margin:0 0 18px}
.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin:16px 0 8px}
.stat{background:#fff;border:1px solid #e3e1df;border-radius:12px;padding:14px 16px}
.stat b{display:block;font-size:24px;letter-spacing:-.02em}
.stat span{color:#6b6966;font-size:12px}
.stat.ok b{color:#0e700e}.stat.warn b{color:#8a5300}.stat.bad b{color:#b42318}
@media(max-width:720px){.stats{grid-template-columns:1fr 1fr}}
table{width:100%;border-collapse:collapse;background:#fff;border:1px solid #e3e1df;border-radius:12px;overflow:hidden;font-size:13px}
th{background:#f7f7f8;text-align:left;padding:9px 12px;font-size:12px;color:#484644;border-bottom:1px solid #e3e1df}
td{padding:9px 12px;border-bottom:1px solid #efeeec;vertical-align:top}
tr:last-child td{border-bottom:0}
code,.mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;word-break:break-all}
.pill{display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:700;border:1px solid}
.pill.unused{background:#fde7e9;border-color:#f1bbbb;color:#b42318}
.pill.review{background:#fff4ce;border-color:#efc75e;color:#8a5300}
.pill.used{background:#e8f5e8;border-color:#a7d8a7;color:#0e700e}
.muted{color:#6b6966}
.note{background:#fff;border:1px solid #e3e1df;border-radius:12px;padding:14px 16px;color:#484644;font-size:13px}
ul.checks{margin:6px 0 0;padding-left:18px}
footer{margin-top:30px;border-top:1px solid #e3e1df;padding-top:14px;color:#6b6966;font-size:12px;display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap}
@media print{body{background:#fff}.stat,table,.note{border-color:#ccc}}
`;

export interface ReportOptions {
  lang?: 'en' | 'ko';
  generatedAt?: string;
  sourceLabel?: string;
  cleanedNames?: string[];
}

function pill(v: Verdict): string {
  return `<span class="pill ${v}">${v === 'unused' ? 'Verified unused' : v === 'review' ? 'Review' : 'Used'}</span>`;
}

function selectorEvidence(sv: SelectorVerdict, lang: 'en' | 'ko'): string {
  const parts: string[] = [escapeHtml(reasonText(lang, sv.reason, { prefix: sv.dynamicPrefix }))];
  if (sv.matched !== null && sv.verdict === 'used' && sv.reason === 'matched') parts.push(`matched: ${sv.matched}`);
  if (sv.baseMatched !== null && sv.baseMatched > 0 && sv.verdict === 'used' && sv.reason !== 'matched') parts.push(`base matches: ${sv.baseMatched}`);
  return parts.join(' · ');
}

export function buildReportHtml(result: AnalysisResult, options: ReportOptions = {}): string {
  const lang = options.lang === 'en' ? 'en' : 'ko';
  const ko = lang === 'ko';
  const t = result.totals;
  const generated = options.generatedAt || new Date().toISOString();
  const L = ko
    ? {
        title: 'CSS X-Ray 리포트',
        h1: 'CSS X-Ray 리포트',
        meta: (n: number, s: string) => `스타일시트 ${n}개 · 출처: ${s}`,
        before: '정리 전',
        after: '정리 후 (Verified unused 제거)',
        saved: '절감',
        unused: 'Verified unused (삭제 가능)',
        review: 'Review (기본 유지)',
        used: 'Used',
        secUnused: '삭제 가능 — Verified unused',
        secReview: '검토 필요 — Review (기본 유지)',
        secUsed: '사용 중 — Used',
        colSelector: '선택자 / 규칙',
        colReason: '근거',
        colLine: '줄',
        colBytes: '크기',
        colVerdict: '판정',
        noUnused: '삭제 가능한 규칙이 없어요.',
        noReview: '검토 항목이 없어요.',
        usedSummary: (n: number) => `사용 중으로 확인된 규칙 ${n}개(표는 생략).`,
        obs: '탐색 정보',
        obsLine: (o: AnalysisResult['observation'], vp: string) =>
          `뷰포트 ${vp} · 페이지 ${o.pages || 1} · 클릭 ${o.clicks} · 포커스 ${o.focuses} · 스크롤 ${o.scrolls} · 호버 ${o.hovers} · 관측 클래스 ${o.classes}개`,
        obsStatic: '미리보기에서는 스크립트를 막고 네이티브 상태만 탐색했어요(JS로 붙는 클래스는 소스 문자열 검사로 Review 처리).',
        warnings: '경고',
        vars: '사용하지 않는 CSS 변수',
        disclaimer:
          '이 리포트는 "Verified unused"만 삭제 대상으로 제안합니다. 삭제 판단은 도우미이며 보장이 아닙니다 — 배포 전 스테이징에서 렌더링을 확인하고, CLI의 --pixel-guard 또는 브라우저의 스타일 가드로 검증하세요. CSS X-Ray는 페이지 파일을 어디로도 전송하지 않습니다.',
        footer: 'CSS X-Ray · Before you purge, X-ray.',
        file: (n: string) => `파일: ${n}`,
      }
    : {
        title: 'CSS X-Ray report',
        h1: 'CSS X-Ray report',
        meta: (n: number, s: string) => `${n} stylesheet(s) · source: ${s}`,
        before: 'Before',
        after: 'After (Verified unused removed)',
        saved: 'Saved',
        unused: 'Verified unused (safe to delete)',
        review: 'Review (kept by default)',
        used: 'Used',
        secUnused: 'Safe to delete — Verified unused',
        secReview: 'Needs review — kept by default',
        secUsed: 'In use — Used',
        colSelector: 'Selector / rule',
        colReason: 'Why',
        colLine: 'Line',
        colBytes: 'Size',
        colVerdict: 'Verdict',
        noUnused: 'No rules are safe to delete.',
        noReview: 'Nothing to review.',
        usedSummary: (n: number) => `${n} rules are in use (list omitted).`,
        obs: 'Exploration',
        obsLine: (o: AnalysisResult['observation'], vp: string) =>
          `${vp} viewports · ${o.pages || 1} page(s) · ${o.clicks} clicks · ${o.focuses} focuses · ${o.scrolls} scrolls · ${o.hovers} hovers · ${o.classes} classes seen`,
        obsStatic: 'Scripts are blocked in the browser preview; JS-added classes are caught by scanning the source and graded Review.',
        warnings: 'Warnings',
        vars: 'Unused CSS custom properties',
        disclaimer:
          'This report only proposes deleting "Verified unused" rules. The verdict is an assistant, not a guarantee — check rendering on staging and verify with the CLI --pixel-guard or the browser style guard before shipping. CSS X-Ray never sends your page files anywhere.',
        footer: 'CSS X-Ray · Before you purge, X-ray.',
        file: (n: string) => `File: ${n}`,
      };

  const allRules = result.sheets.flatMap((s) => s.rules.map((r) => ({ sheet: s.name, r })));
  const unusedRules = allRules.filter((x) => x.r.verdict === 'unused');
  const reviewRules = allRules.filter((x) => x.r.verdict === 'review');
  const usedCount = allRules.filter((x) => x.r.verdict === 'used').length;
  const unusedVars = result.sheets.flatMap((s) => s.customProperties.unused);

  function ruleRows(items: typeof allRules): string {
    return items
      .map(({ sheet, r }) => {
        const label = r.selectorVerdicts.length ? r.selectorVerdicts.map((sv) => sv.selector).join(', ') : r.selector;
        const first = r.selectorVerdicts.find((sv) => sv.verdict === r.verdict) || r.selectorVerdicts[0];
        const why = first
          ? selectorEvidence(first, lang)
          : escapeHtml(reasonText(lang, r.reason));
        const extra =
          r.removedSelectors.length > 0 && r.keptSelectors.length > 0
            ? `<div class="muted">− ${escapeHtml(r.removedSelectors.join(', '))}</div>`
            : '';
        const ctx = r.atRules.length ? `<div class="muted">${escapeHtml(r.atRules.join(' › '))}</div>` : '';
        return `<tr><td><code>${escapeHtml(label)}</code>${extra}${ctx}<div class="muted mono">${escapeHtml(sheet)}:${r.line}</div></td><td>${why}</td><td>${r.bytes}</td></tr>`;
      })
      .join('\n');
  }

  const before = fmtKb(t.bytesBefore);
  const after = fmtKb(t.bytesAfter);
  const saved = `${fmtKb(t.savedBytes)} (${t.savedPercent}%)`;

  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapeHtml(L.title)} — ${escapeHtml(options.sourceLabel || 'CSS X-Ray')}</title>
<style>${REPORT_CSS}</style>
</head>
<body>
<div class="wrap" data-report="1" data-unused="${t.unused}" data-review="${t.review}" data-used="${t.used}" data-saved-percent="${t.savedPercent}">
<header class="top">
  <div class="brand"><span class="logo" aria-hidden="true">X</span>CSS X-Ray</div>
  <div class="slogan">Before you purge, X-ray.</div>
</header>
<h1>${escapeHtml(L.h1)}</h1>
<p class="meta">${escapeHtml(L.meta(result.sheets.length, options.sourceLabel || result.sheets.map((s) => s.name).join(', ')))} · ${escapeHtml(generated)}</p>
<section class="stats" aria-label="summary">
  <div class="stat"><span>${escapeHtml(L.before)}</span><b>${escapeHtml(before)}</b></div>
  <div class="stat"><span>${escapeHtml(L.after)}</span><b>${escapeHtml(after)}</b></div>
  <div class="stat ok"><span>${escapeHtml(L.saved)}</span><b>${escapeHtml(saved)}</b></div>
  <div class="stat bad"><span>${escapeHtml(L.unused)}</span><b>${t.unused}</b></div>
  <div class="stat warn"><span>${escapeHtml(L.review)}</span><b>${t.review}</b></div>
  <div class="stat"><span>${escapeHtml(L.used)}</span><b>${t.used}</b></div>
</section>
<div class="note"><b>${escapeHtml(L.obs)}</b><br>${escapeHtml(L.obsLine(result.observation, result.viewports.join(' / ')))}${result.observation.scriptsBlocked ? `<br>${escapeHtml(L.obsStatic)}` : ''}</div>
${
  unusedRules.length
    ? `<h2>${escapeHtml(L.secUnused)} (${unusedRules.length})</h2>
<table>
<thead><tr><th>${escapeHtml(L.colSelector)}</th><th>${escapeHtml(L.colReason)}</th><th>${escapeHtml(L.colBytes)}</th></tr></thead>
<tbody>${ruleRows(unusedRules)}</tbody>
</table>`
    : `<h2>${escapeHtml(L.secUnused)}</h2><p class="note">${escapeHtml(L.noUnused)}</p>`
}
${
  reviewRules.length
    ? `<h2>${escapeHtml(L.secReview)} (${reviewRules.length})</h2>
<table>
<thead><tr><th>${escapeHtml(L.colSelector)}</th><th>${escapeHtml(L.colReason)}</th><th>${escapeHtml(L.colBytes)}</th></tr></thead>
<tbody>${ruleRows(reviewRules)}</tbody>
</table>`
    : `<h2>${escapeHtml(L.secReview)}</h2><p class="note">${escapeHtml(L.noReview)}</p>`
}
<h2>${escapeHtml(L.secUsed)} (${usedCount})</h2>
<p class="note">${escapeHtml(L.usedSummary(usedCount))}</p>
${unusedVars.length ? `<h2>${escapeHtml(L.vars)} (${unusedVars.length})</h2><p class="note"><code>${unusedVars.map(escapeHtml).join('</code> <code>')}</code></p>` : ''}
${result.warnings.length ? `<h2>${escapeHtml(L.warnings)}</h2><div class="note"><ul class="checks">${result.warnings.map((w) => `<li>${escapeHtml(w)}</li>`).join('')}</ul></div>` : ''}
<h2>${escapeHtml(L.disclaimer.split('.')[0])}</h2>
<div class="note">${escapeHtml(L.disclaimer)}</div>
<footer><span>${escapeHtml(L.footer)}</span><span>${escapeHtml(generated)}</span></footer>
</div>
</body>
</html>`;
}

export function reportSummaryForTest(html: string): { unused: number; review: number; used: number; bytes: number } | null {
  const m = html.match(/data-unused="(\d+)" data-review="(\d+)" data-used="(\d+)"/);
  if (!m) return null;
  return { unused: Number(m[1]), review: Number(m[2]), used: Number(m[3]), bytes: byteLength(html) };
}
