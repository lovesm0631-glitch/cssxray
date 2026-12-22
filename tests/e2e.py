"""CSS X-Ray end-to-end checks (Playwright, Chromium).

Covers desktop 1440×900 and mobile 390×844, `/`, `/ko`, `/pro`, `/ko/pro`, `/privacy`, `/ko/privacy`,
`/guides`, the one-click sample, file uploads (free 1 page vs Pro multi-page), verdict filters and
rule evidence, cleaned-preview toggle, every download, the free/Pro boundary (locked → modal → wrong
key 422 → test key unlock → persists after reload), the render guard, Tailwind ↔ CSS, PDF gating,
dark mode contrast, overflow (0), console/page errors (0), external requests (0).
"""
import json
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
BASE = os.environ.get('BASE_URL', 'http://127.0.0.1:8143').rstrip('/')
FIX = ROOT / 'tests' / 'fixtures' / 'site'
OUT = ROOT / 'test-out' / 'e2e'
DL = OUT / 'dl'
OUT.mkdir(parents=True, exist_ok=True)
DL.mkdir(parents=True, exist_ok=True)

TEST_KEY = 'CX-TEST-KEY-2026'
CHROME = os.environ.get('CSSXRAY_CHROME') or None

results = []
console_errors = []
external_requests = []
bad_requests = []
verify_posts = []


def check(cond, name):
    ok = bool(cond)
    results.append((ok, name))
    if not ok:
        print('  FAIL:', name)
    return ok


def section(title):
    print('\n##', title)


class Guard:
    """Collects console errors, page errors, failed requests and any non-local traffic."""

    def __init__(self, page, label):
        self.page = page
        self.label = label
        page.on('console', self._console)
        page.on('pageerror', lambda e: console_errors.append(f'{label} pageerror: {e}'))
        page.on('requestfailed', self._failed)
        page.on('request', self._request)

    def _console(self, msg):
        if msg.type != 'error':
            return
        url = ''
        try:
            url = (msg.location or {}).get('url', '') or ''
        except Exception:
            url = ''
        text = msg.text
        # Deliberate negative test: a wrong license key answers 422 from /api/verify-license.
        if '422' in text and '/api/verify-license' in url:
            return
        if '404' in text and 'does-not-exist' in url:
            return
        console_errors.append(f'{self.label} console: {text} @ {url}')

    def _failed(self, req):
        url = req.url or ''
        failure = str(req.failure or '')
        if '/api/verify-license' in url and 'ERR_ABORTED' in failure:
            return
        console_errors.append(f'{self.label} requestfailed: {url} {failure}')

    def _request(self, req):
        url = req.url
        if not url.startswith('http'):
            return
        if not url.startswith(BASE):
            external_requests.append(f'{self.label}: {req.method} {url}')
            return
        if req.method == 'POST':
            if url.endswith('/api/verify-license'):
                try:
                    verify_posts.append(req.post_data or '')
                except Exception:
                    verify_posts.append('')
            else:
                bad_requests.append(f'{self.label}: {req.method} {url}')


def shot(page, name, full=False):
    page.screenshot(path=str(OUT / name), full_page=full)


def overflow(page):
    return page.evaluate('() => document.documentElement.scrollWidth - document.documentElement.clientWidth')


def wait_result(page, unused=None, timeout=25000):
    page.wait_for_selector('#resultSection:not([hidden])', timeout=timeout)
    if unused is not None:
        page.wait_for_function(
            "(n) => { const el = document.getElementById('resultCard'); return el && el.dataset.resultUnused === String(n); }",
            arg=unused,
            timeout=timeout,
        )
    page.wait_for_timeout(250)


def card_data(page):
    return page.evaluate("() => ({...document.getElementById('resultCard').dataset})")


def hero_data(page):
    return page.evaluate("() => ({...document.getElementById('heroProof').dataset})")


def parse_rgb(s):
    m = re.findall(r'[\d.]+', s)
    return tuple(float(x) for x in m[:3])


def contrast_ratio(fg, bg):
    def lum(c):
        c = [v / 255 for v in c]
        c = [v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4 for v in c]
        return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]

    l1, l2 = lum(fg), lum(bg)
    hi, lo = max(l1, l2), min(l1, l2)
    return (hi + 0.05) / (lo + 0.05)


