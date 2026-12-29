#!/usr/bin/env python3
"""Build index.html + post.html for mockup F (Bauhaus physics playground) from ../shared data.

Run: python3 build.py   (no runtime fetch: everything, including the article body, is inlined)
"""
import html
import json
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent
SHARED = HERE.parent / "shared"
data = json.loads((SHARED / "data.json").read_text())
projects = json.loads((SHARED / "projects.json").read_text())
posts = {p["slug"]: p for p in data["posts"]}
MORPH = "ai-refactor-table-per-type"
SITE = "https://recca0120.github.io"
e = html.escape

# Posts per year, counted from the date: front matter of content/post/*/index.md (zh-TW) in the
# blog repo on 2026-12-26. data.json has only first/last year, so the bar needs this table.
PER_YEAR = {2017: 1, 2018: 0, 2019: 0, 2020: 15, 2021: 0, 2022: 13, 2023: 11, 2024: 3, 2025: 0, 2026: 83}
assert sum(PER_YEAR.values()) == data["total"]

# One colour + one shape per category, reused by the physics blocks, the treemap and the card markers.
CAT = {
    "PHP":      ("PHP",      "blue",   "rect"),
    "Testing":  ("測試",     "red",    "circle"),
    "Laravel":  ("Laravel",  "yellow", "rect"),
    "DevOps":   ("DevOps",   "ink",    "rect"),
    "Frontend": ("前端",     "paper",  "circle"),
    "Database": ("資料庫",   "blue",   "rect"),
    "AI":       ("AI",       "red",    "tri"),
    "Tools":    ("工具",     "yellow", "square"),
    "Python":   ("Python",   "paper",  "circle"),
    "DevTools": ("開發工具", "ink",    "square"),
    "macOS":    ("macOS",    "red",    "square"),
    "Windows":  ("Windows",  "blue",   "square"),
}


def slugify(c):
    return c.lower()


def cat_name(c):
    return CAT.get(c, (c,))[0]


SERIES = [
    {
        "id": "ai-testing", "name": "AI 時代的測試", "shape": "circle", "color": "red",
        "desc": "接手一個全由 AI 寫成的專案之後的紀錄：測試綁在哪一層，AI 改程式時才不必連測試一起改。",
        "slugs": ["ai-written-tests-ci-cost", "ai-refactor-table-per-type", "claude-code-refactor-vscode-extension-lsp", "decorator-pattern-cache"],
    },
    {
        "id": "claude-code", "name": "Claude Code 實測", "shape": "square", "color": "blue",
        "desc": "拿自己三個月的使用紀錄和帳單當資料，cache TTL、模型切換、網路上流傳的省錢說法，逐項驗證。",
        "slugs": ["claude-code-model-cost-efficiency", "claude-code-cache-ttl-17-days", "claude-code-3-month-billing-postmortem", "claude-code-model-picker-config"],
    },
    {
        "id": "homelab", "name": "自架網路", "shape": "tri", "color": "yellow",
        "desc": "不靠付費服務，用 Headscale 和群暉 NAS 從外面連回家裡的機器。",
        "slugs": ["headscale-self-hosted-tailscale", "synology-tailscale-docker-subnet-router"],
    },
]

TYPING = [
    "303 個 expect 一個都沒改，擴充套件拆成了 LSP。",
    "測試綁在入口上，換資料表時才不用重寫 80 支。",
    "Claude Code 三個月的帳單，我一筆一筆對過。",
    "用 Headscale 從外面連回家裡的 NAS，不付月費。",
]


def cover(slug):
    return f"../shared/covers/{slug}.jpg"


def zh_date(d):
    y, m, dd = d.split("-")
    return f"{y} 年 {int(m)} 月 {int(dd)} 日"


def short_date(d):
    y, m, dd = d.split("-")
    return f"{y}/{m}/{dd}"


def post_url(p):
    y, m, d = p["date"].split("-")
    return f"{SITE}/{y}/{m}/{d}/{p['slug']}/"


def shape(kind, color, cls="shp"):
    return f'<span class="{cls} {cls}--{kind} c-{color}" aria-hidden="true"></span>'


