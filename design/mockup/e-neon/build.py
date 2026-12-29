#!/usr/bin/env python3
"""Build index.html + post.html for mockup E (台灣霓虹招牌).

Reads ../shared/{data.json,projects.json,article.html}; everything is inlined so
both pages are complete documents (no runtime fetch; needed for cross-document
View Transitions). Run: python3 build.py
"""
import html
import json
import re
import struct
from pathlib import Path

HERE = Path(__file__).resolve().parent
SHARED = HERE.parent / "shared"
SITE = "https://recca0120.github.io"

data = json.loads((SHARED / "data.json").read_text())
projects = json.loads((SHARED / "projects.json").read_text())
posts = {p["slug"]: p for p in data["posts"]}
MORPH = "ai-refactor-table-per-type"
e = html.escape

CAT_ZH = {
    "PHP": "PHP", "Testing": "測試", "Laravel": "Laravel", "DevOps": "維運",
    "Frontend": "前端", "Database": "資料庫", "AI": "AI", "Tools": "工具",
    "Python": "Python", "DevTools": "開發工具", "macOS": "macOS", "Windows": "Windows",
}
# each category gets a tube colour; the page never relies on colour alone
CAT_TONE = {
    "PHP": "jade", "Testing": "red", "Laravel": "cyan", "DevOps": "amber",
    "Frontend": "pink", "Database": "cyan", "AI": "amber", "Tools": "jade",
    "Python": "amber", "DevTools": "pink", "macOS": "cyan", "Windows": "red",
}


def jpeg_size(path):
    b = path.read_bytes()
    i = 2
    while i < len(b):
        if b[i] != 0xFF:
            i += 1
            continue
        marker = b[i + 1]
        if marker in (0xC0, 0xC1, 0xC2):
            h, w = struct.unpack(">HH", b[i + 5:i + 9])
            return w, h
        seg = struct.unpack(">H", b[i + 2:i + 4])[0]
        i += 2 + seg
    return 1024, 576


def cover(slug):
    return f"../shared/covers/{slug}.jpg"


def cover_img(slug, alt, cls="", lazy=True, extra=""):
    w, h = jpeg_size(SHARED / "covers" / f"{slug}.jpg")
    load = ' loading="lazy" decoding="async"' if lazy else ' fetchpriority="high"'
    c = f' class="{cls}"' if cls else ""
    return f'<img{c} src="{cover(slug)}" alt="{e(alt)}" width="{w}" height="{h}"{load}{extra}>'


def zh_date(d):
    y, m, dd = d.split("-")
    return f"{y} 年 {int(m)} 月 {int(dd)} 日"


def short_date(d):
    y, m, dd = d.split("-")
    return f"{y}.{m}.{dd}"


def post_url(p):
    y, m, d = p["date"].split("-")
    return f"{SITE}/{y}/{m}/{d}/{p['slug']}/"


def cat_url(c):
    return f"{SITE}/categories/{c.lower()}/"


def ldjson(obj):
    return '<script type="application/ld+json">' + json.dumps(obj, ensure_ascii=False, separators=(",", ":")) + "</script>"


# ------------------------------------------------------------------ head
def head(title, desc, canonical, en, og_type, og_image, extra_meta="", ld=""):
    return f"""<script src="../shared/motion-override.js"></script>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{e(title)}</title>
<meta name="description" content="{e(desc)}">
<link rel="canonical" href="{canonical}">
<link rel="alternate" hreflang="zh-Hant-TW" href="{canonical}">
<link rel="alternate" hreflang="en" href="{en}">
<link rel="alternate" hreflang="x-default" href="{canonical}">
<link rel="alternate" type="application/rss+xml" title="recca0120 技術筆記 RSS" href="{SITE}/index.xml">
<meta name="theme-color" content="#0a0f16">
<meta name="color-scheme" content="dark">
<meta name="author" content="recca0120">
<meta property="og:site_name" content="recca0120 技術筆記">
<meta property="og:type" content="{og_type}">
<meta property="og:title" content="{e(title)}">
<meta property="og:description" content="{e(desc)}">
<meta property="og:url" content="{canonical}">
<meta property="og:image" content="{og_image}">
<meta property="og:image:width" content="1024">
<meta property="og:image:height" content="576">
<meta property="og:locale" content="zh_TW">
<meta property="og:locale:alternate" content="en_US">
{extra_meta}<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{e(title)}">
<meta name="twitter:description" content="{e(desc)}">
<meta name="twitter:image" content="{og_image}">
<link rel="icon" href="../shared/avatar.png" type="image/png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Huninn&family=JetBrains+Mono:wght@400;500&family=Noto+Sans+TC:wght@400;500;700&display=swap">
<link rel="stylesheet" href="css/chroma.css">
<link rel="stylesheet" href="css/site.css">
<script src="js/vt.js"></script>
{ld}"""


