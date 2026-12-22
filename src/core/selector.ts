// Selector parsing & probes: classes / ids / tags / attributes / pseudo flags + base-selector stripping.
import selectorParser from 'postcss-selector-parser';

export interface ParsedSelector {
  selector: string;
  classes: string[];
  ids: string[];
  tags: string[];
  attrs: { name: string; value: string | null; operator: string | null }[];
  pseudoClasses: string[];
  pseudoElements: string[];
  hasStatePseudo: boolean;
  hasStructuralPseudo: boolean;
  hasPseudoElement: boolean;
  hasRoot: boolean;
  hasNesting: boolean;
  hasUniversal: boolean;
  specificity: [number, number, number];
  invalid?: boolean;
}

/** Pseudo-classes whose match depends on a live interaction / environment state. */
export const STATE_PSEUDOS = new Set([
  'hover', 'focus', 'focus-visible', 'focus-within', 'active', 'visited', 'target', 'target-within',
  'checked', 'disabled', 'enabled', 'indeterminate', 'invalid', 'valid', 'required', 'optional',
  'read-only', 'read-write', 'placeholder-shown', 'default', 'in-range', 'out-of-range', 'autofill',
  'user-invalid', 'user-valid', 'open', 'popover-open', 'modal', 'fullscreen', 'picture-in-picture',
  'playing', 'paused', 'seeking', 'buffering', 'stalled', 'muted', 'volume-locked', 'link', 'any-link',
  'local-link', 'current', 'past', 'future', 'host', 'host-context', 'defined', 'state', 'blank',
]);

export const LEGACY_PSEUDO_ELEMENTS = new Set([':before', ':after', ':first-line', ':first-letter']);

const STRUCTURAL_PSEUDOS = new Set([
  'root', 'empty', 'first-child', 'last-child', 'only-child', 'first-of-type', 'last-of-type',
  'only-of-type', 'nth-child', 'nth-last-child', 'nth-of-type', 'nth-last-of-type', 'not', 'is',
  'where', 'has', 'scope', 'lang', 'dir', 'matches', '-webkit-any', '-moz-any',
]);

