"""Match accepted ICLR papers to arXiv preprints (OpenAlex harvest) by title.

Writes data/arxiv/arxiv_match.json: {openreview_id: {"oa", "arxiv", "score", "auth"}},
where auth is one list of OpenAlex institution ids per author (no names are kept).
Exact normalized-title match first; then fuzzy (difflib >= 0.92) among preprints
sharing the title's rarest words. Ambiguous exact matches (one title, several
different preprints) are dropped.
"""
import argparse, difflib, json, re, unicodedata
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def norm(t):
    t = unicodedata.normalize("NFKD", t or "").encode("ascii", "ignore").decode().lower()
    t = re.sub(r"\$[^$]*\$", " ", t)  # inline math
    return " ".join(re.findall(r"[a-z0-9]+", t))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--year", type=int, default=2027)
    ap.add_argument("--harvest", default=str(ROOT / "data/raw/openalex_arxiv.jsonl"))
    ap.add_argument("--out", default=str(ROOT / "data/arxiv/arxiv_match.json"))
    ap.add_argument("--fuzzy", type=float, default=0.92)
    a = ap.parse_args()

    papers = json.loads((ROOT / f"data/raw/papers_{a.year}.json").read_text())["papers"]
    works = {}
    for line in open(a.harvest):
        w = json.loads(line)
        if w.get("auth"):
            works[w["id"]] = w
    by_title = defaultdict(list)
    for w in works.values():
        by_title[norm(w["title"])].append(w)

    df = Counter()
    for t in by_title:
        df.update(set(t.split()))
    inv = defaultdict(set)
    for t in by_title:
        for tok in set(t.split()):
            if df[tok] <= 200:
                inv[tok].add(t)

    out, stats = {}, Counter()
    for p in papers:
        t = norm(p["title"])
        if len(t) < 12:
            stats["too_short"] += 1
            continue
        cands = by_title.get(t)
        score = 1.0
        if not cands:
            toks = sorted(set(t.split()), key=lambda x: df.get(x, 0))
            pool = set()
            for tok in [x for x in toks if df.get(x, 0) > 0][:3]:
                pool |= inv.get(tok, set())
            best, bs = None, 0
            for c in pool:
                s = difflib.SequenceMatcher(None, t, c).ratio()
                if s > bs:
                    best, bs = c, s
            if best and bs >= a.fuzzy:
                cands, score = by_title[best], round(bs, 3)
            else:
                stats["unmatched"] += 1
                continue
        firsts = {(c["auth"][0]["n"] or "").lower() for c in cands}
        if len(firsts) > 1:
            stats["ambiguous"] += 1
            continue
        w = max(cands, key=lambda c: sum(bool(x["inst"]) for x in c["auth"]))
        out[p["id"]] = {"oa": w["id"], "arxiv": w["arxiv"], "score": score,
                         "auth": [[i["id"] for i in x["inst"] if i["id"]] or {"r": x["raw"][:2]} for x in w["auth"]]}
        stats["exact" if score == 1.0 else "fuzzy"] += 1

    Path(a.out).write_text(json.dumps(out, separators=(",", ":")))
    n_auth = sum(len(m["auth"]) for m in out.values())
    n_inst = sum(isinstance(x, list) and bool(x) for m in out.values() for x in m["auth"])
    print(f"{len(out)}/{len(papers)} papers matched ({len(out)/len(papers):.1%}) {dict(stats)}")
    print(f"author slots with institution: {n_inst}/{n_auth} ({n_inst/max(n_auth,1):.1%})")


if __name__ == "__main__":
    main()
