---
title: '6 Ways to Use lefthook-local.yml: Fit Git Hooks to Your Machine Without Touching the Team Config'
description: 'lefthook-local.yml lets you wrap commands in Docker, turn off slow checks, and add your own hooks without editing the shared lefthook.yml. Includes merge rules verified with lefthook dump and three pitfalls.'
slug: lefthook-local-config
date: '2026-12-26T21:30:00+08:00'
image: featured.jpg
categories:
- Tools
tags:
- Lefthook
- Git
- Docker
draft: false
---

Your team's `lefthook.yml` says `vendor/bin/pint {staged_files}`, but your PHP runs inside Docker and there is no `vendor/bin/pint` on your machine. The usual workarounds are both bad. You edit `lefthook.yml` and one day commit it by accident. Or you run `git commit --no-verify` every time and skip every other check along with it.

[Lefthook](https://github.com/evilmartians/lefthook) offers a third option: `lefthook-local.yml`. It stays out of git, it is layered on top of the team config, and it only affects your machine.

In [Ditch Husky: Speed Up Git Hooks with Lefthook]({{< ref "/post/lefthook-git-hooks" >}}) I covered it in one short paragraph. This post goes through it properly: the merge rules, six practical uses, and the things I found while testing Lefthook 2.3.3 that the docs don't spell out.

> Scope: everything here was tested on Lefthook 2.3.3 (released 2026-12-14). Every merge rule below was confirmed by printing the merged result with `lefthook dump`.

## What it is and where it lives

After reading the main config, Lefthook looks for a file named `lefthook-local` and layers it on top. It supports every format the main config does (YAML, TOML, JSON, JSONC), in these locations:

```text
lefthook-local.yml
.lefthook-local.yml          # use this when the main config is .lefthook.yml
.config/lefthook-local.yml
```

The [official docs](https://lefthook.dev/configuration/) say that if the main config has a leading dot, the local file needs one too. On 2.3.3 I tried `lefthook.yml` with `.lefthook-local.yml` and it was still picked up, but following the documented naming is safer. I also checked what happens when both the repo root and `.config/` contain a `lefthook-local.yml`: the root one wins.

Configs are applied in this order:

```text
lefthook.yml → extends → remotes → lefthook-local.yml
```

Later ones override earlier ones, so the local file always has the last word.

The most important detail: **`lefthook install` does not add it to `.gitignore` for you.** After running `lefthook install` in my test repo, no `.gitignore` appeared at all. Add it yourself:

```bash
# This project only
echo "lefthook-local.yml" >> .gitignore

# Or a global gitignore for every project (what the docs recommend)
git config --global core.excludesFile ~/.gitignore_global
echo "lefthook-local.yml" >> ~/.gitignore_global
```

I'd put `lefthook-local.yml` in the project's `.gitignore` as well. Then nobody commits it by accident, even if they never set up a global gitignore.

## Merge rules, made visible with lefthook dump

The docs only say the local file "overrides and extends" the main config. To see the details, I wrote a pair of configs and looked at the merged result with `lefthook dump`.

Main config:

```yaml
# lefthook.yml (shared by the team)
pre-commit:
  parallel: false
  commands:
    lint:
      glob: "*.php"
      exclude:
        - vendor/**
      tags: [backend, style]
      run: vendor/bin/pint {staged_files}
    test:
      run: php artisan test
```

Local config:

```yaml
# lefthook-local.yml (my machine only)
pre-commit:
  parallel: true
  commands:
    lint:
      exclude:
        - storage/**
      tags: [local]
      run: docker compose exec -T app {cmd}
    secrets:
      run: gitleaks protect --staged
post-merge:
  commands:
    deps:
      run: composer install
```

Output of `lefthook dump`:

```yaml
post-merge:
  commands:
    deps:
      run: composer install
pre-commit:
  parallel: true
  commands:
    lint:
      run: docker compose exec -T app vendor/bin/pint {staged_files}
      tags:
        - local
      glob:
        - '*.php'
      exclude:
        - storage/**
    secrets:
      run: gitleaks protect --staged
    test:
      run: php artisan test
```

The output shows four things:

1. **Merging is per key.** `lint` only overrode `run`. `glob` is still there, so the command was not replaced wholesale.
2. **Arrays are replaced, not appended.** `exclude` went from `vendor/**` to just `storage/**`, and `tags` is now only `local`. To keep the original values, repeat them in the local file.
3. **You can add commands and hooks.** `secrets` and the whole `post-merge` hook exist only in the local file, and `lefthook install` installs a `post-merge` hook for it.
4. **`{cmd}` expands to the main config's `run`.** This is what makes wrapping commands possible, which the next section uses.

If your team uses the newer `jobs` syntax (a list), jobs with a `name` are merged by name, and jobs without one are appended:

```yaml
# lefthook.yml
pre-commit:
  jobs:
    - name: lint
      glob: "*.ts"
      run: npx biome check {staged_files}
    - name: test
      run: npx vitest run

# lefthook-local.yml
pre-commit:
  jobs:
    - name: lint
      run: docker compose exec -T node {cmd}
    - name: test
      skip: true
```

After the merge, `lint` keeps its `glob` with the new `run`, and `test` gains `skip: true`. So give every job in the team config a name. Otherwise nobody can override it locally.

To clear an array from the main config, write `glob: []`, and the key disappears from the dump. Don't write `glob: ""`, which gives you a glob containing one empty string.

## Use 1: Wrap commands in Docker

This is the most common reason to use `lefthook-local.yml`. The main config has the plain command, and you wrap it with `{cmd}` locally:

```yaml
# lefthook-local.yml
pre-commit:
  commands:
    lint:
      run: docker compose exec -T app {cmd}
```

What actually runs is `docker compose exec -T app vendor/bin/pint {staged_files}`. The team config doesn't change at all, and people with and without Docker share the same `lefthook.yml`.

Two details matter:

- **Add `-T`.** Hooks don't always have a TTY, for example when you commit from a GUI tool. The official example uses `docker run -it`, and `-t` makes the command fail when there is no TTY.
- **The container's working directory must match the repo root.** `{staged_files}` gives paths relative to the repo root. If the project is mounted at `/var/www/html` and that is the container's working directory, the paths line up. If not, add `-w`.

With a tool like [dip](https://github.com/bibendi/dip), it's the same pattern: `run: dip {cmd}`, which is exactly what the [official example](https://lefthook.dev/examples/wrap-commands/) shows.

## Use 2: Turn off checks that are too slow on your machine

For a single command, use `skip: true`:

```yaml
# lefthook-local.yml
pre-commit:
  commands:
    test:
      skip: true
```

To turn off a whole group, `exclude_tags` is cleaner. First tag the commands in the team config:

```yaml
# lefthook.yml
pre-push:
  commands:
    phpstan:
      tags: [slow, backend]
      run: vendor/bin/phpstan analyse
    e2e:
      tags: [slow, frontend]
      run: npx playwright test
```

```yaml
# lefthook-local.yml
pre-push:
  exclude_tags: [slow]
```

`skip` accepts conditions, not just `true`. For example, skip only during rebase and merge, or on certain branches:

```yaml
pre-commit:
  commands:
    test:
      skip:
        - merge
        - rebase
        - ref: wip/*
```

To skip something once without editing any file, use environment variables:

```bash
LEFTHOOK_EXCLUDE=test,slow git commit -m "wip"   # exclude by name or tag
LEFTHOOK=0 git commit -m "wip"                   # disable Lefthook entirely
```

`LEFTHOOK=0` skips everything, like `--no-verify`. The advantage of `lefthook-local.yml` is precision: only the one thing you want off is off.

## Use 3: Add checks only you need

The local file can add commands and hooks that the team config doesn't have. For example, scan for secrets with [gitleaks](https://github.com/gitleaks/gitleaks) before each commit, and install packages after a pull:

```yaml
# lefthook-local.yml
pre-commit:
  commands:
    secrets:
      run: gitleaks protect --staged

post-merge:
  commands:
    deps:
      run: composer install
```

There's no need to push habits like these on the whole team. The local file is the right place for them.

## Use 4: Let GUI tools find node and php

When you commit from a GUI tool such as VS Code or Fork, the hook isn't started from your shell. The PATH that nvm or fnm set up in `.zshrc` is never loaded, and the usual result is `node: command not found`.

The `rc` option points to a shell script that Lefthook sources before running hooks:

```yaml
# lefthook-local.yml
rc: ~/.lefthookrc
```

```bash
# ~/.lefthookrc
export NVM_DIR="$HOME/.nvm"
[ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh"
```

I tested it with an `echo "MY_VAR=$MY_VAR"` command, and variables exported in the rc file do come through. Everyone's nvm lives in a different place, so `rc` belongs in the local file, not the team config.

> Note: `rc` is written into the `.git/hooks/` script at `lefthook install` time. Open the hook file and you'll see a line like `[ -f ~/.lefthookrc ] && . ~/.lefthookrc`. So after adding or changing `rc`, run `lefthook install -f` for it to take effect. Running `lefthook run pre-commit` directly also bypasses that line; when I tried it, the variable was empty.

## Use 5: Share your personal config with extends

If you want the same personal checks in several projects, put them in one file in your home directory and reference it from each project's local file:

```yaml
# ~/.config/lefthook/personal.yml
pre-push:
  commands:
    typos:
      run: typos
```

```yaml
# lefthook-local.yml
extends:
  - ~/.config/lefthook/personal.yml
```

The [docs](https://lefthook.dev/configuration/extends/) say `extends` is handled separately for the main config, the local file, and remotes. I tested it, and a file outside the repo referenced from the local config merges in fine.

> Heads-up: Lefthook 2.3.3 doesn't complain about a wrong path. When I pointed `extends` at a file that doesn't exist, `lefthook dump` still succeeded; that config just wasn't merged. Run a dump after editing to make sure.

## Use 6: Keep scripts only you use

Lefthook `scripts` are looked up in `.lefthook/<hook name>/` by default. Local scripts go in `.lefthook-local/`, a directory that also shouldn't be in git:

```yaml
# lefthook-local.yml
pre-commit:
  scripts:
    "mine.sh":
      runner: bash
```

```bash
# .lefthook-local/pre-commit/mine.sh
echo "local script ran"
```

You can rename the directory with [`source_dir_local`](https://lefthook.dev/configuration/source_dir_local/). Remember to add `.lefthook-local/` to `.gitignore` too.

## A real run

Here is an actual commit with uses 1, 2, 4 and 6 combined:

```text
› lefthook v2.3.3 · pre-commit
│ envcheck
  MY_VAR=from-rc
│ lint
  [wrapped]
  lint a.txt
│ mine.sh
  local script ran
────────────────────────────────────
✓ 3 passed · 2 skipped · 25ms
  ○ heavy     · tags
  ○ test      · by condition
```

Commands excluded by `exclude_tags` are marked `tags`, and ones turned off by `skip` are marked `by condition`, so you can see at a glance what switched each one off.

## Three pitfalls I found while testing

**1. Arrays don't append.** It's natural to assume that `exclude: [storage/**]` in the local file is combined with `vendor/**` from the main config. In fact `vendor/**` disappears, and lint starts scanning vendor. To exclude one more directory, list the original ones too.

**2. With only a local file, install creates a `lefthook.yml`.** In a repo with no main config, Lefthook still reads `lefthook-local.yml` on its own. But when I ran `lefthook install`, it also generated a `lefthook.yml` template made entirely of comments. `git status` shows an extra file; don't commit it by reflex.

**3. Not sure your change took effect? Dump first.** The merge rules are a bit counterintuitive. Instead of committing to find out, print the result:

```bash
lefthook dump              # YAML by default
lefthook dump --format json
```

This is the final config Lefthook actually uses, with the main config, extends, remotes and the local file already merged.

## What goes in local and what goes in the team config

My rule of thumb: **would this change still make sense on a different machine?**

- Environment-specific things (Docker wrapping, nvm paths, a slow machine) go in the local file.
- Things about project quality (lint, type checks, tests) go in `lefthook.yml` so everyone runs them.
- Something you think everyone should run but the team hasn't agreed to yet: keep it local for a while, and propose it once you have data.

`lefthook-local.yml` lets the team config stay strict without worrying about everyone's environment.

## References

- [Lefthook docs: Configuration](https://lefthook.dev/configuration/)
- [Lefthook example: lefthook-local.yml](https://lefthook.dev/examples/lefthook-local/)
- [Lefthook example: Wrap commands](https://lefthook.dev/examples/wrap-commands/)
- [Lefthook docs: extends](https://lefthook.dev/configuration/extends/)
- [Lefthook docs: rc](https://lefthook.dev/configuration/rc/)
- [Lefthook docs: skip](https://lefthook.dev/configuration/skip/)
- [evilmartians/lefthook on GitHub](https://github.com/evilmartians/lefthook)
