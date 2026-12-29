#!/usr/bin/env python3
"""Build index.html + post.html for mockup B (Cyber Terminal).
Inlines shared data and the article body so cross-document view
transitions capture complete pages. Run: python3 build.py"""
import html
import json
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent
SHARED = HERE.parent / "shared"
data = json.loads((SHARED / "data.json").read_text())
projects = json.loads((SHARED / "projects.json").read_text())
article = (SHARED / "article.html").read_text()
posts = {p["slug"]: p for p in data["posts"]}
e = html.escape
AI = "ai-refactor-table-per-type"

SERIES = [
    {
        "branch": "series/ai-testing",
        "title": "AI 時代的測試",
        "desc": "AI 寫程式很快，測試卻常寫在不該寫的地方。這組文章從接手專案的 commit 紀錄出發，看 AI 寫的測試怎麼把 CI 拖垮、怎麼把壞設計複製進測試，以及怎麼讓測試走在重構前面。",
        "slugs": ["claude-code-refactor-vscode-extension-lsp", AI, "ai-written-tests-ci-cost", "decorator-pattern-cache"],
        "lead": True,
    },
    {
        "branch": "series/claude-code-logs",
        "title": "Claude Code 實測",
        "desc": "不看宣傳，看日誌。掃了幾個月的 session 紀錄和帳單，確認 model 切換、cache TTL 和社群省錢建議到底有沒有用。",
        "slugs": ["claude-code-model-cost-efficiency", "claude-code-model-picker-config", "claude-code-cache-ttl-17-days", "claude-code-3-month-billing-postmortem"],
    },
    {
        "branch": "series/homelab-vpn",
        "title": "自架網路",
        "desc": "用群暉 NAS 加 Headscale 自己架 Tailscale，出門在外也能連回家裡那台 Mac。",
        "slugs": ["headscale-self-hosted-tailscale", "synology-tailscale-docker-subnet-router"],
    },
]
LANG_COLOR = {"PHP": "#8892bf", "TypeScript": "#3178c6", "JavaScript": "#e9d44d"}

ICON_SEARCH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>'

FONTS = (
    '<link rel="preconnect" href="https://fonts.googleapis.com">'
    '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>'
    '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans:wght@400;500;600;700&family=IBM+Plex+Sans+TC:wght@400;500;600;700&display=swap">'
)

# Registered in <head> so pagereveal is caught before first render.
VT_HEAD = """<script>
(function () {
  var R = document.documentElement; R.classList.add('js');
  try {
    var m = new URLSearchParams(location.search).get('motion');
    if (m) sessionStorage.setItem('motion', m);
    if (sessionStorage.getItem('motion') === 'on') R.classList.add('force-motion');
  } catch (_) {}
  function mark(e) {
    if (!e.viewTransition) return;
    R.classList.add('vt-on');
    e.viewTransition.finished.finally(function () { R.classList.remove('vt-on'); });
  }
  addEventListener('pageswap', mark);
  addEventListener('pagereveal', function (e) {
    if (!e.viewTransition) return;
    mark(e);
    var act = window.navigation && navigation.activation;
    var from = act && act.from ? act.from.url : '';
    if (R.dataset.page === 'home' && /post\\.html/.test(from)) {
      e.viewTransition.types.add('back');
      var s = sessionStorage.getItem('vt-slug');
      if (s && s !== 'ai-refactor-table-per-type') {
        document.querySelectorAll('[data-vt]').forEach(function (el) { el.style.viewTransitionName = 'none'; });
      }
    }
  });
})();
</script>"""


def cover(slug):
    return f"../shared/covers/{slug}.jpg"


