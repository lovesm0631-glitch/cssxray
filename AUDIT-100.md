# CSS X-Ray — 100인 시각 감사 및 수정 기록 (2026-12-22)

- 대상: `projects/css-xray` 로컬 빌드 — `dist/` 14페이지(+404) + `/api/verify-license`, `lib/` npm 코어·CLI
- 기준: redesign-v2(RENEWAL_GUIDE v2.0) + 2026-12-20 KeyFit · 2026-12-21 ClauseDiff 100인 감사 기준 + 본 과제 스펙(3단계 판정·0 업로드·fail-closed·무료/Pro 경계)
- 방법: 코드 정독(엔진·클라이언트·빌드·API·CLI), **단위/회귀 216개**(코어 114 + Pro·라이선스·CLI 헬퍼 78 + SEO 24), **실제 CLI 실행 12회**(헤드리스 Chromium, `tests/fixtures/site`), **Playwright E2E 131검사**(데스크톱 1440×900 · 모바일 390×844, `/`·`/ko`·`/pro`·`/ko/pro`·`/privacy`·`/ko/privacy`·`/guides`·404), `tsc --noEmit`, 스크린샷 20장 육안 검토, `npm pack --dry-run`
- 결과: **P0 0건 · P1 0건** — 감사 중 발견한 P0/P1 16건 전부 수정·재검증. 외부 배포·GitHub 공개·Gumroad 결제 등록은 범위 밖(미실행).

## 1. 감사 중 발견 → 수정한 결함 대장