def head(*, title, desc, canonical, en, og_type, og_image, extra_meta="", jsonld, css, expect):
    return f"""<!DOCTYPE html>
<html lang="zh-Hant-TW">
<head>
<script src="../shared/motion-override.js"></script>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{e(title)}</title>
<meta name="description" content="{e(desc)}">
<link rel="canonical" href="{canonical}">
<link rel="alternate" hreflang="zh-Hant-TW" href="{canonical}">
<link rel="alternate" hreflang="en" href="{en}">
<link rel="alternate" hreflang="x-default" href="{canonical}">
<link rel="alternate" type="application/rss+xml" title="recca0120 技術筆記" href="{SITE}/index.xml">
<meta name="theme-color" content="#EEEFF1">
<meta name="color-scheme" content="light">
<meta name="author" content="recca0120">
<meta property="og:type" content="{og_type}">
<meta property="og:site_name" content="recca0120 技術筆記">
<meta property="og:title" content="{e(title)}">
<meta property="og:description" content="{e(desc)}">
<meta property="og:url" content="{canonical}">
<meta property="og:image" content="{og_image}">
<meta property="og:locale" content="zh_TW">
<meta property="og:locale:alternate" content="en_US">
{extra_meta}<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{e(title)}">
<meta name="twitter:description" content="{e(desc)}">
<meta name="twitter:image" content="{og_image}">
<link rel="icon" href="{SITE}/favicon.ico" sizes="any">
<link rel="apple-touch-icon" href="{SITE}/apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=Jost:wght@500;600;700;800&family=Noto+Sans+TC:wght@400;500;700;900&display=swap">
<link rel="stylesheet" href="css/site.css">
<link rel="stylesheet" href="css/{css}">
<link rel="expect" href="#{expect}" blocking="render">
<script src="js/vt.js"></script>
<script type="application/ld+json">{json.dumps(jsonld, ensure_ascii=False)}</script>
</head>"""


def nav():
    return """<a class="skip" href="#main">跳到主要內容</a>
<header class="site-nav">
  <div class="nav-in">
    <a class="brand" href="index.html" aria-label="recca0120 技術筆記，回首頁">
      <svg class="brand-mark" viewBox="0 0 66 22" width="66" height="22" aria-hidden="true"><circle cx="11" cy="11" r="10" fill="var(--red)"/><rect x="23" y="1" width="20" height="20" fill="var(--blue)"/><path d="M45 21 55.5 1 66 21z" fill="var(--yellow)"/></svg>
      <span>recca0120</span>
    </a>
    <nav aria-label="主選單">
      <ul class="nav-links">
        <li><a href="index.html#latest">文章</a></li>
        <li><a href="index.html#series">系列</a></li>
        <li><a href="index.html#projects">專案</a></li>
        <li class="hide-sm"><a href="index.html#about">關於</a></li>
        <li><a class="lang" href="https://recca0120.github.io/en/" hreflang="en" lang="en">EN</a></li>
      </ul>
    </nav>
  </div>
</header>"""


def footer():
    return f"""<footer class="site-foot" id="about">
  <div class="foot-in">
    <div class="foot-shapes" aria-hidden="true"><span class="fs fs-c"></span><span class="fs fs-s"></span><span class="fs fs-t"></span></div>
    <div class="foot-me">
      <img src="../shared/avatar.png" alt="recca0120 的頭像" width="72" height="72" loading="lazy" decoding="async">
      <div>
        <p class="foot-name">recca0120</p>
        <p>在台灣寫後端。Laravel 套件寫了十年，vscode-phpunit 是我維護最久的專案。這裡記錄測試、重構，和 AI 工具實際用起來的樣子。</p>
      </div>
    </div>
    <ul class="foot-links">
      <li><a href="https://github.com/recca0120" rel="me">GitHub</a></li>
      <li><a href="https://www.threads.com/@tsairecca" rel="me">Threads</a></li>
      <li><a href="{SITE}/index.xml">RSS 訂閱</a></li>
      <li><a href="{SITE}/en/" hreflang="en" lang="en">English</a></li>
    </ul>
    <p class="foot-copy"><small>© 2017–2026 recca0120。文章以 CC BY-NC-SA 4.0 授權。</small></p>
  </div>
</footer>"""


