---
title: 'After Letting AI Refactor: Steer Skills as You Go, Change How You Test per Phase'
description: 'AI kept its refactoring pace for two months after we let go. Skills must shift with progress to steer the code, and tests must be written differently per phase.'
slug: ai-refactoring-after-letting-go
date: '2026-12-29T04:30:00+08:00'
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

My talk on November 22 was about how we prepared until we dared to let AI refactor on its own. Afterwards many people asked: were those 9 days a one-off burst? What is left to do after letting go?

This post answers both questions. The conclusion first: handing legacy code to AI for refactoring works fine, and the speed can hold for weeks. But letting go doesn't mean walking away. At different stages of a refactor the code needs to head in different directions, and the skills have to be adjusted with it. The same goes for how tests are written: the foundation, hands-off, and convergence phases each need something different.

The slides are embedded below, and you can page through them here. For background, see [A Million Lines in a Week: The Real Bottleneck in AI Refactoring]({{< ref "/post/ai-refactoring-one-million-lines" >}}).

<div style="position:relative;width:100%;aspect-ratio:16/10;margin:1.5rem 0;border-radius:8px;overflow:hidden;background:#111318">
<iframe src="/slides/ai-refactoring-after-letting-go/" title="After Letting AI Refactor (slides)" loading="lazy" allow="fullscreen" allowfullscreen style="position:absolute;inset:0;width:100%;height:100%;border:0"></iframe>
</div>