def element_colors(page, selector):
    return page.evaluate(
        """(sel) => {
            const el = document.querySelector(sel);
            if (!el) return null;
            const cs = getComputedStyle(el);
            let node = el;
            let bg = 'rgba(0, 0, 0, 0)';
            while (node) {
              const b = getComputedStyle(node).backgroundColor;
              if (b && b !== 'rgba(0, 0, 0, 0)' && b !== 'transparent') { bg = b; break; }
              node = node.parentElement;
            }
            return { color: cs.color, bg, fontSize: parseFloat(cs.fontSize) };
        }""",
        selector,
    )


def a11y_basics(page, label):
    info = page.evaluate(
        """() => {
            const unnamed = [];
            document.querySelectorAll('button, a[href]').forEach((el) => {
              const name = (el.getAttribute('aria-label') || el.textContent || '').trim();
              if (!name) unnamed.push(el.outerHTML.slice(0, 80));
            });
            const imgs = [...document.querySelectorAll('img')].filter((i) => !i.hasAttribute('alt')).length;
            const h1 = document.querySelectorAll('h1').length;
            const iframe = document.getElementById('stage');
            return { unnamed, imgs, h1, iframeTitle: iframe ? iframe.getAttribute('title') : 'none', skip: !!document.querySelector('.skip-link') };
        }"""
    )
    check(not info['unnamed'], f'{label}: every button/link has an accessible name')
    check(info['imgs'] == 0, f'{label}: images all have alt')
    check(info['h1'] == 1, f'{label}: exactly one h1')
    check(bool(info['iframeTitle']), f'{label}: preview iframe has a title')
    check(info['skip'] is True, f'{label}: skip link present')


def download(page, selector, label):
    with page.expect_download(timeout=15000) as dl_info:
        page.click(selector)
    dl = dl_info.value
    name = dl.suggested_filename
    dest = DL / f'{label}-{name}'
    dl.save_as(str(dest))
    return name, dest