def nav(current):
    def a(href, label, key):
        cur = ' aria-current="page"' if key == current else ""
        return f'<li><a href="{href}"{cur}>{label}</a></li>'

    return f"""<a class="skip" href="#main">跳到主要內容</a>
<header class="topbar">
  <div class="topbar-in">
    <a class="brand" href="index.html" aria-label="recca0120 技術筆記 首頁">
      <span class="brand-tube" aria-hidden="true">recca0120</span><span class="brand-zh">技術筆記</span>
    </a>
    <nav aria-label="主選單">
      <ul>
        {a("index.html#latest", "文章", "posts")}
        {a("index.html#alley", "分類", "cats")}
        {a("index.html#oss", "開源", "oss")}
        {a(SITE + "/search/", "搜尋", "search")}
        <li><a href="{SITE}/en/" hreflang="en" lang="en">EN</a></li>
      </ul>
    </nav>
  </div>
</header>"""


FOOTER = f"""<footer class="site-foot">
  <div class="foot-in">
    <div class="closed-sign" aria-hidden="true"><span>本</span><span>日</span><span>打</span><span>烊</span></div>
    <div class="foot-text">
      <p class="foot-line">雨停之前，燈都會亮著。明天再來看新文章。</p>
      <ul class="foot-links">
        <li><a href="{SITE}/index.xml">RSS 訂閱</a></li>
        <li><a href="https://github.com/recca0120" rel="me">GitHub</a></li>
        <li><a href="https://www.threads.com/@tsairecca" rel="me">Threads</a></li>
        <li><a href="{SITE}/en/" hreflang="en" lang="en">English</a></li>
      </ul>
      <p class="foot-copy"><small>© 2017–2026 recca0120。文章以 CC BY-NC-SA 4.0 授權。</small></p>
    </div>
  </div>
</footer>"""