function splitTopLevel(selectorText: string): string[] {
  // Use the parser when possible, otherwise fall back to a bracket-aware splitter.
  try {
    const root = selectorParser().astSync(selectorText);
    return root.nodes.map((n) => n.toString().trim()).filter(Boolean);
  } catch {
    const out: string[] = [];
    let depth = 0;
    let quote = '';
    let cur = '';
    for (let i = 0; i < selectorText.length; i++) {
      const ch = selectorText[i];
      if (quote) {
        cur += ch;
        if (ch === quote && selectorText[i - 1] !== '\\') quote = '';
        continue;
      }
      if (ch === '"' || ch === "'") {
        quote = ch;
        cur += ch;
      } else if (ch === '(' || ch === '[') {
        depth++;
        cur += ch;
      } else if (ch === ')' || ch === ']') {
        depth = Math.max(0, depth - 1);
        cur += ch;
      } else if (ch === ',' && depth === 0) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  }
}

export function splitSelectorList(selectorText: string): string[] {
  const parts = splitTopLevel(selectorText);
  return parts.length ? parts : [String(selectorText || '').trim()].filter(Boolean);
}

interface WalkCtx {
  classes: Set<string>;
  ids: Set<string>;
  tags: Set<string>;
  attrs: { name: string; value: string | null; operator: string | null }[];
  pseudoClasses: Set<string>;
  pseudoElements: Set<string>;
  hasStatePseudo: boolean;
  hasStructuralPseudo: boolean;
  hasPseudoElement: boolean;
  hasRoot: boolean;
  hasNesting: boolean;
  hasUniversal: boolean;
  specificity: [number, number, number];
}

function walkNode(node: any, ctx: WalkCtx, insidePseudo: boolean): void {
  const type = node.type;
  if (type === 'class') {
    ctx.classes.add(node.value);
    ctx.specificity[1] += 1;
  } else if (type === 'id') {
    ctx.ids.add(node.value);
    ctx.specificity[0] += 1;
  } else if (type === 'tag') {
    const v = String(node.value || '');
    if (v === '*') ctx.hasUniversal = true;
    else if (v) {
      ctx.tags.add(v.toLowerCase());
      ctx.specificity[2] += 1;
    }
  } else if (type === 'universal') {
    ctx.hasUniversal = true;
  } else if (type === 'attribute') {
    ctx.attrs.push({
      name: String(node.attribute || '').toLowerCase(),
      value: node.value === undefined ? null : String(node.value),
      operator: node.operator || null,
    });
    ctx.specificity[1] += 1;
  } else if (type === 'nesting') {
    ctx.hasNesting = true;
  } else if (type === 'pseudo') {
    const raw = String(node.value || '').toLowerCase();
    const isElement = raw.startsWith('::') || LEGACY_PSEUDO_ELEMENTS.has(raw);
    if (isElement) {
      ctx.hasPseudoElement = true;
      ctx.pseudoElements.add(raw);
      ctx.specificity[2] += 1;
    } else {
      const name = raw.replace(/^:/, '');
      ctx.pseudoClasses.add(raw);
      ctx.specificity[1] += 1;
      if (name === 'root') ctx.hasRoot = true;
      if (STATE_PSEUDOS.has(name)) ctx.hasStatePseudo = true;
      else if (STRUCTURAL_PSEUDOS.has(name)) ctx.hasStructuralPseudo = true;
      else ctx.hasStatePseudo = true; // unknown pseudo-class: treat conservatively
    }
  }
  if (node.nodes && Array.isArray(node.nodes)) {
    for (const child of node.nodes) walkNode(child, ctx, insidePseudo || type === 'pseudo');
  }
}

export function parseSelector(selector: string): ParsedSelector {
  const sel = String(selector || '').trim();
  const ctx: WalkCtx = {
    classes: new Set(),
    ids: new Set(),
    tags: new Set(),
    attrs: [],
    pseudoClasses: new Set(),
    pseudoElements: new Set(),
    hasStatePseudo: false,
    hasStructuralPseudo: false,
    hasPseudoElement: false,
    hasRoot: false,
    hasNesting: false,
    hasUniversal: false,
    specificity: [0, 0, 0],
  };
  try {
    const root = selectorParser().astSync(sel);
    for (const n of root.nodes) walkNode(n, ctx, false);
  } catch {
    return {
      selector: sel,
      classes: [],
      ids: [],
      tags: [],
      attrs: [],
      pseudoClasses: [],
      pseudoElements: [],
      hasStatePseudo: false,
      hasStructuralPseudo: false,
      hasPseudoElement: false,
      hasRoot: false,
      hasNesting: false,
      hasUniversal: false,
      specificity: [0, 0, 0],
      invalid: true,
    };
  }
  return {
    selector: sel,
    classes: Array.from(ctx.classes),
    ids: Array.from(ctx.ids),
    tags: Array.from(ctx.tags),
    attrs: ctx.attrs,
    pseudoClasses: Array.from(ctx.pseudoClasses),
    pseudoElements: Array.from(ctx.pseudoElements),
    hasStatePseudo: ctx.hasStatePseudo,
    hasStructuralPseudo: ctx.hasStructuralPseudo,
    hasPseudoElement: ctx.hasPseudoElement,
    hasRoot: ctx.hasRoot,
    hasNesting: ctx.hasNesting,
    hasUniversal: ctx.hasUniversal,
    specificity: ctx.specificity,
  };
}

export function compareSpecificity(a: ParsedSelector, b: ParsedSelector): number {
  for (let i = 0; i < 3; i++) {
    if (a.specificity[i] !== b.specificity[i]) return a.specificity[i] - b.specificity[i];
  }
  return 0;
}

/** Remove pseudo-element nodes (::before, ::-webkit-scrollbar, legacy :after …). */
export function stripPseudoElements(selector: string): string {
  try {
    const root = selectorParser().astSync(selector);
    root.walkPseudos((p: any) => {
      const raw = String(p.value || '').toLowerCase();
      if (raw.startsWith('::') || LEGACY_PSEUDO_ELEMENTS.has(raw)) p.remove();
    });
    const out = root.nodes.map((n: any) => n.toString().trim()).filter(Boolean);
    return out.join(', ');
  } catch {
    return selector
      .replace(/::[\w-]+(\([^)]*\))?/g, '')
      .replace(/:(before|after|first-line|first-letter)\b/gi, '')
      .trim();
  }
}

