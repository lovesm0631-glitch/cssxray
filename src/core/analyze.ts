// CSS X-Ray — core classification engine.
// postcss AST → rule/selector verdicts (unused = Verified unused, review, used) + cleaned CSS.
import postcss from 'postcss';
import type { Root } from 'postcss';
import {
  parseSelector,
  splitSelectorList,
  baseSelector,
  extractDynamicPrefixes,
  findDynamicPrefix,
  type ParsedSelector,
} from './selector';
import { evaluateMediaAcross } from './media';
import {
  byteLength,
  mentionsToken,
  normalizeSelector,
  uniq,
  escapeRegExp,
} from './util';
import type {
  AnalyzeOptions,
  AnalysisResult,
  AnalysisTotals,
  Observation,
  ObservationSummary,
  RuleKind,
  RuleVerdict,
  SafelistFile,
  SelectorVerdict,
  SheetReport,
  Verdict,
  Viewport,
} from './types';
import { DEFAULT_VIEWPORTS } from './types';

/* ------------------------------- parse error ------------------------------- */

export class CssParseError extends Error {
  line: number;
  column: number;
  reason: string;
  constructor(reason: string, line: number, column: number) {
    super(`${reason} (line ${line}, column ${column})`);
    this.name = 'CssParseError';
    this.reason = reason;
    this.line = line;
    this.column = column;
  }
}

export function parseCss(css: string): Root {
  try {
    return postcss.parse(css || '', { from: undefined });
  } catch (err: any) {
    const line = Number(err && err.line) || 1;
    const column = Number(err && err.column) || 1;
    const reason = String((err && err.reason) || (err && err.message) || 'CSS syntax error');
    throw new CssParseError(reason, line, column);
  }
}

/* ----------------------------- safelist matching --------------------------- */

export function normalizeSafelist(input?: SafelistFile | string[] | null): string[] {
  if (!input) return [];
  if (Array.isArray(input)) return input.map(String).filter(Boolean);
  if (typeof input === 'object' && Array.isArray(input.safelist)) return input.safelist.map(String).filter(Boolean);
  return [];
}

export function globToRegExp(pattern: string): RegExp {
  const body = pattern
    .split('*')
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');
  return new RegExp(`^${body}$`);
}

function matchesPattern(pattern: string, candidates: string[]): boolean {
  const p = String(pattern || '').trim();
  if (!p) return false;
  if (p.startsWith('/') && p.lastIndexOf('/') > 0) {
    const last = p.lastIndexOf('/');
    try {
      const re = new RegExp(p.slice(1, last), p.slice(last + 1));
      return candidates.some((c) => re.test(c));
    } catch {
      return false;
    }
  }
  const re = globToRegExp(p);
  return candidates.some((c) => re.test(c));
}

export function isSafelisted(info: ParsedSelector, patterns: string[]): boolean {
  if (!patterns.length) return false;
  const candidates: string[] = [info.selector];
  for (const c of info.classes) candidates.push(c, `.${c}`);
  for (const id of info.ids) candidates.push(id, `#${id}`);
  for (const t of info.tags) candidates.push(t);
  for (const a of info.attrs) candidates.push(a.name);
  const norm = normalizeSelector(info.selector);
  if (norm && !candidates.includes(norm)) candidates.push(norm);
  return patterns.some((p) => matchesPattern(p, candidates));
}

/* ------------------------------- observation ------------------------------- */

export function normalizeObservation(input?: Partial<Observation> | null): Observation {
  const i = input || {};
  const sourceText = String(i.sourceText || '');
  const matched = i.matched || {};
  const classes = i.classes || {};
  const hasDomEvidence =
    i.hasDomEvidence !== undefined
      ? !!i.hasDomEvidence
      : Object.keys(matched).length > 0 || Object.keys(classes).length > 0 || Object.keys(i.baseMatched || {}).length > 0;
  return {
    classes,
    ids: i.ids || {},
    tags: i.tags || {},
    attrs: i.attrs || {},
    attrValues: i.attrValues || {},
    matched,
    baseMatched: i.baseMatched || {},
    invalidSelectors: i.invalidSelectors || [],
    sourceText,
    dynamicPrefixes: i.dynamicPrefixes !== undefined ? i.dynamicPrefixes : extractDynamicPrefixes(sourceText),
    viewports: i.viewports || [],
    media: i.media || {},
    supports: i.supports || {},
    clicks: i.clicks || 0,
    focuses: i.focuses || 0,
    scrolls: i.scrolls || 0,
    hovers: i.hovers || 0,
    pages: i.pages || 0,
    scriptsBlocked: !!i.scriptsBlocked,
    stateSweep: !!i.stateSweep,
    hasDomEvidence,
  };
}

/* ------------------------------ selector lists ----------------------------- */

