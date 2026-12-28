---
title: '測試要照架構分層：一個 Rust 專案裡 7 種錯的測試'
description: '我的第一個 Rust 專案 refac，一個月內測試從 1,072 個長到 7,214 個。從 git history 找出 7 種錯的測試寫法，每種講為什麼錯、怎麼看出來，最後收斂成依架構界線分四層的測試方案。'
slug: refac-test-layers
date: '2026-12-29T07:20:00+08:00'
image: featured.jpg
categories:
- Testing
tags:
- Rust
- Testing
- ATDD
- Claude Code
draft: false
---

12 月 29 日，Claude 提議替 34 個驗收條件各補 6 個語言的情境，大約 300 個目錄。我回它：「ATDD 測試該拆的要拆，不應該讓測試混雜在一起。」

這是 refac 一個月裡第三次討論「測試是不是太多了」。refac 是我的第一個 Rust 專案，一個用 tree-sitter 做程式碼查詢和重構的 CLI，給 AI agent 用，支援 Rust、TypeScript、PHP、Python、Java、C#、Go 七個語言。測試數從 12/24 的 1,072 個，到 12/26 的 3,240 個，再到 12/27 的 7,214 個。我先問「為什麼測試會到 3240？」，隔天又問「7214 個測試是合理的嗎？你能證明嗎？」

回頭翻 git history，問題不在數量，在寫法。下面是 7 種我們實際寫過、後來改掉的測試。最後一種最重要，它直接決定了正確的測試方案長什麼樣子。

## 1. 期望值寫成程式碼裡的字串，每個語言各寫一份

12/24 以前，每條驗收條件在每個語言各有一個 `#[test]`，專案和期望的輸出都寫成 Rust 字串。這是當時 C# 的 rename 測試：

```rust
#[test]
fn s4_ac1_a_class_is_renamed_with_its_constructors_its_file_and_every_reference() {
    let project = project(SHOP);

    let stdout = refac_ok(&project, &["rename", "Models/Order.cs#Order", "Invoice"]);

    // Order.cs: the doc comment's `cref="Order.Total"` (3), the class (4), both constructors (8, 10), ...
    assert_eq!(
        stdout,
        "OK rename Models/Order.cs#Order -> Invoice  10 edits/2 files\n\
         changed:\n\
         \x20 App.cs  (4 edits)\n\
         \x20   9, 10  Order → Invoice\n\
         ..."
    );
    assert_eq!(
        project.read("Models/Invoice.cs"),
        "namespace Acme.Models;\n\n\
         /// <summary>An order; see <see cref=\"Invoice.Total\"/>.</summary>\n\
         public class Invoice\n\
         ..."
    );
}
```

同樣的驗收條件，另外六個語言各有一份長得差不多的。M6 做完時，新增的測試有 17,400 行，產品程式只有 8,400 行。行號要手算，一再算錯；改一個字串就要重新編譯，每次 15 到 40 秒。

**怎麼看出來：** 測試程式比產品程式長兩倍，而且多出來的部分大多是同一件事換個語言再寫一次。

**改成：** 情境資料化。一個情境一個目錄，七個語言共用同一份 `case.toml`，每個語言只放自己的起始專案和期望輸出：

```
rename/s4_ac1_a_class_is_renamed_with_its_constructors_its_file_and_every_reference/
  case.toml            指令、結束碼，以及期望值怎麼推得
  csharp/before/...    起始專案
  csharp/after/...     改完後應有的內容
  csharp/rename.out    指令的 stdout
  rust/...
```

用 `libtest-mimic` 讓每個（情境, 語言）成為獨立的測試。1,072 個 `#[test]` 變成 558 個情境目錄，刪掉約 44,700 行測試程式，改情境不用重新編譯。

## 2. 先看程式輸出，再寫期望值

改完格式後逐項檢查，發現有 2 個情境的期望值，是先跑程式、看了輸出才寫的。

這種測試永遠會過，因為它驗的是「程式現在輸出什麼」，不是「程式應該輸出什麼」。程式本來就錯的話，錯的答案就被寫進期望值，鎖了起來。

