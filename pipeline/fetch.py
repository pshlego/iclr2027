"""Fetch ICLR accepted papers and their authors' OpenReview profiles.

Writes raw JSON caches to data/raw/. Safe to re-run: profiles already
cached are not fetched again, so a rerun as decisions roll out is cheap.

    python pipeline/fetch.py --year 2027
"""
import argparse
import json
import os
import time
from pathlib import Path

import requests

API = "https://api2.openreview.net"
ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"
SESSION = requests.Session()
N_SUBMISSIONS = None
SESSION.headers["User-Agent"] = "iclr-explorer/0.1 (static research-stats site)"


def login():
    """OpenReview asks anonymous API clients to pass a challenge; log in instead.
    Set OPENREVIEW_USERNAME / OPENREVIEW_PASSWORD (your own OpenReview account)."""
    user, pw = os.environ.get("OPENREVIEW_USERNAME"), os.environ.get("OPENREVIEW_PASSWORD")
    if not (user and pw):
        print("  no OPENREVIEW_USERNAME/PASSWORD set; trying anonymously")
        return
    r = SESSION.post(API + "/login", json={"id": user, "password": pw}, timeout=60)
    r.raise_for_status()
    SESSION.headers["Authorization"] = "Bearer " + r.json()["token"]
    print("  logged in to OpenReview")


def get(path, params=None, method="GET", body=None, tries=6):
    for i in range(tries):
        r = SESSION.request(method, API + path, params=params, json=body, timeout=60)
        if r.status_code == 429 or r.status_code >= 500:
            wait = 5 * (i + 1)
            print(f"  {r.status_code} on {path}; retry in {wait}s")
            time.sleep(wait)
            continue
        if r.status_code == 403 and "Challenge" in r.text:
            raise SystemExit("OpenReview requires a challenge for anonymous clients. "
                             "Set OPENREVIEW_USERNAME and OPENREVIEW_PASSWORD and rerun.")
        r.raise_for_status()
        return r.json()
    raise RuntimeError(f"giving up on {path}")


def val(note, key, default=None):
    v = note.get("content", {}).get(key)
    return v.get("value", default) if isinstance(v, dict) else default


def fetch_accepted(year):
    """Accepted papers carry content.venueid == ICLR.cc/<year>/Conference."""
    venueid = f"ICLR.cc/{year}/Conference"
    notes, offset = [], 0
    while True:
        page = get("/notes", {"content.venueid": venueid, "limit": 1000, "offset": offset})
        batch = page.get("notes", [])
        notes += batch
        print(f"  accepted: {len(notes)} / {page.get('count', '?')}")
        if len(batch) < 1000:
            break
        offset += 1000
    return notes


def fetch_via_decisions(year):
    """Fallback while venueid is not yet stamped: read Decision replies."""
    global N_SUBMISSIONS
    inv = f"ICLR.cc/{year}/Conference/-/Submission"
    notes, offset = [], 0
    while True:
        page = get("/notes", {"invitation": inv, "details": "directReplies",
                              "limit": 1000, "offset": offset})
        batch = page.get("notes", [])
        for n in batch:
            for rep in n.get("details", {}).get("directReplies", []):
                if any(i.endswith("/-/Decision") for i in rep.get("invitations", [])):
                    d = rep.get("content", {}).get("decision", {}).get("value", "")
                    if d.lower().startswith("accept"):
                        n["_decision"] = d
                        notes.append(n)
        N_SUBMISSIONS = offset + len(batch)
        print(f"  scanned {N_SUBMISSIONS} submissions, {len(notes)} accepted")
        if len(batch) < 1000:
            break
        offset += 1000
    return notes


def slim(n):
    venue = n.get("_decision") or val(n, "venue", "")
    return {
        "id": n["id"],
        "number": n.get("number"),
        "title": (val(n, "title", "") or "").strip(),
        "abstract": (val(n, "abstract", "") or "").strip(),
        "keywords": val(n, "keywords", []) or [],
        "primary_area": val(n, "primary_area", ""),
        "venue": venue,
        "authorids": val(n, "authorids", []) or [],
        "n_authors": len(val(n, "authors", []) or []),
    }


def fetch_profiles(ids, cache_path):
    cache = json.loads(cache_path.read_text()) if cache_path.exists() else {}
    todo = sorted({i for i in ids if i.startswith("~")} - set(cache))
    print(f"  profiles: {len(cache)} cached, {len(todo)} to fetch")
    for s in range(0, len(todo), 400):
        chunk = todo[s:s + 400]
        res = get("/profiles/search", method="POST", body={"ids": chunk})
        found = {}
        for p in res.get("profiles", []):
            hist = p.get("content", {}).get("history", []) or []
            rec = {"id": p["id"], "history": hist}
            found[p["id"]] = rec
            for nm in p.get("content", {}).get("names", []) or []:
                if nm.get("username"):
                    found[nm["username"]] = rec
        for i in chunk:
            cache[i] = found.get(i)  # None = profile not found / private
        cache_path.write_text(json.dumps(cache))
        print(f"  profiles: {min(s + 400, len(todo))}/{len(todo)}")
        time.sleep(1)
    return cache


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--year", type=int, default=2027)
    a = ap.parse_args()
    RAW.mkdir(parents=True, exist_ok=True)
    login()

    print(f"Fetching ICLR {a.year} accepted papers")
    notes = fetch_accepted(a.year)
    if not notes:
        print("  venueid not stamped yet; falling back to Decision notes")
        notes = fetch_via_decisions(a.year)
    papers = [slim(n) for n in notes]
    papers = [p for p in papers if p["title"]]
    hidden = sum(1 for p in papers if not p["authorids"])
    print(f"  {len(papers)} papers ({hidden} with hidden authors)")

    snap = {"year": a.year, "fetched_at": time.strftime("%Y-%m-%d %H:%M UTC", time.gmtime()),
            "n_submissions": N_SUBMISSIONS, "papers": papers}
    (RAW / f"papers_{a.year}.json").write_text(json.dumps(snap))

    ids = {aid for p in papers for aid in p["authorids"]}
    fetch_profiles(ids, RAW / "profiles.json")
    print("done")


if __name__ == "__main__":
    main()
