---
title: '一週改一百萬行：AI 重構的真正瓶頸不是寫程式，是驗證和規則'
description: '9 天新增 119 萬行、刪除 36 萬行、合併約 1,900 個 PR。從一個幾乎沒有測試的舊系統開始，我們怎麼準備到敢讓 AI 放手重構，放手後 57% 新檔案被推翻又怎麼收回來。附 11/22 台中分享的完整簡報。'
slug: ai-refactoring-one-million-lines
date: '2026-11-22T21:00:00+08:00'
image: featured.jpg
categories:
- AI
tags:
- Claude Code
- ai-agent
- Testing
- Refactoring
draft: false
---

10 月 12 日到 20 日這 9 天，我們的程式庫新增約 119 萬行、刪除約 36 萬行，大約 6,400 個 commit，合併約 1,900 個 PR。這些幾乎都是 AI 寫的，而且大部分的 diff 沒有人逐行看過。

11 月 22 日我在台中 WensCo 文心會議室分享了這段經歷，題目是〈一週改一百萬行：AI 重構的真正瓶頸〉。這篇是那場分享的文字版，完整簡報附在下面，可以直接在文章裡翻頁。

<div style="position:relative;width:100%;aspect-ratio:16/10;margin:1.5rem 0;border-radius:8px;overflow:hidden;background:#111318">
<iframe src="/slides/ai-refactoring-one-million-lines/" title="一週改一百萬行：AI 重構的真正瓶頸（簡報）" loading="lazy" allow="fullscreen" allowfullscreen style="position:absolute;inset:0;width:100%;height:100%;border:0"></iframe>
</div>

