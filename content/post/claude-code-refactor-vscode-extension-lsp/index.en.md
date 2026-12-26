---
title: 'Refactoring a VS Code Extension into LSP with Claude Code: 303 Expects, None Changed'
description: 'How I moved a VS Code extension with 260K+ installs to LSP with Claude Code: guard the expects, fix the boundaries, connect everything through a fake, then split the process.'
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

I asked Claude Code to refactor [PHPUnit & Pest Test Explorer](https://marketplace.visualstudio.com/items?itemName=recca0120.vscode-phpunit) into an LSP (Language Server Protocol) architecture. Analysis, test runs and debugging all moved into a separate language server. From the first commit to deleting the old code, it took about 15 hours.

Before that, I spent four weeks on other things: fixing bugs, renaming, sorting out boundaries, and telling it over and over not to touch the tests.

The acceptance suite had 48 files and 303 `expect`s. After the move all 303 are still there, and not one expected answer was changed. This post covers the decisions and the order of the refactor, including the things Claude got wrong and the ones I tripped over myself.

> Scope: the LSP version was still a draft PR when I wrote this. It has since been released as [3.13.0](https://github.com/recca0120/vscode-phpunit/releases/tag/v3.13.0) on December 26, 2026. Times and numbers come from git log, GitHub, and my conversation logs with Claude Code.

## At first it advised against it

On December 3 I asked: "Could this project be turned into LSP?"

Claude said yes, but didn't recommend it. LSP has no protocol for tests: no test tree, no run states, no coverage. Other editors would only get a subset. Its plan was to build a small server on the side and leave the VS Code extension as it was.

That didn't sound right to me. LSP sits on JSON-RPC. You can define your own requests, and you can stream events with notifications, so there was no reason it couldn't be identical. Claude then admitted it had presented "not in the standard" as "not possible". When we looked it up later, [rust-analyzer uses custom messages](https://github.com/rust-lang/rust-analyzer/blob/master/docs/book/src/contributing/lsp-extensions.md) to list and run tests too.

It then started researching how to hook up Neovim. I pulled it back a second time: get VS Code itself onto LSP first, and talk about other editors once it does everything it did before. VS Code had acceptance tests that could prove whether the protocol was complete. Neovim had nothing.

Those two exchanges set the goal: **same product, same tests, with only the engine moved to another process.**

## Start with how the tests get across

With the direction settled, my first question was how to carry the tests over painlessly. The architecture diagram could wait.

The acceptance tests in this project never touched internal classes. They start the real extension against a fake `vscode`, run real PHPUnit and Pest, then check the test tree and the results. As long as those contact points stay put, the tests don't need to know there's a server in between.

```text
Acceptance: fake vscode → extension → LSP client ⇄ memory ⇄ server → phpunit → real PHP
Production: real VS Code → extension → LSP client ⇄  IPC   ⇄ server → phpunit → real PHP
```

The transport is the only thing swapped. The client is the official [`vscode-languageclient`](https://github.com/microsoft/vscode-languageserver-node), with just the "how do I reach the server" method overridden (excerpt):

```typescript
import { startInMemoryServer } from 'phpunit-language-server/testing';
import { vi } from 'vitest';
import { BaseLanguageClient, type LanguageClientOptions } from 'vscode-languageclient';

export * from 'vscode-languageclient';

class InMemoryLanguageClient extends BaseLanguageClient {
    constructor(id: string, name: string, _server: unknown, options: LanguageClientOptions) {
        super(id, name, options);
    }

    // Production starts a new process here; tests use two in-memory streams
    protected async createMessageTransports() {
        return startInMemoryServer();
    }
}

export const LanguageClient = vi.fn(InMemoryLanguageClient);
```

A Vitest alias puts it in place, and the test files stay untouched:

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

Messages are still serialized and parsed for real. If the client smuggles a function or a class instance across, a test breaks right away instead of waiting for the separate process to reveal it. I wrote about swapping external dependencies for in-memory versions in [DI + Fake + in-memory]({{< ref "/post/di-fake-in-memory-testing" >}}).

Claude had concluded that the official client wouldn't run against the fake `vscode`, and planned to route the acceptance tests around it and leave it to e2e. I insisted that client and server go through ATDD together. When we actually tried, it ran. The fake just wasn't realistic enough in a few places, such as notifying only the first listener of an event. After fixing those, the official client also had to be given real timers, because messages froze as soon as a test turned on fake ones.

## Fix the boundaries before moving house

The LSP part could move in a day because the core package, `packages/phpunit`, already knew nothing about `vscode`. The line counts after the move tell the story (tests excluded):

| Package | Lines | Responsible for |
|---|---|---|
| `phpunit` | 12,192 | Parsing PHP, building commands, starting processes, reading output |
| `language-server` | 804 | Projects, file watching, unsaved text, running and cancelling |
| `vscode` | 2,740 | Test tree, results, dialogs, debug sessions |

The server is only 804 lines. It mostly passes messages to the core.

A good part of the four weeks went into leaky boundaries. `Printer`, which only formats output, held a whole `PHPUnitXML` object just to turn relative paths into absolute ones. Move that as it stands, and the client would need an object that lives in the server.

### AI sees the dependency, not the reason

The Fixer incident is the one I'd remember from this period.

Every version of Pest and PHPUnit has its own output quirks, and I deliberately keep one Fixer per quirk. While analyzing dependencies, Claude spotted an import cycle and folded some of the Fixers into another class.

**All 1,276 plus 521 tests passed.** Tests protect behavior. They don't protect the reason something was split. A commit message from a week earlier even said the fixes were kept on purpose, and it hadn't looked.

After reverting, we wrote rules into `CLAUDE.md`. Before merging, moving or removing a module:

1. Find the original intent with `git log --follow` and the test titles.
2. Ask what makes each part change. Different reasons mean separate modules, and having a single caller is not a reason to merge.
3. List the boundaries and the proposed change, and show me first.
4. If the reason can't be found, stop and ask.

Whatever a tool can enforce goes to lint. For example, the extension may only use the server's protocol file, and [Biome's `noRestrictedImports`](https://biomejs.dev/linter/rules/no-restricted-imports/) can hold that line:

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

When we came back to that import cycle, the misplaced piece turned out to be a neighboring method that interpreted runner output. Moving it made the cycle disappear without touching a single Fixer.

## The order of the move

| Time | Step | Verified by |
|---|---|---|
| 12/25 09:43 | Server only starts and stops | e2e in a real VS Code |
| 10:54 | Acceptance tests go through the in-memory connection, no features moved | Existing tests all pass |
| 12:47 | Move finding tests: settings, watching, unsaved text | Existing tests |
| 19:01 | List tests again after a server crash | New tests |
| 23:51 | Move running: results, cancelling, coverage | Existing tests |
| 12/26 00:27 | Move debugging | Existing tests |
| 00:51 | Delete the old code from the extension | Everything again |

**Get the pipe working, then move features.** The 10:54 step moved nothing. It only confirmed that every test connected to the server first. If something broke afterwards, the move was to blame, not the connection.

Finding tests was planned as three separate moves and ended up as one. File changes, unsaved text and multiple folders all need the same index. Moving them separately would have left one copy in the client and another in the server, and the two wouldn't agree.

## A few design decisions

**Running tests goes into the server too.** Moving only the analysis would have been much less risky, and VS Code users wouldn't notice the difference. But the next editor would have to rewrite everything around starting PHP, Docker and parsing output.

**One server for all folders.** The official multi-root sample starts one server per folder. We share one, so the parser loads only once, which is also the direction the [VS Code wiki](https://github.com/microsoft/vscode/wiki/Adopting-Multi-Root-Workspace-APIs) recommends.

**Don't invent what the standard already has.** Cancelling uses `$/cancelRequest`, unsaved text uses `didChange`, watching uses `didChangeWatchedFiles`. Only the missing parts are custom:

```typescript
// server → client: the test list changed, a new test showed up during a run, results
export const DidChangeTestsNotification = new NotificationType<TestsParams>(
    'phpunit/didChangeTests',
);
export const DidAddTestNotification = new NotificationType<AddedTestParams>('phpunit/didAddTest');
export const DidReportRunNotification = new NotificationType<RunReportParams>(
    'phpunit/didReportRun',
);

// client → server: run tests, answered when the run ends, with coverage
export const RunRequest = new RequestType<RunParams, RunResult, void>('phpunit/run');
```

**No automatic rerun when the server crashes mid-run.** The tests may write to a database. End the run, mark whatever has no result as skipped, show an error, and let the user decide.

### A stopgap that nearly became the design

Some data sets can't be worked out by static analysis. Their names are only known once PHPUnit runs. During the hours when running still lived in the extension, Claude had the extension add them to the test tree by itself. After running moved to the server, that code stayed, and Claude was about to document it as something done "on purpose".

Reading that sentence, I thought it was backwards. The server runs the tests, so the server should add them to the index and tell the extension to draw them. The original code confirmed it: the index had been making that call all along.

AI will find sensible reasons for its own temporary code. **After the move, go through each piece and ask: is this the design, or was it a stopgap?**

## What all-green tests missed

The in-memory connection has a blind spot. With a relative config path such as `-c phpunit.custom.xml`, every acceptance test passed, but e2e in a real VS Code listed no tests. The separate server process starts inside the project directory, so the relative path was found too early and the project root became `.`. That kind of problem only shows up when a process is really started.

Another one was a bug users could already hit. With both `adds 10` and `adds 1000` in one `describe`, the result of the first landed on the second. The culprit was an `AliasMap` that dealt with names Pest cuts short. All I asked was "do we still need this?" Claude took it out, reran everything with real Pest, and found that it was not only redundant but was putting results on the wrong test.

It also went too far at times. I asked whether the whole chain still had complete integration tests, and it promptly wrote new ones and changed the bundling config. My answer: "Shouldn't the original `expect`s be what passes?" None of those changes were kept.

## Making sure the expects really didn't change

"I didn't change the tests" doesn't count just because the AI says so, and I miss things reading diffs myself. So after a big move, a script pulls every `expect` out of both versions and compares them. Here's a trimmed-down version:

```python
import collections, re, subprocess, sys

def git(*args):
    return subprocess.run(['git', *args], capture_output=True, text=True, check=True).stdout

def expects(source):
    found = []
    for match in re.finditer(r'\bexpect\(', source):
        end, depth = match.end(), 1
        # Read up to the semicolon that ends the statement, or the end of the bracket around it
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
    print('missing or changed:', text[:150])
```

```bash
python3 expects.py dev feat/lsp '/extension\.[^/]*\.test\.ts$'
# 303 -> 327
```

Not a single "missing or changed" line. The extra 24 cover new behavior, such as a server crash.

> The script compares plain text, so an unbalanced bracket inside a string will throw off where it cuts. It's good at answering "was anything touched", and it doesn't replace reading the diff.

Comparing `expect`s isn't enough, because the test inputs have to stay put as well. Claude once switched a group of tests to a different entry point by having a helper quietly add a method to every PHP snippet. The `expect`s were identical to the letter, yet the tests were checking something else. So the rule became: **neither arrange nor expect may change.**

## Phrases that worked with Claude Code

- **"How will you prove it?"** It goes from "should be fine" to reproducing the problem with real PHPUnit and coming back with numbers.
- **"Let's discuss first, don't start yet."** Mistakes in protocols and boundaries are cheaper to fix in text than in code.
- **"Have you considered responsibilities and over-engineering?"** It once listed four boundary changes. After that question it admitted that two of them only existed to prepare for LSP.
- **"Do the work first, then wait."** The macOS machines in CI often queue for a long time, and unrelated work shouldn't stop with them.

If you keep repeating something, don't rely on it remembering. Put it in `CLAUDE.md` or in lint. The conversations for this project were long enough to be compacted 39 times, and a rule that lives only in the chat will get lost sooner or later.

## Clean up the history at the end

The LSP branch ended up with 43 commits, many of them renames, renames back, and cleanup. I didn't want to leave that process to whoever reviews it later, so it was cut again from the latest `dev` into six:

1. Move the folder, no change in behavior.
2. Add the language server, not used by anyone yet.
3. **Connect client, server and core through the fake, with all the original tests taking that route.**
4. Switch to a separate server process, with bundling and e2e.
5. Guard the boundaries with lint.
6. Docs.

The commits were cut from the final file contents rather than by replaying the old ones, so there were no conflicts to resolve. Afterwards, `git diff` between the old and new branch came back empty.

Commit 3 is the whole refactor in miniature. There's no real server process yet, and e2e can't pass at that point, but the original 303 `expect`s already travel the entire new path.

## Was it worth it?

VS Code users alone will barely notice. The cost is concrete, though: one more Node process, taking about 95 MB for a small project and 104 to 140 MB for one with 2,000 test files, where listing the tests takes 1.9 to 4.3 seconds (measured on a heavily loaded dev machine).

If I had no plans to support other editors, I'd stop at fixing the boundaries. We merged 292 PRs that month. The bug fixes and the faster reloads didn't need LSP. They have already reached users.

## References

- [Language Server Protocol 3.18 Specification](https://microsoft.github.io/language-server-protocol/specifications/lsp/3.18/specification/)
- [VS Code: Language Server Extension Guide](https://code.visualstudio.com/api/language-extensions/language-server-extension-guide)
- [Microsoft lsp-sample](https://github.com/microsoft/vscode-extension-samples/tree/main/lsp-sample)
- [rust-analyzer LSP extensions](https://github.com/rust-lang/rust-analyzer/blob/master/docs/book/src/contributing/lsp-extensions.md)
- [VS Code wiki: Adopting Multi Root Workspace APIs](https://github.com/microsoft/vscode/wiki/Adopting-Multi-Root-Workspace-APIs)
- [Martin Fowler: Branch By Abstraction](https://martinfowler.com/bliki/BranchByAbstraction.html)
- [vscode-phpunit source code](https://github.com/recca0120/vscode-phpunit)