def card_cover(slug, lazy=True, cls="cv"):
    load = 'loading="lazy" decoding="async"' if lazy else 'fetchpriority="high" decoding="async"'
    return f'<img class="{cls} vt-cover" src="{cover(slug)}" alt="" width="1024" height="576" {load}>'


# ---------------------------------------------------------------- treemap (squarified)
def squarify(items, x, y, w, h):
    """items: list of (key, value) sorted desc. Returns {key: (x, y, w, h)} filling the rect."""
    out = {}
    items = list(items)
    total = sum(v for _, v in items)
    scale = w * h / total
    vals = [(k, v * scale) for k, v in items]

    def worst(row, side):
        s = sum(a for _, a in row)
        return max(max(side * side * a / (s * s), (s * s) / (side * side * a)) for _, a in row)

    def layout(row, x, y, w, h):
        s = sum(a for _, a in row)
        if w >= h:  # stack vertically in a column on the left
            cw = s / h
            yy = y
            for k, a in row:
                out[k] = (x, yy, cw, a / cw)
                yy += a / cw
            return x + cw, y, w - cw, h
        rh = s / w
        xx = x
        for k, a in row:
            out[k] = (xx, y, a / rh, rh)
            xx += a / rh
        return x, y + rh, w, h - rh

    row = []
    while vals:
        side = min(w, h)
        c = vals[0]
        if not row or worst(row + [c], side) <= worst(row, side):
            row.append(c)
            vals.pop(0)
        else:
            x, y, w, h = layout(row, x, y, w, h)
            row = []
    if row:
        layout(row, x, y, w, h)
    return out