| # | 결함 (등급) | 근거 | 수정 | 재검증 |
| --- | --- | --- | --- | --- |
| F1 | 미리보기 iframe 본문이 `undefined`로 렌더돼 샘플 실행 결과가 Review 60·Used 5로 나옴 — 업로드 파일은 `text`에 있는데 `html`을 읽음 (P0 정확성) | 스모크 실행: result dataset `unused 28 / review 60 / used 5`, iframe `BODY: "undefined"` | `loadPreview`·인라인 `<style>` 추출·`state.pages`를 모두 `LoadedFile.text`로 수정 | E2E: 라이브 결과 28/11/54·26.6%가 히어로 증거와 일치 |
| F2 | 샌드박스 srcdoc 안 `#top` 앵커 클릭이 부모 사이트 URL(`/#top`)로 iframe을 항해시켜, 탐색 중 DOM에 랜딩 페이지가 섞임 (P0 정확성·프라이버시) | 콘솔 `Blocked script execution in 'http://127.0.0.1:PORT/#top'` 반복, matched 78→79 | srcdoc에 `<base href="about:srcdoc">` 고정 + 미리보기 클릭/제출 가드. 별도 테스트로 `:target` 동작 확인 | E2E 131/131, 콘솔 에러 0 |
| F3 | 미리보기에서 스크립트 차단 로그·`/style.css` 404·`@font-face url()` CSP 위반이 콘솔 에러 26건으로 쌓임 (P1) | E2E 콘솔 가드 `got 26` — 404 style.css, Blocked script, CSP font | `previewClean()`: `<script>`·`<link>`·`<style>`·`on*` 제거, 미디어 `src/srcset/poster`→`data:,` (미리보기 네트워크 0). 샘플 `@font-face`는 `local()` | E2E 콘솔/페이지 에러 0·외부 요청 0 |
| F4 | CSS → Tailwind 변환에서 미디어 쿼리 변형(`md:` 등)이 빠짐 — `atInfo.prefix`를 조합하지 않음 (P1) | `tests/pro.test.mjs` #26 실패: `.cards` → `['grid','grid-cols-3']` (기대 `md:grid`) | `const variant = atInfo.prefix + pseudoPrefix` | pro 테스트 78/78, `--tailwind` CLI 산출물 확인 |
| F5 | Tailwind → CSS에서 `w-1/2` 같은 분수 유틸리티가 선언 0개로 사라짐 (P1) | pro 테스트 #39 실패: `utilityToDecls('w-1/2').decls === []` | 분수(`n/m`)를 스페이싱 해석 전에 백분율로 변환 | pro 78/78 (`w-1/2` → 50%) |
| F6 | 매핑 없는 속성의 임의 속성 fallback이 대괄호를 두 번 감쌈 `[[mask-type:luminance]]` (P1) | pro 테스트 #21 실패 | `arb()`가 이미 `[ ]`로 감싼 값을 그대로 쓰도록 수정 | pro 78/78 |
| F7 | 문자열 연결형 동적 접두사(`'badge badge-' + kind`)를 놓쳐 CLI가 `.badge-info`를 Verified unused로 오판 (P1 정확성) | CLI 테스트 #4: `.badge-info` reason `no-evidence` (기대 `dynamic-pattern`) | 연결 정규식을 임의 문자열 캡처→마지막 단어가 접두사 형태인지 판별 | CLI 12/12 + 단위 테스트 |
| F8 | CLI `--pages 2`가 브랜드 링크 `/`를 2페이지로 넣어 같은 index를 다시 보고 `about.html`을 놓침 (P1) | `--pages 2` 실행: `.second-page` 여전히 unused, classes 14 | `pageKey()`로 `/`=`/index.html` 정규화, 시작 페이지 제외 | CLI 테스트 #11: pages 2, `.second-page`·`.about-intro` Used |
| F9 | 크롤한 2페이지의 같은 스타일시트를 `style-2.css`로 중복 분석 (P1) | 코드 경로 확인 (`uniqueName`이 같은 href에 새 이름 부여) | CSS 텍스트 동일 시 스킵 | CLI #11: `sheets.length === 1` |
| F10 | ESM CLI 번들이 postcss(CJS)의 `require('path')`에서 `Dynamic require … is not supported`로 즉시 크래시 (P0 배포성) | `node tests/pro.test.mjs` 로드 오류 | esbuild `banner`로 `createRequire(import.meta.url)` 주입 | pro 78/78 + CLI 12/12 + `node lib/cli/index.js --version` |
| F11 | 조상 클래스가 사라진 선택자(`.card-old .card-title`)를 자식 클래스가 소스에 있다는 이유로 Review(in-source)로 과대 보호 (P1 정확성) | 샘플 분석: `.card-old .card-title` → `in-source` (기대 unused) | 토큰 공급(token supply) 판정: 빠진 토큰 **모두**가 소스·동적 패턴으로 보충 가능할 때만 Review, 하나라도 불가능하면 Verified unused | 샘플 28/11/54 유지, 단위 테스트 2건 추가 |
| F12 | `@font-face` 선언을 사용처(font-family)로 잘못 집계해 미사용 폰트까지 Used (P1) | 샘플 `@font-face Legacy Display` → `at-rule-referenced` | `walkDecls`에 at-rule 이름 전달, `@font-face` 내부 font-family는 사용처에서 제외 | 샘플 Review 11 유지, 단위 테스트 2건 |
| F13 | 모바일 390px에서 Pro 모달(440px)이 넘쳐 닫기 버튼이 화면 밖 → 클릭 불가 (P1 모바일) | E2E 모바일 FAIL(모달 적합), Playwright `element is outside of the viewport` | `.modal-backdrop{grid-template-columns:minmax(0,1fr)}`, `.modal{width:100%;max-width:440px}`, `.key-row` wrap | E2E 모바일 모달 적합·오버플로 0·닫기 성공 |
| F14 | SEO 메타 길이 위반: `/guides` 타이틀 18자, `/` 설명 194자, `/ko/privacy` 타이틀 16자·설명 44자 (P1 SEO) | seo 테스트 3·4·실패 | 가이드/개인정보 타이틀·설명 문구 재작성, 홈 설명 축약 | seo 24/24 |
| F15 | `--font`/`--font-display` 토큰 끝에 일반 `sans-serif` fallback이 없어 일부 리눅스/웹뷰에서 세리프로 렌더 (P1 가독성) | 헤드리스 스크린샷(en-hero)에서 제목이 세리프 | styles.css에서 `--font`·`--font-display`를 `system-ui, sans-serif`까지 포함해 재정의 | 스크린샷 재촬영 확인 |
| F16 | E2E 요약이 가드 검사보다 먼저 계산돼 `125/130`처럼 잘못 보고 (P1 검증 신뢰성) | e2e 로그: debug 125/125 vs 요약 125/130 | 가드 검사 뒤로 `passed/failed` 계산 이동, 잘못된 불리언 단정 정리 | E2E `131/131 passed`, exit 0 |

## 2. 100인 시각별 점검 (A 25 · B 15 · C 15 · D 15 · E 20 · F 10 = 100)

표기: **통과** = 검증됨, **수정** = 위 F번호로 수정·재검증.