def topbar(page):
    cur = lambda p: ' aria-current="page"' if p == page else ""
    readout = (
        '<span class="readout mono" aria-hidden="true">ai-refactor-table-per-type.md <b id="readout-p">0%</b></span>'
        if page == "post" else ""
    )
    return f"""<header class="topbar">
  <div class="topbar__in">
    <a class="brand" href="index.html" aria-label="recca0120 技術筆記 首頁"><span class="brand__dir">~/</span>recca0120<span class="cursor" aria-hidden="true"></span></a>
    <nav class="nav" aria-label="主要導覽">
      <a href="index.html#latest"{cur('home')}>文章</a>
      <a href="index.html#series">系列</a>
      <a href="index.html#projects">專案</a>
      <a href="index.html#about">關於</a>
    </nav>
    <div class="topbar__right">
      {readout}
      <a class="lang-switch" href="#" hreflang="en" title="English version">EN</a>
      <button class="kbd-btn" type="button" data-open-palette aria-label="搜尋文章（⌘K）">{ICON_SEARCH}<span class="kbd-btn__label">搜尋文章</span><kbd>⌘K</kbd></button>
    </div>
  </div>
</header>"""


def palette():
    jumps = [
        {"t": "首頁", "u": "index.html#top", "m": "~/"},
        {"t": "系列文章", "u": "index.html#series", "m": "git log"},
        {"t": "開源專案", "u": "index.html#projects", "m": "gh repo list"},
        {"t": "最新文章", "u": "index.html#latest", "m": "ls -t"},
    ]
    items = [{"s": p["slug"], "t": p["title"], "d": p["date"], "k": " ".join(p["tags"] + p["categories"])} for p in data["posts"]]
    payload = json.dumps({"jumps": jumps, "posts": items}, ensure_ascii=False).replace("</", "<\\/")
    return f"""<dialog class="palette" id="palette" aria-label="搜尋文章">
  <div class="palette__input"><span class="ps" aria-hidden="true">›</span><input id="pal-q" type="text" role="combobox" aria-expanded="true" aria-controls="pal-list" aria-autocomplete="list" placeholder="輸入關鍵字，例如 phpunit、cache、tailscale" autocomplete="off" spellcheck="false"></div>
  <ul class="palette__list" id="pal-list" role="listbox" aria-label="搜尋結果"></ul>
  <div class="palette__foot" aria-hidden="true"><span><kbd>↑</kbd><kbd>↓</kbd>選擇</span><span><kbd>Enter</kbd>開啟</span><span><kbd>Esc</kbd>關閉</span></div>
</dialog>
<script type="application/json" id="palette-data">{payload}</script>"""


def footer():
    return f"""<footer class="foot" id="about">
  <div class="wrap foot__in">
    <div class="term foot__term">
      <div class="term__bar"><span class="tab">zsh</span><span class="grow"></span><span>~/recca0120</span></div>
      <div class="term__body">
        <p><span class="ps">$</span> exit</p>
        <p class="out">logout</p>
        <p class="out">感謝讀到這裡。有問題或想討論，GitHub 上開 issue 最快找到我。</p>
        <p class="dim">[程序已結束，代碼 0]</p>
      </div>
    </div>
    <div class="foot__about">
      <img src="../shared/avatar.png" width="52" height="52" alt="" loading="lazy">
      <div>
        <p>recca0120，住在台灣的後端工程師。寫 Laravel 和 PHP，維護幾個開源套件，近幾年把很多時間花在測試策略上，最近則是在真實專案裡驗證 AI 寫程式到底省了什麼、又多了什麼。</p>
        <div class="foot__links"><a href="https://github.com/recca0120">GitHub</a><a href="#">RSS</a><a href="#">所有文章</a><a href="#" hreflang="en">English</a></div>
      </div>
    </div>
    <p class="foot__copy">© {data['firstYear']}–{data['lastYear']} recca0120</p>
  </div>
</footer>"""


def head(title, desc, page, extra=""):
    return f"""<!DOCTYPE html>
<html lang="zh-Hant-TW" data-page="{page}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{e(title)}</title>
<meta name="description" content="{e(desc)}">
<meta name="color-scheme" content="dark">
<meta name="theme-color" content="#060a11">
{VT_HEAD}
{FONTS}
<link rel="stylesheet" href="css/site.css">
{extra}
</head>"""


