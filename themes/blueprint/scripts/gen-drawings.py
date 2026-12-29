#!/usr/bin/env python3
"""Generate the blueprint SVG drawings as Hugo partials (both languages).

Ported from design/mockup/d-blueprint/build.py. Every stroke gets pathLength=1
and a --d delay so CSS can ink the drawing in order (assets/css/design.css,
.draw / .go). Run after changing a drawing or a label:

    python3 themes/blueprint/scripts/gen-drawings.py

Writes layouts/_partials/blueprint/draw-<name>.html. The home page picks a
series drawing by series id (data/series.yaml); ids without one get none.
"""
import html
import math
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "layouts" / "_partials" / "blueprint"
e = html.escape
C30 = math.cos(math.pi / 6)

T = {
    "zh": {
        "browser": "瀏覽器", "browser_s": "E2E 才走到這",
        "api": "Laravel API", "api_s": "測試從這個入口打",
        "queue": "佇列", "queue_s": "Queue::fake 之外也要測一次真的",
        "db": "MySQL", "db_s": "Feature test 用真的資料庫",
        "worker": "Worker",
        "pay": "金流 API", "pay_s": "邊界外，換成 HTTP Fake",
        "bound": "Feature test 的邊界",
        "hero_alt": "系統架構圖：瀏覽器呼叫 Laravel API，API 寫入 MySQL 並把工作丟進佇列，Worker 取出工作後寫回資料庫並呼叫外部金流 API；虛線框標出 Feature test 涵蓋的範圍，金流 API 在框外以 HTTP Fake 取代。",
        "unit": "單元測試", "unit_s": "最多、最快",
        "feat": "Feature 測試", "feat_s": "打入口，用真的 DB",
        "e2e": "E2E／快照", "e2e_s": "AI 最愛往這層堆",
        "pyr_alt": "測試金字塔：底層單元測試最多、中層 Feature 測試從入口打並使用真的資料庫、頂層 E2E 與快照測試最少，AI 卻最常往頂層堆測試。",
        "bill": "三個月帳單", "bill_s": "約 90 天",
        "log": "36 天日誌", "log_s": "model 被靜默切換",
        "more": "+12 天", "more_s": "sub-agent cache TTL",
        "scale": "比例：1 格 = 10 天",
        "led_alt": "尺寸標註圖：三篇 Claude Code 實測各掃描的日誌長度，三個月帳單約 90 天、36 天日誌，以及接著再掃的 12 天。",
        "hs_s": "自架控制伺服器", "nas": "群暉 NAS", "nas_s": "Docker 跑 Tailscale",
        "keys": "交換金鑰", "wg": "WireGuard 直連",
        "lan": ["印表機", "NAS 管理頁", "IP Cam"], "lan_t": "家用網段",
        "net_alt": "網路拓樸：iPhone 與群暉 NAS 透過自架的 Headscale 交換金鑰，資料走 WireGuard 直連，NAS 當子網路由器讓手機連到家用網段內的其他設備。",
    },
    "en": {
        "browser": "Browser", "browser_s": "only E2E reaches here",
        "api": "Laravel API", "api_s": "tests enter here",
        "queue": "Queue", "queue_s": "fake it, but test a real one too",
        "db": "MySQL", "db_s": "feature tests use a real database",
        "worker": "Worker",
        "pay": "Payment API", "pay_s": "outside the line: an HTTP fake",
        "bound": "feature test boundary",
        "hero_alt": "System diagram: the browser calls a Laravel API, which writes to MySQL and pushes jobs onto a queue; a worker takes the jobs, writes back to the database and calls an external payment API. A dashed outline marks what a feature test covers; the payment API sits outside it, replaced by an HTTP fake.",
        "unit": "Unit tests", "unit_s": "most, fastest",
        "feat": "Feature tests", "feat_s": "hit the entry, real DB",
        "e2e": "E2E / snapshots", "e2e_s": "where AI piles them",
        "pyr_alt": "Test pyramid: many unit tests at the base, feature tests in the middle hitting the entry point with a real database, few E2E and snapshot tests on top, which is where AI tends to pile tests up.",
        "bill": "3 months of bills", "bill_s": "about 90 days",
        "log": "36 days of logs", "log_s": "model silently switched",
        "more": "+12 days", "more_s": "sub-agent cache TTL",
        "scale": "scale: 1 tick = 10 days",
        "led_alt": "Dimension drawing: how many days of logs each Claude Code post scanned: about 90 days of bills, 36 days of logs, and 12 more days after that.",
        "hs_s": "self-hosted control server", "nas": "Synology NAS", "nas_s": "Tailscale in Docker",
        "keys": "key exchange", "wg": "WireGuard direct",
        "lan": ["printer", "NAS admin", "IP cam"], "lan_t": "home LAN",
        "net_alt": "Network topology: an iPhone and a Synology NAS exchange keys through a self-hosted Headscale server, traffic goes over a direct WireGuard link, and the NAS acts as a subnet router so the phone reaches other devices on the home LAN.",
    },
}


