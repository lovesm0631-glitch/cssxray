# CSS X-Ray

**지우기 전에, 먼저 엑스레이.**

CSS X-Ray는 웹페이지를 **실제 브라우저로 열어** 3개 뷰포트와 상태를 탐색하고, 모든 CSS 규칙을 **Verified unused / Review / Used**로 근거와 함께 나눕니다. 확실한 것만 지우고, 불확실한 것은 모두 남깁니다.

> PurgeCSS는 글자를 보고 못 찾은 선택자를 지웁니다. CSS X-Ray는 페이지를 렌더링해서 살아 있는 DOM·소스·상태를 확인하고 **왜 그런지** 보여줍니다.

- 🌐 **웹 앱 (업로드 0바이트, 이 탭에서 실행):** https://cssxray.vercel.app/ko · English: https://cssxray.vercel.app
- 📦 **CLI:** `npx --yes github:lovesm0631-glitch/cssxray ./dist` (아직 npm 미발행 — GitHub에서 바로 실행)
- 🐙 **소스:** https://github.com/lovesm0631-glitch/cssxray
- 💳 **Pro ($9 한 번):** https://hongsam0.gumroad.com/l/cssxray-pro
- ⌨️ **형제 도구 — 키보드 포커스:** [Focus X-Ray](https://focusxray.vercel.app/ko) (https://github.com/lovesm0631-glitch/focusxray) — 실제 브라우저에서 Tab을 눌러 포커스 링 누락·스티키 헤더 가려짐·3:1 포커스 대비를 픽셀 증거로 찾아냅니다.

---

## 누구를 위한 도구인가 (그리고 아닌 것)

**새 Tailwind v4 프로젝트용이 아닙니다** — Tailwind는 쓰는 유틸리티만 생성하므로 지울 것이 없어요. CSS X-Ray는 다음을 위한 도구입니다.

- 물려받은 레거시 사이트: **Bootstrap**, 워드프레스 테마, jQuery 시절 직접 쓴 CSS
- 직접 쓴 CSS를 Tailwind로 옮기는 팀 (Pro 브리지가 양방향 변환)
- 레이아웃을 깨뜨리지 않고 미사용 CSS를 줄여야 하는 성능·SEO 작업

## 세 가지 판정 — 기본은 보수적

| 판정 | 뜻 | 기본 삭제? |
| --- | --- | --- |
| **Verified unused** | 탐색한 모든 뷰포트·상태에서 매칭 0회, DOM·소스에 클래스·id·속성·태그 토큰 없음, 의사·print·`prefers-*`·`@supports` 같은 조건부 컨텍스트 없음 | ✅ 예 |
| **Review** | 동적 클래스 패턴(`badge-${kind}` → `badge-*`), 상태 의사 클래스(`:hover`·`:focus`…), 의사 요소, print / `prefers-*` / 관측되지 않은 `@media`, `@supports`, 소스 언급, 해석 불가 선택자, 참조되지 않는 `@keyframes`·`@font-face`·`@property`·`@counter-style` | ❌ 유지 (옵트인만) |
| **Used** | DOM에서 매칭됨, 상태 규칙의 기준 선택자가 매칭됨, animation·`font-family`·`var()`·`list-style`에서 참조됨, `:root`, safelist | ❌ 유지 |

추가 보호 장치:

- `:root`와 CSS 변수는 항상 보존하고, 쓰지 않는 변수는 결과에 따로 보고합니다.
- `@media print`, `prefers-*`, 관측되지 않은 `@supports`·`@container` 블록은 자동 삭제하지 않습니다.
- 선택자 목록 일부만 쓰이면 쓰이는 선택자만 남기고 매칭 불가능한 것만 지웁니다 (`.price, .old-price-v2` → `.price`).
- 알 수 없는 at-rule(`@tailwind`, `@apply`, `@mixin`…)은 경고와 함께 원문 그대로 보존합니다.
- CSS는 `postcss`로 파싱하며, 문법 오류는 추측하지 않고 줄 번호와 함께 알려 줍니다.

## 빠른 시작

### 웹 앱 — 파일이 탭을 떠나지 않습니다

https://cssxray.vercel.app/ko 를 열고:

1. **내장 샘플로 체험하기**(레거시 치과 페이지)를 누르거나 HTML + CSS를 끌어다 놓으세요(폴더 드롭·붙여넣기도 가능).
2. **X-Ray 실행** — 페이지가 샌드박스 iframe(`sandbox="allow-same-origin"`, 스크립트 차단, CSP `default-src 'none'`)에 **1920 / 768 / 375px**로 렌더링되고, 네이티브 상태(details·체크박스·`:target`·포커스·스크롤)를 탐색합니다.
3. 규칙별 근거를 살펴보고 **정리본 미리보기**를 확인한 뒤, 정리된 CSS·`.diff`·`.cssxray.json` safelist·JSON 결과·자체 완결 **HTML 리포트**를 내려받으세요.

내장 샘플 결과: **93개 규칙 → Verified unused 28 · Review 11 · Used 54 — 7.1 KB → 5.2 KB(−26.6%)**.

### CLI — `npx --yes github:lovesm0631-glitch/cssxray`

CSS X-Ray는 **아직 npm에 발행되지 않았습니다**(`npx cssxray`는 404). 그래서 CLI는 GitHub에서 바로 설치·실행합니다. 첫 실행 때 빌드되며 Node 20+가 필요합니다.

```bash
npx --yes github:lovesm0631-glitch/cssxray ./dist                        # 로컬 폴더 (임시 서버로 열어 로컬 Chromium에서 분석)
npx --yes github:lovesm0631-glitch/cssxray ./index.html --css style.css  # 파일 + 스타일시트 지정
npx --yes github:lovesm0631-glitch/cssxray http://localhost:3000         # 로컬 URL
```

저장소를 직접 받아서 쓰려면 `git clone https://github.com/lovesm0631-glitch/cssxray.git && cd cssxray && npm install` — `lib/`가 로컬에 빌드되고, 그 폴더 안에서 `npx cssxray ./dist`(또는 `node lib/cli/index.js ./dist`)가 동작합니다.

CLI는 내 컴퓨터에서 `playwright-core`로 헤드리스 Chromium을 실행합니다.

- 실제 페이지 스크립트가 돌아가므로 탭·모달·아코디언을 상태 탐색 중에 열어 봅니다.
- 실제 마우스 호버 탐색으로 `:hover` 규칙을 확인합니다.
- HTML·인라인 스크립트·동일 출처 외부 스크립트 텍스트에서 동적 클래스 접두사를 스캔합니다.
- 결과물은 `./cssxray-out/`에 저장됩니다:

| 파일 | 내용 |
| --- | --- |
| `style.cleaned.css` | 정리된 스타일시트 (Verified unused만 제거) |
| `style.diff` | 전/후 unified diff |
| `.cssxray.json` | safelist 초안 (동적 접두사 + 소스에 남은 이름) |
| `cssxray-report.html` | 자체 완결 리포트 (스크립트·외부 URL 없음) |
| `cssxray.json` | 기계 판독용 전체 결과 (판정·근거·탐색 정보) |
| `cssxray.sarif` | GitHub 코드 스캔용 SARIF 2.1.0 (`--format sarif`) |
| `cssxray-pixel-guard.json` + `pixel/*.png` | 픽셀 가드 결과 (`--pixel-guard`, Pro) |
| `cssxray.tailwind.txt` | CSS → Tailwind 제안 (`--tailwind`, Pro) |

CLI 옵션:

```
--css <file>            스타일시트 지정 (반복 가능). 기본: 페이지의 <style> + <link rel=stylesheet>
--out <dir>             출력 폴더 (기본 ./cssxray-out)
--safelist <file>       .cssxray.json safelist (glob, /정규식/, 정확한 이름)
--prune-at-rules        참조 없는 @keyframes·@font-face·@property·@counter-style도 삭제 (옵트인)
--no-sweep              클릭·포커스·스크롤 탐색 생략
--viewports <list>      예: 1920,768,375 (기본)
--lang <en|ko>          리포트 언어 (기본 en)
--json                  결과 JSON을 표준출력으로
--quiet                 콘솔 출력 최소화
--format <html|json|sarif>
--fail-on <metric:max>  지표가 max를 넘으면 exit 2: unused-percent, unused-rules, unused-bytes, review

Pro (라이선스 키: --license 또는 CSSXRAY_LICENSE)
--pages <n>             동일 출처 페이지 최대 n개 크롤 (기본 1 = 무료)
--pixel-guard           뷰포트별 전/후 스크린샷 비교 — 픽셀이 변하면 모든 삭제를 Review로 강등
--tailwind              CSS → Tailwind 제안 출력
```

종료 코드: `0` 성공 · `1` 오류(또는 라이선스 없는 Pro 플래그) · `2` 게이트 / 픽셀 가드 실패.

CLI용 브라우저: `playwright-core`는 브라우저를 내려받지 않습니다. `npx playwright install chromium`을 실행하거나 `CSSXRAY_CHROME`로 Chromium/Chrome 실행 파일을 지정하세요(캐시된 Playwright Chromium은 자동으로 찾습니다).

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

## 무료 vs Pro ($9 한 번)

| | 무료 | Pro — $9 한 번 |
| --- | --- | --- |
| 로컬 브라우저 앱 (업로드 0) | 1페이지 | 페이지 무제한 |
| CLI `npx --yes github:lovesm0631-glitch/cssxray` | 1페이지 | 멀티페이지 크롤 (`--pages`) |
| 뷰포트 1920 / 768 / 375 | ✅ | ✅ + 커스텀(CLI) |
| 상태 탐색 | 브라우저: 네이티브 상태 · CLI: 실제 JS + 호버 | 동일 |
| 규칙별 판정 + 근거 | ✅ | ✅ |
| 정리 CSS · diff · safelist · HTML 리포트 · JSON | ✅ | ✅ |
| Tailwind ↔ CSS 브리지 | — | ✅ 양방향 |
| 렌더 가드 (브라우저 계산 스타일 비교) | — | ✅ |
| CLI `--pixel-guard` (스크린샷 비교) | — | ✅ |
| 멀티페이지 크롤 (브라우저 + CLI) | — | ✅ |
| PDF(인쇄) 리포트 | — | ✅ |
| GitHub Action + SARIF + `--fail-on` 게이트 | — | ✅ |
| 라이선스 | MIT CLI + 무료 앱 개인 사용 | 1인 · 상업 사용 포함 |

계정도 구독도 없습니다. 결제는 Gumroad가 처리하고, 키는 `/api/verify-license`(fail-closed)가 확인해 http-only 쿠키에만 보관합니다(키 자체는 저장하지 않음).

## 다른 도구와 비교

| | PurgeCSS | CSS X-Ray | UnusedCSS | DevTools Coverage |
| --- | --- | --- | --- | --- |
| 실제 브라우저로 페이지를 켜 봄 | 아니요 (텍스트 스캔) | **예** | 클라우드 브라우저 | 예, 한 페이지씩 수동 |
| 클릭·포커스·스크롤 상태 탐색 | 없음 | **예** (CLI: 실제 JS + 호버) | 제한적 | 수동 |
| 소스 스캔으로 동적 클래스 보호 | safelist 있을 때만 | **예 → Review** | — | 아니요 |
| 규칙별 근거 | 없음 | **예** | 부분 | 없음 |
| 정리 CSS + diff + safelist + 리포트 | CSS만 | **예** | 다운로드 | 없음 |
| Tailwind ↔ CSS 브리지 | 없음 | **Pro** | 없음 | 없음 |
| 렌더 / 픽셀 가드 | 없음 | **Pro** | 없음 | 없음 |
| 가격 | 무료 OSS | 무료 · Pro $9 한 번 | 월 $29 | 무료, 수동 |
| 파일이 기기를 떠나는가 | 아니요 | **아니요** | 예 | 아니요 |

## 동작 방식

1. **파싱** — `postcss` AST; 스타일 규칙, `@media`/`@supports`/`@layer`/`@keyframes`/`@font-face`/`@property`/`@counter-style`/`@page`; 중첩 CSS 선택자(`&`, 하위 결합) 해석.
2. **프로브** — 모든 선택자를 프로브로 변환(`postcss-selector-parser`): 일반 선택자는 DOM과 1:1 매칭, 상태·의사 요소 선택자는 상태 의사 클래스를 뺀 기준 프로브를 함께 만듭니다.
3. **탐색** — 1920×1080 · 768×1024 · 375×812에서 DOM(클래스·id·태그·속성)을 훑고, 트리거(summary·popover·label·체크박스, CLI에서는 버튼·탭·`aria-expanded` + 실제 JS)를 클릭하고, 필드를 포커스하고, `#fragment` 대상(`:target`)과 스크롤을 탐색하며 `matchMedia`·`CSS.supports` 결과를 기록합니다.
4. **분류** — 선택자마다:
   - 매칭됨 → **Used**
   - 상태·의사 요소인데 기준 요소가 존재 → **Used**, 아니면 **Review**
   - 매칭 0회: 빠진 토큰을 소스 텍스트나 동적 접두사(`btn-${size}`, `'badge badge-' + kind`)가 보충할 수 있으면 → **Review**; print / `prefers-*` / 관측되지 않은 `@supports` / `@container` 안이면 → **Review**; 아니면 **Verified unused**
5. **정리** — 같은 순회 순서로 다시 파싱해 재작성: 미사용 규칙 제거, 부분 미사용 선택자 목록 정리, 빈 조건부 래퍼 제거. 주석·`:root`·at-rule·알 수 없는 구문은 원문 그대로 보존.
6. **가드 (Pro)** — 브라우저 렌더 가드는 iframe에 정리 CSS를 다시 적용해 3개 뷰포트의 모든 요소 계산 스타일을 비교하고, CLI `--pixel-guard`는 전/후 PNG 스크린샷을 픽셀 단위로 비교합니다. 무엇이든 변하면 Verified unused 전체를 Review로 강등합니다.

## 개인정보·보안

- **브라우저 앱:** 파일은 `FileReader`/`File.text()`로 읽어 `sandbox="allow-same-origin"`(스크립트 실행 불가) + `Content-Security-Policy default-src 'none'` iframe에서 렌더링합니다. 업로드·계정·분석/추적 스크립트 없음, 선택적 Pro 쿠키 외의 쿠키 없음.
- **미리보기의 스크립트·스타일·이미지:** 스크립트는 제거, 페이지 자체 `<link>`/`<style>`은 분석 대상 CSS를 담은 주입 스타일 하나로 교체, 미디어 `src`/`srcset`/`poster`는 1바이트 `data:` URL로 바꿔 미리보기가 네트워크 요청을 전혀 하지 않습니다.
- **CLI:** 내 컴퓨터에서만 실행. CLI가 스스로 하는 유일한 네트워크 요청은 Pro 플래그 사용 시 선택적 Gumroad 라이선스 확인입니다.
- **라이선스 엔드포인트:** fail-closed — `GUMROAD_PRODUCT_ID`와 `PRO_COOKIE_SECRET`이 없으면 `422 not_configured`; 키는 `increment_uses_count=false`로 확인; 환불·지불취소·종료 구매는 거부; 쿠키는 HMAC 서명·http-only·SameSite=Lax이며 구매 이메일과 id만 저장합니다.
- **리포트 출력물:** 자체 완결, 스크립트·외부 URL 없음, 모든 선택자 HTML 이스케이프.

## 솔직한 한계

- **브라우저 미리보기는 스크립트를 막습니다.** JS로 열리는 상태(탭·모달·React 루트)는 미리보기에서 열리지 않아요. 페이지·스크립트 소스에 이름이 남은 클래스는 **Review**로 유지하고, **CLI**는 실제 스크립트와 실제 마우스 호버로 페이지를 돌립니다. 네이티브 상태(details·체크박스·`:target`·포커스·스크롤)는 둘 다 탐색합니다.
- 한 번도 나타나지 않은 요소의 상태 의사 클래스(`:hover`·`:focus`·`:active`)는 삭제하지 않고 **Review**로 남깁니다.
- 페이지 소스에 단어로 남아 있는 클래스(본문 산문이라도)는 **Review**로 유지합니다 — 보수적 설계.
- 참조 없는 `@keyframes`·`@font-face`·`@property`·`@counter-style`은 `--prune-at-rules` 없이는 보존합니다.
- `@supports` 블록은 테스트한 브라우저가 지원한다고 보고할 때만 활성으로 봅니다.
- 브라우저에서 ZIP 업로드는 지원하지 않습니다(폴더 드롭·여러 파일·텍스트 붙여넣기는 가능).
- **‘Verified unused’는 도우미이지 보장이 아닙니다.** 배포 전 스테이징에서 확인하고 렌더 가드나 `--pixel-guard`를 함께 쓰세요.
- 새 Tailwind v4 프로젝트용이 아닙니다(위 참고).

## 개발

```bash
npm install               # postcss, postcss-selector-parser, diff, playwright-core, pngjs (+ esbuild, typescript)
npm run build             # lib/ (npm core + CLI) + dist/ (정적 14페이지, assets, API 함수)
npm test                  # build + 코어 단위·회귀 114 + Pro/라이선스/CLI 헬퍼 78 + SEO 24
npm run test:cli          # tests/fixtures/site 대상 실제 CLI 13회 (헤드리스 Chromium)
npm run e2e               # Playwright E2E: 데스크톱 1440 + 모바일 390, 131검사, 스크린샷 test-out/e2e/
npx tsc --noEmit          # TypeScript 검사
python3 tools/make-og.py  # src/og.png, og-en.png, favicon.ico 재생성
```

Node 20+와 Playwright용 Chromium이 필요합니다(`npx playwright install chromium` 또는 `CSSXRAY_CHROME=…`).

영문 문서는 [`README.md`](./README.md)를 보세요.

## 라이선스

MIT — [LICENSE](./LICENSE) 참고. 호스팅 앱과 Pro 기능은 1인 기준 $9 한 번입니다.
