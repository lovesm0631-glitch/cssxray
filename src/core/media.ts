// Media query evaluation at the tested viewports (width/height/orientation), with three-valued logic.
// Anything environment-dependent (print, prefers-*, hover, pointer, resolution …) is "conditional"
// and therefore never auto-deleted.
import type { Viewport } from './types';

export type Tri = 'true' | 'false' | 'unknown' | 'print';

function splitTopLevelCommas(query: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of query) {
    if (ch === '(') depth++;
    if (ch === ')') depth = Math.max(0, depth - 1);
    if (ch === ',' && depth === 0) {
      out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out.length ? out : [query.trim()];
}

function toPx(numText: string, unit: string): number | null {
  const n = parseFloat(numText);
  if (!isFinite(n)) return null;
  switch (unit.toLowerCase()) {
    case 'px':
      return n;
    case 'em':
    case 'rem':
      return n * 16;
    case 'pt':
      return (n * 96) / 72;
    case 'pc':
      return n * 16;
    case 'in':
      return n * 96;
    case 'cm':
      return (n * 96) / 2.54;
    case 'mm':
      return (n * 96) / 25.4;
    case 'q':
      return (n * 96) / 101.6;
    default:
      return null;
  }
}

function dimension(feature: string, vp: Viewport): number | null {
  if (feature === 'width' || feature === 'min-width' || feature === 'max-width') return vp.width;
  if (feature === 'height' || feature === 'min-height' || feature === 'max-height') return vp.height;
  return null;
}

function evalFeature(expr: string, vp: Viewport): Tri {
  // expr is the content inside parentheses, e.g. "min-width: 768px", "width >= 768px", "orientation: portrait"
  const text = expr.trim().toLowerCase();
  if (!text) return 'unknown';

  // Range syntax: width >= 768px | 400px <= width <= 700px | width < 500px
  const range2 = text.match(/^([\d.]+)([a-z%]*)\s*<=?\s*([a-z-]+)\s*<=?\s*([\d.]+)([a-z%]*)$/);
  if (range2 && /^(width|height)$/.test(range2[3])) {
    const lo = toPx(range2[1], range2[2]);
    const hi = toPx(range2[4], range2[5]);
    const val = dimension(range2[3], vp);
    if (lo === null || hi === null || val === null) return 'unknown';
    const opOk = text.includes('<=') ? lo <= val && val <= hi : lo < val && val < hi;
    return opOk ? 'true' : 'false';
  }
  const range = text.match(/^(width|height)\s*(<=|>=|<|>)\s*([\d.]+)([a-z%]*)$/);
  if (range) {
    const val = dimension(range[1], vp);
    const n = toPx(range[3], range[4]);
    if (val === null || n === null) return 'unknown';
    const op = range[2];
    const ok = op === '<=' ? val <= n : op === '>=' ? val >= n : op === '<' ? val < n : val > n;
    return ok ? 'true' : 'false';
  }

  const colon = text.indexOf(':');
  if (colon < 0) {
    if (text === 'width' || text === 'height') return 'unknown';
    return 'unknown';
  }
  const feat = text.slice(0, colon).trim();
  const value = text.slice(colon + 1).trim();

  if (feat === 'orientation') {
    const portrait = vp.height >= vp.width;
    return (value === 'portrait' ? portrait : value === 'landscape' ? !portrait : false) ? 'true' : 'false';
  }
  if (/^(min-|max-)?(width|height)$/.test(feat)) {
    const val = dimension(feat, vp);
    const m = value.match(/^([\d.]+)([a-z%]*)$/);
    if (val === null || !m) return 'unknown';
    const n = toPx(m[1], m[2]);
    if (n === null) return 'unknown';
    const ok = feat.startsWith('min-') ? val >= n : feat.startsWith('max-') ? val <= n : val === n;
    return ok ? 'true' : 'false';
  }
  return 'unknown';
}

function evalPart(part: string, vp: Viewport): Tri {
  let text = part.trim().toLowerCase();
  if (!text) return 'true';
  let negate = false;
  if (text.startsWith('not ')) {
    negate = true;
    text = text.slice(4).trim();
  } else if (text.startsWith('only ')) {
    text = text.slice(5).trim();
  }

  // Split on top-level " and "
  const terms: string[] = [];
  let depth = 0;
  let cur = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '(') depth++;
    if (ch === ')') depth = Math.max(0, depth - 1);
    if (depth === 0 && /\s/.test(ch) && /^and(?=\s|$)/.test(text.slice(i + 1))) {
      terms.push(cur.trim());
      cur = '';
      i += 3; // skip "and"
      continue;
    }
    cur += ch;
  }
  if (cur.trim()) terms.push(cur.trim());

  let result: Tri = 'true';
  for (const term of terms) {
    let r: Tri;
    const t = term.trim();
    if (!t) continue;
    if (t.startsWith('(') && t.endsWith(')')) {
      // could be nested group "(A) or (B)" — handle simple OR below if present
      r = evalFeature(t.slice(1, -1), vp);
    } else if (t === 'all' || t === 'screen') {
      r = 'true';
    } else if (t === 'print') {
      r = 'print';
    } else if (t === 'speech' || t === 'aural' || t === 'braille' || t === 'embossed' || t === 'handheld' || t === 'projection' || t === 'tty' || t === 'tv') {
      r = 'unknown';
    } else if (/^(min-|max-)?(width|height)\b/.test(t)) {
      r = evalFeature(t, vp);
    } else {
      r = 'unknown';
    }
    if (r === 'false') result = 'false';
    else if (result === 'true' && r !== 'true') result = r; // propagate unknown / print
  }
  if (result === 'false') return negate ? 'true' : 'false';
  if (result === 'true') return negate ? 'false' : 'true';
  return result; // unknown / print stay conditional either way
}

export function evalMediaQueryAt(query: string, vp: Viewport): Tri {
  const parts = splitTopLevelCommas(query);
  const results = parts.map((p) => evalPart(p, vp));
  if (results.includes('true')) return 'true';
  if (results.includes('print')) return 'print';
  if (results.includes('unknown')) return 'unknown';
  return 'false';
}

export interface MediaVerdict {
  /** active in at least one viewport (width/height only) */
  status: 'active' | 'inactive' | 'conditional';
  activeAt: string[];
}

export function evaluateMediaAcross(query: string, viewports: Viewport[]): MediaVerdict {
  const activeAt: string[] = [];
  let sawPrint = false;
  let sawUnknown = false;
  for (const vp of viewports) {
    const r = evalMediaQueryAt(query, vp);
    if (r === 'true') activeAt.push(vp.id);
    else if (r === 'print') sawPrint = true;
    else if (r === 'unknown') sawUnknown = true;
  }
  if (activeAt.length) return { status: 'active', activeAt };
  if (sawPrint || sawUnknown) return { status: 'conditional', activeAt };
  return { status: 'inactive', activeAt };
}

export function isMediaQueryPlainSize(query: string): boolean {
  // true when we fully evaluated the query (no print/unknown features)
  const vp: Viewport = { id: 'x', width: 1000, height: 800 };
  const parts = splitTopLevelCommas(query);
  return parts.every((p) => {
    const r = evalPart(p, vp);
    return r === 'true' || r === 'false';
  });
}
