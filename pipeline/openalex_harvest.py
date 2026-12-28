"""Harvest recent arXiv CS preprints (with authorships + institutions) from OpenAlex.

Used to recover authors/affiliations for accepted papers while OpenReview still
hides them: accepted titles are matched against arXiv preprints locally (match.py).
List+filter calls only (no search), 100 works per call, weekly windows, resumable.
"""
import argparse, datetime as dt, json, os, sys, time
import requests

API = "https://api.openalex.org/works"
ARXIV_SOURCE = "S4306400194"
SELECT = "id,doi,title,publication_date,ids,authorships"

S = requests.Session()
S.headers["User-Agent"] = "iclr-explorer/0.1 (static research-stats site)"
if os.environ.get("OPENALEX_API_KEY"):
    S.params = {"api_key": os.environ["OPENALEX_API_KEY"]}


def tail(x):
    return (x or "").rsplit("/", 1)[-1]


def slim_auth(a):
    return {
        "n": (a.get("author") or {}).get("display_name") or a.get("raw_author_name"),
        "a": tail((a.get("author") or {}).get("id")),
        "inst": [{"id": tail(i.get("id")), "name": i.get("display_name"),
                  "cc": i.get("country_code"), "type": i.get("type"), "ror": i.get("ror"),
                  "lineage": [tail(x) for x in (i.get("lineage") or [])]}
                 for i in a.get("institutions") or []],
        "raw": a.get("raw_affiliation_strings") or [],
        "cc": a.get("countries") or [],
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--since", default="2026-05-01")
    ap.add_argument("--until", default=dt.date.today().isoformat())
    ap.add_argument("--field", default="17", help="OpenAlex field id (17 = Computer Science); '' for all")
    ap.add_argument("--subfields", default="", help="OpenAlex subfield ids joined by '|' (overrides --field)")
    ap.add_argument("--out", default="data/raw/openalex_arxiv.jsonl")
    ap.add_argument("--min-credits", type=int, default=10)
    a = ap.parse_args()
    # weekly windows + page-number paging (cursor paging needs an API key;
    # page paging is capped at 10k results, far above one week of arXiv CS)
    done_path = a.out + ".done"
    done = set(open(done_path).read().split()) if os.path.exists(done_path) else set()
    d0, d1 = dt.date.fromisoformat(a.since), dt.date.fromisoformat(a.until)
    n = 0
    while d0 <= d1:
        we = min(d0 + dt.timedelta(days=6), d1)
        win = f"{d0}:{we}"
        if a.subfields:
            win = f"s{a.subfields}|{win}"
        elif a.field != "17":  # keep the CS windows' keys as they were
            win = f"f{a.field}|{win}"
        if win not in done:
            filt = (f"primary_location.source.id:{ARXIV_SOURCE},from_publication_date:{d0},"
                    f"to_publication_date:{we}") + (f",primary_topic.subfield.id:{a.subfields}" if a.subfields
                                            else f",primary_topic.field.id:{a.field}" if a.field else "")
            rows, page = [], 1
            while True:
                for t in range(6):
                    r = S.get(API, params={"filter": filt, "per_page": 100, "page": page, "select": SELECT}, timeout=60)
                    if r.status_code == 200:
                        break
                    if r.status_code in (401, 402, 403) or (r.status_code == 429 and int(r.headers.get("X-RateLimit-Remaining", 1)) <= 0):
                        sys.exit(f"OpenAlex refused ({r.status_code}): {r.text[:200]} -- rerun later to resume")
                    time.sleep(2 ** t)
                else:
                    sys.exit(f"OpenAlex error {r.status_code}: {r.text[:200]}")
                j = r.json()
                rows += j["results"]
                left = int(r.headers.get("X-RateLimit-Remaining", 9999))
                if len(j["results"]) < 100:
                    break
                if left < a.min_credits:
                    sys.exit(f"stopping with {left} credits left; rerun later to resume")
                page += 1
                time.sleep(0.2)
            with open(a.out, "a") as fo:
                for w in rows:
                    fo.write(json.dumps({
                        "id": tail(w.get("id")), "title": w.get("title") or "",
                        "date": w.get("publication_date"), "arxiv": (w.get("doi") or "").rsplit("arXiv.", 1)[-1],
                        "auth": [slim_auth(x) for x in w.get("authorships") or []],
                    }, ensure_ascii=False) + "\n")
            open(done_path, "a").write(win + "\n")
            n += len(rows)
            print(f"  {win}: {len(rows)} works ({j['meta']['count']} total), {left} credits left", flush=True)
            if left < a.min_credits:
                sys.exit("stopping: daily budget nearly spent; rerun later to resume")
        d0 = we + dt.timedelta(days=1)
    print(f"done: {n} works this run")


if __name__ == "__main__":
    main()