export function resolveNestedSelectors(parent: string[], childText: string): string[] {
  const children = splitSelectorList(childText);
  if (!parent) return children;
  const out: string[] = [];
  for (const p of parent) {
    for (const c of children) {
      if (c.includes('&')) out.push(c.replace(/&/g, p).trim());
      else if (c === '') continue;
      else out.push(`${p} ${c}`.trim());
    }
  }
  return out;
}

type AtCategory =
  | { role: 'record'; kind: RuleKind }
  | { role: 'container'; kind: 'layer' | 'media' | 'supports' | 'conditional' };

function keyframeAt(name: string): boolean {
  return name === 'keyframes' || name === '-webkit-keyframes' || name === '-moz-keyframes' || name === '-o-keyframes';
}

function atCategory(node: any): AtCategory {
  const name = String(node.name || '').toLowerCase();
  if (keyframeAt(name)) return { role: 'record', kind: 'keyframes' };
  if (name === 'font-face') return { role: 'record', kind: 'font-face' };
  if (name === 'property') return { role: 'record', kind: 'property' };
  if (name === 'charset') return { role: 'record', kind: 'charset' };
  if (name === 'namespace') return { role: 'record', kind: 'namespace' };
  if (name === 'import') return { role: 'record', kind: 'import' };
  if (name === 'page') return { role: 'record', kind: 'page' };
  if (name === 'counter-style') return { role: 'record', kind: 'counter-style' };
  if (name === 'layer') {
    return node.nodes && node.nodes.length > 0
      ? { role: 'container', kind: 'layer' }
      : { role: 'record', kind: 'layer' };
  }
  if (name === 'media') return { role: 'container', kind: 'media' };
  if (name === 'supports') return { role: 'container', kind: 'supports' };
  if (
    name === 'container' ||
    name === 'scope' ||
    name === 'document' ||
    name === '-moz-document' ||
    name === 'starting-style' ||
    name === 'view-transition' ||
    name === 'position-try'
  ) {
    return { role: 'container', kind: 'conditional' };
  }
  return { role: 'record', kind: 'unknown' };
}

interface Cond {
  code: string;
  label: string;
}

/** Collect every resolved selector (style rules) from a stylesheet — used to build DOM probes. */
export function collectStyleSelectors(css: string, viewports: Viewport[] = DEFAULT_VIEWPORTS): string[] {
  const root = parseCss(css);
  const out: string[] = [];

  function visit(container: any, env: { conds: Cond[]; parent: string[] | null }) {
    for (const node of container.nodes || []) {
      if (node.type !== 'rule' && node.type !== 'atrule') continue;
      if (node.type === 'rule') {
        const resolved = env.parent ? resolveNestedSelectors(env.parent, node.selector) : splitSelectorList(node.selector);
        for (const s of resolved) out.push(s);
        visit(node, { conds: env.conds, parent: resolved });
        continue;
      }
      const cat = atCategory(node);
      if (cat.role === 'record') continue;
      let conds = env.conds;
      if (cat.kind === 'media') {
        const ev = evaluateMediaAcross(node.params || '', viewports);
        if (ev.status !== 'active') conds = [...conds, { code: ev.status === 'inactive' ? 'media-unmatched' : 'conditional', label: `@media ${node.params}` }];
      } else if (cat.kind === 'supports') {
        conds = [...conds, { code: 'supports', label: `@supports ${node.params}` }];
      } else if (cat.kind === 'conditional') {
        conds = [...conds, { code: 'conditional', label: `@${node.name} ${node.params || ''}`.trim() }];
      }
      visit(node, { conds, parent: env.parent });
    }
  }
  visit(root, { conds: [], parent: null });
  return uniq(out);
}

/* --------------------------------- scanning -------------------------------- */

interface Scan {
  animationText: string;
  fontUsageText: string;
  listStyleText: string;
  allValuesText: string;
  declaredCustom: string[];
  usedCustom: string[];
  normalizedSource: string;
  sourceLower: string;
}

function walkDecls(container: any, cb: (decl: any, rule: any, atName: string) => void, rule: any = null, atName = ''): void {
  for (const node of container.nodes || []) {
    if (node.type === 'decl') cb(node, rule, atName);
    else if (node.type === 'rule') walkDecls(node, cb, node, atName);
    else if (node.type === 'atrule' && node.nodes) walkDecls(node, cb, rule, String(node.name || '').toLowerCase());
  }
}