**怎麼看出來：** 期望值說不出怎麼推得。問「為什麼是第 9 行？」，只能回答「因為程式輸出第 9 行」。

**改成：** 期望值一律手寫，並在 `case.toml` 的 `why` 寫出推導過程。測試框架也刻意不提供「把輸出寫回期望值」的模式。

```toml
why = '''
PHP only, its two diagram reports. `use Greets` mixes the trait's members into Person: `uses`
(SPEC §3.6), not `implements`; the trait's public `hello`, Person has no member of its own.
Mermaid (SPEC §5.8): mermaid has no mixin, so the trait is marked an `<<interface>>` and the
relation is `<|..` labelled `uses`; Person has no member: no braces.
'''
```

## 3. 測試沒有真的在跑，結果卻是全部通過

refac 用 cargo-mutants 做變異測試：故意把程式改壞，看測試能不能抓到。有一次結果是 0 missed，每個 mutant 都被抓到了。

打開 log 才發現，有一個寫到一半的情境本身就會失敗。每個 mutant 都讓測試失敗，所以每個都被算成「caught」。

另一次是 mutants 的 baseline 失敗：要改壞的程式在 `engine`，驗收情境在 `cli`，cargo-mutants 在錯的 package 裡找測試。baseline 是在沒改過的程式上先跑一次，確認全綠。它失敗的話，之後每個 mutant 也都會被算成 caught，結果沒有意義。

**怎麼看出來：** 好得不像真的。一次 0 missed，要先懷疑。

**改成：** baseline 一律保留，不用 `--baseline=skip`；結果是 0 missed 時，打開 caught 的 log，確認測試真的跑了。

## 4. 量時間的測試放在預設的測試組

有一個 500 個檔案的效能測試，斷言「修改後查詢」要在 200 ms 內完成。某天它量到 226 ms，失敗了。

但同一次的指令數其實少了 13%。程式變快了，測試卻失敗，因為當時機器的 load 是 47，另一個專案正在編譯。

**怎麼看出來：** 同一份程式重跑，有時過、有時不過；失敗跟你改了什麼無關，跟機器忙不忙有關。

**改成：** 用 nextest 的 profile 依「驗什麼」分開：

| profile | 驗什麼 | 什麼時候跑 |
|---|---|---|
| `default` | 答案對不對 | 每條驗收條件完成時、push 前 |
| `counts` | 做了多少工作：查詢執行次數、開了幾個目錄、走了幾步 | 改到查詢結構或 index 時、里程碑結束 |
| `perf` | 花了多少時間 | 里程碑結束、機器安靜時 |

日常的效能退步改由次數測試攔下來。次數是確定的，不會因為機器忙就變。我當時的說法是：「效能問題的本來就應該抽到另外一邊測試，除非有動到 O(n²) 這一類的問題，才需要把這些測試包進來。」

## 5. 1 萬層深的端到端測試

12/29 凌晨 04:43，一條平行跑的 AI 工作線加了 `deep_inputs.rs`，876 行：7 個命令 × 7 個語言，每個都餵 1 萬層深的鏈（re-export、繼承、巢狀 `if`），在 2 MiB 的堆疊上跑，確認不會 stack overflow。

```rust
//! SPEC §11.5.4 (walks whose depth comes from the input): every command whose walk follows the input
//! as deep as it goes answers a chain of 10,000 levels, in every language, on the stack a thread of a
//! test has (2 MiB, main thread included: `testkit::hostile::SmallStack`), in the debug build.

/// How deep each chain goes.
const DEPTH: usize = 10_000;
```

我問：「1 萬層深的測試，為什麼？我們是不是把遞迴移到別的地方解決再接回來，就不應該用這樣 1 萬層深的測試來解這個問題啊！」

深度是某個元件的性質：名稱解析的 solver 會沿著 import 鏈走，語法走訪會沿著巢狀的節點走。從 CLI 打進去測，等於用 49 個端到端測試，間接驗證兩三個元件的同一個性質。失敗的時候還看不出是哪個元件。

05:58，整個檔案刪掉了，前後 75 分鐘。

**怎麼看出來：** 同一個性質乘上命令數、再乘上語言數。乘出來的數字越大，越可能測錯了層。

