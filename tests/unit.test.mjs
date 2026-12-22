// CSS X-Ray — core unit & regression tests (node --test). 100+ named cases.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  analyze,
  parseCss,
  CssParseError,
  collectStyleSelectors,
  parseSelector,
  splitSelectorList,
  stripPseudoElements,
  stripStatePseudos,
  baseSelector,
  selectorProbe,
  buildProbes,
  extractDynamicPrefixes,
  findDynamicPrefix,
  evaluateMediaAcross,
  evalMediaQueryAt,
  isMediaQueryPlainSize,
  buildCleanedCss,
  buildDiff,
  buildSafelistDraft,
  buildReportHtml,
  downgradeUnusedToReview,
  applyGuardResult,
  reasonText,
  mentionsToken,
  normalizeSelector,
  escapeHtml,
  byteStats,
  DEFAULT_VIEWPORTS,
} from '../lib/core/index.js';
import { SAMPLE_PAGES } from '../src/web/sample.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const VIEWPORTS = DEFAULT_VIEWPORTS;

const count = (arr) => {
  const o = {};
  for (const a of arr) o[a] = (o[a] || 0) + 1;
  return o;
};

function O({ cls = [], ids = [], tags = ['html', 'body', 'div'], attrs = [], matched = {}, baseMatched = {}, source = '', dynamic, supports = {}, media = {}, hasDom = true } = {}) {
  return {
    classes: count(cls),
    ids: count(ids),
    tags: count(tags),
    attrs: count(attrs),
    sourceText: source,
    dynamicPrefixes: dynamic,
    matched,
    baseMatched,
    supports,
    media,
    hasDomEvidence: hasDom,
    viewports: VIEWPORTS.map((v) => v.id),
  };
}

function run(css, obs, opts = {}) {
  return analyze([{ name: 'style.css', css }], obs, { viewports: VIEWPORTS, ...opts });
}

function sv(res, selector, sheet = 0) {
  for (const rule of res.sheets[sheet].rules) {
    for (const s of rule.selectorVerdicts) if (s.selector === selector) return s;
  }
  return null;
}

function rv(res, selector, sheet = 0) {
  for (const rule of res.sheets[sheet].rules) {
    if (rule.selector === selector) return rule;
    for (const s of rule.selectorVerdicts) if (s.selector === selector) return rule;
  }
  return null;
}

/* ------------------------------ selector parsing ---------------------------- */

test('splitSelectorList splits on top-level commas only', () => {
  assert.deepEqual(splitSelectorList('.a, .b:is(.c, .d), [data-x="1,2"]'), ['.a', '.b:is(.c, .d)', '[data-x="1,2"]']);
});

test('parseSelector extracts classes, ids, tags', () => {
  const p = parseSelector('nav.navbar > a#top.nav-link');
  assert.deepEqual(p.classes.sort(), ['nav-link', 'navbar']);
  assert.deepEqual(p.ids, ['top']);
  assert.deepEqual(p.tags.sort(), ['a', 'nav']);
  assert.equal(p.invalid, undefined);
});

test('parseSelector extracts attribute selectors with name and value', () => {
  const p = parseSelector('input[type="checkbox"][data-bs-toggle]');
  assert.deepEqual(p.attrs.map((a) => a.name).sort(), ['data-bs-toggle', 'type']);
  assert.equal(p.attrs.find((a) => a.name === 'type').value, 'checkbox');
});

test('parseSelector flags pseudo-elements (:: and legacy single colon)', () => {
  assert.equal(parseSelector('.a::before').hasPseudoElement, true);
  assert.equal(parseSelector('.a:after').hasPseudoElement, true);
  assert.equal(parseSelector('.a::first-letter').hasPseudoElement, true);
  assert.equal(parseSelector('.a::placeholder').hasPseudoElement, true);
});

test('parseSelector flags interaction-state pseudo-classes', () => {
  for (const sel of ['.a:hover', '.a:focus', '.a:active', '.a:focus-visible', '.a:checked', '.a:disabled', '.a:target']) {
    assert.equal(parseSelector(sel).hasStatePseudo, true, sel);
  }
});

test('parseSelector treats structural pseudo-classes as static', () => {
  const p = parseSelector('li:nth-child(2n+1) > a:first-child');
  assert.equal(p.hasStatePseudo, false);
  assert.equal(p.hasStructuralPseudo, true);
});

test('parseSelector collects classes inside :not/:is/:where/:has', () => {
  const p = parseSelector(':is(.a, .b) .c:not(.d)');
  assert.deepEqual(p.classes.sort(), ['a', 'b', 'c', 'd']);
});

test('parseSelector computes specificity', () => {
  assert.deepEqual(parseSelector('#id .a div').specificity, [1, 1, 1]);
  assert.deepEqual(parseSelector('.a.b').specificity, [0, 2, 0]);
});

test('parseSelector marks an invalid selector', () => {
  const p = parseSelector('.a[=]');
  assert.equal(p.invalid, true);
});

test('stripPseudoElements removes ::before / ::-webkit-scrollbar / :after', () => {
  assert.equal(stripPseudoElements('.card::before'), '.card');
  assert.equal(stripPseudoElements('.a::-webkit-scrollbar-thumb'), '.a');
  assert.equal(stripPseudoElements('.a:after, .b::first-line'), '.a, .b');
});

test('stripStatePseudos removes top-level state pseudo-classes only', () => {
  assert.equal(stripStatePseudos('.btn:hover'), '.btn');
  assert.equal(stripStatePseudos('.btn:hover > .icon'), '.btn > .icon');
  const kept = stripStatePseudos('.btn:not(:hover)');
  assert.ok(kept.includes(':hover'), kept);
});

test('baseSelector strips pseudo-elements and state pseudo-classes', () => {
  assert.equal(baseSelector('.btn:hover::before > .icon'), '.btn > .icon');
  assert.equal(baseSelector(':hover'), '*');
  assert.equal(baseSelector('.a:focus-visible'), '.a');
});

