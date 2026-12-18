"""Render the share images from docs/data: a 4:5 poster for the X post and the
1200x630 og:image link card. Uses Playwright's Chromium.

    python pipeline/poster.py --url yourname.github.io/iclr2027 [--site docs]
"""
import argparse
import html
import json
import os
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
CHROME = os.environ.get("CHROME", str(Path.home() / ".cache/ms-playwright/chromium-1226/chrome-linux64/chrome"))

CSS = """
*{box-sizing:border-box;margin:0}
body{font-family:ui-sans-serif,-apple-system,"Segoe UI",Inter,Roboto,"Helvetica Neue",Arial,sans-serif;
 background:#f7f7f5;color:#191919;-webkit-font-smoothing:antialiased}
.pg{padding:72px 72px 56px;display:flex;flex-direction:column;height:100%}
.eye{font-size:22px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#666}
h1{font-size:68px;line-height:1.05;letter-spacing:-.03em;margin:14px 0 0}
.card{background:#fff;border:1px solid #e4e4e0;border-radius:22px;padding:30px 34px}
.row{display:grid;grid-template-columns:44px 1fr auto;align-items:baseline;gap:12px;padding:14px 0;border-bottom:1px solid #ececea;font-size:29px}
.row:last-child{border-bottom:0}
.rk{color:#8a8a8a;font-size:22px;font-variant-numeric:tabular-nums}
.nm{font-weight:700}.nm small{font-weight:400;color:#666;font-size:21px;margin-left:8px}
.ar{color:#191919;font-weight:600;white-space:nowrap}.ar span{color:#8a8a8a;font-weight:400}
.lbl{font-size:22px;font-weight:700;margin-bottom:14px}
.stack{display:flex;gap:3px;height:22px;margin:4px 0 12px}
.stack div:first-child{border-radius:6px 0 0 6px}.stack div:last-child{border-radius:0 6px 6px 0}
.lg{display:flex;gap:26px;font-size:21px;color:#666}.lg i{display:inline-block;width:14px;height:14px;border-radius:4px;margin-right:8px}
.lg b{color:#191919}
.foot{margin-top:auto;display:flex;justify-content:space-between;align-items:center;font-size:24px;color:#666}
.url{font-weight:700;color:#1b64be;font-size:30px}
.bar{display:grid;grid-template-columns:330px 1fr 70px;align-items:center;gap:14px;font-size:22px;margin:7px 0}
.bar .t{height:16px;background:#257de0;border-radius:0 5px 5px 0}.bar .v{text-align:right;color:#666;font-variant-numeric:tabular-nums}
"""


def page(body, w, h):
    return f"<!DOCTYPE html><html><head><meta charset='utf-8'><style>{CSS} html,body{{width:{w}px;height:{h}px}}</style></head><body>{body}</body></html>"


