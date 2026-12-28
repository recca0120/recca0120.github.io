---
title: 'A Million Lines in a Week: The Real Bottleneck in AI Refactoring Is Verification and Rules, Not Writing Code'
description: '1.19M lines added, 360K deleted, about 1,900 PRs merged in 9 days. How we prepared a nearly untested legacy system until we dared let AI refactor unattended, and how we pulled it back when 57% of new files got overturned. Full slides from my Nov 22 talk included.'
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

In the 9 days from October 12 to 20, our codebase gained about 1.19 million lines and lost about 360,000, across roughly 6,400 commits and about 1,900 merged PRs. Nearly all of it was written by AI, and most of the diffs were never read line by line by a human.

On November 22 I shared this experience at the WensCo Wenxin meeting room in Taichung, in a talk called "A Million Lines in a Week: The Real Bottleneck in AI Refactoring." This post is the written version. The full slides are embedded below (in Chinese), and you can page through them right here.

<div style="position:relative;width:100%;aspect-ratio:16/10;margin:1.5rem 0;border-radius:8px;overflow:hidden;background:#111318">
<iframe src="/slides/ai-refactoring-one-million-lines/" title="A Million Lines in a Week: The Real Bottleneck in AI Refactoring (slides, Chinese)" loading="lazy" allow="fullscreen" allowfullscreen style="position:absolute;inset:0;width:100%;height:100%;border:0"></iframe>
</div>

