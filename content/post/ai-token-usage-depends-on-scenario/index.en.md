---
title: 'Is 112 Million Output Tokens a Week Wasteful? It Depends on Who Verifies the Output'
description: 'Some people can''t spend a $100 weekly AI quota; others say $500 isn''t enough. I checked a week of my Claude Code logs (133k requests) against the "AI output exceeds human cognitive load" argument. Without a defined scenario, token usage can''t be judged.'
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

I'm one of the people living in that "other dimension." So I went through every Claude Code log from my past week to check one thing strictly: is my usage getting work done, or producing garbage?

My position up front: **how tokens get used depends on the scenario. Without a defined scenario, "how much usage is reasonable" can't be answered.** But that sentence can easily become an excuse for anything, so I'll take it apart below as well.

## My actual numbers for the week

The range is 2026-12-20 to 12-26. The source is every session jsonl under `~/.claude/projects/`, deduplicated where one response is split across several lines:

| Item | Count |
|---|---|
| API requests | 132,973 |
| Sent by subagents | 100,825 (76%) |
| Output tokens | 112 million |
| Cache read tokens | 22.6 billion |
| Cache write tokens | 790 million |
| Uncached input tokens | 287,000 |
| Highest single-day output | 27.8 million (12-24) |

The week went mostly into five things:

1. Batch refactoring of a large framework-less codebase at work. One agent per Service, 10 in parallel, pulling tangled request validation, data access and type conversion out into their own classes, then retiring the temporary shims and tests once the refactor lands
2. Building a tree-sitter-based refactoring tool in Rust: extract variable, extract method, cross-language rename
3. Speeding up another project's CI/CD to under 10 minutes without weakening its protections
4. [Refactoring the VS Code PHPUnit extension into an LSP]({{< ref "/post/claude-code-refactor-vscode-extension-lsp" >}})
5. Redesigning this blog

Looking at the numbers alone, it really is a lot.

## Where he's right: my usage hit cognitive load too

I'll admit first that several parts of my usage prove his point.

**The output long ago exceeded what I can read.** The refactoring-tool repo got 1,977 commits in one week, about 600,000 added lines by git's count. However much of that is tests or fixtures, I can't read it line by line. He says "you can't possibly read that many documents," and the same holds for code.

**What actually stopped errors was my own understanding.** Once an agent proposed a migration that rebuilt a table. I knew immediately it was wrong: this was going to run against a production database, and rebuilding the table would wipe the data. That judgment didn't come from the AI. It came from already knowing the system. If I'd only half understood it, the mistake would have gone straight through. That's exactly his point that doing something you don't understand is useless.

**I also outsource judgment.** Looking back at my own messages, there are a lot of "go with your suggestion," "dispatch," "fix it," and "progress?". Some I said after reading the plan and confirming it was fine. But honestly, not every time. In those moments I really was handing over the thinking.

**Some output really goes unused.** For the blog redesign I had AI build six complete design mockups and used one. The other five live in branches I'll probably never open again.

**"If a program can do it, don't burn tokens" — I actually agree.** I spent this many tokens on a refactoring tool precisely because I found that having AI rename and extract methods by reading files and guessing is slow and inaccurate. An AST tool should do it right in one pass. In other words, I'm spending tokens to turn token work into a program. That points the same way he does.

## Where his argument doesn't apply

Still, I don't think my usage and his examples are the same thing. The difference is a variable he didn't separate out: **who verifies the output.**

His three examples were analyzing twenty years of email, analyzing the speaking style in more than a thousand chat rooms, and generating documentation for over 300 projects. They share one trait: the only consumer of the output is a human. A report has to be read, a document has to be looked at, an insight has to be thought through. Unread, it has no value, so its ceiling is human cognitive load.

Most of my output is code, and its first consumer isn't me. It's the compiler, the tests and CI. Whether a refactor broke behavior is decided by red and green tests, not by me reading every diff line. Whether CI got faster shows up in pipeline seconds. What I need to understand is the spec and the acceptance criteria, not every line of implementation. In the LSP refactor, what I watched was whether any of the 303 expects had been changed, not the thousands of lines that moved.

That also explains why the token count is so large, and why most of it has nothing to do with outsourcing thought:

- **22.6 billion cache reads against 112 million output tokens, roughly 200 to 1.** Most tokens are agents re-reading the same context: files, tests, error messages. That volume is set by how big the codebase is and how many agents run in parallel, not by how much thinking I outsource.
- **76% of requests come from subagents.** Dispatching 10 agents to handle one Service each means every agent reads the relevant code on its own, so usage multiplies.
- **"Solve it with a program" burns tokens too.** A one-off migration isn't worth turning into a tool. The things that are worth it, like that refactoring tool, cost a week and 600,000 lines to write.

So "$500 isn't enough" doesn't necessarily mean someone uses AI inefficiently. Their work may simply produce output that machines verify, at a scale that's large to begin with.

## A more fundamental problem: the LLM never read all of it

The post rests on an unstated premise: the AI really did finish analyzing twenty years of email and 300-plus projects, and only the human couldn't keep up. I don't think that premise holds.

When you ask an agent like Claude Code to "analyze every project," here is what actually happens:

1. **The agent decides which files to look at.** It greps and globs for likely spots, then opens a few files. Claude Code's file-reading tool has a per-call limit, so large files get read in pieces. The description of the built-in Explore agent says outright that it reads excerpts rather than whole files.
2. **Subagents return summaries.** The main session never sees the raw text a subagent read, only the conclusions it wrote up.
3. **When context fills up, it gets compacted.** In a long session, earlier conversation is summarized away, and later reasoning builds on the summary.

In other words: skim, summarize the skim, then write documents from the summary. The "complete documentation" for 300-plus projects is really a summary of summaries.

Even if all the data actually fits in context, that doesn't mean every part gets equal attention. Transformer attention does compute relationships between all tokens, so "skimming" isn't an accurate description at the model level. But research keeps showing that the longer the input, the worse the model uses it. [Lost in the Middle](https://arxiv.org/abs/2307.03172) found that accuracy drops noticeably when the key information sits in the middle of a long input rather than at the start or end. Chroma tested 18 models and coined [context rot](https://research.trychroma.com/context-rot): performance falls as input length grows, even on simple tasks. Anthropic's own [context engineering post](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents) describes context as a finite "attention budget" that every additional token draws down.

So "it was read in" doesn't mean "it was seen clearly." To truly cover every item you need a different approach: have a program list every file, make one API call per file, require structured output, then have a program check for gaps and malformed results. Or at least name the scope explicitly in the prompt and check the results repeatedly. That guarantees every item was processed. It still doesn't guarantee every item was understood correctly, so you end up back at verification.

This argument doesn't overturn the post's conclusion. He says the analysis was garbage, and I agree. But the cause isn't only that humans can't read it all. Things went wrong earlier: the AI never fully read the material, so the output was lossy from the start. Putting all the blame on human cognitive load assumes the machine side is complete and correct, and that assumption doesn't hold.

## The scenario determines usage, but "scenario" has to be specific

Back to my view: without a defined scenario, you can't tell how tokens will be used. After this check I think that's right, but "scenario" alone is too vague. Anyone can use it to defend themselves. What actually needs defining is three things:

| Variable | Low usage | High usage |
|---|---|---|
| Consumer of the output | Humans (reports, summaries, docs) | Machines (code, config, data transforms) |
| How it's verified | Read it, judge it | Run tests, run CI, compare results |
| Scale | One question, one file | A whole codebase, many agents in parallel |

Work whose output is for humans to read should naturally use few tokens, because the bottleneck is the human. When usage gets large there, it's usually the garbage he describes, and his criticism fully holds.

Work whose output is verified by machines can use a lot, but only if the verification itself can be trusted. This is what I have to watch most closely. If the tests were also written by AI and quietly weakened by AI, "machine verification" only looks like verification. My own rule is that acceptance tests come first, and assertions may never be changed just to make a test pass. Without that rule, my 112 million tokens are no different from analyzing twenty years of email. Worse, actually, because the garbage gets deployed.

## A strict review: where my usage still wastes

Even when the scenario holds, my usage has room to improve:

- **Re-reading context costs too much.** A 200-to-1 ratio means a lot of tokens go to agents re-understanding the code. Once the refactoring tool is done, renames and method extraction should move to AST tooling, which ought to cut this a lot.
- **More parallelism isn't always better.** With 10 agents editing at once, conflicts and rework grow too. Some tasks only need 3 to 5.
- **"Go with your suggestion" needs conditions.** I can accept a suggestion when it falls within what I understand and tests can verify it. Outside that, I should ask "why" first, the way I did when I asked "why split this?" and "do these three methods make sense?"
- **Exploratory output needs a cap.** Six design mockups let me decide quickly, and that was worth it. For ordinary feature work, two or three options are enough.

## Conclusion

The post says understanding is the most valuable asset in the AI era, and I fully agree. My check actually proves it: my tokens produce value only when I understand the system being changed and the output has something mechanical to verify it. Lose either one and my usage becomes exactly the garbage he describes.

He attributes those failed analyses to human cognitive load, and I think that's only half right. The other half is on the machine side: agents read selectively and summarize their summaries, so "analyze everything" was incomplete from the start. That's also why my work relies on tests for verification rather than trusting an AI that says it "read everything."

As for his inference that heavy usage means inefficiency, I don't agree. For work whose output humans read, heavy usage is mostly waste. For work verified by tests and CI, heavy usage may just reflect scale. So the next time someone says $500 isn't enough, the question isn't "how do you spend it all?" It's "who verifies your output?"

For more hard numbers on Claude Code costs, see my earlier posts [I Audited 3 Months of Claude Code Billing — Most Community Cost-Saving Tips Don't Work]({{< ref "/post/claude-code-3-month-billing-postmortem" >}}) and [Does a Long Claude Code Session Waste Tokens?]({{< ref "/post/claude-code-session-cost-cache-misconception" >}}).

## References

- [Prompt caching - Claude Docs](https://docs.claude.com/en/docs/build-with-claude/prompt-caching)
- [Create custom subagents - Claude Code Docs](https://code.claude.com/docs/en/sub-agents)
- [Effective context engineering for AI agents - Anthropic](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents)
- [Lost in the Middle: How Language Models Use Long Contexts](https://arxiv.org/abs/2307.03172)
- [Context Rot: How Increasing Input Tokens Impacts LLM Performance - Chroma](https://research.trychroma.com/context-rot)
- [Cognitive load - Wikipedia](https://en.wikipedia.org/wiki/Cognitive_load)
- [tree-sitter](https://github.com/tree-sitter/tree-sitter)
