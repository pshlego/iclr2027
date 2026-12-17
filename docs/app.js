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
    <div class="pm">${vb}<a href="#/topic/${p.tp}">${esc(topicName(p.tp))}</a>${names ? " · " + names + more : ""}</div></li>`;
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

function viewHome() {
  if (!hasInst()) return viewHomeNoAuthors();
  const m = D.meta;
  const k = m.kinds, known = (k.academia || 0) + (k.collab || 0) + (k.industry || 0);
  const seg = [["Academia only", k.academia || 0, "var(--series-1)"], ["Academia + industry", k.collab || 0, "var(--series-3)"], ["Industry only", k.industry || 0, "var(--series-2)"]];
  const topTopics = m.topics.map((t, i) => ({ ...t, i })).sort((x, y) => y.n - x.n).slice(0, 14);
  const oral = (m.venues.O || 0), spot = (m.venues.S || 0);
  $app.innerHTML = `
  <section class="hero">
    <p class="eyebrow">ICLR 2027 · ${fmt(m.n_papers)} accepted papers · ${fmt(m.n_inst)} institutions</p>
    <h1>What does each top lab<br>actually work on at ICLR 2027?</h1>
    <p class="lede">Each lab's <b>signature area</b>: the research area it publishes on more than ICLR as a whole. Search your paper's title or abstract to see which universities and companies publish the most on your topic.</p>
  </section>

  <section class="card sec" style="margin-top:0">
    <div class="sec-head"><h2>Top institutions → signature area</h2><p>Ranked by accepted papers</p></div>
    <div class="sig">${m.headline.map((h) => {
      const it = D.insts[h.i];
      const tc = (it.tp.find(([t]) => t === h.sig) || [0, 0])[1];
      return `<a href="#/inst/${h.i}" data-tip="${esc(`${it.name}: ${tc} of ${it.n} papers (${pct(tc / it.n)}) in ${topicName(h.sig)}, vs ${pct(m.topics[h.sig].n / m.n_papers)} across ICLR`)}">
        <span class="rk num">${it.r}</span><span class="nm">${esc(it.name)}<small class="num">${it.n} papers</small></span>
        <span class="ar">→ <b>${esc(topicName(h.sig))}</b></span></a>`;
    }).join("")}</div>
  </section>

  <section class="grid g4 stats">
    <div class="card stat"><div class="v num">${fmt(m.n_papers)}</div><div class="l">accepted papers so far</div></div>
    <div class="card stat"><div class="v num">${fmt(oral + spot)}</div><div class="l">orals &amp; spotlights (${fmt(oral)} + ${fmt(spot)})</div></div>
    <div class="card stat"><div class="v num">${fmt(m.n_inst)}</div><div class="l">institutions with ≥1 paper</div></div>
    <div class="card stat"><div class="v num">${pct(((k.collab || 0) + (k.industry || 0)) / Math.max(known, 1), 0)}</div><div class="l">papers with an industry author</div></div>
  </section>

  <section class="card sec">
    <div class="sec-head"><h2>Academia vs industry</h2><p>Share of papers by author affiliation</p></div>
    <div class="stack" role="img" aria-label="${seg.map(([l, v]) => `${l} ${pct(v / known)}`).join(", ")}">
      ${seg.map(([l, v, c]) => `<span style="flex:${v};background:${c}" data-tip="${esc(`${l}: ${fmt(v)} papers (${pct(v / known)})`)}"></span>`).join("")}
    </div>
    <div class="legend">${seg.map(([l, v, c]) => `<span><i style="background:${c}"></i>${l} <b class="num">${pct(v / known)}</b></span>`).join("")}</div>
  </section>

  <section class="grid g2 sec">
    <div class="card">
      <div class="sec-head"><h2>Research areas</h2><a href="#/topics">All areas →</a></div>
      ${bars(topTopics.map((t) => ({ label: esc(t.name), value: t.n, href: `#/topic/${t.i}`, display: fmt(t.n),
        tip: `${esc(t.name)}: ${fmt(t.n)} papers (${pct(t.n / m.n_papers)})` })))}
    </div>
    <div class="card">
      <div class="sec-head"><h2>Countries</h2><p>Papers with ≥1 author there</p></div>
      ${bars(m.countries.slice(0, 14).map(([cc, n]) => ({ label: `${flag(cc)}${esc(regionName(cc))}`, value: n, display: fmt(n),
        tip: `${esc(regionName(cc))}: ${fmt(n)} papers (${pct(n / m.n_papers)})` })))}
    </div>
  </section>

  <section class="grid g2 sec">
    <a class="card" href="#/institutions" style="color:inherit;text-decoration:none">
      <h2>Find your institution</h2>
      <p class="muted">Rank, paper count and research-area mix for every university, lab and company at ICLR 2027.</p>
      <p class="quick">e.g. ${QUICK.join(" · ")} &nbsp;<b style="color:var(--link)">Search institutions →</b></p>
    </a>
    <a class="card" href="#/topics" style="color:inherit;text-decoration:none">
      <h2>Search by topic or paper</h2>
      <p class="muted">Type a topic or paste your abstract. See which universities and companies published the most papers like it.</p>
      <p class="quick"><b style="color:var(--link)">Search topics →</b></p>
    </a>
  </section>`;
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
    <div class="card stat"><div class="v num">${it.o} / ${it.s}</div><div class="l">orals / spotlights</div></div>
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