# ------------------------------------------------------------------ home
def card(p, i):
    is_ai = p["slug"] == AI
    vt_c = ' data-vt="cover"' if is_ai else ""
    vt_t = ' data-vt="title"' if is_ai else ""
    eager = 'fetchpriority="high"' if i == 0 else 'loading="lazy"'
    return f"""<li class="rv" style="--i:{i % 3}"><article class="card" data-slug="{p['slug']}">
  <a class="card__link" href="post.html">
    <div class="card__media"><img{vt_c} src="{cover(p['slug'])}" width="1024" height="576" alt="" {eager} decoding="async"></div>
    <div class="card__body">
      <p class="card__meta"><time datetime="{p['date']}">{p['date']}</time><span class="card__cat">{e(p['categories'][0])}</span></p>
      <h3 class="card__title"{vt_t}>{e(p['title'])}</h3>
      <p class="card__desc">{e(p['description'])}</p>
    </div>
  </a>
</article></li>"""


def graph(slugs, here=None):
    out = []
    for k, s in enumerate(slugs):
        p = posts[s]
        mark = ""
        if here == s:
            mark = '<span class="head">你在這裡</span>'
        elif k == 0:
            mark = '<span class="head">HEAD</span>'
        cls = ' class="here"' if here == s else ""
        out.append(
            f'<li{cls} data-slug="{s}"><a href="post.html"><span class="graph__node" aria-hidden="true"></span>'
            f'<time datetime="{p["date"]}">{p["date"]}{mark}</time><span class="graph__title">{e(p["title"])}</span></a></li>'
        )
    return '<ol class="graph">' + "".join(out) + "</ol>"


def series_html():
    out = []
    for i, s in enumerate(SERIES):
        lead = s.get("lead")
        cov = ""
        if lead:
            first = s["slugs"][0]
            cov = f'<a class="series__cover" href="post.html" tabindex="-1" aria-hidden="true" data-slug="{first}"><img src="{cover(first)}" width="1024" height="576" alt="" loading="lazy" decoding="async"></a>'
        out.append(f"""<article class="series rv{' series--lead' if lead else ''}" style="--i:{i}">
  {cov}
  <div class="series__body">
    <p class="series__branch">{s['branch']}<span>{len(s['slugs'])} 篇</span></p>
    <h3>{s['title']}</h3>
    <p class="series__desc">{s['desc']}</p>
    {graph(s['slugs'])}
  </div>
</article>""")
    return "\n".join(out)


def runner_html():
    cats = data["categories"]
    mx = cats[0][1]
    lines = [f'<p class="first"><span class="ps">$</span> ./vendor/bin/pest --profile ~/notes</p>']
    for i, (name, n) in enumerate(cats):
        lines.append(
            f'<p class="line" style="--i:{i}"><span class="pass">PASS</span><span class="cat">{e(name)}</span>'
            f'<span class="bar" aria-hidden="true"><i style="--v:{n / mx:.3f}"></i></span><span class="n">{n}</span></p>'
        )
    k = len(cats)
    assertions = sum(n for _, n in cats)
    years = int(data["lastYear"]) - int(data["firstYear"])
    lines.append(f'<p class="gap" style="--i:{k}"></p>')
    lines.append(f'<p class="sum" style="--i:{k + 1}"><span class="k">Tests:</span><span><span class="ok">{data["total"]} passed</span> <span class="dim">({assertions} assertions)</span></span></p>')
    lines.append(f'<p class="sum" style="--i:{k + 2}"><span class="k">Range:</span><span>{data["firstYear"]} → {data["lastYear"]}</span></p>')
    lines.append(f'<p class="sum" style="--i:{k + 3}"><span class="k">Duration:</span><span>{years} 年，還在跑<span class="cursor" aria-hidden="true"></span></span></p>')
    return "\n".join(lines)


