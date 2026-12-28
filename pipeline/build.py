"""Build the static site's data from the raw OpenReview caches.

    python pipeline/build.py --year 2027
Outputs docs/data/{meta,institutions,papers}.json, docs/data/emb.bin and the CSV.
"""
import argparse
import csv
import json
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np

import re

from institutions import ACADEMIA_EXTRA, INDUSTRY_EXTRA, PERSONAL, Registry, is_industry, registrable
from topics import TOPICS

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"
MODEL = "BAAI/bge-small-en-v1.5"


def as_year(x):
    try:
        return int(str(x)[:4])
    except (TypeError, ValueError):
        return None


def current_entries(history, ref_year):
    hist = [h for h in history or [] if h.get("institution")]
    cur = [h for h in hist if as_year(h.get("end")) is None or as_year(h.get("end")) >= ref_year]
    if not cur and hist:
        cur = [max(hist, key=lambda h: as_year(h.get("end")) or 0)]
    return cur


def venue_kind(v):
    v = (v or "").lower()
    return "O" if "oral" in v else "S" if "spotlight" in v else "P"


def embed_cached(texts, cache_path):
    """Embed paper texts, reusing vectors cached by text hash (reruns are fast)."""
    import hashlib
    keys = [hashlib.sha1(t.encode()).hexdigest() for t in texts]
    cache = {}
    if cache_path.exists():
        z = np.load(cache_path)
        cache = dict(zip(z["keys"].tolist(), z["E"]))
    todo = [i for i, k in enumerate(keys) if k not in cache]
    if todo:
        print(f"embedding {len(todo)} new papers ({len(keys) - len(todo)} cached)")
        for i, v in zip(todo, embed([texts[i] for i in todo])):
            cache[keys[i]] = v
        np.savez(cache_path, keys=np.array(list(cache)), E=np.stack(list(cache.values())))
    return np.stack([cache[k] for k in keys]).astype(np.float32)


def embed(texts, prefix=""):
    from fastembed import TextEmbedding
    model = TextEmbedding(MODEL)
    E = np.array(list(model.embed([prefix + t for t in texts], batch_size=64)), dtype=np.float32)
    return E / np.linalg.norm(E, axis=1, keepdims=True)