# ------------------------------------------------------------------ home
def hero():
    # signs along the street. data-color drives glow + canvas reflection colour.
    side = [
        ("box red", "測試", "ATDD", "Testing", "#ff3b5c", "#fff2dc", "1"),
        ("neon cyan buzz", "Laravel", "", "Laravel", "#33dde6", "", "2"),
        ("box amber", "維運", "Docker", "DevOps", "#ffae34", "#ffc35c", "3"),
        ("neon jade", "AI工具", "", "AI", "#43e39d", "", "4"),
    ]
    signs = []
    for cls, text, sub, cat, col, face, pos in side:
        chars = "".join(f"<span>{e(ch)}</span>" for ch in text)
        sub_html = f'<span class="sign-sub" aria-hidden="true">{e(sub)}</span>' if sub else ""
        face_attr = f' data-face="{face}"' if face else ""
        label = f"{CAT_ZH.get(cat, cat)} 分類" if cat != "AI" else "AI 分類"
        signs.append(
            f'<a class="sign sign--{cls.split()[0]} tone-{cls.split()[1]}{" is-buzz" if "buzz" in cls else ""} s{pos}" '
            f'href="{cat_url(cat)}" aria-label="{e(label)}" data-sign data-color="{col}"{face_attr}>'
            f'<span class="sign-v" aria-hidden="true">{chars}</span>{sub_html}</a>'
        )
    lines = [
        "今晚現做：303 個 expect 一個沒改，整包搬進 LSP",
        "CI 從 9 分鐘跑到停不下來，翻 commit 找原因",
        "Claude Code 三個月帳單對完，網路上的省錢偏方大多沒效",
        "一個通路一張表？AI 會照抄，連測試一起抄",
        "外面連回家裡的 Mac：群暉跑 Tailscale 當跳板",
    ]
    return f"""<section class="hero" aria-labelledby="hero-title" data-street="hero">
  <div class="hero-sky" aria-hidden="true">
    <div class="bldg b1"></div><div class="bldg b2"></div><div class="bldg b3"></div><div class="bldg b4"></div>
  </div>
  <div class="hero-ground" aria-hidden="true"></div>
  <div class="hero-signs">
    <h1 id="hero-title" class="sign sign--main tone-red" data-sign data-color="#ff3b5c">
      <span class="sign-plate">recca0120</span>
      <span class="sign-v"><span>技</span><span>術</span><span>筆</span><span>記</span></span>
    </h1>
    {"".join(signs)}
  </div>
  <canvas class="street" aria-hidden="true"></canvas>
  <div class="hero-copy">
    <p class="hero-lede">台灣後端工程師的技術筆記。寫 Laravel 和 PHP，寫測試怎麼替重構開路，也記錄 Claude Code 這些 AI 工具實際用起來花多少錢、在哪裡出錯。</p>
    <div class="ticker" data-lines='{e(json.dumps(lines, ensure_ascii=False))}'>
      <span class="ticker-dot" aria-hidden="true"></span>
      <p class="ticker-text"><span class="ticker-live" aria-hidden="true">{e(lines[0])}</span><span class="sr-only">{e(lines[0])}</span></p>
    </div>
    <p class="hero-cta"><a class="btn-tube" href="#latest">看最新文章</a><a class="btn-plain" href="#series">先逛專題連載</a></p>
  </div>
</section>"""


def stats_board():
    cats = data["categories"]
    tags = data["topTags"][:8]
    oss_stars = sum(p["stars"] for p in projects)
    rows = [
        ("開店", f"{data['firstYear']} 年"),
        ("文章", f"{data['total']} 篇"),
        ("分類", f"{len(cats)} 種"),
        ("開源專案", f"{len(projects)} 個"),
        ("GitHub 星星", f"{oss_stars:,} 顆"),
        ("語言", "中文、English"),
    ]
    info = "".join(f"<div><dt>{e(k)}</dt><dd>{e(v)}</dd></div>" for k, v in rows)
    menu = "".join(f"<li><span>{e(t)}</span><span>{n} 篇</span></li>" for t, n in tags)
    return f"""<section class="board-wrap" aria-labelledby="board-title">
  <div class="board">
    <div class="board-screws" aria-hidden="true"></div>
    <div class="board-col">
      <h2 id="board-title" class="board-h">營業資訊</h2>
      <p class="board-note">營業自 {data['firstYear']} 年，{data['lastYear']} 年仍在營業。</p>
      <dl class="board-info">{info}</dl>
    </div>
    <div class="board-col">
      <h3 class="board-h board-h--menu">本店常備</h3>
      <p class="board-note">最常寫的標籤，後面是篇數。</p>
      <ul class="board-menu">{menu}</ul>
    </div>
  </div>
</section>"""


def morph_attrs(slug):
    return f' data-morph="{slug}"' if slug == MORPH else ""


SERIES = [
    ("AI 時代的測試", "red", "AI 寫的程式和測試，綠燈之後還要看什麼。",
     ["ai-written-tests-ci-cost", "ai-refactor-table-per-type", "claude-code-refactor-vscode-extension-lsp", "decorator-pattern-cache"]),
    ("Claude Code 實測", "cyan", "拿自己的日誌和帳單當資料集，驗證那些流傳的說法。",
     ["claude-code-model-cost-efficiency", "claude-code-cache-ttl-17-days", "claude-code-3-month-billing-postmortem", "claude-code-model-picker-config"]),
    ("自架網路", "amber", "不開 port，從外面連回家裡的機器。",
     ["headscale-self-hosted-tailscale", "synology-tailscale-docker-subnet-router"]),
]