function scanCss(root: Root, observation: Observation): Scan {
  const animation: string[] = [];
  const fontUsage: string[] = [];
  const listStyle: string[] = [];
  const allValues: string[] = [];
  const declared = new Set<string>();
  const used = new Set<string>();

  walkDecls(root, (decl, _rule, atName) => {
    const prop = String(decl.prop || '').toLowerCase();
    const value = String(decl.value || '');
    allValues.push(`${prop}:${value}`);
    if (prop.startsWith('animation')) animation.push(value);
    // A @font-face declaration is a definition, not a usage — don't let it reference itself.
    if (atName !== 'font-face' && (prop === 'font-family' || prop === 'font' || prop === 'font-feature-settings')) fontUsage.push(value);
    if (prop === 'list-style' || prop === 'list-style-type' || prop === 'list-style-image') listStyle.push(value);
    if (prop.startsWith('--')) declared.add(prop.trim());
    const re = /var\(\s*(--[\w-]+)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(value))) used.add(m[1]);
  });
  // var() references in the page source (inline styles) count as used too.
  const srcRe = /var\(\s*(--[\w-]+)/g;
  let m: RegExpExecArray | null;
  while ((m = srcRe.exec(observation.sourceText))) used.add(m[1]);

  const source = observation.sourceText || '';
  return {
    animationText: animation.join(' \n '),
    fontUsageText: fontUsage.join(' \n '),
    listStyleText: listStyle.join(' \n '),
    allValuesText: allValues.join(' \n '),
    declaredCustom: Array.from(declared).sort(),
    usedCustom: Array.from(used).sort(),
    normalizedSource: source,
    sourceLower: source.toLowerCase(),
  };
}

/* ----------------------------- selector verdict ---------------------------- */

interface ClassifyCtx {
  obs: Observation;
  safelist: string[];
  conds: Cond[];
  scan: Scan;
  pruneAtRules: boolean;
}

function presentTokens(info: ParsedSelector, obs: Observation): { allPresent: boolean; anyInSource: boolean; dynamicPrefix: string | null } {
  let allPresent = true;
  let anyInSource = false;
  let dynamicPrefix: string | null = null;
  const source = obs.sourceText || '';

  for (const cls of info.classes) {
    if (!(obs.classes[cls] > 0)) allPresent = false;
    if (mentionsToken(source, cls)) anyInSource = true;
    if (!dynamicPrefix) dynamicPrefix = findDynamicPrefix(cls, obs.dynamicPrefixes);
  }
  for (const id of info.ids) {
    if (!(obs.ids[id] > 0)) allPresent = false;
    if (mentionsToken(source, id)) anyInSource = true;
  }
  for (const attr of info.attrs) {
    if (!(obs.attrs[attr.name] > 0)) allPresent = false;
    if (mentionsToken(source, attr.name)) anyInSource = true;
  }
  for (const tag of info.tags) {
    if (!(obs.tags[tag] > 0)) {
      // tag selectors: fall back to the source markup
      if (!new RegExp(`<\\s*${escapeRegExp(tag)}(?=[\\s/>])`, 'i').test(source)) allPresent = false;
    }
  }
  return { allPresent, anyInSource, dynamicPrefix };
}

interface TokenSupply {
  /** every token that is missing from the DOM can still come from the source or a dynamic pattern */
  allPossible: boolean;
  anyMissing: boolean;
  anyDynamic: string | null;
  anySource: boolean;
}

/**
 * For the tokens this selector needs that are NOT in the observed DOM, can the page source
 * (HTML / inline script text) or a dynamic prefix still supply them? If any missing token
 * cannot be supplied, the selector is statically unmatchable → Verified unused.
 */
function tokenSupply(info: ParsedSelector, obs: Observation): TokenSupply {
  const source = obs.sourceText || '';
  let allPossible = true;
  let anyMissing = false;
  let anyDynamic: string | null = null;
  let anySource = false;
  for (const cls of info.classes) {
    if (obs.classes[cls] > 0) continue;
    anyMissing = true;
    const dp = findDynamicPrefix(cls, obs.dynamicPrefixes);
    if (dp) {
      if (!anyDynamic) anyDynamic = dp;
    } else if (mentionsToken(source, cls)) anySource = true;
    else allPossible = false;
  }
  for (const id of info.ids) {
    if (obs.ids[id] > 0) continue;
    anyMissing = true;
    if (mentionsToken(source, id)) anySource = true;
    else allPossible = false;
  }
  for (const attr of info.attrs) {
    if (obs.attrs[attr.name] > 0) continue;
    anyMissing = true;
    if (mentionsToken(source, attr.name)) anySource = true;
    else allPossible = false;
  }
  for (const tag of info.tags) {
    if (obs.tags[tag] > 0) continue;
    anyMissing = true;
    if (new RegExp(`<\\s*${escapeRegExp(tag)}(?=[\\s/>])`, 'i').test(source)) anySource = true;
    else allPossible = false;
  }
  return { allPossible, anyMissing, anyDynamic, anySource };
}

