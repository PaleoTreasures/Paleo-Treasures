#!/bin/zsh
# Deploy the website to Cloudflare Pages.
#   ./deploy.sh            -> preview URL only (live site untouched)
#   ./deploy.sh production -> live at paleotreasures.com
set -euo pipefail
cd "$(dirname "$0")"
export WRANGLER_HIDE_BANNER=true

if [[ -n "$(git status --porcelain)" ]]; then
  echo "Uncommitted changes. Commit first so GitHub matches what is deployed." >&2
  git status --short >&2
  exit 1
fi

target="${1:-preview}"
msg="$(git log -1 --format=%s)"
hash="$(git rev-parse HEAD)"

if [[ "$target" == "production" ]]; then
  git push -q origin main
  wrangler pages deploy --branch main --commit-hash "$hash" --commit-message "$msg"
else
  wrangler pages deploy --branch preview --commit-hash "$hash" --commit-message "$msg"
fi
