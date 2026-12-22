# CSS X-Ray Pro — Gumroad 상품 (발행 완료 · 2026-12-22)

| 항목 | 값 |
|---|---|
| 상품명 | **CSS X-Ray Pro — Lifetime** |
| 구매 URL | https://hongsam0.gumroad.com/l/cssxray-pro (HTTP 200) |
| 가격 | **$9** 일회성(평생) · 구독 아님 |
| `GUMROAD_PRODUCT_ID` | `l4wVMVnDY36I4VV1X1NTyQ==` (내부 편집 `/products/ehjton/edit`) |
| 상태 | Published · 라이선스 키 활성(좌석 수 스위치 꺼짐) |
| 카테고리 / 태그 | Software Development > Web Development · CLI tool · TypeScript · Commercial · Includes source code / `css`, `unused-css`, `purgecss`, `tailwindcss`, `developer-tools`, `cli`, `github-action`, `web-performance` |
| 미디어 | `cover-1280x720.png`(1280×720), `thumb-600x600.png`(600×600) 업로드 |
| 구매자 파일 | `delivery/CSSXRay-Pro-시작안내.txt` (TXT 5.5 KB) + License key 블록 |
| 앱 | https://cssxray.vercel.app · GitHub https://github.com/lovesm0631-glitch/cssxray · npm `cssxray`(미배포, 로그인 없음) |

---

- 상품 URL(예정): `https://hongsam0.gumroad.com/l/cssxray-pro`
- 가격: **$9 일회성(평생)** · 구독 아님
- 라이선스 키: 활성화(구매마다 고유 키 발급) · `increment_uses_count=false`로 검증
- 등록 후 Vercel 환경변수에 `GUMROAD_PRODUCT_ID`(cssxray-pro의 product id)와 `PRO_COOKIE_SECRET`(임의의 32바이트 이상 문자열)을 넣어야 한다 — 코드에 기본값 없음(fail-closed)
- 커버 이미지: `src/og-en.png`(1200×630, 영문) 또는 `src/og.png`(국문)
- 앱 도메인(예정): `https://cssxray.vercel.app` · GitHub `https://github.com/lovesm0631-glitch/cssxray` · npm `cssxray`

## 상품명 (택1)
- CSS X-Ray Pro — multi-page, Tailwind ↔ CSS, render guard, CI ($9 once)
- CSS X-Ray Pro — 브라우저로 검증하는 미사용 CSS 정리 + Tailwind 변환 ($9 한 번)

## 한 줄 설명
X-ray your CSS in a real browser: find truly unused rules with evidence, keep everything uncertain in Review, convert CSS ↔ Tailwind, and guard rendering before you ship. $9 once — no subscription, no account, files never leave your machine.

## 설명문 (EN)

**PurgeCSS reads your text. CSS X-Ray opens the page in a real browser and checks.**

CSS X-Ray renders your HTML + CSS in a sandboxed frame at 1920 / 768 / 375 px, explores native states (details, checkboxes, :target, focus, scroll — and with the CLI, real JavaScript and real hover), and grades every rule:

- **Verified unused** — 0 matches everywhere, no class/id/attribute token in DOM or source, no pseudo/print/prefers-*/@supports condition. The only thing that gets deleted.
- **Review** — dynamic class patterns (`badge-${kind}`), state pseudo-classes, pseudo-elements, print and conditional blocks, names found in source, unused @keyframes / @font-face. Kept by default.
- **Used** — matched, referenced, `:root`, or safelisted.

**Free (MIT CLI + local web app)**
- Browser app with 0 uploads, a built-in legacy sample, 3 viewports, state sweep, evidence per rule
- Cleaned CSS, `.diff`, `.cssxray.json` safelist, JSON result, self-contained HTML report — no watermark
- `npx cssxray ./dist` for one page (local Chromium via playwright-core, real JS + hover)
- No account, no analytics, no tracking

**Pro — $9 once (lifetime, no subscription)**
- **Multi-page crawl** — browser app (every HTML page you loaded) and CLI `--pages N` (same-origin links), evidence merged across pages
- **Tailwind ↔ CSS bridge** — kept CSS rules → Tailwind v4 utility suggestions (arbitrary value `p-[17px]` and arbitrary property `[gap:14px]` fallbacks so nothing is dropped), and Tailwind class strings / HTML → plain CSS
- **Render guard** — re-applies the cleaned CSS in the frame and compares the computed style of every element across the three viewports; if anything changes, every deletion is downgraded to Review
- **CLI `--pixel-guard`** — before/after PNG screenshots per viewport compared pixel by pixel; failures downgrade deletions
- **PDF report** — opens the branded report in a print view (save as PDF)
- **CI output** — SARIF 2.1.0 for GitHub code scanning, `--fail-on unused-percent:50` style gates, GitHub Action + workflow example
- Commercial use, one seat

**How activation works**
- Buy here → Gumroad emails you a license key.
- Open https://cssxray.vercel.app/ko/pro (or /pro), paste the key, press Activate.
- The key is verified with Gumroad through the site's fail-closed endpoint and kept in an http-only cookie for one year. Your HTML/CSS never leaves your browser.
- In the CLI, pass the key with `--license` or `CSSXRAY_LICENSE` and set `CSSXRAY_GUMROAD_PRODUCT_ID` to the product id.
- Another browser? Activate again with the same key.