def assign_topics(E, k=5):
    # anchors as bge queries; z-score each anchor's similarities so that broad
    # anchors (anything "LLM") don't swallow narrower ones like safety/interp
    A = embed([d for _, d in TOPICS], prefix="Represent this sentence for searching relevant passages: ")
    S = E @ A.T
    S = (S - S.mean(0)) / S.std(0)
    nb = np.argsort(-(E @ E.T), axis=1)[:, 1:k + 1]
    smooth = 0.7 * S + 0.3 * S[nb].mean(axis=1)
    return smooth.argmax(1), A


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--year", type=int, default=2027)
    ap.add_argument("--raw", default=str(RAW))
    ap.add_argument("--out", default=str(ROOT / "docs"))
    a = ap.parse_args()
    raw, site = Path(a.raw), Path(a.out)
    out = site / "data"
    ref_year = a.year - 1  # affiliation at submission time

    snap = json.loads((raw / f"papers_{a.year}.json").read_text())
    papers = snap["papers"]
    pf = raw / "profiles.json"
    profiles = json.loads(pf.read_text()) if pf.exists() else {}

    reg = Registry()
    for rec in profiles.values():
        for h in (rec or {}).get("history", []) or []:
            if h.get("institution"):
                reg.observe(h["institution"])

    raw_names = defaultdict(Counter)

    # arXiv/OpenAlex fallback for papers whose authors OpenReview still hides
    mf, of = ROOT / "data/arxiv/arxiv_match.json", ROOT / "data/arxiv/oa_institutions.json"
    match = json.loads(mf.read_text()) if mf.exists() else {}
    oa_inst = json.loads(of.read_text()) if of.exists() else {}
    oa_key, oa_types = {}, defaultdict(Counter)
    for iid, rec in oa_inst.items():
        if not rec or not rec.get("name"):
            continue
        rec = {**rec, "name": re.sub(r"\s*\([^()]*\)$", "", rec["name"]).strip()}  # "Google (United States)"
        k = registrable(rec.get("home") or "")
        if k in PERSONAL:
            k = ""
        if k:
            reg.observe({"name": rec["name"], "domain": k, "country": rec.get("cc") or ""})
        else:
            k = reg.key_for({"name": rec["name"]})
            if rec.get("cc"):
                reg.countries.setdefault(k, Counter())[rec["cc"]] += 1
            raw_names[k][rec["name"]] += 1
        oa_key[iid] = k
        oa_types[k][rec.get("type") == "company"] += 1
    for k, c in oa_types.items():  # OpenAlex/ROR org type beats the TLD heuristic
        (INDUSTRY_EXTRA if c[True] > c[False] else ACADEMIA_EXTRA).add(k)

    # raw affiliation text (no OpenAlex institution id): longest known institution name inside it
    from institutions import NAMES, norm_name
    name_idx = {}
    for iid, k in oa_key.items():
        nn = norm_name(re.sub(r"\s*\([^()]*\)$", "", oa_inst[iid]["name"]))
        if len(nn) >= 6:
            name_idx[nn] = k
    for k, n in NAMES.items():
        nn = norm_name(n)
        if len(nn) >= 3 and k in set(oa_key.values()):
            name_idx.setdefault(nn, k)
    names_by_len = sorted(name_idx, key=len, reverse=True)

    def raw_keys(strings):
        keys = []
        for r in strings:
            t = f" {norm_name(r)} "
            for nn in names_by_len:
                if f" {nn} " in t:
                    k = name_idx[nn]
                    if k not in keys:
                        keys.append(k)
                    break
        return keys

    def oa_author_keys(au):
        if isinstance(au, dict):
            return raw_keys(au.get("r", []))[:3]
        keys = []
        for iid in au:
            k = oa_key.get(iid)
            if k and k not in keys:
                keys.append(k)
        return keys[:3]

    def author_keys(aid):
        if aid.startswith("~"):
            rec = profiles.get(aid)
            keys = []
            for h in current_entries((rec or {}).get("history"), ref_year):
                k = reg.key_for(h["institution"])
                if k and k not in keys:
                    keys.append(k)
                    raw_names[k][h["institution"].get("name", "").strip()] += 1
            return keys[:3]
        if "@" in aid:
            k = reg.key_for_email(aid)
            return [k] if k else []
        return []

    inst_papers = defaultdict(set)
    inst_frac = Counter()
    paper_insts, n_resolved, n_authors, n_from_arxiv = [], 0, 0, 0
    for pi, p in enumerate(papers):
        m = None if p["authorids"] else match.get(p["id"])
        ids = p["authorids"] or (m["auth"] if m else [])
        n_from_arxiv += bool(m)
        keys_union = []
        for aid in ids:
            ks = oa_author_keys(aid) if m else author_keys(aid)
            n_authors += 1
            n_resolved += bool(ks)
            for k in ks:
                inst_frac[k] += 1 / len(ids) / len(ks)
                if k not in keys_union:
                    keys_union.append(k)
        for k in keys_union:
            inst_papers[k].add(pi)
        paper_insts.append(keys_union)

    print(f"{len(papers)} papers, {len(inst_papers)} institutions, "
          f"{n_resolved}/{n_authors} author slots resolved, {n_from_arxiv} papers via arXiv/OpenAlex")

    # embeddings + topics
    texts = [f"{p['title']}. {p['abstract']}" for p in papers]
    E = embed_cached(texts, raw / "emb_cache.npz")
    topic_of, _ = assign_topics(E)
    T = len(TOPICS)
    g_counts = np.bincount(topic_of, minlength=T)

    # institutions table
    order = sorted(inst_papers, key=lambda k: (-len(inst_papers[k]), -inst_frac[k]))
    # signature area = what a lab does more than its peers (pooled papers of the top 50 labs);
    # against all papers every big lab looks the same (big labs share big-lab topics)
    peer_idx = sorted({q for k in order[:50] for q in inst_papers[k]})
    base = topic_of[peer_idx] if peer_idx else topic_of
    g_share = np.bincount(base, minlength=T) / len(base)
    idx = {k: i for i, k in enumerate(order)}
    insts = []
    for k in order:
        ps = sorted(inst_papers[k])
        tc = np.bincount(topic_of[ps], minlength=T)
        n = len(ps)
        excess = np.where(tc >= max(3, 0.05 * n), tc / n - g_share, -1)
        insts.append({
            "k": k, "name": reg.display(k, raw_names.get(k)), "ind": is_industry(k),
            "cc": reg.country(k), "n": n, "f": round(float(inst_frac[k]), 2),
            "o": sum(venue_kind(papers[q]["venue"]) == "O" for q in ps),
            "s": sum(venue_kind(papers[q]["venue"]) == "S" for q in ps),
            "tp": [[int(t), int(tc[t])] for t in np.argsort(-tc)[:6] if tc[t] > 0],
            "sig": int(excess.argmax()) if excess.max() > 0 else int(tc.argmax()),
            "p": ps,
        })
    for r, it in enumerate(insts, 1):
        it["r"] = r

    # academia vs industry
    kinds = Counter()
    for ks in paper_insts:
        if not ks:
            kinds["unknown"] += 1
            continue
        ind = [is_industry(k) for k in ks]
        kinds["industry" if all(ind) else "academia" if not any(ind) else "collab"] += 1

    # countries: papers with >=1 author institution in that country
    country_papers = defaultdict(set)
    for pi, ks in enumerate(paper_insts):
        for k in ks:
            cc = reg.country(k)
            if cc:
                country_papers[cc].add(pi)
    countries = sorted(((cc, len(s)) for cc, s in country_papers.items()), key=lambda x: -x[1])[:20]

    venues = Counter(venue_kind(p["venue"]) for p in papers)
    scale = 127 / float(np.abs(E).max())
    meta = {
        "dim": int(E.shape[1]), "emb_scale": scale,
        "year": a.year, "snapshot": snap["fetched_at"], "n_papers": len(papers),
        "n_submissions": snap.get("n_submissions"),
        "n_inst": len(insts), "venues": venues, "kinds": kinds,
        "author_coverage": round(n_resolved / max(n_authors, 1), 3),
        "n_with_inst": sum(bool(ks) for ks in paper_insts), "n_arxiv": n_from_arxiv,
        "n_openreview_authors": sum(bool(p["authorids"]) for p in papers),
        "topics": [{"name": n, "n": int(c)} for (n, _), c in zip(TOPICS, g_counts)],
        "peer_share": [round(float(x), 4) for x in g_share],
        "countries": countries,
        "headline": [{"i": i, "name": insts[i]["name"], "sig": insts[i]["sig"]} for i in range(min(16, len(insts)))],
    }

    out.mkdir(parents=True, exist_ok=True)
    (out / "meta.json").write_text(json.dumps(meta))
    (out / "institutions.json").write_text(json.dumps(insts, ensure_ascii=False, separators=(",", ":")))
    plist = [{"t": p["title"], "id": p["id"], "v": venue_kind(p["venue"]), "tp": int(topic_of[i]),
              "i": [idx[k] for k in paper_insts[i]],
              **({"ax": match[p["id"]]["arxiv"]} if not p["authorids"] and p["id"] in match else {})}
             for i, p in enumerate(papers)]
    (out / "papers.json").write_text(json.dumps(plist, ensure_ascii=False, separators=(",", ":")))
    q = np.clip(np.round(E * scale), -127, 127).astype(np.int8)
    (out / "emb.bin").write_bytes(q.tobytes())

    with open(site / f"iclr{a.year}_institutions.csv", "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["rank", "institution", "type", "country", "papers", "share_pct", "fractional",
                    "oral", "spotlight", "top_areas"])
        for it in insts:
            w.writerow([it["r"], it["name"], "industry" if it["ind"] else "academia", it["cc"], it["n"],
                        round(100 * it["n"] / len(papers), 2), it["f"], it["o"], it["s"],
                        "; ".join(f"{TOPICS[t][0]} ({c})" for t, c in it["tp"][:3])])

    print("\nTop institutions -> signature area")
    for h in meta["headline"]:
        it = insts[h["i"]]
        print(f"  {it['r']:>2}. {it['name']:<34} {it['n']:>4}  -> {TOPICS[h['sig']][0]}")
    print("\nTopics:", ", ".join(f"{t['name']} {t['n']}" for t in meta["topics"]))
    print("Kinds:", dict(kinds), " Countries:", countries[:8])


if __name__ == "__main__":
    main()
