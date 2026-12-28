---
title: 'Layer Tests by Architecture: 7 Wrong Tests in a Rust Project'
description: 'My first Rust project, refac, grew from 1,072 tests to 7,214 in a month. Seven wrong ways of writing tests from git history, and a four-layer test plan.'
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

On December 29, Claude proposed adding scenarios in 6 more languages for each of 34 acceptance criteria, roughly 300 directories. I replied: "ATDD tests should be split where they need splitting. Tests shouldn't be left jumbled together."

This was the third time in a month that we had discussed whether refac had "too many tests". refac is my first Rust project, a CLI that uses tree-sitter for code querying and refactoring, built for AI agents, supporting seven languages: Rust, TypeScript, PHP, Python, Java, C# and Go. The test count went from 1,072 on 12/24, to 3,240 on 12/26, to 7,214 on 12/27. First I asked "Why are there 3240 tests?", and the next day, "Is 7214 tests reasonable? Can you prove it?"

Going back through the git history, the problem was not the number but the way the tests were written. Below are 7 kinds of tests we actually wrote and later changed. The last one matters most, because it directly determines what the right testing approach looks like.

## 1. Expected values as string literals in code, one copy per language

Before 12/24, every acceptance criterion had one `#[test]` in each language, with both the project and the expected output written as Rust strings. This was the C# rename test at the time:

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

The same acceptance criterion had a similar-looking copy in each of the other six languages. By the time M6 was done, the newly added tests came to 17,400 lines, while the production code was only 8,400 lines. Line numbers had to be counted by hand and were wrong again and again, and changing a single string meant recompiling, 15 to 40 seconds each time.

**How to spot it:** the test code is twice as long as the production code, and most of the excess is the same thing written again in another language.

**Changed to:** scenarios as data. One directory per scenario, all seven languages share the same `case.toml`, and each language only holds its own starting project and expected output:

```
rename/s4_ac1_a_class_is_renamed_with_its_constructors_its_file_and_every_reference/
  case.toml            command, exit code, and how the expected values are derived
  csharp/before/...    starting project
  csharp/after/...     expected content after the change
  csharp/rename.out    the command's stdout
  rust/...
```

With `libtest-mimic`, each (scenario, language) pair becomes an independent test. 1,072 `#[test]` functions became 558 scenario directories, about 44,700 lines of test code were deleted, and changing a scenario no longer requires recompiling.

## 2. Looking at the program output first, then writing the expected value

After changing the format, I checked the scenarios one by one and found 2 whose expected values had been written after running the program and reading its output.

This kind of test always passes, because what it verifies is "what the program outputs now", not "what the program should output". If the program was wrong to begin with, the wrong answer gets written into the expected value and locked in.

**How to spot it:** nobody can say how the expected value was derived. Asked "why line 9?", the only answer is "because the program printed line 9".

**Changed to:** expected values are always written by hand, and the derivation is written in the `why` field of `case.toml`. The test framework also deliberately offers no mode that writes the output back into the expected values.

```toml
why = '''
PHP only, its two diagram reports. `use Greets` mixes the trait's members into Person: `uses`
(SPEC §3.6), not `implements`; the trait's public `hello`, Person has no member of its own.
Mermaid (SPEC §5.8): mermaid has no mixin, so the trait is marked an `<<interface>>` and the
relation is `<|..` labelled `uses`; Person has no member: no braces.
'''
```

## 3. The tests weren't actually running, yet the result was all green

refac uses cargo-mutants for mutation testing: break the program on purpose and see whether the tests catch it. One run came back with 0 missed, every mutant caught.

Only when I opened the log did I find that one half-written scenario was failing on its own. Every mutant made the tests fail, so every one was counted as "caught".

Another time the mutants baseline failed: the code to be mutated was in `engine`, the acceptance scenarios were in `cli`, and cargo-mutants was looking for tests in the wrong package. The baseline is a first run against the unmodified program to confirm everything is green. If it fails, every mutant after it is also counted as caught, and the result means nothing.

**How to spot it:** it's too good to be true. A run with 0 missed should be doubted first.

**Changed to:** the baseline is always kept, no `--baseline=skip`; when the result is 0 missed, open the logs of the caught mutants and confirm the tests really ran.

## 4. Timing tests in the default test set

There was a performance test over 500 files, asserting that a "query after modification" completes within 200 ms. One day it measured 226 ms and failed.

But the instruction count in that same run had actually dropped by 13%. The program had gotten faster and the test still failed, because the machine's load was 47 at the time, with another project compiling.

**How to spot it:** rerunning the same code sometimes passes and sometimes fails; the failure has nothing to do with what you changed and everything to do with how busy the machine is.

