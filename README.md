# ICLR 2027 Explorer

An unofficial guide to ICLR 2027 accepted papers: what each university and company
publishes, and who publishes on your topic. Static site in `docs/` (GitHub Pages).

## Rebuild the data

```bash
uv venv .venv && uv pip install --python .venv/bin/python -r requirements.txt
.venv/bin/python pipeline/fetch.py --year 2027    # OpenReview -> data/raw (cached)
.venv/bin/python pipeline/build.py --year 2027    # -> docs/data, docs/iclr2027_institutions.csv
.venv/bin/python pipeline/poster.py --url <user>.github.io/iclr2027   # -> docs/assets/{poster,og}.png
python3 -m http.server -d docs 8000               # preview
```

- **While OpenReview hides authors**: accepted titles are matched to arXiv preprints harvested from
  OpenAlex (`pipeline/openalex_harvest.py` → `match.py` → `oa_institutions.py`); each author's
  ROR-linked institution is mapped to the same domain keys. Results live in `data/arxiv/`.
- **Affiliations**: each author's OpenReview profile position at submission time; merged by
  registrable domain (`pipeline/institutions.py`, plus an alias table).
- **Research areas**: `bge-small-en-v1.5` embeddings assigned to 36 hand-written area
  anchors (`pipeline/topics.py`), smoothed over nearest neighbours.
- **Topic search**: the same model runs in the browser (transformers.js); paper
  embeddings ship as int8 in `docs/data/emb.bin`.
- `.github/workflows/refresh.yml` re-fetches daily while decisions roll out.

Unofficial; not affiliated with or endorsed by ICLR.
