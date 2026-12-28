// ICLR 2027 Explorer — static SPA. Data from data/*.json (built by pipeline/build.py).
const TRANSFORMERS = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.1";
const MODEL = "Xenova/bge-small-en-v1.5";
const QUERY_PREFIX = "Represent this sentence for searching relevant passages: ";
const QUICK = ["POSTECH", "KAIST", "Google", "Tsinghua", "MIT"];
const EXAMPLES = ["RL for LLM reasoning", "LLM agents", "multimodal LLMs", "video generation",
  "VLA for robots", "efficient LLM inference", "sparse autoencoders", "diffusion language models"];

const $app = document.getElementById("app");
const D = {};
const fmt = (n) => n.toLocaleString("en-US");
const pct = (x, d = 1) => (100 * x).toFixed(d) + "%";
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const regionName = (() => { try { const dn = new Intl.DisplayNames(["en"], { type: "region" }); return (c) => (c ? dn.of(c) : ""); } catch { return (c) => c; } })();
const flag = (cc) => cc ? `<span class="ccode">${esc(cc)}</span>` : "";
const topicName = (t) => D.meta.topics[t].name;
const hasInst = () => D.insts.length > 0;
const PENDING = `OpenReview has posted the decisions but not the author names yet. Institution rankings appear here automatically as soon as they are released.`;

/* ---------- theme ---------- */
const themeBtn = document.getElementById("theme");
const savedTheme = localStorage.getItem("theme");
if (savedTheme) document.documentElement.dataset.theme = savedTheme;
themeBtn.onclick = () => {
  const dark = document.documentElement.dataset.theme
    ? document.documentElement.dataset.theme === "dark"
    : matchMedia("(prefers-color-scheme: dark)").matches;
  const next = dark ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  localStorage.setItem("theme", next);
};

/* ---------- tooltip ---------- */
const tip = document.getElementById("tip");
document.addEventListener("mousemove", (e) => {
  const el = e.target.closest("[data-tip]");
  if (!el) { tip.classList.remove("show"); return; }
  tip.innerHTML = el.dataset.tip;
  tip.classList.add("show");
  const w = tip.offsetWidth, h = tip.offsetHeight;
  tip.style.left = Math.min(e.clientX + 14, innerWidth - w - 8) + "px";
  tip.style.top = (e.clientY + 16 + h > innerHeight ? e.clientY - h - 10 : e.clientY + 16) + "px";
});

/* ---------- components ---------- */
function bars(items, { max, unit = "" } = {}) {
  max = max || Math.max(...items.map((d) => Math.max(d.value, d.ref || 0)), 1e-9);
  return `<div class="bars">${items.map((d) => `
    <div class="bar${d.href ? " clk" : ""}" ${d.href ? `onclick="location.hash='${d.href}'"` : ""} data-tip="${esc(d.tip || "")}">
      <div class="lab">${d.label}</div>
      <div class="trk"><div class="fill" style="width:${(100 * d.value) / max}%"></div>${d.ref != null ? `<div class="ref" style="left:calc(${(100 * d.ref) / max}% - 1px)"></div>` : ""}</div>
      <div class="val">${d.display ?? fmt(d.value) + unit}</div>
    </div>`).join("")}</div>`;
}

function paperItem(p, extra = "") {
  const names = p.i.slice(0, 4).map((i) => `<a href="#/inst/${i}">${esc(D.insts[i].name)}</a>`).join(", ");
  const more = p.i.length > 4 ? ` +${p.i.length - 4}` : "";
  const vb = p.v === "O" ? `<span class="vb O">Oral</span>` : p.v === "S" ? `<span class="vb S">Spotlight</span>` : "";
  return `<li><a class="pt" href="https://openreview.net/forum?id=${p.id}" target="_blank" rel="noopener">${esc(p.t)}</a>${extra}
    <div class="pm">${vb}<a href="#/topic/${p.tp}">${esc(topicName(p.tp))}</a>${names ? " · " + names + more : ""}${p.ax ? ` · <a href="https://arxiv.org/abs/${esc(p.ax)}" target="_blank" rel="noopener">arXiv</a>` : ""}</div></li>`;
}

const typeTag = (it) => it.ind ? `<span class="tag ind">Industry</span>` : `<span class="tag aca">Academia</span>`;