**Changed to:** use nextest profiles to separate tests by what they verify:

| profile | What it verifies | When it runs |
|---|---|---|
| `default` | Whether the answer is right | When each acceptance criterion is done, and before push |
| `counts` | How much work was done: query executions, directories opened, steps walked | When query structure or the index changes, and at the end of a milestone |
| `perf` | How much time it took | At the end of a milestone, when the machine is quiet |

Day-to-day performance regressions are now caught by the count tests. Counts are deterministic and don't change because the machine is busy. What I said at the time was: "Performance tests should have been pulled out and tested separately in the first place. Only when a change touches something like O(n²) do these tests need to be included."

## 5. End-to-end tests 10,000 levels deep

At 04:43 in the early hours of 12/29, one of the AI agents running in parallel (we call each one a lane) added `deep_inputs.rs`, 876 lines: 7 commands × 7 languages, each fed a chain 10,000 levels deep (re-export, inheritance, nested `if`), run on a 2 MiB stack to confirm there was no stack overflow.

```rust
//! SPEC §11.5.4 (walks whose depth comes from the input): every command whose walk follows the input
//! as deep as it goes answers a chain of 10,000 levels, in every language, on the stack a thread of a
//! test has (2 MiB, main thread included: `testkit::hostile::SmallStack`), in the debug build.

/// How deep each chain goes.
const DEPTH: usize = 10_000;
```

I asked: "A test 10,000 levels deep, why? If we moved the recursion somewhere else to solve it and then wired it back, we shouldn't be using a 10,000-level test like this to address the problem!"

Depth is a property of a particular component: the name resolution solver walks along import chains, and the syntax traversal walks along nested nodes. Testing it from the CLI means using 49 end-to-end tests to indirectly verify the same property of two or three components. And when one fails, you can't tell which component it was.

At 05:58 the whole file was deleted, 75 minutes after it appeared.

**How to spot it:** one property multiplied by the number of commands, then by the number of languages. The bigger the product, the more likely you're testing at the wrong layer.

**Changed to:** depth is tested by the component that owns the walk. Chains such as import and inheritance are tested at 10,000 levels in the solver's crate; nested syntax within a single file was switched to a shared, iterative traversal based on `TreeCursor`, and depth is tested just once, in its own tests.

## 6. Asserting the implementation instead of the result

This example is not from refac. In another project I saw an ATDD test that verified whether the SQL issued a lock instruction.

The problem with it: if the SQL is right but the transaction isolation level is wrong, the test still passes; switch to another correct implementation, such as optimistic locking, and the test fails. It doesn't stop the wrong ones, and it does stop the right ones.

**How to spot it:** the test contains things the caller can't see, such as the SQL string sent, how many times an internal function was called, or which class was used.

**Changed to:** the first ATDD rule in the refac spec: acceptance tests assert only results the caller can see, not how those results are achieved.

## 7. One test asserting several layers at once

This is the hardest one to spot, because it looks exactly like a correct acceptance test.

refac's data flow goes like this: each language reads "facts" from the source code (declarations, visibility, imports, inheritance), the engine does analysis and refactoring with those facts, and report outputs the results as text, json or mermaid.

Look at this class diagram scenario. Its PHP directory has two expected outputs:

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

One scenario verifies three things at once:

1. PHP's `use Greets` mixes the trait into the class; it is not implements. This is **a fact about PHP**.
2. mermaid has no mixin, so the trait is drawn as `<<interface>>` and the relation is `<|..` labelled `uses`. This is **mermaid's output format**.
3. What the text format looks like. This is **the text output format**.

The format has nothing to do with the language, yet it gets verified again in every scenario of every language. Conversely, some scenarios are marked `Applies::Engine`, meaning "this is engine behavior, testing it with Rust is enough", but quite a few of them actually read language facts, and nobody verifies those for the other languages.

When I categorized them on 12/29, I found that of the 59 acceptance criteria tested only with Rust, 34 used language facts. Claude's proposal was to add the other 6 languages for them, which is the 300 directories from the opening. Adding them would only have made the mixing worse: every new directory would verify the output format yet again.

**How to spot it:** changing one output format means changing the expected values in hundreds of scenarios; or, when adding a language, you don't know which facts it has to answer, so all you can do is copy every scenario and fix them up slowly.

## The right approach: layer tests along the architecture's boundaries

This is what I meant when I said: "Each language only accepts the data the engine provides, and output happens last, in the outer layer, so splitting and categorizing the ATDD tests is especially important. The boundaries that should exist must be held."

```
 source ──► lang_* (facts) ──► facts ──► engine (analyze, query, refactor) ──► report (output) ──► CLI
            ① facts                      ② engine                            ③ output
            └────────────── ④ acceptance scenarios (cases/): the whole path ──────────────┘
```