### A. 실제 사용자군 (25)

| # | 페르소나 | 확인 내용 | 결과 |
| --- | --- | --- | --- |
| 1 | 프론트엔드 5년차(레거시 SaaS) | 샘플 1클릭 → 93규칙·Unused 28·Review 11·Used 54, 7.1 KB→5.2 KB | 통과 |
| 2 | 1인 웹 제작자 | 정리 CSS 다운로드: `.jumbotron-legacy` 제거, `.navbar` 유지, 주석·`:root` 보존 | 통과 |
| 3 | 스타트업 프론트 리드 | 첫 화면 `#positionNote`에 "새 Tailwind v4 프로젝트용 아님" 명시(EN/KO) | 통과 |
| 4 | 워드프레스 테마 관리자 | `@media print`·`@media (max-width)`·`@keyframes spin`·`@font-face` 보존 | 통과 |
| 5 | 부트스트랩 유지보수 | `badge-${kind}` 동적 클래스 → Review(dynamic-pattern, `badge-*`) | 수정(F7) |
| 6 | jQuery 시절 사이트 | `.btn-ghost:hover`는 Review(pseudo-state)로 유지, 삭제 안 함 | 통과 |
| 7 | 첫 방문자 | 샘플 클릭 → 실행 클릭, 두 번으로 결과까지 도달 | 통과 |
| 8 | 모바일 사용자(390×844) | 전 단계 오버플로 0, 모달 뷰포트 내 적합·닫기 가능 | 수정(F13) |
| 9 | 60대 사용자 | 본문 14~17px, 버튼 40~48px, 주요 텍스트 대비 ≥4.5 | 통과 |
| 10 | 색약 사용자 | 판정은 색 + 문구 pill(`Verified unused`/`Review`/`Used`) 병행 | 통과 |
| 11 | 키보드만 쓰는 사용자 | 드롭존 Enter/Space, S 샘플·Ctrl+Enter 실행·D 다운로드·Esc 모달 | 통과 |
| 12 | 스크린리더 사용자 | h1 1개, `#progress`·`#liveStatus` live region, `role=alert` 공지, iframe title, skip link | 통과 |
| 13 | 태블릿(768~980) | `.tool-grid`·`.hero-grid` 1열 전환, 오버플로 0 | 통과 |
| 14 | 다크 모드 사용자 | 토글 후 결과 본문 대비 ≥4.5, 스크린샷 `ko-04-dark-result.png` | 통과 |
| 15 | 영어 사용자 | `/` 전면 영어, `og-en.png` 공유 | 통과 |
| 16 | 한국어 사용자 | `/ko` 전면 국문, `og.png` 공유, 근거 문장 국문화 | 통과 |
| 17 | 붙여넣기 사용자 | HTML/CSS 붙여넣기 → `pasted.html`·`pasted.css` → 분석 경로 존재 | 통과 |
| 18 | 여러 파일 드롭 | 3파일 업로드 → 칩 3개·분석·칩 제거 시 이전 결과 숨김 | 통과 |
| 19 | 폴더 드롭 | `webkitGetAsEntry` 재귀 구현(코드 검토) — 자동 테스트 없음 | P2 |
| 20 | 인라인 `<style>`만 있는 HTML | HTML 내 `<style>`를 `*.inline.css` 시트로 추출 | 통과 |
| 21 | 큰 CSS(>5MB) | 5MB 초과 파일 스킵 토스트 + CSS 5MB 초과 시 경고 문구 | 통과 |
| 22 | 깨진 CSS | `CssParseError` 줄·열을 알림 배너로 안내(앱 크래시 없음) | 통과 |
| 23 | CSS 없는 HTML | "아직 CSS가 없어요" 안내 배너 | 통과 |
| 24 | 입력을 고친 사용자 | 파일 추가/제거/비우기 시 이전 결과 숨김 + 단계 되돌림 | 통과 |
| 25 | Pro 구매자 | `/pro`·`/ko/pro`에서 키 활성화 → 헤더 배지 Pro·앱 `data-pro=1` | 통과 |

### B. 접근성·모바일·다크 (15)

