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

## 檢查

- 每一頁都要看過，不要只看第一頁：用 Chrome headless `--print-to-pdf` 輸出，再轉成縮圖拼成總覽圖逐張看，抓文字溢出、換行、跑版
- 簡報裡的文字一樣要跑敏感字掃描（見 `publish.md`）
- 簡報裡的數字要跟文章一致