/* ---------- routing ---------- */
function parseHash() {
  const h = location.hash.replace(/^#/, "") || "/";
  const [path, qs] = h.split("?");
  return { parts: path.split("/").filter(Boolean), q: new URLSearchParams(qs || "") };
}
function setNav(key) {
  document.querySelectorAll("nav a").forEach((a) => a.classList.toggle("on", a.dataset.nav === key));
}
function route() {
  const { parts, q } = parseHash();
  const [a, b] = parts;
  if (a === "institutions") { setNav("institutions"); viewInstitutions(q); }
  else if (a === "inst" && D.insts[+b]) { setNav("institutions"); viewInst(+b); }
  else if (a === "topics") { setNav("topics"); viewTopics(q); }
  else if (a === "topic" && D.meta.topics[+b]) { setNav("topics"); viewTopic(+b); }
  else { setNav("home"); viewHome(); }
}
window.addEventListener("hashchange", () => { route(); if (!location.hash.includes("?")) scrollTo(0, 0); });

/* ---------- home ---------- */
function viewHomeNoAuthors() {
  const m = D.meta;
  const oral = m.venues.O || 0, spot = m.venues.S || 0;
  const tops = m.topics.map((t, i) => ({ ...t, i })).sort((x, y) => y.n - x.n);
  $app.innerHTML = `
  <section class="hero">
    <p class="eyebrow">ICLR 2027 · decisions are out</p>
    <h1>What is ICLR 2027 about?<br>${fmt(m.n_papers)} accepted papers, mapped.</h1>
    <p class="lede">Search your paper's title or abstract to find the closest ICLR 2027 papers, and see which research areas are biggest this year.</p>
  </section>
  <section class="grid g4 stats">
    <div class="card stat"><div class="v num">${fmt(m.n_papers)}</div><div class="l">accepted papers</div></div>
    ${m.n_submissions ? `<div class="card stat"><div class="v num">${pct(m.n_papers / m.n_submissions)}</div><div class="l">acceptance rate (of ${fmt(m.n_submissions)})</div></div>`
      : `<div class="card stat"><div class="v num">${m.topics.length}</div><div class="l">research areas</div></div>`}
    <div class="card stat"><div class="v num">${fmt(oral + spot)}</div><div class="l">orals &amp; spotlights (${fmt(oral)} + ${fmt(spot)})</div></div>
    <div class="card stat"><div class="v" style="font-size:22px;line-height:1.25">${tops[0] ? esc(tops[0].name) : "–"}</div><div class="l">biggest research area</div></div>
  </section>
  <section class="card sec">
    <div class="sec-head"><h2>Research areas</h2><p>Click an area to see its papers</p></div>
    ${bars(tops.map((t) => ({ label: esc(t.name), value: t.n, href: `#/topic/${t.i}`, display: fmt(t.n),
      tip: `${esc(t.name)}: ${fmt(t.n)} papers (${pct(t.n / m.n_papers)})` })))}
  </section>
  <section class="grid g2 sec">
    <a class="card" href="#/topics" style="color:inherit;text-decoration:none">
      <h2>Search by topic or paper</h2>
      <p class="muted">Type a topic or paste your abstract to find the closest ICLR 2027 papers.</p>
      <p class="quick"><b style="color:var(--link)">Search topics →</b></p>
    </a>
    <div class="card">
      <h2>Institutions: coming soon</h2>
      <p class="muted">${PENDING}</p>
    </div>
  </section>`;
}

function countUp(root = document) {
  root.querySelectorAll("[data-count]").forEach((el) => {
    const end = +el.dataset.count, dec = +(el.dataset.dec || 0), suf = el.dataset.suf || "";
    const t0 = performance.now(), dur = 900;
    const step = (t) => {
      const k = Math.min(1, (t - t0) / dur), v = end * (1 - Math.pow(1 - k, 3));
      el.textContent = (dec ? v.toFixed(dec) : fmt(Math.round(v))) + suf;
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

let tickerTimer = null;
function startTicker(lines) {
  clearInterval(tickerTimer);
  const el = document.getElementById("ticker");
  if (!el || !lines.length) return;
  let i = 0;
  const show = () => {
    const [name, area] = lines[i % lines.length];
    el.classList.remove("in");
    setTimeout(() => {
      el.innerHTML = `<span class="tk-name">${esc(name)}</span> <span class="tk-arrow">→</span> <span class="tk-area">${esc(area)}.</span>`;
      el.classList.add("in");
    }, 180);
    i++;
  };
  show();
  tickerTimer = setInterval(() => { if (!document.getElementById("ticker")) return clearInterval(tickerTimer); show(); }, 2300);
}

function heroSearch() {
  return `<form class="hero-search" onsubmit="event.preventDefault();const v=this.q.value.trim();if(v)location.hash='#/topics?q='+encodeURIComponent(v)">
    <input name="q" type="search" placeholder="Paste your paper's title or abstract…" aria-label="Search by topic or abstract">
    <button class="btn" type="submit">Find your people</button></form>`;
}

function heatmap(rows, cols) {
  // rows: institution indices; cols: topic indices. Cell = share of the lab's papers in that area.
  const m = D.meta;
  const cnt = rows.map((i) => { const v = new Array(m.topics.length).fill(0); for (const pi of D.insts[i].p) v[D.papers[pi].tp]++; return v; });
  let max = 0;
  rows.forEach((i, r) => cols.forEach((t) => { max = Math.max(max, cnt[r][t] / D.insts[i].n); }));
  return `<div class="heat" style="grid-template-columns: minmax(150px, 210px) repeat(${cols.length}, minmax(26px, 1fr))">
    <div class="hh corner"></div>
    ${cols.map((t) => `<a class="hh col" href="#/topic/${t}" title="${esc(topicName(t))}"><span>${esc(topicName(t))}</span></a>`).join("")}
    ${rows.map((i, r) => {
      const it = D.insts[i];
      return `<a class="hr" href="#/inst/${i}"><span class="rk num">${it.r}</span>${esc(it.name)}</a>` + cols.map((t) => {
        const share = cnt[r][t] / it.n, g = m.topics[t].n / m.n_papers;
        const k = Math.round(100 * Math.sqrt(share / (max || 1)));
        return `<div class="hc${t === it.sig ? " sig" : ""}" style="--k:${k}%" data-tip="${esc(`<b>${it.name}</b> × ${topicName(t)}<br>${cnt[r][t]} papers · ${pct(share)} of its papers<br>All of ICLR: ${pct(g)}${t === it.sig ? "<br>★ signature area" : ""}`)}"></div>`;
      }).join("");
    }).join("")}
  </div>
  <div class="heat-legend"><span>0%</span><i></i><span>${pct(max, 0)} of a lab's papers</span><span class="sigkey"><b></b> signature area</span></div>`;
}