| # | 역할 | 확인 내용 | 결과 |
| --- | --- | --- | --- |
| 26 | 접근성 감사 | skip link·`<main id="main">`·header/footer 랜드마크 | 통과 |
| 27 | 접근성 감사 | `:focus-visible` 링·링크/버튼 44px 터치 타깃(모바일 40px+) | 통과 |
| 28 | 접근성 감사 | E2E: 모든 button/link 접근 이름 존재 | 통과 |
| 29 | 접근성 감사 | textarea/input 라벨(`sr-only` label 포함) 연결 | 통과 |
| 30 | 접근성 감사 | 미리보기 iframe `title` 존재 | 통과 |
| 31 | 접근성 감사 | 상태 live region 3곳(`#progress`, `#liveStatus`, `#guardResult`) | 통과 |
| 32 | 접근성 감사 | 모달 `role=dialog aria-modal`·포커스 트랩·Esc·배경 클릭 닫기(공용 `client-v2`) | 통과 |
| 33 | 모바일 감사 | Pro 모달이 390px 뷰포트 안에 들어옴(F13) | 수정 |
| 34 | 모바일 감사 | 햄버거 열기·Esc 닫기·`aria-expanded` 갱신 | 통과 |
| 35 | 모바일 감사 | hero/결과/근거 열림/모달에서 `scrollWidth-clientWidth ≤ 1` | 통과 |
| 36 | 다크 감사 | 다크 모드 결과 본문 대비 ≥4.5 | 통과 |
| 37 | 다크 감사 | 라이트 hero lead 대비 ≥4.5 | 통과 |
| 38 | 색각 감사 | 판정·상태를 색만으로 구분하지 않음(텍스트 라벨) | 통과 |
| 39 | 모션 감사 | `prefers-reduced-motion`에서 애니메이션/전환 제거, 스크롤 즉시 이동 | 통과 |
| 40 | 리플로우 감사 | ≤520px 1열, 버튼 줄바꿈, 긴 선택자 `overflow-wrap:anywhere` | 통과 |

### C. i18n·SEO·메타 (15)

| # | 역할 | 확인 내용 | 결과 |
| --- | --- | --- | --- |
| 41 | SEO 감사 | 14페이지(+404) 타이틀 20–75자 | 수정(F14) |
| 42 | SEO 감사 | 메타 설명 60–170자 | 수정(F14) |
| 43 | SEO 감사 | canonical + hreflang en/ko/x-default 전 페이지 | 통과 |
| 44 | SEO 감사 | 언어별 OG(`og.png`/`og-en.png`) 1200×630, 25개 페이지 분기 | 통과 |
| 45 | SEO 감사 | `og:locale`·`twitter:card=summary_large_image` | 통과 |
| 46 | SEO 감사 | `/`·`/ko` JSON-LD SoftwareApplication($0/$9) + FAQPage | 통과 |
| 47 | SEO 감사 | `/pro`·`/ko/pro` Product offer $9·Gumroad URL | 통과 |
| 48 | SEO 감사 | indexable 페이지 h1 정확히 1개 | 통과 |
| 49 | SEO 감사 | 404 `noindex`·사이트맵 제외·상태 404 | 통과 |
| 50 | SEO 감사 | sitemap 14 URL+alternates, robots Sitemap | 통과 |
| 51 | SEO 감사 | 외부 script/stylesheet/img/iframe 0(로컬 자산 전부 존재) | 통과 |
| 52 | 콘텐츠 감사 | 가이드 EN 3편·KO 3편 + 인덱스, 앱 링크 | 통과 |
| 53 | i18n 감사 | reasonText 23개 코드 EN/KO 전부 존재, KO 결과 라벨 국문 | 통과 |
| 54 | 프라이버시 감사 | `dist/assets/app.js`에 analytics/insights 스니펫 없음 | 통과 |
| 55 | 캐시 감사 | 해시 쿼리 자산(`?v=`)·immutable 헤더·API no-store | 통과 |

### D. 프라이버시·보안·라이선스 (15)

