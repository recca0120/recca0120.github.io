#!/usr/bin/env python3
"""Build index.html and post.html for mockup C (editorial).

Reads ../shared/{data.json,projects.json,article.html} and inlines everything,
so the pages are complete documents (needed for cross-document View Transitions).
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

e = html.escape


def cover(slug):
    return f"../shared/covers/{slug}.jpg"


def dot_date(d):
    return d.replace("-", ".")


# ------------------------------------------------------------------ shared
HEAD = """<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="preconnect" href="https://cdn.jsdelivr.net" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500&family=Noto+Sans+TC:wght@400;700&family=Noto+Serif+TC:wght@900&display=swap">
<link rel="stylesheet" href="css/chroma.css">
<link rel="stylesheet" href="css/site.css">
<script>
(function () {
  var d = document.documentElement;
  try { var t = localStorage.getItem('c-theme'); if (t) d.dataset.theme = t; } catch (_) {}
  var rm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!rm) {
    d.classList.add('motion');
    setTimeout(function () { if (!window.__motion) d.classList.remove('motion'); }, 3500);
  }
  addEventListener('pagereveal', function (ev) {
    if (!ev.viewTransition) return;
    var toPost = /post\\.html$/.test(location.pathname);
    ev.viewTransition.types.add(toPost ? 'forward' : 'back');
    window.__vt = ev.viewTransition;
    d.classList.add('via-vt');
  });
})();
</script>"""

SUN = '<svg class="sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2v2.2M12 19.8V22M4.2 4.2l1.6 1.6M18.2 18.2l1.6 1.6M2 12h2.2M19.8 12H22M4.2 19.8l1.6-1.6M18.2 5.8l1.6-1.6"/></svg>'
MOON = '<svg class="moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5a8.5 8.5 0 1 0 10.7 10.7Z"/></svg>'
STAR = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 .9l2.2 4.6 5 .7-3.6 3.5.9 5L8 12.3 3.5 14.7l.9-5L.8 6.2l5-.7z"/></svg>'


def nav(progress=False):
    prog = '<span class="progress" aria-hidden="true"></span>' if progress else ""
    return f"""<header class="nav" id="top">
  <div class="wrap nav-inner">
    <a class="brand" href="index.html" aria-label="recca0120 技術筆記，回首頁">
      <span class="brand-mark">recca<i>0120</i></span><span class="brand-sub">技術筆記</span>
    </a>
    <nav aria-label="主選單">
      <ul class="nav-links">
        <li><a href="index.html#posts">文章</a></li>
        <li><a href="index.html#series">專題</a></li>
        <li><a href="index.html#oss">開源</a></li>
        <li><button class="theme-btn" type="button" aria-label="切換深色模式" aria-pressed="false">{SUN}{MOON}</button></li>
      </ul>
    </nav>
  </div>
  {prog}
</header>"""


FOOT = """<footer class="site-foot">
  <div class="wrap">
    <p class="foot-big" aria-hidden="true" data-split>recca0120</p>
    <div class="foot-row">
      <p>recca0120 的技術筆記，2017 年寫到現在。主要用繁體中文寫，部分文章有英文版。內容是自己踩過、量過的東西，數字都附來源。</p>
      <ul>
        <li><a href="https://github.com/recca0120">GitHub</a></li>
        <li><a href="index.html#posts">全部文章</a></li>
        <li><a href="#top" data-top>回到頂端</a></li>
      </ul>
      <p>© 2017–2026 recca0120</p>
    </div>
  </div>
</footer>"""

SCRIPTS = """<script type="module" src="js/{page}.js"></script>"""


def card(p, kind="", lazy=True, morph_static=False, show_desc=True):
    slug = p["slug"]
    cls = f"card {kind}".strip()
    img_vt = ' style="view-transition-name: cover-ai-refactor"' if morph_static else ""
    title_vt = ' style="view-transition-name: title-ai-refactor"' if morph_static else ""
    loading = 'loading="lazy" decoding="async"' if lazy else 'fetchpriority="high"'
    desc = f'<p class="card-desc">{e(p["description"])}</p>' if show_desc else ""
    return f"""<article class="{cls}">
  <a href="post.html" data-slug="{slug}">
    <figure class="card-cover"><img src="{cover(slug)}" alt="" width="1024" height="576" {loading}{img_vt}></figure>
    <div class="card-meta"><span class="card-cat">{e(p["categories"][0])}</span><time datetime="{p["date"]}">{dot_date(p["date"])}</time></div>
    <h3 class="card-title"{title_vt}>{e(p["title"])}</h3>
    {desc}
  </a>