def rows(meta, insts, n, compact=False):
    out = []
    for hd in meta["headline"][:n]:
        it = insts[hd["i"]]
        small = "" if compact else f"<small>{it['n']} papers</small>"
        out.append(f"<div class='row'><span class='rk'>{it['r']}</span><span class='nm'>{html.escape(it['name'])}"
                   f"{small}</span><span class='ar'><span>→</span> "
                   f"{html.escape(meta['topics'][hd['sig']]['name'])}</span></div>")
    return "".join(out)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", required=True)
    ap.add_argument("--site", default=str(ROOT / "docs"))
    a = ap.parse_args()
    site = Path(a.site)
    meta = json.loads((site / "data/meta.json").read_text())
    insts = json.loads((site / "data/institutions.json").read_text())
    k = meta["kinds"]
    known = sum(k.get(x, 0) for x in ("academia", "collab", "industry")) or 1
    seg = [("Academia only", k.get("academia", 0), "#257de0"), ("Academia + industry", k.get("collab", 0), "#00b894"),
           ("Industry only", k.get("industry", 0), "#f47230")]
    stack = "".join(f"<div style='flex:{v};background:{c}'></div>" for _, v, c in seg)
    legend = "".join(f"<span><i style='background:{c}'></i>{l} <b>{100 * v / known:.0f}%</b></span>" for l, v, c in seg)
    topics = sorted(meta["topics"], key=lambda t: -t["n"])[:6]
    tmax = topics[0]["n"]
    tbars = "".join(f"<div class='bar'><span>{html.escape(t['name'])}</span><div class='t' style='width:{100 * t['n'] / tmax}%'></div>"
                    f"<span class='v'>{t['n']}</span></div>" for t in topics)

    if not meta["headline"]:  # authors not released yet: area-only images
        tops = sorted(meta["topics"], key=lambda t: -t["n"])
        mx = tops[0]["n"]
        abars = lambda n: "".join(
            f"<div class='bar'><span>{html.escape(t['name'])}</span><div class='t' style='width:{100 * t['n'] / mx}%'></div>"
            f"<span class='v'>{t['n']:,}</span></div>" for t in tops[:n])
        sub = meta.get("n_submissions")
        rate = f" · {100 * meta['n_papers'] / sub:.1f}% of {sub:,} submissions" if sub else ""
        poster = page(f"""<div class='pg'>
          <div class='eye'>ICLR 2027 · {meta['n_papers']:,} accepted papers{rate}</div>
          <h1>What is ICLR 2027<br>actually about?</h1>
          <div class='card' style='margin-top:36px'><div class='lbl'>Accepted papers by research area</div>{abars(18)}</div>
          <div class='foot'><span>Paste your abstract → find the closest ICLR 2027 papers</span><span class='url'>{html.escape(a.url)}</span></div>
        </div>""", 1200, 1500).replace(".bar{display:grid;grid-template-columns:330px 1fr 70px;align-items:center;gap:14px;font-size:22px;margin:7px 0}",
                                       ".bar{display:grid;grid-template-columns:360px 1fr 90px;align-items:center;gap:16px;font-size:26px;margin:14px 0}")
        og = page(f"""<div class='pg' style='padding:54px 60px 40px'>
          <div class='eye' style='font-size:18px'>ICLR 2027 Explorer · {meta['n_papers']:,} accepted papers{rate}</div>
          <h1 style='font-size:50px;margin-top:10px'>What is ICLR 2027 actually about?</h1>
          <div class='card' style='margin-top:24px;padding:14px 30px'>{abars(6)}</div>
          <div class='foot' style='font-size:20px'><span>Paste your abstract → find the closest papers</span><span class='url' style='font-size:24px'>{html.escape(a.url)}</span></div>
        </div>""", 1200, 630).replace("margin:7px 0}", "margin:4px 0}")
        return render(site, poster, og)

    poster = page(f"""<div class='pg'>
      <div class='eye'>ICLR 2027 · {meta['n_papers']:,} accepted papers</div>
      <h1>What does each top lab<br>actually work on?</h1>
      <div class='card' style='margin-top:36px'><div class='lbl'>Top institutions → signature area</div>{rows(meta, insts, 12)}</div>
      <div class='card' style='margin-top:20px'><div class='lbl'>Who writes ICLR papers</div><div class='stack'>{stack}</div><div class='lg'>{legend}</div></div>
      <div class='foot'><span>Search your title or abstract → find your people</span><span class='url'>{html.escape(a.url)}</span></div>
    </div>""", 1200, 1500)

    SHORT = {"Peking University": "PKU", "Shanghai Jiao Tong University": "SJTU", "Zhejiang University": "ZJU",
             "Nanyang Technological University": "NTU Singapore", "Carnegie Mellon University": "CMU",
             "National University of Singapore": "NUS", "Chinese Academy of Sciences": "CAS",
             "University of Hong Kong": "HKU", "Fudan University": "Fudan"}
    def short(n):
        n = SHORT.get(n, n)
        return n[:-len(" University")] if n.endswith(" University") else n
    insts_og = [{**it, "name": short(it["name"])} for it in insts]
    meta_og = {**meta, "headline": [{**h, "name": short(h["name"])} for h in meta.get("headline", [])]}
    og = page(f"""<div class='pg' style='padding:54px 60px 40px'>
      <div class='eye' style='font-size:18px'>ICLR 2027 Explorer · {meta['n_papers']:,} papers · {meta['n_inst']:,} institutions</div>
      <h1 style='font-size:50px;margin-top:10px'>What does each top lab actually work on?</h1>
      <div class='card' style='margin-top:26px;padding:12px 30px;display:grid;grid-template-columns:1fr 1fr;column-gap:40px'>
        {rows(meta_og, insts_og, 8, compact=True)}
      </div>
      <div class='foot' style='font-size:20px'><span>Search your title or abstract → find your people</span><span class='url' style='font-size:24px'>{html.escape(a.url)}</span></div>
    </div>""", 1200, 630).replace(".row{display:grid;", ".row{font-size:25px!important;padding:16px 0!important;grid-template-columns:30px 1fr auto!important;display:grid;").replace(".nm{font-weight:700}", ".nm{font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}")

    render(site, poster, og)


def render(site, poster, og):
    out = site / "assets"
    out.mkdir(exist_ok=True)
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=CHROME) if Path(CHROME).exists() else p.chromium.launch()
        for name, doc, w, h in [("poster.png", poster, 1200, 1500), ("og.png", og, 1200, 630)]:
            pg = b.new_page(viewport={"width": w, "height": h}, device_scale_factor=1 if name == "og.png" else 2)
            pg.set_content(doc)
            pg.screenshot(path=str(out / name))
            print("wrote", out / name)
        b.close()


if __name__ == "__main__":
    main()
