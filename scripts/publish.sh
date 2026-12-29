#!/usr/bin/env bash
# 把上鎖後的 dist/ 推到公開庫。用法：scripts/publish.sh <公開庫的 git 網址>
# 每次都用全新的一筆 commit 蓋過去：公開庫只留最新的加密檔，舊版不會留在歷史紀錄裡（換密碼後舊密碼打不開）。
set -euo pipefail
cd "$(dirname "$0")/../dist"
# 最後一道把關：沒上鎖的網站絕不推出去
[ -s page.bin ] && [ "$(grep -c 'id="root"' index.html || true)" = 0 ] || { echo "::error::dist/ 沒有上鎖，不發佈"; exit 1; }
touch .nojekyll
echo "shuttdule.nccusa.tw" > CNAME
echo "需要密碼的私人網頁。" > README.md
rm -rf .git
git init -q -b main
git add -A
git -c user.name="github-actions[bot]" -c user.email="41898282+github-actions[bot]@users.noreply.github.com" commit -q -m "更新網頁"
git push -q --force "$1" main
rm -rf .git
