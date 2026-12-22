// DOM exploration that runs in a real browser context (sandboxed iframe in the web app,
// Playwright page in the CLI). runExplorer() is deliberately self-contained: the CLI sends
// its source text into the page with eval(), so it must not reference module-scope imports.

export interface ExploreOptions {
  viewportId: string;
  mode: 'static' | 'interactive';
  probes: { sel: string; kind: string; probe: string; baseProbe: string }[];
  mediaQueries: string[];
  supportsQueries: string[];
  maxTriggers?: number;
  settleMs?: number;
  stateSweep?: boolean;
}

export interface ExploreEvidence {
  viewportId: string;
  classes: Record<string, number>;
  ids: Record<string, number>;
  tags: Record<string, number>;
  attrs: Record<string, number>;
  attrValues: Record<string, number>;
  matched: Record<string, number>;
  baseMatched: Record<string, number>;
  invalid: string[];
  media: Record<string, boolean>;
  supports: Record<string, boolean>;
  clicks: number;
  focuses: number;
  scrolls: number;
  hovers: number;
}

export async function runExplorer(doc: any, win: any, opts: ExploreOptions): Promise<ExploreEvidence> {
  const sleep = (ms: number) => new Promise<void>((res) => setTimeout(res, ms));
  const raf = () =>
    new Promise<void>((res) => {
      let done = false;
      const finish = () => {
        if (!done) {
          done = true;
          res();
        }
      };
      try {
        if (win.requestAnimationFrame) win.requestAnimationFrame(finish);
        else setTimeout(finish, 16);
        setTimeout(finish, 80);
      } catch {
        finish();
      }
    });

  const classes: Record<string, number> = {};
  const ids: Record<string, number> = {};
  const tags: Record<string, number> = {};
  const attrs: Record<string, number> = {};
  const attrValues: Record<string, number> = {};
  const matched: Record<string, number> = {};
  const baseMatched: Record<string, number> = {};
  const invalid: string[] = [];
  const media: Record<string, boolean> = {};
  const supports: Record<string, boolean> = {};
  let clicks = 0;
  let focuses = 0;
  let scrolls = 0;
  let hovers = 0;

  const bump = (map: Record<string, number>, key: string) => {
    if (!key) return;
    map[key] = (map[key] || 0) + 1;
  };

  function collectDom(): void {
    let all: any;
    try {
      all = doc.querySelectorAll('*');
    } catch {
      return;
    }
    for (let i = 0; i < all.length; i++) {
      const el = all[i];
      try {
        const tag = String(el.tagName || '').toLowerCase();
        if (tag) bump(tags, tag);
        const cl = el.classList;
        if (cl) for (let j = 0; j < cl.length; j++) bump(classes, cl[j]);
        if (el.id) bump(ids, String(el.id));
        const at = el.attributes;
        if (at) {
          for (let j = 0; j < at.length; j++) {
            const name = String(at[j].name || '').toLowerCase();
            bump(attrs, name);
            bump(attrValues, name + ':' + String(at[j].value || '').toLowerCase());
          }
        }
      } catch {
        /* ignore exotic nodes (svg use, templates) */
      }
    }
  }

  function evalProbes(kind: string | null): void {
    const probes = opts.probes || [];
    for (let i = 0; i < probes.length; i++) {
      const p = probes[i];
      if (p.kind === 'invalid') continue;
      if (kind && p.kind !== kind) continue;
      if (p.kind === 'direct') {
        try {
          const n = doc.querySelectorAll(p.probe).length;
          if (!matched[p.sel] || n > matched[p.sel]) matched[p.sel] = n;
        } catch {
          if (invalid.indexOf(p.sel) < 0) invalid.push(p.sel);
          matched[p.sel] = 0;
        }
        continue;
      }
      // state / pseudo: real match (may be active), plus base-selector match
      if (p.probe) {
        try {
          const n = doc.querySelectorAll(p.probe).length;
          if (n > (matched[p.sel] || 0)) matched[p.sel] = n;
        } catch {
          /* pseudo-element probes may be invalid; that's expected */
        }
      }
      if (p.baseProbe) {
        try {
          const n = doc.querySelectorAll(p.baseProbe).length;
          if (n > (baseMatched[p.sel] || 0)) baseMatched[p.sel] = n;
        } catch {
          if (invalid.indexOf(p.sel) < 0) invalid.push(p.sel);
        }
      }
    }
  }

  collectDom();
  evalProbes('direct');
  evalProbes('state');
  evalProbes('pseudo');

  try {
    const mq = opts.mediaQueries || [];
    for (let i = 0; i < mq.length; i++) {
      try {
        media[mq[i]] = !!(win.matchMedia && win.matchMedia(mq[i]).matches);
      } catch {
        media[mq[i]] = false;
      }
    }
    const sq = opts.supportsQueries || [];
    for (let i = 0; i < sq.length; i++) {
      try {
        supports[sq[i]] = !!(win.CSS && win.CSS.supports && win.CSS.supports(sq[i]));
      } catch {
        supports[sq[i]] = false;
      }
    }
  } catch {
    /* ignore */
  }

  const sweep = opts.stateSweep !== false;
  if (sweep) {
    // Never let a click navigate the frame or submit a form.
    const guard = (ev: any) => {
      try {
        if (ev.type === 'submit') {
          ev.preventDefault();
          return;
        }
        const t = ev.target && ev.target.closest ? ev.target.closest('a[href], button, input[type="submit"]') : null;
        if (!t) return;
        if (t.tagName === 'A') {
          const href = t.getAttribute('href') || '';
          if (href.charAt(0) === '#') return; // allow same-page :target jumps
        }
        ev.preventDefault();
      } catch {
        /* ignore */
      }
    };
    try {
      doc.addEventListener('click', guard, true);
      doc.addEventListener('submit', guard, true);
    } catch {
      /* ignore */
    }

    const interactive = opts.mode === 'interactive';
    const groups = interactive
      ? [
          '[aria-expanded]',
          '[data-bs-toggle]',
          '[data-toggle]',
          '[role="tab"]',
          'summary',
          '[popovertarget]',
          '.dropdown-toggle',
          '.accordion-button',
          'button',
          '[role="button"]',
          'label[for]',
          'input[type="checkbox"]',
          'input[type="radio"]',
          'a[href^="#"]',
        ]
      : ['summary', '[popovertarget]', 'label[for]', 'input[type="checkbox"]', 'input[type="radio"]', 'a[href^="#"]'];

    const triggers: any[] = [];
    const seen: any[] = [];
    for (let g = 0; g < groups.length; g++) {
      let found: any = null;
      try {
        found = doc.querySelectorAll(groups[g]);
      } catch {
        found = null;
      }
      if (!found) continue;
      for (let i = 0; i < found.length; i++) {
        const el = found[i];
        if (seen.indexOf(el) >= 0) continue;
        seen.push(el);
        triggers.push(el);
      }
    }
    const limit = Math.min(opts.maxTriggers || 24, 40);
    const settle = opts.settleMs !== undefined ? opts.settleMs : interactive ? 25 : 0;
    let used = 0;
    for (let i = 0; i < triggers.length && used < limit; i++) {
      const el = triggers[i];
      try {
        if (el.disabled) continue;
        if (el.tagName === 'INPUT' && (el.type === 'checkbox' || el.type === 'radio') && el.disabled) continue;
        el.click();
        clicks++;
        used++;
      } catch {
        continue;
      }
      await raf();
      if (settle) await sleep(settle);
      collectDom();
      evalProbes('direct');
      evalProbes('state');
    }

    // Focus sweep: :focus / :focus-within / :focus-visible-capable states.
    const focusables: any[] = [];
    const fSeen: any[] = [];
    const fSel = 'input, select, textarea, button, a[href], [tabindex]';
    let foundF: any = null;
    try {
      foundF = doc.querySelectorAll(fSel);
    } catch {
      foundF = null;
    }
    if (foundF) {
      for (let i = 0; i < foundF.length && focusables.length < limit; i++) {
        const el = foundF[i];
        if (fSeen.indexOf(el) >= 0) continue;
        fSeen.push(el);
        if (el.disabled) continue;
        focusables.push(el);
      }
    }
    for (let i = 0; i < focusables.length; i++) {
      try {
        focusables[i].focus({ preventScroll: true });
        focuses++;
      } catch {
        continue;
      }
      await raf();
      evalProbes('state');
      evalProbes('pseudo');
    }
    try {
      if (doc.activeElement && doc.activeElement.blur) doc.activeElement.blur();
    } catch {
      /* ignore */
    }

    // Scroll sweep.
    try {
      const h = Math.max(
        (doc.documentElement && doc.documentElement.scrollHeight) || 0,
        (doc.body && doc.body.scrollHeight) || 0
      );
      win.scrollTo(0, h);
      scrolls++;
      await raf();
      collectDom();
      evalProbes('direct');
      evalProbes('state');
      win.scrollTo(0, 0);
    } catch {
      /* ignore */
    }

    // Clear an accidental :target hash so later viewports start clean.
    try {
      if (win.location && win.location.hash) {
        if (win.history && win.history.replaceState) win.history.replaceState(null, '', win.location.pathname + win.location.search);
      }
    } catch {
      /* about:srcdoc may refuse replaceState */
    }
  }

  return { viewportId: opts.viewportId, classes, ids, tags, attrs, attrValues, matched, baseMatched, invalid, media, supports, clicks, focuses, scrolls, hovers };
}