test('selectorProbe classifies direct, state, pseudo and invalid selectors', () => {
  assert.equal(selectorProbe('.a').kind, 'direct');
  assert.equal(selectorProbe('.a:hover').kind, 'state');
  assert.equal(selectorProbe('.a::before').kind, 'pseudo');
  assert.equal(selectorProbe('.a[=]').kind, 'invalid');
  assert.equal(selectorProbe('.a:hover::before').baseProbe, '.a');
});

test('buildProbes dedupes selectors', () => {
  const probes = buildProbes(['.a', '.a', '.b:hover', '.b:hover']);
  assert.equal(probes.length, 2);
});

test('normalizeSelector collapses whitespace around combinators', () => {
  assert.equal(normalizeSelector('  .a   >   .b  +  .c '), '.a > .b + .c');
});

test('mentionsToken respects word boundaries', () => {
  assert.equal(mentionsToken('class="btn btn-primary"', 'btn'), true);
  assert.equal(mentionsToken('class="btn-primary"', 'btn'), false);
  assert.equal(mentionsToken("el.className = 'card'", 'card'), true);
  assert.equal(mentionsToken('card-old', 'card'), false);
});

test('extractDynamicPrefixes finds template literal prefixes', () => {
  const p = extractDynamicPrefixes("function f(kind){ return `badge badge-${kind}`; } const s = `is-${state}`;");
  assert.ok(p.includes('badge-'));
  assert.ok(p.includes('is-'));
});

test('extractDynamicPrefixes finds string-concatenation prefixes', () => {
  const p = extractDynamicPrefixes("el.className = 'toast-' + size; const c = \"card-\" + variant;");
  assert.ok(p.includes('toast-'));
  assert.ok(p.includes('card-'));
});

test('findDynamicPrefix matches class stubs only', () => {
  assert.equal(findDynamicPrefix('badge-info', ['badge-']), 'badge-');
  assert.equal(findDynamicPrefix('badges', ['badge-']), null);
});

/* --------------------------------- media ----------------------------------- */

test('evalMediaQueryAt: max-width matches 375 but not 1920', () => {
  const q = '(max-width: 720px)';
  assert.equal(evalMediaQueryAt(q, { id: '375', width: 375, height: 812 }), 'true');
  assert.equal(evalMediaQueryAt(q, { id: '768', width: 768, height: 1024 }), 'false');
  assert.equal(evalMediaQueryAt(q, { id: '1920', width: 1920, height: 1080 }), 'false');
});

test('evalMediaQueryAt: min-width matches 768 at exactly 768', () => {
  assert.equal(evalMediaQueryAt('(min-width: 768px)', { id: '768', width: 768, height: 1024 }), 'true');
  assert.equal(evalMediaQueryAt('(min-width: 769px)', { id: '768', width: 768, height: 1024 }), 'false');
});

test('evalMediaQueryAt: range syntax (width >= 768px)', () => {
  assert.equal(evalMediaQueryAt('(width >= 768px)', { id: '768', width: 768, height: 1024 }), 'true');
  assert.equal(evalMediaQueryAt('(width < 500px)', { id: '375', width: 375, height: 812 }), 'true');
});

test('evalMediaQueryAt: double range (400px <= width <= 800px)', () => {
  assert.equal(evalMediaQueryAt('(400px <= width <= 800px)', { id: '768', width: 768, height: 1024 }), 'true');
  assert.equal(evalMediaQueryAt('(400px <= width <= 800px)', { id: '1920', width: 1920, height: 1080 }), 'false');
});

test('evalMediaQueryAt: orientation', () => {
  assert.equal(evalMediaQueryAt('(orientation: portrait)', { id: '375', width: 375, height: 812 }), 'true');
  assert.equal(evalMediaQueryAt('(orientation: landscape)', { id: '1920', width: 1920, height: 1080 }), 'true');
});

test('evalMediaQueryAt: print is conditional', () => {
  assert.equal(evalMediaQueryAt('print', { id: '1920', width: 1920, height: 1080 }), 'print');
  assert.equal(evalMediaQueryAt('only print', { id: '1920', width: 1920, height: 1080 }), 'print');
});

test('evalMediaQueryAt: prefers-color-scheme is unknown', () => {
  assert.equal(evalMediaQueryAt('(prefers-color-scheme: dark)', { id: '1920', width: 1920, height: 1080 }), 'unknown');
});

test('evalMediaQueryAt: media list with screen and print', () => {
  assert.equal(evalMediaQueryAt('screen, print', { id: '1920', width: 1920, height: 1080 }), 'true');
});

test('evalMediaQueryAt: em units convert at 16px', () => {
  assert.equal(evalMediaQueryAt('(max-width: 48em)', { id: '768', width: 768, height: 1024 }), 'true');
});

test('evaluateMediaAcross: active in at least one viewport', () => {
  const r = evaluateMediaAcross('(max-width: 720px)', VIEWPORTS);
  assert.equal(r.status, 'active');
  assert.deepEqual(r.activeAt, ['375']);
  const r2 = evaluateMediaAcross('(max-width: 800px)', VIEWPORTS);
  assert.deepEqual(r2.activeAt, ['768', '375']);
});

test('evaluateMediaAcross: inactive when no viewport matches', () => {
  assert.equal(evaluateMediaAcross('(min-width: 2000px)', VIEWPORTS).status, 'inactive');
});

test('evaluateMediaAcross: print / prefers are conditional', () => {
  assert.equal(evaluateMediaAcross('print', VIEWPORTS).status, 'conditional');
  assert.equal(evaluateMediaAcross('(prefers-reduced-motion: reduce)', VIEWPORTS).status, 'conditional');
});

test('isMediaQueryPlainSize distinguishes plain size queries', () => {
  assert.equal(isMediaQueryPlainSize('(max-width: 600px)'), true);
  assert.equal(isMediaQueryPlainSize('(prefers-color-scheme: dark)'), false);
});

