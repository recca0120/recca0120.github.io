#!/usr/bin/env python3
"""Build index.html and post.html for the Aurora Glass mockup from ../shared data."""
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
e = html.escape

CAT_ZH = {"Testing": "測試", "Database": "資料庫", "DevOps": "DevOps", "AI": "AI", "DevTools": "開發工具",
          "Frontend": "前端", "Tools": "工具", "PHP": "PHP", "Laravel": "Laravel", "Python": "Python",
          "macOS": "macOS", "Windows": "Windows"}
LANG_COLOR = {"PHP": "#8f95d6", "TypeScript": "#4f8fe0", "JavaScript": "#e8d35a"}

SERIES = [
    {
        "id": "ai-testing", "name": "AI 時代的測試",
        "desc": "AI 寫程式很快，寫出來的測試卻常常變成重構的阻力。這組文章從接手專案的 commit 紀錄出發，談測試該綁在哪一層，才能讓 AI 改程式時不跟著改測試。",
        "slugs": ["ai-written-tests-ci-cost", "ai-refactor-table-per-type", "claude-code-refactor-vscode-extension-lsp", "decorator-pattern-cache"],
    },
    {
        "id": "claude-code", "name": "Claude Code 實測",
        "desc": "把自己三個月的使用日誌與帳單當資料集，cache TTL、model 被切換、社群流傳的省錢建議，一項一項驗。",
        "slugs": ["claude-code-model-cost-efficiency", "claude-code-cache-ttl-17-days", "claude-code-3-month-billing-postmortem", "claude-code-model-picker-config"],
    },
    {
        "id": "homelab", "name": "自架網路",
        "desc": "不靠付費服務，用 Headscale 和群暉 NAS 從外面連回家裡的 Mac。",
        "slugs": ["headscale-self-hosted-tailscale", "synology-tailscale-docker-subnet-router"],
    },
]


def cover(slug):
    return f"../shared/covers/{slug}.jpg"


def fmt_date(d):
    y, m, dd = d.split("-")
    return f"{y}.{m}.{dd}"


def zh_date(d):
    y, m, dd = d.split("-")
    return f"{y} 年 {int(m)} 月 {int(dd)} 日"


def head(title, css, extra=""):
    return f"""<!DOCTYPE html>
<html lang="zh-Hant-TW">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{e(title)}</title>
<meta name="color-scheme" content="dark">
<meta name="theme-color" content="#050814">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500;12..96,700;12..96,800&family=JetBrains+Mono:wght@400;600&family=Noto+Sans+TC:wght@400;500;700;900&display=swap">
<link rel="stylesheet" href="css/base.css">
<link rel="stylesheet" href="css/{css}">
{extra}
<link rel="expect" href="#vt-ready" blocking="render">
<script src="js/site.js"></script>
</head>"""


NAV_LINKS = [("index.html#latest", "文章", ""), ("index.html#series", "系列", ""), ("index.html#projects", "專案", ""),
             ("index.html#about", "關於", "hide-sm")]


def nav(current=None):
    links = "".join(
        f'<a href="{h}" class="{c}"{" aria-current=page" if current == t else ""}>{t}</a>' for h, t, c in NAV_LINKS)
    return f"""<a class="skip" href="#main">跳到主要內容</a>
<nav class="nav" aria-label="主選單"><div class="nav-inner">
  <a class="brand" href="index.html"><img src="../shared/avatar.png" alt="" width="30" height="30"><b>recca0120</b><small>技術筆記</small></a>
  <div class="nav-links">{links}<a class="lang" href="#" hreflang="en" lang="en">EN</a></div>
</div></nav>"""


GH_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.36-3.88-1.36-.52-1.33-1.28-1.69-1.28-1.69-1.04-.71.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.75.4-1.25.73-1.54-2.56-.29-5.25-1.28-5.25-5.68 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.41-2.7 5.38-5.26 5.67.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5Z"/></svg>'
STAR_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="m12 2.8 2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8Z"/></svg>'