</article>"""


# ------------------------------------------------------------------ home
SERIES = [
    {
        "title": "AI 時代的測試",
        "tone": "is-night",
        "dek": "AI 寫程式很快，寫測試也很快，快到 CI 跑不完、快到把舊系統的壞設計一起複製進測試。這組文章談的是：<b>怎麼讓測試守住行為，而不是守住實作。</b>",
        "slugs": ["ai-refactor-table-per-type", "ai-written-tests-ci-cost", "claude-code-refactor-vscode-extension-lsp", "decorator-pattern-cache"],
    },
    {
        "title": "Claude Code 實測",
        "tone": "",
        "dek": "不轉述社群傳言，直接掃自己的日誌和帳單。36 天的 model 切換紀錄、連續 17 天的 cache TTL、三個月的帳單，<b>結論都從數字來。</b>",
        "slugs": ["claude-code-model-cost-efficiency", "claude-code-cache-ttl-17-days", "claude-code-3-month-billing-postmortem", "claude-code-model-picker-config"],
    },
    {
        "title": "自架網路",
        "tone": "is-signal",
        "dek": "Headscale 當控制伺服器、群暉 NAS 當跳板，在家裡架一套自己的 Tailscale。<b>人在外面，iPhone 也能連回家裡那台 Mac。</b>",
        "slugs": ["headscale-self-hosted-tailscale", "synology-tailscale-docker-subnet-router"],
    },
]


def vlen(t):
    # estimated length (in em) of a vertical-rl title: CJK upright = 1em, Latin sideways ~0.58em
    return sum(1 if ord(c) > 0x2e80 else (0.32 if c == " " else 0.68) for c in t) + 0.3


def feature(s):
    lead = posts[s["slugs"][0]]
    rest = [posts[x] for x in s["slugs"][1:]]
    items = "\n".join(
        f"""<li><a href="post.html" data-slug="{p['slug']}"><figure><img src="{cover(p['slug'])}" alt="" width="1024" height="576" loading="lazy" decoding="async"></figure><div><h5>{e(p['title'])}</h5><time datetime="{p['date']}">{dot_date(p['date'])}</time></div></a></li>"""
        for p in rest
    )
    return f"""<article class="feature {s['tone']}">
  <h3 class="feature-title" data-split style="--len:{vlen(s['title']):.2f}">{e(s['title'])}</h3>
  <div class="feature-body">
    <p class="feature-dek">{s['dek']}</p>
    <a class="feature-lead" href="post.html" data-slug="{lead['slug']}">
      <figure><img src="{cover(lead['slug'])}" alt="" width="1024" height="576" loading="lazy" decoding="async"></figure>
      <h4>{e(lead['title'])}</h4>
      <p>{e(lead['description'])}</p>
    </a>
    <ul class="feature-list">
      {items}
    </ul>
  </div>
</article>"""


def build_home():
    cats = data["categories"][:8]
    top = cats[0][1]
    cat_rows = "\n".join(
        f'<li><span class="name">{e(n)}</span><span class="bar"><i style="--v:{c / top:.3f}"></i></span><span class="n" data-count="{c}">{c}</span></li>'
        for n, c in cats
    )
    tags = data["topTags"][:16]
    tmax = tags[0][1]
    seen = set()
    tag_html = []
    for t, c in tags:
        key = t.lower().replace(" ", "-")
        if key in seen:
            continue
        seen.add(key)
        tag_html.append(f'<span style="--w:{(c / tmax) ** 1.2:.2f}">{e(t)}<sup>{c}</sup></span>')
    tag_html = "\n".join(tag_html)

    proj_rows = "\n".join(
        f"""<li><a class="proj-row" href="{e(p['url'])}"><span class="proj-name">{e(p['name'])}</span><span class="proj-desc">{e(p['description'])}</span><span class="proj-lang">{e(p['lang'])}</span><span class="proj-stars">{STAR}<span data-count="{p['stars']}">{p['stars']}</span><span class="sr-only"> 顆星</span></span></a></li>"""
        for p in projects[:8]
    )

    latest = data["posts"][:12]
    cards = []
    for i, p in enumerate(latest):
        kind = "card--lead" if i == 0 else ("card--side" if i in (1, 2) else "")
        cards.append(card(p, kind, lazy=i > 2, morph_static=(p["slug"] == MORPH), show_desc=True))
    cards = "\n".join(cards)

    features = "\n".join(feature(s) for s in SERIES)

    page = f"""<!doctype html>
<html lang="zh-Hant-TW">
<head>
<title>recca0120 技術筆記：測試、Laravel 與 AI 工具</title>
<meta name="description" content="recca0120 的技術筆記：Laravel、PHP、測試、DevOps 與 Claude Code 等 AI 工具的實測紀錄。">
{HEAD}
</head>
<body class="home">
<a class="skip" href="#main">跳到主要內容</a>
{nav()}
<main id="main">

