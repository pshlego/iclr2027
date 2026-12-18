#!/usr/bin/env bash
# One-shot refresh: OpenReview -> data -> images -> push (GitHub Pages redeploys).
# Usage: OPENREVIEW_USERNAME=... OPENREVIEW_PASSWORD=... ./update.sh
set -euo pipefail
cd "$(dirname "$0")"
PY=.venv/bin/python
$PY pipeline/fetch.py --year 2027
# authors via arXiv preprints while OpenReview hides them (OpenAlex free budget; resumable)
$PY pipeline/openalex_harvest.py --since "$(date -d '-14 days' +%F)" || echo "harvest incomplete (budget); using what we have"
$PY pipeline/match.py --year 2027
$PY pipeline/oa_institutions.py
$PY pipeline/build.py --year 2027 2>&1 | grep -v -i "warning\|fetching"
$PY pipeline/poster.py --url pshlego.github.io/iclr2027
git add docs data/arxiv
git commit -q -m "Data refresh $(date -u +%F' '%H:%M) UTC" || echo "no data change"
git push -q origin main
echo "pushed: https://pshlego.github.io/iclr2027/ (Pages rebuilds in ~1 min)"
