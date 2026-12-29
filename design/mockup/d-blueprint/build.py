#!/usr/bin/env python3
"""Build the D (Engineering Blueprint) mockup: index.html + post.html from ../shared data.

Run: python3 build.py   (writes next to this file)
"""
import html
import json
import math
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent
SHARED = HERE.parent / "shared"
SITE = "https://recca0120.github.io"
POST_SLUG = "ai-refactor-table-per-type"
POST_URL = f"{SITE}/2026/12/16/{POST_SLUG}/"
POST_URL_EN = f"{SITE}/en/2026/12/16/{POST_SLUG}/"
THREADS = "https://www.threads.com/@tsairecca"
GITHUB = "https://github.com/recca0120"

data = json.loads((SHARED / "data.json").read_text())
projects = json.loads((SHARED / "projects.json").read_text())
posts = data["posts"]
by_slug = {p["slug"]: p for p in posts}
e = html.escape

# ---------------------------------------------------------------- SVG kit
C30 = math.cos(math.pi / 6)


class Sheet:
    """Collects SVG elements with an increasing draw delay so a drawing inks itself in order."""

    def __init__(self, ox, oy, u):
        self.ox, self.oy, self.u = ox, oy, u
        self.out = []
        self.t = 0.0

    def p(self, x, y, z=0.0):
        return (self.ox + (x - y) * C30 * self.u, self.oy + (x + y) * 0.5 * self.u - z * self.u)

    def tick(self, step):
        d = self.t
        self.t += step
        return d

    @staticmethod
    def fmt(pt):
        return f"{pt[0]:.1f} {pt[1]:.1f}"

    def path(self, d, cls="ln", step=0.06, dur=None, extra=""):
        delay = self.tick(step)
        style = f"--d:{delay:.2f}s" + (f";--t:{dur:.2f}s" if dur else "")
        pl = ' pathLength="1"' if "ln" in cls.split() or "pulse" in cls.split() else ""
        self.out.append(f'<path class="{cls}"{pl} style="{style}" d="{d}"{extra}/>')

    def poly(self, pts, close=False, **kw):
        d = "M" + " L".join(self.fmt(self.p(*q)) for q in pts) + (" Z" if close else "")
        self.path(d, **kw)

    def text(self, x, y, s, cls="lbl", anchor="start", step=0.0):
        delay = self.tick(step)
        self.out.append(
            f'<text class="{cls} fade" style="--d:{delay:.2f}s" x="{x:.1f}" y="{y:.1f}" text-anchor="{anchor}">{e(s)}</text>'
        )

    def raw(self, s):
        self.out.append(s)

    # iso primitives -------------------------------------------------
    def box(self, x, y, w, d, h, face_lines=None):
        X, Y = x + w, y + d
        # hidden edges first (dashed, faded in)
        self.poly([(x, y, 0), (X, y, 0)], cls="hid fade", step=0)
        self.poly([(x, y, 0), (x, Y, 0)], cls="hid fade", step=0)
        self.poly([(x, y, 0), (x, y, h)], cls="hid fade", step=0)
        # faces fill (very faint), then visible edges
        self.poly([(x, y, h), (X, y, h), (X, Y, h), (x, Y, h)], close=True, cls="face top fade", step=0)
        self.poly([(X, y, 0), (X, Y, 0), (X, Y, h), (X, y, h)], close=True, cls="face side fade", step=0)
        self.poly([(x, Y, 0), (X, Y, 0), (X, Y, h), (x, Y, h)], close=True, cls="face front fade", step=0)
        self.poly([(x, Y, 0), (X, Y, 0), (X, y, 0)], step=0.08)
        self.poly([(X, Y, 0), (X, Y, h)], step=0.04)
        self.poly([(x, Y, 0), (x, Y, h)], step=0.0)
        self.poly([(X, y, 0), (X, y, h)], step=0.06)
        self.poly([(x, y, h), (X, y, h), (X, Y, h), (x, Y, h)], close=True, step=0.12)
        for seg in face_lines or []:
            self.poly(seg, cls="ln thin", step=0.03)

    def cylinder(self, cx, cy, r, h, rings=2):
        c0, ct = self.p(cx, cy, 0), self.p(cx, cy, h)
        rx, ry = 1.2247 * r * self.u, 0.7071 * r * self.u
        self.path(f"M{c0[0]-rx:.1f} {c0[1]:.1f} A{rx:.1f} {ry:.1f} 0 0 1 {c0[0]+rx:.1f} {c0[1]:.1f}", cls="hid fade", step=0)
        self.path(
            f"M{ct[0]-rx:.1f} {ct[1]:.1f} A{rx:.1f} {ry:.1f} 0 1 0 {ct[0]+rx:.1f} {ct[1]:.1f} "
            f"A{rx:.1f} {ry:.1f} 0 1 0 {ct[0]-rx:.1f} {ct[1]:.1f}",
            cls="face top fade", step=0,
        )
        self.path(f"M{c0[0]-rx:.1f} {c0[1]:.1f} L{ct[0]-rx:.1f} {ct[1]:.1f}", step=0.0)
        self.path(f"M{c0[0]+rx:.1f} {c0[1]:.1f} L{ct[0]+rx:.1f} {ct[1]:.1f}", step=0.08)
        self.path(f"M{c0[0]-rx:.1f} {c0[1]:.1f} A{rx:.1f} {ry:.1f} 0 0 0 {c0[0]+rx:.1f} {c0[1]:.1f}", step=0.08)
        for i in range(1, rings + 1):
            cz = self.p(cx, cy, h * i / (rings + 1))
            self.path(
                f"M{cz[0]-rx:.1f} {cz[1]:.1f} A{rx:.1f} {ry:.1f} 0 0 0 {cz[0]+rx:.1f} {cz[1]:.1f}", cls="ln thin", step=0.05
            )
        self.path(
            f"M{ct[0]-rx:.1f} {ct[1]:.1f} A{rx:.1f} {ry:.1f} 0 1 0 {ct[0]+rx:.1f} {ct[1]:.1f} "
            f"A{rx:.1f} {ry:.1f} 0 1 0 {ct[0]-rx:.1f} {ct[1]:.1f}",
            step=0.14,
        )

    def arrow(self, pts, z=0.0, pulse=True, cls="ln flow", head=True):
        pts3 = [(a, b, z) for a, b in pts]
        d = "M" + " L".join(self.fmt(self.p(*q)) for q in pts3)
        self.path(d, cls=cls, step=0.1, dur=0.6)
        if head:
            a, b = self.p(*pts3[-2]), self.p(*pts3[-1])
            ang = math.atan2(b[1] - a[1], b[0] - a[0])
            L = 9
            l1 = (b[0] - L * math.cos(ang - 0.42), b[1] - L * math.sin(ang - 0.42))
            l2 = (b[0] - L * math.cos(ang + 0.42), b[1] - L * math.sin(ang + 0.42))
            self.path(f"M{self.fmt(l1)} L{self.fmt(b)} L{self.fmt(l2)}", step=0.04)
        if pulse:
            self.path(d, cls="pulse", step=0)

    def leader(self, anchor, label_pt, text, anchor_side="start", sub=None):
        """Callout: dot on the part, a kinked leader, then the label on a shelf line."""
        ax, ay = anchor
        lx, ly = label_pt
        shelf = 74 if anchor_side == "start" else -74
        self.raw(f'<circle class="dot fade" style="--d:{self.t:.2f}s" cx="{ax:.1f}" cy="{ay:.1f}" r="2.6"/>')
        self.path(f"M{ax:.1f} {ay:.1f} L{lx:.1f} {ly:.1f} L{lx+shelf:.1f} {ly:.1f}", cls="ln lead", step=0.05, dur=0.5)
        tx = lx + (4 if anchor_side == "start" else -4)
        self.text(tx, ly - 6, text, cls="lbl", anchor=anchor_side)
        if sub:
            self.text(tx, ly + 15, sub, cls="lbl sub", anchor=anchor_side)

    def svg(self, vb, label, cls="draw"):
        return (
            f'<svg class="{cls}" viewBox="{vb}" role="img" aria-label="{e(label)}" '
            f'xmlns="http://www.w3.org/2000/svg">' + "".join(self.out) + "</svg>"
        )