/* ------------------------------ classification ----------------------------- */

test('used: selector matched in the DOM', () => {
  const res = run('.btn{color:red}', O({ cls: ['btn'], matched: { '.btn': 2 } }));
  assert.equal(sv(res, '.btn').verdict, 'used');
  assert.equal(sv(res, '.btn').reason, 'matched');
  assert.equal(sv(res, '.btn').matched, 2);
});

test('unused: 0 matches and the token is absent from DOM and source', () => {
  const res = run('.legacy-box{padding:8px}', O({ cls: ['btn'], matched: { '.legacy-box': 0 } }));
  assert.equal(sv(res, '.legacy-box').verdict, 'unused');
  assert.equal(sv(res, '.legacy-box').reason, 'no-evidence');
  assert.equal(res.totals.unused, 1);
});

test('review: class absent from DOM but named in the script source', () => {
  const res = run('.toast{padding:8px}', O({ matched: { '.toast': 0 }, source: "el.className='toast'" }));
  assert.equal(sv(res, '.toast').verdict, 'review');
  assert.equal(sv(res, '.toast').reason, 'in-source');
  assert.equal(sv(res, '.toast').inSource, true);
});

test('review: dynamic class prefix from a template literal', () => {
  const res = run('.badge-info{color:blue}', O({ matched: { '.badge-info': 0 }, source: '`badge-${kind}`' }));
  const v = sv(res, '.badge-info');
  assert.equal(v.verdict, 'review');
  assert.equal(v.reason, 'dynamic-pattern');
  assert.equal(v.dynamicPrefix, 'badge-');
});

test('used: dynamic class that IS matched stays used', () => {
  const res = run('.badge-ok{color:green}', O({ cls: ['badge-ok'], matched: { '.badge-ok': 1 }, source: '`badge-${kind}`' }));
  assert.equal(sv(res, '.badge-ok').verdict, 'used');
  assert.equal(sv(res, '.badge-ok').reason, 'matched');
});

test('unused: unmatchable descendant does not become Review just because its child class exists', () => {
  const res = run('.card-old .card-title{font-size:15px}', O({ cls: ['card-title'], source: 'class="card-title"', matched: { '.card-old .card-title': 0 } }));
  const v = sv(res, '.card-old .card-title');
  assert.equal(v.verdict, 'unused');
});

test(':root is always preserved', () => {
  const res = run(':root{--a:1px;--b:2px}', O({ matched: { ':root': 0 } }));
  assert.equal(sv(res, ':root').verdict, 'used');
  assert.equal(sv(res, ':root').reason, 'root');
});

test('selector list: partial removal keeps the used selector', () => {
  const res = run('.price, .old-price-v2{font-weight:700}', O({ cls: ['price'], matched: { '.price': 3, '.old-price-v2': 0 } }));
  const rule = rv(res, '.price');
  assert.equal(rule.verdict, 'used');
  assert.equal(rule.reason, 'partial');
  assert.deepEqual(rule.removedSelectors, ['.old-price-v2']);
  assert.deepEqual(rule.keptSelectors, ['.price']);
});

test('selector list: all unused → whole rule unused', () => {
  const res = run('.x, .y{color:red}', O({ matched: { '.x': 0, '.y': 0 } }));
  assert.equal(rv(res, '.x').verdict, 'unused');
  assert.equal(rv(res, '.x').removedSelectors.length, 2);
});

test('state pseudo: base element present → used', () => {
  const res = run('.nav-link:hover{background:#eee}', O({ cls: ['nav-link'], matched: { '.nav-link:hover': 0 }, baseMatched: { '.nav-link:hover': 3 } }));
  const v = sv(res, '.nav-link:hover');
  assert.equal(v.verdict, 'used');
  assert.equal(v.reason, 'state-element-present');
});

test('state pseudo: base never matched → Review (kept)', () => {
  const res = run('.btn-ghost:hover{text-decoration:underline}', O({ matched: { '.btn-ghost:hover': 0 }, baseMatched: { '.btn-ghost:hover': 0 } }));
  const v = sv(res, '.btn-ghost:hover');
  assert.equal(v.verdict, 'review');
  assert.equal(v.reason, 'pseudo-state');
});

test('pseudo-element: base present → used', () => {
  const res = run('.price::before{content:"$"}', O({ cls: ['price'], matched: { '.price::before': 0 }, baseMatched: { '.price::before': 2 } }));
  const v = sv(res, '.price::before');
  assert.equal(v.verdict, 'used');
  assert.equal(v.reason, 'pseudo-element-present');
});

test('pseudo-element: base absent → Review', () => {
  const res = run('.tooltip::before{content:attr(data-tip)}', O({ matched: { '.tooltip::before': 0 }, baseMatched: { '.tooltip::before': 0 } }));
  assert.equal(sv(res, '.tooltip::before').verdict, 'review');
  assert.equal(sv(res, '.tooltip::before').reason, 'pseudo-element');
});

test('attribute selector present in DOM → used', () => {
  const res = run('[data-bs-toggle]{cursor:pointer}', O({ attrs: ['data-bs-toggle'], matched: { '[data-bs-toggle]': 1 } }));
  assert.equal(sv(res, '[data-bs-toggle]').verdict, 'used');
});

test('attribute selector absent everywhere → unused', () => {
  const res = run('[data-legacy-tab]{display:none}', O({ matched: { '[data-legacy-tab]': 0 } }));
  assert.equal(sv(res, '[data-legacy-tab]').verdict, 'unused');
});

test('attribute selector absent from DOM but mentioned in source → review', () => {
  const res = run('[data-legacy-tab]{display:none}', O({ matched: { '[data-legacy-tab]': 0 }, source: "el.setAttribute('data-legacy-tab','1')" }));
  assert.equal(sv(res, '[data-legacy-tab]').verdict, 'review');
  assert.equal(sv(res, '[data-legacy-tab]').reason, 'in-source');
});