def series():
    shops = []
    for i, (name, tone, blurb, slugs) in enumerate(SERIES):
        lead = posts[slugs[0]]
        items = []
        for s in slugs:
            p = posts[s]
            items.append(
                f'<li><a class="shop-item" href="post.html" data-card="series-{s}"{morph_attrs(s)}>'
                f'<span class="shop-title" data-vt="title">{e(p["title"])}</span>'
                f'<time datetime="{p["date"]}">{short_date(p["date"])}</time></a></li>'
            )
        shops.append(f"""<article class="shop tone-{tone}" aria-labelledby="series-{i}">
    <header class="shop-fascia"><h3 id="series-{i}" class="neon-text">{e(name)}</h3><span class="shop-count">{len(slugs)} 篇</span></header>
    <div class="shop-window">
      {cover_img(lead["slug"], "", "shop-cover")}
      <p class="shop-blurb">{e(blurb)}</p>
    </div>
    <ol class="shop-list">{"".join(items)}</ol>
  </article>""")
    return f"""<section class="sec" id="series" aria-labelledby="series-title">
  <div class="sec-head">
    <h2 id="series-title" class="sec-h tone-pink">專題連載</h2>
    <p class="sec-sub">同一條街上的三間店，各自賣一個主題，照順序讀最順。</p>
  </div>
  <div class="shops">{"".join(shops)}</div>
</section>"""


def alley():
    signs = []
    mx = max(n for _, n in data["categories"])
    for i, (c, n) in enumerate(data["categories"]):
        zh = CAT_ZH.get(c, c)
        chars = "".join(f"<span>{e(ch)}</span>" for ch in zh)
        kind = "box" if i % 3 == 1 else "neon"
        tone = CAT_TONE.get(c, "cyan")
        latin = " is-latin" if re.match(r"^[A-Za-z]+$", zh) else ""
        # hang lower when there are fewer posts: busier shops get the higher spots
        drop = round((1 - n / mx) * 3.2, 2)
        signs.append(
            f'<li style="--drop:{drop}rem"><a class="alley-sign sign--{kind} tone-{tone}{latin}" href="{cat_url(c)}">'
            f'<span class="sign-v">{chars}</span><span class="alley-n">{n}<small> 篇</small></span></a></li>'
        )
    return f"""<section class="sec sec--alley" id="alley" aria-labelledby="alley-title">
  <div class="sec-head">
    <h2 id="alley-title" class="sec-h tone-cyan">巷子裡的分類</h2>
    <p class="sec-sub">招牌掛得越高，那一類寫得越多。</p>
  </div>
  <div class="alley-wire" aria-hidden="true"></div>
  <ul class="alley" role="list">{"".join(signs)}</ul>
</section>"""


def latest():
    cards = []
    for i, p in enumerate(data["posts"][:11]):
        cat = p["categories"][0]
        tone = CAT_TONE.get(cat, "cyan")
        cats = "".join(f'<li>{e(CAT_ZH.get(c, c))}</li>' for c in p["categories"])
        big = " is-big" if i == 0 else ""
        cards.append(f"""<li class="front tone-{tone}{big}">
  <a href="post.html" data-card="latest-{p['slug']}"{morph_attrs(p['slug'])}>
    <span class="front-window">{cover_img(p['slug'], '', 'front-cover', lazy=True, extra=' data-vt="cover"')}</span>
    <span class="front-fascia">
      <time datetime="{p['date']}">{zh_date(p['date'])}</time>
      <span class="front-title" data-vt="title">{e(p['title'])}</span>
      <span class="front-desc">{e(p['description'])}</span>
      <ul class="front-cats" aria-label="分類">{cats}</ul>
    </span>
  </a>
</li>""")
    more = []
    for p in data["posts"][11:]:
        more.append(f'<li><a href="post.html"><time datetime="{p["date"]}">{short_date(p["date"])}</time><span>{e(p["title"])}</span></a></li>')
    return f"""<section class="sec" id="latest" aria-labelledby="latest-title">
  <div class="sec-head">
    <h2 id="latest-title" class="sec-h tone-amber">最新上架</h2>
    <p class="sec-sub">最近寫的十一篇，櫥窗裡是文章封面。</p>
  </div>
  <ul class="fronts" role="list">{"".join(cards)}</ul>
  <h3 class="more-h">再往前走</h3>
  <ul class="more" role="list">{"".join(more)}</ul>
  <p class="more-all"><a class="btn-plain" href="{SITE}/archives/">全部 {data['total']} 篇文章，依年份排好</a></p>
</section>"""