> You can [open the slides full screen in a new page](https://recca0120.github.io/slides/ai-refactoring-after-letting-go/). Use ← → to change slides, F for full screen.

## How far letting go can take you

The numbers in the 11/22 post were these: in the 9 days from October 12 to 20, about 6,400 commits and about 1,900 merged PRs. The later phases differ in length, so I converted them all to "per 9 days" for comparison:

| Phase | Period | Commits per 9 days | PRs per 9 days |
|---|---|---:|---:|
| Before letting go | 8/17–10/11 | ~840 | ~290 |
| The stretch covered on 11/22 | 10/12–10/20 | ~6,400 | ~1,900 |
| Third scale-up | 11/16–12/06 | ~8,500 | ~1,900 |
| Convergence | 12/07–12/28 | ~6,500 | ~1,600 |

> Commits include merge commits and PRs include squash merges, the same method as on 11/22. Recalculating the 11/22 stretch this way gives 6,600 commits and 1,919 PRs, close to the original post.

Now the week-by-week changes:

![Weekly commits and merged PRs, 2026-07-13 to 12-29](weekly.jpg)

The chart shows three things:

- **It was not a one-off burst.** After the two weeks starting 10/12, the numbers fell by half, then climbed again from 11/16. The week of 11/30 had 4,656 non-merge commits, 60% more than the week of 10/12.
- **PR throughput is steady.** The third scale-up ran at about 1,900 PRs per 9 days, almost the same as the 11/22 stretch. The ceiling on volume is not the AI but the pace of review and merging.
- **During convergence the direction reversed.** The three weeks in December still ran at more than 80% of the PR speed of the 11/22 stretch, but the line count was +900k / −1.75M, a net deletion of about 850k lines.

The same speed can be used to add code or to delete it. What decides the direction is not the AI but the skills.

## Letting go is fine, but skills must be adjusted as you progress

Looking back at the skills and CLAUDE.md over these six months, each period pushed in a different direction. Below they are in chronological order, and each one covers "what changed in the skills" and "where the code went as a result".

### Foundation phase (Jul–Aug): separate old from new first

At the start CLAUDE.md had 105 lines. On July 24 it was split down to 35 lines, with the project structure moved to the README and the plans moved to docs. There were no skills yet.

The first skills were created on August 25: one to manage the refactoring process, and four covering conventions for Repositories, tests, external APIs, and logging. Three days later the first guard test was added: any code in the new architecture that touches a superglobal or writes output directly turns red.

The skills in this period pushed in only one direction: **separate new code from old code**. Old code may call new code, not the other way around.

### Convention phase (Sep): make every page look the same

On September 3, 6 convention skills were added at once: Controller, Middleware, route registration, View, Request/Response, and moving old classes into Services. On September 5 I dispatched 6 groups of agents to audit all 123 Repositories against the Repository skill, then wrote the audit results back into the skill.

On September 8 all skills were rewritten, on the principle of removing narrative and points in time and keeping only the "why" needed to make a judgment. On September 21 CLAUDE.md was cut to rules only, and every fact that could be read from the code was deleted.

The direction pushed in this period: **move every page into the same shape**. Only with a consistent shape could we let go in the next period.

### Hands-off phase (Oct): remove the rules blocking parallel work

On October 12, the day we let go, more than a dozen skills were rewritten in one day, and three new rules were added: convert database status columns to Enums, don't extract a thin wrapper that has only one caller, and flag non-atomic writes in the PR.

The change with the biggest effect was one on October 15. The skill originally said "don't run two phpunit processes at the same time", and it was changed to "they can run in parallel if each has its own MySQL and cache paths". Once that rule changed, the number of agents running at once went up.

On October 19 a batch of "can only go down" guards was added: the number of uses of the old style was only allowed to decrease. On October 22 the skills were heavily reorganized into a general layer (how to write) and a migration layer (how to move from old to new), and 13 superseded skills were deleted. The next day a hook was set up to inject the rules whenever a session or subagent starts.

The direction pushed in this period: **move large amounts of code into shape, while letting the old style only shrink**.

### Convergence phase (Nov): switch to a new shape

On November 7 the skills were merged from 22 down to 8, and CLAUDE.md dropped the entries already enforced by hooks or guard tests. Once a rule becomes something code can block, it gets removed from the text.

From November 20 to 22, I designed the validation layer myself: rules written as strings or arrays, extensible Rules, and validation failures that throw exceptions to be handled uniformly by the error handler. Once the design was settled it was written into a skill, and a new refactoring skill, "apply a FormRequest to a Controller", was added. The direction of the code changed from "turning pages into Controllers" to "moving validation from Controllers into Requests and Rules".

That same evening I added one line: Controller tests don't need to cover many unusual input values, since those are guarded by the FormRequest, Validation, and Rule tests. When the shape of the code changes, the division of labor among tests has to change too.

### Deletion phase (Dec): make deletion part of refactoring

The skill changes in December were almost all about "deleting": the definition of a finished refactor gained a step, "clean up unnecessary tests", and an equivalent refactor must not increase the net case count; full-page snapshots are now used only where needed; and the old admin console was deleted entirely. On December 3 we also set the rule for writing skills: no specific incidents, no dates, only conditions and principles.

### Four things learned in these six months

**A skill says "where we are heading now".** "Lock everything down first" was right for the foundation phase, but it had no expiry date. By November the structure had already been through one round of change, and the AI was still recording a full-page snapshot for every layout in the spirit of September. As a result, changing the wording of one display name touched 100 files and 68 snapshots. AI does not work out on its own that a rule is outdated. It only executes it harder.

**When you change direction, retire the old rules too.** On the afternoon of November 21 I wrote "at most three locks for parallel phpunit" into a skill. Four hours later the agent violated it again, and I simply said "get rid of the lock altogether". Adding a rule is easy. Retiring one needs a person to make the call.

**Whatever can become a guard test or a hook should move out of the text.** CLAUDE.md shrank from 105 lines to 21, not because there were fewer rules but because they moved into guard tests and hooks. Written rules get ignored. A red test doesn't.

**People decide the direction, and AI can write the skills.** Writing audit results back into a skill and adding implementation lessons to it can all be left to AI. But what the validation layer should look like, and when to switch from "moving" to "deleting", were my decisions.

## How to write tests

The previous section was about direction, and this one is about practice. Our testing rules all live in the `writing-tests` skill, and like the other skills it has been revised several times as the phases changed.

### The purpose of tests changes with the phase

| Phase | Purpose of tests | How to write them |
|---|---|---|
| Foundation | Lock in the current state | Read the old code first to infer behavior, record the old output as full-page snapshots, and use real responses recorded from production for external APIs |
| Hands-off | Let the AI find out on its own that it is wrong | Acceptance tests against the endpoint, plus guard tests and a "can only go down" list of legacy debt |
| Convergence | Define behavior | One key case at the outermost layer per behavior; value domains and appearance each tested in one place |

The same test is worth different amounts in different phases. The full-page snapshots recorded in the foundation phase are a safety net. By the convergence phase, many of them guard only whatever text happens to be on the screen, and should be replaced with explicit assertions or retired.

### Six principles for writing them

**Hit the outermost layer.** Controllers are tested on the HTTP response and the final database state, Commands on their output. Don't call private methods. That way, however the internals are moved or split, the tests don't need to change.

**Assert only on output.** Don't verify which SQL was sent or how many times a mock was called. The criterion is one sentence: if you change the implementation but not the behavior, tests should not go red. Letting go of refactoring depends on that sentence.

**Red first, and red for the right reason.** For new features and bug fixes, write the test first and run it against the old code. It has to go red because an assertion failed. An import failure, an Error, or going green right away don't count. When adding tests for existing behavior you can't get red first, so break the code once, confirm the test goes red, then restore it.

**Don't weaken assertions.** Don't delete them, don't loosen comparisons, don't change the expected value to whatever the code currently outputs. When AI hits a red test, the least effort is to change the test, so this rule has to be spelled out clearly.

**Mark "characterization".** Old pages have no requirements documents, so expected values are inferred from the old code's output. Mark these tests and record the baseline commit. Only then can you later tell whether a test guards a requirement or just the state at that time.

**For test doubles, first ask whether you can use the real thing.** If a real object can be used, use it, and intercept only the method that needs intercepting. External APIs are always replayed from recorded real responses, and tests never hit a real external service.

### How many cells to test depends on the behavior list

How many tests to write depends on the behavior list, not on file size. The list is produced like this:

1. Every decision point in the entry method (if, switch, early return, view branch) is a candidate row.
2. Rows involving money, permissions, signatures, escaping, or writes are marked as key, and a human confirms them.
3. Use coverage data to check which tests execute each line. Rows with no case covering them are the cells to fill.

Pick cells only by the branches that change the output, not by multiplying dimensions. Most cells produced by "entry point × layout × scenario × locale" are byte-for-byte duplicates that only slow CI down without catching more bugs. The most useful rule is: **before adding a cell, name the branch it reaches that no other cell does. If you can't, don't add it.** AI easily "fills in all the layouts while it's at it", and this rule requires a reason for every cell.

### Test each layer once

Behavior is tested once at the outermost layer. The range of input values (empty string, negative number, bad format) is tested once in the Rule's unit test. The appearance of page shells and layouts is tested once in layout-level snapshots.

These three used to be mixed together. "30 external interfaces × 5 kinds of bad input" made 150 cells in Feature tests, all going through the same validation path. After separating the layers, there are 5 cells in the Rule test, and the Feature test keeps just one for "what the user sees when blocked".

List pages have one more detail: assert the complete ordered list, not just whether some string appears. If you only check for a string, a test stays green with one row extra, one row missing, or the wrong order.

## How to test

### Four refactoring steps

Every refactor goes through four steps, and it is done only after all four:

1. **Have tests**: list the behaviors, fill in missing outer tests, and confirm they are green against the old code and that breaking a key behavior once turns them red.
2. **Refactor the code**: touch only production code, in a separate commit. Tests may have only mechanical changes (class names, paths) and must all be green. Any other change is a behavior change and goes in a separate PR.
3. **Refactor the tests**: the tests move with the code, one test file per Controller. Cases with no matching behavior go to the next step.
4. **Clean up tests**: delete cells with no matching behavior, and write the deletion list and the case counts before and after in the PR.

Step 4 was only added in December. The old condition for deleting a test was "you may delete it only if no mutation is killed by it alone". That sounds safe, and the result was that every matrix stayed: test methods grew from 12,439 on 10/12 to 35,628 on 12/28. Now deleting tests is part of the refactor, done in the same round by whoever refactors, and an equivalent refactor must not increase the net case count.

### Verification strength depends on the type of work

Not every slice needs the strictest process. Pure renames and pure moves get no mutation testing. A structural refactor only needs the original tests to be all green with zero changes, with a few mutations only for changed lines that have no outer coverage. Adding and deleting tests always require mutations, to prove that the new tests guard something and that the deleted behavior is guarded elsewhere. A behavior change goes red first, then green.

On December 11 I saw the agents rerun the full suite after every slice and couldn't help asking: "If every refactor has to be tested like this, is it really safer? What is certain is that development will be very slow." Verification, like tests, has to go in the right place.

### Where to run them

Locally we always use an in-memory sqlite database and leave MySQL differences to CI. Besides speed, this is also about safety: the MySQL on my machine is my own database, and pointing the connection settings wrong just once would wipe every table. Each worktree runs on its own, with no shared lock.

## Levels of importance

Put the rules above together and you get a table of importance:

| Importance | What to test | How to test |
|---|---|---|
| Must guard | Money, permissions, signatures, escaping, writes | Always has an outermost case; breaking it once turns it red; deletion needs mutation proof |
| One cell per branch | Business branches that change the output | One representative case, not multiplied by layout or locale |
| Once is enough | Appearance, input value domain, architecture rules | Layout snapshot, Rule unit test, one positive and one negative row for guard tests |
| Don't test | Different input on the same path, locale strings, SQL strings, internal call counts | Don't write them, and retire the existing ones |

On December 19 I told the AI: "What we want are the key tests, not tests that cover everything imaginable. That is what the ATDD rules say anyway." This table is the expanded version of that sentence.

## Looking back

The conclusion on 11/22 was: prepare verification and rules before letting go, and you can rein it back in afterwards. Two months later I want to add three points:

**You can let go of legacy code.** As long as the judgment is written into regression tests, AI can sustain about 1,900 PRs per 9 days for weeks in a row.

**Skills must change direction as you progress.** Separating old from new, unifying the shape, moving in bulk, switching to a new shape, and deleting each need different rules. The most important human job is deciding when to change direction and which old rule should be retired.

**Tests must be written differently as phases change.** Lock in the current state in the foundation phase, let the AI find its own mistakes in the hands-off phase, and keep only the key behaviors in the convergence phase. Adding and deleting use the same criterion: which behavior does this cell guard?

Another project ran into something similar with testing cost, so compare [AI-Written Tests Took CI from 9 Minutes to Never Finishing]({{< ref "/post/ai-written-tests-ci-cost" >}}). The other side of token usage is in [Is 112 Million Output Tokens a Week Wasteful?]({{< ref "/post/ai-token-usage-depends-on-scenario" >}}).

## References

- [A Million Lines in a Week: The Real Bottleneck in AI Refactoring Is Verification and Rules, Not Writing Code]({{< ref "/post/ai-refactoring-one-million-lines" >}})
- [Michael Feathers: Characterization Testing](https://michaelfeathers.silvrback.com/characterization-testing)
- [Martin Fowler: The Practical Test Pyramid](https://martinfowler.com/articles/practical-test-pyramid.html)
- [Claude Code documentation: Agent Skills](https://code.claude.com/docs/en/skills)
- [Claude Code documentation: Hooks](https://code.claude.com/docs/en/hooks)
- [Wikipedia: Mutation testing](https://en.wikipedia.org/wiki/Mutation_testing)