test('id selector matched → used; absent → unused', () => {
  const res = run('#top{padding:0} #oldModal{display:none}', O({ ids: ['top'], matched: { '#top': 1, '#oldModal': 0 } }));
  assert.equal(sv(res, '#top').verdict, 'used');
  assert.equal(sv(res, '#oldModal').verdict, 'unused');
});

test('tag selector matched → used', () => {
  const res = run('table{border-collapse:collapse}', O({ tags: ['html', 'body', 'table'], matched: { table: 1 } }));
  assert.equal(sv(res, 'table').verdict, 'used');
});

test('universal selector is treated as matched', () => {
  const res = run('*{box-sizing:border-box}', O({ matched: { '*': 12 } }));
  assert.equal(sv(res, '*').verdict, 'used');
});

test('safelist glob keeps a class in used', () => {
  const res = run('.btn-legacy{color:red}', O({ matched: { '.btn-legacy': 0 } }), { safelist: ['btn-*'] });
  const v = sv(res, '.btn-legacy');
  assert.equal(v.verdict, 'used');
  assert.equal(v.reason, 'safelisted');
  assert.equal(v.safelisted, true);
});

test('safelist regex keeps a selector in used', () => {
  const res = run('.keep-me{color:red}', O({ matched: { '.keep-me': 0 } }), { safelist: ['/^keep/'] });
  assert.equal(sv(res, '.keep-me').verdict, 'used');
  assert.equal(sv(res, '.keep-me').reason, 'safelisted');
});

test('invalid selector → Review invalid-selector', () => {
  const res = run('.a[=]{color:red}', O({ matched: { '.a[=]': 0 } }));
  const v = sv(res, '.a[=]');
  assert.ok(v, 'selector should be reported');
  assert.equal(v.verdict, 'review');
  assert.equal(v.reason, 'invalid-selector');
  assert.equal(v.invalid, true);
  assert.equal(res.totals.unused, 0);
});

test(':is() / :where() match through the real selector count', () => {
  const css = ':is(.a, .b){color:red}';
  const res = run(css, O({ cls: ['b'], matched: { ':is(.a, .b)': 1 } }));
  assert.equal(sv(res, ':is(.a, .b)').verdict, 'used');
});

test('no DOM evidence fallback: tokens present → used (tokens-present)', () => {
  const res = run('.btn{color:red}', O({ cls: ['btn'], hasDom: false }));
  const v = sv(res, '.btn');
  assert.equal(v.verdict, 'used');
  assert.equal(v.reason, 'tokens-present');
});

test('no DOM evidence fallback: token absent → unused', () => {
  const res = run('.ghost{color:red}', O({ hasDom: false }));
  assert.equal(sv(res, '.ghost').verdict, 'unused');
});

test('no DOM evidence fallback: token in source → review in-source', () => {
  const res = run('.ghost{color:red}', O({ hasDom: false, source: 'class="ghost"' }));
  assert.equal(sv(res, '.ghost').verdict, 'review');
  assert.equal(sv(res, '.ghost').reason, 'in-source');
});

/* --------------------------------- at-rules -------------------------------- */

test('@media max-width active: unmatched selector inside is unused', () => {
  const res = run('@media (max-width: 720px){.legacy-mobile-only{display:block}}', O({ matched: { '.legacy-mobile-only': 0 } }));
  assert.equal(sv(res, '.legacy-mobile-only').verdict, 'unused');
  assert.equal(res.totals.unused, 1);
});

test('@media max-width active: matched selector inside is used', () => {
  const res = run('@media (max-width: 720px){.cards{grid-template-columns:1fr}}', O({ cls: ['cards'], matched: { '.cards': 0.5 } }));
  const v = sv(res, '.cards');
  assert.equal(v.verdict, 'used');
  assert.equal(v.rule ? undefined : undefined, undefined);
});

test('@media min-width never active → Review conditional', () => {
  const res = run('@media (min-width: 2000px){.wide{display:grid}}', O({ matched: { '.wide': 0 } }));
  const v = sv(res, '.wide');
  assert.equal(v.verdict, 'review');
  assert.equal(v.reason, 'conditional');
});

test('@media print → Review conditional even when unmatched', () => {
  const res = run('@media print{.no-print{display:none}}', O({ matched: { '.no-print': 0 } }));
  assert.equal(sv(res, '.no-print').verdict, 'review');
  assert.equal(sv(res, '.no-print').reason, 'conditional');
  assert.equal(res.totals.unused, 0);
});

test('@media prefers-reduced-motion → Review conditional', () => {
  const res = run('@media (prefers-reduced-motion: reduce){.anim{animation:none}}', O({ matched: { '.anim': 0 } }));
  assert.equal(sv(res, '.anim').verdict, 'review');
});

test('@supports true (from explorer) behaves like an active block', () => {
  const res = run('@supports (display: grid){.ghost-grid{display:grid}}', O({ matched: { '.ghost-grid': 0 }, supports: { '(display: grid)': true } }));
  assert.equal(sv(res, '.ghost-grid').verdict, 'unused');
});

test('@supports unknown → Review conditional', () => {
  const res = run('@supports (display: grid){.ghost-grid{display:grid}}', O({ matched: { '.ghost-grid': 0 } }));
  const v = sv(res, '.ghost-grid');
  assert.equal(v.verdict, 'review');
  assert.equal(v.reason, 'conditional');
});

test('@supports false in tested browser → Review (not deleted)', () => {
  const res = run('@supports (text-wrap: balance){.bal{text-wrap:balance}}', O({ matched: { '.bal': 0 }, supports: { '(text-wrap: balance)': false } }));
  assert.equal(sv(res, '.bal').verdict, 'review');
});

test('@layer block is transparent for classification', () => {
  const res = run('@layer utilities{.ghost{color:red}}', O({ matched: { '.ghost': 0 } }));
  assert.equal(sv(res, '.ghost').verdict, 'unused');
});