def hero_drawing():
    s = Sheet(ox=262, oy=118, u=33)
    # floor grid
    g = []
    for i in range(-1, 17):
        a, b = s.p(i, -1.2), s.p(i, 8)
        g.append(f"M{s.fmt(a)} L{s.fmt(b)}")
    for j in range(-1, 9):
        a, b = s.p(-1, j), s.p(16, j)
        g.append(f"M{s.fmt(a)} L{s.fmt(b)}")
    s.raw(f'<path class="grid fade" style="--d:0s" d="{" ".join(g)}"/>')
    s.t = 0.25
    # boundary of what a feature test owns
    bpts = [(3.5, -0.7), (12.2, -0.7), (12.2, 7.3), (3.5, 7.3)]
    s.raw(
        f'<path class="bound fade" style="--d:2.6s" d="M'
        + " L".join(s.fmt(s.p(x, y)) for x, y in bpts)
        + ' Z"/>'
    )
    # client: a browser panel
    s.box(0, 0.9, 2.6, 0.35, 2.0, face_lines=[
        [(0, 1.25, 1.62), (2.6, 1.25, 1.62)],
        [(0.25, 1.25, 1.25), (1.7, 1.25, 1.25)],
        [(0.25, 1.25, 0.95), (2.2, 1.25, 0.95)],
        [(0.25, 1.25, 0.65), (1.3, 1.25, 0.65)],
    ])
    s.arrow([(2.75, 1.1), (4.1, 1.1)], z=0.9)
    # API: Laravel app server with rack slats
    s.box(4.2, 0, 2.2, 2.2, 2.8, face_lines=[[(4.2, 2.2, z), (6.4, 2.2, z)] for z in (0.7, 1.4, 2.1)]
          + [[(6.4, 0, z), (6.4, 2.2, z)] for z in (0.7, 1.4, 2.1)])
    s.arrow([(6.55, 1.1), (8.3, 1.1)], z=0.45)
    # queue: low trough with message slots
    s.box(8.4, 0.6, 3.4, 1.0, 0.9, face_lines=[[(8.4 + k * 0.68, 1.6, 0), (8.4 + k * 0.68, 1.6, 0.9)] for k in range(1, 5)])
    s.arrow([(10.1, 1.75), (10.1, 4.3)], z=0.0)
    # worker
    s.box(9.0, 4.4, 2.0, 2.0, 1.6, face_lines=[[(9.0, 6.4, 0.8), (11.0, 6.4, 0.8)], [(11.0, 4.4, 0.8), (11.0, 6.4, 0.8)]])
    s.arrow([(8.9, 5.4), (6.6, 5.4)], z=0.0)
    s.arrow([(5.3, 2.35), (5.3, 4.35)], z=0.0)
    # database
    s.cylinder(5.3, 5.6, 1.05, 1.9)
    # external payment gateway (outside the test boundary, dashed = replaced by a fake)
    s.arrow([(11.15, 5.0), (14.2, 5.0), (14.2, 2.0)], z=0.0, cls="ln flow ext")
    ext = [(13.3, 0.5, 0), (15.1, 0.5, 0), (15.1, 1.9, 0), (13.3, 1.9, 0)]
    s.box(13.3, 0.5, 1.8, 1.4, 1.2)
    s.raw(
        f'<path class="fakebox fade" style="--d:{s.t:.2f}s" d="M'
        + " L".join(s.fmt(s.p(*q)) for q in ext)
        + ' Z"/>'
    )
    s.t += 0.1
    # callouts
    s.leader(s.p(1.3, 1.25, 2.0), (s.p(1.3, 1.25, 2.0)[0] - 40, 40), "瀏覽器", "end", "E2E 才走到這")
    s.leader(s.p(5.3, 0, 2.8), (s.p(5.3, 0, 2.8)[0] + 26, 30), "Laravel API", "start", "測試從這個入口打")
    s.leader(s.p(10.1, 0.6, 0.9), (s.p(10.1, 0.6, 0.9)[0] + 40, 96), "佇列", "start", "Queue::fake 之外也要測一次真的")
    s.leader(s.p(5.3, 5.6, 0.9), (s.p(5.3, 5.6, 0.9)[0] - 112, 396), "MySQL", "end", "Feature test 用真的資料庫")
    s.leader(s.p(10.0, 6.4, 1.6), (s.p(10.0, 6.4, 1.6)[0] + 50, 410), "Worker", "start")
    s.leader(s.p(14.2, 1.9, 1.2), (s.p(14.2, 1.9, 1.2)[0] + 22, 196), "金流 API", "start", "邊界外，換成 HTTP Fake")
    bl = s.p(6.6, 7.3)
    s.raw(f'<text class="lbl bound-lbl fade" style="--d:2.8s" transform="translate({bl[0]+8:.1f} {bl[1]+16:.1f}) rotate(30)">Feature test 的邊界</text>')
    return s.svg("0 0 760 470", "系統架構圖：瀏覽器呼叫 Laravel API，API 寫入 MySQL 並把工作丟進佇列，Worker 取出工作後寫回資料庫並呼叫外部金流 API；虛線框標出 Feature test 涵蓋的範圍，金流 API 在框外以 HTTP Fake 取代。")