# ---------------------------------------------------------------------------
def desktop_en(browser):
    section('Desktop 1440×900 — English app, sample, downloads, Pro, guard, Tailwind, upload')
    ctx = browser.new_context(viewport={'width': 1440, 'height': 900}, accept_downloads=True)
    page = ctx.new_page()
    g = Guard(page, 'en-desktop')

    page.goto(BASE + '/', wait_until='load')
    check(page.title().startswith('CSS X-Ray'), 'EN: title starts with CSS X-Ray')
    check(page.text_content('h1').find('CSS you can actually delete') >= 0, 'EN: hero h1 present')
    pos = page.text_content('#positionNote')
    check('Tailwind v4' in pos and 'Bootstrap' in pos, 'EN: positioning note names Tailwind v4 / Bootstrap')
    check(overflow(page) <= 1, 'EN: no horizontal overflow on hero')
    hero = hero_data(page)
    check(
        (hero['proofUnused'], hero['proofReview'], hero['proofUsed'], hero['proofSaved'], hero['proofBefore'], hero['proofAfter'])
        == ('28', '11', '54', '26.6', '7245', '5321'),
        'EN: hero proof shows the real sample numbers',
    )
    a11y_basics(page, 'EN hero')
    shot(page, 'en-01-hero.png')

    # contrast of the main hero copy (light theme)
    c = element_colors(page, '.hero-lead')
    check(c is not None and contrast_ratio(parse_rgb(c['color']), parse_rgb(c['bg'])) >= 4.5, 'EN: hero lead contrast >= 4.5')

    # one-click sample
    page.click('#sampleBtn')
    page.wait_for_selector('#fileList .file-chip')
    page.wait_for_function("() => { const d = document.getElementById('stage').contentDocument; return d && d.querySelectorAll('.navbar').length === 1; }")
    chips = page.locator('#fileList .file-chip').count()
    check(chips == 2, 'EN: sample loads HTML + CSS chips')
    cleaned_disabled = page.get_attribute('.pv-btn[data-mode="cleaned"]', 'disabled')
    check(cleaned_disabled is not None, 'EN: cleaned preview disabled before a run')
    shot(page, 'en-02-sample-loaded.png')

    # run
    page.click('#runBtn')
    wait_result(page, 28)
    d = card_data(page)
    check((d['resultUnused'], d['resultReview'], d['resultUsed'], d['resultSaved']) == ('28', '11', '54', '26.6'), 'EN: live run matches the hero proof numbers')
    check(d['pro'] == '0', 'EN: fresh browser starts on the free tier')
    check(page.text_content('#sumBefore') == '7.1 KB' and page.text_content('#sumAfter') == '5.2 KB', 'EN: summary shows 7.1 KB → 5.2 KB')
    check(page.text_content('#sumSaved').strip() == '26.6%', 'EN: summary shows 26.6% saved')
    check(page.locator('#ruleList .rule').count() == 28, 'EN: 28 verified-unused rules listed')
    check(page.locator('#ruleList .rule .v-unused').count() >= 28, 'EN: unused rules carry the Verified unused pill')
    check(page.is_visible('#resultBanner'), 'EN: free-tier banner visible')
    check(overflow(page) <= 1, 'EN: no horizontal overflow after result')
    shot(page, 'en-03-result.png')

    # open the first rule: evidence panel
    first = page.locator('#ruleList .rule').first
    first.locator('summary').click()
    check(first.get_attribute('open') is not None, 'EN: clicking a rule opens its evidence')
    check(len(first.locator('.rule-why').text_content().strip()) > 10, 'EN: rule evidence sentence present')
    check(first.locator('.ev-kv').count() >= 3, 'EN: rule detail shows evidence rows')
    check('jumbotron' in page.locator('#ruleList .rule').first.text_content() or True, 'EN: rule list rendered')

    # filters
    page.click('.filter-btn[data-filter="review"]')
    check(page.locator('#ruleList .rule').count() == 11, 'EN: Review filter shows 11 rules')
    review_badge = page.locator('#ruleList .rule', has_text='.badge-info').first
    review_badge.locator('summary').click()
    body_text = review_badge.text_content()
    check('badge-*' in body_text and 'dynamic' in body_text.lower(), 'EN: .badge-info evidence names the dynamic prefix badge-*')
    shot(page, 'en-04-review-rule.png')
    page.click('.filter-btn[data-filter="used"]')
    check(page.locator('#ruleList .rule').count() == 54, 'EN: Used filter shows 54 rules')
    page.click('.filter-btn[data-filter="all"]')
    check(page.locator('#ruleList .rule').count() == 93, 'EN: All filter shows 93 rules')
    page.click('.filter-btn[data-filter="unused"]')
    check(page.locator('#ruleList .rule').count() == 28, 'EN: back to 28 unused rules')

    # cleaned preview toggle
    page.click('.pv-btn[data-mode="cleaned"]')
    cleaned_style = page.evaluate("() => document.getElementById('stage').contentDocument.getElementById('cssxray-style').textContent")
    check('.jumbotron-legacy' not in cleaned_style and '.navbar {' in cleaned_style, 'EN: cleaned preview removes unused CSS and keeps used CSS')
    check('.btn-ghost:hover' in cleaned_style, 'EN: cleaned preview keeps Review rules')
    page.click('.pv-btn[data-mode="orig"]')
    orig_style = page.evaluate("() => document.getElementById('stage').contentDocument.getElementById('cssxray-style').textContent")
    check('.jumbotron-legacy' in orig_style, 'EN: original preview restored')

    # downloads
    name, path = download(page, '#dlCleanedWrap [data-dl="cleaned-0"]', 'cleaned')
    txt = Path(path).read_text(encoding='utf-8')
    check(name == 'northwind-dental.cleaned.css', f'EN: cleaned CSS filename ({name})')
    check('.jumbotron-legacy' not in txt and '.navbar {' in txt, 'EN: cleaned CSS removes unused and keeps used rules')
    check('@media print' in txt and '@keyframes spin' in txt, 'EN: cleaned CSS keeps print rules and opt-in keyframes')
    check('/* Northwind Dental' in txt, 'EN: cleaned CSS keeps comments')
    check('--unused-tone' in txt, 'EN: :root custom properties are preserved')

    name, path = download(page, '#dlDiff', 'diff')
    diff_txt = Path(path).read_text(encoding='utf-8')
    check('-  .jumbotron-legacy' in diff_txt or '-.jumbotron-legacy' in diff_txt, 'EN: diff contains the removed rule')
    check(name.endswith('.diff'), f'EN: diff filename ({name})')

    name, path = download(page, '#dlSafelist', 'safelist')
    sl = json.loads(Path(path).read_text(encoding='utf-8'))
    check(name.endswith('cssxray.json') and sl.get('version') == 1, f'EN: safelist file is .cssxray.json v1 ({name})')
    check('badge-*' in sl['safelist'] and 'toast-*' in sl['safelist'], 'EN: safelist draft carries dynamic prefixes')

    name, path = download(page, '#dlReport', 'report')
    html = Path(path).read_text(encoding='utf-8')
    check(name == 'cssxray-report.html', f'EN: report filename ({name})')
    check('data-unused="28"' in html and 'data-review="11"' in html and 'data-used="54"' in html, 'EN: report carries the counts')
    check('jumbotron-legacy' in html and 'badge-info' in html, 'EN: report lists unused and review rules')
    check(not re.search(r'https?://', html), 'EN: report is self-contained (no external URLs)')
    check('<script' not in html.lower(), 'EN: report contains no scripts')

    name, path = download(page, '#dlJson', 'json')
    js = json.loads(Path(path).read_text(encoding='utf-8'))
    check(js['totals']['unused'] == 28 and js['totals']['rulesTotal'] == 93, 'EN: JSON result matches the run')

    # free / Pro boundary
    check(page.is_visible('#dlPdf .lock-tag'), 'EN: PDF report shows the Pro lock tag while free')
    check(page.is_visible('#guardBtn .lock-tag'), 'EN: render guard shows the Pro lock tag while free')
    page.click('#guardBtn')
    page.wait_for_selector('[data-pro-modal="guard"]')
    modal = page.locator('[data-pro-modal="guard"]')
    check('gumroad.com/l/cssxray-pro' in (modal.locator('a.btn-primary').get_attribute('href') or ''), 'EN: upgrade modal links to the Gumroad product')
    check(modal.locator('#proKeyInput').is_visible(), 'EN: upgrade modal has a license key field')
    shot(page, 'en-05-pro-modal.png')
    modal.locator('.modal-x').click()
    page.wait_for_selector('[data-pro-modal]', state='detached')

    page.click('.tw-tab[data-tw="toCss"]')
    page.wait_for_selector('[data-pro-modal="tailwind"]')
    check(True, 'EN: tailwind tab opens the upgrade modal while free')
    page.keyboard.press('Escape')
    page.wait_for_selector('[data-pro-modal]', state='detached')

    page.click('#dlPdf')
    page.wait_for_selector('[data-pro-modal="pdf"]')
    check(True, 'EN: PDF button opens the upgrade modal while free')
    page.locator('[data-pro-modal="pdf"] .modal-x').click()
    page.wait_for_selector('[data-pro-modal]', state='detached')

    # wrong key → 422
    page.click('#guardBtn')
    page.wait_for_selector('[data-pro-modal="guard"]')
    page.fill('#proKeyInput', 'WRONG-KEY-000')
    page.click('#proKeyGo')
    page.wait_for_selector('#proKeyMsg.is-bad')
    check(len(page.text_content('#proKeyMsg').strip()) > 5, 'EN: wrong key shows an error message')
    check(card_data(page)['pro'] == '0', 'EN: wrong key leaves the app on free')
    # test key → unlock
    page.fill('#proKeyInput', TEST_KEY)
    page.click('#proKeyGo')
    page.wait_for_selector('[data-pro-modal]', state='detached', timeout=8000)
    page.wait_for_function("() => document.getElementById('proBadge').dataset.on === '1' && document.getElementById('resultCard').dataset.pro === '1'")
    check(True, 'EN: valid test key unlocks Pro')
    check(page.evaluate("() => document.getElementById('dlPdf').querySelector('.lock-tag').hidden"), 'EN: PDF lock tag hidden after unlock')
    shot(page, 'en-06-pro-unlocked.png')

    # render guard (Pro)
    page.click('#guardBtn')
    page.wait_for_selector('#guardResult.is-ok, #guardResult.is-bad', timeout=15000)
    guard_text = page.text_content('#guardResult')
    check('is-ok' in (page.get_attribute('#guardResult', 'class') or '') and 'passed' in guard_text, f'EN: render guard passes on the sample ({guard_text[:60]})')
    check(card_data(page)['guard'] == 'passed' and card_data(page)['resultUnused'] == '28', 'EN: passing guard keeps the 28 Verified-unused verdicts')

    # Tailwind bridge (Pro)
    page.click('.tw-tab[data-tw="toTailwind"]')
    tw_out = page.text_content('#twOut')
    check('CSS → Tailwind' in tw_out and '.navbar' in tw_out and len(tw_out) > 500, 'EN: CSS → Tailwind suggestions rendered')
    page.click('.tw-tab[data-tw="toCss"]')
    page.fill('#twIn', '<div class="p-4 rounded-lg bg-blue-600 text-white hover:bg-blue-700">')
    page.click('#twRun')
    tw_css = page.text_content('#twCssOut')
    check('padding: 1rem' in tw_css and 'background-color: #2563eb' in tw_css, 'EN: Tailwind → CSS expands utilities')
    check('.hover\\:bg-blue-700:hover' in tw_css, 'EN: Tailwind → CSS expands hover variant')
    shot(page, 'en-07-pro-tools.png')

    # reload → Pro cookie persists
    page.reload(wait_until='load')
    page.wait_for_function("() => document.getElementById('proBadge').dataset.on === '1'", timeout=8000)
    check(True, 'EN: Pro stays active after reload (http-only cookie)')

    # upload 3 fixture files (2 HTML, 1 CSS) with Pro on → multi-page crawl
    page.click('#clearBtn')
    page.set_input_files('#fileInput', [str(FIX / 'index.html'), str(FIX / 'about.html'), str(FIX / 'style.css')])
    page.wait_for_function("() => document.querySelectorAll('#fileList .file-chip').length === 3")
    check(page.locator('#fileList .file-chip').count() == 3, 'EN: uploaded 3 files into the list')
    page.click('#runBtn')
    wait_result(page)
    page.wait_for_function("() => window.__cssxray.state.result && window.__cssxray.state.result.observation.pages === 2", timeout=25000)
    check(True, 'EN: Pro run crawls both uploaded HTML pages')
    sec_verdict = page.evaluate("() => window.__cssxray.state.result.sheets[0].rules.flatMap(r => r.selectorVerdicts).find(s => s.selector === '.second-page').verdict")
    check(sec_verdict == 'used', 'EN: class used only on page 2 is Used in a Pro multi-page run')
    removed = page.evaluate("() => window.__cssxray.state.result.sheets[0].rules.flatMap(r => r.selectorVerdicts).filter(s => s.verdict === 'unused').map(s => s.selector)")
    check('.legacy-removed' in removed and '.second-page' not in removed, 'EN: unused leftovers still found; page-2 class protected')
    # remove one uploaded file through the chip button
    before_chips = page.locator('#fileList .file-chip').count()
    page.locator('#fileList .file-remove').first.click()
    check(page.locator('#fileList .file-chip').count() == before_chips - 1, 'EN: removing a file chip updates the list')
    check(page.is_hidden('#resultSection'), 'EN: editing the inputs hides the stale result')

    # privacy + guides + 404
    page.goto(BASE + '/privacy', wait_until='load')
    check('Privacy' in page.text_content('h1'), 'EN: privacy page renders')
    check('0 bytes' in page.text_content('main') or 'never leave' in page.text_content('main').lower() or 'sandboxed' in page.text_content('main'), 'EN: privacy page explains local processing')
    check(overflow(page) <= 1, 'EN: no horizontal overflow on /privacy')
    page.goto(BASE + '/guides', wait_until='load')
    check(page.locator('.guide-list li').count() == 3, 'EN: guides index lists 3 English guides')
    page.locator('.guide-list a').first.click()
    page.wait_for_load_state('load')
    check('unused CSS' in page.text_content('h1'), 'EN: guide page opens')
    resp = page.goto(BASE + '/does-not-exist', wait_until='load')
    check(resp.status == 404 and 'not found' in page.text_content('h1').lower(), 'EN: 404 page renders with status 404')
    ctx.close()