def repos_html():
    mx = projects[0]["stars"]
    out = []
    for i, r in enumerate(projects):
        cmd = ""
        if i == 0:
            cmd = '<p class="repo__cmd"><b>$</b> 在瀏覽器裡直接跑 <b>php artisan</b>，這個部落格的終端機風格，某種程度也是從它來的。</p>'
        out.append(f"""<li><a class="repo" href="{r['url']}">
  <span class="repo__name">{e(r['name'])}</span>
  <span class="repo__meta"><span class="lang" style="--c:{LANG_COLOR.get(r['lang'], '#45d6c9')}">{e(r['lang'])}</span><span class="stars">★ {r['stars']}</span></span>
  <p class="repo__desc">{e(r['description'])}</p>
  {cmd}
  <span class="repo__bar" aria-hidden="true"><i style="--v:{r['stars'] / mx:.3f}"></i></span>
</a></li>""")
    return "\n".join(out)


def tags_html():
    return "".join(f'<li><a href="#">#{e(t)}<span>{n}</span></a></li>' for t, n in data["topTags"][:14])


def build_home():
    latest = data["posts"][:12]
    total = data["total"]
    doc = head(
        "recca0120 技術筆記",
        "recca0120 的技術筆記：Laravel、PHP、測試、DevOps，以及把 AI 寫程式工具帶進真實專案的實測。",
        "home",
        '<link rel="expect" href="#latest-end" blocking="render">\n'
        '<link rel="preload" as="image" href="../shared/covers/ai-refactor-table-per-type.jpg">\n'
        '<script type="importmap">{"imports":{"three":"https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js","three/addons/":"https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/"}}</script>',
    )
    body = f"""<body>
<a class="skip" href="#main">跳到主要內容</a>
<div class="vt-beam" aria-hidden="true"></div>
{topbar('home')}
<main id="main">
<section class="hero" id="top" aria-labelledby="hero-title">
  <div class="hero__stage" aria-hidden="true">
    <img class="hero__poster" src="../shared/covers/ai-refactor-table-per-type.jpg" width="1024" height="576" alt="" fetchpriority="high">
    <canvas id="matrix"></canvas>
    <div class="hero__shade"></div>
    <div class="hero__scan"></div>
  </div>
  <div class="hero__content wrap">
    <div class="hero__inner">
      <div class="hero__who">
        <img src="../shared/avatar.png" width="44" height="44" alt="">
        <div><b>recca0120</b><span>後端工程師，在台灣寫 Laravel 與測試</span></div>
      </div>
      <h1 class="hero__title" id="hero-title">測試要<span class="g">擋得住</span>重構，<br><em>AI 寫的</em>也一樣。</h1>
      <p class="hero__lede">這裡是我的技術筆記。從 2017 年寫到現在，主題是 Laravel、PHP、測試替身、DevOps，還有把 Claude Code 放進真實專案後，從 commit 紀錄裡挖出來的教訓。</p>
      <div class="term hero__term">
        <div class="term__bar"><span class="tab">zsh</span><span class="grow"></span><span>~/recca0120</span></div>
        <div class="term__body">
          <p><span class="ps">$</span> <span data-line="whoami" data-speed="60"></span></p>
          <p class="out"><span data-line="recca0120：寫後端，也負責寫會失敗的測試。" data-speed="22"></span></p>
          <p><span class="ps">$</span> <span data-line="tail -n 1 notes.log" data-speed="45"></span></p>
          <p class="out"><span data-line="把 VS Code 擴充套件重構成 LSP，303 個 expect 一個都沒改。" data-speed="22"></span><span class="cursor" aria-hidden="true"></span></p>
        </div>
      </div>
      <div class="hero__cta">
        <a class="btn btn--primary" href="#latest">讀最新文章</a>
        <button class="btn btn--ghost" type="button" data-open-palette>搜尋全部 {total} 篇 <kbd>⌘K</kbd></button>
      </div>
    </div>
  </div>
  <div class="hero__status" aria-hidden="true">
    <div class="wrap">
      <span class="runline">Tests: <b id="t-pass">0</b> passed, <span class="amber">1 focused</span></span>
      <span class="hint">拖曳旋轉矩陣，點任一方塊重跑測試</span>
    </div>
  </div>
</section>

<section class="section" id="stats" aria-labelledby="stats-title">
  <div class="wrap stats">
    <header class="sec-head">
      <p class="cmd" data-type="cat ~/notes/README.md"><span class="ps">$</span> <span class="typed"></span></p>
      <h2 id="stats-title">九年、{total} 篇，<br>大多在處理「怎麼驗證它是對的」</h2>
      <p class="sec-desc">一開始記的是 Laravel 套件和部署踩雷，後來測試越寫越多，變成這個部落格最常出現的主題。這兩年多了 AI：不是介紹工具，而是拿日誌和帳單去驗證它在專案裡的實際表現。</p>
      <ul class="tags" aria-label="常用標籤">{tags_html()}</ul>
    </header>
    <div class="term runner" role="img" aria-label="文章分類統計：共 {total} 篇，最多的是 PHP 31 篇、Testing 27 篇、Laravel 24 篇、DevOps 23 篇">
      <div class="term__bar"><span class="tab">pest</span><span class="grow"></span><span>{data['firstYear']}–{data['lastYear']}</span></div>
      <div class="term__body">
{runner_html()}
      </div>
    </div>
  </div>
</section>

<section class="section" id="series" aria-labelledby="series-title">
  <div class="wrap">
    <header class="sec-head">
      <p class="cmd" data-type="git log --graph --oneline series/*"><span class="ps">$</span> <span class="typed"></span></p>
      <h2 id="series-title">系列文章</h2>
      <p class="sec-desc">同一個問題常常要寫好幾篇才講得完。這幾條分支從第一篇讀到最新一篇，脈絡最完整。</p>
    </header>
    <div class="series-grid">
{series_html()}
    </div>
  </div>
</section>

<section class="section" id="projects" aria-labelledby="projects-title">
  <div class="wrap">
    <header class="sec-head">
      <p class="cmd" data-type="gh repo list recca0120 --source --sort stars --limit 10"><span class="ps">$</span> <span class="typed"></span></p>
      <h2 id="projects-title">開源專案</h2>
      <p class="sec-desc">大部分是工作上遇到、找不到現成解法才動手寫的 Laravel 套件和開發工具，有些已經維護超過八年。</p>
    </header>
    <ul class="repos">
{repos_html()}
    </ul>
  </div>
</section>

<section class="section" id="latest" aria-labelledby="latest-title">
  <div class="wrap">
    <header class="sec-head sec-head--row">
      <div>
        <p class="cmd" data-type="ls -t ~/posts | head -12"><span class="ps">$</span> <span class="typed"></span></p>
        <h2 id="latest-title">最新文章</h2>
      </div>
      <a class="text-link" href="#">看全部 {total} 篇</a>
    </header>
    <ul class="cards">
{chr(10).join(card(p, i) for i, p in enumerate(latest))}
    </ul>
    <span id="latest-end"></span>
  </div>
</section>
</main>
{footer()}
{palette()}
<script type="module" src="js/site.js"></script>
</body>
</html>
"""
    (HERE / "index.html").write_text(doc + body)


