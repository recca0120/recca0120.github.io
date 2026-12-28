#!/usr/bin/env bash
# 掃描要公開的檔案有沒有敏感字。字詞清單放在 repo 外（預設 ~/.config/recca-blog/sensitive-terms.txt），
# 因為清單本身就會透露不該公開的資訊。
# 用法：scan-sensitive.sh <檔案或目錄>...   有命中時 exit 1。
set -euo pipefail
terms="${BLOG_SENSITIVE_TERMS:-$HOME/.config/recca-blog/sensitive-terms.txt}"
if [[ ! -f "$terms" ]]; then
  echo "找不到敏感字清單：$terms（請向使用者確認，不要跳過掃描）" >&2
  exit 2
fi
pattern=$(grep -vE '^\s*(#|$)' "$terms" | paste -sd'|' -)
[[ $# -gt 0 ]] || { echo "用法：$0 <檔案或目錄>..." >&2; exit 2; }
if grep -rniE --color=never "$pattern" "$@"; then
  echo "↑ 有命中，逐一確認後改寫，改成不帶業務含意的說法" >&2
  exit 1
fi
echo "敏感字掃描：0 筆"