**改成：** 深度由擁有那個走訪的元件測。import、繼承這種鏈，在 solver 的 crate 裡測 1 萬層；同一個檔案裡的巢狀語法，改用一個共用、以 `TreeCursor` 反覆的走訪，深度只在它自己的測試裡測一次。

## 6. 斷言實作方式，不斷言結果

這個例子不是 refac 的。我在別的專案看過一個 ATDD 測試，驗的是 SQL 有沒有下 lock 的指令。

它的問題是：SQL 下對了，但交易的隔離等級錯了，測試照樣通過；換成另一種正確的實作，例如樂觀鎖，測試反而失敗。它擋不住錯的，又會擋住對的。

**怎麼看出來：** 測試裡出現了呼叫者看不到的東西，例如送出的 SQL 字串、內部函式被呼叫幾次、用了哪個類別。

**改成：** refac 規格的第一條 ATDD 規則：驗收測試只斷言呼叫者看得到的結果，不斷言達成結果的方法。

## 7. 一個測試同時斷言好幾層

這是最難看出來的一種，因為它長得跟正確的驗收測試一模一樣。

refac 的資料流是這樣的：每個語言從原始碼讀出「事實」（宣告、可見度、import、繼承），engine 拿事實做分析和重構，report 把結果輸出成 text、json、mermaid。

看這個類別圖的情境，它的 PHP 目錄裡有兩份期望輸出：

```
classDiagram
  class n1["Greets"] {
    <<interface>>
    +hello() string
  }
  class n2["Person"]
  n1 <|.. n2 : uses
```

```
trait src/Person.php#Greets
  + hello(): string

class src/Person.php#Person
  uses src/Person.php#Greets
```

一個情境同時驗了三件事：

1. PHP 的 `use Greets` 是把 trait 混進類別，不是 implements。這是 **PHP 的事實**。
2. mermaid 沒有 mixin，所以 trait 畫成 `<<interface>>`、關係用 `<|..` 標 `uses`。這是 **mermaid 的輸出格式**。
3. text 格式長什麼樣子。這是 **text 的輸出格式**。

格式跟語言無關，卻在每個語言的每個情境裡重驗一次。反過來，有些情境標了 `Applies::Engine`，意思是「這是 engine 的行為，只用 Rust 測就好」，但其中有不少其實讀了語言的事實，換成別的語言就沒人驗了。

12/29 分類時發現，59 個只用 Rust 測的驗收條件裡，有 34 個用到語言的事實。Claude 的提議是替它們補另外 6 個語言，也就是開頭那 300 個目錄。補了之後，混雜只會更多：每個新目錄又會重驗一次輸出格式。

**怎麼看出來：** 改一個輸出格式，要改幾百個情境的期望值；或是新增一個語言時，不知道它要回答哪些事實，只能把所有情境複製一份再慢慢修。

## 正確的方案：測試照架構的界線分層

這就是我那句話的意思：「各語言只接受 engine 提供的資料，最後再到外層進行輸出，所以 ATDD 的拆分和歸類就特別重要，該有的界線必須把守住。」

```
 原始碼 ──► lang_*（事實）──► facts ──► engine（分析、查詢、重構）──► report（輸出）──► CLI
             ① 事實                      ② engine                      ③ 輸出
             └────────────── ④ 驗收情境（cases/）：串起整條路徑 ──────────────┘
```

| 層 | 斷言什麼 | 放在哪裡 | 測幾次 |
|---|---|---|---|
| ① 事實 | 給一段原始碼，語言回答的事實對不對：宣告、可見度、import、型別、繼承 | 每個 `lang_<x>/tests/` | 每個語言自己的情境，數量本來就不同：PHP 有 PSR-4，Rust 有 macro 和 `cfg`，TS 有 `.d.ts` |
| ② engine | 拿到事實之後的邏輯：解析、查詢、圖、重構的規劃與驗證 | `engine` 的測試，用假的語言直接給事實 | 一次，與語言無關 |
| ③ 輸出 | 給固定的結果，輸出成 text、json、tsv、mermaid，以及轉義 | `report/tests/` | 一次 |
| ④ 驗收 | 一條驗收條件從 CLI 進、從 CLI 出，路徑接得起來 | `cases/` | 驗收條件需要的最少情境，不重驗 ①、③ 的細節 |