| # | 역할 | 확인 내용 | 결과 |
| --- | --- | --- | --- |
| 56 | 프라이버시 감사 | E2E 전 실행에서 외부 요청 0 | 통과 |
| 57 | 보안 감사 | iframe `sandbox="allow-same-origin"`만 허용(스크립트 차단) | 통과 |
| 58 | 보안 감사 | srcdoc에 CSP `default-src 'none'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:` | 통과 |
| 59 | 보안 감사 | 미리보기 리소스 중립화(`link`/`style` 제거, `src`→`data:,`)로 요청 0 | 수정(F3) |
| 60 | 보안 감사 | srcdoc `#` 링크가 부모 사이트로 항해하지 않음(`<base>`) | 수정(F2) |
| 61 | 보안 감사 | 리포트: `<script` 없음·외부 URL 없음·선택자 HTML 이스케이프(단위 XSS 테스트) | 통과 |
| 62 | 라이선스 감사 | env 미설정 시 422 `not_configured`·쿠키 미신뢰(fail-closed) | 통과 |
| 63 | 라이선스 감사 | 쿠키에 라이선스 키 미포함(E2E·단위), HttpOnly·SameSite=Lax | 통과 |
| 64 | 라이선스 감사 | 변조·만료 토큰 거부 | 통과 |
| 65 | 라이선스 감사 | refunded/chargebacked/ended 구매 거부 | 통과 |
| 66 | 라이선스 감사 | Gumroad 호출 12초 타임아웃(`AbortSignal.timeout`)·네트워크 실패 시 failed | 통과 |
| 67 | 라이선스 감사 | `VERCEL_ENV=production`에서 테스트 키 거부 | 통과 |
| 68 | CLI 감사 | 라이선스 없이 `--tailwind`/`--pages`/`--pixel-guard` → exit 1, 키 미기록 | 통과 |
| 69 | 헤더 감사 | `nosniff`·Referrer-Policy·X-Frame-Options SAMEORIGIN·Permissions-Policy | 통과 |
| 70 | 보안 감사 | 규칙 목록·근거·리포트 모두 `escapeHtml` 경유 | 통과 |

### E. 엔진 정확도·테스트 (20)

| # | 역할 | 확인 내용 | 결과 |
| --- | --- | --- | --- |
| 71 | 엔진 감사 | 0매칭 + 토큰 부재 → Verified unused, 매칭 >0 → Used | 수정(F11) |
| 72 | 엔진 감사 | DOM에 없고 소스에 이름 있음 → Review(in-source) | 통과 |
| 73 | 엔진 감사 | 동적 접두사(템플릿·연결) → Review(dynamic-pattern, `prefix*`) | 수정(F7) |
| 74 | 엔진 감사 | 매칭 불가능 조상 선택자는 자식이 쓰여도 unused | 수정(F11) |
| 75 | 엔진 감사 | `:root` 항상 Used, CSS 변수 declared/used/unused 보고 | 통과 |
| 76 | 엔진 감사 | 선택자 목록 부분 제거(`.price, .old-price-v2` → `.price`) | 통과 |
| 77 | 엔진 감사 | 상태 의사 클래스: 기준 요소 존재 → Used, 아니면 Review | 통과 |
| 78 | 엔진 감사 | 의사 요소 동일 규칙(기준 매칭 → Used / 아니면 Review) | 통과 |
| 79 | 엔진 감사 | 속성 선택자 3분기(DOM/소스/무근거) | 통과 |
| 80 | 엔진 감사 | `@media` 3뷰포트 평가(min/max/range syntax/em/orientation) | 통과 |
| 81 | 엔진 감사 | `@media print`·`prefers-*`·미관측 뷰포트 → conditional→Review | 통과 |
| 82 | 엔진 감사 | `@supports` true→활성·false/미지→Review | 통과 |
| 83 | 엔진 감사 | `@keyframes` 참조→Used, 미참조→Review, `--prune-at-rules`→unused | 통과 |
| 84 | 엔진 감사 | `@font-face` 자기 참조 제외, 사용처 없으면 Review | 수정(F12) |
| 85 | 엔진 감사 | `@property`·`@counter-style`·`@page`·`@import`·`@layer`·미지 at-rule | 통과 |
| 86 | 엔진 감사 | CSS 변수 의존성(인라인 `style`의 `var()` 포함) | 통과 |
| 87 | 엔진 감사 | 중첩 CSS(`&`, 하위 결합) 해석·정리 | 통과 |
| 88 | 엔진 감사 | 정리 CSS: 주석 보존, 빈 조건부 래퍼 제거, 문법 오류 시 원본 유지 | 통과 |
| 89 | 엔진 감사 | CSS→Tailwind: hover·미디어 변형, 임의 값/속성 fallback | 수정(F4,F6) |
| 90 | 엔진 감사 | Tailwind→CSS: 분수·`@media` wrapping·hover 이스케이프·미지 클래스 보고 | 수정(F5) |

