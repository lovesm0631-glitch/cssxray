// CSS ↔ Tailwind bridge (Pro).
// CSS → Tailwind: declaration → utility class using the Tailwind v3/v4 scales, with an
//   arbitrary-value fallback (`p-[17px]`) and an arbitrary-property fallback (`[prop:value]`),
//   so no declaration is ever silently dropped.
// Tailwind → CSS: expand utility class tokens found in a class string / HTML into plain CSS.

import postcss from 'postcss';

/* --------------------------------- scales --------------------------------- */

const SPACING_PAIRS: [string, number][] = [
  ['0', 0], ['px', 1], ['0.5', 2], ['1', 4], ['1.5', 6], ['2', 8], ['2.5', 10], ['3', 12], ['3.5', 14],
  ['4', 16], ['5', 20], ['6', 24], ['7', 28], ['8', 32], ['9', 36], ['10', 40], ['11', 44], ['12', 48],
  ['14', 56], ['16', 64], ['20', 80], ['24', 96], ['28', 112], ['32', 128], ['36', 144], ['40', 160],
  ['44', 176], ['48', 192], ['52', 208], ['56', 224], ['60', 240], ['64', 256], ['72', 288], ['80', 320],
  ['96', 384],
];
const SPACING_BY_PX = new Map<number, string>(SPACING_PAIRS.map(([k, px]) => [px, k]));
const SPACING_BY_KEY = new Map<string, string>(SPACING_PAIRS.map(([k, px]) => [k, px === 0 ? '0px' : px === 1 ? '1px' : `${px / 16}rem`]));

const FONT_SIZES: [string, string, string][] = [
  ['xs', '0.75rem', '1rem'], ['sm', '0.875rem', '1.25rem'], ['base', '1rem', '1.5rem'], ['lg', '1.125rem', '1.75rem'],
  ['xl', '1.25rem', '1.75rem'], ['2xl', '1.5rem', '2rem'], ['3xl', '1.875rem', '2.25rem'], ['4xl', '2.25rem', '2.5rem'],
  ['5xl', '3rem', '1'], ['6xl', '3.75rem', '1'], ['7xl', '4.5rem', '1'],
];
const FONT_SIZE_BY_REM = new Map<string, string>(FONT_SIZES.map(([k, size]) => [size, k]));
const FONT_SIZE_BY_KEY = new Map<string, [string, string]>(FONT_SIZES.map(([k, size, lh]) => [k, [size, lh]]));

const RADII: [string, string][] = [
  ['none', '0px'], ['xs', '0.125rem'], ['sm', '0.25rem'], ['md', '0.375rem'], ['lg', '0.5rem'], ['xl', '0.75rem'],
  ['2xl', '1rem'], ['3xl', '1.5rem'], ['4xl', '2rem'], ['full', '9999px'],
];
const RADIUS_BY_REM = new Map<string, string>(RADII.map(([k, v]) => [remToPxKey(v), k]));
const RADIUS_BY_KEY = new Map<string, string>(RADII.map(([k, v]) => [k, v]));

const FONT_WEIGHTS: Record<string, string> = {
  thin: '100', extralight: '200', light: '300', normal: '400', medium: '500', semibold: '600', bold: '700',
  extrabold: '800', black: '900',
};
const FONT_WEIGHT_BY_VALUE: Record<string, string> = {
  '100': 'thin', '200': 'extralight', '300': 'light', '400': 'normal', '500': 'medium', '600': 'semibold',
  '700': 'bold', '800': 'extrabold', '900': 'black',
};

const COLORS_RAW: Record<string, string> = {
  slate: '#f8fafc,#f1f5f9,#e2e8f0,#cbd5e1,#94a3b8,#64748b,#475569,#334155,#1e293b,#0f172a,#020617',
  gray: '#f9fafb,#f3f4f6,#e5e7eb,#d1d5db,#9ca3af,#6b7280,#4b5563,#374151,#1f2937,#111827,#030712',
  red: '#fef2f2,#fee2e2,#fecaca,#fca5a5,#f87171,#ef4444,#dc2626,#b91c1c,#991b1b,#7f1d1d,#450a0a',
  orange: '#fff7ed,#ffedd5,#fed7aa,#fdba74,#fb923c,#f97316,#ea580c,#c2410c,#9a3412,#7c2d12,#431407',
  amber: '#fffbeb,#fef3c7,#fde68a,#fcd34d,#fbbf24,#f59e0b,#d97706,#b45309,#92400e,#78350f,#451a03',
  yellow: '#fefce8,#fef9c3,#fef08a,#fde047,#facc15,#eab308,#ca8a04,#a16207,#854d0e,#713f12,#422006',
  green: '#f0fdf4,#dcfce7,#bbf7d0,#86efac,#4ade80,#22c55e,#16a34a,#15803d,#166534,#14532d,#052e16',
  emerald: '#ecfdf5,#d1fae5,#a7f3d0,#6ee7b7,#34d399,#10b981,#059669,#047857,#065f46,#064e3b,#022c22',
  teal: '#f0fdfa,#ccfbf1,#99f6e4,#5eead4,#2dd4bf,#14b8a6,#0d9488,#0f766e,#115e59,#134e4a,#042f2e',
  cyan: '#ecfeff,#cffafe,#a5f3fc,#67e8f9,#22d3ee,#06b6d4,#0891b2,#0e7490,#155e75,#164e63,#083344',
  sky: '#f0f9ff,#e0f2fe,#bae6fd,#7dd3fc,#38bdf8,#0ea5e9,#0284c7,#0369a1,#075985,#0c4a6e,#082f49',
  blue: '#eff6ff,#dbeafe,#bfdbfe,#93c5fd,#60a5fa,#3b82f6,#2563eb,#1d4ed8,#1e40af,#1e3a8a,#172554',
  indigo: '#eef2ff,#e0e7ff,#c7d2fe,#a5b4fc,#818cf8,#6366f1,#4f46e5,#4338ca,#3730a3,#312e81,#1e1b4b',
  violet: '#f5f3ff,#ede9fe,#ddd6fe,#c4b5fd,#a78bfa,#8b5cf6,#7c3aed,#6d28d9,#5b21b6,#4c1d95,#2e1065',
  purple: '#faf5ff,#f3e8ff,#e9d5ff,#d8b4fe,#c084fc,#a855f7,#9333ea,#7e22ce,#6b21a8,#581c87,#3b0764',
  pink: '#fdf2f8,#fce7f3,#fbcfe8,#f9a8d4,#f472b6,#ec4899,#db2777,#be185d,#9d174d,#831843,#500724',
  rose: '#fff1f2,#ffe4e6,#fecdd3,#fda4af,#fb7185,#f43f5e,#e11d48,#be123c,#9f1239,#881337,#4c0519',
};
const SHADES = ['50', '100', '200', '300', '400', '500', '600', '700', '800', '900', '950'];

export const COLOR_HEX: Record<string, string> = {};
export const COLOR_NAME_BY_HEX: Record<string, string> = {};
for (const family of Object.keys(COLORS_RAW)) {
  const list = COLORS_RAW[family].split(',');
  list.forEach((hex, i) => {
    const name = `${family}-${SHADES[i]}`;
    COLOR_HEX[name] = hex;
    if (!(hex in COLOR_NAME_BY_HEX)) COLOR_NAME_BY_HEX[hex] = name;
  });
}
COLOR_HEX.white = '#ffffff';
COLOR_HEX.black = '#000000';
COLOR_HEX.transparent = 'transparent';
COLOR_HEX.current = 'currentColor';
COLOR_NAME_BY_HEX['#ffffff'] = 'white';
COLOR_NAME_BY_HEX['#000000'] = 'black';