def pyramid_drawing():
    s = Sheet(ox=140, oy=222, u=1)
    B, H = 112.0, 172.0
    cx, cy = 0.0, 0.0
    ap = (cx, cy, H)

    def a(z):
        return B / 2 * (1 - z / H)

    s.poly([(cx - a(0), cy - a(0), 0), (cx + a(0), cy - a(0), 0)], cls="hid fade", step=0)
    s.poly([(cx - a(0), cy - a(0), 0), (cx - a(0), cy + a(0), 0)], cls="hid fade", step=0)
    s.poly([(cx - a(0), cy - a(0), 0), ap], cls="hid fade", step=0)
    s.poly([(cx + a(0), cy - a(0), 0), (cx + a(0), cy + a(0), 0), (cx - a(0), cy + a(0), 0)], step=0.2)
    for k in [(1, -1), (1, 1), (-1, 1)]:
        s.poly([(cx + k[0] * a(0), cy + k[1] * a(0), 0), ap], step=0.12)
    for z in (H * 0.36, H * 0.68):
        q = a(z)
        s.poly([(cx + q, cy - q, z), (cx + q, cy + q, z), (cx - q, cy + q, z)], cls="ln", step=0.15)
    s.oy = s.oy
    # labels on the right face
    for z, t, sub in [(H * 0.16, "單元測試", "最多、最快"), (H * 0.52, "Feature 測試", "打入口，用真的 DB"), (H * 0.82, "E2E／快照", "AI 最愛往這層堆")]:
        pt = s.p(cx + a(z), cy - a(z) * 0.0, z)
        s.leader(pt, (pt[0] + 84, pt[1] - 18), t, "start", sub)
    return s.svg("0 0 400 300", "測試金字塔：底層單元測試最多、中層 Feature 測試從入口打並使用真的資料庫、頂層 E2E 與快照測試最少，AI 卻最常往頂層堆測試。", cls="draw detail")