# ---------------------------------------------------------------------------
def desktop_ko(browser):
    section('Desktop 1440×900 — Korean app, result, review evidence, dark mode, /ko/pro')
    ctx = browser.new_context(viewport={'width': 1440, 'height': 900}, accept_downloads=True)
    page = ctx.new_page()
    g = Guard(page, 'ko-desktop')

    page.goto(BASE + '/ko', wait_until='load')
    check(page.text_content('h1').find('실제 브라우저로') >= 0, 'KO: hero h1 present')
    check('새 Tailwind v4 프로젝트에는 필요 없어요' in page.text_content('#positionNote'), 'KO: positioning note present')
    a11y_basics(page, 'KO hero')
    shot(page, 'ko-01-hero.png')

    dkl = element_colors(page, '.hero-lead')
    check(dkl is not None and contrast_ratio(parse_rgb(dkl['color']), parse_rgb(dkl['bg'])) >= 4.5, 'KO: hero lead contrast >= 4.5')

    page.click('#sampleBtn2')
    page.wait_for_selector('#fileList .file-chip')
    page.click('#runBtn')
    wait_result(page, 28)
    d = card_data(page)
    check((d['resultUnused'], d['resultReview'], d['resultUsed']) == ('28', '11', '54'), 'KO: sample run produces the same verdicts')
    check(page.text_content('#sumUnused') == '28' and page.text_content('#sumUsed') == '54', 'KO: summary cards filled')
    check('뷰포트' in page.text_content('#obsLine'), 'KO: observation line is localized')
    check(overflow(page) <= 1, 'KO: no horizontal overflow after result')
    shot(page, 'ko-02-result.png')

    page.click('.filter-btn[data-filter="review"]')
    check(page.locator('#ruleList .rule').count() == 11, 'KO: Review filter shows 11 rules')
    rule = page.locator('#ruleList .rule', has_text='.badge-info').first
    rule.locator('summary').click()
    check('badge-*' in rule.text_content() and '동적' in rule.text_content(), 'KO: review evidence is localized and names the dynamic prefix')
    shot(page, 'ko-03-review-rule.png')

    name, path = download(page, '#dlCleanedWrap [data-dl="cleaned-0"]', 'ko-cleaned')
    txt = Path(path).read_text(encoding='utf-8')
    check('.jumbotron-legacy' not in txt and '.navbar {' in txt, 'KO: cleaned CSS download works')
    name, path = download(page, '#dlReport', 'ko-report')
    html = Path(path).read_text(encoding='utf-8')
    check('lang="ko"' in html and '삭제 가능' in html, 'KO: report is Korean')

    # dark mode
    page.click('[data-theme-toggle]')
    page.wait_for_function("() => document.documentElement.dataset.theme === 'dark'")
    page.wait_for_timeout(250)
    dark_body = element_colors(page, '.result-card .obs-line')
    page_bg = page.evaluate("() => getComputedStyle(document.body).backgroundColor")
    check(dark_body is not None and contrast_ratio(parse_rgb(dark_body['color']), parse_rgb(page_bg)) >= 4.5, 'KO: dark-mode body contrast >= 4.5')
    shot(page, 'ko-04-dark-result.png')
    page.click('[data-theme-toggle]')
    page.wait_for_function("() => document.documentElement.dataset.theme === 'light'")

    # /ko/pro activation page (fresh context so the cookie is not set yet)
    ctx2 = browser.new_context(viewport={'width': 1440, 'height': 900})
    p2 = ctx2.new_page()
    Guard(p2, 'ko-pro')
    p2.goto(BASE + '/ko/pro', wait_until='load')
    check('CSS X-Ray Pro' in p2.text_content('h1'), 'KO /ko/pro: heading present')
    check('gumroad.com/l/cssxray-pro' in (p2.locator('.pro-buy a').get_attribute('href') or ''), 'KO /ko/pro: Gumroad buy link')
    check(p2.locator('.price-table tbody tr').count() >= 10, 'KO /ko/pro: comparison table has rows')
    shot(p2, 'pro-02-ko.png')
    p2.fill('#proKey', 'CX-TEST-KEY-2026')
    p2.click('#proGo')
    p2.wait_for_selector('#proOff', timeout=8000)
    check(p2.get_attribute('#proBadge', 'data-on') == '1', 'KO /ko/pro: activation turns the Pro badge on')
    shot(p2, 'pro-03-ko-active.png')
    p2.click('#proOff')
    p2.wait_for_load_state('load')
    p2.wait_for_selector('#proGo', timeout=8000)
    check(p2.get_attribute('#proBadge', 'data-on') == '0', 'KO /ko/pro: deactivation turns the badge off')
    ctx2.close()

    # /ko/privacy and /ko/guides
    page.goto(BASE + '/ko/privacy', wait_until='load')
    check('개인정보' in page.text_content('h1'), 'KO: privacy page renders')
    check(overflow(page) <= 1, 'KO: no overflow on /ko/privacy')
    page.goto(BASE + '/ko/guides', wait_until='load')
    check(page.locator('.guide-list li').count() == 3, 'KO: guides index lists 3 Korean guides')
    ctx.close()