/* --------------------------------- helpers -------------------------------- */

function remToPxKey(v: string): string {
  const m = v.match(/^(-?[\d.]+)(px|rem|em)$/);
  if (!m) return v;
  const n = parseFloat(m[1]);
  const px = m[2] === 'px' ? n : n * 16;
  return `${Math.round(px * 100) / 100}px`;
}

function valueToPx(value: string): number | null {
  const m = String(value || '').trim().match(/^(-?[\d.]+)(px|rem|em)$/);
  if (!m) return null;
  const n = parseFloat(m[1]);
  return m[2] === 'px' ? n : n * 16;
}

function normColor(value: string): string {
  const v = String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (/^#[0-9a-f]{3}$/.test(v)) {
    return '#' + v[1] + v[1] + v[2] + v[2] + v[3] + v[3];
  }
  const rgb = v.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*[\d.]+)?\s*\)$/);
  if (rgb) {
    const h = (n: string) => Number(n).toString(16).padStart(2, '0');
    return `#${h(rgb[1])}${h(rgb[2])}${h(rgb[3])}`;
  }
  return v;
}

function arb(value: string): string {
  const s = String(value).trim().replace(/\s+/g, '_');
  if (s.startsWith('[') && s.endsWith(']')) return s;
  return `[${s}]`;
}

function spacingKey(px: number): string | null {
  return SPACING_BY_PX.get(Math.round(px * 100) / 100) ?? null;
}

function scaleOrArb(prefix: string, value: string): string {
  const px = valueToPx(value);
  if (px !== null && px !== 0) {
    const key = spacingKey(Math.abs(px));
    if (key) return px < 0 ? `-${prefix}-${key}` : `${prefix}-${key}`;
  }
  if (value === '0' || value === '0px') return `${prefix}-0`;
  return `${prefix}-${arb(value)}`;
}

function colorClass(prefix: string, value: string): string {
  const c = normColor(value);
  const name = COLOR_NAME_BY_HEX[c];
  if (name === 'currentColor') return `${prefix}-current`;
  if (name) return `${prefix}-${name}`;
  return `${prefix}-${arb(c)}`;
}

const DISPLAY: Record<string, string> = {
  block: 'block', inline: 'inline', 'inline-block': 'inline-block', flex: 'flex', 'inline-flex': 'inline-flex',
  grid: 'grid', 'inline-grid': 'inline-grid', none: 'hidden', contents: 'contents', 'flow-root': 'flow-root',
  'list-item': 'list-item', table: 'table', 'inline-table': 'inline-table', 'table-row': 'table-row',
  'table-cell': 'table-cell', 'table-caption': 'table-caption',
};

const POSITIONS = new Set(['static', 'fixed', 'absolute', 'relative', 'sticky']);

const ALIGN_ITEMS: Record<string, string> = {
  'flex-start': 'items-start', start: 'items-start', 'flex-end': 'items-end', end: 'items-end', center: 'items-center',
  baseline: 'items-baseline', stretch: 'items-stretch',
};
const JUSTIFY: Record<string, string> = {
  'flex-start': 'justify-start', start: 'justify-start', 'flex-end': 'justify-end', end: 'justify-end',
  center: 'justify-center', 'space-between': 'justify-between', 'space-around': 'justify-around', 'space-evenly': 'justify-evenly',
};
const ALIGN_SELF: Record<string, string> = {
  auto: 'self-auto', 'flex-start': 'self-start', start: 'self-start', 'flex-end': 'self-end', end: 'self-end',
  center: 'self-center', stretch: 'self-stretch', baseline: 'self-baseline',
};

/* --------------------------- CSS → Tailwind (decl) ------------------------- */

