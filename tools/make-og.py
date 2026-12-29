"""Generates src/og.png (KO, 1200x630), src/og-en.png (EN), @2x variants and src/favicon.ico
in the CSS X-Ray palette. Needs Pillow + a CJK font.
"""
import os
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "src")
FONT = "/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.ttf"

BG = "#F5F6F8"
SURFACE = "#FFFFFF"
SURFACE2 = "#F7F7F8"
LINE = "#E3E1DF"
INK = "#1B1A19"
INK2 = "#484644"
MUTED = "#6B6966"
BRAND = "#0A7496"
BRAND_DARK = "#075E7A"
BRAND_SOFT = "#E5F5FA"
BRAND_SOFT2 = "#BFE8F4"
BAD = "#C42B1C"
BAD_SOFT = "#FDE7E9"
BAD_LINE = "#F1BBBB"
WARN = "#8A5300"
WARN_SOFT = "#FFF4CE"
WARN_LINE = "#EFC75E"
OK = "#0E700E"
OK_SOFT = "#E8F5E8"
OK_LINE = "#A7D8A7"

TEXT = {
    "ko": {
        "kicker": "Before you purge, X-ray.",
        "title1": "정말 안 쓰는 CSS만,",
        "title2": "실제 브라우저로 켜 보고.",
        "sub1": "HTML + CSS를 샌드박스에서 3개 뷰포트·상태로 탐색해",
        "sub2": "근거와 함께 Verified unused / Review / Used로 나눕니다.",
        "sub3": "업로드 0바이트 · 이 탭에서 실행 · CLI는 GitHub에서 바로 실행.",
        "chips": ["업로드 0바이트", "3개 뷰포트 · 상태 탐색", "무료 · Pro $9 한 번"],
        "proof": "내장 레거시 샘플 실행 결과",
        "before": "정리 전 7.1 KB",
        "after": "정리 후 5.2 KB",
        "pct": "−26.6%",
        "kpis": [("28", "Verified unused"), ("11", "Review"), ("54", "Used")],
        "bottom": "PurgeCSS는 글자를 보고 지운다. CSS X-Ray는 켜 보고 지운다.",
    },
    "en": {
        "kicker": "Before you purge, X-ray.",
        "title1": "Find the CSS you can",
        "title2": "actually delete.",
        "sub1": "Render HTML + CSS in a sandboxed frame, explore 3 viewports +",
        "sub2": "states — every rule graded Verified unused, Review or Used.",
        "sub3": "0 uploads · runs in this tab · CLI runs straight from GitHub.",
        "chips": ["0 uploads", "3 viewports · state sweep", "Free · Pro $9 once"],
        "proof": "Built-in legacy sample run",
        "before": "Before 7.1 KB",
        "after": "After 5.2 KB",
        "pct": "−26.6%",
        "kpis": [("28", "Verified unused"), ("11", "Review"), ("54", "Used")],
        "bottom": "PurgeCSS reads your text. CSS X-Ray opens the page and checks.",
    },
}


def font(size):
    return ImageFont.truetype(FONT, size)


def text_w(draw, xy, s, f, fill):
    draw.text(xy, s, font=f, fill=fill)


def rounded(draw, box, r, fill=None, outline=None, width=1):
    draw.rounded_rectangle(box, radius=r, fill=fill, outline=outline, width=width)