def footer():
    return f"""<footer class="site-foot" id="about"><div class="foot-inner">
  <div class="foot-id"><img src="../shared/avatar.png" alt="" width="52" height="52" loading="lazy">
    <div><strong>recca0120</strong><p>在台灣寫後端的工程師。Laravel、PHP、測試與 DevOps，最近多了很多 Claude Code 的實測紀錄。</p></div></div>
  <div class="foot-links"><a href="https://github.com/recca0120">GitHub</a><a href="#">RSS</a><a href="#" lang="en">English</a><a href="index.html#series">系列文</a></div>
  <p class="foot-copy">© 2017–2026 recca0120。文章以 CC BY-NC-SA 4.0 授權。</p>
</div></footer>"""


def card_attrs(slug, where, morph_default=False):
    m = " data-morph" if morph_default else ""
    return f'id="{where}-{slug}" data-card data-slug="{slug}"{m}'


# ---------------------------------------------------------------- home
def build_home():
    cats = data["categories"]
    total = data["total"]
    # spectrum: hue walks emerald -> teal -> blue -> violet -> amber
    palette = ["#34d399", "#2fd0b0", "#2dc6d4", "#4fa8f0", "#6d8ff6", "#8a7cf6", "#a28bfa", "#c08ae8", "#e09ac0", "#f0a98a", "#f6b560", "#f8c77c"]
    seg = []
    for i, (name, n) in enumerate(cats):
        pct = n / total * 100
        label = f'<span class="seg-label"><b>{e(CAT_ZH.get(name, name))}</b><i>{n}</i></span>' if pct >= 7 else ""
        seg.append(f'<li class="seg" style="--w:{n};--c:{palette[i]};--i:{i}" title="{e(CAT_ZH.get(name, name))}：{n} 篇">{label}<span class="sr-only">{e(name)} {n} 篇</span></li>')
    small = "".join(f'<li class="{"big" if c / total * 100 >= 7 else ""}"><span class="dot" style="--c:{palette[i]}"></span>{e(CAT_ZH.get(n, n))}<i>{c}</i></li>'
                    for i, (n, c) in enumerate(cats))
    tags = [t for t in data["topTags"] if t[0] != "claude code"][:16]
    tmax = max(c for _, c in tags)
    tag_html = "".join(
        f'<a href="#" style="--s:{0.82 + 0.75 * (c / tmax):.2f}">#{e(t)}<i>{c}</i></a>' for t, c in tags)
    years = range(int(data["firstYear"]), int(data["lastYear"]) + 1)
    ruler = "".join(f'<li><span>{y}</span></li>' for y in years)

    # ---- series
    series_html = []
    for si, s in enumerate(SERIES):
        items = []
        for slug in s["slugs"]:
            p = posts[slug]
            items.append(f"""<li class="s-item" {card_attrs(slug, s['id'])}>
          <a href="post.html">
            <span class="s-thumb"><img class="vt-cover" src="{cover(slug)}" alt="" width="1024" height="576" loading="lazy" decoding="async"></span>
            <span class="s-text"><span class="s-title vt-title">{e(p['title'])}</span><time datetime="{p['date']}">{fmt_date(p['date'])}</time></span>
          </a></li>""")
        stack = "".join(f'<img src="{cover(sl)}" alt="" width="1024" height="576" loading="lazy" style="--k:{k}">' for k, sl in enumerate(s["slugs"][:3]))
        series_html.append(f"""<article class="series series--{s['id']}" data-reveal style="--d:{si * 0.08}s">
      <div class="series-stack" aria-hidden="true">{stack}</div>
      <header class="series-head"><p class="series-count">{len(s['slugs'])} 篇</p><h3>{e(s['name'])}</h3><p>{e(s['desc'])}</p></header>
      <ol class="series-list">{''.join(items)}</ol>
    </article>""")

    # ---- projects
    smax = max(p["stars"] for p in projects)
    proj = []
    for i, p in enumerate(projects[:9]):
        lc = LANG_COLOR.get(p["lang"], "#9aa")
        proj.append(f"""<li class="repo{' repo--top' if i == 0 else ''}" data-reveal style="--d:{(i % 2) * 0.06}s">
        <a href="{e(p['url'])}" rel="noopener">
          <span class="repo-name">{e(p['name'])}</span>
          <span class="repo-desc">{e(p['description'])}</span>
          <span class="repo-meta"><span class="repo-lang"><span class="dot" style="--c:{lc}"></span>{e(p['lang'])}</span>
            <span class="repo-stars">{STAR_SVG}<b>{p['stars']}</b><span class="repo-bar" style="--v:{p['stars'] / smax:.3f}"></span></span></span>
        </a></li>""")

    # ---- latest
    latest = []
    for i, p in enumerate(data["posts"][:12]):
        slug = p["slug"]
        cat = " / ".join(CAT_ZH.get(c, c) for c in p["categories"])
        latest.append(f"""<article class="card{' card--lead' if i == 0 else ''}" {card_attrs(slug, 'latest', slug == MORPH)} data-reveal style="--d:{(i % 3) * 0.06}s">
      <a href="post.html">
        <div class="card-cover"><img class="vt-cover" src="{cover(slug)}" alt="" width="1024" height="576" {'fetchpriority="high"' if i < 2 else 'loading="lazy"'} decoding="async"></div>
        <div class="card-body">
          <p class="card-cat">{e(cat)}</p>
          <h3 class="card-title vt-title">{e(p['title'])}</h3>
          <p class="card-desc">{e(p['description'])}</p>
          <time datetime="{p['date']}">{zh_date(p['date'])}</time>
        </div>
      </a></article>""")

    lines = [
        "測試擋住的是壞掉的行為，不是換了寫法的程式",
        "AI 寫得越快，驗收條件越要先寫",
        "帳單和日誌攤開來看，再決定怎麼省",
        "重構完，303 個 expect 一個都沒改",
    ]
    term_sr = "；".join(lines)
    lines_json = e(json.dumps(lines, ensure_ascii=False))

    body = f"""
<body class="home">
<div class="sky" aria-hidden="true"></div>
{nav()}
<header class="hero" id="top">
  <div class="hero-bg" aria-hidden="true"><canvas class="aurora" id="aurora"></canvas></div>
  <div class="hero-inner wrap">
    <div class="hero-copy">
      <div class="hero-id">
        <span class="avatar-ring"><img src="../shared/avatar.png" alt="recca0120 的頭像" width="72" height="72" fetchpriority="high"></span>
        <p>recca0120<br><span>台灣的後端工程師，從 2017 年寫到現在</span></p>
      </div>
      <h1 class="hero-title">寫得出來的程式，<br>也要<em>測得下去</em>。</h1>
      <p class="hero-lede">這裡是我的技術筆記：Laravel 與 PHP、測試怎麼寫才擋得住重構、DevOps 的實作細節，還有把 Claude Code 帶進真實專案後，從帳單和 commit 紀錄裡看到的東西。</p>
      <div class="hero-actions">
        <a class="btn btn-primary" href="#latest">看最新文章</a>
        <a class="btn btn-ghost" href="https://github.com/recca0120" rel="noopener">{GH_SVG}GitHub</a>
      </div>
    </div>
    <figure class="term" data-lines="{lines_json}">
      <div class="term-bar" aria-hidden="true"><i></i><i></i><i></i><span>~/notes — zsh</span></div>
      <div class="term-body" aria-hidden="true">
        <p class="t-cmd"><span class="t-prompt">~/notes ❯</span> <span class="t-typed" data-text="phpunit --testdox tests/Notes"></span><span class="caret"></span></p>
        <div class="t-out"></div>
      </div>
      <figcaption class="sr-only">{e(term_sr)}。共 126 篇文章，從 2017 寫到 2026。</figcaption>
    </figure>
  </div>
  <a class="scroll-cue" href="#stats"><span class="sr-only">往下捲動</span><i aria-hidden="true"></i></a>
</header>

<main id="main">
<section class="sec stats wrap" id="stats" aria-labelledby="stats-title">
  <div class="stats-grid">
    <div class="stats-lead" data-reveal>
      <h2 class="sec-title" id="stats-title">九年，<em><span data-count="{total}">{total}</span> 篇</em>筆記</h2>
      <p class="sec-lede">第一篇寫在 {data['firstYear']} 年，那時主要在寫 Laravel 套件；這幾年多了測試策略和 AI 工具。下面這條光譜是各分類的文章數，一篇文章可能同時屬於兩個分類。</p>
      <ol class="ruler" aria-label="寫作年份 {data['firstYear']} 到 {data['lastYear']}">{ruler}</ol>
    </div>
    <div class="facts" data-reveal style="--d:.1s">
      <p><b>PHP、測試、Laravel</b> 是寫最多的三個分類，分別有 31、27、24 篇。</p>
      <p><b>claude-code</b> 標籤已經 14 篇，包括把三個月帳單拆開來驗的實測。</p>
      <p><b>laravel-terminal</b> 是星星最多的開源專案，876 顆，是一個在網頁裡跑 artisan 指令的 Laravel 套件。</p>
    </div>
  </div>
  <div class="spectrum-wrap" data-reveal style="--d:.15s">
    <ol class="spectrum" aria-label="文章分類分布">{''.join(seg)}</ol>
    <ul class="spectrum-rest" aria-label="其他分類">{small}</ul>
  </div>
  <div class="tagcloud" data-reveal style="--d:.2s" aria-label="常用標籤">{tag_html}</div>
</section>

<section class="sec wrap" id="series" aria-labelledby="series-title">
  <div class="sec-head" data-reveal>
    <div><h2 class="sec-title" id="series-title">照順序讀的<em>系列文</em></h2>
    <p class="sec-lede">同一個問題拆成幾篇寫，前一篇的結論是下一篇的起點。</p></div>
  </div>
  <div class="series-grid">{''.join(series_html)}</div>
</section>

<section class="sec wrap" id="projects" aria-labelledby="proj-title">
  <div class="sec-head" data-reveal>
    <div><h2 class="sec-title" id="proj-title">還在有人用的<em>開源專案</em></h2>
    <p class="sec-lede">大多是 Laravel 套件，從工作上的需求長出來。vscode-phpunit 讓 VS Code 直接跑 PHPUnit 和 Pest。</p></div>
    <a class="sec-more" href="https://github.com/recca0120?tab=repositories" rel="noopener">GitHub 上的全部專案</a>
  </div>
  <ol class="repos">{''.join(proj)}</ol>
</section>

<section class="sec wrap" id="latest" aria-labelledby="latest-title">
  <div class="sec-head" data-reveal>
    <div><h2 class="sec-title" id="latest-title">最近寫的</h2>
    <p class="sec-lede">每篇都附上實際跑過的指令、數據和踩到的坑。</p></div>
    <a class="sec-more" href="#">文章彙整（{total} 篇）</a>
  </div>
  <div class="cards">{''.join(latest)}</div>
</section>
</main>
{footer()}
<div id="vt-ready"></div>
<script type="module" src="js/home.js"></script>
</body>
</html>"""
    out = head("recca0120 技術筆記", "home.css") + body
    (HERE / "index.html").write_text(out)