export function declToUtilities(propRaw: string, valueRaw: string): string[] {
  const prop = String(propRaw || '').trim().toLowerCase();
  const value = String(valueRaw || '').trim();
  const v = value.replace(/\s+/g, ' ');
  const vl = v.toLowerCase();
  const out: string[] = [];

  const box = (kind: 'm' | 'p', parts: string[]) => {
    const pre = (side: string) => `${kind}${side}`;
    const one = (prefix: string, val: string) => {
      if (val.toLowerCase() === 'auto') return `${prefix}-auto`;
      return scaleOrArb(prefix, val);
    };
    if (parts.length === 1) out.push(one(kind, parts[0]));
    else if (parts.length === 2) {
      out.push(one(pre('y'), parts[0]), one(pre('x'), parts[1]));
    } else if (parts.length === 3) {
      out.push(one(pre('t'), parts[0]), one(pre('x'), parts[1]), one(pre('b'), parts[2]));
    } else {
      out.push(one(pre('t'), parts[0]), one(pre('r'), parts[1]), one(pre('b'), parts[2]), one(pre('l'), parts[3]));
    }
  };

  switch (prop) {
    case 'display':
      if (DISPLAY[vl]) out.push(DISPLAY[vl]);
      else out.push(arb(`[display:${v}]`));
      return out;
    case 'position':
      if (POSITIONS.has(vl)) out.push(vl);
      else out.push(arb(`[position:${v}]`));
      return out;
    case 'top':
    case 'right':
    case 'bottom':
    case 'left': {
      if (vl === 'auto') out.push(`${prop}-auto`);
      else out.push(scaleOrArb(prop, v));
      return out;
    }
    case 'inset': {
      const parts = v.split(' ');
      if (parts.length === 1) out.push(scaleOrArb('inset', parts[0]));
      else {
        out.push(scaleOrArb('inset-x', parts[1]), scaleOrArb('inset-y', parts[0]));
        void parts;
      }
      return out;
    }
    case 'z-index':
      if (vl === 'auto') out.push('z-auto');
      else if (/^-?\d+$/.test(vl)) out.push(`z-${arb(vl)}`.replace('[', '[')); // z-[5] (arbitrary keeps exact numbers)
      else out.push(arb(`[z-index:${v}]`));
      return out;
    case 'margin':
      box('m', v.split(' '));
      return out;
    case 'padding':
      box('p', v.split(' '));
      return out;
    case 'margin-top':
    case 'margin-right':
    case 'margin-bottom':
    case 'margin-left':
    case 'padding-top':
    case 'padding-right':
    case 'padding-bottom':
    case 'padding-left': {
      const [side, dir] = prop.split('-');
      const map: Record<string, string> = { top: 't', right: 'r', bottom: 'b', left: 'l' };
      const prefix = `${side === 'margin' ? 'm' : 'p'}${map[dir]}`;
      if (vl === 'auto' && side === 'margin') out.push(`${prefix}-auto`);
      else out.push(scaleOrArb(prefix, v));
      return out;
    }
    case 'gap':
      out.push(scaleOrArb('gap', v));
      return out;
    case 'row-gap':
      out.push(scaleOrArb('gap-y', v));
      return out;
    case 'column-gap':
      out.push(scaleOrArb('gap-x', v));
      return out;
    case 'width':
    case 'height':
    case 'min-width':
    case 'max-width':
    case 'min-height':
    case 'max-height': {
      const prefixMap: Record<string, string> = {
        width: 'w', height: 'h', 'min-width': 'min-w', 'max-width': 'max-w', 'min-height': 'min-h', 'max-height': 'max-h',
      };
      const prefix = prefixMap[prop];
      const words: Record<string, string> = { auto: 'auto', '100%': 'full', '100vw': 'screen', '100vh': 'screen', 'fit-content': 'fit', 'max-content': 'max', 'min-content': 'min', 'none': 'none' };
      if (prefix === 'max-w' && vl === 'none') {
        out.push('max-w-none');
        return out;
      }
      if (words[vl]) {
        out.push(`${prefix}-${words[vl]}`);
        return out;
      }
      const pct = vl.match(/^([\d.]+)%$/);
      if (pct) {
        const fraction = pctToFraction(parseFloat(pct[1]));
        if (fraction) {
          out.push(`${prefix}-${fraction}`);
          return out;
        }
      }
      const px = valueToPx(v);
      if (px !== null) {
        const key = spacingKey(px);
        if (key) {
          out.push(`${prefix}-${key}`);
          return out;
        }
      }
      out.push(`${prefix}-${arb(v)}`);
      return out;
    }
    case 'color':
      out.push(colorClass('text', v));
      return out;
    case 'background-color':
      out.push(colorClass('bg', v));
      return out;
    case 'background':
    case 'background-image':
      if (prop === 'background' && (COLOR_NAME_BY_HEX[normColor(v)] || vl === 'transparent' || vl.startsWith('#'))) {
        out.push(colorClass('bg', v));
      } else {
        out.push(arb(`[${prop}:${v}]`));
      }
      return out;
    case 'border-color':
      out.push(colorClass('border', v));
      return out;
    case 'border-top-color':
    case 'border-right-color':
    case 'border-bottom-color':
    case 'border-left-color': {
      const side = prop.split('-')[1][0];
      out.push(colorClass(`border-${side}`, v));
      return out;
    }
    case 'border-radius': {
      const parts = v.split(' ');
      const one = (part: string) => {
        const px = valueToPx(part);
        if (px === 0) return 'rounded-none';
        const key = RADIUS_BY_REM.get(`${Math.round(px || 0)}px`);
        if (key) return key === 'none' ? 'rounded-none' : `rounded-${key}`;
        return `rounded-${arb(part)}`;
      };
      if (parts.length === 1) out.push(one(parts[0]));
      else if (parts.length === 4) {
        const corner = ['tl', 'tr', 'br', 'bl'];
        parts.forEach((p, i) => out.push(one(p).replace('rounded', `rounded-${corner[i]}`)));
      } else {
        out.push(`rounded-${arb(v)}`);
      }
      return out;
    }
    case 'font-size': {
      const [sizePart, linePart] = v.split('/');
      const key = remFuzzy(sizePart.trim());
      out.push(key ? `text-${key}` : `text-${arb(sizePart.trim())}`);
      if (linePart) out.push(lineHeightUtility(linePart.trim()));
      return out;
    }
    case 'line-height':
      out.push(lineHeightUtility(v));
      return out;
    case 'font-weight':
      if (FONT_WEIGHT_BY_VALUE[vl]) out.push(`font-${FONT_WEIGHT_BY_VALUE[vl]}`);
      else if (vl === 'normal') out.push('font-normal');
      else if (vl === 'bold') out.push('font-bold');
      else out.push(`font-${arb(v)}`);
      return out;
    case 'font-style':
      if (vl === 'italic' || vl === 'oblique') out.push('italic');
      else if (vl === 'normal') out.push('not-italic');
      else out.push(arb(`[font-style:${v}]`));
      return out;
    case 'font-family': {
      if (/mono|courier|consolas|menlo/i.test(vl)) out.push('font-mono');
      else if (/serif/i.test(vl) && !/sans-serif/i.test(vl)) out.push('font-serif');
      else if (/sans-serif|system-ui|-apple-system|segoe|roboto|inter|arial|helvetica/i.test(vl)) out.push('font-sans');
      else out.push(arb(`[font-family:${v}]`));
      return out;
    }
    case 'text-align':
      if (['left', 'center', 'right', 'justify', 'start', 'end'].includes(vl)) out.push(`text-${vl}`);
      else out.push(arb(`[text-align:${v}]`));
      return out;
    case 'text-transform':
      if (['uppercase', 'lowercase', 'capitalize'].includes(vl)) out.push(vl);
      else if (vl === 'none') out.push('normal-case');
      else out.push(arb(`[text-transform:${v}]`));
      return out;
    case 'text-decoration':
    case 'text-decoration-line':
      if (vl === 'underline') out.push('underline');
      else if (vl === 'line-through') out.push('line-through');
      else if (vl === 'overline') out.push('overline');
      else if (vl === 'none') out.push('no-underline');
      else out.push(arb(`[text-decoration:${v}]`));
      return out;
    case 'letter-spacing': {
      const map: Record<string, string> = { '-0.05em': 'tracking-tighter', '-0.025em': 'tracking-tight', '0.025em': 'tracking-wide', '0.05em': 'tracking-wider', '0.1em': 'tracking-widest', '0': 'tracking-normal', '0px': 'tracking-normal' };
      out.push(map[vl] || `tracking-${arb(v)}`);
      return out;
    }
    case 'white-space': {
      const map: Record<string, string> = { nowrap: 'whitespace-nowrap', normal: 'whitespace-normal', pre: 'whitespace-pre', 'pre-wrap': 'whitespace-pre-wrap', 'pre-line': 'whitespace-pre-line', 'break-spaces': 'whitespace-break-spaces' };
      out.push(map[vl] || arb(`[white-space:${v}]`));
      return out;
    }
    case 'vertical-align': {
      const map: Record<string, string> = { top: 'align-top', middle: 'align-middle', bottom: 'align-bottom', baseline: 'align-baseline', 'text-top': 'align-text-top', 'text-bottom': 'align-text-bottom' };
      out.push(map[vl] || arb(`[vertical-align:${v}]`));
      return out;
    }
    case 'overflow': {
      if (['auto', 'hidden', 'visible', 'scroll', 'clip'].includes(vl)) out.push(`overflow-${vl}`);
      else if (v.split(' ').length === 2) {
        out.push(`overflow-x-${v.split(' ')[0]}`, `overflow-y-${v.split(' ')[1]}`);
      } else out.push(arb(`[overflow:${v}]`));
      return out;
    }
    case 'overflow-x':
    case 'overflow-y':
      out.push(`${prop}-${vl}`);
      return out;
    case 'flex-direction': {
      const map: Record<string, string> = { row: 'flex-row', 'row-reverse': 'flex-row-reverse', column: 'flex-col', 'column-reverse': 'flex-col-reverse' };
      out.push(map[vl] || arb(`[flex-direction:${v}]`));
      return out;
    }
    case 'flex-wrap': {
      const map: Record<string, string> = { wrap: 'flex-wrap', nowrap: 'flex-nowrap', 'wrap-reverse': 'flex-wrap-reverse' };
      out.push(map[vl] || arb(`[flex-wrap:${v}]`));
      return out;
    }
    case 'flex-grow':
      out.push(vl === '1' ? 'grow' : vl === '0' ? 'grow-0' : arb(`[flex-grow:${v}]`));
      return out;
    case 'flex-shrink':
      out.push(vl === '1' ? 'shrink' : vl === '0' ? 'shrink-0' : arb(`[flex-shrink:${v}]`));
      return out;
    case 'flex': {
      const map: Record<string, string> = { '1': 'flex-1', '1 1 0%': 'flex-1', auto: 'flex-auto', '1 1 auto': 'flex-auto', initial: 'flex-initial', '0 1 auto': 'flex-initial', none: 'flex-none' };
      out.push(map[vl] || arb(`[flex:${v}]`));
      return out;
    }
    case 'justify-content':
      out.push(JUSTIFY[vl] || arb(`[justify-content:${v}]`));
      return out;
    case 'align-items':
      out.push(ALIGN_ITEMS[vl] || arb(`[align-items:${v}]`));
      return out;
    case 'align-self':
      out.push(ALIGN_SELF[vl] || arb(`[align-self:${v}]`));
      return out;
    case 'grid-template-columns': {
      const rep = v.match(/^repeat\((\d+),\s*(?:minmax\(0,\s*1fr\)|1fr)\)$/);
      if (rep) out.push(`grid-cols-${rep[1]}`);
      else out.push(`grid-cols-${arb(v)}`);
      return out;
    }
    case 'grid-template-rows': {
      const rep = v.match(/^repeat\((\d+),\s*(?:minmax\(0,\s*1fr\)|1fr)\)$/);
      if (rep) out.push(`grid-rows-${rep[1]}`);
      else out.push(`grid-rows-${arb(v)}`);
      return out;
    }
    case 'opacity': {
      const f = parseFloat(v);
      if (isFinite(f)) {
        const pct = Math.round(f * 100);
        if (pct % 5 === 0) out.push(`opacity-${pct}`);
        else out.push(`opacity-${arb(v)}`);
      } else out.push(arb(`[opacity:${v}]`));
      return out;
    }
    case 'box-shadow':
      if (vl === 'none') out.push('shadow-none');
      else out.push(`shadow-${arb(v)}`);
      return out;
    case 'cursor': {
      const known = ['pointer', 'default', 'text', 'move', 'wait', 'help', 'not-allowed', 'grab', 'grabbing', 'progress', 'crosshair'];
      out.push(known.includes(vl) ? `cursor-${vl}` : arb(`[cursor:${v}]`));
      return out;
    }
    case 'user-select': {
      if (['none', 'text', 'all', 'auto'].includes(vl)) out.push(`select-${vl}`);
      else out.push(arb(`[user-select:${v}]`));
      return out;
    }
    case 'pointer-events':
      out.push(vl === 'none' ? 'pointer-events-none' : vl === 'auto' ? 'pointer-events-auto' : arb(`[pointer-events:${v}]`));
      return out;
    case 'visibility':
      out.push(vl === 'hidden' ? 'invisible' : vl === 'visible' ? 'visible' : arb(`[visibility:${v}]`));
      return out;
    case 'list-style-type':
    case 'list-style': {
      if (vl === 'disc') out.push('list-disc');
      else if (vl === 'decimal') out.push('list-decimal');
      else if (vl === 'none') out.push('list-none');
      else out.push(arb(`[list-style-type:${v}]`));
      return out;
    }
    case 'object-fit': {
      if (['contain', 'cover', 'fill', 'none', 'scale-down'].includes(vl)) out.push(`object-${vl}`);
      else out.push(arb(`[object-fit:${v}]`));
      return out;
    }
    default:
      break;
  }

  // border shorthand / widths (handled after switch)
  if (prop === 'border' || prop === 'border-width' || /^border-(top|right|bottom|left|width)$/.test(prop)) {
    return borderUtilities(prop, v);
  }
  if (/^border-(top|right|bottom|left)-width$/.test(prop)) {
    const side = prop.split('-')[1];
    return borderWidthUtilities(`border-${side[0]}`, v);
  }
  if (prop.startsWith('--')) return [`[${prop}:${v.replace(/\s+/g, '_')}]`];
  out.push(arb(`[${prop}:${v}]`));
  return out;
}