class Sheet:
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

    def path(self, d, cls="ln", step=0.06, dur=None):
        delay = self.tick(step)
        style = f"--d:{delay:.2f}s" + (f";--t:{dur:.2f}s" if dur else "")
        pl = ' pathLength="1"' if {"ln", "pulse"} & set(cls.split()) else ""
        self.out.append(f'<path class="{cls}"{pl} style="{style}" d="{d}"/>')

    def poly(self, pts, close=False, **kw):
        d = "M" + " L".join(self.fmt(self.p(*q)) for q in pts) + (" Z" if close else "")
        self.path(d, **kw)

    def text(self, x, y, s, cls="lbl", anchor="start", step=0.0):
        delay = self.tick(step)
        self.out.append(f'<text class="{cls} fade" style="--d:{delay:.2f}s" x="{x:.1f}" y="{y:.1f}" text-anchor="{anchor}">{e(s)}</text>')

    def raw(self, s):
        self.out.append(s)

    def box(self, x, y, w, d, h, face_lines=None):
        X, Y = x + w, y + d
        self.poly([(x, y, 0), (X, y, 0)], cls="hid fade", step=0)
        self.poly([(x, y, 0), (x, Y, 0)], cls="hid fade", step=0)
        self.poly([(x, y, 0), (x, y, h)], cls="hid fade", step=0)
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
        top = (f"M{ct[0]-rx:.1f} {ct[1]:.1f} A{rx:.1f} {ry:.1f} 0 1 0 {ct[0]+rx:.1f} {ct[1]:.1f} "
               f"A{rx:.1f} {ry:.1f} 0 1 0 {ct[0]-rx:.1f} {ct[1]:.1f}")
        self.path(top, cls="face top fade", step=0)
        self.path(f"M{c0[0]-rx:.1f} {c0[1]:.1f} L{ct[0]-rx:.1f} {ct[1]:.1f}", step=0.0)
        self.path(f"M{c0[0]+rx:.1f} {c0[1]:.1f} L{ct[0]+rx:.1f} {ct[1]:.1f}", step=0.08)
        self.path(f"M{c0[0]-rx:.1f} {c0[1]:.1f} A{rx:.1f} {ry:.1f} 0 0 0 {c0[0]+rx:.1f} {c0[1]:.1f}", step=0.08)
        for i in range(1, rings + 1):
            cz = self.p(cx, cy, h * i / (rings + 1))
            self.path(f"M{cz[0]-rx:.1f} {cz[1]:.1f} A{rx:.1f} {ry:.1f} 0 0 0 {cz[0]+rx:.1f} {cz[1]:.1f}", cls="ln thin", step=0.05)
        self.path(top, step=0.14)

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
        return (f'<svg class="{cls}" viewBox="{vb}" role="img" aria-label="{e(label)}" '
                f'xmlns="http://www.w3.org/2000/svg">' + "".join(self.out) + "</svg>")


