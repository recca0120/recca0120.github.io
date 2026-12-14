---
title: 'AI-Written Tests Took CI from 9 Minutes to Never Finishing: Three Weeks Rebuilt from Git History'
description: 'In a .NET project where 82% of commits came from AI, tests grew 1.6x but CI machine time grew 4.8x. Tracing why from git and GitHub Actions logs, plus test-cost rules to give your AI.'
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

I recently joined a project whose CI no longer finished. Digging through the history, I found that on November 25 it took only 9 minutes. By December 1, every run was cancelled at around the 30-minute mark, and none of them finished. Over that stretch the number of tests grew 1.6x, while the machine time CI burned grew 4.8x.

Almost all of the code in this project was written by AI. The people driving it asked for "TDD", but never told it which layer a test belongs in or how much a test is allowed to cost. That gap is how the cost of AI-written tests got out of hand.

> Scope: I didn't start this project; I joined it recently, and analyzing the current state was the first thing I did. Everything below about how it was built is reconstructed from git log, pull requests, and GitHub Actions run history. The project name and business details are removed. The numbers are real.

## The project

It's a .NET 10 backend with PostgreSQL and Redis, plus a few web frontends. It started on 2026-09-06 and has 2,624 commits:

- 2,144 of them have `Claude` as the author, which is 82%.
- Most of the rest still carry `Co-Authored-By: Claude ...`.
- The first batch of commits is all specs and implementation plans, following a "write the plan, then TDD the plan" workflow.

Across 72 plan documents, "TDD" appears 24 times, but **not one of them says which layer tests should live in or how much time they may take**.