function labCard(i) {
  const it = D.insts[i], m = D.meta;
  const sigC = (it.tp.find(([t]) => t === it.sig) || [0, 0])[1];
  const top3 = it.tp.slice(0, 3);
  const mx = Math.max(...top3.map(([, c]) => c / it.n));
  return `<a class="labc" href="#/inst/${i}">
    <div class="lab-top"><span class="lab-rk">#${it.r}</span>${typeTag(it)}${it.cc ? `<span class="cc">${esc(it.cc)}</span>` : ""}</div>
    <div class="lab-name">${esc(it.name)}</div>
    <div class="lab-sig">→ ${esc(topicName(it.sig))}</div>
    <div class="lab-why">${pct(sigC / it.n, 0)} of its papers vs ${pct(m.peer_share ? m.peer_share[it.sig] : m.topics[it.sig].n / m.n_papers, 0)} ${m.peer_share ? "at top-50 labs" : "at ICLR"}</div>
    <div class="lab-mix">${top3.map(([t, c]) => `<div class="lm"><span>${esc(topicName(t))}</span><i style="width:${(100 * (c / it.n)) / mx}%"></i><b class="num">${pct(c / it.n, 0)}</b></div>`).join("")}</div>
    <div class="lab-foot num"><span><b>${fmt(it.n)}</b> papers</span><span>${it.o + it.s ? `<b>${it.o}</b> orals · <b>${it.s}</b> spotlights` : `<b>${it.f.toFixed(1)}</b> fractional`}</span></div>
  </a>`;
}

