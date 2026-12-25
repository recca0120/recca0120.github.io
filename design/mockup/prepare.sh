#!/usr/bin/env bash
# 從 repo 的文章目錄複製封面與頭像到 shared/，再啟動本機預覽
set -euo pipefail
cd "$(dirname "$0")"
REPO="$(git rev-parse --show-toplevel)"
mkdir -p shared/covers
python3 - "$REPO" <<'PY'
import json, shutil, sys, os
repo = sys.argv[1]
for p in json.load(open('shared/data.json'))['posts']:
    src = f"{repo}/content/post/{p['slug']}/featured.jpg"
    if os.path.exists(src):
        shutil.copy(src, f"shared/covers/{p['slug']}.jpg")
PY
cp "$REPO/assets/img/avatar.png" shared/avatar.png
echo "預覽：http://127.0.0.1:1320/  （有開「減少動態效果」的話，網址加 ?motion=on）"
exec python3 -m http.server 1320 --bind 127.0.0.1