def ledger_drawing():
    """Claude Code 實測: chained dimension lines for the log windows the posts actually scanned."""
    s = Sheet(0, 0, 1)
    px = 3.4  # px per day
    x0 = 40
    rows = [
        (x0, x0 + 90 * px, 48, "三個月帳單", "約 90 天"),
        (x0, x0 + 36 * px, 118, "36 天日誌", "model 被靜默切換"),
        (x0 + 36 * px, x0 + 48 * px, 118, "+12 天", "sub-agent cache TTL"),
    ]
    # extension lines from a datum
    s.path(f"M{x0} 20 L{x0} 210", cls="ln thin", step=0.1)
    for a, b, y, t, sub in rows:
        s.path(f"M{b:.1f} {y-20} L{b:.1f} {y+14}", cls="ln thin", step=0.04)
        s.path(f"M{a:.1f} {y} L{b:.1f} {y}", cls="ln", step=0.18, dur=0.7)
        for xx in (a, b):
            s.path(f"M{xx-5:.1f} {y+5} L{xx+5:.1f} {y-5}", cls="ln tickmark", step=0.02)
        mid = (a + b) / 2
        if b - a > 80:
            s.text(mid, y - 8, t, cls="lbl dim", anchor="middle")
            s.text(mid, y + 22, sub, cls="lbl sub", anchor="middle")
        else:  # too short to hold its figure: label sits past the end, as drafters do
            s.text(b + 12, y + 4, t, cls="lbl dim")
            s.text(b + 12, y + 22, sub, cls="lbl sub")
    # scale bar
    yb = 190
    for k in range(0, 91, 10):
        h = 8 if k % 30 == 0 else 4
        s.path(f"M{x0 + k*px:.1f} {yb} L{x0 + k*px:.1f} {yb-h}", cls="ln thin", step=0.01)
    s.path(f"M{x0} {yb} L{x0 + 90*px:.1f} {yb}", cls="ln thin", step=0.05)
    s.text(x0, yb + 20, "比例：1 格 = 10 天", cls="lbl sub")
    return s.svg("0 0 400 230", "尺寸標註圖：三篇 Claude Code 實測各掃描的日誌長度，三個月帳單約 90 天、36 天日誌，以及接著再掃的 12 天。", cls="draw detail")


def network_drawing():
    s = Sheet(0, 0, 1)

    def rect(x, y, w, h, step=0.1):
        s.path(f"M{x} {y} L{x+w} {y} L{x+w} {y+h} L{x} {y+h} Z", step=step)

    rect(130, 18, 110, 46)
    s.text(185, 46, "Headscale", cls="lbl", anchor="middle")
    s.text(185, 82, "自架控制伺服器", cls="lbl sub", anchor="middle")
    s.path("M30 124 L70 124 L70 192 L30 192 Z", step=0.1)
    s.path("M44 184 L56 184", cls="ln thin", step=0.03)
    s.text(50, 214, "iPhone", cls="lbl", anchor="middle")
    rect(236, 124, 84, 64)
    for y in (144, 162):
        s.path(f"M246 {y} L310 {y}", cls="ln thin", step=0.03)
    s.text(278, 210, "群暉 NAS", cls="lbl", anchor="middle")
    s.text(278, 228, "Docker 跑 Tailscale", cls="lbl sub", anchor="middle")
    s.path("M70 136 L150 64", cls="ln thin", step=0.12)
    s.path("M220 64 L262 124", cls="ln thin", step=0.12)
    s.text(84, 92, "交換金鑰", cls="lbl sub", anchor="middle")
    s.path("M70 166 L236 166", cls="ln", step=0.2, dur=0.8)
    s.path("M70 166 L236 166", cls="pulse", step=0)
    s.text(153, 158, "WireGuard 直連", cls="lbl dim", anchor="middle")
    s.path("M320 156 L346 156 L346 268", cls="ln", step=0.1)
    for i, name in enumerate(["印表機", "NAS 管理頁", "IP Cam"]):
        y = 186 + i * 30
        s.path(f"M346 {y} L360 {y}", cls="ln thin", step=0.03)
        s.text(366, y + 4, name, cls="lbl sub")
    s.text(352, 286, "家用網段", cls="lbl sub", anchor="middle")
    return s.svg("0 0 440 300", "網路拓樸：iPhone 與群暉 NAS 透過自架的 Headscale 交換金鑰，資料走 WireGuard 直連，NAS 當子網路由器讓手機連到家用網段內的其他設備。", cls="draw detail")


# ---------------------------------------------------------------- article body
def clean_article():
    src = (SHARED / "article.html").read_text()
    # every highlight block closes one extra </div>
    src = src.replace("</table>\n</div>\n</div></div>", "</table>\n</div>\n</div>")
    toc = []

    def head(m):
        lvl, text, hid = m.group(1), m.group(2).strip(), m.group(3)
        toc.append((int(lvl), text, hid))
        return f'<h{lvl} id="{hid}">{text}</h{lvl}>'

    src = re.sub(
        r'<h([23]) class="relative group">(.*?)\s*<div id="([^"]+)" class="anchor"></div>.*?</h\1>',
        head, src, flags=re.S,
    )
    # wrap data tables (not chroma line tables) for narrow-screen scrolling
    src = re.sub(r"(?<!\">\n)<table>(.*?)</table>", r'<div class="table-scroll" tabindex="0" role="region" aria-label="表格，可左右捲動"><table>\1</table></div>', src, flags=re.S)
    # code blocks: make scroll region focusable + labelled by language
    def hl(m):
        lang = re.search(r'data-lang="([^"]+)"', m.group(0))
        lang = lang.group(1) if lang else "code"
        return m.group(0).replace('<div class="highlight">', f'<div class="highlight" data-lang="{lang}">', 1)

    src = re.sub(r'<div class="highlight">.*?</table>', hl, src, flags=re.S)
    text = re.sub(r"<[^>]+>", "", src)
    cjk = len(re.findall(r"[\u4e00-\u9fff]", text))
    words = len(re.findall(r"[A-Za-z]+", text))
    minutes = max(1, round(cjk / 450 + words / 220))
    return src.strip(), toc, minutes, cjk


# ---------------------------------------------------------------- shared chrome
FONTS = (
    '<link rel="preconnect" href="https://fonts.googleapis.com">'
    '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>'
    '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@500;600&'
    'family=JetBrains+Mono:wght@400;500&family=Noto+Sans+TC:wght@400;500;700&display=swap">'
)