def build_home():
    cats = data["categories"]
    maxc = cats[0][1]

    # physics blocks (real links; JS turns them into bodies)
    blocks = []
    for c, n in cats:
        name, color, kind = CAT[c]
        blocks.append(
            f'<li><a class="blk blk--{kind} c-{color}" href="index.html?cat={slugify(c)}#latest" data-cat="{slugify(c)}" '
            f'data-n="{n}" data-shape="{kind}" aria-label="{e(name)}，{n} 篇"><span class="blk-in"><span class="blk-name">{e(name)}</span>'
            f'<span class="blk-n">{n}</span></span></a></li>')

    # treemap: one squarified layout per breakpoint aspect (phone 4:5, tablet 4:3, desktop 16:7), emitted as percentages
    layouts = {k: (squarify(cats, 0, 0, w, h), w, h) for k, (w, h) in {"m": (80.0, 100.0), "t": (120.0, 90.0), "d": (160.0, 70.0)}.items()}
    cells = []
    for c, n in cats:
        name, color, kind = CAT[c]
        style = ";".join(
            f"--{k}x:{r[c][0] / w * 100:.3f}%;--{k}y:{r[c][1] / h * 100:.3f}%;--{k}w:{r[c][2] / w * 100:.3f}%;--{k}h:{r[c][3] / h * 100:.3f}%"
            for k, (r, w, h) in layouts.items())
        cells.append(
            f'<li class="tm-cell c-{color}" style="{style}">'
            f'<a href="index.html?cat={slugify(c)}#latest" data-cat="{slugify(c)}"><span class="tm-name">{e(name)}</span><span class="tm-n">{n}<small> 篇</small></span></a></li>')

    ymax = max(PER_YEAR.values())
    years = []
    for yr, n in PER_YEAR.items():
        years.append(
            f'<li class="yr{" yr--zero" if n == 0 else ""}{" yr--now" if yr == 2026 else ""}" style="--h:{n / ymax:.4f}">'
            f'<span class="yr-n">{n}</span><span class="yr-bar" aria-hidden="true"></span><span class="yr-y">{yr}</span></li>')

    # series
    series_html = []
    for si, s in enumerate(SERIES):
        items = []
        for i, slug in enumerate(s["slugs"], 1):
            p = posts[slug]
            img = card_cover(slug) if si == 0 else ""
            items.append(
                f'<li class="sr-item"><a class="card-link" href="post.html" data-slug="{slug}">{img}'
                f'<span class="sr-num" aria-hidden="true">{i}</span><span class="sr-title vt-title">{e(p["title"])}</span>'
                f'<time datetime="{p["date"]}">{short_date(p["date"])}</time></a></li>')
        series_html.append(f"""<section class="sr sr--{s['id']}" aria-labelledby="sr-{s['id']}">
      <div class="sr-head">
        {shape(s['shape'], s['color'], 'sr-shape')}
        <h3 id="sr-{s['id']}">{e(s['name'])}</h3>
        <p>{e(s['desc'])}<span class="sr-count">共 {len(s['slugs'])} 篇，建議照順序讀。</span></p>
      </div>
      <ol class="sr-list">{''.join(items)}</ol>
    </section>""")

    # projects as a star bar chart
    pmax = max(p["stars"] for p in projects)
    lang_c = {"PHP": "blue", "TypeScript": "red", "JavaScript": "yellow"}
    prow = []
    for p in projects:
        prow.append(
            f'<li class="pj c-{lang_c.get(p["lang"], "ink")}" style="--w:{p["stars"] / pmax:.4f}">'
            f'<a href="{e(p["url"])}"><span class="pj-name">{e(p["name"])}</span>'
            f'<span class="pj-desc">{e(p["description"])}</span>'
            f'<span class="pj-meta"><span class="pj-lang">{shape("square", lang_c.get(p["lang"], "ink"), "mk")}{e(p["lang"])}</span>'
            f'<span class="pj-bar" aria-hidden="true"></span><span class="pj-stars">{p["stars"]}<small> 顆星</small></span></span></a></li>')

    # latest posts
    cards = []
    for i, p in enumerate(data["posts"]):
        c0 = p["categories"][0]
        name, color, kind = CAT.get(c0, (c0, "ink", "square"))
        cats_attr = " ".join(slugify(c) for c in p["categories"])
        catlabel = "、".join(cat_name(c) for c in p["categories"])
        cards.append(f"""<li class="pc{' pc--lead' if i == 0 else ''}{' pc--more' if i >= 12 else ''}" data-cats="{cats_attr}">
        <a class="card-link" href="post.html" data-slug="{p['slug']}">
          <span class="pc-img">{card_cover(p['slug'], lazy=i > 0)}</span>
          <span class="pc-cat">{shape(kind, color, 'mk')}{e(catlabel)}</span>
          <span class="pc-title vt-title">{e(p['title'])}</span>
          <span class="pc-desc">{e(p['description'])}</span>
          <time datetime="{p['date']}">{zh_date(p['date'])}</time>
        </a></li>""")

    before = data["total"] - PER_YEAR[2026]
    jsonld = {
        "@context": "https://schema.org",
        "@graph": [
            {"@type": "WebSite", "@id": f"{SITE}/#website", "url": f"{SITE}/", "name": "recca0120 技術筆記",
             "inLanguage": "zh-Hant-TW", "publisher": {"@id": f"{SITE}/#person"},
             "potentialAction": {"@type": "SearchAction",
                                 "target": {"@type": "EntryPoint", "urlTemplate": f"{SITE}/search/?keyword={{search_term_string}}"},
                                 "query-input": "required name=search_term_string"}},
            {"@type": "Person", "@id": f"{SITE}/#person", "name": "recca0120", "url": f"{SITE}/",
             "image": f"{SITE}/android-chrome-512x512.png", "jobTitle": "後端工程師",
             "knowsAbout": ["Laravel", "PHP", "PHPUnit", "Pest", "ATDD", "DevOps", "Claude Code"],
             "sameAs": ["https://github.com/recca0120", "https://www.threads.com/@tsairecca"]},
        ],
    }
    title = "recca0120 技術筆記：Laravel、PHP 測試與 Claude Code 實測"
    desc = "台灣後端工程師 recca0120 的技術筆記，2017 年至今 126 篇：Laravel、PHP、PHPUnit 與 Pest 測試、ATDD、DevOps，以及 Claude Code 的實際使用紀錄。"
    typing_json = json.dumps(TYPING, ensure_ascii=False)
    page = f"""{head(title=title, desc=desc, canonical=SITE + '/', en=SITE + '/en/', og_type='website',
                 og_image=SITE + '/android-chrome-512x512.png', jsonld=jsonld, css='home.css', expect='more-btn')}
<body class="home">
{nav()}
<main id="main">
  <section class="hero" aria-labelledby="hero-title">
    <div class="hero-in">
      <div class="hero-copy">
        <h1 id="hero-title"><span class="h1-latin">recca0120</span><span class="h1-zh">技術筆記</span></h1>
        <p class="hero-lede">在台灣寫後端。Laravel、PHP、測試與 DevOps，最近多半在記錄 Claude Code 實際用起來的帳。</p>
        <p class="typing"><span class="typing-label">最近在寫</span><span class="typing-out" aria-hidden="true" data-lines='{e(typing_json)}'>{e(TYPING[0])}</span><span class="sr-only">{e(TYPING[0])}</span></p>
        <p class="hero-hint" id="pg-hint">每塊積木是一個分類，面積照文章數算。拖得動、丟得出去；點一下就篩出那個分類的文章。</p>
      </div>
      <div class="pg-wrap">
        <div class="pg" id="pg" aria-describedby="pg-hint">
          <ul class="pg-blocks" aria-label="文章分類">{''.join(blocks)}</ul>
          <button class="plinth" id="plinth" type="button" aria-pressed="false" aria-describedby="pg-status">
            <span class="plinth-file">tests/Feature</span><span class="plinth-n">303 個 expect</span><span class="plinth-act">點一下拿掉測試</span>
          </button>
          <div class="pg-floor" aria-hidden="true"></div>
        </div>
        <p class="pg-status" id="pg-status" role="status" data-state="ok"><span class="st-ok">OK（12 個分類，126 篇，303 assertions）</span><span class="st-run">重新跑測試中，積木重新疊回去……</span><span class="st-fail">FAILURES! 底下沒有測試撐著，一重構整疊就垮了。</span></p>
      </div>
    </div>
  </section>

  <section class="stats" aria-labelledby="stats-title">
    <div class="wrap">
      <div class="sec-head">
        <h2 id="stats-title">126 篇，寫了十年</h2>
        <p>每一格的面積就是那個分類的文章數。一篇文章可以同時屬於好幾個分類，所以加起來會超過 126。</p>
      </div>
      <figure class="tm">
        <ol class="tm-grid" aria-label="各分類文章數">{''.join(cells)}</ol>
      </figure>
      <figure class="years" aria-labelledby="years-cap">
        <figcaption id="years-cap"><strong>2026 年寫了 {PER_YEAR[2026]} 篇</strong>比前九年加起來的 {before} 篇還多。2018、2019、2021、2025 這四年一篇都沒有。</figcaption>
        <ol class="yr-chart" aria-label="每年文章數">{''.join(years)}</ol>
      </figure>
    </div>
  </section>

  <section class="series" id="series" aria-labelledby="series-title">
    <div class="wrap">
      <div class="sec-head">
        <h2 id="series-title">系列文章</h2>
        <p>同一個問題分好幾篇寫完的，放在這裡，照順序排好。</p>
      </div>
      <div class="sr-grid">{''.join(series_html)}</div>
    </div>
  </section>

  <section class="projects" id="projects" aria-labelledby="projects-title">
    <div class="wrap">
      <div class="sec-head">
        <h2 id="projects-title">開源專案</h2>
        <p>GitHub 上星星數最多的十個。長條長度照星星數畫，顏色是主要語言。</p>
      </div>
      <ol class="pj-list">{''.join(prow)}</ol>
      <p class="more-link"><a href="https://github.com/recca0120?tab=repositories">在 GitHub 看全部專案</a></p>
    </div>
  </section>

  <section class="latest" id="latest" aria-labelledby="latest-title">
    <div class="wrap">
      <div class="sec-head sec-head--row">
        <h2 id="latest-title">最新文章</h2>
        <div class="filter" id="filter" hidden>
          <span class="filter-label">只看 <strong id="filter-name"></strong> 的文章</span>
          <button type="button" id="filter-clear">顯示全部分類</button>
        </div>
      </div>
      <p class="filter-empty" id="filter-empty" hidden>這頁只列出最近 24 篇，裡面沒有這個分類。<a id="filter-archive" href="https://recca0120.github.io/categories/">到分類頁看全部</a></p>
      <ol class="pc-grid" id="pc-grid">{''.join(cards)}</ol>
      <p class="more-wrap"><button type="button" class="more-btn" id="more-btn" aria-controls="pc-grid" aria-expanded="false">再顯示 12 篇</button>
      <a class="more-link" href="https://recca0120.github.io/archives/">依年份看全部 126 篇</a></p>
    </div>
  </section>
</main>
{footer()}
<script type="module" src="js/home.js"></script>
</body>
</html>
"""
    (HERE / "index.html").write_text(page)