function viewHome() {
  if (!hasInst()) return viewHomeNoAuthors();
  const m = D.meta, k = m.kinds;
  const known = (k.academia || 0) + (k.collab || 0) + (k.industry || 0);
  const seg = [["Academia only", k.academia || 0, "var(--series-1)"], ["Academia + industry", k.collab || 0, "var(--series-3)"], ["Industry only", k.industry || 0, "var(--series-2)"]];
  const oral = m.venues.O || 0, spot = m.venues.S || 0;
  const top12 = D.insts.slice(0, 12).map((it) => it.r - 1);
  const ticker = D.insts.slice(0, 10).map((it) => [it.name, topicName(it.sig)]);
  const heatRows = D.insts.slice(0, 20).map((it) => it.r - 1);
  const heatCols = m.topics.map((t, i) => ({ ...t, i })).sort((a, b) => b.n - a.n).slice(0, 16).map((t) => t.i);
  const unis = D.insts.filter((i) => !i.ind).slice(0, 8), cos = D.insts.filter((i) => i.ind).slice(0, 8);
  const orals = D.insts.slice().sort((a, b) => b.o - a.o || b.s - a.s).slice(0, 10);
  const tops = m.topics.map((t, i) => ({ ...t, i })).sort((x, y) => y.n - x.n).slice(0, 15);
  $app.innerHTML = `
  <section class="hero-x">
    <div class="wrap">
      <p class="eyebrow">ICLR 2027 · ${fmt(m.n_papers)} accepted papers · ${fmt(m.n_inst)} institutions</p>
      <h1>What does each top lab<br>actually work on at ICLR 2027?</h1>
      <div class="ticker" id="ticker" aria-live="off"></div>
      ${heroSearch()}
      <div class="hero-stats">
        <div><b class="num" data-count="${m.n_papers}">0</b><span>accepted papers</span></div>
        ${m.n_submissions ? `<div><b class="num" data-count="${(100 * m.n_papers / m.n_submissions).toFixed(1)}" data-dec="1" data-suf="%">0</b><span>acceptance rate</span></div>` : ""}
        ${oral + spot ? `<div><b class="num" data-count="${oral + spot}">0</b><span>orals &amp; spotlights</span></div>` : ""}
        <div><b class="num" data-count="${m.n_inst}">0</b><span>institutions</span></div>
        <div><b class="num" data-count="${Math.round(100 * ((k.collab || 0) + (k.industry || 0)) / Math.max(known, 1))}" data-suf="%">0</b><span>papers with an industry author</span></div>
      </div>
      ${m.n_arxiv ? `<p class="hero-note">Affiliations for ${fmt(m.n_with_inst)} of ${fmt(m.n_papers)} papers (${pct(m.n_with_inst / m.n_papers)}), recovered from their arXiv preprints while OpenReview still hides author lists. Updates automatically as authors are released.</p>` : ""}
    </div>
  </section>

  <section class="sec">
    <div class="sec-head"><div><p class="kicker">01 · Signature areas</p><h2>Top labs and what they are known for</h2></div><p>The area each lab publishes on more than the other top-50 labs do</p></div>
    <div class="labs">${top12.map(labCard).join("")}</div>
    <p style="text-align:right;margin:12px 0 0"><a href="#/institutions">All ${fmt(m.n_inst)} institutions →</a></p>
  </section>

  <section class="sec card">
    <div class="sec-head"><div><p class="kicker">02 · Who works on what</p><h2>Top 20 labs × biggest research areas</h2></div><p>Darker = larger share of the lab's papers · hover a cell</p></div>
    <div class="scroll">${heatmap(heatRows, heatCols)}</div>
  </section>

  <section class="sec card">
    <div class="sec-head"><div><p class="kicker">03 · Academia vs industry</p><h2>Who writes ICLR papers</h2></div><p>By author affiliation</p></div>
    <div class="stack big" role="img" aria-label="${seg.map(([l, v]) => `${l} ${pct(v / known)}`).join(", ")}">
      ${seg.map(([l, v, c]) => `<span style="flex:${v};background:${c}" data-tip="${esc(`${l}: ${fmt(v)} papers (${pct(v / known)})`)}"></span>`).join("")}
    </div>
    <div class="legend">${seg.map(([l, v, c]) => `<span><i style="background:${c}"></i>${l} <b class="num">${pct(v / known)}</b></span>`).join("")}</div>
    <div class="grid g2" style="margin-top:22px">
      <div><h3>Top universities &amp; institutes</h3>${bars(unis.map((it) => ({ label: esc(it.name), value: it.n, href: `#/inst/${it.r - 1}`, tip: `${esc(it.name)}: ${it.n} papers` })))}</div>
      <div><h3>Top companies</h3>${bars(cos.map((it) => ({ label: esc(it.name), value: it.n, href: `#/inst/${it.r - 1}`, tip: `${esc(it.name)}: ${it.n} papers` })), {}).replaceAll('class="fill"', 'class="fill ind"')}</div>
    </div>
  </section>

  <section class="grid g2 sec">
    ${oral + spot ? `<div class="card">
      <div class="sec-head"><div><p class="kicker">04 · Orals &amp; spotlights</p><h2>Most orals</h2></div></div>
      ${bars(orals.map((it) => ({ label: esc(it.name), value: it.o, href: `#/inst/${it.r - 1}`, display: `${it.o} <span class="muted">/ ${it.s}</span>`,
        tip: `${esc(it.name)}: ${it.o} orals, ${it.s} spotlights, ${it.n} papers` })))}
      <p class="muted" style="font-size:13px;margin:10px 0 0">Value: orals / spotlights</p>
    </div>` : `<div class="card">
      <div class="sec-head"><div><p class="kicker">04 · Author share</p><h2>Most authorship, fractionally</h2></div></div>
      ${bars(D.insts.slice().sort((a, b) => b.f - a.f).slice(0, 10).map((it) => ({ label: esc(it.name), value: it.f, href: `#/inst/${it.r - 1}`, display: it.f.toFixed(1),
        tip: `${esc(it.name)}: ${it.f.toFixed(1)} papers, each split across its authors` })))}
      <p class="muted" style="font-size:13px;margin:10px 0 0">Each paper split equally across its authors. Oral and spotlight counts appear once ICLR announces them.</p>
    </div>`}
    <div class="card">
      <div class="sec-head"><div><p class="kicker">05 · Countries</p><h2>Where the papers come from</h2></div></div>
      ${bars(m.countries.slice(0, 12).map(([cc, n]) => ({ label: `${flag(cc)}${esc(regionName(cc))}`, value: n,
        tip: `${esc(regionName(cc))}: ${fmt(n)} papers with ≥1 author there (${pct(n / (m.n_with_inst || m.n_papers))} of papers with known affiliations)` })))}
    </div>
  </section>

  <section class="grid g2 sec">
    <div class="card">
      <div class="sec-head"><div><p class="kicker">06 · Research areas</p><h2>The biggest areas</h2></div><a href="#/topics">All 36 →</a></div>
      ${bars(tops.map((t) => ({ label: esc(t.name), value: t.n, href: `#/topic/${t.i}`, tip: `${esc(t.name)}: ${fmt(t.n)} papers (${pct(t.n / m.n_papers)})` })))}
    </div>
    <div class="card poster-card">
      <div class="sec-head"><div><p class="kicker">07 · Share</p><h2>Summary poster</h2></div><a href="assets/poster.png" download>Download ↓</a></div>
      <a href="assets/poster.png" target="_blank"><img src="assets/poster.png" alt="ICLR 2027 summary poster: top institutions and their signature areas" loading="lazy"></a>
    </div>
  </section>`;
  startTicker(ticker);
  countUp();
}

/* ---------- institutions ---------- */
const IS = { q: "", type: "all", cc: "", sort: "n", shown: 50 };
function viewInstitutions(q) {
  if (!hasInst()) {
    $app.innerHTML = `<section class="hero"><h1>Institutions</h1><p class="lede">${PENDING}</p></section>
      <p><a class="btn" href="#/topics" style="display:inline-block;text-decoration:none">Search papers by topic →</a></p>`;
    return;
  }
  if (q.has("q")) IS.q = q.get("q");
  const ccs = [...new Set(D.insts.map((i) => i.cc).filter(Boolean))].sort((a, b) => regionName(a).localeCompare(regionName(b)));
  $app.innerHTML = `
  <section class="hero" style="padding-bottom:18px">
    <h1>Institutions</h1>
    <p class="lede">Accepted ICLR 2027 papers by institution, and what each one publishes.</p>
  </section>
  <div class="controls">
    <input type="search" id="iq" placeholder="Search an institution…" value="${esc(IS.q)}" aria-label="Search institutions">
    <div class="seg" id="itype">${[["all", "All"], ["aca", "Academia"], ["ind", "Industry"]].map(([v, l]) => `<button data-v="${v}" class="${IS.type === v ? "on" : ""}">${l}</button>`).join("")}</div>
    <select id="icc" aria-label="Country"><option value="">All countries</option>${ccs.map((c) => `<option value="${c}" ${IS.cc === c ? "selected" : ""}>${esc(regionName(c))}</option>`).join("")}</select>
  </div>
  <p class="quick">Try ${QUICK.map((n) => `<a href="#" data-q="${n}">${n}</a>`).join(" · ")}</p>
  <div class="card scroll" style="padding:4px 10px"><table class="tbl" id="itbl"></table></div>
  <button class="btn ghost more" id="imore">Show 50 more</button>`;
  const draw = () => {
    let rows = D.insts.filter((i) => (IS.type === "all" || (IS.type === "ind") === i.ind) && (!IS.cc || i.cc === IS.cc));
    const key = { n: (i) => i.n, f: (i) => i.f, o: (i) => i.o * 1000 + i.s }[IS.sort];
    rows = rows.slice().sort((a, b) => key(b) - key(a) || b.n - a.n).map((it, j) => ({ it, rk: j + 1 }));
    const nq = IS.q.trim().toLowerCase();
    if (nq) rows = rows.filter(({ it }) => it.name.toLowerCase().includes(nq) || it.k.includes(nq));
    const maxShare = D.insts[0].n / D.meta.n_papers;
    const th = (k, l, cls = "") => `<th class="s r ${cls} ${IS.sort === k ? "on" : ""}" data-s="${k}">${l}${IS.sort === k ? " ↓" : ""}</th>`;
    document.getElementById("itbl").innerHTML = `
      <thead><tr><th>#</th><th>Institution</th>${th("n", "Papers")}<th>Share</th>${th("f", "Fractional", "hide-sm")}${th("o", "Oral / Spot", "hide-sm")}<th class="hide-sm">Research-area mix</th></tr></thead>
      <tbody>${rows.slice(0, IS.shown).map(({ it, rk }) => `
        <tr class="row" onclick="location.hash='#/inst/${it.r - 1}'">
          <td class="rk num">${rk}</td>
          <td class="nm">${esc(it.name)}${typeTag(it)}<span class="cc">${esc(it.cc)}</span></td>
          <td class="r">${fmt(it.n)}</td>
          <td class="num" style="white-space:nowrap"><span class="sharebar" style="width:${(60 * it.n / D.meta.n_papers) / maxShare}px"></span>${pct(it.n / D.meta.n_papers)}</td>
          <td class="r hide-sm">${it.f.toFixed(1)}</td>
          <td class="r hide-sm">${it.o} / ${it.s}</td>
          <td class="mix hide-sm">${it.tp.slice(0, 3).map(([t, c]) => `<b>${esc(topicName(t))}</b> ${pct(c / it.n, 0)}`).join(" · ")}</td>
        </tr>`).join("") || `<tr><td colspan="7" class="muted">No institution matches “${esc(IS.q)}”.</td></tr>`}</tbody>`;
    document.getElementById("imore").style.display = rows.length > IS.shown ? "" : "none";
    document.querySelectorAll("#itbl th.s").forEach((th) => th.onclick = () => { IS.sort = th.dataset.s; draw(); });
  };
  const iq = document.getElementById("iq");
  iq.oninput = () => { IS.q = iq.value; IS.shown = 50; draw(); };
  document.querySelectorAll("#itype button").forEach((b) => b.onclick = () => {
    IS.type = b.dataset.v; IS.shown = 50;
    document.querySelectorAll("#itype button").forEach((x) => x.classList.toggle("on", x === b)); draw();
  });
  document.getElementById("icc").onchange = (e) => { IS.cc = e.target.value; IS.shown = 50; draw(); };
  document.getElementById("imore").onclick = () => { IS.shown += 50; draw(); };
  document.querySelectorAll("[data-q]").forEach((a) => a.onclick = (e) => { e.preventDefault(); iq.value = IS.q = a.dataset.q; draw(); });
  draw();
}

/* ---------- one institution ---------- */
function topicVec(it) {
  const v = new Float32Array(D.meta.topics.length);
  for (const [t, c] of it.tp) v[t] = c;
  return v;
}
function viewInst(i) {
  const it = D.insts[i], m = D.meta;
  const tc = new Array(m.topics.length).fill(0);
  for (const pi of it.p) tc[D.papers[pi].tp]++;
  const mix = tc.map((c, t) => ({ t, c })).filter((d) => d.c > 0).sort((a, b) => b.c - a.c).slice(0, 12);
  const sigC = tc[it.sig];
  // similar institutions: cosine over full topic-count vectors
  const vec = (x) => { const v = new Array(m.topics.length).fill(0); for (const pi of x.p) v[D.papers[pi].tp]++; return v; };
  const me = tc, norm = (v) => Math.hypot(...v);
  const sims = D.insts.slice(0, 400).filter((x) => x !== it && x.n >= 8)
    .map((x) => { const v = vec(x); return { x, s: v.reduce((a, b, j) => a + b * me[j], 0) / (norm(v) * norm(me) || 1) }; })
    .sort((a, b) => b.s - a.s).slice(0, 8);
  let filt = -1, shownP = 50;
  $app.innerHTML = `
  <p class="crumb"><a href="#/institutions">← All institutions</a></p>
  <section class="hero" style="padding-top:14px;padding-bottom:18px">
    <p class="eyebrow">#${it.r} at ICLR 2027 ${it.cc ? "· " + esc(regionName(it.cc)) : ""}</p>
    <h1>${esc(it.name)}${typeTag(it)}</h1>
    <p class="lede">Signature area: <b style="color:var(--text-primary)">${esc(topicName(it.sig))}</b>, ${pct(sigC / it.n, 0)} of its papers vs ${pct(m.topics[it.sig].n / m.n_papers, 0)} across ICLR.</p>
  </section>
  <section class="grid g4 stats">
    <div class="card stat"><div class="v num">${fmt(it.n)}</div><div class="l">accepted papers</div></div>
    <div class="card stat"><div class="v num">${pct(it.n / m.n_papers)}</div><div class="l">of all ICLR 2027 papers</div></div>
    <div class="card stat"><div class="v num">${it.f.toFixed(1)}</div><div class="l">fractional count</div></div>
    ${it.o + it.s ? `<div class="card stat"><div class="v num">${it.o} / ${it.s}</div><div class="l">orals / spotlights</div></div>` : `<div class="card stat"><div class="v num">${it.p.filter((q) => D.papers[q].ax).length}</div><div class="l">with arXiv preprint</div></div>`}
  </section>
  <section class="grid g2 sec">
    <div class="card">
      <div class="sec-head"><h2>Research-area mix</h2></div>
      <div class="legend" style="margin-bottom:12px"><span><i style="background:var(--series-1)"></i>${esc(it.name)}</span><span><i style="background:var(--text-primary);opacity:.55;width:3px"></i>All of ICLR</span></div>
      ${bars(mix.map(({ t, c }) => ({ label: esc(topicName(t)), value: c / it.n, ref: m.topics[t].n / m.n_papers, display: pct(c / it.n, 0), href: `#/topic/${t}`,
        tip: `${esc(topicName(t))}<br>${esc(it.name)}: ${c} papers (${pct(c / it.n)})<br>All of ICLR: ${pct(m.topics[t].n / m.n_papers)}` })))}
    </div>
    <div class="card">
      <div class="sec-head"><h2>Most similar research profiles</h2></div>
      <p class="muted" style="margin-top:0;font-size:14px">Institutions whose area mix is closest to ${esc(it.name)}'s.</p>
      <div>${sims.map(({ x, s }) => `<a class="pill" href="#/inst/${x.r - 1}" data-tip="${esc(`${x.n} papers · similarity ${s.toFixed(2)}`)}">${esc(x.name)}</a>`).join("")}</div>
    </div>
  </section>
  <section class="card sec">
    <div class="sec-head"><h2>Papers <span class="muted num" id="pcount"></span></h2></div>
    <div id="pfilt" style="margin-bottom:6px"></div>
    <ul class="papers" id="plist"></ul>
  </section>`;
  const order = { O: 0, S: 1, P: 2 };
  const draw = () => {
    const ps = it.p.map((pi) => D.papers[pi]).filter((p) => filt < 0 || p.tp === filt).sort((a, b) => order[a.v] - order[b.v]);
    document.getElementById("pcount").textContent = `(${ps.length})`;
    document.getElementById("pfilt").innerHTML = `<span class="pill clk" data-t="-1" style="${filt < 0 ? "color:var(--text-primary);font-weight:600" : ""}">All</span>` +
      mix.map(({ t, c }) => `<span class="pill clk" data-t="${t}" style="${filt === t ? "color:var(--text-primary);font-weight:600" : ""}">${esc(topicName(t))} ${c}</span>`).join("");
    document.getElementById("plist").innerHTML = ps.slice(0, shownP).map((p) => paperItem(p)).join("") +
      (ps.length > shownP ? `<li><button class="btn ghost" id="pmore">Show ${Math.min(50, ps.length - shownP)} more</button></li>` : "");
    const pm = document.getElementById("pmore"); if (pm) pm.onclick = () => { shownP += 50; draw(); };
    document.querySelectorAll("#pfilt [data-t]").forEach((el) => el.onclick = () => { filt = +el.dataset.t; shownP = 50; draw(); });
  };
  draw();
}

/* ---------- one topic ---------- */
function viewTopic(t) {
  const m = D.meta, ps = D.papers.filter((p) => p.tp === t);
  const cnt = new Map();
  for (const p of ps) for (const i of p.i) cnt.set(i, (cnt.get(i) || 0) + 1);
  const top = [...cnt].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 20);
  $app.innerHTML = `
  <p class="crumb"><a href="#/topics">← Topics</a></p>
  <section class="hero" style="padding-top:14px;padding-bottom:18px">
    <p class="eyebrow">Research area · ${fmt(ps.length)} papers (${pct(ps.length / m.n_papers)} of ICLR 2027)</p>
    <h1>${esc(topicName(t))}</h1>
  </section>
  <section class="grid ${hasInst() ? "g2" : ""} sec" style="margin-top:0">
    ${hasInst() ? "" : "<!--"}<div class="card">
      <div class="sec-head"><h2>Who publishes the most</h2><p>Papers in this area</p></div>
      ${bars(top.map(([i, c]) => ({ label: esc(D.insts[i].name), value: c, href: `#/inst/${i}`,
        tip: `${esc(D.insts[i].name)}: ${c} papers here, ${pct(c / D.insts[i].n, 0)} of its ICLR papers` })))}
    </div>${hasInst() ? "" : "-->"}
    <div class="card">
      <div class="sec-head"><h2>Papers</h2><a href="#/topics?q=${encodeURIComponent(topicName(t))}">Semantic search →</a></div>
      <ul class="papers">${ps.slice().sort((a, b) => ({ O: 0, S: 1, P: 2 }[a.v] - { O: 0, S: 1, P: 2 }[b.v])).slice(0, 60).map((p) => paperItem(p)).join("")}</ul>
      ${ps.length > 60 ? `<p class="muted" style="font-size:13px">Showing 60 of ${fmt(ps.length)}.</p>` : ""}
    </div>
  </section>`;
}

/* ---------- topic search ---------- */
let EMB = null, extractor = null, modelP = null;
async function loadEmb() {
  if (!EMB) EMB = new Int8Array(await (await fetch("data/emb.bin")).arrayBuffer());
  return EMB;
}
function loadModel(onProgress) {
  if (!modelP) modelP = (async () => {
    const { pipeline } = await import(TRANSFORMERS);
    extractor = await pipeline("feature-extraction", MODEL, { dtype: "q8", progress_callback: onProgress });
    return extractor;
  })().catch((e) => { modelP = null; throw e; });
  return modelP;
}
async function embedQuery(text) {
  const words = text.trim().split(/\s+/).length;
  const out = await extractor(words < 25 ? QUERY_PREFIX + text : text, { pooling: "cls", normalize: true });
  return out.data;
}
function semanticRank(q) {
  const dim = D.meta.dim, n = D.papers.length, s = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let acc = 0; const o = i * dim;
    for (let j = 0; j < dim; j++) acc += EMB[o + j] * q[j];
    s[i] = acc / D.meta.emb_scale;
  }
  return s;
}
const STOP = new Set("the a an of for and in on to with via from by is are we our using learning model models based towards toward".split(" "));
function keywordRank(text) {
  const toks = text.toLowerCase().match(/[a-z0-9]+/g)?.filter((w) => w.length > 2 && !STOP.has(w)) || [];
  return Float32Array.from(D.papers, (p) => {
    const t = p.t.toLowerCase(), tn = topicName(p.tp).toLowerCase();
    return toks.reduce((a, w) => a + (t.includes(w) ? 1 : 0) + (tn.includes(w) ? 0.5 : 0), 0) / Math.max(toks.length, 1);
  });
}

const TS = { k: 100, type: "all" };
function viewTopics(q) {
  const text = q.get("q") || "";
  if (q.get("k")) TS.k = +q.get("k");
  const m = D.meta;
  $app.innerHTML = `
  <section class="hero" style="padding-bottom:18px">
    <h1>Who publishes on your topic?</h1>
    <p class="lede">Type a topic or paste a title and abstract. We find the ICLR 2027 papers closest in meaning, then count which institutions wrote them.</p>
  </section>
  <form class="card" id="tform">
    <textarea id="tq" placeholder="e.g. reinforcement learning for LLM reasoning — or paste your title and abstract">${esc(text)}</textarea>
    <div class="controls" style="margin:12px 0 0">
      <button class="btn" type="submit">Search</button>
      <div class="seg" id="tk">${[50, 100, 200].map((k) => `<button type="button" data-k="${k}" class="${TS.k === k ? "on" : ""}">${k}</button>`).join("")}</div>
      <span class="muted" style="font-size:13px">closest papers</span>
      <div class="seg" id="tt" style="margin-left:auto">${[["all", "All"], ["aca", "Academia"], ["ind", "Industry"]].map(([v, l]) => `<button type="button" data-v="${v}" class="${TS.type === v ? "on" : ""}">${l}</button>`).join("")}</div>
    </div>
    <div class="chips" style="margin-top:12px">${EXAMPLES.map((e) => `<button type="button" class="chip" data-ex="${esc(e)}">${esc(e)}</button>`).join("")}</div>
    <p class="status" id="tstatus"></p><div class="progress" id="tprog" hidden><div></div></div>
  </form>
  <section class="grid g2 sec" id="tres"></section>
  <section class="card sec">
    <div class="sec-head"><h2>Browse by research area</h2><p>${m.topics.length} areas</p></div>
    <div>${m.topics.map((t, i) => ({ ...t, i })).sort((a, b) => b.n - a.n).map((t) => `<a class="pill" href="#/topic/${t.i}">${esc(t.name)} <span class="num">${fmt(t.n)}</span></a>`).join("")}</div>
  </section>`;
  const tq = document.getElementById("tq");
  const go = (t) => { location.hash = `#/topics?q=${encodeURIComponent(t)}&k=${TS.k}`; };
  document.getElementById("tform").onsubmit = (e) => { e.preventDefault(); if (tq.value.trim()) go(tq.value.trim()); };
  tq.onkeydown = (e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); if (tq.value.trim()) go(tq.value.trim()); } };
  document.querySelectorAll("[data-ex]").forEach((b) => b.onclick = () => go(b.dataset.ex));
  document.querySelectorAll("#tk button").forEach((b) => b.onclick = () => { TS.k = +b.dataset.k; if (text) go(text); else { document.querySelectorAll("#tk button").forEach((x) => x.classList.toggle("on", x === b)); } });
  document.querySelectorAll("#tt button").forEach((b) => b.onclick = () => {
    TS.type = b.dataset.v; document.querySelectorAll("#tt button").forEach((x) => x.classList.toggle("on", x === b)); if (last) showResults(...last);
  });
  if (text) runSearch(text);
  else warmModel();
}
let last = null;
function setStatus(msg, frac) {
  const st = document.getElementById("tstatus"), pr = document.getElementById("tprog");
  if (!st) return;
  st.innerHTML = msg;
  if (frac == null) pr.hidden = true; else { pr.hidden = false; pr.firstElementChild.style.width = (100 * frac) + "%"; }
}
const progressCb = (p) => { if (p.status === "progress" && p.file?.endsWith(".onnx")) setStatus(`Downloading the search model (one time, ≈33 MB)… ${Math.round(p.progress)}%`, p.progress / 100); };
function warmModel() { loadModel(progressCb).then(() => setStatus("")).catch(() => {}); }