> You can also [open the slides full screen in a new page](https://recca0120.github.io/slides/ai-refactoring-one-million-lines/). Use ← → to change slides and F for full screen.

The conclusion first: **AI multiplied our refactoring output 5 to 10 times, and it did so through parallelism. Wherever the rules didn't keep up, rework grew too.** So the point isn't making AI write faster. It's having verification and rules ready before you let go, and being able to pull things back afterward.

## This isn't new features, it's replacement

1.19 million lines sounds alarming. Broken down, it looks different:

| Line changes within the week | 10K lines |
|---|---|
| Old code deleted | −26.4 |
| New structure added (backend code, templates, routes, packages) | +12.5 |
| Test code added | +35.4 |
| Recorded output and test data added | +36.8 |
| Documentation added | +25.6 |

Production code actually shrank: 264,000 lines of old code went away and only 125,000 lines of new structure came back. Lines added under the test directories (including recorded output) were 2.8 times the old code deleted. Only about 3% of commits were new features.

That ratio is the method: pin down the old behavior with tests first, then you can afford to replace the old code.

So the question the talk set out to answer was: **would you let AI replace 260,000 lines of old code without reading the diff?** We did. Below is why we dared, and what it cost.

The work falls into six stages over time, and every round was the same loop: scale up → edge cases surface → write them back into rules → scale up again.

| Stage | When | What |
|---|---|---|
| 01 Foundations | From 7/19 | Test scaffolding, ATDD, DI |
| 02 Rules | 8/25 | First CLAUDE.md and skills |
| 03 Small-scale rollout | Week of 8/24 | First batch of pages, edge cases appear |
| 04 Rebuilding the rules | 9/3–10/11 | Testing before scaling |
| 05 Large-scale rollout | From 10/12 | Multiple sessions + subagents |
| 06 Convergence | The hands-off week | Drift, output comparison, guards |

## The starting point: no design, almost no tests

This was a monolith accumulated over many years: about 13,000 source files, 95 MB of source, and about 3,774 files writing SQL directly. Before the test scaffolding existed, the only test file checked a config-reading helper. No test covered business behavior. No layering, no dependency injection, no target architecture designed in advance.

To touch it at all, the first job was making it testable.

## 01 Foundations: making AI able to write and able to verify

Foundations meant three things: adding regression tests, introducing DI, and consolidating scattered code.

### Why ATDD

ATDD (acceptance test-driven development) doesn't start from "which layer do I test first." It starts from acceptance criteria: say clearly what counts as correct, write that as an executable acceptance test, then implement until it passes.

A refactor has no new requirements, so the old system's current behavior is the acceptance criteria. Take login: correct credentials must log in, a wrong password must be rejected, an unknown account must return the matching error. These are behaviors users can see, so as tests they naturally enter from the outermost request and check the response and the database.

Two benefits. First, coarse granularity: one acceptance test walks the whole path through request, logic, database and view, so coverage grows fast. Second, you don't keep writing unit tests. An object mid-refactor may be gone tomorrow, taking its unit tests with it, while the endpoint test keeps passing.

**Tests bind to behavior, not implementation.** Swap anything inside, as long as the acceptance criteria still hold.

### The code itself is the prompt

While adding tests, we were also establishing rules for how tests are written. Without a shared pattern, every test assembled its own login flow:

```typescript
// No shared pattern: every test assembles its own login
test("admin can see orders", async () => {
  await post("/login", { user, pass });
  const s = await cookie("session");
  await db.insert("roles", { uid, role: 9 });
  const res = await get("/admin/orders", s);
  expect(res.status).toBe(200);
});

// After settling on a shared pattern
test("admin can see orders", async () => {
  await loginAsAdmin();
  const res = await get("/admin/orders");
  expect(res.status).toBe(200);
});
```

When AI writes the next test, it follows whatever it sees in the project. So every test you write teaches AI how to write the next one. The flip side: wherever you haven't settled a pattern, styles fork. As you'll see later, the number of distinct login-helper patterns went from 20 to 42 in a week.

> All code in this post is illustrative TypeScript, not the real project's code.

### Raw SQL into Repositories

Before, pages built their own SQL, computed totals themselves and printed their own tables. After moving data access into Repositories, a page depends on one interface:

```typescript
interface OrderRepository {
  findByUser(id: number): Promise<Order[]>;
}

// page
const orders = await repo.findByUser(userId);
res.send(view("orders", { orders }));
```

Tests can create data with factories and assert on the database, or swap in a fake Repository that fails on purpose. Files writing SQL directly went from about 3,774 to about 1,387 before the hands-off week.

### Test boundary: mock only what you don't own

Tests enter from the system's outer edge, sending real HTTP requests to a locally started server. Our own system runs for real, logic and database included. Only what isn't ours (external services, time, randomness) gets mocked.

This isn't a choice between e2e and unit tests. It's a third kind: as close to behavior as e2e, as stable as unit tests. After the hands-off week, about 76% of test files (about 1,940 of 2,570) were outer-edge regression tests like this, and 1,117 test files hit a real HTTP server.

To mock something you need a place to swap it in, which is what DI is for. Once external HTTP calls sat behind an interface, failure paths became testable:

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

// test: swap in a fake client that times out; the test decides the response
const http = new FakeHttpClient({ timeout: true });
await new Checkout(http).pay(order);
expect(order.status).toBe("pending"); // a timeout must mark the order as pending
```

A real API can hardly produce timeouts, 500s or malformed payloads on demand. A fake client can. Test files using the fake HTTP client grew from 42 before the hands-off week to 185 a week after. The pattern was settled in August, which is what let AI copy it at scale.

### "Just have AI write e2e tests"?

You often hear: AI writes the code, AI does the review, and AI writes e2e tests, done. Nothing is wrong with e2e; our regression tests are backend e2e. The problem is "done." For e2e to work you need three things, and they don't appear on their own:

1. **A controllable outside world**: timeouts and error codes set by the test, via the fake HTTP client and DI
2. **A reproducible environment**: same result twice, via test scaffolding and data factories
3. **An independent source of truth**: it can't come from the AI's own understanding, so we used the old system's real output as the answer

When the same AI writes the code and the tests, a mistake turns everything green together. Without those three things, AI-written e2e tests are either flaky or only prove the AI agrees with itself.

Foundations weren't finished before work began; they grew alongside it. Effective working time from 7/19 to 8/18 was about 100 to 140 hours (estimated from gaps between adjacent commits). Test methods numbered about 1,841 on 8/25, about 13,056 before the hands-off week, and about 25,448 after.

## 02 Rules: write the practice down so AI follows it

Rules live in four places, each with one job:

| Where | What it holds | When it loads |
|---|---|---|
| CLAUDE.md | Shared rules: how to build, how to test, what not to do | Every time |
| skill | How to do one kind of work, and its entry criteria | Only when relevant |
| memory | Decisions already settled | Kept across conversations |
| issue / PR | Edge cases, exceptions and progress not yet turned into rules | An inbox, organized once enough piles up |

The first version on 8/25 had only 6 skills: how to write tests, the refactoring process, how to write the data layer, how to call external APIs, how to log, and comparing against the old version. All came from practices we were already using during the foundations month. Rules aren't invented; you do the work, have examples, then write the rule.

A skill looks like this (excerpt, de-identified):

```markdown
---
name: test-conventions
description: Test writing and refactoring conventions... applies when touching tests/
paths: tests/**
---
## Database access: never write SQL directly in tests
- Fetch a row: use databaseRow()
- Create data: use the matching Factory; if none exists, add one following the pattern

## Assertions must be correct, not merely passing
- If unsure of a value, look up the right answer first; never loosen an assertion
```

The top half says when to load it; AI decides from the description whether to read it this time. The bottom half is the concrete practice, including what not to do.

CLAUDE.md stays short. The version just before the hands-off week was 43 lines: working conventions, domain pitfalls, and where to find more. Our criterion: **a line earns its place only if removing it would make AI commit a mistake it otherwise wouldn't.**

Skills also come in two layers. The general layer describes what the target looks like; the migration layer describes how to move old code there and what must be true before you start. The migration layer may point to the general layer, never the reverse. Rules don't loop, so the guidance AI reads doesn't contradict itself.

How do rules grow? Through a loop: write base rules → AI refactors by them → edge cases appear → don't stop, record them as issues → once enough accumulate → fold them back into rules. The next four stages are this loop turning twice.

## 03 Small-scale rollout: what surfaced the first time we let go

The week the first rules went live on 8/25, commits jumped to 821, about twice any week in September. The first Controller (the page entry point of the new architecture) appeared that same day, and admin pages moved over group by group.

After the first batch, on 9/3 we added 7 skills at once, all from edge cases that came up along the way. The rule corrected most often was about direction: AI kept making new code call old code, the wrong way round. That PR's description said: "This directional principle wasn't in the skill before, and it was the one corrected most often in this round of work."

The rule that went into the skill was "leave a thin shell in the old class":

```typescript
// After: same signature, only a thin shell remains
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

The original 200-line login check lived in the old class and was called from dozens of places. With a thin shell, none of the callers change. The real logic lives in the new class, and the direction can't flip. The new class is injectable, so tests can swap it and different agents can work on it in parallel.

That's the value of a small-scale rollout: use a few pages to force out the edge cases, and fold them into rules before you scale.

> There are no conversation logs before 9/24, so we have no data on how many agents ran in parallel or how much humans intervened in this round. Only the output is visible in git.

## 04 Rebuilding the rules: testing before scaling

Over the five weeks from 9/3 to 10/11, skills went from 6 to 22, with 82 edits in total. Output slowed too, to about 200–500 commits a week, half the week of 8/24.

### The rules need refactoring too

On 9/8 we rewrote every skill by 8 principles:

1. No narrative: don't write "that day we found..."
2. No time anchors: don't write "this PR" or "recently"
3. Generalize: write general rules, not tied to one page
4. Bullet points: one judgment per item
5. Flatten sub-stages: no deep nesting
6. Keep the "why": concise, but keep the reasoning
7. Keep technical anchors: class names, function names, paths
8. If it shouldn't be written, don't write it: the more you write, the more gets ignored

The first version was a story written as we went, and AI read the story as history. After the rewrite it was conditions and practices, so AI knew when to apply them.

### Guard tests: rules written as tests that fail

```typescript
test("Controllers must not write SQL directly", () => {
  for (const f of glob("src/controllers/**")) {
    expect(read(f)).not.toMatch(/SELECT|INSERT|UPDATE|DELETE/);
  }
});
```

It doesn't test functionality; it scans code. Written in a document, AI may not read it, or may forget it in a long conversation. Written as a test, it runs on every CI build, blocks violations outright, and names the file. The first guard test appeared on 9/9.

### What we had before scaling (10/11)

| Item | Count |
|---|---|
| Test methods | 13,056 |
| Skills | 22, edited 82 times |
| Guard test files | 10 |
| Repository classes | 182 |
| Test files using the fake HTTP client | 42 |
| Files still writing SQL directly | 1,387 (from 3,774) |

This wasn't "ready." It was rules, tests and guards reaching a level where we dared to scale.

Afterward we compared the full text of the last skill version before the hands-off week. Coding conventions were there. "Have real-HTTP regression tests before touching anything" was there. "When moving a page, run the old version on the same input and compare character by character" was there. **What was missing were structural rules: where things go, what files and classes are called, when to share and when to split.** Those gaps showed their consequences once we scaled.

## 05 Large-scale rollout: where the output came from

From 10/12 it was no longer one or two agents but several sessions, each dispatching several subagents. The weekly average over the two scaled weeks, compared with the previous four:

| Metric | Multiple |
|---|---|
| Commits | 6.5× |
| Merged PRs (168 → 1,723) | 10× |
| Lines changed (240K → 1.23M) | 5.1× |

### No single agent got faster; more ran at once

Weekly commits break down into three factors multiplied together:

- Weekly working time: 63 hours → 127 hours, 2.0×
- Agents running concurrently: 2.1 → 7.2, 3.4×
- Commits per agent-hour: 2.8 → 2.9, 1.05×

The product matches the weekly commit multiple. No single agent got faster. The increase came from longer working time and parallelism, mostly parallelism.

Parallelism requires tasks that can be split, and interfaces are the seam. The interface tells AI what to do, the tests tell it what counts as correct, and the implementation details stay behind. The Repositories, the HTTP client interface and the thin shells were all about hiding details behind interfaces.

### Humans set the criteria, main agents orchestrate, subagents execute

Three layers of division of labor:

- **Humans**: set the criteria: what counts as done, the scope, what not to touch
- **Main agents** (3–4 sessions at once, up to 9): read the entry skill, name the skills each subagent must read, review the reports. They barely edit files themselves, about 0.4% in the large sessions we measured
- **Subagents** (4–5 at once across all sessions, up to 21): one scope, one job, each in its own working directory

A task handed to a subagent contains only this:

```text
Task: order list page, add regression tests + convert to a Controller
Known state: entry point is pages/orders, 2 tests exist
Done when: endpoint tests all green, guard tests pass
Out of scope: don't touch other pages; record defects, don't fix them
Required skills: how to write tests, the refactoring process
Report: first line lists which skills were actually read
```

Shared discipline lives in skills and CLAUDE.md; the dispatch only covers this one task. **"Out of scope" matters most.** The moment the scope is fuzzy, a subagent starts changing extra things. Required skills must be spelled out, because subagents don't inherit the skills the main agent has read.

### Who drives the next step: the flow changed three times

1. **Gen 1: `/loop` on a timer.** The session wakes up periodically to check progress. The downside: it wakes up when nothing happened, and waits a round when something did.
2. **Gen 2: agent-to-session interaction.** A subagent finishing wakes the main session, which then messages the same agent to continue. Things move only when an event arrives.
3. **Gen 3: session-to-session interaction.** Sessions hand work to each other, for example the refactoring line finishes and notifies the review line to take over.

The interesting part: these features all existed earlier. What triggered each generation wasn't a feature release but when we figured out how to use it. Each switch meant redesigning who drives the next step and how rules are handed over.

### What survives compaction is what's written to files

Sessions run for a long time and get compacted several times. Decisions, exceptions and progress mentioned only in conversation get summarized away. Our habit: **if a decision affects later work, write it to a file**, whether CLAUDE.md, memory, a skill or an issue.

During the hands-off week we opened about 670 GitHub issues and edited skills 88 times. On day one we added three rules: convert database status columns to enums, don't extract a thin shell that has only one caller, and flag non-atomic writes in the PR. The rules weren't finished before we let go; they grew while we let go.

But did they grow fast enough?

## 06 Convergence: the cost of scaling, and how to pull it back

**Of the 1,547 files added during the hands-off week, 875 (57%) were later deleted or moved, and 98% of that happened within the same week.**

We call this drift: each time, AI acts on the context in front of it, and each result is reasonable on its own, but structure and style end up inconsistent and have to be redone.

Did AI write it wrong? Mostly not. We went through why each of those 875 files was deleted or renamed (classified by commit message):

| Reason | Share | Files | Type |
|---|---|---|---|
| Moved to a new location | 39% | 338 | Rule gap |
| Empty shells for two versions merged into one shared class | 35% | 306 | Rule gap |
| Naming unified | 13% | 110 | Rule gap |
| Classes for the same resource merged | 3% | — | Rule gap |
| Unnecessary abstraction removed | 10% | 91 | Bad design |

About 90% were structural rule gaps, matching exactly the "what was missing" column from before the hands-off week. Behavior didn't change and tests stayed green. What got overturned was structure, not logic.

The distinction matters: if you think AI isn't smart enough, you switch models. If you know it's a rule gap, you add the rule.

### One rule deleted 306 files

The system has versions A and B, and most pages behave the same in both. The old code's habit was one folder per version. AI saw that pattern and followed it, creating two empty shells for every page it refactored:

```typescript
// a/orders-page.ts
export class OrdersPageA extends OrdersPage {}
// b/orders-page.ts
export class OrdersPageB extends OrdersPage {}

// routes.ts
route("a/orders", OrdersPageA);
route("b/orders", OrdersPageB);
```

Nothing wrong: tests green, review saw no problem, because it followed the project's existing pattern. Then we added one rule: if behavior is the same, share the class; don't create shells. Both routes point to `OrdersPage`, all the shells go, 306 files deleted at once, with tests green throughout.

Drift is visible, too. Abstract test base classes went from 42 before the hands-off week to 185 after. Distinct login-helper patterns went from 20 to 42. That's the flip side of "the code is the prompt": wherever a pattern wasn't settled, every agent wrote its own.

### Three ways to converge

Within the hands-off week we used three techniques:

1. **Write rules back**: fold edge cases from issues into skills; one rule can clear a whole category at once
2. **Compare output**: record whole-page output as a baseline; restructure however you like, but behavior can't change
3. **Lock it in**: guard tests block new violations; old debt goes on a list that can only shrink

Output comparison looks like this:

```typescript
test("order page output unchanged", async () => {
  await loginAsMember(7);
  const html = await get("/orders");
  expect(html).toMatchSnapshot();
});
```

If AI quietly changes an amount from `1,280.50` to `1,280.5` while refactoring, a human can hardly spot it in a diff hundreds of lines long. Output comparison goes red immediately. Moving, renaming, merging, deleting shells: the structure keeps changing, and identical output proves behavior didn't. The first whole-page output snapshot appeared on 10/15.

**That's the answer to the opening question: we dared skip the diff because verification moved from reading code to comparing output.**

Locking it in has two parts. Every new kind of drift got its own guard test, and guard test files grew from 10 to 52 during the hands-off week. When there's too much old debt to fix, use a ratchet:

```typescript
// Known old violations: entries may be removed, never added
const KNOWN = new Set([
  "src/legacy/report.ts",
  "src/legacy/export.ts",
]);

test("new code must not write SQL directly", () => {
  const fresh = scanSql("src/").filter((f) => !KNOWN.has(f));
  expect(fresh).toEqual([]);
});
```

Old violations on the list pass for now and get paid down gradually; new violations off the list fail CI. The list went from about 49 entries before the hands-off week to about 1,106 after. That isn't getting worse; it's every old violation we found being registered. The first list appeared on 10/18.

## The same loop, twice

| | Scale up | Edge cases | Rules written back | Locked in |
|---|---|---|---|---|
| Round 1 | Week of 8/24, first batch of pages | Old classes called everywhere, scattered results | 7 skills added 9/3, full rewrite 9/8 | First guard test 9/9 |
| Round 2 | 10/12, multiple sessions + subagents | 57% of new files overturned | 88 edits, output comparison | Guards 10 → 52, old-debt list |

Each round leaves the rules more complete and the next scale-up steadier. That's our judgment; we don't yet have data showing a third round would go faster.

A recent and widely shared talk, Lauren Tan's "[All Code Is Slop (Except Mine)](https://www.youtube.com/watch?v=O_zcc6Xl12g)," says almost the same thing. She arranges ways of trusting AI as an inverted pyramid, wider and more worth investing in toward the top:

| Her layer | Our counterpart |
|---|---|
| The code itself (APIs, architecture, refactoring) | Shared patterns, interfaces, Repositories, thin shells |
| Deterministic checks (lint, types, tests) | Endpoint regression tests, guard tests, old-debt list |
| Runtime verification | Whole-page output comparison |
| A small amount of written rules | CLAUDE.md, skills, memory |

She speaks from a new product; we speak from a legacy system with zero tests. We reached the same conclusion: **every time you correct AI, turn it into code or a test rather than another line in a rules file.** What we learned in addition: at first our structural rules lived mainly in skills, which is exactly where 90% of the drift came from. Only later did we turn them into guard tests.

## Before you let go, ask yourself five things

1. Do you have regression tests that pin down current behavior from the endpoints?
2. Are the structural rules written down: where things go, what they're called, when to share or split?
3. Did you do a small-scale round first to force out the edge cases?
4. Will guard tests block new violations? Is acceptance independent of the agent saying it's done?
5. Can you accept that half of the first batch of output will be redone?

The fifth matters most. If the answer is no, don't let go at scale yet. Fill in the first four first.

## Honest limitations

- A file disappearing doesn't mean it was wrong; moves are sometimes recorded as deletions
- Reasons were classified by commit message, without reading every diff
- There are no conversation logs before 9/24, so parallelism in the small-scale round can't be measured
- "Rule gaps caused the rework" is an inference, not a controlled experiment
- Effective working time is estimated from commit activity and can't separate humans from AI

Trust the trends; cite the details conservatively. These numbers come from version control and conversation log statistics, not rigorous research.

I've since written a few follow-ups. [Refactoring a VS Code extension into an LSP with Claude Code]({{< ref "/post/claude-code-refactor-vscode-extension-lsp" >}}) applies the same "pin down the expects, then move" approach to another project. [AI refactoring copies the bad design too]({{< ref "/post/ai-refactor-table-per-type" >}}) covers another side effect of "the code is the prompt."

## References

- [When We Stop Reading Code: What's Left of Code Review and Clean Code in the AI Agent Era? — James Wang (2026 DDD Tour Tainan, in Chinese)](https://speakerdeck.com/jame2408/dang-wo-men-kai-shi-bu-du-code-ai-agent-shi-dai-code-review-yu-clean-code-huan-sheng-xia-shi-mo)
- [All Code Is Slop (Except Mine) — Lauren Tan (AI Engineer)](https://www.youtube.com/watch?v=O_zcc6Xl12g)
- [Sonar State of Code Developer Survey (2026)](https://www.sonarsource.com/blog/state-of-code-developer-survey-report-the-current-reality-of-ai-coding/)
- [Qodo 2026 State of AI Code Quality Report](https://www.qodo.ai/state-of-ai-code-quality-report/)
- [Create custom subagents - Claude Code Docs](https://code.claude.com/docs/en/sub-agents)
- [Agent Skills - Claude Code Docs](https://code.claude.com/docs/en/skills)
- [Manage Claude's memory - Claude Code Docs](https://code.claude.com/docs/en/memory)