MARK = (
    '<svg class="mark" viewBox="0 0 32 32" aria-hidden="true" width="28" height="28">'
    '<circle cx="16" cy="16" r="10" /><circle cx="16" cy="16" r="3.5"/>'
    '<path d="M16 1v8M16 23v8M1 16h8M23 16h8"/></svg>'
)


def head_common(title, desc, canonical, en, og_type, og_image, og_alt, extra_meta, jsonld, css_page):
    return f"""<!DOCTYPE html>
<html lang="zh-Hant-TW">
<head>
<script src="../shared/motion-override.js"></script>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<script>if(!matchMedia('(prefers-reduced-motion: reduce)').matches)document.documentElement.classList.add('motion')</script>
<title>{e(title)}</title>
<meta name="description" content="{e(desc)}">
<link rel="canonical" href="{canonical}">
<link rel="alternate" hreflang="zh-Hant-TW" href="{canonical}">
<link rel="alternate" hreflang="en" href="{en}">
<link rel="alternate" hreflang="x-default" href="{canonical}">
<link rel="alternate" type="application/rss+xml" title="recca0120 技術筆記" href="{SITE}/index.xml">
<meta name="theme-color" content="#0f3d6e">
<meta name="color-scheme" content="dark light">
<meta property="og:site_name" content="recca0120 技術筆記">
<meta property="og:type" content="{og_type}">
<meta property="og:title" content="{e(title)}">
<meta property="og:description" content="{e(desc)}">
<meta property="og:url" content="{canonical}">
<meta property="og:image" content="{og_image}">
<meta property="og:image:alt" content="{e(og_alt)}">
<meta property="og:locale" content="zh_TW">
<meta property="og:locale:alternate" content="en_US">
{extra_meta}
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{e(title)}">
<meta name="twitter:description" content="{e(desc)}">
<meta name="twitter:image" content="{og_image}">
<link rel="icon" href="{SITE}/favicon.ico">
{FONTS}
<link rel="stylesheet" href="css/blueprint.css">
{css_page}
<script type="application/ld+json">{json.dumps(jsonld, ensure_ascii=False)}</script>
</head>"""


def nav(current):
    items = [("index.html#latest", "文章"), ("index.html#series", "系列"), ("index.html#projects", "開源"), ("index.html#about", "關於")]
    li = "".join(f'<li><a href="{h}">{t}</a></li>' for h, t in items)
    return f"""<a class="skip" href="#main">跳到主要內容</a>
<header class="site-nav">
  <nav class="nav-inner" aria-label="主選單">
    <a class="brand" href="index.html" {'aria-current="page"' if current == 'home' else ''}>{MARK}<span>recca0120<span class="brand-zh"> 技術筆記</span></span></a>
    <ul class="nav-links">{li}</ul>
    <a class="lang" href="{SITE}/en/" hreflang="en" lang="en">English</a>
  </nav>
</header>"""


FOOTER = f"""<footer class="site-foot" id="about">
  <div class="foot-inner">
    <table class="tblock foot-block">
      <caption class="sr-only">網站資訊</caption>
      <tr>
        <th scope="row">製圖</th>
        <td class="who"><img src="../shared/avatar.png" width="56" height="56" loading="lazy" decoding="async" alt="recca0120 的頭像">
          <p>recca0120，台灣的後端工程師。寫 Laravel 與 PHP 十多年，維護 vscode-phpunit 等開源套件，最近在研究怎麼讓 AI 寫出可以信任的測試。</p></td>
      </tr>
      <tr>
        <th scope="row">聯絡</th>
        <td><ul class="foot-links">
          <li><a href="{GITHUB}" rel="me">GitHub</a></li>
          <li><a href="{THREADS}" rel="me">Threads</a></li>
          <li><a href="{SITE}/index.xml">RSS 訂閱</a></li>
          <li><a href="{SITE}/en/" hreflang="en" lang="en">English edition</a></li>
        </ul></td>
      </tr>
      <tr>
        <th scope="row">版權</th>
        <td>© 2017–2026 recca0120。程式碼片段可自由取用。</td>
      </tr>
    </table>
  </div>
</footer>"""


def post_card(p, i, eager=False):
    slug = p["slug"]
    cats = "".join(f"<li>{e(c)}</li>" for c in p["categories"])
    lazy = 'loading="eager"' if eager else 'loading="lazy"'
    return f"""<li class="sheet-card" data-slug="{slug}">
  <a href="post.html" class="sheet-link">
    <span class="sheet-cover"><img class="vt-cover" src="../shared/covers/{slug}.jpg" width="1024" height="576" {lazy} decoding="async" alt="《{e(p['title'])}》的封面插圖"></span>
    <span class="sheet-body">
      <time datetime="{p['date']}">{p['date']}</time>
      <span class="sheet-title vt-title">{e(p['title'])}</span>
      <span class="sheet-desc">{e(p['description'])}</span>
    </span>
  </a>
  <ul class="cats" aria-label="分類">{cats}</ul>
</li>"""