**Good to know / honest limits**
- The browser preview blocks scripts. JS-driven states are opened by the CLI; in the browser, classes named in the source stay in Review.
- Unreferenced @keyframes / @font-face / @property are kept unless you opt in (`--prune-at-rules`).
- Not for brand-new Tailwind v4 projects — Tailwind already purges those.
- “Verified unused” is an assistant, not a guarantee: check staging, use the render guard or --pixel-guard.
- Refunds: if Pro does not do what this page says, reply to your Gumroad receipt within 14 days for a full refund.

## 설명문 (KO)

**PurgeCSS는 글자를 보고 지웁니다. CSS X-Ray는 실제 브라우저로 페이지를 열어 확인합니다.**

HTML + CSS를 샌드박스 프레임에 1920 / 768 / 375px로 띄워 네이티브 상태(details·체크박스·`:target`·포커스·스크롤, CLI는 실제 자바스크립트와 실제 호버까지)를 탐색하고 모든 규칙을 나눕니다.

- **Verified unused** — 모든 곳에서 매칭 0회, DOM·소스에 토큰 없음, 의사·print·prefers-*·@supports 조건 없음. 이것만 삭제합니다.
- **Review** — 동적 클래스 패턴(`badge-${kind}`), 상태 의사 클래스, 의사 요소, print·조건부 블록, 소스에 남은 이름, 미사용 @keyframes / @font-face. 기본 유지.
- **Used** — 매칭·참조·`:root`·safelist.

**무료 (MIT CLI + 로컬 웹 앱)**
- 업로드 0바이트 브라우저 앱, 내장 레거시 샘플, 뷰포트 3종, 상태 탐색, 규칙별 근거
- 정리된 CSS·`.diff`·`.cssxray.json` safelist·JSON 결과·자체 완결 HTML 리포트 — 워터마크 없음
- `npx cssxray ./dist` 1페이지 무료 (로컬 Chromium, 실제 JS + 호버)
- 계정 없음, 분석·추적 없음

**Pro — $9 한 번 (평생, 구독 없음)**
- **멀티페이지 크롤** — 브라우저 앱(불러온 모든 HTML 페이지)과 CLI `--pages N`(동일 출처 링크), 페이지 전체의 근거를 합칩니다
- **Tailwind ↔ CSS 브리지** — 남은 CSS 규칙 → Tailwind v4 유틸리티 제안(임의 값 `p-[17px]`, 임의 속성 `[gap:14px]` fallback으로 선언을 버리지 않음), Tailwind 클래스 문자열/HTML → 일반 CSS
- **렌더 가드** — 정리 CSS를 프레임에 다시 적용해 모든 요소의 계산 스타일을 3개 뷰포트에서 비교, 변하면 모든 삭제를 Review로 강등
- **CLI `--pixel-guard`** — 뷰포트별 전/후 PNG 픽셀 비교, 변하면 삭제 강등
- **PDF 리포트** — 브랜드 리포트를 인쇄 화면으로 열어 PDF 저장
- **CI 출력** — GitHub 코드 스캔용 SARIF 2.1.0, `--fail-on unused-percent:50` 게이트, GitHub Action 예시
- 상업 사용 가능, 1인 라이선스

**활성화 방법**
- 구매 후 Gumroad가 보내는 라이선스 키를 복사합니다.
- https://cssxray.vercel.app/ko/pro 를 열어 키를 붙여넣고 [활성화]를 누릅니다.
- 키는 Gumroad로 확인한 뒤 이 브라우저의 http-only 쿠키에 1년간 보관됩니다. HTML·CSS는 브라우저를 떠나지 않습니다.
- CLI에서는 `--license` 또는 `CSSXRAY_LICENSE`로 키를 넘기고 `CSSXRAY_GUMROAD_PRODUCT_ID`를 설정하세요.

**솔직한 한계**
- 브라우저 미리보기는 스크립트를 막습니다. JS 상태는 CLI가 열어 보고, 브라우저에서는 소스에 이름이 남은 클래스가 Review로 유지됩니다.
- 미사용 @keyframes / @font-face / @property는 옵트인(`--prune-at-rules`) 없이는 보존합니다.
- 새 Tailwind v4 프로젝트용이 아닙니다.
- ‘Verified unused’는 도우미이지 보장이 아닙니다 — 스테이징에서 확인하고 렌더 가드나 `--pixel-guard`를 함께 쓰세요.
- 환불: 이 페이지가 설명한 대로 동작하지 않으면 Gumroad 영수증에 14일 이내 답장해 주시면 전액 환불해 드립니다.

## 태그 / 카테고리
- Category: Developer tools / Web development
- Tags: css, unused-css, purgecss, tailwindcss, developer-tools, cli, github-action, web-performance
- SEO keywords: remove unused css, unused css checker, purgecss alternative, css to tailwind converter, unused css tool
