---
name: tech-blog-writing
description: >-
  Guides writing and editing technical blog posts for recca0120.github.io (Hugo + Stack theme, bilingual zh-hant-tw + en).
  Covers article structure, SEO, frontmatter conventions, internal links via Hugo ref shortcode, plain blockquote callouts
  (for cross-post compatibility), humanized zh-hant writing style, embedding HTML slide decks, and the pre-publish
  confidentiality scan, build and live checks. Use this skill whenever the user writes, drafts, edits, translates,
  restructures or publishes any article on this blog — even if they don't explicitly say "blog post"
  (e.g. "幫我整理成一篇", "改寫這段", "翻成英文版", "附上簡報", "推上去").
allowed-tools: Read, Write, Edit, Bash, Glob, Grep
---

# 技術部落格文章撰寫規範

## 專案資訊

- Hugo + Stack 主題，設定檔在 `config/_default/` 下多個 `.toml`
- 文章：`content/post/{slug}/index.md`（中文，預設語言）與 `index.en.md`（英文）
- push 到 `main` 由 GitHub Actions 部署到 GitHub Pages，並同步到 dev.to
- 網址：https://recca0120.github.io/

## 參考文件：什麼時候讀

| 檔案 | 讀的時機 |
|---|---|
| `writing-style.md` | 動筆前。語氣、可讀性、開頭、callout、內部連結 |
| `frontmatter-reference.md` | 寫 frontmatter、定標題／description／slug／分類時 |
| `slides.md` | 文章要附簡報時 |
| `publish.md` | 寫完要發布時。保密掃描、建置、上線確認 |

相關 skill：`humanizer-zh`（去 AI 腔）、`blog-cover-image`（封面圖）、`threads-post-writing`（發布後的社群文案）。

## 寫作流程

1. 確認主題、目標讀者，以及使用者要的主線。使用者給了方向就照方向寫，不要被暫定的標題帶走
2. 定標題和 slug（見 `frontmatter-reference.md`）
3. 列出起承轉合的大綱，先給使用者看
4. 寫繁體中文初稿 `index.md`（一般 1,500-2,500 字）
5. 套用 humanizer-zh 檢查 AI 痕跡
6. 程式碼要可讀、有註解、可以直接複製執行；**不要放虛構的示範程式**，沒有真的程式碼就用文字講清楚
7. 加入相關文章的內部連結，以及文末的 `## 參考資源`
8. 寫英文版 `index.en.md`（完整翻譯，不是摘要）
9. 用 `blog-cover-image` 產封面圖
10. 照 `publish.md` 做保密掃描和建置檢查
11. 使用者同意後才 commit 和 push，push 完做上線確認

## 文章結構：起承轉合

每篇文章都要有清楚的敘事線。

- **起（問題或情境）**：直接描述狀況或目標，貼出錯誤訊息或觸發條件
- **承（原因分析）**：用一兩句話說明技術原因，貼關鍵原始碼片段
- **轉（解決方案）**：具體可操作的步驟，程式碼有語言標記和中文註解
- **合（補充）**：注意事項或替代方案。有就寫，沒有就不寫
- **參考資源**：見下方

經驗分享類的文章（例如回顧、數據分析）不一定有「解決方案」，但一樣要有主線：先講結論或數字，再講為什麼，最後講學到什麼。

## 參考資源區塊

文末固定加 `## 參考資源`，列出撰寫時實際參考過的官方文件、GitHub repo、教學：

```markdown
## 參考資源

- [官方文件標題](https://official-docs-url)
- [GitHub Repo 名稱](https://github.com/org/repo)
```

- 只列實際參考過的，不堆砌連結；連結文字用描述性短句
- 優先順序：官方文件 > GitHub repo > 官方部落格 > 其他教學
- 英文版連到同一份資源的英文頁（如果有）
- 2 到 8 個

## SEO

- H1 包含主要關鍵字，前 100 字內出現主要關鍵字
- `description` 150-160 字元，包含關鍵字和價值主張
- 相關文章之間互相連結，用描述性錨點文字

## 介紹套件

- 首次提到套件時附官方連結（GitHub、npm、Packagist 等）
- 文章深度使用的套件加進 `tags`
- 要附安裝指令

## 用 Agent 批次處理

- 一次改很多篇時用 Agent tool 並行，每個 agent 10-15 篇
- model 至少用 `sonnet`，不要用 `haiku`
- 翻譯交給 agent 時，完成後一樣要跑保密掃描，並抽查專有名詞有沒有被翻錯