# ---------------------------------------------------------------- index.html
def build_index():
    title = "recca0120 技術筆記｜Laravel、PHP 測試與 Claude Code 實戰紀錄"
    desc = (
        f"台灣後端工程師 recca0120 的技術部落格：Laravel、PHPUnit／Pest 測試、測試替身、ATDD、DevOps 與 Claude Code 實測，"
        f"{data['firstYear']} 年起累積 {data['total']} 篇文章。"
    )
    jsonld = {
        "@context": "https://schema.org",
        "@graph": [
            {
                "@type": "WebSite", "@id": f"{SITE}/#website", "url": f"{SITE}/", "name": "recca0120 技術筆記",
                "inLanguage": "zh-Hant-TW", "description": desc, "publisher": {"@id": f"{SITE}/#person"},
                "potentialAction": {
                    "@type": "SearchAction",
                    "target": {"@type": "EntryPoint", "urlTemplate": f"{SITE}/search/?keyword={{search_term_string}}"},
                    "query-input": "required name=search_term_string",
                },
            },
            {
                "@type": "Person", "@id": f"{SITE}/#person", "name": "recca0120", "url": f"{SITE}/",
                "image": f"{SITE}/img/avatar.png", "jobTitle": "後端工程師",
                "knowsAbout": ["Laravel", "PHP", "PHPUnit", "Pest", "ATDD", "Test doubles", "DevOps", "Claude Code"],
                "sameAs": [GITHUB, THREADS],
            },
        ],
    }
    head = head_common(
        title, desc, f"{SITE}/", f"{SITE}/en/", "website", f"{SITE}/img/og-default.png",
        "recca0120 技術筆記的藍圖風格封面", "", jsonld, '<link rel="stylesheet" href="css/home.css">',
    )

    notes = [
        "測試寫在入口上，測差異，不測重複。",
        "AI 加的快取弄髒了商業邏輯，用裝飾者模式隔開。",
        "36 天的日誌顯示 model 被靜默切換過。",
        "CI 從 9 分鐘變成跑不完，答案在 commit 紀錄裡。",
        "從外面連回家，NAS 用 Docker 跑 Tailscale 就夠。",
    ]
    notes_json = e(json.dumps(notes, ensure_ascii=False))
    cats = data["categories"]
    cmax = cats[0][1]
    cat_rows = "".join(
        f'<li style="--w:{c / cmax:.3f};--i:{i}"><span class="dim-name">{e(n)}</span>'
        f'<span class="dim-line"><span class="dim-val">{c}</span></span></li>'
        for i, (n, c) in enumerate(cats)
    )
    years = list(range(int(data["firstYear"]), int(data["lastYear"]) + 1))
    ruler = "".join(f'<li><span>{y}</span></li>' for y in years)
    tags = "".join(
        f'<tr><td class="num">{i + 1}</td><td><code>{e(t)}</code></td><td class="num">{c}</td></tr>'
        for i, (t, c) in enumerate(data["topTags"][:8])
    )

    series = [
        ("ai-testing", "AI 時代的測試", "AI 會寫測試，也會把壞設計一起寫進測試。這組在拆它出錯的地方，以及測試該放在哪一層。",
         ["ai-written-tests-ci-cost", "ai-refactor-table-per-type", "claude-code-refactor-vscode-extension-lsp", "decorator-pattern-cache"],
         pyramid_drawing(), "詳圖 A　測試該放的位置"),
        ("claude-code", "Claude Code 實測", "不看社群傳言，直接掃自己的日誌和帳單。每篇都標了掃描的天數，結論只對這段資料負責。",
         ["claude-code-model-cost-efficiency", "claude-code-cache-ttl-17-days", "claude-code-3-month-billing-postmortem", "claude-code-model-picker-config"],
         ledger_drawing(), "詳圖 B　每篇掃過的日誌長度"),
        ("homelab", "自架網路", "不想把家裡的 NAS 開在公網上，又想在外面連回去。兩篇照順序做完就能用。",
         ["headscale-self-hosted-tailscale", "synology-tailscale-docker-subnet-router"],
         network_drawing(), "詳圖 C　手機連回家用網段"),
    ]
    series_html = ""
    for sid, name, blurb, slugs, svg, cap in series:
        lis = "".join(
            f'<li><a href="post.html" class="series-link" data-slug="{s}"><span class="series-title">{e(by_slug[s]["title"])}</span>'
            f'<time datetime="{by_slug[s]["date"]}">{by_slug[s]["date"]}</time></a></li>'
            for s in slugs
        )
        series_html += f"""<article class="series" aria-labelledby="s-{sid}">
  <figure class="series-fig">{svg}<figcaption>{cap}</figcaption></figure>
  <div class="series-text">
    <h3 id="s-{sid}">{name}</h3>
    <p>{blurb}</p>
    <ol class="series-list" aria-label="{name}的閱讀順序">{lis}</ol>
  </div>
</article>"""

    smax = projects[0]["stars"]
    proj_rows = "".join(
        f'<tr><td class="num">{i + 1}</td><th scope="row"><a href="{p["url"]}">{e(p["name"])}</a></th>'
        f'<td class="pdesc">{e(p["description"])}</td><td class="plang">{e(p["lang"])}</td>'
        f'<td class="pstar"><span class="bar" style="--w:{p["stars"] / smax:.3f}"></span><span class="num">{p["stars"]}</span></td></tr>'
        for i, p in enumerate(projects)
    )
    total_stars = sum(p["stars"] for p in projects)
    cards = "".join(post_card(p, i) for i, p in enumerate(posts[:12]))
    latest_date = posts[0]["date"]

    body = f"""
<body class="home">
{nav('home')}
<main id="main">
  <section class="hero frame" aria-labelledby="hero-title">
    <ol class="zones zones-x" aria-hidden="true"><li>1</li><li>2</li><li>3</li><li>4</li><li>5</li><li>6</li></ol>
    <ol class="zones zones-y" aria-hidden="true"><li>A</li><li>B</li><li>C</li><li>D</li></ol>
    <div class="hero-copy">
      <h1 id="hero-title"><span class="h1-latin">recca0120</span><span class="h1-zh">技術筆記</span></h1>
      <p class="lede">一個台灣後端工程師的施工圖。Laravel、PHP、測試替身、CI 和 Claude Code，記下每次真的出過事的地方，還有後來怎麼修好。</p>
      <p class="note" data-notes="{notes_json}"><span class="note-tag">註</span><span class="note-body" aria-hidden="true"><span class="note-text">{e(notes[0])}</span><span class="caret"></span></span><span class="sr-only">{e(notes[0])}</span></p>
      <p class="hero-actions"><a class="btn" href="post.html" data-slug="{posts[0]['slug']}">讀最新一篇</a><a class="btn ghost" href="#series">從系列開始讀</a></p>
    </div>
    <figure class="hero-fig">
      {hero_drawing()}
      <figcaption>總圖　一個 Laravel 系統，以及測試該劃的那條線</figcaption>
    </figure>
    <table class="tblock hero-block">
      <caption class="sr-only">網站概要</caption>
      <tr><th scope="row">圖名</th><td colspan="3">recca0120 技術筆記</td></tr>
      <tr><th scope="row">製圖</th><td>recca0120</td><th scope="row">地點</th><td>台灣</td></tr>
      <tr><th scope="row">篇數</th><td class="num">{data['total']}</td><th scope="row">期間</th><td class="num">{data['firstYear']}–{data['lastYear']}</td></tr>
      <tr><th scope="row">語言</th><td>繁中、English</td><th scope="row">更新</th><td><time datetime="{latest_date}" class="num">{latest_date}</time></td></tr>
    </table>
  </section>

  <section class="stats wrap" aria-labelledby="stats-title">
    <header class="sec-head"><h2 id="stats-title">十年份的施工紀錄</h2><p>每一條都是尺寸線：長度等於那個分類的文章數。</p></header>
    <div class="stats-grid">
      <div class="span-block">
        <div class="span-dim draw-css" aria-hidden="true"><span class="span-label"><b class="num">{data['total']}</b> 篇，跨 {len(years)} 年</span></div>
        <ol class="ruler" aria-label="寫作期間 {data['firstYear']} 到 {data['lastYear']} 年">{ruler}</ol>
      </div>
      <ul class="dims draw-css" aria-label="各分類文章數">{cat_rows}</ul>
      <table class="bom">
        <caption>材料表：最常用的標籤</caption>
        <thead><tr><th scope="col">項次</th><th scope="col">標籤</th><th scope="col">篇數</th></tr></thead>
        <tbody>{tags}</tbody>
      </table>
    </div>
  </section>

  <section class="series-sec wrap" id="series" aria-labelledby="series-title">
    <header class="sec-head"><h2 id="series-title">系列圖組</h2><p>有前後關係的文章，照編號讀比較順。</p></header>
    {series_html}
  </section>

  <section class="projects wrap" id="projects" aria-labelledby="proj-title">
    <header class="sec-head"><h2 id="proj-title">開源零件表</h2><p>放在 GitHub 上、有人在用的套件，共 <span class="num">{total_stars:,}</span> 顆星。</p></header>
    <div class="table-scroll" tabindex="0" role="region" aria-label="開源專案列表，可左右捲動">
    <table class="bom proj">
      <caption class="sr-only">開源專案，依星數排序</caption>
      <thead><tr><th scope="col">項次</th><th scope="col">名稱</th><th scope="col">用途</th><th scope="col">語言</th><th scope="col">星數</th></tr></thead>
      <tbody>{proj_rows}</tbody>
    </table>
    </div>
    <p class="more"><a href="{GITHUB}?tab=repositories">在 GitHub 看全部專案</a></p>
  </section>

  <section class="latest wrap" id="latest" aria-labelledby="latest-title">
    <header class="sec-head"><h2 id="latest-title">最新圖紙</h2><p>最近十二篇。封面平常是曬圖色，滑過去才顯影。</p></header>
    <ul class="sheets">{cards}</ul>
    <p class="more"><a href="{SITE}/archives/">全部 {data['total']} 篇文章的歸檔</a></p>
  </section>
</main>
{FOOTER}
<script src="js/site.js" defer></script>
<script src="js/home.js" defer></script>
</body>
</html>"""
    (HERE / "index.html").write_text(head + body)