/* ------------------------------- merging ---------------------------------- */

export function emptyEvidence(viewports: string[] = []): Partial<import('./types').Observation> {
  return {
    classes: {},
    ids: {},
    tags: {},
    attrs: {},
    attrValues: {},
    matched: {},
    baseMatched: {},
    invalidSelectors: [],
    viewports: viewports.slice(),
    media: {},
    supports: {},
    clicks: 0,
    focuses: 0,
    scrolls: 0,
    hovers: 0,
    pages: 0,
    scriptsBlocked: false,
    stateSweep: false,
    hasDomEvidence: false,
  };
}

function mergeCountMapMax(a: Record<string, number>, b: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = { ...a };
  for (const k of Object.keys(b)) out[k] = Math.max(out[k] || 0, b[k] || 0);
  return out;
}

function mergeCountMapSum(a: Record<string, number>, b: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = { ...a };
  for (const k of Object.keys(b)) out[k] = (out[k] || 0) + (b[k] || 0);
  return out;
}

/** Merge one viewport's exploration evidence into an accumulated Observation. */
export function mergeEvidence(obs: Partial<import('./types').Observation>, ev: ExploreEvidence): Partial<import('./types').Observation> {
  const base = obs || {};
  const media = { ...(base.media || {}) };
  for (const q of Object.keys(ev.media || {})) {
    const prev = media[q] || { active: false, at: [] };
    const at = prev.at.slice();
    if (ev.media[q] && at.indexOf(ev.viewportId) < 0) at.push(ev.viewportId);
    media[q] = { active: prev.active || !!ev.media[q], at };
  }
  const supports = { ...(base.supports || {}) };
  for (const q of Object.keys(ev.supports || {})) supports[q] = supports[q] === true || !!ev.supports[q];
  const viewports = (base.viewports || []).slice();
  if (viewports.indexOf(ev.viewportId) < 0 && ev.viewportId) viewports.push(ev.viewportId);
  const invalidSelectors = (base.invalidSelectors || []).slice();
  for (const s of ev.invalid || []) if (invalidSelectors.indexOf(s) < 0) invalidSelectors.push(s);

  return {
    ...base,
    classes: mergeCountMapSum(base.classes || {}, ev.classes),
    ids: mergeCountMapSum(base.ids || {}, ev.ids),
    tags: mergeCountMapSum(base.tags || {}, ev.tags),
    attrs: mergeCountMapSum(base.attrs || {}, ev.attrs),
    attrValues: mergeCountMapSum(base.attrValues || {}, ev.attrValues),
    matched: mergeCountMapMax(base.matched || {}, ev.matched || {}),
    baseMatched: mergeCountMapMax(base.baseMatched || {}, ev.baseMatched || {}),
    invalidSelectors,
    viewports,
    media,
    supports,
    clicks: (base.clicks || 0) + (ev.clicks || 0),
    focuses: (base.focuses || 0) + (ev.focuses || 0),
    scrolls: (base.scrolls || 0) + (ev.scrolls || 0),
    hovers: (base.hovers || 0) + (ev.hovers || 0),
    hasDomEvidence: true,
  };
}