<section class="hero wrap" aria-labelledby="hero-title">
  <div class="masthead" data-in>
    <span>recca0120 技術筆記</span>
    <span class="issue">最近更新 2026.12.26</span>
  </div>
  <h1 class="headline" id="hero-title" aria-label="測試，要替重構開路，不是擋路。">
    <span class="hl-line" aria-hidden="true"><span class="hl-inner" data-split>測試，要替重構</span></span>
    <span class="hl-line" aria-hidden="true"><span class="hl-inner" data-split><span class="hl-open"><span class="marker"></span>開路</span>，不是<span class="hl-block">擋路<span class="strike"></span></span><span class="tail">。</span></span></span>
  </h1>
  <div class="hero-foot">
    <div class="statement" data-in>
      <img src="../shared/avatar.png" alt="" width="52" height="52">
      <p>我是 <strong>recca0120</strong>，在台灣寫 Laravel 和 PHP 的後端工程師。從 2017 年開始記錄：怎麼寫出重構時不必跟著改的測試、怎麼讓 Claude Code 這類 AI 工具真的幫上忙，還有那些自己掃過日誌、量過數字才敢寫下的結論。</p>
    </div>
    <div class="term" data-in aria-label="終端機示意：用 Claude Code 重構後，測試一行沒改也全部通過">
      <div class="term-bar" aria-hidden="true"><span></span><span></span><span></span><em>~/legacy-orders</em></div>
      <p><span class="ps">❯</span> <span data-type>claude "重構訂單模組，測試先別動"</span></p>
      <p class="dim" data-out>  已修改 14 個檔案，tests/ 底下沒有任何變更</p>
      <p><span class="ps">❯</span> <span data-type>php artisan test --parallel</span></p>
      <p class="ok" data-out>  ✓ 全部綠燈，測試一行沒改，行為跟原本一樣</p>
      <p><span class="ps">❯</span> <span class="cursor"></span></p>
    </div>
  </div>
  <div class="scroll-cue" data-in aria-hidden="true"><span></span>往下讀</div>
</section>

<section class="sec colophon" id="about" aria-labelledby="colo-title">
  <div class="wrap">
    <header class="sec-head">
      <h2 class="sec-title" id="colo-title">版權頁</h2>
      <p class="sec-dek">九年寫下來，主題慢慢收斂成三件事：測試、Laravel，還有怎麼跟 AI 一起寫程式。下面是這本筆記到目前為止的樣子。</p>
    </header>
    <div class="colo-grid">
      <div class="colo-num">
        <span class="colo-big" data-count="{data['total']}">{data['total']}</span>
        <span class="colo-unit">篇技術筆記</span>
        <p class="colo-years"><span>{data['firstYear']}</span><span class="line" aria-hidden="true"></span><span>{data['lastYear']}</span></p>
        <p class="colo-note">PHP 和 Laravel 是本業，測試是寫最多也最常回頭改的主題。最近一年多了不少 AI 工具的實測，每篇都附上自己跑出來的數字。</p>
      </div>
      <div>
        <ol class="colo-cats" aria-label="文章分類與篇數">
{cat_rows}
        </ol>
        <p class="colo-tags" aria-label="常用標籤">
{tag_html}
        </p>
      </div>
    </div>
  </div>
</section>

<section class="sec series" id="series" aria-labelledby="series-title">
  <div class="wrap">
    <header class="sec-head">
      <h2 class="sec-title" id="series-title">專題</h2>
      <p class="sec-dek">三組長期追蹤的主題。每篇都能單獨讀，連著讀會看到同一個問題怎麼被一層層拆開。</p>
    </header>
  </div>
  <div class="series-pin">
    <div class="series-track">
{features}
    </div>
    <div class="series-progress" aria-hidden="true"><i></i></div>
  </div>
</section>

<section class="sec projects" id="oss" aria-labelledby="oss-title">
  <div class="wrap">
    <header class="sec-head">
      <h2 class="sec-title" id="oss-title">開源</h2>
      <p class="sec-dek">大多是 Laravel 套件，也有在 VS Code 裡跑 PHPUnit 和 Pest 的擴充套件。星數取自 GitHub。</p>
    </header>
    <ol class="proj-list">
{proj_rows}
    </ol>
  </div>
</section>

<section class="sec latest" id="posts" aria-labelledby="posts-title">
  <div class="wrap">
    <header class="sec-head">
      <h2 class="sec-title" id="posts-title">最新文章</h2>
      <p class="sec-dek">最近寫的十二篇。封面是每篇文章的題圖，點進去就是全文。</p>
    </header>
    <div class="post-grid">
{cards}
    </div>
    <a class="more-link" href="index.html#posts">看全部 {data['total']} 篇</a>
  </div>
</section>