/** Remove interaction-state pseudo-classes that sit directly on the selector (not inside :not/:is). */
export function stripStatePseudos(selector: string): string {
  try {
    const root = selectorParser().astSync(selector);
    root.walkPseudos((p: any) => {
      const raw = String(p.value || '').toLowerCase();
      if (raw.startsWith('::') || LEGACY_PSEUDO_ELEMENTS.has(raw)) return;
      const name = raw.replace(/^:/, '');
      if (!STATE_PSEUDOS.has(name)) return;
      const parent = p.parent;
      const grand = parent && parent.parent;
      // Only top-level pseudo-classes directly on a selector: `.a:hover` / `.a:focus > .b`.
      if (parent && parent.type === 'selector' && grand && grand.type === 'root') p.remove();
    });
    const cleaned = root.nodes
      .map((n: any) => n.toString().trim())
      .map((s: string) => s.replace(/\s*([>+~])\s*$/g, '').replace(/^\s*([>+~])\s*/g, '').trim())
      .filter(Boolean);
    return cleaned.join(', ') || '*';
  } catch {
    return selector.replace(/:(hover|focus|active|focus-visible|focus-within|visited|target|checked|disabled|enabled|current)\b/gi, '').trim() || '*';
  }
}

export function baseSelector(selector: string, info?: ParsedSelector): string {
  const parsed = info || parseSelector(selector);
  let base = parsed.selector;
  if (parsed.hasPseudoElement) base = stripPseudoElements(base);
  if (parsed.hasStatePseudo) base = stripStatePseudos(base);
  base = base.trim();
  if (!base || base === '*' || base === '') return '*';
  return base;
}

export interface ExplorerProbe {
  sel: string;
  kind: 'direct' | 'state' | 'pseudo' | 'invalid';
  /** selector to count real matches with (pseudo-elements removed) */
  probe: string;
  /** selector with state pseudo-classes and pseudo-elements stripped */
  baseProbe: string;
}

export function selectorProbe(selector: string): ExplorerProbe {
  const sel = String(selector || '').trim();
  const info = parseSelector(sel);
  if (info.invalid) return { sel, kind: 'invalid', probe: '', baseProbe: '' };
  if (info.hasPseudoElement) {
    const probe = stripPseudoElements(sel) || '*';
    const baseProbe = baseSelector(sel, info);
    return { sel, kind: 'pseudo', probe, baseProbe };
  }
  if (info.hasStatePseudo) {
    return { sel, kind: 'state', probe: sel, baseProbe: baseSelector(sel, info) };
  }
  return { sel, kind: 'direct', probe: sel, baseProbe: sel };
}

export function buildProbes(selectors: string[]): ExplorerProbe[] {
  const seen = new Set<string>();
  const out: ExplorerProbe[] = [];
  for (const s of selectors) {
    const key = String(s || '').trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(selectorProbe(key));
  }
  return out;
}

/** Extract dynamic class prefixes from JS/HTML source: `btn-${size}`, 'card-' + type … */
export function extractDynamicPrefixes(source: string): string[] {
  if (!source) return [];
  const out = new Set<string>();
  const isPrefixWord = (w: string) => /^[A-Za-z_][\w-]*[-_]$/.test(w);

  // Template literals: `btn-${size}` / class="badge badge-${kind}"
  const templateRe = /`([^`\n]*?)\$\{/g;
  let m: RegExpExecArray | null;
  while ((m = templateRe.exec(source))) {
    const body = m[1];
    const words = body.split(/[\s"'=,;()[\]{}]+/).filter(Boolean);
    const last = words[words.length - 1] || '';
    if (isPrefixWord(last)) out.add(last);
  }

  // String concatenation: 'btn-' + size / "badge badge-" + kind / "card-" + variant
  const concatRe = /(['"])([^'"\n]*?)\1\s*\+/g;
  while ((m = concatRe.exec(source))) {
    const words = m[2].split(/[\s'"=,;()[\]{}]+/).filter(Boolean);
    const last = words[words.length - 1] || '';
    if (isPrefixWord(last)) out.add(last);
  }

  // Concatenation on the left: size + 'suffix' → treat trailing suffix as a dynamic suffix prefix marker
  // (documented limitation: suffixes are not auto-detected; they show up as source mentions instead).
  return Array.from(out).sort();
}

export function findDynamicPrefix(className: string, prefixes: string[]): string | null {
  for (const p of prefixes) {
    if (p && className.startsWith(p)) return p;
  }
  return null;
}