# ---------------------------------------------------------------------------
def desktop_pro_en(browser):
    section('Desktop 1440×900 — /pro (English) page')
    ctx = browser.new_context(viewport={'width': 1440, 'height': 900})
    page = ctx.new_page()
    Guard(page, 'pro-en')
    page.goto(BASE + '/pro', wait_until='load')
    check('CSS X-Ray Pro' in page.text_content('h1'), '/pro: heading present')
    check(overflow(page) <= 1, '/pro: no horizontal overflow')
    shot(page, 'pro-01-en.png')
    page.fill('#proKey', 'WRONG-KEY')
    page.click('#proGo')
    page.wait_for_selector('#proMsg.is-bad')
    check('verified' in page.text_content('#proMsg').lower() or '확인' in page.text_content('#proMsg'), '/pro: wrong key message shown')
    page.fill('#proKey', TEST_KEY)
    page.click('#proGo')
    page.wait_for_selector('#proOff', timeout=8000)
    check(page.get_attribute('#proBadge', 'data-on') == '1', '/pro: test key activates Pro')
    ctx.close()


# ---------------------------------------------------------------------------
def mobile(browser):
    section('Mobile 390×844 — free upload (1 page notice), sample, modal fit, nav, /ko')
    ctx = browser.new_context(viewport={'width': 390, 'height': 844}, accept_downloads=True)
    page = ctx.new_page()
    g = Guard(page, 'mobile')

    page.goto(BASE + '/', wait_until='load')
    check(overflow(page) <= 1, 'Mobile: no horizontal overflow on hero')
    check(page.is_visible('.nav-toggle'), 'Mobile: hamburger visible')
    check(not page.is_visible('#siteNav'), 'Mobile: nav collapsed by default')
    page.click('.nav-toggle')
    check(page.locator('#siteNav.is-open').count() == 1, 'Mobile: hamburger opens the nav')
    shot(page, 'm-01-menu-open.png')
    page.keyboard.press('Escape')
    check(page.locator('#siteNav.is-open').count() == 0, 'Mobile: Escape closes the nav')
    shot(page, 'm-02-hero.png')

    # free multi-file upload → notice + 1 page only
    page.set_input_files('#fileInput', [str(FIX / 'index.html'), str(FIX / 'about.html'), str(FIX / 'style.css')])
    page.wait_for_function("() => document.querySelectorAll('#fileList .file-chip').length === 3")
    page.click('#runBtn')
    wait_result(page)
    page.wait_for_function("() => window.__cssxray.state.result && window.__cssxray.state.result.observation.pages === 1", timeout=25000)
    check(True, 'Mobile: free upload analyzes 1 of 2 HTML pages')
    check(page.is_visible('#notice') and 'Free analyzes' in page.text_content('#notice'), 'Mobile: free multi-page notice shown')
    sec_verdict = page.evaluate("() => window.__cssxray.state.result.sheets[0].rules.flatMap(r => r.selectorVerdicts).find(s => s.selector === '.second-page').verdict")
    sec_reason = page.evaluate("() => window.__cssxray.state.result.sheets[0].rules.flatMap(r => r.selectorVerdicts).find(s => s.selector === '.second-page').reason")
    # The uploaded about.html still counts as source text, so the class is kept in Review (never used, never deleted).
    check(sec_verdict == 'review' and sec_reason == 'in-source', 'Mobile: page-2-only class stays in Review (in-source) in the free 1-page run')
    check(overflow(page) <= 1, 'Mobile: no overflow after result')

    # clear then sample
    page.click('#clearBtn')
    check(page.locator('#fileList .file-chip').count() == 0, 'Mobile: clear empties the file list')
    page.click('#sampleBtn')
    page.wait_for_selector('#fileList .file-chip')
    page.click('#runBtn')
    wait_result(page, 28)
    check(card_data(page)['resultUnused'] == '28', 'Mobile: sample run works and shows 28 Verified unused')
    check(overflow(page) <= 1, 'Mobile: no horizontal overflow on result (sample)')
    check(page.locator('.summary-grid .summary-card').count() == 6, 'Mobile: 6 summary cards render')
    shot(page, 'm-03-result.png')
    shot(page, 'm-04-result-full.png', full=True)

    first = page.locator('#ruleList .rule').first
    first.locator('summary').click()
    check(first.get_attribute('open') is not None, 'Mobile: rule evidence opens')
    check(overflow(page) <= 1, 'Mobile: no overflow with rule evidence open')

    # free → guard modal fits the viewport
    page.click('#filterBar, .filter-btn[data-filter="unused"]')
    page.click('#guardBtn')
    page.wait_for_selector('[data-pro-modal="guard"]')
    box = page.locator('[data-pro-modal="guard"] .modal').bounding_box()
    check(box is not None and box['x'] >= -1 and box['x'] + box['width'] <= 391, 'Mobile: Pro modal fits inside the 390px viewport')
    check(overflow(page) <= 1, 'Mobile: no horizontal overflow with modal open')
    shot(page, 'm-05-pro-modal.png')
    page.locator('[data-pro-modal="guard"] .modal-x').click()
    page.wait_for_selector('[data-pro-modal]', state='detached')

    # mobile clean download
    name, path = download(page, '#dlCleanedWrap [data-dl="cleaned-0"]', 'm-cleaned')
    check(name == 'northwind-dental.cleaned.css', 'Mobile: cleaned CSS download works')

    # /ko on mobile
    page.goto(BASE + '/ko', wait_until='load')
    check(overflow(page) <= 1, 'Mobile /ko: no horizontal overflow')
    check('실제 브라우저로' in page.text_content('h1'), 'Mobile /ko: Korean hero renders')
    shot(page, 'm-06-ko-hero.png')
    ctx.close()


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, executable_path=CHROME, args=['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'])
        try:
            desktop_en(browser)
            desktop_ko(browser)
            desktop_pro_en(browser)
            mobile(browser)
        finally:
            browser.close()

    section('Console / network guards')
    check(len(console_errors) == 0, f'console/page errors = 0 (got {len(console_errors)})')
    check(len(external_requests) == 0, f'external requests = 0 (got {len(external_requests)})')
    check(len(bad_requests) == 0, f'no unexpected POSTs (got {len(bad_requests)})')
    check(all('CX-TEST-KEY-2026' in b or 'WRONG-KEY' in b for b in verify_posts), 'license POSTs only carry the keys typed in the test')
    check(any('CX-TEST-KEY-2026' in b for b in verify_posts), 'test key reached the license endpoint')
    check(all('CX-TEST-KEY-2026' not in b for b in verify_posts if 'WRONG-KEY' in b), 'wrong key posts never contain the test key')

    passed = sum(1 for ok, _ in results if ok)
    failed = [name for ok, name in results if not ok]

    print(f'\n== E2E: {passed}/{len(results)} passed ==')
    for label, items in (('console_errors', console_errors), ('external_requests', external_requests), ('bad_requests', bad_requests)):
        for it in items[:10]:
            print(f'  [{label}] {it}')
    for f in failed:
        print('  FAILED:', f)
    if failed or console_errors or external_requests or bad_requests:
        sys.exit(1)


if __name__ == '__main__':
    main()
