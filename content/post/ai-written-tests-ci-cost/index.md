---
title: 'AI 寫的測試讓 CI 從 9 分鐘變成跑不完：從 commit 紀錄還原三週的失控'
description: '一個 82% commit 由 AI 寫的 .NET 專案，測試只多了 1.6 倍，CI 機器時間卻變成 4.8 倍。從 git 和 GitHub Actions 紀錄還原原因，整理給 AI 的測試成本原則。'
slug: ai-written-tests-ci-cost
date: '2026-12-14T21:30:00+08:00'
image: featured.jpg
categories:
- Testing
tags:
- Testing
- AI
- Claude Code
- xUnit
- Testcontainers
draft: false
---

我最近加入一個專案，CI 已經跑不完了。回頭翻紀錄才發現，11 月 25 日它跑一次只要 9 分鐘。到了 12 月 1 日，每次跑到 30 分鐘左右就被取消，一次都沒跑完。這段期間測試數量只多了 1.6 倍，但 CI 吃掉的機器時間變成 4.8 倍。

這個專案的程式幾乎都是 AI 寫的。叫 AI 寫程式的人要求它「用 TDD」，但從來沒告訴它測試要寫在哪一層、要花多少成本。AI 寫測試的成本就是這樣失控的。

> 這篇的範圍：專案不是我開的，我是最近才加入。加入後我先分析現況，以下的開發路徑全部是從 git log、PR 和 GitHub Actions 的執行紀錄推回來的。專案名稱和業務細節都拿掉了，數字照實寫。

## 專案背景

這是一個 .NET 10 的後端服務，搭配 PostgreSQL、Redis，再加上幾個網頁前端。從 2026-09-06 開始，到現在共 2,624 個 commit：

- 2,144 個的作者直接是 `Claude`，占 82%。
- 剩下的大多也帶著 `Co-Authored-By: Claude ...`。
- 第一批 commit 全是規格書和實作計畫，用的是「寫計畫 → 照計畫 TDD」的流程。

72 份計畫書裡「TDD」出現了 24 次，但**沒有一份寫到測試該放在哪一層、可以花多少時間**。