def oss():
    rows = []
    for p in projects:
        rows.append(f"""<li class="plate">
  <a href="{e(p['url'])}">
    <span class="plate-name">{e(p['name'])}</span>
    <span class="plate-desc">{e(p['description'] or '')}</span>
    <span class="plate-meta"><span class="plate-lang">{e(p['lang'] or '')}</span><span class="plate-stars"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M8 1.2l2 4.2 4.6.6-3.4 3.2.9 4.6L8 11.5l-4.1 2.3.9-4.6L1.4 6l4.6-.6z"/></svg><span class="sr-only">星星數</span>{p['stars']:,}</span></span>
  </a>
</li>""")
    return f"""<section class="sec" id="oss" aria-labelledby="oss-title">
  <div class="sec-head">
    <h2 id="oss-title" class="sec-h tone-jade">開源專案</h2>
    <p class="sec-sub">像大樓門口的住戶牌：每塊壓克力後面都有人在用。依 GitHub 星星數排序。</p>
  </div>
  <ul class="directory" role="list">{"".join(rows)}</ul>
</section>"""


def build_home():
    title = "recca0120 技術筆記｜Laravel、PHP 測試與 AI 開發工具實戰"
    desc = (f"台灣後端工程師 recca0120 的技術部落格，{data['firstYear']} 年起累積 {data['total']} 篇文章："
            "Laravel、PHPUnit 與 Pest 測試、ATDD、test doubles、DevOps，以及 Claude Code 等 AI 工具的實測紀錄。")
    latest_p = data["posts"][0]
    og_img = post_url(latest_p) + "featured.jpg"
    ld = ldjson({
        "@context": "https://schema.org",
        "@graph": [
            {
                "@type": "WebSite", "@id": f"{SITE}/#website", "url": f"{SITE}/",
                "name": "recca0120 技術筆記", "description": desc, "inLanguage": "zh-Hant-TW",
                "publisher": {"@id": f"{SITE}/#person"},
                "potentialAction": {
                    "@type": "SearchAction",
                    "target": {"@type": "EntryPoint", "urlTemplate": f"{SITE}/search/?keyword={{search_term_string}}"},
                    "query-input": "required name=search_term_string",
                },
            },
            {
                "@type": "Person", "@id": f"{SITE}/#person", "name": "recca0120", "url": f"{SITE}/",
                "image": f"{SITE}/img/avatar.png", "jobTitle": "後端工程師",
                "knowsAbout": ["Laravel", "PHP", "PHPUnit", "Pest", "ATDD", "DevOps", "Claude Code"],
                "sameAs": ["https://github.com/recca0120", "https://www.threads.com/@tsairecca"],
            },
        ],
    })
    page = f"""<!DOCTYPE html>
<html lang="zh-Hant-TW" class="page-home">
<head>
{head(title, desc, SITE + "/", SITE + "/en/", "website", og_img, ld=ld)}
</head>
<body>
{nav("home")}
<main id="main" tabindex="-1">
{hero()}
{stats_board()}
{series()}
{alley()}
{latest()}
{oss()}
</main>
{FOOTER}
<script src="js/street.js" defer></script>
<script src="js/home.js" defer></script>
</body>
</html>
"""
    (HERE / "index.html").write_text(page)