</main>
{FOOT}
{SCRIPTS.format(page='home')}
</body>
</html>
"""
    (HERE / "index.html").write_text(page)


# ------------------------------------------------------------------ post
def clean_article(src):
    # headings: move the id from the nested anchor div onto the heading, drop the hover "#"
    def fix(m):
        lvl, text, hid = m.group(1), m.group(2).strip(), m.group(3)
        return f'<h{lvl} id="{hid}">{text}</h{lvl}>'

    src = re.sub(
        r'<h([2-4]) class="relative group">(.*?)\s*<div id="([^"]+)" class="anchor"></div>.*?</h\1>',
        fix, src, flags=re.S,
    )

    # the exported body closes every code block with one stray </div>: drop it
    src = re.sub(r'</table>\s*</div>\s*</div></div>', '</table></div></div>', src)

    # code blocks: add language label; tables: wrap for horizontal scroll
    def lang(m):
        block = m.group(0)
        lm = re.search(r'language-(\w+)', block)
        label = f'<span class="code-lang" aria-hidden="true">{lm.group(1)}</span>' if lm else ""
        return block.replace('<div class="highlight">', f'<div class="highlight" data-reveal>{label}', 1)

    src = re.sub(r'<div class="highlight">.*?</table>', lang, src, flags=re.S)
    src = re.sub(r'(?<!lntable">)<table>(.*?)</table>', r'<div class="table-wrap" data-reveal tabindex="0" role="region" aria-label="表格"><table>\1</table></div>', src, flags=re.S)
    src = src.replace("<blockquote>", "<blockquote data-reveal>")
    src = src.replace(' data-new-tab-note="在新分頁中開啟"', "")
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

    kicker = "".join(f'<li><a href="index.html#posts">{e(c)}</a></li>' for c in p["categories"])
    kicker += "".join(f'<li><a href="index.html#posts">{e(t)}</a></li>' for t in p["tags"][:3] if t not in p["categories"])
    nexts = "\n".join(card(posts[s], lazy=True, show_desc=False) for s in ["ai-written-tests-ci-cost", "claude-code-refactor-vscode-extension-lsp", "decorator-pattern-cache"])

    page = f"""<!doctype html>
<html lang="zh-Hant-TW">
<head>
<title>{e(p['title'])}｜recca0120 技術筆記</title>
<meta name="description" content="{e(p['description'])}">
{HEAD}
</head>
<body class="post-page">
<a class="skip" href="#article">跳到文章內容</a>
{nav(progress=True)}
<main id="main">
  <article>
    <header class="post-head wrap">
      <figure class="post-cover">
        <img src="{cover(MORPH)}" alt="一片發著綠光的立方體陣列，前方一顆被暖色光照亮的立方體" width="1024" height="576" fetchpriority="high">
      </figure>
      <ul class="post-kicker" data-in>{kicker}</ul>
      <h1 class="post-title">{e(p['title'])}</h1>
      <p class="post-dek" data-in>{e(p['description'])}</p>
      <div class="byline" data-in>
        <img src="../shared/avatar.png" alt="" width="40" height="40">
        <span class="who">recca0120</span>
        <span class="facts"><time datetime="{p['date']}">{dot_date(p['date'])}</time><span>約 {minutes} 分鐘</span></span>
      </div>
    </header>

    <div class="post-layout wrap">
      <aside class="toc" aria-label="文章目錄">
        <div class="toc-sticky">
          <details>
            <summary><span>目錄</span><span class="pct" aria-hidden="true">0%</span><span class="chev" aria-hidden="true"></span></summary>
            <nav><span class="toc-ind" aria-hidden="true"></span>{toc}</nav>
          </details>
        </div>
      </aside>
      <div class="prose" id="article" tabindex="-1">
{body}
        <section class="post-end" aria-labelledby="next-title">
          <h2 id="next-title">同一個專題</h2>
          <div class="post-grid">
{nexts}
          </div>
        </section>
      </div>
    </div>
  </article>
</main>
{FOOT}
{SCRIPTS.format(page='post')}
</body>
</html>
"""
    (HERE / "post.html").write_text(page)


# ------------------------------------------------------------------ chroma (light default, dark scoped)
def build_chroma():
    light = (SHARED / "chroma-light.css").read_text()
    dark = (SHARED / "chroma-dark.css").read_text()
    scoped = re.sub(r"(^|\})\s*(/\*[^*]*\*/\s*)?\.(chroma|bg)\b", lambda m: f"{m.group(1)}\n{m.group(2) or ''}html[data-theme=\"dark\"] .{m.group(3)}", dark, flags=re.M)
    (HERE / "css" / "chroma.css").write_text("/* light (default) */\n" + light + "\n/* dark, scoped */\n" + scoped)


build_chroma()
build_home()
build_post()
print("built index.html, post.html, css/chroma.css")
