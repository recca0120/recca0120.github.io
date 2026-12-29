# 在文章裡附簡報

文章配一份分享用的簡報時，用原生 HTML，不要轉成圖片或 PDF：可以全螢幕播放、文字可以搜尋和複製，也不會糊。

## 放哪裡

```
static/slides/{slug}/
├── index.html     # 單一檔案的簡報，CSS／JS 內嵌
└── *.png          # 簡報引用的圖，用相對路徑
```

- 放 `static/` 而不是 page bundle：Hugo 會原樣輸出，網址固定是 `/slides/{slug}/`，不受文章 permalink 影響
- 簡報的 `{slug}` 跟文章的 slug 一樣，方便對照

## 嵌進文章

goldmark 有開 unsafe，raw HTML 可以直接寫：

```html
<div style="position:relative;width:100%;aspect-ratio:16/10;margin:1.5rem 0;border-radius:8px;overflow:hidden;background:#111318">
<iframe src="/slides/{slug}/" title="{標題}（簡報）" loading="lazy" allow="fullscreen" allowfullscreen style="position:absolute;inset:0;width:100%;height:100%;border:0"></iframe>
</div>

> 簡報可以[另開新頁全螢幕觀看](https://recca0120.github.io/slides/{slug}/)。用 ← → 換頁，F 全螢幕。
```

iframe 下面那行 blockquote 一定要用**絕對網址**。dev.to 會把 iframe 拿掉，沒有這行連結，dev.to 的讀者就看不到簡報。

中英文版都要嵌。

## GA

簡報是 `static/` 裡的獨立 HTML，不會套用 theme 的 GA，要自己加。照現有兩份簡報的寫法（`static/slides/ai-refactoring-after-letting-go/index.html`）：

- `</head>` 前放 GA 的載入程式，只在 `location.hostname === 'recca0120.github.io'` 時 `gtag('config', …)` 並立即以 async 載入 gtag.js（不要延後到 load 之後，會漏算很快離開的瀏覽），本機預覽不送資料
- 切換頁面的函式裡送 `gtag('event', 'slide_view', { deck: '{slug}', slide: 頁碼, slides: 總頁數 })`，同一頁重複顯示不重送

## 檢查

- 每一頁都要看過，不要只看第一頁：用 Chrome headless `--print-to-pdf` 輸出，再轉成縮圖拼成總覽圖逐張看，抓文字溢出、換行、跑版
- 簡報裡的文字一樣要跑敏感字掃描（見 `publish.md`）
- 簡報裡的數字要跟文章一致
- 正式網域以外打開時，dataLayer 裡有 `slide_view`，但不會載入 gtag.js
