# 發布前檢查與上線確認

文章寫完、使用者同意發布之後才走這份。commit 和 push 都要使用者明確說要。

## 公開內容的保密規則

這個 repo 是公開的，文章還會同步到 dev.to，一旦發出去就收不回來。

- 不出現真實的專案名稱、公司、網域、IP、子網段、金鑰、同事的名字或 GitHub 帳號、真實的資料表／欄位名稱、站台代碼
- 範例一律用假值（`example.com`、`10.0.0.0/24`、`orders`）
- 數字可以用，但不能讓人從數字反推出是哪個專案
- 跑掃描腳本，有命中就逐筆改寫，不要用加白名單的方式繞過：

```bash
.claude/skills/tech-blog-writing/scripts/scan-sensitive.sh content/post/{slug}            # 有簡報再加 static/slides/{slug}
```

字詞清單在 repo 外的 `~/.config/recca-blog/sensitive-terms.txt`，**不要把清單內容寫進 repo 裡的任何檔案**，因為清單本身就會透露不該公開的資訊。exit 0 是通過、1 是有命中、2 是掃描本身失敗（找不到清單、路徑讀不到）。exit 2 時要先修好再掃，或問使用者，不能當成通過。

## 建置

```bash
date                                     # date 欄位不能晚於現在，見 frontmatter-reference.md
hugo --gc --minify -d "$(mktemp -d)"   # 輸出到 repo 外的暫存目錄，不要污染 public/
git checkout -- assets/jsconfig.json     # hugo 建置會改寫它，不要 commit
```

- `.claude/settings.json` 不要 commit
- 本機預覽用 `hugo server`；未來時間的文章不會出現，看不到時先檢查 date

## 上線確認

push 到 `main` 之後：

1. GitHub Actions 的「Deploy Hugo site to Pages」和「Cross-post to dev.to」都要成功（`gh run list --limit 5`）
2. 中文、英文頁都要回 200：`/{yyyy}/{mm}/{dd}/{slug}/`、`/en/{yyyy}/{mm}/{dd}/{slug}/`
3. 有簡報的話，`/slides/{slug}/` 和裡面引用的圖也要回 200
4. 開 dev.to 的文章確認 ref 連結有被換成絕對網址、圖片有出來