Backend tests use xUnit. Integration tests use [Testcontainers](https://dotnet.testcontainers.org/) to start PostgreSQL and Redis, then `WebApplicationFactory` to run the whole ASP.NET Core server in memory. That stack is fine. The problem is how it was used.

## Timeline: what happened in three weeks

I picked one commit per week on master and counted a few things in the test files:

| Date | Test files | End-to-end test files | `[Fact]`/`[Theory]` | Tests that start their own server | sleeps |
|---|---|---|---|---|---|
| 09-13 | 81 | 12 | 669 | — | 14 |
| 11-15 | 141 | 24 | 1,116 | — | 17 |
| 11-22 | 186 | 34 | 1,458 | 18 | 20 |
| 11-29 | 311 | 64 | 2,183 | — | 27 |
| 12-06 | 451 | 116 | 3,404 | — | 40 |
| 12-14 | 623 | 173 | 4,810 | 500 | 62 |

"Tests that start their own server" counts lines like `await using var f = XxxHost.Create(host)` inside test methods. I only counted it on a few key dates; the empty cells weren't measured.

The turning point is around November 22. CI went live that week, the next day the team wrote its collaboration rules into CLAUDE.md, and several people started running AI in parallel on separate branches. AI commits went from 67 a week in mid-November to 390 in the first week of December.

Tests exploded with them. In three weeks, end-to-end test files went from 34 to 173, and places where a test starts its own server went from 18 to 500.

## How CI reacted

I pulled the dotnet job durations for every run with `gh run list` and `gh api .../jobs`:

| Period | State | dotnet test time |
|---|---|---|
| 11/22–11/25 | Single job, almost always green | Median 9 minutes |
| 12/01–12/03 | Single job, every run cancelled | Cancelled around 30 minutes |
| 12/04 | Split into 4 parallel shards | 19, 14, 6 and 4 minutes, 43 minutes in total |
| 12/14 | Self-hosted ARM runner, at most 2 shards at once | Slowest shard median 24 minutes; longest run 171 minutes from trigger to finish |

Comparing 11/25 with 12/04:

- `[Fact]`/`[Theory]` went from 1,842 to 2,961, **1.6x**.
- Places where a test starts its own server went from 56 to 107, **1.9x**.
- CI machine time went from 9 minutes to 43, **4.8x**.

Cost grew much faster than test count. Each new test was more expensive than the ones before it.

## How the AI handled "CI won't finish"

The commit history of `.github/workflows` shows what the AI did, in order:

1. 12/02: raised the job timeout from 30 to 45 minutes.
2. 12/02: added `--blame-hang` and a monitor printing memory and load every minute, to find which test hung.
3. 12/03: raised the timeout to 60 minutes.
4. 12/04: split the suite into 4 parallel shards.
5. 12/14: moved to a self-hosted runner, keeping the 60-minute timeout.

Over the same period, a comment in the pre-push hook says "the full dotnet test suite is too slow, so it's not in the hook". One document records 19 tests that "fail only when the whole suite runs together", pass when run alone, and were written off as "caused by full-suite load (a known issue)".

Every one of these fixes treats a symptom. Timeouts, shards, hooks and runners all changed. **The only thing nobody touched was how the tests were written.**

## Where the cost goes

I rewrote an illustrative version with the same structure as the original project, with the business domain swapped for "admin role permissions":

```csharp
[Collection("app")] // 230 classes share this collection; xUnit runs them one after another
public sealed class RoleReportEndToEndTests(AppFixture app)
{
    [Fact]
    public async Task Migration_grants_report_permission_to_builtin_role()
    {
        // ① Every test boots a whole Host: DI, migration check, two dozen background services
        await using var factory = app.CreateFactory(b => b.UseSetting("Tenant:Hosts:0", "tenant.test"));

        // ② Boots the whole server just to get one database connection
        await using var conn = await factory.Services.GetRequiredService<IDbConnectionFactory>().OpenAsync();
        await using var tx = await conn.BeginTransactionAsync();

        // ③ A global lock: every test using the same key has to take turns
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

        // ④ Unsure about timing, so sleep: half a second added to every run
        await Task.Delay(500);

        var menu = await client.GetFromJsonAsync<string[]>("/api/menu");
        Assert.Contains("reports", menu);
    }
}
```

Each test on its own is correct and passes. The trouble starts when you multiply them by a few hundred.

**① and ② are the biggest cost.** The first test checks whether a migration wrote a permission into a role. All it needs is a database with the schema applied. Instead, every `[Fact]` boots a server. The original project does this in 500 places.

**③ plus the collection makes tests run one at a time.** xUnit runs different collections in parallel by default, but test classes in the same collection always run sequentially (see [xUnit's parallelization docs](https://xunit.net/docs/running-tests-in-parallel)). The original project has 230 classes in one collection, and 9 places fighting over the same advisory lock.

**④ is the visible fixed cost.** The backend has 62 `Task.Delay`/`Thread.Sleep` calls, and the browser e2e suite has another 84 `wait_for_timeout` calls.

## Why the AI wrote tests this way

I don't think this is the AI lacking skill. It followed its instructions, and the instructions were only half there.

**"Test it" was said; "test it where, at what cost" wasn't.** The plans required TDD and a test for every acceptance criterion. To an AI, the proof least likely to be questioned is a real HTTP call against a real database, so it kept writing at the highest layer.

**The AI only ever sees the test in front of it.** It writes a test, runs it, sees green, and the task is done. How much slower the whole suite got is outside its feedback loop. When CI turns red, a different session picks it up, sees "CI timed out" rather than "the tests are too expensive", and naturally raises the timeout.

**The easiest path happens to be the most expensive.** Needing a different setting, one more `CreateFactory` is one line. Making the setting injectable so tests can share a single server means refactoring the fixture. The AI picks the first option every time, and every time it's a reasonable choice.

**Parallel development by several people amplifies it.** Each person's AI writes its own tests, and nobody owns the overall test budget.

## Rewritten: same structure, correct cost

The same two acceptance criteria, split into three layers:

```csharp
// Layer 1: pure logic, no database, no HTTP (milliseconds)
public sealed class RolePermissionsTests
{
    [Fact]
    public void Tenant_admin_has_report_permission() =>
        Assert.Contains("report.view", RolePermissions.For("tenant-admin"));
}

// Layer 2: database-only tests use the shared container plus transaction rollback, no Host
[Collection("postgres")]
public sealed class RoleMigrationTests(PostgresFixture db)
{
    [Fact]
    public async Task Migration_grants_report_permission_to_builtin_role()
    {
        await using var t = await db.BeginRollbackAsync(); // rolled back after the test: no cross-test pollution, no global lock
        var perms = await t.QuerySingleAsync<string[]>(
            "SELECT permissions FROM roles WHERE name = 'tenant-admin'");
        Assert.Equal(RolePermissions.For("tenant-admin"), perms);
    }
}

// Layer 3: keep one test for the main flow that truly needs HTTP; share the configured Host via a class fixture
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

        // No sleep: invalidate the menu cache synchronously on login, or inject FakeTimeProvider and advance time in the test
        var menu = await client.GetFromJsonAsync<string[]>("/api/menu");
        Assert.Contains("reports", menu);
    }
}
```

In this version the Host boots once, the database test needs no Host and takes no lock, and the pure-logic part finishes in milliseconds. No acceptance criterion is lost, and there's one extra pure-logic test. `BeginRollbackAsync` and `QuerySingleAsync` are illustrative fixture helpers; the original project already has a similar `RollbackTx`, it's just used from inside a Host.

## Test rules to put in CLAUDE.md

When you ask AI to write tests, "do TDD" isn't enough. Give it these rules too. I'd put them straight into the project's CLAUDE.md:

```markdown
## Test cost rules

- Pick the lowest layer first: pure logic → unit test; SQL/migrations → shared database container + transaction rollback;
  only behavior that can only be observed through HTTP/WebSocket gets an end-to-end test.
- One end-to-end test per feature, for the main flow only. Edge cases go to lower layers.
- Never start a new Host inside a test method. For different settings, share via a class fixture or make the setting injectable.
- Never wait with Task.Delay / Thread.Sleep / wait_for_timeout. Wait for a condition, or inject TimeProvider.
- Never isolate tests with a global lock. Use transaction rollback or independent data.
- After adding tests, report how the full suite (or the shard) time changed; explain any slowdown over 10%.
```

The last rule matters most. The AI kept drifting toward expensive tests because cost was outside its feedback loop. Asking it to report time turns overall cost into a signal it can see.

It's the same point I made in [Why the AI Agent Era Needs Better Tests]({{< ref "/post/agent-friendly-testing" >}}): feedback has to be fast and trustworthy for AI to use it. Swapping external dependencies with [DI + Fake + in-memory]({{< ref "/post/di-fake-in-memory-testing" >}}) takes most tests from "boot the whole server" down to milliseconds.

## Looking back

Every test in this project passed, and every acceptance criterion had a test. Coverage shows no problem at all. Yet CI went from 9 minutes to never finishing, and 19 tests failed only when the whole suite ran together.

AI will finish the job by the rules you give it, but it won't keep the overall budget for you. Which layer a test belongs in and how much time it may take are principles a person has to write down. Leave them out and it will keep stacking tests toward the most expensive layer.

## References

- [xUnit.net: Running Tests in Parallel](https://xunit.net/docs/running-tests-in-parallel)
- [Integration tests in ASP.NET Core (WebApplicationFactory)](https://learn.microsoft.com/en-us/aspnet/core/test/integration-tests)
- [Testcontainers for .NET](https://dotnet.testcontainers.org/)
- [Martin Fowler: The Practical Test Pyramid](https://martinfowler.com/articles/practical-test-pyramid.html)
- [Google Testing Blog: Just Say No to More End-to-End Tests](https://testing.googleblog.com/2015/04/just-say-no-to-more-end-to-end-tests.html)
- [TimeProvider and FakeTimeProvider in .NET](https://learn.microsoft.com/en-us/dotnet/standard/datetime/timeprovider-overview)