def build_post():
    p = posts[MORPH]
    raw = (SHARED / "article.html").read_text()

    def hfix(m):
        lvl, text, hid = m.group(1), m.group(2).strip(), m.group(3)
        return f'<h{lvl} id="{hid}">{text}</h{lvl}>'

    body = re.sub(r'<h([234]) class="relative group">(.*?)\n\s*<div id="([^"]+)" class="anchor"></div>.*?</h\1>', hfix, raw, flags=re.S)
    # every exported code block closes one </div> too many
    body = re.sub(r"</table>\s*</div>\s*</div></div>", "</table>\n</div>\n</div>", body)
    body = body.replace('<div class="highlight">', '<div class="highlight" role="region" aria-label="程式碼" tabindex="0">')
    body = re.sub(r"<table>(.*?)</table>", r'<div class="table-wrap" tabindex="0" role="region" aria-label="表格"><table>\1</table></div>', body, flags=re.S)
    body = body.replace(' data-new-tab-note="在新分頁中開啟"', "").replace('  target="_blank"', ' target="_blank"')
    assert body.count("<div") == body.count("</div"), (body.count("<div"), body.count("</div"))

    toc = [(int(m.group(1)), m.group(2), re.sub("<[^>]+>", "", m.group(3)))
           for m in re.finditer(r'<h([23]) id="([^"]+)">(.*?)</h\1>', body)]
    toc_items = "".join(f'<li class="toc-l{l}"><a href="#{i}" data-id="{i}">{e(t)}</a></li>' for l, i, t in toc)

    text = re.sub(r"<[^>]+>", "", re.sub(r'<div class="highlight".*?</table>\s*</div>\s*</div>', "", body, flags=re.S))
    mins = max(1, round(len(re.sub(r"\s+", "", text)) / 450))

    cats = "、".join(f'<a href="index.html?cat={slugify(c)}#latest">{e(cat_name(c))}</a>' for c in p["categories"])
    tags = "".join(f'<li><a href="#">{e(t)}</a></li>' for t in p["tags"])
    s = SERIES[0]
    s_items = []
    for i, slug in enumerate(s["slugs"], 1):
        q = posts[slug]
        if slug == MORPH:
            s_items.append(f'<li aria-current="page"><span class="ps-num">{i}</span><span class="ps-t">{e(q["title"])}<small>你正在讀這篇</small></span></li>')
        else:
            s_items.append(f'<li><span class="ps-num">{i}</span><a class="ps-t" href="post.html">{e(q["title"])}</a></li>')

    url = post_url(p)
    img = url + "featured.jpg"
    crumb_cat = p["categories"][0]
    jsonld = {
        "@context": "https://schema.org",
        "@graph": [
            {"@type": "BlogPosting", "@id": url + "#article", "headline": p["title"], "description": p["description"],
             "image": {"@type": "ImageObject", "url": img, "width": 1024, "height": 576},
             "datePublished": p["date"] + "T00:00:00+08:00", "dateModified": p["date"] + "T00:00:00+08:00",
             "inLanguage": "zh-Hant-TW", "keywords": p["tags"], "articleSection": p["categories"],
             "author": {"@type": "Person", "name": "recca0120", "url": SITE + "/",
                        "sameAs": ["https://github.com/recca0120", "https://www.threads.com/@tsairecca"]},
             "publisher": {"@type": "Person", "name": "recca0120", "url": SITE + "/",
                           "logo": {"@type": "ImageObject", "url": SITE + "/android-chrome-512x512.png"}},
             "mainEntityOfPage": {"@type": "WebPage", "@id": url}},
            {"@type": "BreadcrumbList", "itemListElement": [
                {"@type": "ListItem", "position": 1, "name": "首頁", "item": SITE + "/"},
                {"@type": "ListItem", "position": 2, "name": cat_name(crumb_cat), "item": f"{SITE}/categories/{slugify(crumb_cat)}/"},
                {"@type": "ListItem", "position": 3, "name": p["title"], "item": url}]},
        ],
    }
    extra = (f'<meta property="og:image:width" content="1024">\n<meta property="og:image:height" content="576">\n'
             f'<meta property="og:image:alt" content="{e(p["title"])}">\n'
             f'<meta property="article:published_time" content="{p["date"]}T00:00:00+08:00">\n'
             f'<meta property="article:author" content="{SITE}/">\n'
             + "".join(f'<meta property="article:section" content="{e(c)}">\n' for c in p["categories"])
             + "".join(f'<meta property="article:tag" content="{e(t)}">\n' for t in p["tags"]))
    toc_list = f'<ol class="toc-list">{toc_items}</ol>'
    page = f"""{head(title=p['title'] + '｜recca0120 技術筆記', desc=p['description'], canonical=url,
                 en=url.replace(SITE, SITE + '/en'), og_type='article', og_image=img, extra_meta=extra,
                 jsonld=jsonld, css='post.css', expect='post-title')}
<body class="post-page">
{nav()}
<div class="progress" aria-hidden="true"><span class="progress-bar"></span></div>
<main id="main">
  <div class="group">
    <figure class="post-hero">
      <img class="vt-cover" src="{cover(MORPH)}" alt="資料表與測試矩陣的示意封面" width="1024" height="576" fetchpriority="high" decoding="async">
    </figure>
    <div class="layout">
      <article class="post" aria-labelledby="post-title">
        <header class="post-head">
          <nav class="crumbs" aria-label="麵包屑"><ol><li><a href="index.html">首頁</a></li><li><a href="index.html?cat={slugify(crumb_cat)}#latest">{e(cat_name(crumb_cat))}</a></li><li aria-current="page">本文</li></ol></nav>
          <h1 id="post-title" class="vt-title">{e(p['title'])}</h1>
          <p class="lede">{e(p['description'])}</p>
          <dl class="meta">
            <div><dt>發布</dt><dd><time datetime="{p['date']}">{zh_date(p['date'])}</time></dd></div>
            <div><dt>閱讀</dt><dd>約 {mins} 分鐘</dd></div>
            <div><dt>分類</dt><dd>{cats}</dd></div>
            <div><dt>系列</dt><dd><a href="#series-box">{e(s['name'])}，第 2 篇</a></dd></div>
          </dl>
        </header>
        <details class="toc toc--inline">
          <summary>目錄<span class="toc-count">{len(toc)} 節</span></summary>
          <nav aria-label="文章目錄">{toc_list}</nav>
        </details>
        <div class="prose">
{body}
        </div>
        <footer class="post-foot">
          <ul class="tags" aria-label="標籤">{tags}</ul>
          <section class="series-box" id="series-box" aria-labelledby="sb-title">
            <h2 id="sb-title">{shape('circle', 'red', 'sb-shape')}系列：{e(s['name'])}</h2>
            <ol>{''.join(s_items)}</ol>
          </section>
          <section class="author" aria-label="作者">
            <img src="../shared/avatar.png" alt="recca0120 的頭像" width="64" height="64" loading="lazy" decoding="async">
            <p><strong>recca0120</strong>在台灣寫後端，維護 vscode-phpunit 和幾個 Laravel 套件。這篇提到的重構順序，是在接手專案時實際照著做的。</p>
          </section>
        </footer>
      </article>
      <aside class="toc toc--side">
        <nav aria-label="文章目錄"><p class="toc-h">目錄</p><div class="toc-rail">{toc_list}<span class="toc-mark" aria-hidden="true"></span></div></nav>
      </aside>
    </div>
  </div>
</main>
{footer()}
<script type="module" src="js/post.js"></script>
</body>
</html>
"""
    (HERE / "post.html").write_text(page)


build_home()
build_post()
print("built index.html, post.html")