# ------------------------------------------------------------------ post
def process_article(src):
    toc = []

    def head_sub(m):
        level, text, hid = m.group(1), m.group(2).strip(), m.group(3)
        toc.append((level, text, hid))
        cur = '<span class="hcur" aria-hidden="true"></span>' if level == "2" else ""
        return f'<h{level} id="{hid}">{text}{cur}</h{level}>'

    src = re.sub(r'<h([23]) class="relative group">(.*?)<div id="([^"]+)" class="anchor"></div>.*?</h\1>', head_sub, src, flags=re.S)

    def code_sub(m):
        block = m.group(0)
        lang = re.search(r'data-lang="([^"]+)"', block)
        lang = lang.group(1) if lang else "text"
        n = block.count('class="lnt"')
        block = re.sub(r"\s*</div>\s*</div></div>$", "</div></div>", block)
        return (
            f'<figure class="code-pane"><div class="code-pane__bar"><span class="lang">{lang}</span>'
            f'<span class="lines">{n} 行</span><button class="copy" type="button">複製</button></div>{block}</figure>'
        )

    src = re.sub(r'<div class="highlight">.*?</table>\s*</div>\s*</div></div>', code_sub, src, flags=re.S)
    src = re.sub(r"<table>.*?</table>", lambda m: f'<div class="table-wrap" tabindex="0" role="region" aria-label="表格">{m.group(0)}</div>', src, flags=re.S)
    return src.strip(), toc