# ------------------------------------------------------------------ post
def clean_article(src):
    def fix(m):
        lvl, text, hid = m.group(1), m.group(2).strip(), m.group(3)
        return f'<h{lvl} id="{hid}">{text}</h{lvl}>'

    src = re.sub(r'<h([2-4]) class="relative group">(.*?)\s*<div id="([^"]+)" class="anchor"></div>.*?</h\1>', fix, src, flags=re.S)
    # every exported code block closes one extra </div>
    src = re.sub(r'</table>\s*</div>\s*</div></div>', '</table></div></div>', src)

    def code(m):
        block = m.group(0)
        lm = re.search(r'data-lang="(\w+)"', block)
        lang = lm.group(1) if lm else "text"
        label = f'<span class="code-lang" aria-hidden="true">{lang}</span>'
        return block.replace('<div class="highlight">', f'<div class="highlight">{label}<div class="code-scroll" tabindex="0" role="region" aria-label="{lang} 程式碼">', 1)

    src = re.sub(r'<div class="highlight">.*?</table>', code, src, flags=re.S)
    src = src.replace('</table></div></div>', '</table></div></div></div>')
    src = re.sub(r'(?<!lntable">)<table>(.*?)</table>',
                 r'<div class="table-wrap" tabindex="0" role="region" aria-label="比較表"><table>\1</table></div>', src, flags=re.S)
    src = src.replace(' data-new-tab-note="在新分頁中開啟"', "")
    src = src.replace("http://localhost:1314", SITE)
    return src


def toc_from(src):
    heads = re.findall(r'<h([23]) id="([^"]+)">(.*?)</h\1>', src)
    out, open_sub = ["<ol>"], False
    for i, (lvl, hid, text) in enumerate(heads):
        if lvl == "2":
            if open_sub:
                out.append("</ol></li>")
                open_sub = False
            elif i:
                out.append("</li>")
            out.append(f'<li><a href="#{hid}">{text}</a>')
        else:
            if not open_sub:
                out.append("<ol>")
                open_sub = True
            out.append(f'<li><a href="#{hid}">{text}</a></li>')
    out.append("</ol></li>" if open_sub else "</li>")
    out.append("</ol>")
    return "".join(out)