後端測試用 xUnit，整合測試用 [Testcontainers](https://dotnet.testcontainers.org/) 起 PostgreSQL 和 Redis，再用 `WebApplicationFactory` 把整台 ASP.NET Core 伺服器跑在記憶體裡。這套組合本身沒問題，問題出在用法。

## 時間線：三週發生了什麼

我在 master 上每週挑一個 commit，數測試檔裡的幾個指標：

| 日期 | 測試檔 | 端對端測試檔 | `[Fact]`／`[Theory]` | 每個測試自己開伺服器 | sleep |
|---|---|---|---|---|---|
| 09-13 | 81 | 12 | 669 | — | 14 |
| 11-15 | 141 | 24 | 1,116 | — | 17 |
| 11-22 | 186 | 34 | 1,458 | 18 | 20 |
| 11-29 | 311 | 64 | 2,183 | — | 27 |
| 12-06 | 451 | 116 | 3,404 | — | 40 |
| 12-14 | 623 | 173 | 4,810 | 500 | 62 |

「每個測試自己開伺服器」數的是測試方法裡 `await using var f = XxxHost.Create(host)` 這種寫法，只在幾個關鍵日期算過，沒算的格子留空。

轉折點在 11 月 22 日前後。那週 CI 上線，隔天專案把協作規則寫進 CLAUDE.md，好幾個人開始各自叫 AI 平行開發。AI 的 commit 從 11 月中每週 67 個，一路漲到 12 月第一週的 390 個。

測試跟著暴增。三週內端對端測試檔從 34 個變成 173 個，每個測試自己開伺服器的地方從 18 處變成 500 處。

## CI 的反應

用 `gh run list` 和 `gh api .../jobs` 把每次 CI 的 dotnet job 時間拉出來：

| 期間 | 狀態 | dotnet 測試時間 |
|---|---|---|
| 11/22–11/25 | 單一 job，幾乎都成功 | 中位數 9 分鐘 |
| 12/01–12/03 | 單一 job，全部被取消 | 約 30 分鐘時被取消 |
| 12/04 | 拆 4 片平行跑 | 4 片分別 19、14、6、4 分鐘，合計 43 分鐘 |
| 12/14 | 換自架 ARM runner，最多 2 片同時跑 | 最慢的一片中位數 24 分鐘；最久一次從觸發到結束 171 分鐘 |

拿 11/25 和 12/04 比：

- `[Fact]`／`[Theory]` 從 1,842 個變成 2,961 個，**1.6 倍**。
- 每個測試自己開伺服器的地方從 56 處變成 107 處，**1.9 倍**。
- CI 機器時間從 9 分鐘變成 43 分鐘，**4.8 倍**。

成本成長比測試數量快得多。每一支新測試都比舊的更貴。

## AI 怎麼處理「CI 跑不完」

從 `.github/workflows` 的 commit 紀錄可以看到 AI 依序做了這些事：

1. 12/02：job timeout 從 30 分鐘調到 45 分鐘。
2. 12/02：加上 `--blame-hang` 和每分鐘印記憶體、負載的監控，想抓出是哪個測試卡住。
3. 12/03：timeout 再調到 60 分鐘。
4. 12/04：拆成 4 片平行跑。
5. 12/14：換成自架 runner，timeout 維持 60 分鐘。

同一段時間，pre-push hook 的註解寫著「全套 dotnet test 太慢，不放 hook」。某份文件記著有 19 個測試「只在整套同時跑時失敗」，單獨跑會過，判斷為「整套負載造成（既有已知現象）」。

這些修法都在處理症狀。timeout、分片、hook、runner 都改過了，**唯一沒動過的是測試本身的寫法**。

## 成本花在哪裡

我照原專案的結構重寫了一個示意版，業務換成「後台角色權限」，寫法保持一致：

```csharp
[Collection("app")] // 230 個類別共用這個 collection，xUnit 會把它們排成一條隊伍依序執行
public sealed class RoleReportEndToEndTests(AppFixture app)
{
    [Fact]
    public async Task Migration_grants_report_permission_to_builtin_role()
    {
        // ① 每個測試自己啟動一整台 Host：DI、migration 檢查、二十幾個背景服務全部跑一遍
        await using var factory = app.CreateFactory(b => b.UseSetting("Tenant:Hosts:0", "tenant.test"));

        // ② 啟動整台伺服器，只為了拿一條資料庫連線
        await using var conn = await factory.Services.GetRequiredService<IDbConnectionFactory>().OpenAsync();
        await using var tx = await conn.BeginTransactionAsync();

        // ③ 全域鎖：所有用到同一個 key 的測試只能輪流進來
        await conn.ExecuteAsync("SELECT pg_advisory_xact_lock(1001)", transaction: tx);

        var perms = await conn.QuerySingleAsync<string[]>(
            "SELECT permissions FROM roles WHERE name = 'tenant-admin'", transaction: tx);
        Assert.Contains("report.view", perms);
    }

    [Fact]
    public async Task Report_menu_appears_after_login()
    {
        await using var factory = app.CreateFactory(b => b.UseSetting("Tenant:Hosts:0", "tenant.test"));
        var client = factory.CreateClient();
        await client.PostAsJsonAsync("/login", new { user = "admin", password = "pw" });

        // ④ 抓不準時序就 sleep：每跑一次就固定多花半秒
        await Task.Delay(500);

        var menu = await client.GetFromJsonAsync<string[]>("/api/menu");
        Assert.Contains("reports", menu);
    }
}
```

單看每一支都沒錯，也一定會過。問題在把它們乘上幾百倍之後。

**① 和 ② 是最大的成本。** 第一支測試要驗的是「migration 有沒有把權限寫進角色」，這只需要一個已經套好 schema 的資料庫。結果每個 `[Fact]` 都啟動一台伺服器，原專案這樣寫的地方有 500 處。

**③ 加上 collection，讓測試只能一個一個跑。** xUnit 預設會平行執行不同 collection，但同一個 collection 裡的測試類別一律依序執行（見 [xUnit 的平行化說明](https://xunit.net/docs/running-tests-in-parallel)）。原專案有 230 個類別放在同一個 collection，還有 9 處搶同一把 advisory lock。

**④ 是看得到的固定成本。** 後端有 62 處 `Task.Delay`／`Thread.Sleep`，瀏覽器 e2e 還有 84 處 `wait_for_timeout`。

## 為什麼 AI 會這樣寫

我不覺得這是 AI 能力不夠。它照著拿到的指示做，而指示只有一半。

**「要測」講了，「測在哪、花多少」沒講。** 計畫書要求 TDD，還要求每條驗收條件都要有測試。對 AI 來說，最不會被質疑的證明就是打真的 HTTP、連真的資料庫，所以它一路往最高的那一層寫。

**AI 每次只看到眼前這一支。** 它寫完一支測試，跑一下，綠燈，任務完成。整套測試變慢多少不在它的回饋迴圈裡。等 CI 變紅，接手處理的是另一個 session，看到的問題是「CI 逾時」，而不是「測試寫法太貴」，自然就去調 timeout。

**最省事的路徑剛好最貴。** 需要不同設定時，`CreateFactory` 多開一台只要一行；把設定改成能注入、讓測試共用同一台，要重構夾具。AI 每次都選前者，每次都合理。

**多人平行開發會放大問題。** 每個人的 AI 各寫各的，沒有人負責整體的測試預算。

## 改寫成「結構相同、成本正確」的版本

同樣兩個驗收條件，拆成三層：

```csharp
// 第一層：純邏輯，不碰資料庫也不碰 HTTP（毫秒級）
public sealed class RolePermissionsTests
{
    [Fact]
    public void Tenant_admin_has_report_permission() =>
        Assert.Contains("report.view", RolePermissions.For("tenant-admin"));
}

// 第二層：只要資料庫的測試，用共用容器加 transaction rollback，不啟動 Host
[Collection("postgres")]
public sealed class RoleMigrationTests(PostgresFixture db)
{
    [Fact]
    public async Task Migration_grants_report_permission_to_builtin_role()
    {
        await using var t = await db.BeginRollbackAsync(); // 測完自動 rollback，測試之間不互相污染，也不需要全域鎖
        var perms = await t.QuerySingleAsync<string[]>(
            "SELECT permissions FROM roles WHERE name = 'tenant-admin'");
        Assert.Equal(RolePermissions.For("tenant-admin"), perms);
    }
}

// 第三層：真的要走 HTTP 的主流程只留一支，同一組設定的 Host 由 class fixture 共用
public sealed class TenantHostFixture(AppFixture app) : IAsyncLifetime
{
    public WebApplicationFactory<Program> Factory { get; private set; } = null!;
    public Task InitializeAsync()
    {
        Factory = app.CreateFactory(b => b.UseSetting("Tenant:Hosts:0", "tenant.test"));
        return Task.CompletedTask;
    }
    public async Task DisposeAsync() => await Factory.DisposeAsync();
}

[Collection("app")]
public sealed class ReportMenuEndToEndTests(TenantHostFixture tenant) : IClassFixture<TenantHostFixture>
{
    [Fact]
    public async Task Report_menu_appears_after_login()
    {
        var client = tenant.Factory.CreateClient();
        await client.PostAsJsonAsync("/login", new { user = "admin", password = "pw" });

        // 不 sleep：選單快取改成登入時同步失效，或注入 FakeTimeProvider 由測試推進時間
        var menu = await client.GetFromJsonAsync<string[]>("/api/menu");
        Assert.Contains("reports", menu);
    }
}
```

這一版 Host 只啟動一次，資料庫測試不需要 Host，也不搶鎖，純邏輯的部分毫秒級就跑完。驗收條件一條都沒少，而且還多了一支純邏輯的測試。這裡用到的 `BeginRollbackAsync`、`QuerySingleAsync` 是示意用的夾具方法，原專案已經有類似的 `RollbackTx`，只是被包在 Host 裡用。

## 要寫進 CLAUDE.md 的測試原則

叫 AI 寫測試時，除了「要 TDD」，還要給它這些規則。我會直接放進專案的 CLAUDE.md：

```markdown
## 測試成本規則

- 先選最低的那一層：純邏輯 → 單元測試；SQL／migration → 共用資料庫容器 + transaction rollback；
  只有「必須經過 HTTP／WebSocket 才看得到」的行為才寫端對端測試。
- 端對端測試一個功能只留主流程一支，邊界條件往下層寫。
- 不准在測試方法裡啟動新的 Host。需要不同設定時，用 class fixture 共用，或把設定改成可注入。
- 不准用 Task.Delay / Thread.Sleep / wait_for_timeout 等時間。等條件成立，或注入 TimeProvider。
- 不准用全域鎖隔離測試，用 transaction rollback 或獨立資料。
- 新增測試後，回報整套（或該分片）時間的變化；變慢超過 10% 要說明原因。
```

最後一條最重要。AI 之所以一路往貴的方向寫，就是因為成本不在它的回饋迴圈裡。要求它回報時間，等於把整體成本變成它看得到的訊號。

這也是我在 [AI Agent 時代為什麼更需要好測試]({{< ref "/post/agent-friendly-testing" >}}) 提過的觀點：測試的回饋要快、要可信，AI 才用得上。用 [DI + Fake + in-memory]({{< ref "/post/di-fake-in-memory-testing" >}}) 把外部依賴換掉，就能把大部分測試從「啟動整台伺服器」降成毫秒級。

## 回頭看

這個專案的每一支測試都過了，每條驗收條件也都有測試，從覆蓋率看找不到問題。但 CI 從 9 分鐘一路漲到跑不完，有 19 個測試只在整套一起跑時才失敗。

AI 會照你給的規則把事情做完，但不會替你維持整體的預算。測試要放在哪一層、可以花多少時間，這種原則必須由人寫清楚。沒寫，它就會一層一層往最貴的方向堆。

## 參考資源

- [xUnit.net：Running Tests in Parallel](https://xunit.net/docs/running-tests-in-parallel)
- [ASP.NET Core 整合測試（WebApplicationFactory）](https://learn.microsoft.com/zh-tw/aspnet/core/test/integration-tests)
- [Testcontainers for .NET](https://dotnet.testcontainers.org/)
- [Martin Fowler：The Practical Test Pyramid](https://martinfowler.com/articles/practical-test-pyramid.html)
- [Google Testing Blog：Just Say No to More End-to-End Tests](https://testing.googleblog.com/2015/04/just-say-no-to-more-end-to-end-tests.html)
- [.NET 的 TimeProvider 與 FakeTimeProvider](https://learn.microsoft.com/en-us/dotnet/standard/datetime/timeprovider-overview)
