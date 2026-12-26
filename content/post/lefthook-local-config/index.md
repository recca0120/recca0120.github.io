---
title: 'lefthook-local.yml 的 6 種用法：不動團隊設定，讓 Git Hooks 配合你的機器'
description: 'lefthook-local.yml 能在不改團隊 lefthook.yml 的前提下，把指令包進 Docker、關掉太慢的檢查、加上自己的 hook。附 lefthook dump 實測的合併規則和三個容易踩的坑。'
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

團隊的 `lefthook.yml` 寫著 `vendor/bin/pint {staged_files}`，可是你的 PHP 跑在 Docker 裡，本機根本沒有 `vendor/bin/pint`。這時候常見的做法有兩種：直接改 `lefthook.yml`，然後某天不小心把它 commit 進去；或是每次都 `git commit --no-verify`，連其他檢查一起跳過。

[Lefthook](https://github.com/evilmartians/lefthook) 有第三條路：`lefthook-local.yml`。它不進 git，內容會疊在團隊設定上面，只影響你自己的機器。

我在[拋棄 Husky，用 Lefthook 讓 Git Hooks 快一倍]({{< ref "/post/lefthook-git-hooks" >}}) 只用一小段帶過它。這篇把它拆開來講：合併規則、六種實際用法，以及我用 Lefthook 2.3.3 實測時發現、文件沒寫清楚的地方。

> 這篇的範圍：測試環境是 Lefthook 2.3.3（2026-12-14 發布）。合併規則的部分，都是用 `lefthook dump` 印出合併後的結果確認的。

## 它是什麼、放在哪

Lefthook 讀完主設定之後，會再找一個名叫 `lefthook-local` 的檔案疊上去。主設定支援的格式它都支援，YAML、TOML、JSON、JSONC 都可以，位置有這幾種：

```text
lefthook-local.yml
.lefthook-local.yml          # 主設定是 .lefthook.yml 時用這個
.config/lefthook-local.yml
```

[官方文件](https://lefthook.dev/configuration/)說，主設定有前置點，local 也要有前置點。我在 2.3.3 試過主設定用 `lefthook.yml`、local 用 `.lefthook-local.yml`，其實也讀得到，但照文件的命名比較保險。另外我試了一下，根目錄和 `.config/` 底下同時有 `lefthook-local.yml` 時，用的是根目錄那份。

設定的套用順序是：

```text
lefthook.yml → extends → remotes → lefthook-local.yml
```

後面的蓋前面的，所以 local 永遠最後說話。

最重要的一件事：**`lefthook install` 不會幫你把它加進 `.gitignore`**。我在測試用的 repo 跑完 `lefthook install`，`.gitignore` 根本沒有出現。要自己加：

```bash
# 只加在這個專案
echo "lefthook-local.yml" >> .gitignore

# 或加進全域 gitignore，所有專案都生效（官方文件建議的做法）
git config --global core.excludesFile ~/.gitignore_global
echo "lefthook-local.yml" >> ~/.gitignore_global
```

建議團隊直接把 `lefthook-local.yml` 寫進專案的 `.gitignore`。這樣就算有人沒設全域 gitignore，也不會誤 commit。

## 合併規則：用 lefthook dump 看清楚

文件只說 local「會覆寫和擴充」主設定，沒說細節。我寫了一組設定，用 `lefthook dump` 看合併後的結果。

主設定：

```yaml
# lefthook.yml（團隊共用）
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

local：

```yaml
# lefthook-local.yml（只在我的機器）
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

`lefthook dump` 的輸出：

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

從輸出可以看出四件事：

1. **逐個 key 合併。** `lint` 只覆寫了 `run`，`glob` 還在，不是整個 command 被換掉。
2. **陣列是整個取代，不是附加。** `exclude` 從 `vendor/**` 變成只剩 `storage/**`，`tags` 也只剩 `local`。想保留原本的值，要在 local 裡重寫一次。
3. **可以新增 command 和 hook。** `secrets` 和整個 `post-merge` 都是 local 才有的，`lefthook install` 也會替 `post-merge` 裝上 hook。
4. **`{cmd}` 會展開成主設定的 `run`。** 這是包裝指令的關鍵，下一節會用到。

如果團隊用的是比較新的 `jobs` 寫法（陣列），規則是有 `name` 的 job 會依名稱合併，沒有 `name` 的會直接接在後面：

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

合併後 `lint` 保留了 `glob`、換掉了 `run`，`test` 多了 `skip: true`。所以團隊設定裡的 job 最好都取名字，不然別人沒辦法在 local 覆寫它。

想把主設定的陣列清空，可以寫 `glob: []`，dump 出來那個 key 就消失了。但不要寫成 `glob: ""`，那會變成一個內容是空字串的 glob。

## 用法 1：把指令包進 Docker

這是 `lefthook-local.yml` 最常見的用途。主設定寫的是本機指令，你在 local 用 `{cmd}` 把它包起來：

```yaml
# lefthook-local.yml
pre-commit:
  commands:
    lint:
      run: docker compose exec -T app {cmd}
```

實際執行的會是 `docker compose exec -T app vendor/bin/pint {staged_files}`。團隊設定一個字都不用改，用 Docker 和不用 Docker 的人共用同一份 `lefthook.yml`。

有兩個細節：

- **加 `-T`。** hook 不一定有 TTY，例如從 GUI 工具 commit 的時候。官方範例用的是 `docker run -it`，沒有 TTY 時 `-t` 會讓指令失敗。
- **容器的工作目錄要對應 repo 根目錄。** `{staged_files}` 給的是相對於 repo 根目錄的路徑。如果容器裡專案掛在 `/var/www/html`，而工作目錄剛好是那裡，路徑就對得上；對不上的話，記得加 `-w`。

如果你用 [dip](https://github.com/bibendi/dip) 這類工具，寫法一樣是 `run: dip {cmd}`，[官方範例](https://lefthook.dev/examples/wrap-commands/)就是這樣寫的。

## 用法 2：關掉在你機器上太慢的檢查

單一 command 用 `skip: true`：

```yaml
# lefthook-local.yml
pre-commit:
  commands:
    test:
      skip: true
```

要關掉一整組，用 `exclude_tags` 會比較乾淨。團隊設定先替 command 打好 tag：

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

`skip` 不只能填 `true`，也可以設條件。例如只在 rebase 和 merge 時跳過，或在特定分支跳過：

```yaml
pre-commit:
  commands:
    test:
      skip:
        - merge
        - rebase
        - ref: wip/*
```

偶爾跳過一次，不想改檔案的話，可以用環境變數：

```bash
LEFTHOOK_EXCLUDE=test,slow git commit -m "wip"   # 依名稱或 tag 排除
LEFTHOOK=0 git commit -m "wip"                   # 整個 Lefthook 停用
```

`LEFTHOOK=0` 跟 `--no-verify` 一樣是全部跳過。`lefthook-local.yml` 的好處是精準，只關掉你要關的那一個。

## 用法 3：加上只有你需要的檢查

local 可以新增團隊設定裡沒有的 command 或 hook。例如在 commit 前用 [gitleaks](https://github.com/gitleaks/gitleaks) 掃一次有沒有金鑰，pull 之後自動裝套件：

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

這種習慣沒必要強迫整個團隊接受，放在 local 剛好。

## 用法 4：讓 GUI 工具也找得到 node 和 php

從 VS Code、Fork 這類 GUI 工具 commit 的時候，hook 不是從你的 shell 啟動，所以 `.zshrc` 裡 nvm、fnm 設定的 PATH 都沒有載入，常見的結果是 `node: command not found`。

`rc` 選項可以指定一個 shell 腳本，Lefthook 會在執行 hook 前先 source 它：

```yaml
# lefthook-local.yml
rc: ~/.lefthookrc
```

```bash
# ~/.lefthookrc
export NVM_DIR="$HOME/.nvm"
[ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh"
```

我用一個 `echo "MY_VAR=$MY_VAR"` 的 command 測過，rc 裡 export 的變數確實拿得到。每個人的 nvm 裝在不同地方，所以 `rc` 很適合放在 local，不要放進團隊設定。

> 注意：`rc` 是在 `lefthook install` 時寫進 `.git/hooks/` 腳本的，打開 hook 檔可以看到一行 `[ -f ~/.lefthookrc ] && . ~/.lefthookrc`。所以新增或修改 `rc` 之後，要跑一次 `lefthook install -f` 才會生效。直接執行 `lefthook run pre-commit` 也不會經過這一行，我測的時候變數是空的。

## 用法 5：用 extends 共用你自己的設定

如果你在好幾個專案都想加一樣的個人檢查，可以把它們寫在家目錄的一個檔案裡，再從每個專案的 local 引用：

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

[文件](https://lefthook.dev/configuration/extends/)說，主設定、local 和 remotes 的 `extends` 是分開處理的。我實測過，local 引用 repo 外的檔案可以正常合併進來。

> 提醒：路徑打錯時，Lefthook 2.3.3 不會報錯。我把路徑改成不存在的檔案，`lefthook dump` 照樣成功，只是那份設定沒有合併進來。改完記得 dump 確認一下。

## 用法 6：放只有你在用的腳本

Lefthook 的 `scripts` 預設從 `.lefthook/<hook 名稱>/` 找檔案。local 的腳本則放在 `.lefthook-local/`，這個目錄也不該進 git：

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

目錄名稱可以用 [`source_dir_local`](https://lefthook.dev/configuration/source_dir_local/) 改。記得把 `.lefthook-local/` 也加進 `.gitignore`。

## 實際跑一次

把用法 1、2、4、6 組在一起實際 commit，輸出長這樣：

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

被 `exclude_tags` 排除的會標 `tags`，被 `skip` 跳過的會標 `by condition`，一眼就看得出是誰關掉的。

## 三個實測時發現的坑

**1. 陣列不會附加。** 直覺上會以為 local 寫 `exclude: [storage/**]` 會跟主設定的 `vendor/**` 合在一起，實際上 `vendor/**` 會不見，lint 就會開始掃 vendor。想多排除一個目錄，要把原本的也寫進去。

**2. 只有 local、沒有主設定時，install 會建一個 `lefthook.yml`。** 在沒有主設定的 repo 只放 `lefthook-local.yml`，Lefthook 還是會讀它。但我跑 `lefthook install` 時，它順手產生了一份全是註解的 `lefthook.yml` 範本，`git status` 會多一個檔案，不要順手 commit 進去。

**3. 改完不確定有沒有生效，先 dump。** 合併規則有點反直覺，與其 commit 一次看結果，不如直接印出來：

```bash
lefthook dump              # 預設 YAML
lefthook dump --format json
```

這是 Lefthook 實際使用的最終設定，主設定、extends、remotes 和 local 都已經合併好了。

## 什麼該放 local，什麼該放團隊設定

我的判斷標準是：**這個改動，換一台機器還成立嗎？**

- 跟環境有關的（Docker 包裝、nvm 路徑、機器太慢）放 local。
- 跟專案品質有關的（lint、型別檢查、測試）放 `lefthook.yml`，讓所有人都跑。
- 你覺得每個人都該跑、但團隊還沒接受的，先放 local 自己用一陣子，有數據了再提出來。

`lefthook-local.yml` 讓團隊設定可以寫得嚴格，又不用顧慮每個人的環境差異。

## 參考資源

- [Lefthook 官方文件：Configuration](https://lefthook.dev/configuration/)
- [Lefthook 官方範例：lefthook-local.yml](https://lefthook.dev/examples/lefthook-local/)
- [Lefthook 官方範例：Wrap commands](https://lefthook.dev/examples/wrap-commands/)
- [Lefthook 官方文件：extends](https://lefthook.dev/configuration/extends/)
- [Lefthook 官方文件：rc](https://lefthook.dev/configuration/rc/)
- [Lefthook 官方文件：skip](https://lefthook.dev/configuration/skip/)
- [evilmartians/lefthook GitHub](https://github.com/evilmartians/lefthook)