# ---------------------------------------------------------------- post.html
def build_post():
    p = by_slug[POST_SLUG]
    article, toc, minutes, cjk = clean_article()
    title = f"{p['title']}｜recca0120 技術筆記"
    desc = p["description"]
    img = f"{POST_URL}featured.jpg"
    tags_meta = "\n".join(f'<meta property="article:tag" content="{e(t)}">' for t in p["tags"])
    extra = (
        f'<meta property="article:published_time" content="{p["date"]}T09:00:00+08:00">\n'
        f'<meta property="article:modified_time" content="{p["date"]}T09:00:00+08:00">\n'
        f'<meta property="article:author" content="{GITHUB}">\n'
        f'<meta property="article:section" content="{e(p["categories"][0])}">\n{tags_meta}'
    )
    person = {"@type": "Person", "name": "recca0120", "url": f"{SITE}/", "sameAs": [GITHUB, THREADS]}
    jsonld = {
        "@context": "https://schema.org",
        "@graph": [
            {
                "@type": "BlogPosting", "@id": f"{POST_URL}#article", "headline": p["title"], "description": desc,
                "image": {"@type": "ImageObject", "url": img, "width": 1024, "height": 576},
                "datePublished": f"{p['date']}T09:00:00+08:00", "dateModified": f"{p['date']}T09:00:00+08:00",
                "author": person, "publisher": person, "inLanguage": "zh-Hant-TW",
                "mainEntityOfPage": {"@type": "WebPage", "@id": POST_URL},
                "keywords": p["tags"], "articleSection": p["categories"], "wordCount": cjk,
                "isPartOf": {"@type": "Blog", "@id": f"{SITE}/#blog", "name": "recca0120 技術筆記"},
            },
            {
                "@type": "BreadcrumbList",
                "itemListElement": [
                    {"@type": "ListItem", "position": 1, "name": "首頁", "item": f"{SITE}/"},
                    {"@type": "ListItem", "position": 2, "name": p["categories"][0], "item": f"{SITE}/categories/{p['categories'][0].lower()}/"},
                    {"@type": "ListItem", "position": 3, "name": p["title"], "item": POST_URL},
                ],
            },
        ],
    }
    head = head_common(
        title, desc, POST_URL, POST_URL_EN, "article", img, f"《{p['title']}》的封面插圖", extra, jsonld,
        '<link rel="stylesheet" href="../shared/chroma-dark.css">\n<link rel="stylesheet" href="css/post.css">',
    )
    toc_items = ""
    for lvl, text, hid in toc:
        toc_items += f'<li class="l{lvl}"><a href="#{hid}">{text}</a></li>'
    tags = "".join(f"<li>{e(t)}</li>" for t in p["tags"])
    cats = "、".join(e(c) for c in p["categories"])
    i = posts.index(p)
    newer, older = posts[i - 1], posts[i + 1]
    related = [by_slug[s] for s in ["ai-written-tests-ci-cost", "claude-code-refactor-vscode-extension-lsp", "decorator-pattern-cache"]]
    rel_html = "".join(post_card(r, k) for k, r in enumerate(related))

    body = f"""
<body class="post">
{nav('post')}
<div class="scale" aria-hidden="true"><div class="scale-ticks"></div><div class="scale-fill"></div><div class="scale-cursor"><span class="scale-pct">0%</span></div></div>
<div class="post-group">
  <main id="main" class="post-main">
    <article class="sheet" aria-labelledby="post-title">
      <figure class="post-hero">
        <img class="vt-cover-dest" src="../shared/covers/{POST_SLUG}.jpg" width="1024" height="576" fetchpriority="high" decoding="async"
             alt="《{e(p['title'])}》的封面插圖：多張結構相同的資料表與測試矩陣">
        <span class="reg tl" aria-hidden="true"></span><span class="reg br" aria-hidden="true"></span>
      </figure>
      <header class="post-head">
        <nav aria-label="麵包屑" class="crumbs"><ol><li><a href="index.html">首頁</a></li><li><a href="index.html#latest">{e(p['categories'][0])}</a></li><li aria-current="page">本文</li></ol></nav>
        <h1 id="post-title" class="vt-title-dest">{e(p['title'])}</h1>
        <p class="post-desc">{e(desc)}</p>
        <table class="tblock post-block">
          <caption class="sr-only">文章資訊</caption>
          <tr><th scope="row">日期</th><td><time datetime="{p['date']}" class="num">{p['date']}</time></td><th scope="row">閱讀</th><td>約 <span class="num">{minutes}</span> 分鐘</td></tr>
          <tr><th scope="row">分類</th><td>{cats}</td><th scope="row">作者</th><td><a href="index.html#about" rel="author">recca0120</a></td></tr>
          <tr><th scope="row">標籤</th><td colspan="3"><ul class="tags">{tags}</ul></td></tr>
        </table>
      </header>
      <details class="toc toc-inline">
        <summary>本文目錄</summary>
        <ol>{toc_items}</ol>
      </details>
      <div class="prose" id="prose">
{article}
      </div>
      <footer class="post-foot">
        <p class="lang-alt">這篇也有<a href="{POST_URL_EN}" hreflang="en" lang="en">英文版</a>。</p>
        <nav class="pager" aria-label="上一篇與下一篇">
          <a href="post.html" rel="prev" data-slug="{older['slug']}"><span>較舊</span>{e(older['title'])}</a>
          <a href="post.html" rel="next" data-slug="{newer['slug']}"><span>較新</span>{e(newer['title'])}</a>
        </nav>
      </footer>
    </article>
    <section class="related" aria-labelledby="rel-title">
      <h2 id="rel-title">同系列的圖紙</h2>
      <ul class="sheets">{rel_html}</ul>
    </section>
  </main>
  <aside class="toc-rail" aria-label="文章目錄">
    <nav class="toc toc-side" aria-label="本文目錄">
      <p class="toc-title">本文目錄</p>
      <div class="toc-track"><span class="toc-marker" aria-hidden="true"></span>
      <ol>{toc_items}</ol></div>
      <p class="toc-meta"><a href="#main">回到頂端</a></p>
    </nav>
  </aside>
</div>
{FOOTER}
<script src="js/site.js" defer></script>
<script src="js/post.js" defer></script>
</body>
</html>"""
    (HERE / "post.html").write_text(head + body)


if __name__ == "__main__":
    build_index()
    build_post()
    print("built index.html, post.html")