拿剛才的類別圖來分：

- 「`use Greets` 是 uses 不是 implements」是 PHP 的事實，放 ①，只在 PHP 測。
- 「mermaid 怎麼畫 uses」是輸出，放 ③，測一次。
- 「`diagram class` 從 CLI 進去能畫出圖」放 ④，一兩個情境就夠了。

這樣分有幾個直接的好處：

- **不用補 300 個目錄。** 那 34 個驗收條件，事實由各語言在 ① 測，格式在 ③ 測一次。
- **`Applies::Engine` 這個豁免不再需要。** engine 的行為本來就在 ② 只測一次，用的是假的語言，跟 Rust 無關。
- **失敗的位置說明錯在哪。** ① 紅了是語言的事實錯了，② 紅了是 engine 的邏輯錯了，③ 紅了是輸出錯了。
- **新增語言時有清單。** `facts` 的每個 trait 方法，在每個語言都要有 ① 的測試。看 ① 的清單，就知道新語言要回答哪些事實。

### 回頭看前面 6 種

其實前面 6 種錯誤，都是第 7 種的變形：

| 錯誤 | 測錯了哪一層 |
|---|---|
| 1. 每個語言各寫一份 | 與語言無關的部分（輸出格式、engine 的行為）被乘上 7 |
| 2. 先看輸出再寫期望值 | 沒有一層在驗「應該是什麼」 |
| 3. 測試沒在跑 | 驗證流程本身沒有被驗證 |
| 4. 量時間的測試放預設組 | 把「效能」和「正確性」混在同一層 |
| 5. 1 萬層深的端到端測試 | 元件的性質放到最外層去測 |
| 6. 斷言實作方式 | 最外層的測試去驗內部的做法 |

### 遷移：保護力不能降低

現在的 1,058 個情境幾乎都是 ④ 的寫法，同時擔任 ① 和 ③ 的角色。不會一次重寫，而是跟著架構的重構一起搬：

1. 先把四層的界線寫進規格，新的驗收條件從現在起照這個方式寫。
2. 把語言的 contract 拆成獨立的 `facts` crate 時，建立 `lang_<x>/tests/` 和假的語言，把事實的斷言搬到 ①。
3. 建立 `report/tests/`，把格式的斷言搬到 ③。
4. 最後替 ④ 瘦身，每條驗收條件只留串接需要的情境。

搬的時候只守一條規則：**先確認新一層的測試存在，並且看過它失敗（故意把程式弄壞一次），才刪掉舊情境裡的那個斷言。**沒有這一步，所謂的搬移就只是刪除。

## AI 為什麼會往這個方向寫

1 萬層深的端到端測試是 AI 的工作線寫的，補 300 個目錄是 Claude 提議的。它們有一個共同點：**看起來在增加保護力。**多測一個語言、多測一層深度，很難說它是錯的。

但測試的價值不在數量，在每個測試只負責一件事，而且是在對的那一層負責。這個界線 AI 不會自己守，因為它看到的是「這條驗收條件還沒有 PHP 的情境」，看不到「這條驗收條件根本不該由 PHP 來測」。

跟上一篇[AI 放手重構之後]({{< ref "/post/ai-refactoring-after-letting-go" >}})的「一處就好」是同一件事，只是換了一個角度：那篇講測試要跟著重構的階段換寫法，這篇講測試要跟著架構的界線分層。界線畫在哪裡，人要先想清楚；畫好之後，寫進規格，AI 就能照著寫。

## 參考資源

- [cargo-mutants：Rust 的變異測試工具](https://mutants.rs/)
- [cargo-nextest：profile 與測試篩選](https://nexte.st/docs/configuration/)
- [libtest-mimic：自訂測試 harness](https://github.com/LukasKalbertodt/libtest-mimic)
- [trycmd：以檔案描述 CLI 測試](https://docs.rs/trycmd)
- [Martin Fowler：The Practical Test Pyramid](https://martinfowler.com/articles/practical-test-pyramid.html)
- [tree-sitter](https://tree-sitter.github.io/tree-sitter/)