function classifySelector(info: ParsedSelector, ctx: ClassifyCtx): SelectorVerdict {
  const { obs, conds } = ctx;
  const key = info.selector.trim();
  const base: SelectorVerdict = {
    selector: info.selector,
    verdict: 'used',
    reason: 'matched',
    classes: info.classes,
    ids: info.ids,
    tags: info.tags,
    attrs: info.attrs.map((a) => a.name),
    pseudoClasses: info.pseudoClasses,
    pseudoElements: info.pseudoElements,
    matched: null,
    baseMatched: null,
    inSource: false,
    dynamicPrefix: null,
    safelisted: false,
  };

  if (info.invalid) return { ...base, verdict: 'review', reason: 'invalid-selector', invalid: true };

  const source = obs.sourceText || '';
  let inSource = false;
  for (const cls of info.classes) if (!inSource && mentionsToken(source, cls)) inSource = true;
  for (const id of info.ids) if (!inSource && mentionsToken(source, id)) inSource = true;
  for (const a of info.attrs) if (!inSource && mentionsToken(source, a.name)) inSource = true;
  let dynamicPrefix: string | null = null;
  for (const cls of info.classes) {
    if (!dynamicPrefix) dynamicPrefix = findDynamicPrefix(cls, obs.dynamicPrefixes);
  }
  const out: SelectorVerdict = { ...base, inSource, dynamicPrefix };

  if (isSafelisted(info, ctx.safelist)) return { ...out, verdict: 'used', reason: 'safelisted', safelisted: true };
  if (info.hasRoot) return { ...out, verdict: 'used', reason: 'root' };

  const hasDirect = Object.prototype.hasOwnProperty.call(obs.matched, key);
  const hasBase = Object.prototype.hasOwnProperty.call(obs.baseMatched, key);
  const matched = hasDirect ? obs.matched[key] || 0 : null;
  const baseMatched = hasBase ? obs.baseMatched[key] || 0 : null;
  out.matched = matched;
  out.baseMatched = baseMatched;

  const pseudoKind = info.hasPseudoElement ? 'pseudo' : info.hasStatePseudo ? 'state' : null;

  if (pseudoKind) {
    // Real match (e.g. :focus was active, :checked toggled, :target jumped) → used.
    if (hasDirect && matched! > 0) return { ...out, verdict: 'used', reason: 'matched' };
    // Base element present? → the state/pseudo rule can apply when that state occurs → used.
    if (hasBase && baseMatched! > 0) {
      return { ...out, verdict: 'used', reason: pseudoKind === 'pseudo' ? 'pseudo-element-present' : 'state-element-present' };
    }
    if (!hasBase && !hasDirect) {
      // No DOM evidence: token fallback on the base selector.
      const baseInfo = parseSelector(baseSelector(info.selector, info));
      const baseSupply = tokenSupply(baseInfo, obs);
      if (!baseSupply.anyMissing) {
        return { ...out, verdict: 'used', reason: pseudoKind === 'pseudo' ? 'pseudo-element-present' : 'state-element-present' };
      }
      if (baseSupply.allPossible) {
        if (baseSupply.anyDynamic || dynamicPrefix) return { ...out, verdict: 'review', reason: 'dynamic-pattern', dynamicPrefix: baseSupply.anyDynamic || dynamicPrefix };
        if (baseSupply.anySource || inSource) return { ...out, verdict: 'review', reason: 'in-source' };
      }
      if (conds.length) return { ...out, verdict: 'review', reason: 'conditional' };
      return { ...out, verdict: 'review', reason: pseudoKind === 'pseudo' ? 'pseudo-element' : 'pseudo-state' };
    }
    // DOM evidence says base never matched (or no base probe): state pseudo stays in Review by default.
    if (dynamicPrefix) return { ...out, verdict: 'review', reason: 'dynamic-pattern' };
    if (inSource) return { ...out, verdict: 'review', reason: 'in-source' };
    if (conds.length) return { ...out, verdict: 'review', reason: 'conditional' };
    return { ...out, verdict: 'review', reason: pseudoKind === 'pseudo' ? 'pseudo-element' : 'pseudo-state' };
  }

  if (hasDirect) {
    if (matched! > 0) return { ...out, verdict: 'used', reason: 'matched' };
    // 0 matches across every viewport / state that was explored.
    const supply = tokenSupply(info, obs);
    if (supply.anyMissing && supply.allPossible) {
      if (supply.anyDynamic) {
        return { ...out, verdict: 'review', reason: 'dynamic-pattern', dynamicPrefix: supply.anyDynamic, inSource: inSource || supply.anySource };
      }
      if (supply.anySource) return { ...out, verdict: 'review', reason: 'in-source', inSource: true };
    }
    if (conds.length) return { ...out, verdict: 'review', reason: 'conditional' };
    return { ...out, verdict: 'unused', reason: 'no-evidence' };
  }

  // Token fallback (no DOM observation for this selector).
  const tokens = presentTokens(info, obs);
  if (!supplyHasMissing(info, obs)) return { ...out, verdict: 'used', reason: 'tokens-present' };
  const supply = tokenSupply(info, obs);
  if (supply.allPossible) {
    if (supply.anyDynamic) {
      return { ...out, verdict: 'review', reason: 'dynamic-pattern', dynamicPrefix: dynamicPrefix || supply.anyDynamic, inSource: inSource || supply.anySource };
    }
    if (supply.anySource) return { ...out, verdict: 'review', reason: 'in-source', inSource: true };
  }
  void tokens;
  if (conds.length) return { ...out, verdict: 'review', reason: 'conditional' };
  return { ...out, verdict: 'unused', reason: 'no-evidence' };
}