function remFuzzy(v: string): string | null {
  const px = valueToPx(v);
  if (px === null) return null;
  for (const [key, size] of FONT_SIZES) {
    const sp = valueToPx(size);
    if (sp !== null && Math.abs(sp - px) < 0.01) return key;
  }
  return null;
}

function lineHeightUtility(value: string): string {
  const v = value.trim().toLowerCase();
  const map: Record<string, string> = { '1': 'leading-none', '1.25': 'leading-tight', '1.375': 'leading-snug', '1.5': 'leading-normal', '1.625': 'leading-relaxed', '2': 'leading-loose', normal: 'leading-normal' };
  if (map[v]) return map[v];
  const px = valueToPx(v);
  if (px !== null) return `leading-${arb(value)}`;
  const unitless = parseFloat(v);
  if (/^[\d.]+$/.test(v) && isFinite(unitless)) return `leading-${arb(value)}`;
  return `leading-${arb(value)}`;
}

function borderWidthUtilities(prefix: string, value: string): string[] {
  const px = valueToPx(value);
  if (px === null) return [`${prefix}-${arb(value)}`];
  if (px === 0) return [`${prefix}-0`];
  if (px === 1) return [prefix];
  if (px === 2 || px === 4 || px === 8) return [`${prefix}-${px}`];
  return [`${prefix}-${arb(value)}`];
}

function borderUtilities(prop: string, value: string): string[] {
  const out: string[] = [];
  if (prop === 'border-width') return borderWidthUtilities('border', value);
  if (/^border-(top|right|bottom|left|width)$/.test(prop)) {
    if (prop === 'border-width') return borderWidthUtilities('border', value);
    if (prop === 'border-top' || prop === 'border-right' || prop === 'border-bottom' || prop === 'border-left') {
      const side = prop.split('-')[1][0];
      return borderShorthand(`border-${side}`, value);
    }
  }
  return borderShorthand('border', value);
}

function borderShorthand(prefix: string, value: string): string[] {
  const out: string[] = [];
  const parts = value.trim().split(/\s+/);
  let sawWidth = false;
  for (const part of parts) {
    const p = part.toLowerCase();
    if (['none', 'hidden', 'solid', 'dashed', 'dotted', 'double'].includes(p)) {
      if (p === 'dashed') out.push(`${prefix}-dashed`);
      else if (p === 'dotted') out.push(`${prefix}-dotted`);
      else if (p === 'double') out.push(`${prefix}-double`);
      else if (p === 'none') out.push(`${prefix}-0`);
      continue;
    }
    const px = valueToPx(part);
    if (px !== null) {
      sawWidth = true;
      out.push(...borderWidthUtilities(prefix, part));
      continue;
    }
    if (normColor(part)) out.push(colorClass(prefix, part));
  }
  if (!sawWidth && out.length === 0) out.push(prefix);
  return out.length ? out : [prefix];
}

function pctToFraction(pct: number): string | null {
  const table: [number, string][] = [
    [12.5, '1/8'], [16.667, '1/6'], [20, '1/5'], [25, '1/4'], [33.333, '1/3'], [37.5, '3/8'], [40, '2/5'],
    [50, '1/2'], [60, '3/5'], [62.5, '5/8'], [66.667, '2/3'], [75, '3/4'], [80, '4/5'], [83.333, '5/6'], [87.5, '7/8'], [100, 'full'],
  ];
  for (const [n, f] of table) if (Math.abs(n - pct) < 0.2) return f;
  return null;
}

/* --------------------------- CSS → Tailwind (rule) ------------------------- */

export interface TailwindSuggestion {
  selector: string;
  line: number;
  classes: string[];
  note?: string;
}

export interface CssToTailwindResult {
  text: string;
  items: TailwindSuggestion[];
  utilities: number;
  fallback: number;
}

const VARIANT_PSEUDOS: Record<string, string> = {
  hover: 'hover', focus: 'focus', active: 'active', 'focus-visible': 'focus-visible', 'focus-within': 'focus-within',
  disabled: 'disabled', checked: 'checked', visited: 'visited', 'first-child': 'first', 'last-child': 'last',
  'nth-child(even)': 'even', 'nth-child(odd)': 'odd', 'first-of-type': 'first-of-type', 'last-of-type': 'last-of-type',
  placeholder: 'placeholder', before: 'before', after: 'after', 'group-hover': 'group-hover',
};

