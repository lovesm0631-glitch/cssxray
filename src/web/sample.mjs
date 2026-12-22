// Built-in sample: a small "legacy theme" landing page (Bootstrap-era class names) with
// real things to find — unused rules, dynamic classes named in a script, print/pseudo/at-rules.
// The same CSS is used for both languages so the numbers match across / and /ko.

export const SAMPLE_CSS = `/* Northwind Dental — legacy theme (CSS X-Ray built-in sample) */
:root {
  --brand: #0f6b5c;
  --brand-dark: #0a4c41;
  --ink: #14211f;
  --muted: #5c6b68;
  --surface: #ffffff;
  --bg: #f4f7f6;
  --line: #dde5e3;
  --radius: 10px;
  --unused-tone: #f5e9c8;
}
* { box-sizing: border-box; }
body { margin: 0; font: 16px/1.6 system-ui, -apple-system, "Segoe UI", sans-serif; color: var(--ink); background: var(--bg); }

/* navbar */
.navbar { display: flex; align-items: center; gap: 18px; padding: 14px 28px; background: var(--surface); border-bottom: 1px solid var(--line); position: sticky; top: 0; z-index: 10; }
.navbar-sticky { box-shadow: 0 1px 0 rgba(0, 0, 0, .03); }
.navbar-brand { font-weight: 800; font-size: 20px; color: var(--brand); text-decoration: none; }
.brand-dot { color: var(--brand-dark); animation: pulse 2.4s ease-in-out infinite; }
.nav-links { display: flex; gap: 6px; margin-left: auto; list-style: none; padding: 0; }
.nav-link { padding: 8px 12px; border-radius: 8px; color: var(--ink); text-decoration: none; }
.nav-link:hover { background: #e9f2f0; }
.nav-link.is-active { background: var(--brand); color: #fff; }
.nav-link:focus-visible { outline: 2px solid var(--brand-dark); }

/* buttons */
.btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; border: 1px solid transparent; border-radius: 8px; padding: 10px 16px; font-weight: 600; text-decoration: none; cursor: pointer; }
.btn-primary { background: var(--brand); color: #fff; }
.btn-primary:hover { background: var(--brand-dark); }
.btn-lg { padding: 14px 22px; font-size: 17px; }
.btn-sm { padding: 6px 12px; font-size: 14px; }
.btn-outline { background: transparent; border-color: var(--brand); color: var(--brand); }
.btn-ghost { background: transparent; color: var(--muted); }
.btn-ghost:hover { text-decoration: underline; }

/* hero */
.hero { background: linear-gradient(180deg, var(--brand) 0%, var(--brand-dark) 100%); color: #fff; padding: 72px 24px; }
.hero-inner { max-width: 760px; margin: 0 auto; }
.hero-eyebrow { text-transform: uppercase; letter-spacing: .12em; font-size: 12px; opacity: .85; margin: 0 0 10px; }
.hero-title { font-family: "Inter Local", system-ui, sans-serif; font-size: 44px; line-height: 1.1; margin: 0 0 14px; }
.text-accent { color: #ffe08a; }
.hero-lead { font-size: 18px; max-width: 34em; margin: 0 0 24px; opacity: .94; }
.hero-actions { display: flex; gap: 12px; flex-wrap: wrap; }
.hero-actions .btn-outline { border-color: #fff; color: #fff; }

/* sections & cards */
.section { max-width: 1000px; margin: 0 auto; padding: 48px 24px; }
.section-title { font-size: 26px; margin: 0 0 20px; }
.cards { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; }
.card { background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius); padding: 20px; }
.card-title { margin: 0 0 6px; font-size: 18px; }
.card-text { margin: 0 0 12px; color: var(--muted); }
.badge { display: inline-block; padding: 3px 9px; border-radius: 999px; font-size: 12px; font-weight: 700; background: #eef3f2; color: var(--ink); }
.badge-ok { background: #e3f5ec; color: #0d6b3f; }
.badge-info { background: #e6f0ff; color: #1d4ed8; }
.badge-warn { background: #fff4ce; color: #7a5200; }
.card-old { display: block; padding: 16px; border: 1px solid #ccc; }
.card-old .card-title { font-size: 15px; }

/* pricing table */
.price-table { width: 100%; border-collapse: collapse; background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius); overflow: hidden; }
.price-table th, .price-table td { padding: 12px 16px; border-bottom: 1px solid var(--line); text-align: left; }
.price-table tr:last-child td { border-bottom: 0; }
.price-table .price { font-weight: 700; color: var(--brand); text-align: right; }
.price-table .price, .old-price-v2 { font-variant-numeric: tabular-nums; }
.price-table-old { width: 100%; background: #fff; }
.jumbotron-legacy { padding: 48px; background: #222; color: #fff; }
.jumbotron-legacy .lead { font-size: 20px; }
#oldModal { display: none; }
#oldModal.is-open { display: block; }

/* faq */
.faq { display: grid; gap: 10px; }
.faq-item { background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius); padding: 0; }
.faq-q { cursor: pointer; padding: 14px 18px; font-weight: 600; }
.faq-a { margin: 0; padding: 0 18px 14px; color: var(--muted); }

/* footer */
.footer { background: #12201e; color: #c9d6d3; padding: 26px 24px; display: flex; justify-content: space-between; flex-wrap: wrap; gap: 12px; }
.footer-note { margin: 0; font-size: 14px; }
.footer-links { display: flex; gap: 14px; list-style: none; margin: 0; padding: 0; }
.footer-link { color: #c9d6d3; text-decoration: none; }
.footer-link:hover { text-decoration: underline; }

/* leftovers from the old site */
.toast-legacy { position: fixed; right: 16px; bottom: 16px; background: #222; color: #fff; padding: 10px 14px; border-radius: 8px; }
.toast-legacy .close { opacity: .7; }
.modal-backdrop-old { position: fixed; inset: 0; background: rgba(0, 0, 0, .5); }
.modal-backdrop-old .modal { background: #fff; border-radius: 12px; padding: 24px; }
.legacy-carousel { display: flex; overflow: hidden; }
.legacy-carousel .slide { flex: 0 0 100%; }
.legacy-carousel .slide.active { opacity: 1; }
.old-price { font-size: 22px; }
.old-price::before { content: "$"; }
.tooltip::before { content: attr(data-tip); }
.old-hero-banner { min-height: 420px; background: url(/img/old-hero.jpg) center/cover; }
.old-hero-banner .headline { font-size: 54px; letter-spacing: -1px; }
.old-grid { display: flex; flex-wrap: wrap; margin: 0 -15px; }
.old-grid .col { width: 33.333%; padding: 0 15px; }
.old-btn { border: 0; background: #ff5a1f; color: #fff; padding: 12px 18px; border-radius: 4px; }
.old-btn:hover { background: #d9480f; }
.old-divider { height: 1px; background: var(--line); margin: 32px 0; }
.old-quote { border-left: 4px solid var(--brand); padding-left: 16px; font-style: italic; }
.old-footer-columns { display: grid; grid-template-columns: 2fr 1fr 1fr; gap: 20px; }
#legacyCookieBar { position: fixed; left: 0; right: 0; bottom: 0; background: #222; color: #fff; font-size: 13px; }
.old-ribbon { position: absolute; top: 12px; right: -30px; transform: rotate(45deg); background: #e11d48; color: #fff; padding: 4px 36px; }
.old-testimonial { background: #fff; border: 1px solid var(--line); padding: 22px; border-radius: 12px; }

/* at-rules */
@keyframes spin { to { transform: rotate(360deg); } }
@keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: .55; } }
@font-face { font-family: "Legacy Display"; src: local("Legacy Display"); }
@font-face { font-family: "Inter Local"; src: local("Inter Local"); }
@supports (text-wrap: balance) { .hero-title { text-wrap: balance; } }
@media (max-width: 720px) { .cards { grid-template-columns: 1fr; } .hero-title { font-size: 32px; } }
@media (max-width: 720px) { .legacy-mobile-only { display: block; } }
@media (max-width: 480px) { .old-mobile-banner { display: block; } }
@media print { .no-print { display: none; } }
@media (prefers-color-scheme: dark) { .card { background: #1b2624; color: #e6eeec; } }
@media (min-width: 2000px) { .old-wide-grid { display: grid; } }
`;