> 簡報可以[另開新頁全螢幕觀看](https://recca0120.github.io/slides/ai-refactoring-one-million-lines/)。用 ← → 換頁，F 全螢幕。

先講結論：**AI 把重構的產出放大 5 到 10 倍，靠的是平行；規則沒跟上的部分，重做也跟著變多。** 所以重點不是讓 AI 寫得更快，而是放手之前準備好驗證和規則，放手之後收得回來。

## 這不是加功能，是替換

119 萬行聽起來很嚇人，拆開來看就不一樣了：

| 一週內的行數變化 | 萬行 |
|---|---|
| 刪除的舊程式碼 | −26.4 |
| 新增的新結構（後端程式、樣板、路由、套件） | +12.5 |
| 新增的測試程式 | +35.4 |
| 新增的錄製輸出與測試資料 | +36.8 |
| 新增的文件 | +25.6 |

正式程式的總量其實是縮小的：刪掉 26.4 萬行舊程式，只補回 12.5 萬行新結構。測試目錄新增的行數（含錄製輸出）是刪掉舊程式的 2.8 倍，新功能的 commit 只占約 3%。

這個比例就是方法：先用測試把舊行為釘住，才敢把舊程式換掉。

所以整場想回答的問題是：**你敢不敢讓 AI 換掉 26 萬行舊程式，而且不看 diff？** 我們敢。下面講為什麼敢，以及代價是什麼。

整個過程照時間分成六個階段，每一輪其實都是同一件事：放大 → 冒出特例 → 寫回規則 → 再放大。

| 階段 | 時間 | 做了什麼 |
|---|---|---|
| 01 基建 | 7/19 起 | 測試骨架、ATDD、DI |
| 02 規則 | 8/25 | 首版 CLAUDE.md、skill |
| 03 小規模放大 | 8/24 那週 | 第一批頁面，特例冒出來 |
| 04 再建立規則 | 9/3–10/11 | 放大前的測試 |
| 05 大規模放大 | 10/12 起 | 多 session＋subagent |
| 06 收斂 | 放手那週 | 飄移、比對輸出、守門 |

## 起點：沒有設計、幾乎沒有測試

這是一個累積多年的單體式舊系統：約 1.3 萬個程式檔、95 MB 原始碼，約 3,774 個檔案直接寫 SQL。測試骨架建立之前，唯一的測試檔只驗證讀設定的輔助函式，沒有任何測試涵蓋業務行為。沒有分層、沒有依賴注入，也沒有事先設計好的目標結構。

要動它，第一件事是讓它測得起來。

## 01 基建：讓 AI 寫得出、驗得了

基建做了三件事：補回歸測試、導入 DI、把散亂的程式收斂起來。

### 為什麼選 ATDD

ATDD（驗收測試驅動開發）的起點不是「從哪一層開始寫測試」，而是驗收條件：先講清楚怎樣才算對，寫成可執行的驗收測試，再實作到通過。

重構沒有新需求，所以舊系統現在的行為就是驗收條件。以登入為例：正確帳密要登入成功、錯誤密碼要拒絕、帳號不存在要回傳對應錯誤。這些都是使用者看得到的行為，寫成測試時自然從最外層的請求進去，看回應和資料庫。

這樣做有兩個好處。一是粒度大，一個驗收測試走完請求、邏輯、資料庫、畫面整條路，補得快。二是不必一直補單元測試：重構中的物件隔天可能就被拆掉，綁著它的單元測試跟著作廢，端點測試卻照樣通過。

**測試綁行為，不綁實作。** 裡面怎麼換都行，只要驗收條件還成立。

### 程式本身就是 prompt

補測試的同時，我們也在建立「測試怎麼寫」的規則。沒有共用寫法時，每個測試都自己湊登入流程：

```typescript
// 沒有共用寫法：每個測試自己湊登入
test("管理員看得到訂單", async () => {
  await post("/login", { user, pass });
  const s = await cookie("session");
  await db.insert("roles", { uid, role: 9 });
  const res = await get("/admin/orders", s);
  expect(res.status).toBe(200);
});

// 定下共用寫法之後
test("管理員看得到訂單", async () => {
  await loginAsAdmin();
  const res = await get("/admin/orders");
  expect(res.status).toBe(200);
});
```

AI 寫下一個測試時，會照它在專案裡看到的寫法做。所以你寫下的每一個測試，都在教 AI 下一個測試怎麼寫。反過來，沒先定下來的地方，寫法就會分岔：後面會看到，登入輔助的寫法一週內從 20 種變成 42 種。

> 文中的程式碼都是 TypeScript 示意，不是實際專案的程式。

### raw SQL 收進 Repository

之前頁面自己組 SQL、自己算總額、自己印表格。收進 Repository 之後，頁面只依賴一個介面：

```typescript
interface OrderRepository {
  findByUser(id: number): Promise<Order[]>;
}

// 頁面
const orders = await repo.findByUser(userId);
res.send(view("orders", { orders }));
```

測試可以用資料工廠造資料、用資料庫斷言驗結果，也可以換成假的 Repository 讓查詢故意失敗。直接寫 SQL 的檔案從約 3,774 個，到放手前剩約 1,387 個。

### 測試邊界：只 mock 不是自己的東西

測試從系統最外層進去，真的發 HTTP 請求打進本機啟動的伺服器。自己的系統真的跑，邏輯、資料庫都是真的；不是自己的東西（外部服務、時間、隨機數）才 mock 掉。

這不是 e2e 和單元測試二選一，而是第三種：像 e2e 一樣貼近行為，又像單元測試一樣穩定。放手後約 76% 的測試檔（約 1,940／2,570）是這種外層回歸測試，其中 1,117 個測試檔打真實的 HTTP 伺服器。

要能 mock，就得有可以替換的位置，這就是 DI 的用途。外部 HTTP 呼叫藏到介面後面之後，失敗路徑才測得到：

```typescript
interface HttpClient {
  post(url: string, body: unknown): Promise<Res>;
}

class Checkout {
  constructor(private http: HttpClient) {}
  pay(order: Order) {
    return this.http.post(PAY_URL, order);
  }
}

// 測試：換成會逾時的假 client，回什麼由測試決定
const http = new FakeHttpClient({ timeout: true });
await new Checkout(http).pay(order);
expect(order.status).toBe("pending"); // 逾時要標成待確認
```

真的 API 很難穩定做出逾時、500、格式壞掉這些情況，假 client 可以。用假 HTTP client 的測試檔，從放手前的 42 個長到放手一週後的 185 個。寫法 8 月就定下來了，AI 才能大量照著複製。

### 「測試叫 AI 寫成 e2e 就好」？

常聽到一種說法：程式叫 AI 寫，review 叫 AI 做，測試叫 AI 寫成 e2e 就好。e2e 本身沒問題，我們的回歸測試就是後端 e2e。問題在「就好」，e2e 要成立需要三樣東西，而它們不會自己出現：

1. **可控的外部世界**：逾時、錯誤碼由測試指定，靠假 HTTP client 和 DI
2. **可重現的環境**：跑兩次結果一樣，靠測試骨架和資料工廠
3. **獨立的標準答案**：不能出自 AI 自己的理解，所以我們用舊系統的真實輸出當答案

自己寫程式又自己寫測試，錯了會一起全綠。沒有這三樣，AI 寫出來的 e2e 不是不穩，就是只證明了 AI 跟自己一致。

基建不是準備完才動手，是邊做邊補的。7/19 到 8/18 的有效工作時間約 100 到 140 小時（用相鄰 commit 間隔推估）。測試方法數在 8/25 約 1,841 個，放手前約 13,056 個，放手後約 25,448 個。

## 02 規則：把做法寫下來，讓 AI 照著做

規則放在四個地方，各管一件事：

| 放在哪 | 管什麼 | 載入時機 |
|---|---|---|
| CLAUDE.md | 共通規則：怎麼建置、怎麼測、什麼不能做 | 每次都載入 |
| skill | 某一類工作的做法與門檻 | 用到才載入 |
| memory | 已經定案的決定 | 跨對話保留 |
| issue／PR | 還沒成為規則的特例、例外、進度 | 收集箱，累積夠了再整理 |

8/25 的第一版只有 6 支 skill：測試怎麼寫、重構流程、資料層怎麼寫、外部 API 怎麼接、log 怎麼記、跟舊版比對。全部來自基建那一個月已經在用的做法。規則不是憑空寫的，是先做過、有範例，再寫成規則。

一支 skill 長這樣（節錄、去識別化）：

```markdown
---
name: test-conventions
description: 測試撰寫與重構慣例……動到 tests/ 時套用
paths: tests/**
---
## 資料庫存取：不要在測試裡直接下 SQL
- 查一列：用 databaseRow()
- 造資料：用對應的 Factory，沒有就照樣式新增

## 斷言要正確，不是要通過
- 不確定的值先查出正確答案，不准把斷言改鬆
```

上半部是什麼時候載入，AI 靠描述判斷這次要不要讀它；下半部是具體做法，連「不要怎麼做」一起寫。

CLAUDE.md 則很短，放手前那一版只有 43 行：工作規範、容易踩的領域陷阱、去哪裡找更多。我們的判準是：**拿掉這條，AI 就會犯一個原本不會犯的錯，才值得寫進去。**

skill 也分兩層：通用層描述「目標長什麼樣」，搬遷層描述「怎麼搬過去」和動手前的門檻。搬遷層可以指向通用層，反過來不行，規則不循環，AI 讀到的指引才不會互相矛盾。

規則怎麼長大？是一個循環：寫基礎規則 → AI 照著重構 → 冒出特例 → 不停下來，記成 issue → 累積到一個階段 → 整理回規則。接下來四段，就是這個循環實際轉了兩輪。

## 03 小規模放大：第一次放手，冒出了什麼

8/25 首版規則上線那週，commit 衝到 821 個，大約是 9 月任何一週的兩倍。同一天出現了第一個 Controller（新架構的頁面入口），後台管理頁一組一組照規則搬。

第一批頁面做完，9/3 一次補了 7 支 skill，都是過程中冒出來的特例。其中被糾正最多次的一條是方向：AI 會讓新程式去呼叫舊程式，方向是反的。那次 PR 說明的原話是：「這條方向性原則之前沒寫進 skill，是這次工作被糾正最多次的一條。」

寫進 skill 的做法是「舊類別留薄殼」：

```typescript
// 之後：簽名不變，只剩薄殼
class LegacyAuth {
  static checkLogin(): number {
    const r = container.get(LoginResolver).resolve();
    return r.ok ? r.userId : 0;
  }
}

interface LoginResolver {
  resolve(): LoginResult;
}
```

原本 200 行的登入檢查全寫在舊類別裡，全站幾十個地方在呼叫它。改成薄殼後，呼叫端一個都不用改；邏輯的正本在新類別，方向不能反過來；新類別可以注入，測試換得掉，也能讓不同的 agent 平行改。

小規模放大的價值就在這裡：用少量頁面先把特例逼出來，在放大之前補進規則。

> 9/24 之前沒有對話紀錄，所以這一輪同時跑幾個 agent、人介入多少，我們沒有數據，只能從 git 看到產出。

## 04 再建立規則：放大之前的測試

9/3 到 10/11 這五週，規則從 6 支整理到 22 支，累計調整 82 次。產出也慢下來，每週約 200 到 500 個 commit，比 8/24 那週少一半。

### 規則本身也要重構

9/8 我們照 8 條原則把全部 skill 重寫了一次：

1. 去敘事：不寫「那天我們發現…」
2. 去時間點綁定：不寫「這次的 PR」「最近」
3. 代名詞化：寫通則，不綁特定一頁
4. 條列化：一條一個判斷
5. 拉平子階段：不要層層巢狀
6. 留下「為什麼」：精簡，但保留判斷依據
7. 保留技術錨點：類別名、函式名、路徑
8. 不該寫就不要寫：寫越多，越容易被忽略

第一版是邊做邊記的故事，AI 會把故事當成歷史讀；重寫後是條件與做法，AI 才知道什麼時候該照做。

### 守門測試：把規則寫成會失敗的測試

```typescript
test("Controller 不可以直接寫 SQL", () => {
  for (const f of glob("src/controllers/**")) {
    expect(read(f)).not.toMatch(/SELECT|INSERT|UPDATE|DELETE/);
  }
});
```

它不是測功能，是掃程式碼。寫在文件裡，AI 可能沒讀到，讀了也可能在長對話裡忘記；寫成測試，每次 CI 都跑，違規直接擋下，還指出是哪個檔。第一個守門測試在 9/9 出現。

### 放大之前的家底（10/11）

| 項目 | 數量 |
|---|---|
| 測試方法 | 13,056 |
| skill | 22 支，調整 82 次 |
| 守門測試檔 | 10 |
| Repository 類別 | 182 |
| 用假 HTTP client 的測試檔 | 42 |
| 還在直接寫 SQL 的檔案 | 1,387（起點 3,774） |

這不是「準備完了」，而是規則、測試、守門到了一個敢放大的程度。

我們事後比對了放手前最後一版的 skill 全文：寫法慣例有了，「動手前要有真實 HTTP 的回歸測試」有了，「搬畫面時用同一組輸入跑舊版、逐字比對」也有了。**還沒有的是結構規則：東西該放哪、檔案和類別叫什麼、什麼情況共用、什麼情況分開。** 缺的這些，放大之後就看得到後果。

## 05 大規模放大：產出從哪裡來

10/12 開始，不再是一兩個 agent，而是多個 session，每個再派多個 subagent。放大兩週的每週平均，對比前四週平均：

| 指標 | 倍數 |
|---|---|
| commit 數 | 6.5× |
| 合併的 PR（168 → 1,723） | 10× |
| 異動行數（24 萬 → 123 萬） | 5.1× |

### 單個 agent 沒變快，是同時跑的變多了

整週的 commit 可以拆成三個因子相乘：

- 每週工作時間：63 小時 → 127 小時，2.0 倍
- 同時在跑的 agent：2.1 個 → 7.2 個，3.4 倍
- 每個 agent 小時的 commit：2.8 → 2.9，1.05 倍

三者相乘，跟整週 commit 的倍數吻合。單個 agent 沒有變快，放大來自工作時間變長和平行，其中平行占大半。

能平行的前提是任務拆得開，介面就是拆開的那條線：介面告訴 AI 要做什麼，測試告訴它做到什麼算對，實作細節藏在後面。前面做的 Repository、HTTP client 介面、薄殼，都是在把細節藏到介面後面。

### 人定判準，主 agent 調度，subagent 執行

分工分三層：

- **人**：定判準，什麼算做完、範圍是什麼、不能碰什麼
- **主 agent**（同時 3 到 4 個 session，最多 9 個）：讀入口 skill，把要讀的 skill 點名給 subagent，審查回報。自己幾乎不改檔，在有統計的大型 session 樣本裡約占 0.4%
- **subagent**（全部 session 合計同時 4 到 5 個，最多 21 個）：一個範圍一件事，各在獨立的工作目錄

派給 subagent 的任務只寫這幾件事：

```text
任務：訂單列表頁，補回歸測試＋改成 Controller
已知現況：入口在 pages/orders，已有 2 個測試
完成條件：端點測試全綠、守門測試通過
不做什麼：不碰其他頁、發現缺陷只記錄不修
必讀 skill：測試怎麼寫、重構流程
回報：第一行列出實際讀了哪些 skill
```

共通紀律寫在 skill 和 CLAUDE.md，派工只寫這一件的事。**「不做什麼」最重要**，範圍一模糊，subagent 就會順手多改。必讀 skill 要寫明，因為 subagent 不會繼承主 agent 讀過的 skill。

### 誰來推動下一步：flow 換了三次

1. **第一代：`/loop` 定時跑。** session 每隔一段時間醒來檢查進度。缺點是沒事也要醒，有事要等下一輪。
2. **第二代：agent 與 session 互動。** subagent 做完叫醒主 session，主 session 再傳訊息給同一個 agent 續做，事件來了才動。
3. **第三代：session 與 session 互動。** 不同 session 互相交辦，例如重構線做完，通知審查線接手。

有趣的是，這些功能其實都早就有。換代的關鍵不是功能什麼時候出來，而是我們什麼時候想通怎麼用。每換一次，誰推動下一步、規則怎麼交接，都要重新設計。

### 撐過 compact 的，是寫進檔案的東西

session 一跑就很久，中間會被壓縮好幾次。只在對話裡講過的決定、例外、做到哪裡，壓縮後會被摘要掉。我們的習慣是：**一個決定只要會影響之後的工作，就寫進檔案**，CLAUDE.md、memory、skill 或 issue。

放手那週開了約 670 筆 GitHub issue，skill 調整了 88 次。放手第一天就補了三條規則：資料庫狀態欄位轉列舉、不抽只有一個呼叫端的薄殼、非原子寫入要在 PR 標記。規則不是放手前寫完的，是放手時一起長的。

但它長得夠快嗎？

## 06 收斂：放大的代價，以及怎麼收回來

**放手那一週新增的 1,547 個檔案，有 875 個（57%）之後被刪除或搬走，其中 98% 發生在同一週內。**

我們把這叫做飄移：AI 每次照當下看到的上下文做事，各自都合理，但結構和寫法彼此不一致，之後得重做。

是 AI 寫錯了嗎？大多不是。逐一看這 875 個檔案被刪除或改名的原因（依 commit 訊息分類）：

| 原因 | 比例 | 檔案數 | 類型 |
|---|---|---|---|
| 搬到新的放置位置 | 39% | 338 | 規則缺口 |
| 兩個版本的空殼併成共用 | 35% | 306 | 規則缺口 |
| 命名統一 | 13% | 110 | 規則缺口 |
| 同資源的類別合併 | 3% | — | 規則缺口 |
| 移除多餘抽象 | 10% | 91 | 設計不對 |

約 9 成是結構規則的缺口，正好對應放手前「還缺什麼」那一欄。行為沒變、測試全綠，被推翻的是結構，不是邏輯。

這個區分很重要：以為是 AI 不夠聰明，你會去換模型；知道是規則缺口，你會去補規則。

### 一條規則刪掉 306 個檔案

系統有 A、B 兩個版本，大部分頁面行為一樣，舊程式習慣「一個版本一個資料夾」。AI 看到這個模式就照著做，每重構一頁都建兩份空殼：

```typescript
// a/orders-page.ts
export class OrdersPageA extends OrdersPage {}
// b/orders-page.ts
export class OrdersPageB extends OrdersPage {}

// routes.ts
route("a/orders", OrdersPageA);
route("b/orders", OrdersPageB);
```

沒有錯，測試全綠，review 也看不出問題，因為它就是照專案原本的模式。後來補上一條規則：行為相同就共用，不建空殼。路由兩行都指向 `OrdersPage`，空殼全部刪掉，一次刪掉 306 個檔案，測試全程都是綠的。

飄移也看得見：抽象測試基底類別從放手前的 42 個變成 185 個；登入輔助的不同寫法從 20 種變成 42 種。這就是「程式本身就是 prompt」的反面，沒先定下來的寫法，每個 agent 各寫一種。

### 收斂三招

放手那一週內，我們用了三招：

1. **寫回規則**：特例從 issue 整理進 skill，一條規則可以一次清掉一整類
2. **比對輸出**：錄下整頁輸出當基準，結構怎麼重做都行，行為不能變
3. **鎖住**：守門測試擋新違規，舊債登記成名單只減不增

比對輸出長這樣：

```typescript
test("訂單頁輸出不變", async () => {
  await loginAsMember(7);
  const html = await get("/orders");
  expect(html).toMatchSnapshot();
});
```

AI 重構時如果偷偷把金額 `1,280.50` 改成 `1,280.5`，人眼在幾百行的 diff 裡很難發現，比對輸出會直接紅燈。搬家、改名、合併、刪空殼，結構一直在變，只要輸出相同就證明行為沒動。第一個整頁輸出快照在 10/15 出現。

**這就是開場那個問題的答案：敢不看 diff，是因為驗證從讀程式改成比對輸出。**

鎖住則分兩部分。每發現一種飄移，就多一個守門測試，放手那週守門測試檔從 10 個長到 52 個。舊債太多改不完，就用 ratchet（棘輪）：

```typescript
// 已知的舊違規，只准刪不准加
const KNOWN = new Set([
  "src/legacy/report.ts",
  "src/legacy/export.ts",
]);

test("新程式不可以直接寫 SQL", () => {
  const fresh = scanSql("src/").filter((f) => !KNOWN.has(f));
  expect(fresh).toEqual([]);
});
```

名單內的舊違規先放行、慢慢還；名單外的新違規 CI 直接失敗。名單條目從放手前約 49 條變成放手後約 1,106 條，這不是變糟，是把找到的舊違規全部登記下來。第一份名單在 10/18 出現。

## 同一個循環，轉了兩輪

| | 放大 | 冒出特例 | 寫回規則 | 鎖住 |
|---|---|---|---|---|
| 第一輪 | 8/24 那週，第一批頁面 | 舊類別到處被呼叫、結果散亂 | 9/3 補 7 支、9/8 全部重寫 | 9/9 第一個守門測試 |
| 第二輪 | 10/12，多 session＋subagent | 57% 新檔案被推翻 | 88 次調整、比對輸出 | 守門 10 → 52、舊債名單 |

每轉一輪，規則更完整，下一次放大就更穩。這是我們的判斷，第三輪會不會更快，目前還沒有數據可以證明。

最近很紅的一場演講，Lauren Tan 的〈[All Code Is Slop (Except Mine)](https://www.youtube.com/watch?v=O_zcc6Xl12g)〉，講的幾乎是同一件事。她把信任 AI 的方式排成一個倒金字塔，越上面越寬、越值得投資：

| 她的層級 | 我們的對應 |
|---|---|
| 程式碼本身（API、架構、重構） | 共用寫法、介面、Repository、薄殼 |
| 確定性檢查（lint、型別、測試） | 端點回歸測試、守門測試、舊債名單 |
| 執行期驗證 | 比對整頁輸出 |
| 少量文字規則 | CLAUDE.md、skill、memory |

她從新產品講，我們從一個 0 測試的舊系統講，走到同一個結論：**每糾正 AI 一次，就把它變成程式碼或測試，而不是在規則檔再加一行。** 我們多學到的一點是：一開始結構規則主要寫在 skill 裡，飄移的 9 成就出在這，後來才補成守門測試。

## 放手之前，先問自己五件事

1. 有沒有從端點把現有行為釘住的回歸測試？
2. 放哪、叫什麼、共用或分開的結構規則，寫了沒有？
3. 有沒有先小規模放大一輪，把特例逼出來？
4. 守門測試會不會擋住新的違規？驗收是不是不靠 agent 自己說做完了？
5. 能不能接受第一批產出有一半要重做？

第五題最重要。答案是「不能」，就先不要大規模放手，把前四題補齊。

## 誠實的限制

- 檔案消失不等於做錯，搬移有時會被版本控制判成刪除
- 原因分類依 commit 訊息，沒有逐一看 diff
- 9/24 之前沒有對話紀錄，小規模那輪的平行度無法統計
- 「規則缺口造成重做」是推論，不是對照實驗
- 有效工作時間依 commit 活動推估，分不出人與 AI

趨勢可信，細節請保守引用。這些數字來自版本控制和對話紀錄的統計，不是嚴謹的研究。

後來我又寫了幾篇延伸：[用 Claude Code 把 VS Code 擴充套件重構成 LSP]({{< ref "/post/claude-code-refactor-vscode-extension-lsp" >}}) 是同一套「先守住 expect 再搬」的做法用在另一個專案；[AI 重構舊系統會連壞設計一起複製]({{< ref "/post/ai-refactor-table-per-type" >}}) 談的是「程式本身就是 prompt」的另一個副作用。

## 參考資源

- [當我們開始不讀 Code：AI Agent 時代，Code Review 與 Clean Code 還剩下什麼？— James Wang（2026 DDD Tour 台南站）](https://speakerdeck.com/jame2408/dang-wo-men-kai-shi-bu-du-code-ai-agent-shi-dai-code-review-yu-clean-code-huan-sheng-xia-shi-mo)
- [All Code Is Slop (Except Mine) — Lauren Tan（AI Engineer）](https://www.youtube.com/watch?v=O_zcc6Xl12g)
- [Sonar State of Code Developer Survey（2026）](https://www.sonarsource.com/blog/state-of-code-developer-survey-report-the-current-reality-of-ai-coding/)
- [Qodo 2026 State of AI Code Quality Report](https://www.qodo.ai/state-of-ai-code-quality-report/)
- [Create custom subagents - Claude Code Docs](https://code.claude.com/docs/en/sub-agents)
- [Agent Skills - Claude Code Docs](https://code.claude.com/docs/en/skills)
- [Manage Claude's memory - Claude Code Docs](https://code.claude.com/docs/en/memory)
