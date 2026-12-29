# 設計層（design layer）

editorial 是共用的基礎：所有頁面類型、搜尋、GA 事件、render hook、i18n、SEO、RSS 都在這裡。其他設計（`themes/aurora`、`terminal`、`blueprint`、`neon`、`physics`）是疊在它上面的一層，只放要覆蓋的檔案：

```toml
# config/<設計>/hugo.toml
theme = ["<設計>", "editorial"]
```

```bash
hugo server -e <設計>                    # 預覽
hugo --gc --minify -e <設計> -d <輸出>    # 建置
```

同路徑的檔案，設計層優先；沒覆蓋的沿用 editorial。所以 editorial 修一次（例如 GA），每個設計都會拿到。

## 可以覆蓋的

| 檔案 | 用途 |
|---|---|
| `assets/css/design.css` | 接在 editorial 的 CSS 之後載入。配色（覆蓋 `tokens.css` 的變數，淺色和 `html[data-theme="dark"]` 都要）、字型、版面 |
| `layouts/_partials/head/fonts.html` | 字型的載入（預設是 Google Fonts 的 Noto Serif TC / Noto Sans TC / JetBrains Mono） |
| `layouts/home.html` | 首頁的區塊與排版 |
| `layouts/_partials/nav.html`、`footer.html`、`card.html`、`headline.html` | 導覽列、頁尾、文章卡片、標題 |
| `layouts/_partials/post/article.html` | 文章頁的版面 |
| `assets/js/pages/home.js`、`pages/post.js` | 首頁、文章頁的動態效果（`export function initHome()` / `initPost()`） |
| `layouts/_partials/design/scripts.html` | 設計自己的大型 bundle（WebGL、Three.js、Matter.js），依頁面類型載入，不要打包進每頁都載入的 main.js |

不要覆蓋：`baseof.html`、`head.html` 與 `head/` 底下其他檔案、`scripts.html`、`search-palette.html`、`_markup/` 的 render hook、`assets/js/main.js` 與 `lib/`。要改這些代表 editorial 該多一個覆蓋點，先改 editorial。

## 必須保留的結構

JS 與 GA 事件靠這些 class 和屬性運作，覆蓋模板時要原樣保留：

| 位置 | 需要的 |
|---|---|
| `<body>` | `is-home`、`is-post` 等（baseof 產生） |
| 首頁 | 每個區塊是 `main` 底下的 `<section>`，帶 `id`（`about`、`series`、`oss`、`posts`；hero 沒有 id 時用 class `hero`）。`section_view`、`select_content` 用它們分區 |
| 導覽列 | `.nav`、`.nav .progress`（閱讀進度條）、`.theme-btn`、`.motion-btn`、`[data-search-open]`、`.nav-menu`（`<details>`，含 `summary`） |
| 文章 | `.post .prose`（內文；`read_progress` 以它計算）、`.toc details`、`.toc .pct`、`.toc a`、`[data-copy-link]`、`[data-giscus]` |
| 程式碼 | render hook 產生的 `.code`、`.code-lang`、`.code-copy`，不要改 |
| 文章卡片 | `a[data-vt]`（返回時的卡片轉場） |

## 動態效果

- 讀者可以關掉動態效果（導覽列的開關、`?motion=off`）。關掉時 `<html>` 有 `no-motion` class，JS 裡 `reduced`（`lib/motion.js`）為 true。
- 設計自己的特效（canvas、WebGL、物理）在 `reduced` 時不要啟動，畫面要有靜態的樣子，內容不能藏在特效後面。
- 特效只跑在看得到的時候：離開畫面或分頁隱藏時暫停（`IntersectionObserver`、`visibilitychange`）。
- 大型套件放在 `assets/vendor/<套件>/`，記下版本（`VERSIONS.txt`），不從 CDN 載入。

## 檢查

- `hugo --gc --minify -e <設計>` 沒有錯誤與警告
- 首頁、文章頁、列表、分類、標籤、彙整、搜尋、404，淺色與深色、手機寬度與桌機寬度都看過
- 關掉動態效果時，所有內容都看得到
- 開發者工具的 console 沒有錯誤
