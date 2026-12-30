# CSS X-Ray

**Before you purge, X-ray.**

CSS X-Ray opens your page in a real browser, explores three viewports and interactive states, and splits every CSS rule into **Verified unused**, **Review** or **Used** — with evidence. Delete only what is verified; keep everything uncertain.

> PurgeCSS reads your text and deletes any selector it cannot find. CSS X-Ray renders the page and checks the live DOM, the source, and the states — then shows you why.

- 🌐 **Web app (0 uploads, runs in your tab):** https://cssxray.vercel.app · 한국어: https://cssxray.vercel.app/ko
- 📦 **CLI:** `npx --yes github:lovesm0631-glitch/cssxray ./dist` (not on npm yet — runs straight from GitHub)
- 🐙 **Source:** https://github.com/lovesm0631-glitch/cssxray
- 💳 **Pro ($9 once):** https://hongsam0.gumroad.com/l/cssxray-pro
- ⌨️ **Sibling tool — keyboard focus:** [Focus X-Ray](https://focusxray.vercel.app) (https://github.com/lovesm0631-glitch/focusxray) — press Tab in a real browser and catch missing focus rings, sticky-header occlusion and 3:1 focus contrast with pixel evidence.

---

## Who it's for (and who it's not for)

CSS X-Ray is **not** for brand-new Tailwind v4 projects — Tailwind only generates the utilities you use, so there is nothing to purge. It is built for:

- legacy sites you inherited: **Bootstrap**, WordPress themes, jQuery-era custom CSS;
- teams moving hand-written CSS to Tailwind (the Pro bridge converts both ways);
- performance / SEO work where "delete unused CSS" must not break the layout.

## Three verdicts, conservative by default

| Verdict | Meaning | Deleted by default? |
| --- | --- | --- |
| **Verified unused** | 0 matches across every explored viewport and state, no class / id / attribute / tag token in the DOM or source, no pseudo, print, `prefers-*`, `@supports` or other conditional context. | ✅ yes |
| **Review** | Dynamic class patterns (`badge-${kind}` → `badge-*`), state pseudo-classes (`:hover`, `:focus`…), pseudo-elements, print / `prefers-*` / unobserved `@media`, `@supports`, source mentions, invalid selectors, unreferenced `@keyframes` / `@font-face` / `@property` / `@counter-style`. | ❌ kept (opt-in only) |
| **Used** | Matched in the DOM, matched through a base selector for a state rule, referenced by an animation / `font-family` / `var()` / `list-style`, `:root`, or safelisted. | ❌ kept |

Extra protections:

- `:root` and custom properties are always kept; unused custom properties are reported in the result.
- `@media print`, `prefers-*`, unobserved `@supports` and `@container` blocks never auto-delete.
- Partial selector lists keep the used selectors and remove only the unmatchable ones (`.price, .old-price-v2` → `.price`).
- Unknown at-rules (`@tailwind`, `@apply`, `@mixin`…) are preserved with a warning.
- Your CSS is parsed with `postcss`; a syntax error is reported with its line instead of guessing.

## Quick start

### Web app — nothing leaves the tab

Open https://cssxray.vercel.app (or `/ko`), then:

1. press **Try the built-in sample** (a legacy dental-clinic page) or drop your HTML + CSS (or a folder / paste);
2. press **Run X-Ray** — the page renders in a sandboxed iframe (`sandbox="allow-same-origin"`, scripts blocked, CSP `default-src 'none'`) at **1920 / 768 / 375 px**, exploring native states (details, checkboxes, `:target`, focus, scroll);
3. review the evidence per rule, toggle **Cleaned preview**, and download the cleaned CSS, `.diff`, `.cssxray.json` safelist, JSON result and a self-contained **HTML report**.

The built-in sample: **93 rules → 28 Verified unused, 11 Review, 54 Used — 7.1 KB → 5.2 KB (−26.6%)**.

### CLI — `npx --yes github:lovesm0631-glitch/cssxray`

CSS X-Ray is **not published on npm yet** (`npx cssxray` will 404), so the CLI is installed straight from GitHub. The first run builds it (Node 20+ required).

```bash
npx --yes github:lovesm0631-glitch/cssxray ./dist                       # local folder (serves it, opens in local Chromium)
npx --yes github:lovesm0631-glitch/cssxray ./index.html --css style.css # explicit file + stylesheet
npx --yes github:lovesm0631-glitch/cssxray http://localhost:3000        # a local URL
```

Working on the repo instead? `git clone https://github.com/lovesm0631-glitch/cssxray.git && cd cssxray && npm install` builds `lib/` locally — then `npx cssxray ./dist` (or `node lib/cli/index.js ./dist`) works inside that folder.

The CLI runs headless Chromium through `playwright-core` on your machine:

- real page scripts run, so tabs, modals and accordions are opened during the state sweep;
- a real mouse hover sweep exercises `:hover` rules;
- source text (HTML + inline scripts + same-origin external scripts) is scanned for dynamic class prefixes;
- outputs land in `./cssxray-out/`:

| File | Contents |
| --- | --- |
| `style.cleaned.css` | the cleaned stylesheet (only Verified unused removed) |
| `style.diff` | unified diff before → after |
| `.cssxray.json` | safelist draft (dynamic prefixes + source-mentioned names) |
| `cssxray-report.html` | self-contained report (no scripts, no external URLs) |
| `cssxray.json` | full machine-readable result (verdicts, evidence, observation) |
| `cssxray.sarif` | SARIF 2.1.0 for GitHub code scanning (`--format sarif`) |
| `cssxray-pixel-guard.json` + `pixel/*.png` | pixel guard result (`--pixel-guard`, Pro) |
| `cssxray.tailwind.txt` | CSS → Tailwind suggestions (`--tailwind`, Pro) |

CLI options:

```
--css <file>            Explicit stylesheet (repeatable). Default: <style> + <link rel=stylesheet> on the page
--out <dir>             Output directory (default: ./cssxray-out)
--safelist <file>       .cssxray.json safelist (glob strings, /regex/, exact names)
--prune-at-rules        Also delete unreferenced @keyframes / @font-face / @property / @counter-style (opt-in)
--no-sweep              Skip click / focus / scroll exploration
--viewports <list>      e.g. 1920,768,375 (default)
--lang <en|ko>          Report language (default en)
--json                  Print the JSON result to stdout
--quiet                 Less console output
--format <html|json|sarif>
--fail-on <metric:max>  Exit 2 when a metric exceeds max: unused-percent, unused-rules, unused-bytes, review

Pro (license key via --license or CSSXRAY_LICENSE)
--pages <n>             Crawl up to n same-origin pages (default 1 = free)
--pixel-guard           Screenshot-compare before/after at each viewport; failures downgrade every deletion to Review
--tailwind              Emit CSS → Tailwind suggestions
```

Exit codes: `0` ok · `1` error (or a Pro flag without a verified license) · `2` gate / pixel guard failed.

Browser for the CLI: `playwright-core` does not download a browser. Use `npx playwright install chromium`, or point `CSSXRAY_CHROME` to a Chromium/Chrome executable (a cached Playwright Chromium is found automatically).

### GitHub Action + SARIF

```yaml
name: css-xray
on: [push, pull_request]

jobs:
  xray:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: LOVEsm0631-glitch/cssxray@main
        with:
          target: ./dist
          safelist: .cssxray.json
          format: sarif
          fail-on: unused-percent:50      # Pro
          license: ${{ secrets.CSSXRAY_LICENSE }}
      - uses: github/codeql-action/upload-sarif@v3
        if: always()
        with:
          sarif_file: cssxray-out/cssxray.sarif
```

### Library (Node 20+)

Install from GitHub first (not on npm yet): `npm install github:lovesm0631-glitch/cssxray`

```js
import { analyze, collectStyleSelectors, buildProbes, buildCleanedCss } from 'cssxray';

const result = analyze([{ name: 'style.css', css }], observation /* from your own DOM probe */, {
  safelist: ['btn-*', '/^js-/'],
});
console.log(result.totals);            // { rulesTotal, unused, review, used, savedPercent, … }
const cleaned = buildCleanedCss(css, result);
```

## Free vs Pro ($9 once)

| | Free | Pro — $9 once |
| --- | --- | --- |
| Local browser app (0 uploads) | 1 page | unlimited pages |
| CLI `npx --yes github:lovesm0631-glitch/cssxray` | 1 page | multi-page crawl (`--pages`) |
| Viewports 1920 / 768 / 375 | ✅ | ✅ + custom (CLI) |
| State exploration | native states in the browser, real JS + hover in the CLI | same |
| Verdicts + evidence per rule | ✅ | ✅ |
| Cleaned CSS, diff, safelist, HTML report, JSON | ✅ | ✅ |
| Tailwind ↔ CSS bridge | — | ✅ both directions |
| Render guard (computed-style diff in the browser) | — | ✅ |
| CLI `--pixel-guard` (screenshot diff) | — | ✅ |
| Multi-page crawl (browser + CLI) | — | ✅ |
| PDF (print) report | — | ✅ |
| GitHub Action + SARIF + `--fail-on` gates | — | ✅ |
| License | MIT CLI + free app for personal use | one seat, commercial use included |

No account, no subscription. Gumroad handles the payment; the key is verified by `/api/verify-license` (fail-closed) and stored in an http-only cookie — never the key itself.

## Compared with other tools

| | PurgeCSS | CSS X-Ray | UnusedCSS | DevTools Coverage |
| --- | --- | --- | --- | --- |
| Runs your page in a real browser | No (text scan) | **Yes** | Cloud browser | Yes, one page at a time |
| Click / focus / scroll state exploration | No | **Yes** (CLI: real JS + hover) | Limited | Manual |
| Dynamic classes kept via source scan | Only with safelist | **Yes → Review** | — | No |
| Evidence for every rule | No | **Yes** | Partial | No |
| Cleaned CSS + diff + safelist + report | CSS only | **Yes** | Download | No |
| Tailwind ↔ CSS bridge | No | **Pro** | No | No |
| Render / pixel guard | No | **Pro** | No | No |
| Price | Free OSS | Free · Pro $9 once | $29 / month | Free, manual |
| Your files leave your device | No | **No** | Yes | No |

## How it works

1. **Parse** — `postcss` AST; style rules, `@media` / `@supports` / `@layer` / `@keyframes` / `@font-face` / `@property` / `@counter-style` / `@page`; nested CSS selectors are resolved (`&` and descendant).
2. **Probe** — every selector is turned into a probe (`postcss-selector-parser`): direct selectors are matched 1:1 against the DOM; state and pseudo-element selectors also get a base probe with the state pseudo-classes stripped.
3. **Explore** — at 1920×1080, 768×1024 and 375×812 we walk the DOM (classes, ids, tags, attributes), click triggers (summary, popover target, labels, checkboxes; plus buttons / tabs / `aria-expanded` in the CLI with real JS), focus fields, jump `#fragment` targets (`:target`), and scroll. `matchMedia` and `CSS.supports` results are recorded.
4. **Classify** — each selector:
   - matched → **Used**;
   - state / pseudo-element whose base element exists → **Used**; otherwise **Review**;
   - 0 matches: if every missing token could still be supplied by the source text or a dynamic prefix (`btn-${size}`, `'badge badge-' + kind`) → **Review**; inside print / `prefers-*` / unobserved `@supports` / `@container` → **Review**; otherwise **Verified unused**.
5. **Clean** — a second parse is rewritten in the same traversal order: unused rules removed, partially-unused selector lists trimmed, empty conditional wrappers dropped; comments, `:root`, at-rules and unknown syntax are preserved verbatim.
6. **Guard (Pro)** — the browser render guard re-applies the cleaned CSS in the iframe and compares computed styles of every element across the three viewports; the CLI `--pixel-guard` compares before/after PNG screenshots pixel by pixel. If anything changes, every Verified-unused verdict is downgraded to Review.

## Privacy & security

- **Browser app:** files are read with `FileReader`/`File.text()` and rendered in a sandboxed iframe with `sandbox="allow-same-origin"` (scripts never run) and `Content-Security-Policy default-src 'none'`. No uploads, no account, no analytics or tracking scripts, no cookies except the optional Pro cookie.
- **Scripts, stylesheets, images in the preview:** scripts are stripped, the page's own `<link>`/`<style>` are replaced by one injected style (the analyzed CSS), and media `src`/`srcset`/`poster` are rewritten to 1-byte `data:` URLs — the preview never makes a network request.
- **CLI:** runs on your machine only; the single network call it can make on its own is the optional Gumroad license check when a Pro flag is used.
- **License endpoint:** fail-closed — without `GUMROAD_PRODUCT_ID` and `PRO_COOKIE_SECRET` it answers `422 not_configured`; keys are checked with `increment_uses_count=false`; refunded / chargebacked / ended purchases are rejected; the cookie is HMAC-signed, http-only, SameSite=Lax and stores only the purchase e-mail and id.
- **Report output:** self-contained, no scripts, no external URLs; every selector is HTML-escaped.

## Honest limitations

- **The browser preview blocks scripts.** JS-driven states (tabs, modals, React roots) are not opened there. Classes named in the page/script source are kept as **Review**, and the **CLI** runs the page with real scripts and a real mouse hover. Native states (details, checkbox, `:target`, focus, scroll) are explored in both.
- State pseudo-classes (`:hover`, `:focus`, `:active`) on an element that never appeared stay in **Review** rather than being deleted.
- Classes still named as words in the page source (even unrelated prose) stay in **Review** — conservative by design.
- Unreferenced `@keyframes`, `@font-face`, `@property` and `@counter-style` are kept unless you pass `--prune-at-rules`.
- `@supports` blocks are only treated as active when the tested browser reports support.
- ZIP uploads are not supported in the browser (folder drop, multiple files or paste work).
- **“Verified unused” is an assistant, not a guarantee.** Check staging before shipping and use the render guard or `--pixel-guard`.
- Not for brand-new Tailwind v4 projects (see above).

## Development

```bash
npm install               # postcss, postcss-selector-parser, diff, playwright-core, pngjs (+ esbuild, typescript)
npm run build             # lib/ (npm core + CLI) + dist/ (14 static pages, assets, API function)
npm test                  # build + 114 core unit/regression tests + 78 Pro/license/CLI-helper tests + 24 SEO tests
npm run test:cli          # 13 real CLI runs against tests/fixtures/site (headless Chromium)
npm run e2e               # Playwright E2E: desktop 1440 + mobile 390, 131 checks, screenshots in test-out/e2e/
npx tsc --noEmit          # TypeScript check
python3 tools/make-og.py  # regenerate src/og.png, og-en.png, favicon.ico
```

Requires Node 20+ and a Chromium for Playwright (`npx playwright install chromium` or `CSSXRAY_CHROME=…`).

```
src/core/    engine: selector.ts, media.ts, analyze.ts, explore.ts, clean.ts, report, tailwind.ts
src/cli/     CLI (playwright-core, pngjs): index.ts + cli-core.ts (gates, SARIF, license)
src/web/     browser app (main.ts), /pro activation (pro-page.ts), sample, styles.css
src/api/     verify-license.cjs (Vercel Node function, fail-closed)
tests/       unit.test.mjs · pro.test.mjs · seo.test.mjs · cli.test.mjs · e2e.py · fixtures/site
build.mjs    static build (pages, guides, OG, sitemap, vercel.json, API)
```

See [`README.ko.md`](./README.ko.md) for the Korean README.

## License

MIT — see [LICENSE](./LICENSE). The hosted app and Pro features are $9 once for one seat.