def make(lang, scale=1):
    W, H = 1200 * scale, 630 * scale
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)

    def S(v):
        return int(round(v * scale))

    # soft brand glow (top-left) and purple glow (top-right)
    glow = Image.new("RGB", (W, H), BG)
    gd = ImageDraw.Draw(glow)
    for i in range(260, 0, -1):
        a = int(0.05 * 255 * (1 - i / 260))
        gd.ellipse([S(-180 - i), S(-220 - i), S(420 + i), S(360 + i)], fill=(10 + a // 6, 116, 150))
    for i in range(200, 0, -1):
        gd.ellipse([S(820 - i), S(-160 - i), S(1400 + i), S(280 + i)], fill=(110 + 0, 86, 207))
    img = Image.blend(img, glow, 0.06)
    d = ImageDraw.Draw(img)

    T = TEXT[lang]

    # brand mark
    rounded(d, [S(64), S(54), S(64 + 44), S(54 + 44)], S(12), fill=BRAND)
    d.line([S(78), S(68), S(94), S(84)], fill="#FFFFFF", width=S(5))
    d.line([S(94), S(68), S(78), S(84)], fill="#FFFFFF", width=S(5))
    d.ellipse([S(82), S(72), S(90), S(80)], fill=BRAND, outline="#FFFFFF", width=S(2))
    text_w(d, (S(120), S(58)), "CSS X-Ray", font(30 * scale), INK)
    text_w(d, (S(121), S(92)), T["kicker"], font(15 * scale), MUTED)

    # title
    text_w(d, (S(64), S(146)), T["title1"], font(58 * scale), INK)
    text_w(d, (S(64), S(218)), T["title2"], font(58 * scale), BRAND)

    # subtitle
    sub_size = 20 if lang == "en" else 21  # English lines must end before the proof card at x=700
    text_w(d, (S(66), S(312)), T["sub1"], font(sub_size * scale), INK2)
    text_w(d, (S(66), S(344)), T["sub2"], font(sub_size * scale), INK2)
    text_w(d, (S(66), S(384)), T["sub3"], font(18 * scale), MUTED)

    # chips
    x = S(64)
    for chip in T["chips"]:
        f = font(16 * scale)
        tw = d.textlength(chip, font=f)
        rounded(d, [x, S(430), x + int(tw) + S(28), S(430 + 34)], S(17), fill=BRAND_SOFT, outline=BRAND_SOFT2)
        text_w(d, (x + S(14), S(438)), chip, f, BRAND_DARK if lang == "ko" else BRAND)
        x += int(tw) + S(28) + S(10)

    # proof card
    cx0, cy0, cx1, cy1 = S(700), S(120), S(1136), S(506)
    rounded(d, [cx0, cy0, cx1, cy1], S(20), fill=SURFACE, outline=LINE, width=S(2))
    text_w(d, (cx0 + S(24), cy0 + S(22)), T["proof"], font(15 * scale), MUTED)
    text_w(d, (cx0 + S(24), cy0 + S(52)), T["pct"], font(64 * scale), BRAND)
    text_w(d, (cx0 + S(24), cy0 + S(132)), T["before"], font(15 * scale), INK2)
    text_w(d, (cx0 + S(216), cy0 + S(132)), "→", font(15 * scale), MUTED)
    text_w(d, (cx0 + S(244), cy0 + S(132)), T["after"], font(15 * scale), INK2)

    # bars
    bx0, bx1 = cx0 + S(24), cx1 - S(24)
    rounded(d, [bx0, cy0 + S(162), bx1, cy0 + S(176)], S(7), fill="#EFEFEF")
    rounded(d, [bx0, cy0 + S(186), bx0 + int((bx1 - bx0) * 0.734), cy0 + S(200)], S(7), fill=BRAND)

    # kpi tiles
    kw = (bx1 - bx0 - S(24)) // 3
    colors = [(BAD_SOFT, BAD_LINE, BAD), (WARN_SOFT, WARN_LINE, WARN), (OK_SOFT, OK_LINE, OK)]
    for i, (num, label) in enumerate(T["kpis"]):
        kx = bx0 + i * (kw + S(12))
        ky = cy0 + S(228)
        rounded(d, [kx, ky, kx + kw, ky + S(98)], S(14), fill=colors[i][0], outline=colors[i][1])
        text_w(d, (kx + S(14), ky + S(10)), num, font(40 * scale), colors[i][2])
        text_w(d, (kx + S(14), ky + S(64)), label, font(13 * scale), INK2)

    text_w(d, (cx0 + S(24), cy0 + S(352)), T["bottom"], font(13 * scale), MUTED)

    # bottom line
    text_w(d, (S(64), S(566)), "cssxray.vercel.app  ·  github.com/lovesm0631-glitch/cssxray", font(16 * scale), MUTED)

    return img


def main():
    os.makedirs(SRC, exist_ok=True)
    for lang, name in (("ko", "og.png"), ("en", "og-en.png")):
        img = make(lang, 1)
        img.save(os.path.join(SRC, name))
        make(lang, 2).resize((1200, 630), Image.LANCZOS).save(os.path.join(SRC, name.replace(".png", "@2x.png")))
        print("wrote", name)

    # favicon.ico from the SVG design (drawn at 64px, resized to 16/32/48)
    size = 256
    ic = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(ic)
    d.rounded_rectangle([0, 0, size - 1, size - 1], radius=56, fill=BRAND)
    d.line([68, 68, 188, 188], fill="#FFFFFF", width=28)
    d.line([188, 68, 68, 188], fill="#FFFFFF", width=28)
    d.ellipse([100, 100, 156, 156], fill=BRAND, outline="#FFFFFF", width=16)
    ic.save(os.path.join(SRC, "favicon.ico"), sizes=[(16, 16), (32, 32), (48, 48)])
    print("wrote favicon.ico")


if __name__ == "__main__":
    main()