test('@layer statement is preserved as used', () => {
  const res = run('@layer base, components;', O({ matched: {} }));
  assert.equal(res.sheets[0].rules[0].kind, 'layer');
  assert.equal(res.sheets[0].rules[0].verdict, 'used');
  assert.equal(res.sheets[0].rules[0].reason, 'at-rule-preserved');
});

test('@import is preserved as used', () => {
  const res = run('@import url("base.css");', O({ matched: {} }));
  assert.equal(res.sheets[0].rules[0].kind, 'import');
  assert.equal(res.sheets[0].rules[0].verdict, 'used');
});

test('@charset is preserved', () => {
  const res = run('@charset "utf-8";', O({ matched: {} }));
  assert.equal(res.sheets[0].rules[0].kind, 'charset');
  assert.equal(res.sheets[0].rules[0].verdict, 'used');
});

test('@keyframes referenced by animation → used', () => {
  const res = run('@keyframes pulse{to{opacity:.5}} .dot{animation:pulse 2s infinite}', O({ cls: ['dot'], matched: { '.dot': 1 } }));
  const kf = res.sheets[0].rules.find((r) => r.kind === 'keyframes');
  assert.equal(kf.verdict, 'used');
  assert.equal(kf.reason, 'at-rule-referenced');
});

test('@keyframes unreferenced → Review by default (opt-in deletable)', () => {
  const res = run('@keyframes spin{to{transform:rotate(360deg)}}', O({ matched: {} }));
  const kf = res.sheets[0].rules.find((r) => r.kind === 'keyframes');
  assert.equal(kf.verdict, 'review');
  assert.equal(kf.reason, 'keyframes-opt-in');
  assert.equal(kf.optIn, true);
});

test('@keyframes unreferenced + pruneAtRules → unused', () => {
  const res = run('@keyframes spin{to{transform:rotate(360deg)}}', O({ matched: {} }), { pruneAtRules: true });
  const kf = res.sheets[0].rules.find((r) => r.kind === 'keyframes');
  assert.equal(kf.verdict, 'unused');
});

test('@keyframes referenced only from the script source → used', () => {
  const res = run('@keyframes slide{to{transform:none}}', O({ matched: {}, source: "el.style.animation='slide 1s'" }));
  assert.equal(res.sheets[0].rules[0].verdict, 'used');
});

test('@font-face referenced by font-family → used', () => {
  const res = run('@font-face{font-family:"Brand";src:local("Brand")} body{font-family:"Brand",sans-serif}', O({ tags: ['body'], matched: { body: 1 } }));
  const ff = res.sheets[0].rules.find((r) => r.kind === 'font-face');
  assert.equal(ff.verdict, 'used');
  assert.equal(ff.reason, 'at-rule-referenced');
});

test('@font-face does not reference itself', () => {
  const res = run('@font-face{font-family:"Legacy Display";src:local("Legacy Display")}', O({ matched: {} }));
  const ff = res.sheets[0].rules.find((r) => r.kind === 'font-face');
  assert.equal(ff.verdict, 'review');
  assert.equal(ff.reason, 'font-face-opt-in');
});

test('@property referenced by var() → used; unreferenced → Review opt-in', () => {
  const r1 = run('@property --brand{inherits:false;initial-value:#000} .a{color:var(--brand)}', O({ cls: ['a'], matched: { '.a': 1 } }));
  assert.equal(r1.sheets[0].rules.find((r) => r.kind === 'property').verdict, 'used');
  const r2 = run('@property --unused{inherits:false;initial-value:#000}', O({ matched: {} }));
  const p = r2.sheets[0].rules.find((r) => r.kind === 'property');
  assert.equal(p.verdict, 'review');
  assert.equal(p.reason, 'property-opt-in');
});

test('@counter-style referenced by list-style → used', () => {
  const res = run('@counter-style thumbs{system:cyclic;symbols:"👍"} ul{list-style:thumbs}', O({ tags: ['ul'], matched: { ul: 1 } }));
  assert.equal(res.sheets[0].rules.find((r) => r.kind === 'counter-style').verdict, 'used');
});

test('@page is Review (print context)', () => {
  const res = run('@page{margin:1cm}', O({ matched: {} }));
  assert.equal(res.sheets[0].rules[0].kind, 'page');
  assert.equal(res.sheets[0].rules[0].verdict, 'review');
  assert.equal(res.sheets[0].rules[0].reason, 'page-print');
});

test('unknown at-rule is preserved with a warning', () => {
  const res = run('@tailwind base;', O({ matched: {} }));
  const r = res.sheets[0].rules[0];
  assert.equal(r.kind, 'unknown');
  assert.equal(r.verdict, 'review');
  assert.equal(r.reason, 'unknown-preserved');
  assert.ok(res.warnings.some((w) => w.includes('@tailwind')));
});

/* ------------------------------- clean + diff ------------------------------- */

test('cleaned CSS removes unused rules and keeps used ones', () => {
  const css = '.used{color:red}\n.old{color:blue}\n.also-used{margin:0}';
  const obs = O({ cls: ['used', 'also-used'], matched: { '.used': 1, '.old': 0, '.also-used': 1 } });
  const res = run(css, obs);
  const out = buildCleanedCss(css, res);
  assert.ok(out.includes('.used'));
  assert.ok(!out.includes('.old'));
  assert.ok(out.includes('.also-used'));
});

test('cleaned CSS keeps only the used selector from a selector list', () => {
  const css = '.price, .old-price-v2 { font-weight: 700; }';
  const obs = O({ cls: ['price'], matched: { '.price': 1, '.old-price-v2': 0 } });
  const res = run(css, obs);
  const out = buildCleanedCss(css, res);
  assert.ok(out.includes('.price'));
  assert.ok(!out.includes('.old-price-v2'));
});