def build_post():
    p = posts[MORPH]
    body = clean_article((SHARED / "article.html").read_text())
    toc = toc_from(body)
    text = re.sub(r"<[^>]+>", "", body)
    cjk = len(re.findall(r"[\u4e00-\u9fff]", text))
    words = len(re.findall(r"[A-Za-z0-9_]+", text))
    minutes = max(1, round(cjk / 450 + words / 220))
    url = post_url(p)
    en = url.replace(SITE, SITE + "/en")
    og_img = url + "featured.jpg"
    title = f"{p['title']}｜recca0120 技術筆記"
    cat = p["categories"][0]
    pub = p["date"] + "T09:00:00+08:00"
    extra = (f'<meta property="article:published_time" content="{pub}">\n'
             f'<meta property="article:modified_time" content="{pub}">\n'
             f'<meta property="article:author" content="https://github.com/recca0120">\n'
             f'<meta property="article:section" content="{e(cat)}">\n'
             + "".join(f'<meta property="article:tag" content="{e(t)}">\n' for t in p["tags"]))
    ld = ldjson({
        "@context": "https://schema.org",
        "@graph": [
            {
                "@type": "BlogPosting", "@id": url + "#post", "headline": p["title"], "description": p["description"],
                "image": {"@type": "ImageObject", "url": og_img, "width": 1024, "height": 576},
                "datePublished": pub, "dateModified": pub, "inLanguage": "zh-Hant-TW",
                "author": {"@type": "Person", "name": "recca0120", "url": f"{SITE}/",
                           "sameAs": ["https://github.com/recca0120", "https://www.threads.com/@tsairecca"]},
                "publisher": {"@type": "Person", "name": "recca0120", "url": f"{SITE}/",
                              "logo": {"@type": "ImageObject", "url": f"{SITE}/img/avatar.png"}},
                "mainEntityOfPage": {"@type": "WebPage", "@id": url},
                "keywords": p["tags"], "articleSection": p["categories"], "wordCount": cjk + words,
            },
            {
                "@type": "BreadcrumbList",
                "itemListElement": [
                    {"@type": "ListItem", "position": 1, "name": "首頁", "item": f"{SITE}/"},
                    {"@type": "ListItem", "position": 2, "name": CAT_ZH[cat], "item": cat_url(cat)},
                    {"@type": "ListItem", "position": 3, "name": p["title"], "item": url},
                ],
            },
        ],
    })
    cats = "".join(f'<li><a class="chip tone-{CAT_TONE.get(c, "cyan")}" href="{cat_url(c)}">{e(CAT_ZH.get(c, c))}</a></li>' for c in p["categories"])
    tags = "".join(f'<li><a href="{SITE}/tags/{e(t.lower().replace(" ", "-"))}/">#{e(t)}</a></li>' for t in p["tags"])
    prev_p, next_p = posts["ai-written-tests-ci-cost"], posts["claude-code-refactor-vscode-extension-lsp"]
    page = f"""<!DOCTYPE html>
<html lang="zh-Hant-TW" class="page-post">
<head>
{head(title, p['description'], url, en, "article", og_img, extra, ld)}
</head>
<body>
{nav("posts")}
<div class="progress" aria-hidden="true"><span class="progress-fill"></span></div>
<main id="main" tabindex="-1">
  <div class="post-street" data-street="header" aria-hidden="true"><canvas class="street"></canvas></div>
  <div class="post-group">
    <article class="post" aria-labelledby="post-title">
      <header class="post-head">
        <nav class="crumbs" aria-label="麵包屑">
          <ol><li><a href="index.html">首頁</a></li><li><a href="{cat_url(cat)}">{CAT_ZH[cat]}</a></li><li aria-current="page">本文</li></ol>
        </nav>
        <figure class="post-cover">{cover_img(MORPH, "封面：舊系統每個通路一張表，重構後收斂成單一資料模型", "", lazy=False)}</figure>
        <h1 id="post-title" class="post-title">{e(p['title'])}</h1>
        <p class="post-dek">{e(p['description'])}</p>
        <div class="post-meta">
          <p><time datetime="{pub}">{zh_date(p['date'])}</time>，約 {minutes} 分鐘讀完</p>
          <ul class="chips" aria-label="分類">{cats}</ul>
        </div>
      </header>
      <details class="toc-inline">
        <summary>目錄</summary>
        <nav aria-label="文章目錄（摺疊）">{toc}</nav>
      </details>
      <div class="prose" id="article">
{body}
      </div>
      <footer class="post-foot">
        <ul class="tags" aria-label="標籤">{tags}</ul>
        <section class="author" aria-label="作者">
          <img src="../shared/avatar.png" alt="recca0120 的頭像" width="72" height="72" loading="lazy" decoding="async">
          <div>
            <p class="author-name">recca0120</p>
            <p>台灣後端工程師，寫 Laravel、PHP 測試與 DevOps，也實測 AI 開發工具。開源專案放在 <a href="https://github.com/recca0120" rel="me">GitHub</a>，平常在 <a href="https://www.threads.com/@tsairecca" rel="me">Threads</a> 碎念。</p>
          </div>
        </section>
        <nav class="pager" aria-label="上一篇與下一篇">
          <a href="post.html" rel="prev"><span class="pager-k">上一篇</span><span class="pager-t">{e(prev_p['title'])}</span></a>
          <a href="post.html" rel="next"><span class="pager-k">下一篇</span><span class="pager-t">{e(next_p['title'])}</span></a>
        </nav>
      </footer>
    </article>
    <aside class="toc-side" aria-label="目錄">
      <div class="toc-box">
        <p class="toc-h">目錄</p>
        <nav aria-label="文章目錄">{toc}</nav>
        <a class="toc-top" href="#main">回到頂端</a>
      </div>
    </aside>
  </div>
</main>
{FOOTER}
<script src="js/street.js" defer></script>
<script src="js/post.js" defer></script>
</body>
</html>
"""
    (HERE / "post.html").write_text(page)


def build_chroma():
    dark = (SHARED / "chroma-dark.css").read_text()
    (HERE / "css" / "chroma.css").write_text("/* github-dark from ../shared/chroma-dark.css; backgrounds overridden in site.css */\n" + dark)


if __name__ == "__main__":
    (HERE / "css").mkdir(exist_ok=True)
    build_chroma()
    build_home()
    build_post()
    print("built index.html, post.html")
