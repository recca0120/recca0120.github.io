# Threads 貼文：依據與出處

整理於 2026-12-29。Threads 的排序系統常常調整（Meta 自己說模型和訊號「經常變動」），超過半年要重新查一次。

## 官方（Meta）

**[Learn How to Make Your Posts Go Further on Threads](https://about.fb.com/news/2026/12/how-to-make-your-posts-go-further-on-threads/)**（Meta Newsroom，2026-12-07）

- 排序會用貼文的主題、格式，以及使用者過去按讚、回覆的紀錄。「No single signal determines whether someone sees your post.」
- 「How your post performs early impacts whether it's recommended more widely.」
- 「Replies are posts in their own right.」回覆可以被推給沒追蹤你、也沒追蹤原作者的人。好的回覆是補一個有用的細節、一段親身經驗或不同的觀點。
- 建議：分享自己的觀點、用心回覆、寫得具體（「A post that resonates with a small, interested audience can be recommended more widely」）、加一個相關的主題標籤、熱門話題要趁早表態。
- 不保證任何一則能觸及多少人；一般人的動態有上千則候選，平均只看幾十則。

**[Threads 創作者指南](https://creators.instagram.com/threads)**（Meta，資料來自 2024 上半年 30 天的內部分析，相關性而非因果）

- 會限制推薦的：非原創內容，以及使用者普遍不喜歡的內容，包括標題黨、誘導互動（engagement bait）、抽獎活動推廣。
- 「Higher post frequency is linked to higher views per post」，建議每週至少 2 到 5 則。
- 有文字的圖片、影片、輪播貼文，表現明顯比沒有文字的好。
- 幽默的內容瀏覽數較高。
- 「Replies account for almost half of the views on Threads.」
- 能引發對話的內容比較容易被推薦。
- 週末發文可能互動較高，但要看自己的洞察報告。
- 頂尖創作者會為 Threads 另外寫文字，不直接轉貼。

**[Threads Feed 排序說明](https://transparency.meta.com/features/explaining-ranking/ig-threads-feed/)**（Meta 透明度中心，2026-12-14 更新）

- 三步驟：收集候選、讀取訊號、依預測價值排序。
- 預測項目包括：按讚、回覆、分享、滑過、追蹤作者、封鎖／靜音／檢舉、截圖、停留時間。
- 貼文層級的訊號包括：被看過幾次、按讚數、過去一個月被快速滑過的頻率、上週非追蹤者的按讚數。
- 同一個帳號的貼文會被拉開，讓動態有不同的人。

**Adam Mosseri 的公開發言**（第三方轉述，見 [Netinfluencer](https://www.netinfluencer.com/meta-explains-threads-recommendation-system-puts-replies-on-par-with-posts/)、[Buffer](https://buffer.com/resources/threads-algorithm/)）

- 回覆對成長的價值跟發文差不多。
- 連結不會被刻意降權，但大家比較少對連結貼文互動。另有報導說排序開始考慮「使用者會不會點開連結」（[WERSM](https://wersm.com/threads-improves-link-post-ranking/)）。
- 2024-11 起排序往追蹤的帳號傾斜。

## 數據

**[I Scraped 12,045 Threads Posts to Find What Went Viral](https://promptslove.com/blog/i-scraped-threads-posts-to-find-what-went-viral-research/)**（2026-10）

方法：9,922 位作者的 12,045 則貼文，主題以 AI 與科技為主，單日（2026-08-24）從搜尋頁收集；只有按讚數，沒有觸及數；主要比較「同一位作者用某做法的貼文 vs. 他自己的其他貼文」。觀察性研究，有搜尋倖存者偏差，作者有推銷自家產品。數字是「同一位作者」比較的倍數，1 代表沒差。

| 做法 | 結果 | 判定 |
|---|---|---|
| 附圖、影片、輪播 vs. 純文字 | 1.98 倍 | 成立 |
| 帶外部連結 | 0.30 倍（41 位作者中 30 位變差） | 成立（成本） |
| 以問句收尾 | 0.79 倍；爆紅率 4.0% vs. 9.9% | 傾向較差 |
| 問句、命令句、數字、反直覺、故事開頭 | 0.6 到 1.5 倍，信賴區間都含 1 | 未證實 |
| 短文 vs. 長文 | 0.85 倍／0.90 倍 | 未證實 |
| 條列、編號 | 0.80 倍／0.88 倍 | 未證實（「條列讓按讚翻倍」被推翻） |
| emoji、hashtag | 約 1 倍 | 沒有效果 |
| 週六 | 1.54 倍（信賴區間含 1） | 傾向，未定論 |
| 主題是 AI coding | 1.34 倍 | 成立（唯一勝出的主題） |

其他：按讚高度集中，前 10% 的貼文拿走 79% 的讚，中位數只有 38 個讚。爆紅本來就少見，不要用單篇成敗下結論。

**第三方觀察**（[Sendible](https://www.sendible.com/insights/threads-algorithm)、[Metricool](https://metricool.com/threads-algorithm/)，皆為社群工具公司，有推銷）

- 「第一個小時決定能不能觸及非追蹤者」是行銷人的觀察，Meta 沒有公布時間窗。
- 最佳發文時間說法互相矛盾（平日早上 vs. 週六），以自己的洞察報告為準。
- Sendible 的帳號在暫停回覆的兩個月，互動從約 1,271 掉到約 650（單一帳號，相關性）。

## 經驗（台灣創作者）

- [數位時代：開頭不狠，全文白忙！Threads 實戰 21 心法](https://www.bnext.com.tw/article/81753/threads-writing-skill)：開頭只有一個任務，就是抓住目光；隨手寫的短文常比認真寫的觸及高；回覆讀者能帶來追蹤；不要搬運 X 的爆文。作者個人經驗，部分數字沒有來源。
- [數位時代：Threads 發文必懂 7 大訣竅](https://www.bnext.com.tw/article/83027/threads-7-tips)（書摘）：Threads 介於對話和寫作之間；寫短、寫碎、寫簡單；長內容用串文；先連發短文測試，再挑數據好的主題寫深；看留言、轉發、引用，不要只看瀏覽數。
- [數位時代：Threads 變行銷新戰場](https://www.bnext.com.tw/article/81600/threads-marketing-)：拒絕官腔，真實和生活感比較吃香。
- [vocus：Threads 內容框架與品牌成長模型](https://vocus.cc/article/692517d1fd89780001c485ff)：問題鉤子、觀點式、清單、案例導向等框架。幾乎沒有數據，有服務推廣。
## 欠罵文（ragebait）

**[INSIDE：為什麼 Threads「欠罵文」容易紅？](https://inside.com.tw/article/42128-social-media-algorithm-ragebait-x-threads)**（2026-08-19）

- PNAS 研究（X，2024 年 9–10 月，715 位美國使用者）：演算法額外推薦的內容，比使用者主動追蹤的內容更不符合他們自述的價值觀。**回覆只占互動的 6.8%，卻最會讓推薦偏離**：看到討厭的內容去留言反駁，也被當成「有興趣」。
- Threads 也有同樣現象：《Business Insider》記者 2024 年故意發一系列讓人想糾正的荒謬貼文，部分拿到大量留言和瀏覽，被轉傳好幾天。台灣也有人把協尋文寫成讓人想立刻制止的樣子來換曝光。
- Meta 向 BI 證實回覆是推薦訊號之一，**但不是唯一，也不是最重要的**。Mosseri 承認 Threads 的互動誘餌在增加，平台正在處理。
- X 後來調整了「回覆預測器」，朋友貼文的訊號加權 15 倍，聲稱憤怒誘餌少了約一個數量級。研究資料是 2024 年的，不代表現在的系統。

對本 skill 的意義：欠罵文短期換得到留言和曝光，但（1）平台在打擊誘導互動，官方把它列為限制推薦的內容；（2）引來的是想罵你的人，不是對主題有興趣的同行，對技術文章的目標讀者沒有幫助。

## 範例

2026-12-29〈AI 放手重構之後〉的文案，依本 skill 修改前後：

| 項目 | 修改前 | 修改後 | 依據 |
|---|---|---|---|
| 收尾 | 「你們的 AI 寫的測試，是越來越多，還是有在刪？」 | 「加測試和刪測試用不同標準，測試就只會長。」 | 問句收尾表現較差；立場一樣能引發回覆 |
| 圖 | 純文字 | 附每週 commit／PR 趨勢圖，配一句說明 | 附圖約 2 倍 |
| 連結 | 第一則回覆 | 不變 | 連結是成本 |
| 開頭 | 「AI 重構放手兩個月，我最大的教訓不是 AI 寫錯，是我忘了換規則。」 | 不變 | 結論開頭，具體反差 |

主文（修改後）：

> AI 重構放手兩個月，我最大的教訓不是 AI 寫錯，是我忘了換規則。
>
> 11 月分享時講的那 9 天：6,400 個 commit、1,900 個 PR。很多人問我是不是一次性的爆發。
>
> 不是。之後每 9 天還是 1,900 個 PR 左右，12 月甚至淨刪了 85 萬行。
>
> 同樣的速度，可以加程式，也可以刪程式。
> 決定方向的不是 AI，是 skill。
>
> （附圖：每週 commit 與 PR 趨勢圖）