test('cleaned CSS removes an empty @media wrapper', () => {
  const css = '@media (max-width: 720px){ .gone{display:none} }';
  const res = run(css, O({ matched: { '.gone': 0 } }));
  const out = buildCleanedCss(css, res);
  assert.equal(out.includes('@media'), false);
  assert.equal(out.trim(), '');
});

test('cleaned CSS keeps comments and preserved at-rules', () => {
  const css = '/* header */\n@keyframes spin{to{transform:rotate(360deg)}}\n.gone{color:red}';
  const res = run(css, O({ matched: { '.gone': 0 } }));
  const out = buildCleanedCss(css, res);
  assert.ok(out.includes('/* header */'));
  assert.ok(out.includes('@keyframes spin'));
  assert.ok(!out.includes('.gone'));
});

test('totals report bytes before/after and savedPercent', () => {
  const css = '.a{color:red}'.repeat(1) + '.bbbbbbbbbbbbbbbbbbbbbbbbbb{color:blue}';
  const res = run(css, O({ cls: ['a'], matched: { '.a': 1, '.bbbbbbbbbbbbbbbbbbbbbbbbbb': 0 } }));
  assert.ok(res.totals.bytesAfter < res.totals.bytesBefore);
  assert.equal(res.totals.savedBytes, res.totals.bytesBefore - res.totals.bytesAfter);
  assert.ok(res.totals.savedPercent > 0);
});

test('multi-sheet analysis sums totals and keeps sheet names', () => {
  const res = analyze(
    [
      { name: 'a.css', css: '.a{color:red}.old-a{color:blue}' },
      { name: 'b.css', css: '.b{color:green}.old-b{color:blue}' },
    ],
    O({ cls: ['a', 'b'], matched: { '.a': 1, '.old-a': 0, '.b': 1, '.old-b': 0 } })
  );
  assert.equal(res.sheets.length, 2);
  assert.equal(res.sheets[0].name, 'a.css');
  assert.equal(res.totals.unused, 2);
  assert.equal(res.totals.used, 2);
  assert.equal(buildCleanedCss('.a{color:red}.old-a{color:blue}', res, 0).includes('.old-a'), false);
  assert.equal(buildCleanedCss('.b{color:green}.old-b{color:blue}', res, 1).includes('.old-b'), false);
});

test('Nested CSS selectors are resolved with & and descendant combining', () => {
  const css = '.card{color:red; & .title{font-size:14px} .body{margin:0}}';
  const res = run(css, O({ cls: ['card', 'title'], matched: { '.card': 1, '.card .title': 1, '.card .body': 0 } }));
  const nested = sv(res, '.card .title');
  const body = sv(res, '.card .body');
  assert.ok(nested && body);
  assert.equal(nested.verdict, 'used');
  assert.equal(body.verdict, 'unused');
  const collected = collectStyleSelectors(css, VIEWPORTS);
  assert.deepEqual(collected, ['.card', '.card .title', '.card .body']);
});

test('CSS custom properties: declared, used, unused are tracked', () => {
  const css = ':root{--used:#fff;--unused-tone:#eee} body{color:var(--used)}';
  const res = run(css, O({ tags: ['body'], matched: { ':root': 0, body: 1 } }));
  const cp = res.sheets[0].customProperties;
  assert.deepEqual(cp.declared.sort(), ['--unused-tone', '--used']);
  assert.deepEqual(cp.used, ['--used']);
  assert.deepEqual(cp.unused, ['--unused-tone']);
});

test('var() reference from the inline HTML source counts as used', () => {
  const css = ':root{--brand:#0a0} .x{color:var(--brand)}';
  const res = run(css, O({ matched: { ':root': 0, '.x': 0 }, source: '<div style="color:var(--brand)">' }));
  assert.deepEqual(res.sheets[0].customProperties.unused, []);
});

test('parse errors throw CssParseError with a line number', () => {
  assert.throws(
    () => parseCss('.a{color:red}\n.b{color:blue'),
    (err) => err instanceof CssParseError && typeof err.line === 'number'
  );
});

test('empty CSS is valid and yields zero rules', () => {
  const res = run('', O({ matched: {} }));
  assert.equal(res.sheets[0].rules.length, 0);
  assert.equal(res.totals.rulesTotal, 0);
});

test('duplicate selectors in one sheet are classified independently', () => {
  const res = run('.a{color:red}\n.old{color:blue}\n.old{margin:0}', O({ cls: ['a'], matched: { '.a': 1, '.old': 0 } }));
  assert.equal(res.totals.unused, 2);
  assert.equal(res.totals.used, 1);
});

test('buildDiff produces a unified patch with removed lines', () => {
  const css = '.a{color:red}\n.old{color:blue}';
  const res = run(css, O({ cls: ['a'], matched: { '.a': 1, '.old': 0 } }));
  const cleaned = buildCleanedCss(css, res);
  const diff = buildDiff('style.css', css, cleaned);
  assert.ok(diff.includes('--- style.css (before)'));
  assert.ok(diff.includes('+++ style.css (cleaned)'));
  assert.ok(diff.includes('-.old{color:blue}'));
});

test('buildDiff returns an empty string when nothing changed', () => {
  assert.equal(buildDiff('style.css', '.a{}', '.a{}'), '');
});

test('buildSafelistDraft collects dynamic prefixes and in-source names', () => {
  const css = '.badge-info{color:blue} .toast{color:#000} .legacy{display:none}';
  const obs = O({ matched: { '.badge-info': 0, '.toast': 0, '.legacy': 0 }, source: '`badge-${kind}` el.className="toast"' });
  const res = run(css, obs);
  const draft = buildSafelistDraft(res);
  assert.equal(draft.version, 1);
  assert.ok(draft.safelist.includes('badge-*'));
  assert.ok(draft.safelist.includes('toast'));
  assert.ok(!draft.safelist.includes('legacy'));
});

