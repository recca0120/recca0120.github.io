---
title: 'Is 112 Million Output Tokens a Week Wasteful? It Depends on Who Verifies the Output'
description: 'Some people can''t spend a $100 weekly AI quota; others say $500 isn''t enough. I checked 45 days of my Claude Code logs (389k requests) against the "AI output exceeds human cognitive load" argument. Without a defined scenario, token usage can''t be judged.'
slug: ai-token-usage-depends-on-scenario
date: '2026-12-27T06:00:00+08:00'
image: featured.jpg
categories:
- AI
tags:
- Claude Code
- ai-agent
draft: false
---

I recently read a Facebook post whose author said he has to try hard just to use up a $100 weekly AI quota, and couldn't understand how some people find $500 or even $1,000 not enough. His conclusion: those people are probably using AI inefficiently. Anything a program can solve shouldn't burn tokens in the first place. And when you hand large amounts of thinking to AI, the output usually exceeds what a human can absorb, so it ends up as "AI garbage" nobody reads.

I'm one of the people living in that "other dimension." So I went through all my Claude Code logs to check one thing strictly: is my usage getting work done, or producing garbage?

My position up front: **how tokens get used depends on the scenario. Without a defined scenario, "how much usage is reasonable" can't be answered.** But that sentence can easily become an excuse for anything, so I'll take it apart below as well.

## My actual numbers