async function runSearch(text) {
  const token = (runSearch.t = (runSearch.t || 0) + 1);
  if (!extractor) {
    showResults(text, keywordRank(text), true);
    setStatus("Showing keyword matches while the semantic model loads…", 0);
  }
  try {
    await Promise.all([loadModel(progressCb), loadEmb()]);
    if (token !== runSearch.t) return;
    setStatus("Embedding your query…");
    const qv = await embedQuery(text);
    if (token !== runSearch.t) return;
    showResults(text, semanticRank(qv), false);
    setStatus("");
  } catch (e) {
    console.error(e);
    setStatus("The semantic model could not load in this browser, so these are keyword matches.");
  }
}

function showResults(text, scores, keyword) {
  last = [text, scores, keyword];
  const el = document.getElementById("tres");
  if (!el) return;
  const idx = Array.from(scores.keys()).filter((i) => scores[i] > 0 || !keyword).sort((a, b) => scores[b] - scores[a]).slice(0, TS.k);
  const cnt = new Map();
  for (const pi of idx) for (const i of D.papers[pi].i) {
    const it = D.insts[i];
    if (TS.type === "all" || (TS.type === "ind") === it.ind) cnt.set(i, (cnt.get(i) || 0) + 1);
  }
  const top = [...cnt].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 20);
  const shown = 40;
  const tcount = new Map();
  for (const pi of idx) tcount.set(D.papers[pi].tp, (tcount.get(D.papers[pi].tp) || 0) + 1);
  const left = hasInst() ? null : `
    <div class="card">
      <div class="sec-head"><h2>Research areas</h2><p>Among the ${idx.length} closest papers</p></div>
      ${bars([...tcount].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([t, c]) => ({ label: esc(topicName(t)), value: c, href: `#/topic/${t}`, display: `${c}`,
        tip: `${esc(topicName(t))}: ${c} of the ${idx.length} closest papers` })))}
      <p class="muted" style="font-size:13px;margin-top:14px">${PENDING}</p>
    </div>`;
  el.innerHTML = idx.length ? (left || `
    <div class="card">
      <div class="sec-head"><h2>Who publishes on this</h2><p>Among the ${idx.length} closest papers${keyword ? " (keyword)" : ""}</p></div>
      ${bars(top.map(([i, c]) => ({ label: `${esc(D.insts[i].name)}`, value: c, href: `#/inst/${i}`, display: `${c}`,
        tip: `${esc(D.insts[i].name)}: ${c} of the ${idx.length} closest papers<br>${D.insts[i].n} ICLR 2027 papers in total` })))}
    </div>`) + `
    <div class="card">
      <div class="sec-head"><h2>Closest papers</h2><p>${keyword ? "Keyword match" : "By meaning"}</p></div>
      <ul class="papers">${idx.slice(0, shown).map((pi) => paperItem(D.papers[pi], keyword ? "" : `<span class="sim">${scores[pi].toFixed(2)}</span>`)).join("")}</ul>
      ${idx.length > shown ? `<p class="muted" style="font-size:13px">Showing ${shown} of ${idx.length}; ${hasInst() ? "institution" : "area"} counts use all ${idx.length}.</p>` : ""}
    </div>` : `<div class="card muted">No keyword matches yet; the semantic model is still loading.</div>`;
}

/* ---------- boot ---------- */
(async () => {
  try {
    const [meta, insts, papers] = await Promise.all(["meta", "institutions", "papers"].map((f) => fetch(`data/${f}.json`).then((r) => r.json())));
    Object.assign(D, { meta, insts, papers });
    document.getElementById("snap").textContent = `data snapshot ${meta.snapshot}`;
    route();
  } catch (e) {
    console.error(e);
    $app.innerHTML = `<p class="loading">Could not load the data. Please reload.</p>`;
  }
})();
