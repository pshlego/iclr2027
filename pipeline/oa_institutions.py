"""Fetch OpenAlex institution records (homepage, country, type) for matched papers.

Single-entity lookups are free on OpenAlex. The homepage domain lets the
arXiv/OpenAlex path reuse the same domain-keyed merging as OpenReview profiles.
Cached in data/arxiv/oa_institutions.json; reruns only fetch new ids.
"""
import json, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import requests

ROOT = Path(__file__).resolve().parent.parent
S = requests.Session()
S.headers["User-Agent"] = "iclr-explorer/0.1 (static research-stats site)"


def one(iid):
    for t in range(7):
        try:
            r = S.get(f"https://api.openalex.org/institutions/{iid}",
                      params={"select": "id,display_name,homepage_url,country_code,type,lineage,ror"}, timeout=30)
            if r.status_code == 200:
                j = r.json()
                return iid, {"name": j.get("display_name"), "home": j.get("homepage_url"),
                             "cc": j.get("country_code"), "type": j.get("type"),
                             "lineage": [x.rsplit("/", 1)[-1] for x in j.get("lineage") or []]}
            if r.status_code == 404:
                return iid, None
        except requests.RequestException:
            pass
        time.sleep(1.5 * 2 ** t)
    return iid, False


def main():
    match = json.loads((ROOT / "data/arxiv/arxiv_match.json").read_text())
    path = ROOT / "data/arxiv/oa_institutions.json"
    cache = json.loads(path.read_text()) if path.exists() else {}
    ids = {i for m in match.values() for a in m["auth"] if isinstance(a, list) for i in a}
    todo = sorted(ids - set(cache))
    print(f"{len(ids)} institutions, {len(todo)} to fetch")
    with ThreadPoolExecutor(3) as ex:
        for n, (iid, rec) in enumerate(ex.map(one, todo), 1):
            if rec is not False:
                cache[iid] = rec
            if n % 500 == 0:
                print(f"  {n}/{len(todo)}", flush=True)
                path.write_text(json.dumps(cache, ensure_ascii=False))
    path.write_text(json.dumps(cache, ensure_ascii=False))
    print(f"cached {len(cache)}")


if __name__ == "__main__":
    main()