# ---------------------------------------------------------------- post
def build_post():
    p = posts[MORPH]
    raw = (SHARED / "article.html").read_text()

    def hfix(m):
        lvl, text, hid = m.group(1), m.group(2).strip(), m.group(3)
        return f'<h{lvl} id="{hid}">{text}<a class="h-anchor" href="#{hid}" aria-label="這一段的連結">#</a></h{lvl}>'

    body = re.sub(r'<h([234]) class="relative group">(.*?)\n\s*<div id="([^"]+)" class="anchor"></div>.*?</h\1>', hfix, raw, flags=re.S)
    body = re.sub(r"<table>(.*?)</table>", r'<div class="table-wrap" tabindex="0" role="region" aria-label="表格"><table>\1</table></div>', body, flags=re.S)
    body = body.replace(' data-new-tab-note="在新分頁中開啟"', "")
    # the exported code blocks close one <div> too many; drop the stray one
    body = re.sub(r"</table>\s*</div>\s*</div></div>", "</table>\n</div>\n</div>", body)
    body = body.replace('<div class="highlight">', '<div class="highlight" role="region" aria-label="程式碼">')

    toc = []
    for m in re.finditer(r'<h([23]) id="([^"]+)">(.*?)<a class="h-anchor"', body):
        toc.append((int(m.group(1)), m.group(2), m.group(3)))
    toc_items = "".join(f'<li class="toc-l{l}"><a href="#{i}" data-id="{i}">{t}</a></li>' for l, i, t in toc)

    text = re.sub(r"<[^>]+>", "", re.sub(r'<div class="highlight".*?</table>\s*</div>\s*</div>', "", body, flags=re.S))
    mins = max(1, round(len(re.sub(r"\s+", "", text)) / 420))

    cats = "".join(f'<a href="#">{e(CAT_ZH.get(c, c))}</a>' for c in p["categories"])
    tags = "".join(f'<a href="#">#{e(t)}</a>' for t in p["tags"])
    series = SERIES[0]
    s_items = []
    for slug in series["slugs"]:
        q = posts[slug]
        cur = slug == MORPH
        s_items.append(f'<li{" aria-current=page" if cur else ""}><a href="post.html"><img src="{cover(slug)}" alt="" width="1024" height="576" loading="lazy"><span>{e(q["title"])}</span></a></li>')

    page = f"""
<body class="post-page">
<div class="sky" aria-hidden="true"></div>
<div class="progress" aria-hidden="true"><span></span></div>
{nav()}
<div class="post-aurora" aria-hidden="true"><canvas class="aurora" id="aurora"></canvas></div>
<main id="main" class="post">
  <figure class="post-cover"><img src="{cover(MORPH)}" alt="" width="1024" height="576" fetchpriority="high" decoding="async"></figure>
  <header class="post-title-block">
      <p class="post-cats"><a href="index.html" class="crumb-home">首頁</a>{cats}</p>
      <h1 class="post-title">{e(p['title'])}</h1>
      <p class="post-desc">{e(p['description'])}</p>
      <div class="post-meta"><img src="../shared/avatar.png" alt="" width="36" height="36"><span><b>recca0120</b><span><time datetime="{p['date']}">{zh_date(p['date'])}</time>，約 {mins} 分鐘讀完</span></span></div>
  </header>
    <article class="prose" id="article">
      <details class="toc-inline"><summary>本文目錄<span>{len(toc)} 個段落</span></summary><nav aria-label="本文目錄"><ol class="toc-list">{toc_items}</ol></nav></details>
{body}
      <footer class="post-foot">
        <div class="post-tags">{tags}</div>
        <section class="post-series" aria-labelledby="ps-title">
          <h2 id="ps-title" class="ps-title">系列：{e(series['name'])}</h2>
          <ol>{''.join(s_items)}</ol>
        </section>
        <div class="author"><img src="../shared/avatar.png" alt="" width="64" height="64" loading="lazy"><div><b>recca0120</b><p>台灣的後端工程師，寫 Laravel、PHP 與測試。維護 vscode-phpunit 和幾個 Laravel 套件。</p><a href="index.html" class="sec-more">回到首頁</a></div></div>
      </footer>
    </article>
    <aside class="toc-side" aria-label="本文目錄"><nav class="toc"><p class="toc-head">本文目錄</p><ol class="toc-list">{toc_items}</ol><span class="toc-ink" aria-hidden="true"></span></nav></aside>
</main>
{footer()}
<div id="vt-ready"></div>
<script type="module" src="js/post.js"></script>
</body>
</html>"""
    out = head(p["title"] + "｜recca0120 技術筆記", "post.css", '<link rel="stylesheet" href="../shared/chroma-dark.css">') + page
    (HERE / "post.html").write_text(out)


build_home()
build_post()
print("built index.html, post.html")
