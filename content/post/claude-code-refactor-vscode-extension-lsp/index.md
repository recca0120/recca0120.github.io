---
title: '用 Claude Code 把 VS Code 擴充套件重構成 LSP：303 個 expect 一個都沒改'
description: '用 Claude Code 把 26 萬安裝的 VS Code 擴充套件重構成 LSP：先守住 expect、修好邊界，再用 fake 接起 client、server 和核心，最後才換成獨立程序。'
slug: claude-code-refactor-vscode-extension-lsp
date: '2026-12-26T05:04:01+08:00'
image: featured.jpg
categories:
- Testing
tags:
- Claude Code
- LSP
- VS Code
- TypeScript
- Testing
draft: false
---

我請 Claude Code 把 [PHPUnit & Pest Test Explorer](https://marketplace.visualstudio.com/items?itemName=recca0120.vscode-phpunit) 重構成 LSP（Language Server Protocol）架構。分析、執行、除錯全部搬進獨立的 language server，從第一個 commit 到移除舊程式，大約 15 個小時。

在那之前，我花了四個星期做別的事：修 bug、改名、釐清邊界，還有不斷告訴它「測試不要改」。

原本的驗收測試有 48 個檔案、303 個 `expect`。搬完之後 303 個都在，預期的答案沒有一個被改過。這篇記錄中間的決策和重構順序，包括 Claude 判斷錯的地方，和我自己踩到的。

> 這篇的範圍：LSP 版本寫這篇時還在 Draft PR，後來已經在 2026-12-26 隨 [3.13.0](https://github.com/recca0120/vscode-phpunit/releases/tag/v3.13.0) 發布。時間和數字來自 git log、GitHub 和我跟 Claude Code 的對話紀錄。

## 一開始它說不建議做

12 月 3 日我問：「這個專案如果改成 LSP 辦得到嗎？」

Claude 的回答是可以，但不建議。LSP 沒有測試相關的協定，沒有測試樹、沒有執行狀態、沒有 coverage，其他編輯器只會拿到功能的子集。它規劃的方案是另外做一個小 server，VS Code 這邊保持原樣。

我覺得不對。LSP 底層是 JSON-RPC，可以自訂 request，也可以用 notification 持續推事件，沒道理做不到一模一樣。講完之後它承認，自己把「標準沒有」講成了「做不到」。後來查資料，[rust-analyzer 也是自訂訊息](https://github.com/rust-lang/rust-analyzer/blob/master/docs/book/src/contributing/lsp-extensions.md)來列測試和跑測試。

接著它開始研究 Neovim 要怎麼接。我又拉回來一次：先讓 VS Code 自己走 LSP，功能一樣了再談別的編輯器。VS Code 有現成的驗收測試，可以證明協定夠不夠用，Neovim 什麼都沒有。

這兩次對話決定了目標：**同一個產品、同一組測試，只把裡面的引擎搬到另一個程序。**

## 先想測試怎麼接過去

方向定了之後，我問的第一個問題是「測試要怎麼無痛接過去」，架構圖之後再畫。

這個專案的驗收測試本來就不碰內部類別。它用假的 `vscode` 啟動真的 extension，跑真的 PHPUnit 和 Pest，再檢查測試樹和執行結果。只要這幾個接點不變，中間多一個 server，測試不需要知道。

```text
驗收測試：假的 vscode → extension → LSP client ⇄ 記憶體 ⇄ server → phpunit → 真的 PHP
正式環境：真的 VS Code → extension → LSP client ⇄  IPC  ⇄ server → phpunit → 真的 PHP
```

唯一換掉的是傳輸。client 用官方的 [`vscode-languageclient`](https://github.com/microsoft/vscode-languageserver-node)，只覆寫「怎麼連到 server」這個方法（節錄）：

```typescript
import { startInMemoryServer } from 'phpunit-language-server/testing';
import { vi } from 'vitest';
import { BaseLanguageClient, type LanguageClientOptions } from 'vscode-languageclient';

export * from 'vscode-languageclient';

class InMemoryLanguageClient extends BaseLanguageClient {
    constructor(id: string, name: string, _server: unknown, options: LanguageClientOptions) {
        super(id, name, options);
    }

    // 正式環境會在這裡開新程序，測試改成兩條記憶體串流
    protected async createMessageTransports() {
        return startInMemoryServer();
    }
}

export const LanguageClient = vi.fn(InMemoryLanguageClient);
```

再用 Vitest 的 alias 換掉，測試檔完全不用動：

```typescript
export default defineConfig({
    resolve: {
        alias: {
            'vscode-languageclient/node': resolve(__dirname, 'fakes/languageClient.ts'),
            vscode: resolve(__dirname, 'fakes/vscode/index.ts'),
        },
    },
});
```

訊息還是會真的序列化再解析。client 如果偷偷塞了一個 function 或 class 實例過去，測試會壞，不會等到換成獨立程序才發現。這種把外部依賴換成記憶體版本的做法，我在 [DI + Fake + in-memory]({{< ref "/post/di-fake-in-memory-testing" >}}) 寫過。

Claude 原本判斷官方 client 在假的 `vscode` 裡跑不起來，打算讓驗收測試繞過它，只靠 e2e 驗證。我堅持 client 和 server 要一起走 ATDD，實際試了才知道可以跑，只是假的 `vscode` 有幾個地方不夠像，例如事件只通知第一個監聽者。補好之後，還要讓官方 client 用真的計時器，不然測試一開 fake timers，訊息就停住了。

## 搬家前先修邊界

LSP 本體能在一天內搬完，是因為核心套件 `packages/phpunit` 早就不認得 `vscode`。搬完後的行數很能說明這件事（不含測試）：

| 套件 | 行數 | 負責什麼 |
|---|---|---|
| `phpunit` | 12,192 | 解析 PHP、組指令、啟動程序、讀懂輸出 |
| `language-server` | 804 | 專案、監看檔案、未存檔內容、執行與取消 |
| `vscode` | 2,740 | 測試樹、結果、對話框、除錯 session |

server 只有 804 行，它幾乎只是把訊息轉給核心。

前面四個星期有一大部分在處理漏掉的邊界。例如負責排版的 `Printer` 拿著整個 `PHPUnitXML`，只為了把相對路徑接成絕對路徑。直接搬的話，client 就得擁有 server 裡的物件。

### AI 看得到依賴，看不到理由

這段期間最值得記的是 Fixer 事件。

Pest 和 PHPUnit 每個版本的輸出都有自己的毛病，我刻意一個毛病一個 Fixer 分開放。Claude 分析依賴時看到循環引用，把其中幾個 Fixer 併進了別的類別。

**1,276 加 521 個測試全部通過。** 測試保護得了行為，保護不了「為什麼這樣切」。而且一個星期前的 commit 訊息就寫著這是刻意保留的，它沒有去查。

還原之後，我們把規則寫進 `CLAUDE.md`。合併、搬移或刪除模組之前，要先：

1. 用 `git log --follow` 和測試標題查當初的意圖。
2. 問每個部分會因為什麼而改。原因不同就分開，只有一個呼叫者不算合併的理由。
3. 列出邊界和打算怎麼動，先給我看。
4. 查不到理由就停下來問。

能用工具擋的就交給 lint。例如 extension 只能用 server 的協定檔，[Biome 的 `noRestrictedImports`](https://biomejs.dev/linter/rules/no-restricted-imports/) 就能守住：

```json
{
    "noRestrictedImports": {
        "level": "error",
        "options": {
            "paths": {
                "phpunit-language-server": "Of the language server, use only its protocol."
            }
        }
    }
}
```

後來再看那個循環引用，真正放錯地方的是旁邊一個解讀輸出的方法。搬走它，循環就消失了，Fixer 一個都不用動。

## 搬的順序

| 時間 | 步驟 | 靠什麼驗證 |
|---|---|---|
| 12/25 09:43 | server 只會啟動和停止 | 真實 VS Code 的 e2e |
| 10:54 | 驗收測試改走記憶體連線，還沒搬功能 | 原有測試全過 |
| 12:47 | 搬「找測試」：設定、監看、未存檔內容 | 原有測試 |
| 19:01 | server 當掉後重新列出測試 | 新測試 |
| 23:51 | 搬「執行」：結果、取消、coverage | 原有測試 |
| 12/26 00:27 | 搬「除錯」 | 原有測試 |
| 00:51 | 刪掉 extension 裡的舊程式 | 全部重跑 |

**先通管線，再搬功能。** 10:54 那一步什麼都沒搬，只確認每個測試都會先連上 server。之後壞了，就知道是搬移的問題，不是連線。

「找測試」原本想分三次搬，最後一次做完。檔案變動、未存檔內容和多資料夾都要用同一份索引，分開搬會讓 client 和 server 各有一份，兩邊對不起來。

## 幾個設計決策

**執行也放進 server。** 只搬分析風險小很多，VS Code 使用者也感覺不出差別。但下一個編輯器就得自己重寫啟動 PHP、Docker、解析輸出那一整套。

**一個 server 管所有資料夾。** 官方的 multi-root 範例是一個資料夾開一個 server。我們共用一個，解析器只要載入一次，這也是 [VS Code wiki](https://github.com/microsoft/vscode/wiki/Adopting-Multi-Root-Workspace-APIs) 建議的方向。

**能用標準就不自訂。** 取消用 `$/cancelRequest`，未存檔內容用 `didChange`，監看用 `didChangeWatchedFiles`。自訂的只有標準沒有的部分：

```typescript
// server → client：測試清單有變、執行中發現新的測試、執行結果
export const DidChangeTestsNotification = new NotificationType<TestsParams>(
    'phpunit/didChangeTests',
);
export const DidAddTestNotification = new NotificationType<AddedTestParams>('phpunit/didAddTest');
export const DidReportRunNotification = new NotificationType<RunReportParams>(
    'phpunit/didReportRun',
);

// client → server：跑測試，跑完才回覆，附上 coverage
export const RunRequest = new RequestType<RunParams, RunResult, void>('phpunit/run');
```

**執行中 server 當掉，不自動重跑。** 測試可能會改到資料庫。結束那次執行、把沒結果的標成略過、顯示錯誤，讓使用者自己決定。

### 過渡做法差點變成設計

有些 data set 靜態分析算不出來，要等 PHPUnit 跑了才知道名字。執行功能還在 extension 的那幾個小時，Claude 讓 extension 自己把它們加進測試樹。執行搬到 server 之後，這段沒有改回來，還被它寫成「刻意這樣做的地方」準備放進文件。

我讀到那句時覺得方向反了。執行的是 server，應該由 server 補進索引，再通知 extension 畫出來。對照原本的程式，本來就是索引在判斷。

AI 會替自己寫的過渡程式找到合理的理由。**搬完之後，要逐一問它：這段是設計，還是當時的權宜之計？**

## 測試全綠也沒抓到的問題

記憶體連線有它的盲點。設定檔寫成 `-c phpunit.custom.xml` 這種相對路徑時，驗收測試全過，真實 VS Code 的 e2e 卻列不出測試。原因是獨立的 server 程序就在專案目錄裡啟動，相對路徑提早被找到，專案根目錄變成了 `.`。這種問題只有真的開程序才會出現。

還有一個是使用者早就會遇到的 bug。`describe` 裡同時有 `adds 10` 和 `adds 1000`，前者的結果會跑到後者身上。兇手是一個處理 Pest 截短名稱的 `AliasMap`。我只是問了一句「這個還需要嗎」，Claude 拿掉它、用真的 Pest 重跑，才發現它不但多餘，還會標錯結果。

反過來，也有做過頭的時候。我問整條鏈路有沒有完整的整合測試，它馬上寫了新的測試，還改了打包設定。我回它：「應該是原本的 `expect` 就要能過啊？」那些改動沒有留下來。

## 怎麼確定 expect 真的沒變

「測試沒改」這句話，AI 說了不算，我自己看 diff 也會漏。所以大搬家之後會用腳本，把前後兩個版本的 `expect` 全部抽出來比。這是精簡版：

```python
import collections, re, subprocess, sys

def git(*args):
    return subprocess.run(['git', *args], capture_output=True, text=True, check=True).stdout

def expects(source):
    found = []
    for match in re.finditer(r'\bexpect\(', source):
        end, depth = match.end(), 1
        # 一路讀到這個敘述結尾的分號，或外層括號的結尾；括號裡的分號不算
        while end < len(source) and depth >= 0 and not (source[end] == ';' and depth == 0):
            depth += {'(': 1, '{': 1, '[': 1, ')': -1, '}': -1, ']': -1}.get(source[end], 0)
            end += 1
        found.append(re.sub(r'[\s,]+', '', source[match.start():end]))
    return found

def collect(ref, name):
    counter = collections.Counter()
    for path in git('ls-tree', '-r', '--name-only', ref).splitlines():
        if re.search(name, path):
            counter.update(expects(git('show', f'{ref}:{path}')))
    return counter

before, after = (collect(ref, sys.argv[3]) for ref in sys.argv[1:3])
print(f'{sum(before.values())} -> {sum(after.values())}')
for text in (before - after):
    print('不見了或被改掉：', text[:150])
```

```bash
python3 expects.py dev feat/lsp '/extension\.[^/]*\.test\.ts$'
# 303 -> 327
```

沒有任何一行「不見了或被改掉」，多出來的 24 個是新行為，例如 server 當掉。

> 這支腳本是用文字比對的，字串裡如果有不成對的括號會切錯位置。它適合抓「有沒有被動過」，不能代替看 diff。

光比 `expect` 還不夠，測試的輸入也不能動。Claude 曾經為了換測試入口，在 helper 裡偷偷替每段 PHP 補上一個方法，`expect` 一個字沒變，測試驗的東西卻不一樣了。所以規則是 **arrange 和 expect 都不能改**。

## 跟 Claude Code 配合，有用的幾句話

- **「你怎麼證實？」** 它會從「應該沒問題」變成先用真的 PHPUnit 重現，再給數字。
- **「先討論，不要動手。」** 協定和邊界的錯，改文字比改程式便宜。
- **「你有考慮職責和過度設計嗎？」** 有一次它列了四項要改的邊界，被我這樣一問，承認其中兩項只是在替 LSP 預先鋪路。
- **「應該先做，再等。」** CI 的 macOS 機器常要排很久，不相干的工作不該跟著停。

重複講的事不要靠它記，寫進 `CLAUDE.md` 或 lint。這個專案的對話長到被壓縮了 39 次，留在對話裡的規則遲早會不見。

## 最後再把歷史整理乾淨

LSP 分支最後累積了 43 個 commit，很多是改名、改回來和清理。我不想把過程留給以後 review 的人，所以從最新的 `dev` 重切成 6 個：

1. 搬資料夾，行為不變。
2. 加入 language server，還沒有人用它。
3. **用 fake 接起 client、server 和核心，原本的測試全部走這條鏈。**
4. 換成獨立的 server 程序，加上打包和 e2e。
5. 用 lint 守住邊界。
6. 文件。

做法是直接拿最終的檔案內容來切，不重放舊 commit，所以沒有衝突要解。切完用 `git diff` 比對新舊分支，結果是空的。

第 3 個 commit 是整個重構的縮影。它還沒有真正的 server 程序，e2e 在這一步也還不會過，但原本的 303 個 `expect` 已經走完整條新的路。

## 值不值得

只看 VS Code 使用者，幾乎感覺不到差別。代價倒是很具體：多一個 Node 程序，小專案約吃 95 MB，2,000 個測試檔的專案在 104 到 140 MB 之間，列完測試要 1.9 到 4.3 秒（在負載很重的開發機上量的）。

如果沒有打算支援其他編輯器，我會停在「先修邊界」那一步。這一個月合併了 292 個 PR，修掉的 bug 和重新載入變快的部分，不需要 LSP 就已經陸續交到使用者手上了。

## 參考資源

- [Language Server Protocol 3.18 規格](https://microsoft.github.io/language-server-protocol/specifications/lsp/3.18/specification/)
- [VS Code：Language Server Extension Guide](https://code.visualstudio.com/api/language-extensions/language-server-extension-guide)
- [微軟 lsp-sample 範例](https://github.com/microsoft/vscode-extension-samples/tree/main/lsp-sample)
- [rust-analyzer 的 LSP 擴充訊息](https://github.com/rust-lang/rust-analyzer/blob/master/docs/book/src/contributing/lsp-extensions.md)
- [VS Code wiki：Adopting Multi Root Workspace APIs](https://github.com/microsoft/vscode/wiki/Adopting-Multi-Root-Workspace-APIs)
- [Martin Fowler：Branch By Abstraction](https://martinfowler.com/bliki/BranchByAbstraction.html)
- [vscode-phpunit 原始碼](https://github.com/recca0120/vscode-phpunit)