def hero(t):
    s = Sheet(ox=262, oy=118, u=33)
    g = []
    for i in range(-1, 17):
        g.append(f"M{s.fmt(s.p(i, -1.2))} L{s.fmt(s.p(i, 8))}")
    for j in range(-1, 9):
        g.append(f"M{s.fmt(s.p(-1, j))} L{s.fmt(s.p(16, j))}")
    s.raw(f'<path class="grid fade" style="--d:0s" d="{" ".join(g)}"/>')
    s.t = 0.25
    bpts = [(3.5, -0.7), (12.2, -0.7), (12.2, 7.3), (3.5, 7.3)]
    s.raw('<path class="bound fade" style="--d:2.6s" d="M' + " L".join(s.fmt(s.p(x, y)) for x, y in bpts) + ' Z"/>')
    s.box(0, 0.9, 2.6, 0.35, 2.0, face_lines=[
        [(0, 1.25, 1.62), (2.6, 1.25, 1.62)], [(0.25, 1.25, 1.25), (1.7, 1.25, 1.25)],
        [(0.25, 1.25, 0.95), (2.2, 1.25, 0.95)], [(0.25, 1.25, 0.65), (1.3, 1.25, 0.65)]])
    s.arrow([(2.75, 1.1), (4.1, 1.1)], z=0.9)
    s.box(4.2, 0, 2.2, 2.2, 2.8, face_lines=[[(4.2, 2.2, z), (6.4, 2.2, z)] for z in (0.7, 1.4, 2.1)]
          + [[(6.4, 0, z), (6.4, 2.2, z)] for z in (0.7, 1.4, 2.1)])
    s.arrow([(6.55, 1.1), (8.3, 1.1)], z=0.45)
    s.box(8.4, 0.6, 3.4, 1.0, 0.9, face_lines=[[(8.4 + k * 0.68, 1.6, 0), (8.4 + k * 0.68, 1.6, 0.9)] for k in range(1, 5)])
    s.arrow([(10.1, 1.75), (10.1, 4.3)])
    s.box(9.0, 4.4, 2.0, 2.0, 1.6, face_lines=[[(9.0, 6.4, 0.8), (11.0, 6.4, 0.8)], [(11.0, 4.4, 0.8), (11.0, 6.4, 0.8)]])
    s.arrow([(8.9, 5.4), (6.6, 5.4)])
    s.arrow([(5.3, 2.35), (5.3, 4.35)])
    s.cylinder(5.3, 5.6, 1.05, 1.9)
    s.arrow([(11.15, 5.0), (14.2, 5.0), (14.2, 2.0)], cls="ln flow ext")
    ext = [(13.3, 0.5, 0), (15.1, 0.5, 0), (15.1, 1.9, 0), (13.3, 1.9, 0)]
    s.box(13.3, 0.5, 1.8, 1.4, 1.2)
    s.raw(f'<path class="fakebox fade" style="--d:{s.t:.2f}s" d="M' + " L".join(s.fmt(s.p(*q)) for q in ext) + ' Z"/>')
    s.t += 0.1
    s.leader(s.p(1.3, 1.25, 2.0), (s.p(1.3, 1.25, 2.0)[0] - 40, 40), t["browser"], "end", t["browser_s"])
    s.leader(s.p(5.3, 0, 2.8), (s.p(5.3, 0, 2.8)[0] + 26, 30), t["api"], "start", t["api_s"])
    s.leader(s.p(10.1, 0.6, 0.9), (s.p(10.1, 0.6, 0.9)[0] + 40, 96), t["queue"], "start", t["queue_s"])
    s.leader(s.p(5.3, 5.6, 0.9), (s.p(5.3, 5.6, 0.9)[0] - 112, 396), t["db"], "end", t["db_s"])
    s.leader(s.p(10.0, 6.4, 1.6), (s.p(10.0, 6.4, 1.6)[0] + 50, 410), t["worker"], "start")
    s.leader(s.p(14.2, 1.9, 1.2), (s.p(14.2, 1.9, 1.2)[0] + 22, 196), t["pay"], "start", t["pay_s"])
    bl = s.p(6.6, 7.3)
    s.raw(f'<text class="lbl bound-lbl fade" style="--d:2.8s" transform="translate({bl[0]+8:.1f} {bl[1]+16:.1f}) rotate(30)">{e(t["bound"])}</text>')
    return s.svg("0 0 760 470", t["hero_alt"])


def pyramid(t):
    s = Sheet(ox=140, oy=222, u=1)
    B, H = 112.0, 172.0
    ap = (0.0, 0.0, H)

    def a(z):
        return B / 2 * (1 - z / H)

    s.poly([(-a(0), -a(0), 0), (a(0), -a(0), 0)], cls="hid fade", step=0)
    s.poly([(-a(0), -a(0), 0), (-a(0), a(0), 0)], cls="hid fade", step=0)
    s.poly([(-a(0), -a(0), 0), ap], cls="hid fade", step=0)
    s.poly([(a(0), -a(0), 0), (a(0), a(0), 0), (-a(0), a(0), 0)], step=0.2)
    for k in [(1, -1), (1, 1), (-1, 1)]:
        s.poly([(k[0] * a(0), k[1] * a(0), 0), ap], step=0.12)
    for z in (H * 0.36, H * 0.68):
        q = a(z)
        s.poly([(q, -q, z), (q, q, z), (-q, q, z)], step=0.15)
    for z, k in [(H * 0.16, "unit"), (H * 0.52, "feat"), (H * 0.82, "e2e")]:
        pt = s.p(a(z), 0, z)
        s.leader(pt, (pt[0] + 84, pt[1] - 18), t[k], "start", t[k + "_s"])
    return s.svg("0 0 400 300", t["pyr_alt"], cls="draw detail")