| Layer | What it asserts | Where it lives | How many times tested |
|---|---|---|---|
| ① Facts | Given a piece of source code, whether the language reports the right facts: declarations, visibility, imports, types, inheritance | Each `lang_<x>/tests/` | Each language's own scenarios; the count naturally differs: PHP has PSR-4, Rust has macros and `cfg`, TS has `.d.ts` |
| ② engine | The logic once the facts are in hand: resolution, queries, graphs, refactoring planning and validation | `engine` tests, using a fake language that supplies facts directly | Once, independent of language |
| ③ Output | Given fixed results, output as text, json, tsv, mermaid, plus escaping | `report/tests/` | Once |
| ④ Acceptance | An acceptance criterion goes in through the CLI and comes out through the CLI; the path connects | `cases/` | The minimum scenarios the acceptance criterion needs, without re-verifying the details of ① and ③ |

Applying this to the class diagram from above:

- "`use Greets` is uses, not implements" is a PHP fact; it goes in ① and is tested only for PHP.
- "How mermaid draws uses" is output; it goes in ③ and is tested once.
- "`diagram class` goes in through the CLI and produces a diagram" goes in ④; one or two scenarios are enough.

Splitting it this way has a few direct benefits:

- **No need to add 300 directories.** For those 34 acceptance criteria, each language tests the facts in ①, and the format is tested once in ③.
- **The `Applies::Engine` exemption is no longer needed.** Engine behavior is already tested only once in ②, with a fake language, unrelated to Rust.
- **The location of a failure says what's wrong.** If ① goes red, a language fact is wrong; if ② goes red, the engine logic is wrong; if ③ goes red, the output is wrong.
- **Adding a language comes with a checklist.** Every trait method in `facts` must have a ① test in every language. The list of ① tells you which facts a new language has to answer.

### Looking back at the first 6

The first 6 mistakes are in fact all variations of the 7th:

| Mistake | Which layer was tested wrong |
|---|---|
| 1. One copy per language | The language-independent parts (output format, engine behavior) were multiplied by 7 |
| 2. Reading the output before writing the expected value | No layer was verifying "what it should be" |
| 3. Tests not running | The verification process itself was not verified |
| 4. Timing tests in the default set | "Performance" and "correctness" mixed in the same layer |
| 5. End-to-end tests 10,000 levels deep | A component's property tested at the outermost layer |
| 6. Asserting the implementation | An outermost-layer test verifying internal methods |

### Migration: protection must not go down

Almost all of the current 1,058 scenarios are written the ④ way while also playing the roles of ① and ③. They won't be rewritten in one go, but moved along with the architecture refactoring:

1. First write the boundaries of the four layers into the spec; new acceptance criteria are written this way from now on.
2. When splitting the language contract into a standalone `facts` crate, create `lang_<x>/tests/` and the fake language, and move the fact assertions to ①.
3. Create `report/tests/` and move the format assertions to ③.
4. Finally slim down ④, keeping for each acceptance criterion only the scenarios needed to wire things together.

Only one rule applies during the move: **first confirm that the test in the new layer exists and that you have seen it fail (break the program on purpose once), and only then delete that assertion from the old scenario.** Without this step, the so-called move is just a deletion.

## Why AI drifts toward writing tests this way

The 10,000-level end-to-end tests were written by an AI lane, and adding 300 directories was Claude's proposal. They have one thing in common: **they look like they add protection.** Testing one more language, or one more level of depth, is hard to call wrong.

But the value of tests is not in their number. It is in each test being responsible for one thing, and being responsible for it at the right layer. AI won't hold this boundary on its own, because what it sees is "this acceptance criterion has no PHP scenario yet", not "this acceptance criterion shouldn't be tested by PHP at all".

It's the same thing as "one place is enough" from the previous post, [After Letting AI Refactor]({{< ref "/post/ai-refactoring-after-letting-go" >}}), just from another angle: that post was about tests changing how they're written to match the phase of the refactoring, and this one is about tests being layered along the architecture's boundaries. Where to draw the lines is something a person has to think through first; once they're drawn and written into the spec, AI can follow them.

## References

- [cargo-mutants: a mutation testing tool for Rust](https://mutants.rs/)
- [cargo-nextest: profiles and test filtering](https://nexte.st/docs/configuration/)
- [libtest-mimic: custom test harness](https://github.com/LukasKalbertodt/libtest-mimic)
- [trycmd: describing CLI tests with files](https://docs.rs/trycmd)
- [Martin Fowler: The Practical Test Pyramid](https://martinfowler.com/articles/practical-test-pyramid.html)
- [tree-sitter](https://tree-sitter.github.io/tree-sitter/)