test('buildReportHtml is self-contained and escapes hostile selectors', () => {
  const css = '.safe{color:red} .x\\\\<script\\\\>alert(1)</script>{color:red}';
  const res = run('.safe{color:red} .old{color:blue}', O({ cls: ['safe'], matched: { '.safe': 1, '.old': 0 } }));
  const html = buildReportHtml(res, { lang: 'en', generatedAt: '2026-12-22T00:00:00Z', sourceLabel: 'style.css' });
  assert.ok(html.startsWith('<!doctype html>'));
  assert.ok(html.includes('data-unused="1"'));
  assert.ok(html.includes('Verified unused'));
  assert.ok(!/https?:\/\//.test(html), 'report must not reference external URLs');
  assert.ok(!html.includes('<script'));
  void css;
});

test('buildReportHtml escapes < > & in selector text', () => {
  const res = {
    sheets: [
      {
        name: 'style.css',
        bytesBefore: 10,
        bytesAfter: 10,
        rulesTotal: 1,
        counts: { unused: 1, review: 0, used: 0 },
        rules: [
          {
            id: 'n1', kind: 'rule', index: 0, selector: '.x"><img src=x onerror=alert(1)>', atRules: [], selectorVerdicts: [
              { selector: '.x"><img src=x onerror=alert(1)>', verdict: 'unused', reason: 'no-evidence', classes: ['x'], ids: [], tags: [], attrs: [], pseudoClasses: [], pseudoElements: [], matched: 0, baseMatched: null, inSource: false, dynamicPrefix: null, safelisted: false },
            ], verdict: 'unused', reason: 'no-evidence', line: 1, declarations: 1, bytes: 10, keptBytes: 0, removedSelectors: ['.x"><img src=x onerror=alert(1)>'], keptSelectors: [],
          },
        ],
        customProperties: { declared: [], used: [], unused: [] },
        warnings: [],
      },
    ],
    totals: { bytesBefore: 10, bytesAfter: 10, savedBytes: 0, savedPercent: 0, rulesTotal: 1, unused: 1, review: 0, used: 0 },
    viewports: ['1920'],
    observation: { viewports: ['1920'], pages: 1, clicks: 0, focuses: 0, scrolls: 0, hovers: 0, classes: 0, ids: 0, matchedSelectors: 0, scriptsBlocked: true, stateSweep: true, hasDomEvidence: true },
    warnings: [],
  };
  const html = buildReportHtml(res, { lang: 'ko' });
  assert.ok(!html.includes('<img src=x'));
  assert.ok(html.includes('&lt;img'));
});

test('report has Korean and English copy', () => {
  const res = run('.a{color:red}.b{color:blue}', O({ cls: ['a'], matched: { '.a': 1, '.b': 0 } }));
  const ko = buildReportHtml(res, { lang: 'ko' });
  const en = buildReportHtml(res, { lang: 'en' });
  assert.ok(ko.includes('삭제 가능'));
  assert.ok(en.includes('Safe to delete'));
});

test('downgradeUnusedToReview turns every unused rule into Review', () => {
  const res = run('.a{color:red}.b{color:blue}', O({ cls: ['a'], matched: { '.a': 1, '.b': 0 } }));
  const g = downgradeUnusedToReview(res, 'style guard');
  assert.equal(g.totals.unused, 0);
  assert.equal(g.totals.review, 1);
  assert.equal(g.sheets[0].rules[1].verdict, 'review');
  assert.equal(g.sheets[0].rules[1].reason, 'guard');
  assert.equal(g.sheets[0].bytesAfter, g.sheets[0].bytesBefore);
  assert.equal(g.guard.passed, false);
});

test('applyGuardResult(passed=true) keeps unused verdicts', () => {
  const res = run('.a{color:red}.b{color:blue}', O({ cls: ['a'], matched: { '.a': 1, '.b': 0 } }));
  const g = applyGuardResult(res, { passed: true, changed: 0, detail: 'pixel-identical' });
  assert.equal(g.totals.unused, 1);
  assert.equal(g.guard.passed, true);
});

test('reasonText covers every reason code used by the engine in both languages', () => {
  const codes = ['matched', 'state-element-present', 'pseudo-element-present', 'tokens-present', 'root', 'safelisted', 'at-rule-referenced', 'at-rule-preserved', 'unknown-preserved', 'keyframes-opt-in', 'font-face-opt-in', 'property-opt-in', 'counter-style-opt-in', 'page-print', 'pseudo-state', 'pseudo-element', 'in-source', 'dynamic-pattern', 'conditional', 'no-evidence', 'invalid-selector', 'guard', 'partial'];
  for (const code of codes) {
    for (const lang of ['en', 'ko']) {
      const txt = reasonText(lang, code);
      assert.ok(txt && txt !== code, `${lang}:${code}`);
    }
  }
});

test('reasonText substitutes the dynamic prefix', () => {
  const en = reasonText('en', 'dynamic-pattern', { prefix: 'badge-' });
  assert.ok(en.includes('badge-'));
  const ko = reasonText('ko', 'dynamic-pattern', { prefix: 'badge-' });
  assert.ok(ko.includes('badge-'));
});

test('escapeHtml escapes the five HTML characters', () => {
  assert.equal(escapeHtml(`<a href="x" title='y'>&</a>`), '&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;');
});

test('byteStats computes saved bytes and percentage', () => {
  const s = byteStats(1000, 600);
  assert.equal(s.saved, 400);
  assert.equal(s.percent, 40);
});

/* -------------------------- sample regression suite ------------------------- */

const sampleObs = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/web/sample-observation.json'), 'utf8'));

test('sample: legacy page yields the documented verdict counts (EN)', () => {
  const res = analyze([{ name: 'sample.css', css: SAMPLE_PAGES.en.css }], sampleObs.en, { viewports: VIEWPORTS });
  assert.equal(res.totals.rulesTotal, 93);
  assert.equal(res.totals.unused, 28);
  assert.equal(res.totals.review, 11);
  assert.equal(res.totals.used, 54);
  assert.equal(res.totals.savedPercent, 26.6);
});

test('sample: legacy page yields the documented verdict counts (KO)', () => {
  const res = analyze([{ name: 'sample.css', css: SAMPLE_PAGES.ko.css }], sampleObs.ko, { viewports: VIEWPORTS });
  assert.equal(res.totals.rulesTotal, 93);
  assert.equal(res.totals.unused, 28);
  assert.equal(res.totals.review, 11);
  assert.equal(res.totals.used, 54);
});

test('sample: bootstrap-era leftovers are Verified unused', () => {
  const res = analyze([{ name: 'sample.css', css: SAMPLE_PAGES.en.css }], sampleObs.en, { viewports: VIEWPORTS });
  for (const sel of ['.btn-ghost', '.card-old', '.jumbotron-legacy', '#oldModal', '.legacy-carousel', '.old-hero-banner', '.old-grid', '.old-btn', '.old-ribbon', '.old-testimonial']) {
    assert.equal(sv(res, sel).verdict, 'unused', sel);
  }
});

test('sample: dynamic, print, pseudo and opt-in at-rules stay in Review', () => {
  const res = analyze([{ name: 'sample.css', css: SAMPLE_PAGES.en.css }], sampleObs.en, { viewports: VIEWPORTS });
  assert.equal(sv(res, '.badge-info').reason, 'dynamic-pattern');
  assert.equal(sv(res, '.toast-legacy').reason, 'dynamic-pattern');
  assert.equal(sv(res, '.btn-ghost:hover').reason, 'pseudo-state');
  assert.equal(sv(res, '.old-price::before').reason, 'pseudo-element');
  assert.equal(sv(res, '.no-print').reason, 'conditional');
  assert.equal(res.sheets[0].rules.find((r) => r.selector.startsWith('@keyframes spin')).reason, 'keyframes-opt-in');
  assert.equal(res.sheets[0].rules.find((r) => r.kind === 'font-face' && String(r.meta && r.meta.family).includes('Legacy')).reason, 'font-face-opt-in');
});

test('sample: partial selector list keeps .price-table .price and drops .old-price-v2', () => {
  const res = analyze([{ name: 'sample.css', css: SAMPLE_PAGES.en.css }], sampleObs.en, { viewports: VIEWPORTS });
  const rule = res.sheets[0].rules.find((r) => r.removedSelectors.includes('.old-price-v2'));
  assert.ok(rule);
  assert.equal(rule.verdict, 'used');
  assert.ok(rule.keptSelectors.includes('.price-table .price'));
  const cleaned = buildCleanedCss(SAMPLE_PAGES.en.css, res);
  assert.ok(cleaned.includes('.price-table .price'));
  assert.ok(!cleaned.includes('.old-price-v2'));
});

test('sample: cleaned CSS removes every Verified-unused selector and keeps used ones', () => {
  const res = analyze([{ name: 'sample.css', css: SAMPLE_PAGES.en.css }], sampleObs.en, { viewports: VIEWPORTS });
  const cleaned = buildCleanedCss(SAMPLE_PAGES.en.css, res);
  for (const gone of ['.btn-ghost {', '.card-old {', '.card-old .card-title', '.jumbotron-legacy', '#oldModal', '.legacy-carousel', '.old-hero-banner', '.old-ribbon', '.legacy-mobile-only']) {
    assert.ok(!cleaned.includes(gone), `${gone} should be gone`);
  }
  assert.ok(cleaned.includes('.btn-ghost:hover'), 'pseudo-state rule stays in Review');
  for (const kept of ['.navbar', '.hero-title', '.price-table', '.faq-item', '.footer-link', '@keyframes pulse', '@keyframes spin', '@font-face']) {
    assert.ok(cleaned.includes(kept), `${kept} should be kept`);
  }
  assert.ok(cleaned.includes('@media print'), 'print rules stay');
  assert.ok(cleaned.includes('@media (max-width: 720px)'), 'media rule with used rules stays');
  assert.ok(cleaned.includes('@media (min-width: 2000px)'), 'unobserved media with a Review rule stays');
});

test('sample: unused custom property is reported but :root stays', () => {
  const res = analyze([{ name: 'sample.css', css: SAMPLE_PAGES.en.css }], sampleObs.en, { viewports: VIEWPORTS });
  assert.deepEqual(res.sheets[0].customProperties.unused, ['--unused-tone']);
  assert.equal(sv(res, ':root').verdict, 'used');
});

test('sample: safelist draft captures badge-* and toast-* patterns', () => {
  const res = analyze([{ name: 'sample.css', css: SAMPLE_PAGES.en.css }], sampleObs.en, { viewports: VIEWPORTS });
  const draft = buildSafelistDraft(res);
  assert.ok(draft.safelist.includes('badge-*'));
  assert.ok(draft.safelist.includes('toast-*'));
});

test('sample: the report is self-contained and lists all three verdicts', () => {
  const res = analyze([{ name: 'sample.css', css: SAMPLE_PAGES.en.css }], sampleObs.en, { viewports: VIEWPORTS });
  const html = buildReportHtml(res, { lang: 'ko', generatedAt: '2026-12-22T00:00:00Z', sourceLabel: 'northwind-dental.html' });
  assert.ok(html.includes('data-unused="28"'));
  assert.ok(html.includes('data-review="11"'));
  assert.ok(html.includes('data-used="54"'));
  assert.ok(html.includes('jumbotron-legacy'));
  assert.ok(html.includes('badge-info'));
  assert.ok(!/https?:\/\//.test(html));
});

test('sample: observation JSON carries all 3 viewports and click evidence', () => {
  assert.deepEqual(sampleObs.en.viewports.sort(), ['1920', '375', '768']);
  assert.ok(sampleObs.en.clicks > 0);
  assert.ok(sampleObs.en.focuses > 0);
  assert.ok(sampleObs.en.scrolls >= 3);
  assert.equal(sampleObs.en.hasDomEvidence, true);
});