The source is every session jsonl under `~/.claude/projects/`, deduplicated where one response is split across several lines. Claude Code deletes old transcripts automatically, and my machine only goes back to November 12, so the range is 2026-11-12 to 12-26, 45 days. Dollar figures multiply each request's input, cache writes, cache reads and output by [Anthropic's published API prices](https://platform.claude.com/docs/en/about-claude/pricing). They are equivalents, not an actual bill.

| Item | 11/12–11/30 | 12/1–12/26 | Of which, the last week (12/20–12/26) |
|---|---|---|---|
| API requests | 37,000 | 352,000 | 133,000 |
| Share sent by subagents | 4% | 75% | 76% |
| Output tokens | 31.5 million | 255 million | 112 million |
| Average output per day | 1.66 million | 9.81 million | 16.05 million |
| Cache read tokens | 15.8 billion | 56.3 billion | 22.6 billion |
| At API list prices | About $3,026 | About $17,287 | About $8,844 |

Across 45 days: 287 million output tokens, 389,000 requests, about $20,000 equivalent.

Same person, same tools, yet December's average daily output was 6 times November's, and the subagent share went from 4% to 75%. What changed was the work. November was mostly one session on one project. In December I started large batch jobs. The last week went mostly into these five:

1. Batch refactoring of a large framework-less codebase at work. One agent per Service, 10 in parallel, pulling tangled request validation, data access and type conversion out into their own classes, then retiring the temporary shims and tests once the refactor lands
2. Building a tree-sitter-based refactoring tool in Rust: extract variable, extract method, cross-language rename
3. Speeding up another project's CI/CD to under 10 minutes without weakening its protections
4. [Refactoring the VS Code PHPUnit extension into an LSP]({{< ref "/post/claude-code-refactor-vscode-extension-lsp" >}})
5. Redesigning this blog

The LSP refactor makes a good control group. I pulled the logs for the `vscode-phpunit` project over those days on their own:

| Item | LSP refactor (12/22–12/26) | The whole last week |
|---|---|---|
| Working time | About 15 hours, one session | Several projects in parallel |
| API requests | 2,064 | 132,973 |
| Subagent requests | 67 | 100,825 |
| Output tokens | 2.48 million | 112 million |
| At API list prices | About $213 | About $8,844 |

Moving a VS Code extension with 260,000 installs onto an LSP architecture took 2.4% of that week. Subscription weekly quotas aren't published in token terms, so this number can't be compared directly with a "$100 weekly quota." But the order of magnitude is clear: a refactor of one project, in one session, without heavy parallelism, sits in the same league as the people who can't spend $100. What pushes usage up by dozens of times is running 10 agents across a whole codebase at once.

## Where he's right: my usage hit cognitive load too

I'll admit first that several parts of my usage prove his point.

**The output long ago exceeded what I can read.** The refactoring-tool repo got 1,977 commits in one week, about 600,000 added lines by git's count. However much of that is tests or fixtures, I can't read it line by line. He says "you can't possibly read that many documents," and the same holds for code.

**What actually stopped errors was my own understanding.** Once an agent proposed a migration that rebuilt a table. I knew immediately it was wrong: this was going to run against a production database, and rebuilding the table would wipe the data. That judgment didn't come from the AI. It came from already knowing the system. If I'd only half understood it, the mistake would have gone straight through. That's exactly his point that doing something you don't understand is useless.

**Some output really goes unused.** For the blog redesign I had AI build six complete design mockups and used one. The other five live in branches I'll probably never open again.

**"If a program can do it, don't burn tokens" — I actually agree.** I spent this many tokens on a refactoring tool because having AI rename and extract methods by reading files and guessing is slow and inaccurate. An AST tool should do it right in one pass. In other words, I'm spending tokens to turn token work into a program, which points the same way he does.

## Where his argument doesn't apply

Still, I don't think my usage and his examples are the same thing. The difference is a variable he didn't separate out: **who verifies the output.**

His three examples were analyzing twenty years of email, analyzing the speaking style in more than a thousand chat rooms, and generating documentation for over 300 projects. In all three, the only consumer of the output is a human. A report has to be read, a document looked at, an insight thought through. Unread, it has no value, so its ceiling is human cognitive load.

Most of my output is code, and its first consumer isn't me. It's the compiler, the tests and CI. Whether a refactor broke behavior is decided by red and green tests, not by me reading every diff line. Whether CI got faster shows up in pipeline seconds. What I need to understand is the spec and the acceptance criteria, not every line of implementation. In the LSP refactor, what I watched was whether any of the 303 expects had been changed, not the thousands of lines that moved.

That's also why my messages are full of "go with your suggestion," "dispatch," and "fix it." It looks like handing judgment to the AI, but it isn't. Every refactor I run starts with regression tests, so what "didn't break anything" means is written down as tests before any code moves. The judgment was moved up front into the tests, and the execution phase doesn't need me to think it through again. Green means accept, red means fix. That's the right division of labor. If I re-reviewed every step, I'd be saying I don't trust my own acceptance criteria, and the tests would lose their point.

That also explains why the token count is so large, and why most of it has nothing to do with outsourcing thought:

- **Cache reads are about 200 times output.** Most tokens are agents re-reading the same context: files, tests, error messages. That volume is set by how big the codebase is and how many agents run in parallel, not by how much thinking I outsource.
- **More subagents multiply usage.** Dispatching 10 agents to handle one Service each means every agent reads the relevant code on its own. That's most of the gap between November and December.
- **"Solve it with a program" burns tokens too.** A one-off migration isn't worth turning into a tool. The things that are worth it, like that refactoring tool, cost a week and 600,000 lines to write.

So "$500 isn't enough" doesn't necessarily mean someone uses AI inefficiently. Their work may produce output that machines verify, at a scale that's large to begin with.

## A more fundamental problem: the LLM never read all of it

The post rests on an unstated premise: the AI really did finish analyzing twenty years of email and 300-plus projects, and only the human couldn't keep up. I don't think that premise holds.

When you ask an agent like Claude Code to "analyze every project," here is what actually happens:

1. **The agent decides which files to look at.** It greps and globs for likely spots, then opens a few files. Claude Code's file-reading tool has a per-call limit, so large files get read in pieces. The description of the built-in Explore agent says outright that it reads excerpts rather than whole files.
2. **Subagents return summaries.** The main session never sees the raw text a subagent read, only the conclusions it wrote up.
3. **When context fills up, it gets compacted.** In a long session, earlier conversation is summarized away, and later reasoning builds on the summary.

So it skims, summarizes the skim, then writes documents from the summary. The "complete documentation" for 300-plus projects is really a summary of summaries.

Even if all the data fits in context, that doesn't mean every part gets equal attention. Transformer attention does compute relationships between all tokens, so "skimming" isn't an accurate description at the model level. But research keeps showing that the longer the input, the worse the model uses it. [Lost in the Middle](https://arxiv.org/abs/2307.03172) found that accuracy drops noticeably when the key information sits in the middle of a long input rather than at the start or end. Chroma tested 18 models and coined [context rot](https://research.trychroma.com/context-rot): performance falls as input grows, even on simple tasks. Anthropic's own [context engineering post](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents) describes context as a finite "attention budget" that every additional token draws down.

So "it was read in" doesn't mean "it was seen clearly." To truly cover every item you need a different approach: have a program list every file, make one API call per file, require structured output, then have a program check for gaps and malformed results. Or at least name the scope explicitly in the prompt and check the results repeatedly. That guarantees every item was processed, but still not that every item was understood correctly, so you end up back at verification.

This doesn't overturn the post's conclusion. He says the analysis was garbage, and I agree. But the cause isn't only that humans can't read it all. Things went wrong earlier: the AI never fully read the material, so the output was lossy from the start. Putting all the blame on human cognitive load assumes the machine side is complete and correct, and that assumption doesn't hold.

## The scenario determines usage, but "scenario" has to be specific

Back to my view: without a defined scenario, you can't tell how tokens will be used. After this check I think that's right, but "scenario" alone is too vague. Anyone can use it to defend themselves. What actually needs defining is three things:

| Variable | Low usage | High usage |
|---|---|---|
| Consumer of the output | Humans (reports, summaries, docs) | Machines (code, config, data transforms) |
| How it's verified | Read it, judge it | Run tests, run CI, compare results |
| Scale | One project, one session | A whole codebase, many agents in parallel |

My own data is the example. November and the LSP refactor sit in the small-scale column, and usage stayed small. December's batch refactoring sits in the large-scale column, and usage jumped several times over.

Work whose output is for humans to read should naturally use few tokens, because the bottleneck is the human. When usage gets large there, it's usually the garbage he describes, and his criticism fully holds.

Work whose output is verified by machines can use a lot, but only if the verification itself can be trusted. This is what I have to watch most closely. If the tests were also written by AI and quietly weakened by AI, "machine verification" only looks like verification. My rule is that acceptance tests come first, and assertions may never be changed just to make a test pass. Without that rule, my 112 million tokens are no different from analyzing twenty years of email. Worse, actually, because the garbage gets deployed.

## A strict review: where my usage still wastes

Even when the scenario holds, my usage has room to improve:

- **Re-reading context costs too much.** Cache reads at 200 times output mean a lot of tokens go to agents re-understanding the code. Once the refactoring tool is done, renames and method extraction should move to AST tooling, which ought to cut this a lot.
- **More parallelism isn't always better.** With 10 agents editing at once, conflicts and rework grow too. Some tasks only need 3 to 5.
- **Where tests can't reach, I still have to think.** "Go with your suggestion" only works because tests guard it, and tests only protect behavior. Two kinds of things slip past them. One is data: tests usually run against a clean database, so the table-rebuild migration above fails no test and only wipes data once it hits production. The other is design: as I wrote in the LSP post, tests can protect behavior but not "why it was split this way." For those two, I should ask "why" first, the way I did when I asked "why split this?" and "do these three methods make sense?"
- **Exploratory output needs a cap.** Six design mockups let me decide quickly, and that was worth it. For ordinary feature work, two or three options are enough.

## Conclusion

The post says understanding is the most valuable asset in the AI era. I fully agree, and my data actually proves it: tokens produce value only when I understand the system being changed and the output has something mechanical to verify it. Lose either one and my usage becomes exactly the garbage he describes.

But attributing those failed analyses to human cognitive load is only half right. The other half is on the machine side: agents read selectively and summarize their summaries, so "analyze everything" was incomplete from the start. That's why my work relies on tests for verification rather than trusting an AI that says it "read everything."

As for "heavy usage means inefficiency," I don't agree. For work whose output humans read, heavy usage is mostly waste. For work verified by tests and CI, heavy usage may just reflect scale. The same person, me, spent $213 refactoring one project and $8,844 in one week batch-refactoring a whole codebase. So the next time someone says $500 isn't enough, the question isn't "how do you spend it all?" It's "what scale of work are you doing, and who verifies the output?"

For more hard numbers on Claude Code costs, see my earlier posts [I Audited 3 Months of Claude Code Billing — Most Community Cost-Saving Tips Don't Work]({{< ref "/post/claude-code-3-month-billing-postmortem" >}}) and [Does a Long Claude Code Session Waste Tokens?]({{< ref "/post/claude-code-session-cost-cache-misconception" >}}).

## References

- [Pricing - Claude Docs](https://platform.claude.com/docs/en/about-claude/pricing)
- [Prompt caching - Claude Docs](https://docs.claude.com/en/docs/build-with-claude/prompt-caching)
- [Create custom subagents - Claude Code Docs](https://code.claude.com/docs/en/sub-agents)
- [Effective context engineering for AI agents - Anthropic](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents)
- [Lost in the Middle: How Language Models Use Long Contexts](https://arxiv.org/abs/2307.03172)
- [Context Rot: How Increasing Input Tokens Impacts LLM Performance - Chroma](https://research.trychroma.com/context-rot)
- [Cognitive load - Wikipedia](https://en.wikipedia.org/wiki/Cognitive_load)
- [tree-sitter](https://github.com/tree-sitter/tree-sitter)