def ledger(t):
    s = Sheet(0, 0, 1)
    px, x0 = 3.4, 40
    rows = [(x0, x0 + 90 * px, 48, "bill"), (x0, x0 + 36 * px, 118, "log"), (x0 + 36 * px, x0 + 48 * px, 118, "more")]
    s.path(f"M{x0} 20 L{x0} 210", cls="ln thin", step=0.1)
    for a, b, y, k in rows:
        s.path(f"M{b:.1f} {y-20} L{b:.1f} {y+14}", cls="ln thin", step=0.04)
        s.path(f"M{a:.1f} {y} L{b:.1f} {y}", cls="ln", step=0.18, dur=0.7)
        for xx in (a, b):
            s.path(f"M{xx-5:.1f} {y+5} L{xx+5:.1f} {y-5}", cls="ln tickmark", step=0.02)
        mid = (a + b) / 2
        if b - a > 80:
            s.text(mid, y - 8, t[k], cls="lbl dim", anchor="middle")
            s.text(mid, y + 22, t[k + "_s"], cls="lbl sub", anchor="middle")
        else:
            s.text(b + 12, y + 4, t[k], cls="lbl dim")
            s.text(b + 12, y + 22, t[k + "_s"], cls="lbl sub")
    yb = 190
    for k in range(0, 91, 10):
        h = 8 if k % 30 == 0 else 4
        s.path(f"M{x0 + k*px:.1f} {yb} L{x0 + k*px:.1f} {yb-h}", cls="ln thin", step=0.01)
    s.path(f"M{x0} {yb} L{x0 + 90*px:.1f} {yb}", cls="ln thin", step=0.05)
    s.text(x0, yb + 20, t["scale"], cls="lbl sub")
    return s.svg("0 0 400 230", t["led_alt"], cls="draw detail")


def network(t):
    s = Sheet(0, 0, 1)

    def rect(x, y, w, h, step=0.1):
        s.path(f"M{x} {y} L{x+w} {y} L{x+w} {y+h} L{x} {y+h} Z", step=step)

    rect(130, 18, 110, 46)
    s.text(185, 46, "Headscale", cls="lbl", anchor="middle")
    s.text(185, 82, t["hs_s"], cls="lbl sub", anchor="middle")
    s.path("M30 124 L70 124 L70 192 L30 192 Z", step=0.1)
    s.path("M44 184 L56 184", cls="ln thin", step=0.03)
    s.text(50, 214, "iPhone", cls="lbl", anchor="middle")
    rect(236, 124, 84, 64)
    for y in (144, 162):
        s.path(f"M246 {y} L310 {y}", cls="ln thin", step=0.03)
    s.text(278, 210, t["nas"], cls="lbl", anchor="middle")
    s.text(278, 228, t["nas_s"], cls="lbl sub", anchor="middle")
    s.path("M70 136 L150 64", cls="ln thin", step=0.12)
    s.path("M220 64 L262 124", cls="ln thin", step=0.12)
    s.text(84, 92, t["keys"], cls="lbl sub", anchor="middle")
    s.path("M70 166 L236 166", cls="ln", step=0.2, dur=0.8)
    s.path("M70 166 L236 166", cls="pulse", step=0)
    s.text(153, 158, t["wg"], cls="lbl dim", anchor="middle")
    s.path("M320 156 L346 156 L346 268", cls="ln", step=0.1)
    for i, name in enumerate(t["lan"]):
        y = 186 + i * 30
        s.path(f"M346 {y} L360 {y}", cls="ln thin", step=0.03)
        s.text(366, y + 4, name, cls="lbl sub")
    s.text(352, 286, t["lan_t"], cls="lbl sub", anchor="middle")
    return s.svg("0 0 440 300", t["net_alt"], cls="draw detail")


DRAWINGS = {"hero": hero, "ai-testing": pyramid, "claude-code-measured": ledger, "self-hosted-network": network}

if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for name, fn in DRAWINGS.items():
        body = (
            "{{- /* Generated by themes/blueprint/scripts/gen-drawings.py. Do not edit. */ -}}\n"
            '{{- if eq site.Language.Lang "en" }}\n' + fn(T["en"]) + "\n{{- else }}\n" + fn(T["zh"]) + "\n{{- end }}\n"
        )
        (OUT / f"draw-{name}.html").write_text(body)
        print("wrote", OUT / f"draw-{name}.html")