const SAMPLE_HTML_EN = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Northwind Dental — Old Town clinic</title>
</head>
<body>
<header class="navbar navbar-sticky">
  <a class="navbar-brand" href="#top">Northwind<span class="brand-dot">.</span></a>
  <nav class="nav-links" aria-label="Main">
    <a class="nav-link is-active" href="#services">Services</a>
    <a class="nav-link" href="#pricing">Pricing</a>
    <a class="nav-link" href="#faq">FAQ</a>
  </nav>
  <button class="btn btn-primary btn-sm" type="button">Book a visit</button>
</header>
<main id="top">
  <section class="hero">
    <div class="hero-inner">
      <p class="hero-eyebrow">Family dentistry since 1998</p>
      <h1 class="hero-title">Gentle care for <span class="text-accent">every smile</span>.</h1>
      <p class="hero-lead">Same-week appointments, transparent prices, and a team that explains every step.</p>
      <div class="hero-actions">
        <a class="btn btn-primary btn-lg" href="#pricing">See pricing</a>
        <a class="btn btn-outline btn-lg" href="#services">Our services</a>
      </div>
    </div>
  </section>
  <section class="section services" id="services">
    <h2 class="section-title">What we do</h2>
    <div class="cards">
      <article class="card">
        <h3 class="card-title">Check-ups</h3>
        <p class="card-text">A 30-minute exam, clean and a plain-language plan.</p>
        <span class="badge badge-ok">Most popular</span>
      </article>
      <article class="card">
        <h3 class="card-title">Fillings</h3>
        <p class="card-text">Tooth-coloured fillings that match your enamel.</p>
      </article>
      <article class="card">
        <h3 class="card-title">Whitening</h3>
        <p class="card-text">Take-home trays with a check-in after two weeks.</p>
      </article>
    </div>
  </section>
  <section class="section pricing" id="pricing">
    <h2 class="section-title">Pricing</h2>
    <table class="price-table">
      <thead><tr><th>Visit</th><th>Price</th></tr></thead>
      <tbody>
        <tr><td>Check-up &amp; clean</td><td class="price">$70</td></tr>
        <tr><td>Filling (per tooth)</td><td class="price">$120</td></tr>
        <tr><td>Take-home whitening</td><td class="price">$190</td></tr>
      </tbody>
    </table>
  </section>
  <section class="section faq" id="faq">
    <h2 class="section-title">Questions</h2>
    <details class="faq-item">
      <summary class="faq-q">Do you take insurance?</summary>
      <p class="faq-a">Yes — we bill most Swedish and European insurers directly.</p>
    </details>
    <details class="faq-item">
      <summary class="faq-q">Can I bring my children?</summary>
      <p class="faq-a">Of course. Book a double slot and we will look after both of you.</p>
    </details>
  </section>