function variantFromAtRules(atRules: string[]): { prefix: string; ok: boolean } {
  let prefix = '';
  for (const at of atRules || []) {
    const m = at.match(/^@media\s+(.+)$/i);
    if (m) {
      const q = m[1].toLowerCase();
      if (/prefers-color-scheme:\s*dark/.test(q)) prefix += 'dark:';
      else if (/prefers-reduced-motion:\s*reduce/.test(q)) prefix += 'motion-reduce:';
      else {
        const min = q.match(/min-width:\s*([\d.]+)px/);
        if (min) {
          const px = parseFloat(min[1]);
          const bp: [number, string][] = [[640, 'sm'], [768, 'md'], [1024, 'lg'], [1280, 'xl'], [1536, '2xl']];
          const found = bp.find(([w]) => px === w);
          if (found) prefix += `${found[1]}:`;
          else return { prefix, ok: false };
        } else return { prefix, ok: false };
      }
    } else if (/^@supports|^@container|^@layer|^@media/i.test(at)) {
      // @layer is fine (no prefix), anything else is not representable as a simple variant
      if (!/^@layer/i.test(at)) return { prefix, ok: false };
    }
  }
  return { prefix, ok: true };
}

function pseudoVariant(selector: string): { variant: string; base: string } {
  let variant = '';
  let base = selector;
  const re = /:([a-z-]+)(\([^)]*\))?/gi;
  let m: RegExpExecArray | null;
  const found: string[] = [];
  while ((m = re.exec(selector))) {
    const name = m[1].toLowerCase();
    const full = name + (m[2] || '');
    if (VARIANT_PSEUDOS[full] || VARIANT_PSEUDOS[name]) {
      found.push(VARIANT_PSEUDOS[full] || VARIANT_PSEUDOS[name]);
      base = base.replace(m[0], '');
    }
  }
  if (found.length) variant = found.join(':') + ':';
  return { variant, base: base.trim() || '*' };
}

export function cssToTailwind(css: string): CssToTailwindResult {
  let root;
  try {
    root = postcss.parse(css || '', { from: undefined });
  } catch {
    return { text: '/* CSS X-Ray: could not parse this CSS */', items: [], utilities: 0, fallback: 0 };
  }
  const items: TailwindSuggestion[] = [];
  let utilities = 0;
  let fallback = 0;

  function visit(container: any, atRules: string[]): void {
    for (const node of container.nodes || []) {
      if (node.type === 'rule') {
        const classes: string[] = [];
        let note: string | undefined;
        const atInfo = variantFromAtRules(atRules);
        if (!atInfo.ok) note = `at-rule not representable as a Tailwind variant: ${atRules[atRules.length - 1]}`;
        const selectors = String(node.selector || '').split(',').map((s: string) => s.trim()).filter(Boolean);
        if (selectors.length > 1) note = (note ? note + ' · ' : '') + 'selector list: first selector shown';
        const { variant: pseudoPrefix, base } = pseudoVariant(selectors[0] || '*');
        const variant = atInfo.prefix + pseudoPrefix;
        if (/[\s>+~]/.test(base) && base !== '*') {
          note = (note ? note + ' · ' : '') + `complex selector (${base}) — classes apply to the element`;
        }
        const local: string[] = [];
        for (const child of node.nodes || []) {
          if (child.type !== 'decl') continue;
          const utils = declToUtilities(child.prop, child.value);
          for (const u of utils) {
            if (u.startsWith('[') || u.includes('-[')) fallback += 1;
            else utilities += 1;
            if (!local.includes(u)) local.push(u);
          }
        }
        const withVariant = local.map((u) => (variant && !u.startsWith('-') ? variant + u : u));
        classes.push(...withVariant);
        items.push({ selector: node.selector, line: (node.source && node.source.start && node.source.start.line) || 1, classes, note });
        visit(node, atRules);
        continue;
      }
      if (node.type === 'atrule' && node.nodes) {
        visit(node, [...atRules, `@${node.name} ${node.params || ''}`.trim()]);
      }
    }
  }
  visit(root, []);

  const lines: string[] = ['/* CSS X-Ray · CSS → Tailwind suggestions (Tailwind v4 syntax; verify visually) */'];
  for (const item of items) {
    lines.push(`/* ${item.selector} (line ${item.line})${item.note ? ' — ' + item.note : ''} */`);
    lines.push(item.classes.length ? item.classes.join(' ') : '/* no declarations */');
  }
  if (!items.length) lines.push('/* no style rules found */');
  return { text: lines.join('\n') + '\n', items, utilities, fallback };
}

/* --------------------------- Tailwind → CSS (expand) ----------------------- */

export interface TailwindDecl {
  prop: string;
  value: string;
}

function spaceValue(token: string): string | null {
  if (token === '0') return '0px';
  if (token === 'px') return '1px';
  if (token === 'full') return '100%';
  if (token === 'auto') return 'auto';
  if (SPACING_BY_KEY.has(token)) return SPACING_BY_KEY.get(token)!;
  const arbVal = arbitraryInner(token);
  if (arbVal !== null) return arbVal.replace(/_/g, ' ');
  return null;
}

function arbitraryInner(token: string): string | null {
  const m = token.match(/^\[(.+)\]$/);
  return m ? m[1] : null;
}