def build_post():
    p = posts[AI]
    body_html, toc = process_article(article)
    text = re.sub(r"<[^>]+>", "", body_html)
    minutes = max(1, round(len(re.sub(r"\s", "", text)) / 450))
    h2n = sum(1 for t in toc if t[0] == "2")

    def toc_list(mobile=False):
        items = []
        for level, t, hid in toc:
            cls = ' class="sub"' if level == "3" else ""
            items.append(f'<li{cls}><a href="#{hid}">{t}</a></li>')
        return "<ol>" + "".join(items) + "</ol>"

    i = SERIES[0]["slugs"].index(AI)
    nxt = posts[SERIES[0]["slugs"][i + 1]]
    doc = head(
        p["title"] + "｜recca0120 技術筆記",
        p["description"],
        "post",
        '<link rel="stylesheet" href="../shared/chroma-dark.css">\n<link rel="expect" href="#post-title" blocking="render">',
    )
    tags = "".join(f'<a href="#">#{e(t)}</a>' for t in p["tags"])
    cats = "".join(f'<span class="chip">{e(c)}</span>' for c in p["categories"])
    body = f"""<body class="page-post">
<a class="skip" href="#prose">跳到文章內容</a>
<div class="vt-beam" aria-hidden="true"></div>
{topbar('post')}
<div class="progress" aria-hidden="true"><span></span></div>
<main class="post">
  <div class="post__grid">
    <figure class="post__cover"><img data-vt="cover" src="{cover(AI)}" width="1024" height="576" alt="" fetchpriority="high"></figure>
    <header class="post__head">
      <p class="crumbs"><a href="index.html">~</a>/<a href="index.html#series">series/ai-testing</a>/{AI}.md</p>
      <h1 class="post__title" id="post-title" data-vt="title">{e(p['title'])}</h1>
      <p class="post__lede">{e(p['description'])}</p>
      <div class="post__meta"><time datetime="{p['date']}">{p['date']}</time><span>約 {minutes} 分鐘</span>{cats}<span class="tagrow">{tags}</span></div>
    </header>
    <aside class="toc" aria-label="文章目錄">
      <div class="toc__in">
        <p class="toc__head">$ grep -n '^##' post.md</p>
        {toc_list()}
        <p class="toc__sum"><span><b id="toc-pass">0/{h2n}</b> passed</span><span id="toc-pct">0%</span></p>
      </div>
    </aside>
    <details class="toc-m">
      <summary>目錄<span>{h2n} 節</span></summary>
      {toc_list(True)}
    </details>
    <article class="prose" id="prose">
{body_html}
    </article>
    <footer class="post__end">
      <div class="term done">
        <div class="term__bar"><span class="tab">pest</span><span class="grow"></span><span>ReadingTest.php</span></div>
        <div class="term__body">
          <p><span class="ps">$</span> pest --filter=讀完這篇</p>
          <p><span class="pass">PASS</span> <span class="out">讀完〈AI 重構舊系統會連壞設計一起複製〉</span></p>
          <p class="out">Tests: <span style="color:var(--emerald)">1 passed</span>　下一篇在系列裡等你。<span class="cursor" aria-hidden="true"></span></p>
        </div>
      </div>
      <nav class="series-box" aria-label="系列：AI 時代的測試">
        <p class="series__branch">series/ai-testing<span>{len(SERIES[0]['slugs'])} 篇</span></p>
        <h2>AI 時代的測試</h2>
        {graph(SERIES[0]['slugs'], here=AI)}
      </nav>
    </footer>
  </div>
</main>
{footer()}
{palette()}
<script type="module" src="js/site.js"></script>
<script type="module" src="js/post.js"></script>
</body>
</html>
"""
    (HERE / "post.html").write_text(doc + body)


build_home()
build_post()
print("built index.html, post.html")