function supplyHasMissing(info: ParsedSelector, obs: Observation): boolean {
  const source = obs.sourceText || '';
  for (const cls of info.classes) if (!(obs.classes[cls] > 0)) return true;
  for (const id of info.ids) if (!(obs.ids[id] > 0)) return true;
  for (const a of info.attrs) if (!(obs.attrs[a.name] > 0)) return true;
  for (const tag of info.tags) {
    if (obs.tags[tag] > 0) continue;
    if (!new RegExp(`<\\s*${escapeRegExp(tag)}(?=[\\s/>])`, 'i').test(source)) return true;
  }
  return false;
}

/* --------------------------------- records -------------------------------- */

export interface SheetInput {
  name: string;
  css: string;
}

interface SheetCollect {
  report: SheetReport;
  cleaned: string;
  keptBytes: number[];
  records: RuleVerdict[];
}

interface CollectEnv {
  at: string[];
  conds: Cond[];
  parentSelectors: string[] | null;
}

function byteCount(s: string): number {
  return byteLength(s);
}

function collectSheet(
  sheet: SheetInput,
  observation: Observation,
  options: AnalyzeOptions,
  viewports: Viewport[]
): SheetCollect {
  const root = parseCss(sheet.css);
  const scan = scanCss(root, observation);
  const safelist = normalizeSafelist(options.safelist);
  const pruneAtRules = !!options.pruneAtRules;
  const warnings: string[] = [];
  if (byteLength(sheet.css) > 5 * 1024 * 1024) warnings.push('이 스타일시트는 5MB를 넘어요. 큰 파일은 규칙 수가 많아 분석이 오래 걸릴 수 있어요.');

  const records: RuleVerdict[] = [];
  let counter = 0;

  const ctxBase = { obs: observation, safelist, scan, pruneAtRules };

  function atRuleLabel(node: any): string {
    const params = String(node.params || '').trim();
    return `@${node.name}${params ? ' ' + params : ''}`;
  }

  function handleRule(node: any, env: CollectEnv): void {
    const resolved = env.parentSelectors
      ? resolveNestedSelectors(env.parentSelectors, node.selector)
      : splitSelectorList(node.selector);
    const infos = resolved.map((s) => parseSelector(s));
    const verdicts = infos.map((info) => classifySelector(info, { ...ctxBase, conds: env.conds }));
    const selectorText = resolved.join(', ');
    const decls = (node.nodes || []).filter((n: any) => n.type === 'decl').length;

    const unused = verdicts.filter((v) => v.verdict === 'unused');
    const review = verdicts.filter((v) => v.verdict === 'review');
    const used = verdicts.filter((v) => v.verdict === 'used');
    let verdict: Verdict;
    let reason: string;
    if (used.length > 0) {
      verdict = 'used';
      reason = unused.length > 0 ? 'partial' : used[0].reason;
    } else if (review.length > 0) {
      verdict = 'review';
      reason = review[0].reason;
    } else {
      verdict = 'unused';
      reason = unused[0]?.reason || 'no-evidence';
    }
    const keptSelectors = verdicts.filter((v) => v.verdict !== 'unused').map((v) => v.selector);
    const removedSelectors = unused.map((v) => v.selector);

    counter += 1;
    const rec: RuleVerdict = {
      id: 'n' + counter,
      kind: 'rule',
      index: counter - 1,
      selector: selectorText,
      atRules: env.at.slice(),
      selectorVerdicts: verdicts,
      verdict,
      reason,
      line: (node.source && node.source.start && node.source.start.line) || 1,
      declarations: decls,
      bytes: byteCount(node.toString()),
      keptBytes: 0,
      removedSelectors,
      keptSelectors,
    };
    records.push(rec);

    if (node.nodes && node.nodes.length) visit(node, { at: env.at, conds: env.conds, parentSelectors: resolved });
  }

  function handleAtRule(node: any, env: CollectEnv): void {
    const cat = atCategory(node);
    const params = String(node.params || '').trim();
    const label = atRuleLabel(node);

    if (cat.role === 'container') {
      let conds = env.conds;
      if (cat.kind === 'media') {
        const ev = evaluateMediaAcross(params, viewports);
        const observed = observation.media[params];
        // Width/height-only queries are evaluated locally; anything else stays conditional.
        if (ev.status === 'conditional') {
          const isPrint = /(^|[\s,(])print([\s,)]|$)/i.test(params);
          conds = [...conds, { code: isPrint ? 'media-print' : 'conditional', label }];
        } else if (ev.status === 'inactive') {
          conds = [...conds, { code: 'media-unmatched', label }];
        } else if (observed && observed.active === false && ev.status !== 'active') {
          conds = [...conds, { code: 'media-unmatched', label }];
        }
      } else if (cat.kind === 'supports') {
        const res = observation.supports[params];
        if (res !== true) conds = [...conds, { code: res === false ? 'supports-inactive' : 'supports', label }];
      } else if (cat.kind === 'conditional') {
        conds = [...conds, { code: 'conditional', label }];
      }
      visit(node, { at: [...env.at, label], conds, parentSelectors: env.parentSelectors });
      return;
    }

    // Leaf at-rule records
    counter += 1;
    const rec: RuleVerdict = {
      id: 'n' + counter,
      kind: cat.kind,
      index: counter - 1,
      selector: label,
      atRules: env.at.slice(),
      selectorVerdicts: [],
      verdict: 'used',
      reason: 'at-rule-preserved',
      line: (node.source && node.source.start && node.source.start.line) || 1,
      declarations: (node.nodes || []).filter((n: any) => n.type === 'decl').length,
      bytes: byteCount(node.toString()),
      keptBytes: 0,
      removedSelectors: [],
      keptSelectors: [],
    };

    const finish = (verdict: Verdict, reason: string, optIn = false) => {
      rec.verdict = verdict;
      rec.reason = reason;
      rec.optIn = optIn;
      records.push(rec);
    };

    if (cat.kind === 'keyframes') {
      const name = params.replace(/^['"]|['"]$/g, '').trim();
      const referenced =
        !!name && (mentionsToken(scan.animationText, name) || mentionsToken(scan.allValuesText, name) || mentionsToken(observation.sourceText, name));
      rec.meta = { name };
      if (referenced) finish('used', 'at-rule-referenced');
      else finish(pruneAtRules ? 'unused' : 'review', 'keyframes-opt-in', true);
      return;
    }
    if (cat.kind === 'font-face') {
      let family = '';
      for (const child of node.nodes || []) {
        if (child.type === 'decl' && /^font-family$/i.test(child.prop)) family = String(child.value || '').replace(/^['"]|['"]$/g, '').trim();
      }
      const fam = family.toLowerCase();
      const referenced =
        !!fam &&
        (mentionsToken(scan.fontUsageText.toLowerCase(), fam) ||
          scan.sourceLower.includes(fam));
      rec.meta = { family };
      if (referenced) finish('used', 'at-rule-referenced');
      else finish(pruneAtRules ? 'unused' : 'review', 'font-face-opt-in', true);
      return;
    }
    if (cat.kind === 'property') {
      const custom = params.split(/\s+/)[0] || '';
      const referenced = scan.usedCustom.includes(custom);
      rec.meta = { name: custom };
      if (referenced) finish('used', 'at-rule-referenced');
      else finish(pruneAtRules ? 'unused' : 'review', 'property-opt-in', true);
      return;
    }
    if (cat.kind === 'counter-style') {
      const name = params.trim();
      const referenced = !!name && (mentionsToken(scan.listStyleText, name) || mentionsToken(observation.sourceText, name));
      rec.meta = { name };
      if (referenced) finish('used', 'at-rule-referenced');
      else finish(pruneAtRules ? 'unused' : 'review', 'counter-style-opt-in', true);
      return;
    }
    if (cat.kind === 'page') {
      finish('review', 'page-print');
      return;
    }
    if (cat.kind === 'import' || cat.kind === 'charset' || cat.kind === 'namespace' || cat.kind === 'layer') {
      finish('used', 'at-rule-preserved');
      return;
    }
    // Unknown at-rule: never delete, keep original text, warn.
    const warning = `알 수 없는 at-rule을 원문 그대로 보존했어요: ${label.slice(0, 80)}`;
    warnings.push(warning);
    finish('review', 'unknown-preserved');
  }

  function visit(container: any, env: CollectEnv): void {
    for (const node of container.nodes || []) {
      if (node.type === 'rule') handleRule(node, env);
      else if (node.type === 'atrule') handleAtRule(node, env);
    }
  }

  visit(root, { at: [], conds: [], parentSelectors: null });

  // Rewrite a fresh parse in the same traversal order.
  const out = parseCss(sheet.css);
  const keptBytes: number[] = new Array(records.length).fill(0);
  let ridx = 0;

  function rewriteContainer(container: any, removedAncestor: boolean): void {
    const nodes = [...(container.nodes || [])];
    for (const node of nodes) {
      if (node.type === 'rule') {
        const rec = records[ridx];
        const myIdx = ridx++;
        if (!rec) continue;
        let skip = removedAncestor;
        if (!removedAncestor) {
          if (rec.verdict === 'unused') {
            node.remove();
            skip = true;
            keptBytes[myIdx] = 0;
          } else if (rec.removedSelectors.length > 0 && rec.keptSelectors.length > 0) {
            const joiner = String(node.selector || '').includes('\n') ? ',\n' : ', ';
            node.selector = rec.keptSelectors.join(joiner);
            keptBytes[myIdx] = byteCount(node.toString());
          } else {
            keptBytes[myIdx] = rec.bytes;
          }
        }
        if (node.nodes && node.nodes.length) rewriteContainer(node, skip);
        continue;
      }
      if (node.type === 'atrule') {
        const cat = atCategory(node);
        if (cat.role === 'container') {
          const hadChildren = !!(node.nodes && node.nodes.length);
          if (hadChildren) rewriteContainer(node, removedAncestor);
          if (!removedAncestor && hadChildren && (!node.nodes || node.nodes.length === 0)) {
            node.remove();
          }
        } else {
          const rec = records[ridx];
          const myIdx = ridx++;
          if (!rec) continue;
          if (!removedAncestor) {
            if (rec.verdict === 'unused') {
              node.remove();
              keptBytes[myIdx] = 0;
            } else {
              keptBytes[myIdx] = rec.bytes;
            }
          }
        }
      }
    }
  }
  rewriteContainer(out, false);

  for (let i = 0; i < records.length; i++) records[i].keptBytes = keptBytes[i] || 0;

  let cleaned = '';
  try {
    cleaned = out.toString();
  } catch {
    cleaned = sheet.css; // never lose the original: if serialisation fails, keep the input intact
    warnings.push('정리된 CSS를 직렬화하지 못해 원본을 유지했어요.');
  }

  const counts = { unused: 0, review: 0, used: 0 };
  for (const r of records) counts[r.verdict] += 1;

  const declaredCustom = scan.declaredCustom;
  const usedCustom = scan.usedCustom;
  const customProperties = {
    declared: declaredCustom,
    used: usedCustom.filter((u) => declaredCustom.includes(u)),
    unused: declaredCustom.filter((d) => !usedCustom.includes(d)),
  };

  const report: SheetReport = {
    name: sheet.name,
    bytesBefore: byteCount(sheet.css),
    bytesAfter: byteCount(cleaned),
    rulesTotal: records.length,
    counts,
    rules: records,
    customProperties,
    warnings,
  };
  return { report, cleaned, keptBytes, records };
}

/* --------------------------------- public --------------------------------- */

export function analyze(
  sheets: SheetInput[] | string,
  observationInput?: Partial<Observation> | null,
  options: AnalyzeOptions = {}
): AnalysisResult {
  const inputs: SheetInput[] =
    typeof sheets === 'string' ? [{ name: 'style.css', css: sheets }] : sheets.map((s) => ({ name: s.name || 'style.css', css: s.css || '' }));
  const observation = normalizeObservation(observationInput);
  const viewports = options.viewports && options.viewports.length ? options.viewports : DEFAULT_VIEWPORTS;

  const reports: SheetReport[] = [];
  const sheetWarnings: string[] = [];
  for (const sheet of inputs) {
    const res = collectSheet(sheet, observation, options, viewports);
    reports.push(res.report);
    for (const w of res.report.warnings) if (!sheetWarnings.includes(w)) sheetWarnings.push(w);
  }

  const totals: AnalysisTotals = {
    bytesBefore: 0,
    bytesAfter: 0,
    savedBytes: 0,
    savedPercent: 0,
    rulesTotal: 0,
    unused: 0,
    review: 0,
    used: 0,
  };
  for (const r of reports) {
    totals.bytesBefore += r.bytesBefore;
    totals.bytesAfter += r.bytesAfter;
    totals.rulesTotal += r.rulesTotal;
    totals.unused += r.counts.unused;
    totals.review += r.counts.review;
    totals.used += r.counts.used;
  }
  totals.savedBytes = Math.max(0, totals.bytesBefore - totals.bytesAfter);
  totals.savedPercent = totals.bytesBefore > 0 ? Math.round((totals.savedBytes / totals.bytesBefore) * 1000) / 10 : 0;

  const observationSummary: ObservationSummary = {
    viewports: observation.viewports.slice(),
    pages: observation.pages,
    clicks: observation.clicks,
    focuses: observation.focuses,
    scrolls: observation.scrolls,
    hovers: observation.hovers,
    classes: Object.keys(observation.classes).length,
    ids: Object.keys(observation.ids).length,
    matchedSelectors: Object.keys(observation.matched).length,
    scriptsBlocked: observation.scriptsBlocked,
    stateSweep: observation.stateSweep,
    hasDomEvidence: observation.hasDomEvidence,
  };

  return {
    sheets: reports,
    totals,
    viewports: viewports.map((v) => v.id),
    observation: observationSummary,
    warnings: sheetWarnings,
  };
}

/** Cleaned CSS for one sheet (uses the same records; recomputes the rewrite). */
export function buildCleanedCss(css: string, result: AnalysisResult, sheetIndex = 0): string {
  const sheet = result.sheets[sheetIndex];
  if (!sheet) return css;
  const out = parseCss(css);
  rewriteWithRecords(out, sheet.rules);
  return out.toString();
}

/** Shared rewrite used by buildCleanedCss (exported for tests). */
export function rewriteWithRecords(root: Root, records: RuleVerdict[]): void {
  let ridx = 0;
  function rewriteContainer(container: any, removedAncestor: boolean): void {
    const nodes = [...(container.nodes || [])];
    for (const node of nodes) {
      if (node.type === 'rule') {
        const rec = records[ridx];
        const myIdx = ridx++;
        if (!rec) continue;
        let skip = removedAncestor;
        if (!removedAncestor) {
          if (rec.verdict === 'unused') {
            node.remove();
            skip = true;
            if (records[myIdx]) records[myIdx].keptBytes = 0;
          } else if (rec.removedSelectors.length > 0 && rec.keptSelectors.length > 0) {
            node.selector = rec.keptSelectors.join(', ');
          }
        }
        if (node.nodes && node.nodes.length) rewriteContainer(node, skip);
        continue;
      }
      if (node.type === 'atrule') {
        const cat = atCategory(node);
        if (cat.role === 'container') {
          const hadChildren = !!(node.nodes && node.nodes.length);
          if (hadChildren) rewriteContainer(node, removedAncestor);
          if (!removedAncestor && hadChildren && (!node.nodes || node.nodes.length === 0)) node.remove();
        } else {
          const rec = records[ridx++];
          if (!rec) continue;
          if (!removedAncestor && rec.verdict === 'unused') node.remove();
        }
      }
    }
  }
  rewriteContainer(root, false);
}

/** Downgrade every Verified-unused verdict to Review (used when a render guard detects a change). */
export function downgradeUnusedToReview(result: AnalysisResult, detail = 'guard'): AnalysisResult {
  const clone: AnalysisResult = JSON.parse(JSON.stringify(result));
  clone.totals.unused = 0;
  clone.totals.review = 0;
  clone.totals.used = 0;
  for (const sheet of clone.sheets) {
    sheet.counts = { unused: 0, review: 0, used: 0 };
    let removedBytes = 0;
    for (const rule of sheet.rules) {
      if (rule.verdict === 'unused') {
        rule.verdict = 'review';
        rule.reason = 'guard';
        removedBytes += rule.bytes;
        rule.removedSelectors = [];
        rule.keptSelectors = rule.selectorVerdicts.map((v) => v.selector);
        for (const sv of rule.selectorVerdicts) {
          if (sv.verdict === 'unused') {
            sv.verdict = 'review';
            sv.reason = 'guard';
          }
        }
      }
      rule.keptBytes = rule.bytes;
      sheet.counts[rule.verdict] += 1;
    }
    sheet.bytesAfter = sheet.bytesBefore;
    clone.totals.review += sheet.counts.review;
    clone.totals.used += sheet.counts.used;
  }
  clone.totals.rulesTotal = clone.sheets.reduce((n, s) => n + s.rulesTotal, 0);
  clone.totals.bytesAfter = clone.totals.bytesBefore;
  clone.totals.savedBytes = 0;
  clone.totals.savedPercent = 0;
  clone.guard = { passed: false, changed: 0, detail };
  return clone;
}

export function applyGuardResult(result: AnalysisResult, guard: { passed: boolean; changed: number; detail?: string }): AnalysisResult {
  if (guard.passed) return { ...result, guard };
  return { ...downgradeUnusedToReview(result, guard.detail || 'style guard'), guard };
}

/** Find rules matching a selector key (helper for UI). */
export function findSelectorVerdict(result: AnalysisResult, selector: string): SelectorVerdict | null {
  for (const sheet of result.sheets) {
    for (const rule of sheet.rules) {
      for (const sv of rule.selectorVerdicts) {
        if (sv.selector === selector) return sv;
      }
    }
  }
  return null;
}

export { extractDynamicPrefixes };