**테스트 집계:** 코어 단위/회귀 **114/114** · Pro·라이선스·CLI 헬퍼 **78/78** · SEO **24/24** · 실제 CLI **12/12** · Playwright E2E **131/131** · `tsc --noEmit` 무오류.

### F. 비즈니스·Pro·문서·패키징 (10)

| # | 역할 | 확인 내용 | 결과 |
| --- | --- | --- | --- |
| 91 | 전환 감사 | 무료에서 Pro 도구 클릭 → 모달(가격·Gumroad 링크·키 입력), 잘못된 키 422 후 무료 유지, 테스트 키 활성화, 새로고침 후 유지 | 통과 |
| 92 | 가격 감사 | "$9 once · no subscription" 문구가 히어로·배너·모달·Pro 페이지·문서에 일관 | 통과 |
| 93 | Pro 경계 감사 | 무료 멀티 HTML: 1페이지 + notice, Pro: 2페이지 크롤·근거 병합(CLI 동일) | 수정(F8,F9) |
| 94 | Pro 감사 | 렌더 가드: 샘플 216요소 0변경 통과, 실패 시 전체 Review 강등 로직은 단위 테스트 | 통과 |
| 95 | Pro 감사 | CLI `--pixel-guard`: 3뷰포트 0픽셀, `cssxray-pixel-guard.json` | 통과 |
| 96 | CI 감사 | `--fail-on unused-rules:0` exit 2 / 완화 시 exit 0, SARIF 2.1.0 결과 수 = unused 선택자 수 | 통과 |
| 97 | Pro 감사 | `--safelist` 보호, `--prune-at-rules` 옵트인, `--css` 명시 시트 | 통과 |
| 98 | 문서 감사 | README EN/KO: 포지셔닝·비교표·CLI·Action·무료/Pro·프라이버시·솔직한 한계, `action.yml` | 통과 |
| 99 | 판매 감사 | `gumroad-assets/listing.md`(상품명·영/국 설명·활성화·환불), `delivery/CSSXRay-Pro-시작안내.txt`(영/국) | 통과 |
| 100 | 패키징 감사 | `npm pack`: cssxray@0.1.0 — lib 2개·README 2개·LICENSE·package.json 6파일 194 KB, bin `cssxray` 실행 가능 | 통과 |

## 3. P2 백로그 (이번 범위 밖)

- 브라우저에서 ZIP 업로드(폴더 드롭·다중 선택·붙여넣기만 지원).
- 브라우저 미리보기의 실제 `:hover`(가상 포인터 불가 — 기준 선택자 매칭으로 보수 판정, 실제 호버는 CLI만).
- 자동 axe/Lighthouse 실행(수동 체크리스트·대비 계산·접근 이름 검사로 대체).
- 접미사형 동적 클래스(`state + '-active'`) 탐지(접두사형만 자동 Review, 접미사형은 소스 언급으로 Review).
- PDF 인쇄 팝업이 차단되는 브라우저에서는 HTML 리포트 다운로드로 안내(토스트).
- 폴더 드롭 자동 E2E(구현은 있으나 브라우저 자동화 제약으로 수동 확인).

## 4. 재현 명령과 산출물

```bash
cd projects/css-xray
export PATH=/workspace/work/node/node-v22.14.0-linux-x64/bin:$PATH
npm test              # build + 114 + 78 + 24 = 216 pass
npm run test:cli      # 12 pass (real Chromium)
npm run e2e           # 131/131 pass — 스크린샷 test-out/e2e/*.png (20장), 다운로드 test-out/e2e/dl/*
npx tsc --noEmit      # 0 errors
```

스크린샷: `en-01-hero.png` · `en-02-sample-loaded.png` · `en-03-result.png` · `en-04-review-rule.png` · `en-05-pro-modal.png` · `en-06-pro-unlocked.png` · `en-07-pro-tools.png` · `ko-01-hero.png` · `ko-02-result.png` · `ko-03-review-rule.png` · `ko-04-dark-result.png` · `m-01-menu-open.png` · `m-02-hero.png` · `m-03-result.png` · `m-04-result-full.png` · `m-05-pro-modal.png` · `m-06-ko-hero.png` · `pro-01-en.png` · `pro-02-ko.png` · `pro-03-ko-active.png` (+ `dl/` 내려받은 정리 CSS·diff·safelist·리포트·JSON)
