#!/usr/bin/env bash
# One-shot refresh: OpenReview -> data -> images -> push (GitHub Pages redeploys).
# Usage: OPENREVIEW_USERNAME=... OPENREVIEW_PASSWORD=... ./update.sh
set -euo pipefail
cd "$(dirname "$0")"
PY=.venv/bin/python
$PY pipeline/fetch.py --year 2027
$PY pipeline/build.py --year 2027 2>&1 | grep -v -i "warning\|fetching"
$PY pipeline/poster.py --url pshlego.github.io/iclr2027
git add docs
git commit -q -m "Data refresh $(date -u +%F' '%H:%M) UTC" || echo "no data change"
git push -q origin main
echo "pushed: https://pshlego.github.io/iclr2027/ (Pages rebuilds in ~1 min)"