function resolveColorToken(token: string): string | null {
  if (token === 'transparent') return 'transparent';
  if (token === 'current') return 'currentColor';
  const arbVal = arbitraryInner(token);
  if (arbVal !== null) {
    const v = arbVal.replace(/_/g, ' ');
    if (/^(#|rgb|hsl|oklch|oklab|color\(|var\()/i.test(v)) return v;
    return null;
  }
  if (token in COLOR_HEX) return COLOR_HEX[token];
  return null;
}

function resolveLength(token: string): string | null {
  const arbVal = arbitraryInner(token);
  if (arbVal !== null) return arbVal.replace(/_/g, ' ');
  return spaceValue(token);
}

export function utilityToDecls(tokenRaw: string): { decls: TailwindDecl[]; extraSelector?: string; unknown?: boolean } {
  const token = tokenRaw.replace(/^!/, '').replace(/!$/, '');
  // arbitrary property [prop:value]
  if (/^\[[a-z-]+:.+\]$/i.test(token)) {
    const inner = token.slice(1, -1);
    const idx = inner.indexOf(':');
    return { decls: [{ prop: inner.slice(0, idx), value: inner.slice(idx + 1).replace(/_/g, ' ') }] };
  }
  const arbProp = token.match(/^\[(--[\w-]+):(.+)\]$/);
  if (arbProp) return { decls: [{ prop: arbProp[1], value: arbProp[2].replace(/_/g, ' ') }] };

  const DISPLAY_INV: Record<string, string> = { block: 'block', inline: 'inline', 'inline-block': 'inline-block', flex: 'flex', 'inline-flex': 'inline-flex', grid: 'grid', 'inline-grid': 'inline-grid', hidden: 'none', contents: 'contents', 'flow-root': 'flow-root', table: 'table', 'table-row': 'table-row', 'table-cell': 'table-cell' };
  if (DISPLAY_INV[token]) return { decls: [{ prop: 'display', value: DISPLAY_INV[token] }] };
  if (POSITIONS.has(token)) return { decls: [{ prop: 'position', value: token }] };

  // inset / top / right / bottom / left / z
  let m = token.match(/^(top|right|bottom|left|inset|inset-x|inset-y)-(.+)$/);
  if (m) {
    const v = resolveLength(m[2]);
    if (v !== null) {
      const prop = m[1] === 'inset-x' ? ['left', 'right'] : m[1] === 'inset-y' ? ['top', 'bottom'] : [m[1]];
      return { decls: prop.map((p) => ({ prop: p, value: v })) };
    }
  }
  m = token.match(/^(-)?z-(.+)$/);
  if (m) {
    const inner = arbitraryInner(m[2]);
    const val = inner !== null ? inner : m[2] === 'auto' ? 'auto' : /^\d+$/.test(m[2]) ? m[2] : null;
    if (val !== null) return { decls: [{ prop: 'z-index', value: val }] };
  }

  // spacing family (m / p / gap / w / h …)
  m = token.match(/^(-)?(m|mx|my|mt|mr|mb|ml|p|px|py|pt|pr|pb|pl|gap|gap-x|gap-y|w|h|min-w|max-w|min-h|max-h)-(.+)$/);
  if (m) {
    const neg = !!m[1];
    const kind = m[2];
    const frac = m[3].match(/^(\d+)\/(\d+)$/);
    if (frac && ['w', 'h', 'min-w', 'max-w', 'min-h', 'max-h'].includes(kind)) {
      const pct = `${(Number(frac[1]) / Number(frac[2])) * 100}%`;
      const prop = kind === 'w' ? 'width' : kind === 'h' ? 'height' : kind === 'min-w' ? 'min-width' : kind === 'max-w' ? 'max-width' : kind === 'min-h' ? 'min-height' : 'max-height';
      return { decls: [{ prop, value: pct }] };
    }
    let value = resolveLength(m[3]);
    if (value !== null) {
      if (neg) value = value.startsWith('-') ? value.slice(1) : `-${value}`;
      const sides: Record<string, string[]> = {
        m: ['margin'], mx: ['margin-left', 'margin-right'], my: ['margin-top', 'margin-bottom'],
        mt: ['margin-top'], mr: ['margin-right'], mb: ['margin-bottom'], ml: ['margin-left'],
        p: ['padding'], px: ['padding-left', 'padding-right'], py: ['padding-top', 'padding-bottom'],
        pt: ['padding-top'], pr: ['padding-right'], pb: ['padding-bottom'], pl: ['padding-left'],
        gap: ['gap'], 'gap-x': ['column-gap'], 'gap-y': ['row-gap'],
        w: ['width'], h: ['height'], 'min-w': ['min-width'], 'max-w': ['max-width'], 'min-h': ['min-height'], 'max-h': ['max-height'],
      };
      if (kind === 'w' || kind === 'h' || kind.startsWith('min-') || kind.startsWith('max-')) {
        // fraction support: w-1/2 → 50%
        const frac = m[3].match(/^(\d+)\/(\d+)$/);
        if (frac) value = `${(Number(frac[1]) / Number(frac[2])) * 100}%`;
      }
      return { decls: sides[kind].map((p) => ({ prop: p, value })) };
    }
    // keyword sizes
    const kw: Record<string, string> = { auto: 'auto', full: '100%', screen: '100vw', fit: 'fit-content', min: 'min-content', max: 'max-content' };
    if (m[3] in kw && ['w', 'h', 'min-w', 'max-w', 'min-h', 'max-h', 'm', 'mt', 'mr', 'mb', 'ml', 'mx', 'my'].includes(kind)) {
      const k = m[3];
      const v = k === 'screen' && kind.startsWith('h') ? '100vh' : kw[k];
      const sides: Record<string, string[]> = { m: ['margin'], mx: ['margin-left', 'margin-right'], my: ['margin-top', 'margin-bottom'], mt: ['margin-top'], mr: ['margin-right'], mb: ['margin-bottom'], ml: ['margin-left'], w: ['width'], h: ['height'], 'min-w': ['min-width'], 'max-w': ['max-width'], 'min-h': ['min-height'], 'max-h': ['max-height'] };
      if (sides[kind]) return { decls: sides[kind].map((p) => ({ prop: p, value: v })) };
    }
  }

  // rounded family
  m = token.match(/^rounded(?:-(t|r|b|l|tl|tr|br|bl|s|e|ss|se|es|ee))?(?:-(.+))?$/);
  if (m) {
    const corner = m[1];
    const sizeKey = m[2] || 'DEFAULT';
    let v = sizeKey === 'DEFAULT' ? '0.25rem' : RADIUS_BY_KEY.get(sizeKey);
    if (!v) {
      const inner = arbitraryInner(sizeKey);
      if (inner !== null) v = inner.replace(/_/g, ' ');
    }
    if (v !== undefined) {
      if (!corner) {
        return { decls: [{ prop: 'border-radius', value: sizeKey === 'DEFAULT' ? '0.25rem' : v }] };
      }
      const map: Record<string, string[]> = {
        t: ['border-top-left-radius', 'border-top-right-radius'], r: ['border-top-right-radius', 'border-bottom-right-radius'],
        b: ['border-bottom-left-radius', 'border-bottom-right-radius'], l: ['border-top-left-radius', 'border-bottom-left-radius'],
        tl: ['border-top-left-radius'], tr: ['border-top-right-radius'], br: ['border-bottom-right-radius'], bl: ['border-bottom-left-radius'],
        s: ['border-start-start-radius', 'border-end-start-radius'], e: ['border-start-end-radius', 'border-end-end-radius'],
      };
      if (map[corner]) return { decls: map[corner].map((p) => ({ prop: p, value: sizeKey === 'DEFAULT' ? '0.25rem' : v })) };
    }
  }

  // border widths / styles
  m = token.match(/^border(?:-(t|r|b|l|x|y))?(?:-(0|2|4|8|\[.+?\]))?$/);
  if (m && token !== 'border-solid' && token !== 'border-dashed' && token !== 'border-dotted' && token !== 'border-none' && token !== 'border-double') {
    const side = m[1];
    const width = m[2] || '1';
    let w: string;
    if (width === '1') w = '1px';
    else if (width === '0') w = '0px';
    else if (/^\d+$/.test(width)) w = `${width}px`;
    else w = String(arbitraryInner(width)).replace(/_/g, ' ');
    const map: Record<string, string[]> = {
      '': ['border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width'],
      t: ['border-top-width'], r: ['border-right-width'], b: ['border-bottom-width'], l: ['border-left-width'],
      x: ['border-left-width', 'border-right-width'], y: ['border-top-width', 'border-bottom-width'],
    };
    const decls = map[side || ''].map((p) => ({ prop: p, value: w }));
    if (w !== '0px') decls.push({ prop: 'border-style', value: 'solid' });
    return { decls };
  }
  if (token === 'border-dashed' || token === 'border-dotted' || token === 'border-double') return { decls: [{ prop: 'border-style', value: token.replace('border-', '') }] };
  if (token === 'border-none') return { decls: [{ prop: 'border-style', value: 'none' }] };

  // colors for border / bg / text
  m = token.match(/^border(?:-(t|r|b|l))?-(.+)$/);
  if (m) {
    const col = resolveColorToken(m[2]);
    if (col) {
      const prop = m[1] ? `border-${m[1]}-color` : 'border-color';
      return { decls: [{ prop, value: col }] };
    }
  }
  m = token.match(/^bg-(.+)$/);
  if (m) {
    const arbVal = arbitraryInner(m[1]);
    if (arbVal !== null) {
      const v = arbVal.replace(/_/g, ' ');
      if (/^(url\(|linear-gradient|radial-gradient|conic-gradient|image-set)/i.test(v)) return { decls: [{ prop: 'background-image', value: v }] };
      return { decls: [{ prop: 'background-color', value: v }] };
    }
    const col = resolveColorToken(m[1]);
    if (col) return { decls: [{ prop: 'background-color', value: col }] };
  }
  m = token.match(/^text-(.+)$/);
  if (m) {
    const t = m[1];
    if (['left', 'center', 'right', 'justify', 'start', 'end'].includes(t)) return { decls: [{ prop: 'text-align', value: t === 'start' ? 'left' : t === 'end' ? 'right' : t }] };
    if (t === 'ellipsis') return { decls: [{ prop: 'text-overflow', value: 'ellipsis' }] };
    if (t === 'nowrap') return { decls: [{ prop: 'white-space', value: 'nowrap' }] };
    if (FONT_SIZE_BY_KEY.has(t)) {
      const [size, lh] = FONT_SIZE_BY_KEY.get(t)!;
      return { decls: [{ prop: 'font-size', value: size }, { prop: 'line-height', value: lh }] };
    }
    const arbVal = arbitraryInner(t);
    if (arbVal !== null) {
      const v = arbVal.replace(/_/g, ' ');
      if (/^(#|rgb|hsl|oklch|color\(|var\()/i.test(v)) return { decls: [{ prop: 'color', value: v }] };
      return { decls: [{ prop: 'font-size', value: v }] };
    }
    const col = resolveColorToken(t);
    if (col) return { decls: [{ prop: 'color', value: col }] };
  }
  // font weight / family
  m = token.match(/^font-(.+)$/);
  if (m) {
    if (FONT_WEIGHTS[m[1]]) return { decls: [{ prop: 'font-weight', value: FONT_WEIGHTS[m[1]] }] };
    const arbVal = arbitraryInner(m[1]);
    if (arbVal !== null) return { decls: [{ prop: 'font-weight', value: arbVal.replace(/_/g, ' ') }] };
    const families: Record<string, string> = {
      sans: 'ui-sans-serif, system-ui, sans-serif, "Apple Color Emoji", "Segoe UI Emoji"',
      serif: 'ui-serif, Georgia, Cambria, "Times New Roman", serif',
      mono: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
    };
    if (families[m[1]]) return { decls: [{ prop: 'font-family', value: families[m[1]] }] };
  }
  if (token === 'italic') return { decls: [{ prop: 'font-style', value: 'italic' }] };
  if (token === 'not-italic') return { decls: [{ prop: 'font-style', value: 'normal' }] };

  // leading / tracking / opacity / z / duration
  m = token.match(/^leading-(.+)$/);
  if (m) {
    const map: Record<string, string> = { none: '1', tight: '1.25', snug: '1.375', normal: '1.5', relaxed: '1.625', loose: '2' };
    const v = map[m[1]] ?? (arbitraryInner(m[1]) !== null ? String(arbitraryInner(m[1])).replace(/_/g, ' ') : null);
    if (v !== null) return { decls: [{ prop: 'line-height', value: v }] };
  }
  m = token.match(/^tracking-(.+)$/);
  if (m) {
    const map: Record<string, string> = { tighter: '-0.05em', tight: '-0.025em', normal: '0em', wide: '0.025em', wider: '0.05em', widest: '0.1em' };
    const v = map[m[1]] ?? (arbitraryInner(m[1]) !== null ? String(arbitraryInner(m[1])).replace(/_/g, ' ') : null);
    if (v !== null) return { decls: [{ prop: 'letter-spacing', value: v }] };
  }
  m = token.match(/^opacity-(.+)$/);
  if (m) {
    const v = /^\d+$/.test(m[1]) ? String(Number(m[1]) / 100) : arbitraryInner(m[1]) !== null ? String(arbitraryInner(m[1])) : null;
    if (v !== null) return { decls: [{ prop: 'opacity', value: v }] };
  }

  // flex / grid / alignment
  if (token === 'flex-row') return { decls: [{ prop: 'flex-direction', value: 'row' }] };
  if (token === 'flex-col') return { decls: [{ prop: 'flex-direction', value: 'column' }] };
  if (token === 'flex-row-reverse') return { decls: [{ prop: 'flex-direction', value: 'row-reverse' }] };
  if (token === 'flex-col-reverse') return { decls: [{ prop: 'flex-direction', value: 'column-reverse' }] };
  if (token === 'flex-wrap') return { decls: [{ prop: 'flex-wrap', value: 'wrap' }] };
  if (token === 'flex-nowrap') return { decls: [{ prop: 'flex-wrap', value: 'nowrap' }] };
  if (token === 'flex-1') return { decls: [{ prop: 'flex', value: '1 1 0%' }] };
  if (token === 'flex-auto') return { decls: [{ prop: 'flex', value: '1 1 auto' }] };
  if (token === 'flex-initial') return { decls: [{ prop: 'flex', value: '0 1 auto' }] };
  if (token === 'flex-none') return { decls: [{ prop: 'flex', value: 'none' }] };
  if (token === 'grow') return { decls: [{ prop: 'flex-grow', value: '1' }] };
  if (token === 'grow-0') return { decls: [{ prop: 'flex-grow', value: '0' }] };
  if (token === 'shrink') return { decls: [{ prop: 'flex-shrink', value: '1' }] };
  if (token === 'shrink-0') return { decls: [{ prop: 'flex-shrink', value: '0' }] };
  m = token.match(/^(items|justify|self|content)-(start|end|center|baseline|stretch|between|around|evenly|auto)$/);
  if (m) {
    const propMap: Record<string, string> = { items: 'align-items', justify: 'justify-content', self: 'align-self', content: 'align-content' };
    const valMap: Record<string, string> = { start: 'flex-start', end: 'flex-end', center: 'center', baseline: 'baseline', stretch: 'stretch', between: 'space-between', around: 'space-around', evenly: 'space-evenly', auto: 'auto' };
    return { decls: [{ prop: propMap[m[1]], value: valMap[m[2]] }] };
  }
  m = token.match(/^grid-cols-(.+)$/);
  if (m) {
    if (/^\d+$/.test(m[1])) return { decls: [{ prop: 'grid-template-columns', value: `repeat(${m[1]}, minmax(0, 1fr))` }] };
    const inner = arbitraryInner(m[1]);
    if (inner !== null) return { decls: [{ prop: 'grid-template-columns', value: inner.replace(/_/g, ' ') }] };
  }
  m = token.match(/^grid-rows-(.+)$/);
  if (m) {
    if (/^\d+$/.test(m[1])) return { decls: [{ prop: 'grid-template-rows', value: `repeat(${m[1]}, minmax(0, 1fr))` }] };
    const inner = arbitraryInner(m[1]);
    if (inner !== null) return { decls: [{ prop: 'grid-template-rows', value: inner.replace(/_/g, ' ') }] };
  }
  m = token.match(/^col-span-(\d+)$/);
  if (m) return { decls: [{ prop: 'grid-column', value: `span ${m[1]} / span ${m[1]}` }] };
  m = token.match(/^row-span-(\d+)$/);
  if (m) return { decls: [{ prop: 'grid-row', value: `span ${m[1]} / span ${m[1]}` }] };

  // typography bits
  if (token === 'underline' || token === 'overline' || token === 'line-through') return { decls: [{ prop: 'text-decoration-line', value: token }] };
  if (token === 'no-underline') return { decls: [{ prop: 'text-decoration-line', value: 'none' }] };
  if (['uppercase', 'lowercase', 'capitalize'].includes(token)) return { decls: [{ prop: 'text-transform', value: token }] };
  if (token === 'normal-case') return { decls: [{ prop: 'text-transform', value: 'none' }] };
  if (token === 'truncate') return { decls: [{ prop: 'overflow', value: 'hidden' }, { prop: 'text-overflow', value: 'ellipsis' }, { prop: 'white-space', value: 'nowrap' }] };
  if (token === 'sr-only') {
    return {
      decls: [
        { prop: 'position', value: 'absolute' }, { prop: 'width', value: '1px' }, { prop: 'height', value: '1px' },
        { prop: 'padding', value: '0px' }, { prop: 'margin', value: '-1px' }, { prop: 'overflow', value: 'hidden' },
        { prop: 'clip', value: 'rect(0, 0, 0, 0)' }, { prop: 'white-space', value: 'nowrap' }, { prop: 'border-width', value: '0px' },
      ],
    };
  }
  m = token.match(/^overflow(?:-(x|y))?-(auto|hidden|visible|scroll|clip)$/);
  if (m) return { decls: [{ prop: m[1] ? `overflow-${m[1]}` : 'overflow', value: m[2] }] };
  if (token === 'invisible') return { decls: [{ prop: 'visibility', value: 'hidden' }] };
  if (token === 'visible') return { decls: [{ prop: 'visibility', value: 'visible' }] };
  m = token.match(/^cursor-(.+)$/);
  if (m) return { decls: [{ prop: 'cursor', value: m[1] }] };
  m = token.match(/^select-(none|text|all|auto)$/);
  if (m) return { decls: [{ prop: 'user-select', value: m[1] }] };
  m = token.match(/^list-(disc|decimal|none)$/);
  if (m) return { decls: [{ prop: 'list-style-type', value: m[1] }] };
  m = token.match(/^object-(contain|cover|fill|none|scale-down)$/);
  if (m) return { decls: [{ prop: 'object-fit', value: m[1] }] };
  if (token === 'pointer-events-none') return { decls: [{ prop: 'pointer-events', value: 'none' }] };
  if (token === 'pointer-events-auto') return { decls: [{ prop: 'pointer-events', value: 'auto' }] };

  // shadows
  if (token === 'shadow-none') return { decls: [{ prop: 'box-shadow', value: '0 0 #0000' }] };
  const shadows: Record<string, string> = {
    shadow: '0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)',
    'shadow-sm': '0 1px 2px 0 rgb(0 0 0 / 0.05)',
    'shadow-md': '0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)',
    'shadow-lg': '0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)',
    'shadow-xl': '0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)',
    'shadow-2xl': '0 25px 50px -12px rgb(0 0 0 / 0.25)',
  };
  if (shadows[token]) return { decls: [{ prop: 'box-shadow', value: shadows[token] }] };
  if (token.startsWith('shadow-')) {
    const inner = arbitraryInner(token.slice(7));
    if (inner !== null) return { decls: [{ prop: 'box-shadow', value: inner.replace(/_/g, ' ') }] };
  }

  // transition / duration
  if (token === 'transition') {
    return {
      decls: [
        { prop: 'transition-property', value: 'color, background-color, border-color, text-decoration-color, fill, stroke, opacity, box-shadow, transform, filter, backdrop-filter' },
        { prop: 'transition-timing-function', value: 'cubic-bezier(0.4, 0, 0.2, 1)' },
        { prop: 'transition-duration', value: '150ms' },
      ],
    };
  }
  if (token === 'transition-none') return { decls: [{ prop: 'transition-property', value: 'none' }] };
  m = token.match(/^duration-(\d+)$/);
  if (m) return { decls: [{ prop: 'transition-duration', value: `${m[1]}ms` }] };

  // divide / space between children
  m = token.match(/^space-(y|x)-(.+)$/);
  if (m) {
    const v = resolveLength(m[2]);
    if (v !== null) {
      const prop = m[1] === 'y' ? 'margin-top' : 'margin-left';
      return { decls: [{ prop, value: v }], extraSelector: ' > :not([hidden]) ~ :not([hidden])' };
    }
  }

  return { decls: [], unknown: true };
}

/* ------------------------- Tailwind → CSS (document) ----------------------- */

export interface TailwindToCssResult {
  css: string;
  classes: { token: string; selector: string; declarations: number }[];
  unknown: string[];
}

export function extractClassTokens(input: string): string[] {
  const text = String(input || '');
  const out: string[] = [];
  const attrRe = /(?:class|className)\s*=\s*(?:"([^"]*)"|'([^']*)'|`([^`]*)`)/g;
  let m: RegExpExecArray | null;
  let found = false;
  while ((m = attrRe.exec(text))) {
    found = true;
    const body = m[1] ?? m[2] ?? m[3] ?? '';
    for (const t of body.split(/\s+/)) {
      if (t && !t.includes('${') && !t.includes('{') && !t.includes('}')) out.push(t);
    }
  }
  if (!found) {
    for (const t of text.split(/\s+/)) if (t && !t.includes('{') && !t.includes('}')) out.push(t);
  }
  return Array.from(new Set(out));
}

function cssEscapeClass(token: string): string {
  return token.replace(/([^a-zA-Z0-9_-])/g, '\\$1');
}

const BREAKPOINTS: Record<string, number> = { sm: 640, md: 768, lg: 1024, xl: 1280, '2xl': 1536 };

function splitVariants(token: string): { variants: string[]; utility: string } {
  const parts: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of token) {
    if (ch === '[' || ch === '(') depth++;
    if (ch === ']' || ch === ')') depth = Math.max(0, depth - 1);
    if (ch === ':' && depth === 0) {
      parts.push(cur);
      cur = '';
    } else cur += ch;
  }
  parts.push(cur);
  const utility = parts.pop() || '';
  return { variants: parts.filter(Boolean), utility };
}

export function tailwindToCss(input: string): TailwindToCssResult {
  const tokens = extractClassTokens(input);
  const unknown: string[] = [];
  const rules = new Map<string, { selector: string; media: string | null; decls: TailwindDecl[] }>();
  const classes: { token: string; selector: string; declarations: number }[] = [];

  for (const token of tokens) {
    const { variants, utility } = splitVariants(token);
    if (!utility) continue;
    const res = utilityToDecls(utility);
    if (res.unknown || !res.decls.length) {
      unknown.push(token);
      continue;
    }
    let media: string | null = null;
    let pseudo = '';
    let ok = true;
    for (const v of variants) {
      if (v in BREAKPOINTS) {
        const mq = `(min-width: ${BREAKPOINTS[v]}px)`;
        media = media ? `${media} and ${mq}` : mq;
      } else if (v === 'dark') {
        media = media ? `${media} and (prefers-color-scheme: dark)` : '(prefers-color-scheme: dark)';
      } else if (['hover', 'focus', 'active', 'focus-visible', 'focus-within', 'disabled', 'checked', 'visited', 'first-child', 'last-child', 'first-of-type', 'last-of-type'].includes(v)) {
        pseudo += `:${v}`;
      } else if (v === 'before' || v === 'after') {
        pseudo += `::${v}`;
      } else {
        ok = false;
      }
    }
    if (!ok) {
      unknown.push(token);
      continue;
    }
    const selector = `.${cssEscapeClass(token)}${pseudo}${res.extraSelector || ''}`;
    const key = `${media || ''}||${selector}`;
    let entry = rules.get(key);
    if (!entry) {
      entry = { selector, media, decls: [] };
      rules.set(key, entry);
    }
    for (const d of res.decls) {
      if (!entry.decls.some((x) => x.prop === d.prop && x.value === d.value)) entry.decls.push(d);
    }
    classes.push({ token, selector, declarations: res.decls.length });
  }

  const lines: string[] = ['/* CSS X-Ray · Tailwind → CSS (expanded utilities for the classes found) */'];
  const groups = new Map<string, { selector: string; media: string | null; decls: TailwindDecl[] }[]>();
  for (const entry of rules.values()) {
    const key = entry.media || '';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(entry);
  }
  for (const [media, list] of groups) {
    const block = list
      .map((r) => `  ${r.selector} { ${r.decls.map((d) => `${d.prop}: ${d.value};`).join(' ')} }`)
      .join('\n');
    if (media) lines.push(`@media ${media} {\n${block}\n}`);
    else lines.push(block);
  }
  if (unknown.length) lines.push(`/* not Tailwind utilities (left untouched): ${unknown.join(' ')} */`);
  return { css: lines.join('\n') + '\n', classes, unknown };
}