</main>
<footer class="footer">
  <p class="footer-note">© 2026 Northwind Dental · 12 Old Town Lane</p>
  <ul class="footer-links">
    <li><a class="footer-link" href="#top">Top</a></li>
    <li><a class="footer-link" href="#faq">FAQ</a></li>
  </ul>
</footer>
<script>
  // Legacy helper script — classes built at runtime are named here, not in the markup.
  function badgeClass(kind) { return \`badge badge-\${kind}\`; }
  function stateClass(state) { return \`is-\${state}\`; }
  function toastFor(size) { return "toast-" + size + " toast-legacy"; }
</script>
</body>
</html>`;

const SAMPLE_HTML_KO = `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>노스윈드 치과 — 올드타운 클리닉</title>
</head>
<body>
<header class="navbar navbar-sticky">
  <a class="navbar-brand" href="#top">노스윈드<span class="brand-dot">.</span></a>
  <nav class="nav-links" aria-label="주 메뉴">
    <a class="nav-link is-active" href="#services">진료 항목</a>
    <a class="nav-link" href="#pricing">가격</a>
    <a class="nav-link" href="#faq">자주 묻는 질문</a>
  </nav>
  <button class="btn btn-primary btn-sm" type="button">예약하기</button>
</header>
<main id="top">
  <section class="hero">
    <div class="hero-inner">
      <p class="hero-eyebrow">1998년부터 가족 치과</p>
      <h1 class="hero-title">모든 미소를 위한 <span class="text-accent">다정한 진료</span>.</h1>
      <p class="hero-lead">같은 주 예약, 투명한 가격, 그리고 모든 과정을 설명해 주는 팀.</p>
      <div class="hero-actions">
        <a class="btn btn-primary btn-lg" href="#pricing">가격 보기</a>
        <a class="btn btn-outline btn-lg" href="#services">진료 항목</a>
      </div>
    </div>
  </section>
  <section class="section services" id="services">
    <h2 class="section-title">무엇을 하나요</h2>
    <div class="cards">
      <article class="card">
        <h3 class="card-title">정기 검진</h3>
        <p class="card-text">30분 검진과 스케일링, 쉬운 말로 된 진료 계획까지.</p>
        <span class="badge badge-ok">가장 인기</span>
      </article>
      <article class="card">
        <h3 class="card-title">충전 치료</h3>
        <p class="card-text">치아 색과 맞는 레진으로 자연스럽게.</p>
      </article>
      <article class="card">
        <h3 class="card-title">미백</h3>
        <p class="card-text">집에서 쓰는 트레이와 2주 뒤 점검까지.</p>
      </article>
    </div>
  </section>
  <section class="section pricing" id="pricing">
    <h2 class="section-title">가격</h2>
    <table class="price-table">
      <thead><tr><th>진료</th><th>가격</th></tr></thead>
      <tbody>
        <tr><td>검진 · 스케일링</td><td class="price">7만원</td></tr>
        <tr><td>충전 치료 (치아당)</td><td class="price">12만원</td></tr>
        <tr><td>집에서 하는 미백</td><td class="price">19만원</td></tr>
      </tbody>
    </table>
  </section>
  <section class="section faq" id="faq">
    <h2 class="section-title">자주 묻는 질문</h2>
    <details class="faq-item">
      <summary class="faq-q">보험 적용이 되나요?</summary>
      <p class="faq-a">네 — 대부분의 실손·치과 보험을 바로 청구해 드립니다.</p>
    </details>
    <details class="faq-item">
      <summary class="faq-q">아이와 함께 가도 되나요?</summary>
      <p class="faq-a">물론이죠. 두 자리를 함께 예약하시면 둘 다 살펴봐 드립니다.</p>
    </details>
  </section>
</main>
<footer class="footer">
  <p class="footer-note">© 2026 노스윈드 치과 · 올드타운 길 12</p>
  <ul class="footer-links">
    <li><a class="footer-link" href="#top">맨 위로</a></li>
    <li><a class="footer-link" href="#faq">자주 묻는 질문</a></li>
  </ul>
</footer>
<script>
  // 예전 헬퍼 스크립트 — 런타임에 만드는 클래스 이름이 여기에 남아 있음.
  function badgeClass(kind) { return \`badge badge-\${kind}\`; }
  function stateClass(state) { return \`is-\${state}\`; }
  function toastFor(size) { return "toast-" + size + " toast-legacy"; }
</script>
</body>
</html>`;

export const SAMPLE_PAGES = {
  en: { name: 'northwind-dental.html', html: SAMPLE_HTML_EN, css: SAMPLE_CSS },
  ko: { name: 'northwind-dental-ko.html', html: SAMPLE_HTML_KO, css: SAMPLE_CSS },
};

export default SAMPLE_PAGES;
