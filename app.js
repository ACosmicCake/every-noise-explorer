"use strict";
(() => {
const DATA = window.EVERY_NOISE, G = DATA.genres, N = G.length;
const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids.filter(k => k != null));
  return e;
};
const SVG = "http://www.w3.org/2000/svg";
const sv = (tag, at, text) => { const e = document.createElementNS(SVG, tag); for (const n in at) e.setAttribute(n, at[n]); if (text != null) e.textContent = text; return e; };
const ic = n => { const s = sv("svg", { class: "ic", "aria-hidden": "true" }); s.append(sv("use", { href: "#i-" + n })); return s; };
const UNTAGGED = "Untagged";
const DIMS = [
  { k: "electric", name: "Electric", lo: "Organic", hi: "Electric" },
  { k: "bouncy", name: "Bouncy", lo: "Dense, atmospheric", hi: "Spiky, bouncy" },
  { k: "energy", name: "Energy", lo: "Calm", hi: "Energetic" },
  { k: "dynamics", name: "Dynamic variation", lo: "Steady", hi: "Varied" },
  { k: "instrumental", name: "Instrumental", lo: "Vocal", hi: "Instrumental" },
  { k: "popularity", name: "Popularity", lo: "Obscure", hi: "Popular" },
];
const DIM = Object.fromEntries(DIMS.map(d => [d.k, d]));
const SOUND = DIMS.slice(0, 5).map(d => d.k);
const RAMP = ["#9dc8f7", "#84b9f3", "#6aabf1", "#519ced", "#338ced", "#257de0", "#2370cd", "#1b64be", "#1757ac", "#0f4a96", "#0e3d7e"];

// ---------- prep ----------
const stats = {};
for (const { k } of DIMS) {
  const s = G.map(g => g[k]).sort((a, b) => a - b);
  const mean = s.reduce((a, b) => a + b, 0) / N;
  stats[k] = {
    sd: Math.sqrt(s.reduce((a, b) => a + (b - mean) ** 2, 0) / N),
    p2: s[Math.floor(N * .02)], p98: s[Math.floor(N * .98)],
  };
}
const bySlug = new Map();
G.forEach((g, i) => {
  g.i = i;
  g.fam = new Set(g.families.length ? g.families : [UNTAGGED]);
  g.reg = new Set(g.regions.length ? g.regions : [UNTAGGED]);
  g.text = g.genre.toLowerCase();
  g.text2 = (g.genre + " " + g.artist + " " + g.track).toLowerCase();
  bySlug.set(g.slug, g);
});

// ---------- state ----------
const S = {
  q: "", qArtist: false, fam: new Set(), reg: new Set(), famX: new Set(), regX: new Set(), range: {},
  ax: "bouncy", ay: "electric", ac: "original", fade: true, view: "map", sel: null,
  sort: "popularity", dir: -1, mode: "explore", artist: null, rymGenre: null, rg: null, pg: null, // rg: the open genre, when it is one only RYM has (its slug); pg: the open page that is no genre: { k: "who" | "album" | "in", id, by, color }
};
let match = new Uint8Array(N).fill(1), results = G.slice();

// ---------- search: space = AND, | = OR, - excludes, "quotes" = whole word ----------
function parseQuery(q) {
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return q.toLowerCase().split("|").map(part => {
    const terms = [];
    for (const m of part.matchAll(/(-?)(?:"([^"]+)"|(\S+))/g)) {
      const body = m[2] ?? m[3].replace(/"/g, "");
      if (!body || body === "-") continue;
      const re = m[2] != null ? new RegExp(`(?<![\\p{L}\\p{N}])${esc(body)}(?![\\p{L}\\p{N}])`, "u") : null;
      terms.push({ not: m[1] === "-", test: t => re ? re.test(t) : t.includes(body) });
    }
    return terms;
  }).filter(t => t.length);
}
const any = (set, want) => { for (const w of want) if (set.has(w)) return true; return false; };
const passes = (set, inc, exc) => (!inc.size || any(set, inc)) && !(exc.size && any(set, exc));

// ---------- score limits, set by the map rectangle and by "Show only genres like this"
const PARAMS = [...DIMS.slice(0, 5), { k: "rank", name: "Popularity rank" }];
const num = v => Math.round(v).toLocaleString("en");

function applyFilters() {
  pools = {}; rymTests = {};
  if (isWeird()) return applyWeird();
  if (isUnder()) return applyUnder();
  if (isWorld()) return applyWorld();
  const groups = parseQuery(S.q), ranges = Object.entries(S.range);
  const famC = new Map(), regC = new Map(), bump = (m, set) => { for (const t of set) m.set(t, (m.get(t) || 0) + 1); };
  results = [];
  for (const g of G) {
    const t = S.qArtist ? g.text2 : g.text;
    match[g.i] = 0;
    if (S.artist && S.artist.set && !S.artist.set.has(g.i)) continue;
    if (groups.length && !groups.some(gr => gr.every(x => x.test(t) !== x.not))) continue;
    if (ranges.some(([key, [a, b]]) => g[key] < a || g[key] > b)) continue;
    const f = passes(g.fam, S.fam, S.famX), r = passes(g.reg, S.reg, S.regX);
    if (r) bump(famC, g.fam); if (f) bump(regC, g.reg); // a list's counts ignore its own picks
    if (!f || !r) continue;
    match[g.i] = 1; results.push(g);
  }
  sortResults();
  updateFacet(famUI, famC, S.fam, S.famX, "famSum"); updateFacet(regUI, regC, S.reg, S.regX, "regSum");
  renderChips();
  pickExtras(groups);
  const n = results.length + extras.length, all = N + extraAll.length;
  $("count").textContent = n === all ? `${num(all)} genres` : `${num(n)} of ${num(all)} genres`;
  afterFilter();
}
function afterFilter() {
  $("empty").hidden = results.length > 0 || isExplore() && extras.length > 0;
  for (const id of ["export", "dig", "uDig", "gDig"]) $(id).disabled = !results.length;
  if (S.view === "list") renderList(true);
  if (S.view === "time") renderTimeline();
  if (S.view === "place") renderOrigins();
  hazeDirty = chromeDirty = true; draw(); saveHash();
}
let filterRaf = 0;
const queueFilters = () => { cancelAnimationFrame(filterRaf); haltAnim(); filterRaf = requestAnimationFrame(applyFilters); };

function sortResults() {
  const k = S.sort, d = S.dir;
  const val = k === "genre" ? g => g.genre : k === "kind" ? g => g.kind || "" : k === "families" || k === "regions" || k === "places" ? g => (g[k] || []).join(", ") || "￿" : null;
  results.sort((a, b) => (val ? val(a).localeCompare(val(b)) : (a[k] ?? -1) - (b[k] ?? -1)) * d || a.rank - b.rank);
}

// ---------- facets: first click includes, second leaves out, third clears
function buildFacet(host, key, names) {
  const ui = new Map(), totals = new Map(), no = key + "X";
  G.forEach(g => { for (const t of g[key]) totals.set(t, (totals.get(t) || 0) + 1); });
  for (const n of [...names].sort((a, b) => totals.get(b) - totals.get(a)).concat(UNTAGGED)) {
    if (!totals.get(n)) continue;
    const b = el("b"), row = el("button", { className: "tri" }, el("i"), el("span", { textContent: n }), b);
    row.onclick = () => {
      if (S[key].has(n)) { S[key].delete(n); S[no].add(n); } else if (S[no].has(n)) S[no].delete(n); else S[key].add(n);
      applyFilters();
    };
    host.append(row);
    ui.set(n, { b, row });
  }
  return ui;
}
function updateFacet(ui, counts, inc, exc, sum) {
  for (const [n, { b, row }] of ui) {
    const c = counts.get(n) || 0, st = inc.has(n) ? "in" : exc.has(n) ? "out" : "";
    b.textContent = c.toLocaleString("en"); row.dataset.s = st;
    row.setAttribute("aria-label", `${n}, ${c} genres${st === "in" ? ", included" : st === "out" ? ", left out" : ""}`);
    row.classList.toggle("zero", !c && !st);
  }
  $(sum).textContent = [inc.size ? [...inc].join(" or ") : "", exc.size ? "not " + [...exc].join(", ") : ""].filter(Boolean).join(", ") || "any";
}
const famUI = buildFacet($("families"), "fam", DATA.families);
const regUI = buildFacet($("regions"), "reg", DATA.regions);
$("regionSearch").addEventListener("input", e => {
  const t = e.target.value.toLowerCase();
  for (const [n, { row }] of regUI) row.hidden = !n.toLowerCase().includes(t);
});

// ---------- chips
function renderChips() {
  const chips = [], add = (txt, off) => {
    const b = el("button", { ariaLabel: "Remove filter " + txt }, txt, ic("x"));
    b.addEventListener("click", () => { off(); applyFilters(); });
    chips.push(b);
  };
  const rep = isWeird() ? WD.rep : isUnder() ? UD.rep : isWorld() ? GD.rep : [];
  for (const s of rep) add(`Not like ${bySlug.get(s).genre}`, () => rep.delete(s));
  if (S.q.trim()) add(`Search: ${S.q.trim()}`, () => { S.q = $("qf").value = ""; });
  if (isExplore()) {
    if (S.artist) add(`Artist: ${S.artist.n}`, () => { S.artist = null; });
    for (const p of PARAMS) if (S.range[p.k]) { const [a, b] = S.range[p.k]; add(`${p.name} ${num(a)} to ${num(b)}`, () => delete S.range[p.k]); }
    const nm = (x, what) => x === UNTAGGED ? `no ${what}` : x;
    for (const [key, what] of [["fam", "family"], ["reg", "region"]]) {
      for (const f of S[key]) add(nm(f, what), () => S[key].delete(f));
      for (const f of S[key + "X"]) add("Not " + nm(f, what), () => S[key + "X"].delete(f));
    }
  }
  $("chips").replaceChildren(...chips);
  $("clear").hidden = !isExplore() || !chips.length; $("fCount").hidden = !chips.length; $("fCount").textContent = chips.length;
}
function clearAll() {
  if (isWeird()) return $("wReset").click();
  if (isUnder()) return $("uReset").click();
  if (isWorld()) return $("gReset").click();
  S.q = $("qf").value = ""; for (const s of ["fam", "reg", "famX", "regX"]) S[s].clear(); S.range = {}; S.artist = null;
  applyFilters();
}
$("clear").onclick = $("clear2").onclick = clearAll;

// ---------- colour ----------
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const css3 = c => `rgb(${c.map(Math.round)})`;
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const lum = c => c.map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((a, v, i) => a + v * [.2126, .7152, .0722][i], 0);
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
let cssCache = null;
function getCSS() {
  if (cssCache) return cssCache;
  const s = getComputedStyle(document.documentElement), v = n => s.getPropertyValue(n).trim();
  return cssCache = { dark: s.colorScheme.includes("dark"), ink: v("--ink"), ink2: v("--ink2"), grid: v("--grid"), base: v("--base"), rest: v("--rest"), panel: v("--panel0"), accent: accentNow };
}
// Original colours were chosen for white paper: nudge lightness until they clear the contrast wanted on this ground.
function readable(hex, min = 3) {
  const css = getCSS(), bg = rgb(css.base), to = css.dark ? [255, 255, 255] : [0, 0, 0]; let c = rgb(hex);
  for (let i = 0; i < 40 && contrast(c, bg) < min; i++) c = mix(c, to, .06);
  return c;
}
let colors = [], labelCol = [], accentNow = "rgb(255,122,92)", accentKey = "";
const IDLE = ["#1b1420", "#f4f0f7"]; // nothing in hand: ink
// The page is neutral; the panel wears the colour of the thing opened, the player that of the thing playing.
function setAccent() {
  const css = getCSS(), idle = { color: IDLE[+css.dark] }, open = (S.pg ? S.pg.color && S.pg : isRym() || S.rg ? rymTint : S.sel) || null; // RYM: the colour of Every Noise's genre of the same name
  const rym = rymBar() && window.RYMMode && RYMMode.now(), on = rym ? rym.color && { color: rym.color } : playing;
  const [c, m] = [open || on || idle, on || open || idle].map(g => g === idle ? rgb(g.color) : readable(g.color, 4.5)), key = css3(c), bar = css3(m);
  if (key + bar === accentKey) return;
  accentKey = key + bar; accentNow = key; css.accent = bar; // drawn: the player's line
  const st = document.documentElement.style, text = c => contrast(c, [255, 255, 255]) >= contrast(c, [20, 12, 22]) ? "#ffffff" : "#140c16";
  for (const [k, v] of [["--accent", key], ["--on", text(c)], ["--maccent", bar], ["--mon", text(m)]]) st.setProperty(k, v);
}
const rampFor = dark => dark ? RAMP.slice().reverse() : RAMP;
function recolor() {
  const { dark, ink } = getCSS(), ac = isWeird() ? "original" : S.ac, inkC = rgb(ink);
  if (ac === "original") {
    const c3 = G.map(g => readable(g.color)); colors = c3.map(css3);
    labelCol = c3.map(c => css3(mix(inkC, c, .42)));
  } else {
    const { p2, p98 } = stats[S.ac], ramp = rampFor(dark);
    colors = G.map(g => css3(rgb(ramp[Math.max(0, Math.min(ramp.length - 1, Math.floor((g[S.ac] - p2) / (p98 - p2) * ramp.length)))])));
    labelCol = colors.map(() => ink);
  }
  rgbOf = colors.map(c => c.match(/\d+/g).map(Number)); hazeDirty = true;
  const L = $("legend");
  if (ac === "original") {
    L.replaceChildren(...[["#e24632", "Red: more energy"], ["#3f9b1f", "Green: more varied"], ["#3467e6", "Blue: more instrumental"]]
      .map(([c, t]) => { const i = el("i"); i.style.background = css3(readable(c)); return el("span", {}, i, t); }), ...(isExplore() && extraAll.length ? [el("span", { title: "Genres only RateYourMusic has: albums, no songs" }, el("i", { className: "ring" }), "Albums only")] : []));
  } else {
    const { p2, p98 } = stats[S.ac], i = el("i", { className: "ramp" });
    i.style.background = `linear-gradient(90deg, ${rampFor(dark).join(",")})`;
    L.replaceChildren(el("span", {}, `${DIM[S.ac].lo} (${Math.round(p2)} or less)`, i, `${DIM[S.ac].hi} (${Math.round(p98)} or more)`));
  }
}

// ---------- fingerprint: five petals, one per sound score ----------
function petalPath(len, w) { return `M0 0C${-w} ${-len * .35} ${-w} ${-len * .95} 0 ${-len}C${w} ${-len * .95} ${w} ${-len * .35} 0 0Z`; }
function petals(svg, vals, col, R = 48) {
  svg.replaceChildren(...vals.map((v, i) => {
    const len = R * (.2 + .8 * v / 100);
    const p = sv("path", { d: petalPath(len, R * .2 + len * .16), transform: `rotate(${i * 72})`, "fill-opacity": .78 });
    p.style.fill = Array.isArray(col) ? col[i] : col; return p;
  }));
  return svg;
}
const glyph = (g, col) => petals(sv("svg", { viewBox: "-50 -50 100 100", class: "petal", "aria-hidden": "true" }), SOUND.map(d => g[d]), col);
function bigPrint(g) {
  const s = sv("svg", { viewBox: "0 0 320 252", class: "print", role: "img", "aria-label": SOUND.map(d => `${DIM[d].name} ${Math.round(g[d])}`).join(", ") + ", out of 100" });
  const c = sv("g", { transform: "translate(160 132)" });
  for (const f of [.5, 1]) { const r = sv("circle", { r: 82 * (.2 + .8 * f), fill: "none", "stroke-width": 1 }); r.style.stroke = "var(--rest)"; c.append(r); }
  const pg = sv("g"); petals(pg, SOUND.map(d => g[d]), "var(--accent)", 82); c.append(pg); s.append(c);
  // name and value beside each petal's tip
  [[160, 16, "middle", 0], [252, 92, "start", 1], [226, 214, "start", 2], [94, 214, "end", 3], [68, 92, "end", 4]].forEach(([x, y, a, i]) => {
    const name = { dynamics: "Varied", instrumental: "Instrum." }[SOUND[i]] || DIM[SOUND[i]].name;
    if (!i) { const t = sv("text", { x, y, "text-anchor": a }); t.append(sv("tspan", {}, name + " "), sv("tspan", { class: "v" }, Math.round(g[SOUND[i]]))); s.append(t); return; }
    s.append(sv("text", { x, y, "text-anchor": a }, name), sv("text", { x, y: y + 18, "text-anchor": a, class: "v" }, Math.round(g[SOUND[i]])));
  });
  return s;
}
const setIc = (id, n) => $(id).setAttribute("href", "#i-" + n);

// ---------- map ----------
const FONT = '"Inter Variable", Bahnschrift, "DIN Alternate", "Avenir Next", "Segoe UI", system-ui, sans-serif';
const cv = $("map"), ctx = cv.getContext("2d"), fx = $("fx"), fc = fx.getContext("2d");
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const still = () => calm.matches || document.hidden;
let W = 0, H = 0, pxr = 1, k = 1, tx = 0, ty = 0, hover = null, posX = new Float32Array(N), posY = new Float32Array(N);
const PAD = { l: 44, r: 90, t: 130, b: 150 };
let isWide = innerWidth > 900; addEventListener("resize", () => { isWide = innerWidth > 900; }); const wide = () => isWide; // asked for every dot, so kept
const filtersOpen = () => document.body.dataset.filters === "open";
const cardH = () => document.body.hasAttribute("data-yt") && !document.body.hasAttribute("data-ytfold") ? wide() ? 106 : 224 : document.body.hasAttribute("data-card") ? wide() ? 0 : 84 : 0; // how much taller the player is with Spotify's card in it
const PANEL = 400, edge = v => wide() ? 0 : parseFloat(getComputedStyle(document.documentElement).getPropertyValue(v)) || 0, TOP = () => wide() ? 72 : 60 + edge("--st"), BAR = () => (wide() ? 96 : 76 + edge("--sb")) + cardH(); // the page panel on the right, the top bar, the player
function padTarget() {
  const big = wide(), open = !$("detail").hidden;
  return { l: (big && filtersOpen() ? $("filters").offsetWidth : 0) + (big ? 56 : 34), r: big && open ? PANEL + 90 : big ? 100 : 60, t: TOP() + (big ? 52 + Math.max(46, $("tools").offsetHeight) : 94), b: BAR() + (big ? 56 + Math.max(34, $("legend").offsetHeight) : 76) }; // the buttons and the legend take two rows between two panels
}
// part of the window not covered by panels
function openArea() {
  const big = wide(), v = { l: 16, r: W - 76, t: TOP() + 70, b: H - BAR() - 16 };
  if (big && filtersOpen()) v.l += $("filters").offsetWidth;
  if (!$("detail").hidden) { if (big) v.r = W - PANEL - 60; else v.b = H - BAR() - (parseFloat(getComputedStyle($("detail")).maxHeight) || 0) - 10; } // the sheet at its tallest: it grows as its songs arrive
  return v;
}
const bx = x => PAD.l + x / 100 * (W - PAD.l - PAD.r), by = y => PAD.t + (1 - y / 100) * (H - PAD.t - PAD.b);
const sx = x => bx(x) * k + tx, sy = y => by(y) * k + ty;
const ux = px => ((px - tx) / k - PAD.l) / (W - PAD.l - PAD.r) * 100, uy = py => (1 - ((py - ty) / k - PAD.t) / (H - PAD.t - PAD.b)) * 100;
const radius = g => isWeird() ? (match[g.i] ? 4.5 : 1.5) * Math.min(2.2, Math.sqrt(k)) : Math.min(13, ((isUnder() || isWorld()) && match[g.i] ? 4 : 1.7 + Math.sqrt(g.size - 100) * .9) * Math.min(2.2, Math.sqrt(k)) * (wide() ? 1 : .8));
const widths = new Map();
function textW(g, f) {
  const key = g.i + "|" + f; let w = widths.get(key);
  if (w == null) { ctx.font = `400 ${f}px ${FONT}`; widths.set(key, w = ctx.measureText(g.genre).width); }
  return w;
}
function setPositions() { for (let i = 0; i < N; i++) { posX[i] = tX(i); posY[i] = tY(i); } hazeDirty = true; }
const ease = t => 1 - (1 - t) ** 3;
function tween(ms, step) { // returns a canceller
  let id = 0; const t0 = performance.now();
  (function f(now) { const t = Math.min(1, Math.max(0, (now - t0) / ms)); id = t < 1 ? requestAnimationFrame(f) : 0; step(ease(t), t >= 1); })(t0);
  return () => cancelAnimationFrame(id);
}
let anim = 0, stopAnim = () => {};
function haltAnim() { stopAnim(); anim = 0; }
function animateTo() {
  haltAnim();
  if (still()) { setPositions(); draw(); return; }
  const x0 = posX.slice(), y0 = posY.slice(); anim = 1;
  stopAnim = tween(700, (e, end) => {
    for (let i = 0; i < N; i++) { posX[i] = x0[i] + (tX(i) - x0[i]) * e; posY[i] = y0[i] + (tY(i) - y0[i]) * e; }
    if (end) anim = 0; if (end || performance.now() - hazeAt > 180) hazeDirty = true; paint();
  });
}
let stopPad = () => {};
function layout(animate) {
  stopPad();
  const a = { ...PAD }, b = padTarget();
  const go = e => { for (const n in b) PAD[n] = a[n] + (b[n] - a[n]) * e; if (e >= 1) hazeDirty = chromeDirty = true; paint(); }; // the haze stretches meanwhile
  if (!animate || still()) go(1); else stopPad = tween(320, go);
}
let raf = 0, hazeDirty = true, chromeDirty = true, chrome = [], rgbOf = [], hazePad = { ...PAD }, hazeAt = 0;
function draw() { if (S.view === "map") { cancelAnimationFrame(raf); raf = requestAnimationFrame(paint); } }

// a soft cloud of the results' own colours, drawn small and stretched
const hz = document.createElement("canvas"), hc = hz.getContext("2d"), puffs = new Map();
function puff(col) {
  const c = col.match(/\d+/g).map(v => Math.round(v / 51) * 51), key = c.join(); let p = puffs.get(key);
  if (!p) {
    p = document.createElement("canvas"); p.width = p.height = 48; const q = p.getContext("2d"), gr = q.createRadialGradient(24, 24, 0, 24, 24, 24);
    gr.addColorStop(0, `rgba(${key},1)`); gr.addColorStop(.4, `rgba(${key},.45)`); gr.addColorStop(1, `rgba(${key},0)`);
    q.fillStyle = gr; q.fillRect(0, 0, 48, 48); puffs.set(key, p);
  }
  return p;
}
function buildHaze() {
  hazeDirty = false; hazePad = { ...PAD }; hazeAt = performance.now();
  const s = Math.min(1, 240 / W), w = Math.ceil(W * s), h = Math.ceil(H * s); // a soft blur: a small canvas is enough
  if (hz.width !== w || hz.height !== h) { hz.width = w; hz.height = h; } else hc.clearRect(0, 0, w, h);
  const src = isRym() ? rymDots.map(o => o.g) : results; // RYM: a cloud of the RYM genres' places
  const n = Math.max(1, src.length), d = (n > 2000 ? 34 : n > 400 ? 46 : 60) * 240 / 420;
  const a = Math.min(.4, .035 + 2.6 / Math.sqrt(n)), cell = Math.max(3, d / 4), cells = new Map();
  // genres close together share one puff of their mixed colour, as thick as all of theirs: the same cloud from far fewer drawings
  for (const g of src) {
    const x = bx(posX[g.i]) * s, y = by(posY[g.i]) * s, key = Math.floor(x / cell) * 65536 + Math.floor(y / cell), c = rgbOf[g.i] || [128, 128, 128];
    const o = cells.get(key); if (o) { o[0] += x; o[1] += y; o[2] += c[0]; o[3] += c[1]; o[4] += c[2]; o[5]++; } else cells.set(key, [x, y, c[0], c[1], c[2], 1]);
  }
  for (const [x, y, r, gr, b, m] of cells.values()) {
    hc.globalAlpha = 1 - (1 - a) ** m;
    hc.drawImage(puff(`rgb(${Math.round(r / m)},${Math.round(gr / m)},${Math.round(b / m)})`), x / m - d / 2, y / m - d / 2, d, d);
  }
  hc.globalAlpha = 1;
}
function readChrome() {
  chromeDirty = false;
  chrome = [...["top", "filters", "detail", "dock", "rail", "legend", "count", "chips"].map($), ...$("tools").children].map(x => x.getBoundingClientRect()).filter(r => r.width && r.left < W && r.right > 0).map(r => [r.left - 6, r.top - 6, r.right + 6, r.bottom + 6]);
}
function paint() {
  if (!W || !H || S.view !== "map") return;
  const css = getCSS(), r = pxr;
  if (hazeDirty) buildHaze();
  if (chromeDirty) readChrome();
  ctx.setTransform(r, 0, 0, r, 0, 0); ctx.clearRect(0, 0, W, H);
  if ("fontStretch" in ctx) ctx.fontStretch = "semi-condensed";
  ctx.globalAlpha = (css.dark ? .62 : .42) * Math.max(.3, 1 - Math.log2(k) * .16); ctx.imageSmoothingQuality = "high";
  { // the haze was made for hazePad: stretch it to the padding now (they differ while the panels slide)
    const a = hazePad, fx = (W - PAD.l - PAD.r) / (W - a.l - a.r), fy = (H - PAD.t - PAD.b) / (H - a.t - a.b);
    ctx.drawImage(hz, (PAD.l - a.l * fx) * k + tx, (PAD.t - a.t * fy) * k + ty, W * fx * k, H * fy * k);
  }
  ctx.globalAlpha = 1;
  if (isWeird()) paintRings(css);
  const inView = [];
  const rym = isRym(); // RYM: Every Noise's genres faint, RYM's drawn over them
  if (rym || S.fade && results.length < N) {
    ctx.fillStyle = css.rest; ctx.beginPath();
    for (let i = N - 1; i >= 0; i--) if ((rym || !match[i]) && !(isWeird() && gone[i])) {
      const X = sx(posX[i]), Y = sy(posY[i]);
      if (X < -10 || Y < -10 || X > W + 10 || Y > H + 10) continue;
      const R = Math.max(1.1, radius(G[i]) * .5); ctx.moveTo(X + R, Y); ctx.arc(X, Y, R, 0, 7);
    }
    ctx.fill();
  }
  ctx.strokeStyle = css.base; ctx.lineWidth = 1.25;
  if (!rym) for (let i = N - 1; i >= 0; i--) if (match[i]) {
    const X = sx(posX[i]), Y = sy(posY[i]);
    if (X < -14 || Y < -14 || X > W + 14 || Y > H + 14) continue;
    const R = radius(G[i]);
    ctx.fillStyle = colors[i]; ctx.beginPath(); ctx.arc(X, Y, R, 0, 7); ctx.fill();
    if (R > 3) ctx.stroke();
    inView.push(i);
  }
  if (!rym && isExplore()) paintDots(css); // the genres only RYM has: rings among the dots
  paintLabels(css, inView);
  if (rym) paintRym(css);
  paintWords(css);
  paintFx();
}
function paintLabels(css, inView) { // most popular (or weirdest) first, skipping collisions
  const { put, clash } = boxes(), placed = [];
  const order = [];
  for (let n = inView.length - 1; n >= 0; n--) if (G[inView[n]] !== S.sel && !kinSet.has(G[inView[n]])) order.push(inView[n]);
  if (!isExplore()) { const key = isWeird() ? "score" : isUnder() ? "uscore" : "popularity"; order.sort((a, b) => G[b][key] - G[a][key]); }
  order.unshift(...kin.filter(g => match[g.i]).map(g => g.i));
  const cap = Math.max(24, W * H / 9000);
  if (S.rg) { const o = rymDots.find(o => o.r.slug === S.rg); if (o && o.X === o.X) { ctx.font = `600 15px ${FONT}`; put([o.X - 14, o.Y - 14, o.X + ctx.measureText(o.r.name).width + 24, o.Y + 14]); } }
  chrome.forEach(put); axisBoxes().forEach(put); // no name over the axes' words
  if (S.sel) { // room for the selected name
    const X = sx(posX[S.sel.i]), Y = sy(posY[S.sel.i]), w = textW(S.sel, 15) + 56; put([X - 14, Y - 18, X + w, Y + 18]);
  }
  for (const i of order) {
    if (placed.length > cap) break;
    const g = G[i], f = !isExplore() ? 13 : Math.min(19, Math.round(12 + (g.size - 100) / 8)), R = radius(g), w = textW(g, f), X = sx(posX[i]), Y = sy(posY[i]);
    if (X < 0 || Y < 0 || X > W || Y > H) continue;
    const left = X + R + 5 + w > W - 6, x0 = left ? X - R - 5 - w : X + R + 5;
    const b = [x0 - 6, Y - f * .62 - 2, x0 + w + 6, Y + f * .62 + 2];
    if (clash(b)) continue;
    put(b); placed.push([g, x0, Y, f]);
  }
  if (isExplore()) paintNames(css, rymDots.filter(o => o.X === o.X), { put, clash }, cap / 3);
  ctx.textBaseline = "middle"; ctx.textAlign = "left"; ctx.lineJoin = "round";
  for (const [g, x0, Y, f] of placed.reverse()) {
    ctx.font = `400 ${f}px ${FONT}`;
    ctx.globalAlpha = .8; ctx.strokeStyle = css.base; ctx.lineWidth = 3.5; ctx.strokeText(g.genre, x0, Y); ctx.globalAlpha = 1;
    ctx.fillStyle = labelCol[g.i]; ctx.fillText(g.genre, x0, Y);
  }
}
function word(t, x, y, rot, css) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.font = `600 15px ${FONT}`; ctx.lineJoin = "round";
  ctx.strokeStyle = css.base; ctx.lineWidth = 5; ctx.strokeText(t, 0, 0); ctx.fillStyle = css.ink2; ctx.fillText(t, 0, 0); ctx.restore();
}
// the axes: four words at the edges. Each is [text, x, y, turned]; the right one hides beside a wide genre panel, and on
// narrow screens it sits left of the zoom buttons rather than under them
function axisWords() {
  const A = isWeird() ? DIM.bouncy : DIM[S.ax], B = isWeird() ? DIM.electric : DIM[S.ay], mx = (PAD.l + W - PAD.r) / 2, my = (PAD.t + H - PAD.b) / 2;
  const out = [[B.hi + " ↑", mx, PAD.t - 24, false], [B.lo + " ↓", mx, H - PAD.b + 18, false], ["↑ " + A.lo, PAD.l - 24, my, true]];
  if (!(wide() && !$("detail").hidden && PAD.r < 460)) { const r = $("rail").getBoundingClientRect(), x = Math.min(W - PAD.r + 24, r.width ? r.left - 14 : W - 14); out.push(["↑ " + A.hi, x, my, true]); }
  if (isWeird() && results.length) out.push(["Normal", sx(50), sy(50), false]); // the middle of the target, over its dots
  return out;
}
function axisBoxes() {
  ctx.font = `600 15px ${FONT}`;
  return axisWords().map(([t, x, y, turned]) => { const w = ctx.measureText(t).width / 2 + 8, h = 13; return turned ? [x - h, y - w, x + h, y + w] : [x - w, y - h, x + w, y + h]; });
}
function paintWords(css) { for (const [t, x, y, turned] of axisWords()) word(t, x, y, turned ? (x < W / 2 ? -Math.PI / 2 : Math.PI / 2) : 0, css); }
function paintRings(css) {
  const X = sx(50), Y = sy(50), rx = sx(100) - sx(50), ry = sy(50) - sy(100);
  const ring = (f, col, dash, w) => { ctx.beginPath(); ctx.setLineDash(dash); ctx.strokeStyle = col; ctx.lineWidth = w; ctx.ellipse(X, Y, rx * f, ry * f, 0, 0, 7); ctx.stroke(); ctx.setLineDash([]); };
  for (const f of [.25, .5, .75, 1]) ring(f, css.grid, [], 1);
  if (WD.ring) ring(WD.ring / 50, accentNow, [2, 7], 2);
}

// ---- moving layer: lines to the nearest genres, the sound ring, the names in hand
function tag(g, X, Y, R, name = g.genre) {
  fc.font = `600 15px ${FONT}`; const w = fc.measureText(name).width + 24, x0 = X + R + 5 + w > areaNow.r + (wide() ? 60 : 6) ? X - R - 5 - w : X + R + 5; // on top of the map's own name for it
  fc.fillStyle = css3(readable(g.color, 3)); fc.beginPath(); fc.roundRect(x0, Y - 15, w, 30, 15); fc.fill();
  const bg = readable(g.color, 3); fc.fillStyle = contrast(bg, [255, 255, 255]) >= contrast(bg, [20, 12, 22]) ? "#fff" : "#140c16";
  fc.textAlign = "left"; fc.textBaseline = "middle"; fc.fillText(name, x0 + 12, Y + 1);
}
let areaNow = { r: 0 };
function paintFx() {
  const r = pxr; fc.setTransform(r, 0, 0, r, 0, 0); fc.clearRect(0, 0, W, H);
  if (!W) return;
  areaNow = { r: wide() && !$("detail").hidden ? W - PANEL - 60 : W - 76 };
  const css = getCSS(), g = S.sel;
  if (g) {
    const X = sx(posX[g.i]), Y = sy(posY[g.i]);
    fc.strokeStyle = accentNow; fc.lineWidth = 1.5;
    for (const o of kin) if (!(isWeird() && gone[o.i])) {
      const x = sx(posX[o.i]), y = sy(posY[o.i]);
      fc.globalAlpha = .55; fc.beginPath(); fc.moveTo(X, Y); fc.lineTo(x, y); fc.stroke(); fc.globalAlpha = 1;
      fc.beginPath(); fc.arc(x, y, radius(o) + 3, 0, 7); fc.stroke();
    }
  }
  const p = playing && !isPaused() ? playing : null;
  const bars = p && an && !full && !calm.matches && freq.some(v => v); // the sound is heard here: not while Spotify or YouTube plays it
  if (bars) {
    const X = sx(posX[p.i]), Y = sy(posY[p.i]), R = radius(p) + 7, n = 56;
    fc.strokeStyle = css3(readable(p.color, 3)); fc.lineWidth = 2.5; fc.lineCap = "round"; fc.beginPath();
    for (let i = 0; i < n; i++) { // mirrored, low notes at the top
      const m = i < n / 2 ? i : n - 1 - i, v = (freq[Math.floor(2 + m * m * .28)] || 0) / 255, a = i / n * Math.PI * 2 - Math.PI / 2 + Math.PI / n, L = 1 + v * v * 30;
      fc.moveTo(X + Math.cos(a) * R, Y + Math.sin(a) * R); fc.lineTo(X + Math.cos(a) * (R + L), Y + Math.sin(a) * (R + L));
    }
    fc.stroke(); fc.lineCap = "butt";
  }
  for (const o of new Set([playing && !isPaused() ? playing : null, S.sel, hover])) if (o && !(isWeird() && gone[o.i] && o !== S.sel)) {
    const X = sx(posX[o.i]), Y = sy(posY[o.i]), R = radius(o);
    fc.fillStyle = css3(readable(o.color, 3)); fc.beginPath(); fc.arc(X, Y, R + 1.5, 0, 7); fc.fill();
    fc.strokeStyle = css.ink; fc.lineWidth = 2; fc.beginPath(); fc.arc(X, Y, R + 3.5, 0, 7); fc.stroke();
    if (o === S.sel || o === hover) tag(o, X, Y, R + (bars && p === o ? 30 : 0));
  }
  const o = rymHov; // a dot of RYM's under the pointer
  if (o && o.X === o.X) {
    const R = isRym() ? o.R : Math.min(4, o.R);
    fc.strokeStyle = css.ink; fc.lineWidth = 2; fc.beginPath(); fc.arc(o.X, o.Y, R + 3.5, 0, 7); fc.stroke(); tag(o.g, o.X, o.Y, R, o.r.name);
  }
}
function resize() {
  const b = $("mapWrap").getBoundingClientRect();
  if (!b.width) return;
  const cx = W ? ux(W / 2) : 50, cy = H ? uy(H / 2) : 50, first = !W;
  W = b.width; H = b.height;
  const r = pxr = devicePixelRatio || 1; for (const c of [cv, fx]) { c.width = Math.round(W * r); c.height = Math.round(H * r); }
  stopPad(); Object.assign(PAD, padTarget()); hazeDirty = chromeDirty = true;
  if (k === 1 || first) tx = ty = 0; else { tx = W / 2 - bx(cx) * k; ty = H / 2 - by(cy) * k; }
  paint(); sizeWave();
}
let wasWide = wide(); addEventListener("resize", () => { if (wasWide !== wide()) { wasWide = wide(); closeMenus(); } });
addEventListener("resize", () => { if ((devicePixelRatio || 1) !== pxr) resize(); }); // moved to a screen with another scale: same size, other pixels
// the panels and buttons have slid to their places: the names keep clear of where they are now
const settled = e => { if (["rail", "tools", "legend", "filters", "detail"].includes(e.target.id) && S.view === "map") { chromeDirty = true; const b = padTarget(); if (Math.abs(b.t - PAD.t) + Math.abs(b.b - PAD.b) > 1) layout(true); else draw(); } };
document.addEventListener("transitionend", settled); document.addEventListener("animationend", settled);
let viewRaf = 0;
if (document.fonts) for (const w of [400, 600]) document.fonts.load(`${w} 15px "Inter Variable"`).then(() => { widths.clear(); draw(); }, () => {}); // the map's names were measured before their font arrived
new ResizeObserver(() => { resize(); if (S.view === "list") { buildHead(); renderList(); } if (S.view === "time" || S.view === "place") { cancelAnimationFrame(viewRaf); viewRaf = requestAnimationFrame(() => S.view === "time" ? renderTimeline() : renderOrigins()); } }).observe($("stage"));

let stopCam = () => {};
const hold = (nk, x, y) => nk === 1 && Math.abs(x) < 1 && Math.abs(y) < 1 ? [0, 0] : [Math.max(W * (.4 - nk), Math.min(W * .6, x)), Math.max(H * (.4 - nk), Math.min(H * .6, y))];
function clamp() { [tx, ty] = hold(k, tx, ty); }
function fly(nk, nx, ny, ms = 560) {
  stopCam(); [nx, ny] = hold(nk, nx, ny);
  if (still()) { k = nk; tx = nx; ty = ny; return draw(); }
  const k0 = k, cx = W / 2, cy = H / 2, ax = (cx - tx) / k0, ay = (cy - ty) / k0, zx = (cx - nx) / nk, zy = (cy - ny) / nk;
  stopCam = tween(ms, (e, end) => {
    k = k0 * (nk / k0) ** e;
    const s = Math.abs(nk - k0) < 1e-3 ? e : (1 / k0 - 1 / k) / (1 / k0 - 1 / nk);
    tx = cx - (ax + (zx - ax) * s) * k; ty = cy - (ay + (zy - ay) * s) * k;
    if (end) { k = nk; tx = nx; ty = ny; }
    paint();
  });
}
function zoomTo(px, py, f) { const nk = Math.max(1, Math.min(60, k * f)); return nk === 1 ? [1, 0, 0] : [nk, px - (px - tx) * nk / k, py - (py - ty) * nk / k]; }
function zoomAt(px, py, f) { stopCam(); [k, tx, ty] = zoomTo(px, py, f); clamp(); draw(); }
function fit() {
  const R = isRym() ? rymDots.map(o => o.g) : results;
  if (!R.length || !isRym() && (results.length === N || isWeird() && results.length > 100)) return fly(1, 0, 0);
  let a = 1e9, b = -1e9, c = 1e9, d = -1e9; const v = openArea();
  for (const g of R) { const x = bx(tX(g.i)), y = by(tY(g.i)); a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, y); d = Math.max(d, y); }
  const nk = Math.max(1, Math.min(20, (v.r - v.l - 170) / Math.max(b - a, 1), (v.b - v.t - 90) / Math.max(d - c, 1)));
  fly(nk, (v.l + v.r - 80) / 2 - (a + b) / 2 * nk, (v.t + v.b) / 2 - (c + d) / 2 * nk);
}
function centre(g) { // only moves when the genre is off screen or under a panel
  if (S.view !== "map") return;
  const now = { ...PAD }; Object.assign(PAD, padTarget()); // a panel may still be sliding in
  const X = sx(tX(g.i)), Y = sy(tY(g.i)), v = openArea(), px = bx(tX(g.i)), py = by(tY(g.i)); Object.assign(PAD, now);
  if (X > v.l + 30 && X < v.r - 30 && Y > v.t + 10 && Y < v.b - 20) return draw();
  const nk = Math.max(k, 1.6);
  fly(nk, (v.l + v.r) / 2 - px * nk, (v.t + v.b) / 2 - py * nk);
}
$("zIn").onclick = () => fly(...zoomTo(W / 2, H / 2, 1.8), 300);
$("zOut").onclick = () => fly(...zoomTo(W / 2, H / 2, 1 / 1.8), 300);
$("zFit").onclick = fit;
let boxMode = false;
$("boxBtn").onclick = () => setBox(!boxMode);
function setBox(v) { boxMode = v; $("boxBtn").setAttribute("aria-pressed", v); cv.classList.toggle("boxing", v); }

function nearest(px, py, reach) {
  let best = null, bd = reach * reach;
  for (let i = 0; i < N; i++) if (match[i]) {
    const dx = sx(posX[i]) - px, dy = sy(posY[i]) - py, d = dx * dx + dy * dy;
    if (d < bd) { bd = d; best = G[i]; }
  }
  return best;
}
function under(p, near, reach) { // what is at a point of the map: a genre, or a dot of RYM's
  const o = isRym() || isExplore() ? rymNear(p[0], p[1], near) : null, g = isRym() ? null : nearest(p[0], p[1], reach);
  if (!o || !g) return o || g;
  return Math.hypot(sx(posX[g.i]) - p[0], sy(posY[g.i]) - p[1]) <= Math.hypot(o.X - p[0], o.Y - p[1]) ? g : o;
}
const at = e => { const b = cv.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
function setHover(g, px, py) {
  const tip = $("tip");
  if (g !== hover) {
    hover = g; cv.classList.toggle("over", !!g); paintFx(); prep(g);
    if (g) tip.replaceChildren(el("strong", { textContent: g.track }), el("div", { textContent: g.artist }),
      isUnder() ? el("div", { textContent: `Underground score ${Math.round(g.uscore)}. ${underReasons(g)[0]}` }) : isWorld() && g.world ? el("div", { textContent: `${g.kind}. ${g.places.join(", ")}.` }) : isWeird() ? el("div", { textContent: `Weirdness ${Math.round(g.score)}. ${reasons(g)[0]}` }) : el("div", { textContent: [...new Set([S.ax, S.ay].concat(S.ac === "original" ? [] : S.ac))].map(d => `${DIM[d].name} ${Math.round(g[d])}`).join(", ") }));
  }
  tip.hidden = !g;
  if (g) {
    const w = tip.offsetWidth, h = tip.offsetHeight, top = py + 30;
    tip.style.left = Math.max(4, px + 18 + w > W ? px - w - 14 : px + 18) + "px";
    tip.style.top = Math.max(4, top + h > H - 110 ? py - h - 26 : top) + "px";
  }
}
const pts = new Map(); let down = null, pinch = 0;
cv.addEventListener("pointerdown", e => {
  if (e.button) return;
  stopCam();
  try { cv.setPointerCapture(e.pointerId); } catch {}
  const p = at(e); pts.set(e.pointerId, p);
  if (pts.size === 1) down = { p, tx, ty, moved: false, box: isExplore() && (boxMode || e.shiftKey) };
  else { pinch = dist(); if (down) down.moved = true; }
});
const dist = () => { const [a, b] = [...pts.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
cv.addEventListener("pointermove", e => {
  const p = at(e);
  if (!pts.has(e.pointerId)) { const h = under(p, 12, 16); setHover(h && h.fam ? h : null, ...p); if (!(h && h.fam)) rymTip(h, ...p); else if (rymHov) { rymHov = null; paintFx(); } return; }
  pts.set(e.pointerId, p);
  if (pts.size === 2) {
    const d = dist(), [a, b] = [...pts.values()];
    if (pinch) zoomAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, d / pinch);
    pinch = d; return;
  }
  if (!down) return;
  if (Math.hypot(p[0] - down.p[0], p[1] - down.p[1]) > 4) down.moved = true;
  if (!down.moved) return;
  setHover(null); rymTip(null);
  if (down.box) {
    const b = $("box"); b.hidden = false;
    b.style.left = Math.min(p[0], down.p[0]) + "px"; b.style.top = Math.min(p[1], down.p[1]) + "px";
    b.style.width = Math.abs(p[0] - down.p[0]) + "px"; b.style.height = Math.abs(p[1] - down.p[1]) + "px";
  } else { cv.classList.add("drag"); tx = down.tx + p[0] - down.p[0]; ty = down.ty + p[1] - down.p[1]; clamp(); draw(); }
});
function up(e) {
  if (!pts.delete(e.pointerId)) return;
  pinch = 0;
  if (pts.size) { down = null; return; }
  const p = at(e), d = down; down = null; cv.classList.remove("drag"); $("box").hidden = true;
  if (!d || e.type === "pointercancel") return;
  if (!d.moved) {
    const touch = e.pointerType === "touch", h = under(p, touch ? 22 : 12, touch ? 26 : 16);
    if (!wide() && filtersOpen()) setFilters(false);
    if (h && h.fam) { setHover(null); select(h, true); centre(h); } else if (h) { rymTip(null); openRym(h.r.slug); }
    else if (window.RYMMode && RYMMode.genre()) RYMMode.select(null); else if (S.sel || S.pg) select(null);
    return;
  }
  if (d.box) {
    const c = v => Math.max(0, Math.min(100, v)), x = [c(ux(d.p[0])), c(ux(p[0]))].sort((a, b) => a - b), y = [c(uy(d.p[1])), c(uy(p[1]))].sort((a, b) => a - b);
    const round = ([a, b]) => [Math.floor(a), Math.ceil(b)];
    for (const [ax, v] of [[S.ax, round(x)], [S.ay, round(y)]]) if (ax === "popularity") S.range.rank = popToRank(v); else S.range[ax] = v;
    setBox(false); applyFilters();
  }
}
cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
cv.addEventListener("pointerleave", () => { setHover(null); rymTip(null); });
cv.addEventListener("wheel", e => { e.preventDefault(); const p = at(e); zoomAt(p[0], p[1], Math.exp(-e.deltaY * (e.deltaMode ? .05 : .0016))); }, { passive: false });
cv.addEventListener("keydown", e => {
  const mv = { ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60] }[e.key];
  if (mv) { stopCam(); tx += mv[0]; ty += mv[1]; clamp(); draw(); e.preventDefault(); }
  else if (e.key === "+" || e.key === "=") zoomAt(W / 2, H / 2, 1.4);
  else if (e.key === "-") zoomAt(W / 2, H / 2, 1 / 1.4);
});

// ---------- audio ----------
const audio = new Audio(); audio.preload = "none"; audio.crossOrigin = "anonymous";
let playing = null, failed = null, back = [], fwd = [], actx = null, an = null, freq = null, wav = null;
const BARS = 84, peaks = new Float32Array(BARS);
try { const v = localStorage.getItem("en-vol"); audio.volume = v === null ? .8 : Math.min(1, Math.max(0, +v || 0)); } catch { audio.volume = .8; }
const volLine = () => $("vol").style.setProperty("--at", $("vol").value + "%");
$("vol").value = audio.volume * 100; volLine();
window.YouTubePlayer.volume(audio.volume);
$("vol").oninput = e => { audio.volume = e.target.value / 100; SP.volume(audio.volume); YTP.volume(audio.volume); if (window.RYMMode && RYMMode.volume) RYMMode.volume(audio.volume); try { localStorage.setItem("en-vol", audio.volume); } catch {} volLine(); dispatchEvent(new CustomEvent("en-volume", { detail: +e.target.value })); }; // realms.js follows
function wake() { // lets the page see the sound; playback works without it
  try {
    if (!actx) {
      actx = new AudioContext(); const a = actx.createAnalyser(); a.fftSize = 1024; a.smoothingTimeConstant = .78;
      actx.createMediaElementSource(audio).connect(a); a.connect(actx.destination);
      freq = new Uint8Array(a.frequencyBinCount); wav = new Uint8Array(a.fftSize); an = a;
    }
    if (actx.state !== "running") actx.resume().catch(() => {}); // "suspended", or an iPhone's "interrupted" after a call or a sleep, which would leave previews silent
  } catch {}
}
document.addEventListener("visibilitychange", () => { if (!document.hidden && actx && !audio.paused) wake(); });
// ---------- songs: each genre's example, then the songs Every Noise lists for it (data/songs, loaded as needed)
const SHARDS = 64; // scripts/build_songs.py uses the same number
const shards = new Map(); // one request per file, however many genres ask for it; a failed one is asked again next time
const shard = k => shards.get(k) || shards.set(k, new Promise(ok => {
  if ((window.EN_SONGS || {})[k]) return ok(true);
  const sc = el("script", { src: `data/songs/${k}.js?v=${DATA_V}` });
  sc.onload = () => ok(true); sc.onerror = () => { sc.remove(); shards.delete(k); ok(false); }; document.head.append(sc);
})).get(k);
// a row: [Spotify preview, or "a:" and the rest of an Apple preview's address, track id, artist, song, key artist?]; no id: a song still to be found
const APPLE_AUDIO = "https://audio-ssl.itunes.apple.com/itunes-assets/";
const row = ([preview, track_id, artist, track, key, full]) => { const ap = preview.startsWith("a:"); // full: the whole song on YouTube, found ahead (scripts/fetch_full.py)
  const yt = (track_id || "").startsWith("yt:") ? track_id.slice(3) : ""; // a YouTube video chosen by hand: it plays without a key
  return { track, artist, track_id: track_id || "want:" + artist, preview: ap ? "" : preview, url: ap ? APPLE_AUDIO + preview.slice(2) : "", page: "", via: ap ? "Apple preview" : yt ? "YouTube" : "", yt, full: full || "", key: !!key, want: !track_id }; };
function loadSongs(g) {
  const k = g.i % SHARDS;
  return g.songsLoading ||= shard(k).then(got => {
    const fresh = !g.songs && !(g.played && g.played.size); // nothing of this genre played yet: it starts from the top of its list
    const first = g.songs ? g.songs[0] : { track: g.track, artist: g.artist, track_id: g.track_id, preview: g.preview, url: "", page: "", via: "" };
    const rows = ((window.EN_SONGS || {})[k] || {})[g.slug] || [];
    const lead = g.songs ? [] : rows.filter(r => r[4] === 2); // key artists' songs as sure as Every Noise's own (build_songs.py marks them 2) come before its example
    g.songs = [...lead.map(row), ...(lead.some(r => r[1] === first.track_id) ? [] : [first]), ...rows.filter(r => r[1] !== first.track_id && !lead.includes(r)).map(row)];
    g.keys = rows.filter(r => r[4]).map(r => r[2]); { const had = new Set(g.keys.map(Apple.norm)); g.others = rows.filter(r => !r[4] && !had.has(Apple.norm(r[2])) && had.add(Apple.norm(r[2]))).map(r => r[2]); }
    g.at = Math.max(0, g.songs.findIndex(o => o.track_id === g.track_id));
    if (fresh && lead.length && g.at) setSong(g, 0);
    if (!got) g.songsLoading = null; // only its own song for now: try the file again when next asked
    return g.songs;
  });
}
// a genre carries its current song in track, artist, track_id and preview, so everything that shows or saves a song follows along
function setSong(g, n) { if (!g.songs || !g.songs[n]) return; g.at = n; const { key, want, ...song } = g.songs[n]; Object.assign(g, { url: "", page: "", via: "", spare: "", of: "", yt: "", full: "" }, song); if (g === S.sel) showSong(g); if (g === dockG()) syncPlay(); } // the panel and the bar name the same song

// ---------- what makes the sound: the whole song through Spotify, else the whole song from YouTube, else a 30-second preview
const SP = SpotifyLink.player, YTP = window.YouTubePlayer;
let full = false, eng = SP, misses = 0, turn = 0, keep = true; // full: a whole-song player is in use, eng: which one (SP or YTP)
// what is on air: the last thing that started, in whichever part of the app: "song", "rym" (an album) or "sound" (a
// recording or a station, realms.js). The bar at the bottom shows and controls it wherever you are looking.
let air = "";
function setAir(k) { if (air === k) return; air = k; if (k !== "rym" && window.RYMMode && RYMMode.onAir()) RYMMode.stop(); }
let spShort = false; // Spotify's player here gives only previews (not logged in): go to YouTube first
try { spShort = Date.now() < +localStorage.getItem("en-sp-short"); } catch {} // remembered for a few hours, so the first song doesn't try Spotify's preview first
const setShort = v => { spShort = v; try { v ? localStorage.setItem("en-sp-short", Date.now() + 6 * 3600e3) : localStorage.removeItem("en-sp-short"); } catch {} };
try { keep = localStorage.getItem("en-keep") !== "0"; } catch {}
// bridge: the preview playing while Spotify or YouTube gets the whole song going, so there is sound at once; it stops when the whole song begins
let bridge = false, bridgeT = 0;
const bridging = () => full && bridge && !audio.paused;
const isPaused = () => bridging() ? false : full ? eng.paused() : audio.paused, pos = () => bridging() ? audio.currentTime : full ? eng.pos() : audio.currentTime, dur = () => (bridging() ? audio.duration : full ? eng.dur() : audio.duration) || 0;
const previewOf = g => g.url || (g.preview ? "https://p.scdn.co/mp3-preview/" + g.preview : g.spare);
function bridgeFor(g) { // after a moment without the whole song, the preview fills the silence
  clearTimeout(bridgeT); bridge = false;
  const id = g.track_id, t = turn, E = eng, url = !wholeRelease(g) && previewOf(g); if (!url) return;
  bridgeT = setTimeout(() => {
    if (t !== turn || playing !== g || g.track_id !== id || !full || eng !== E || E.begun() || ytHold) return;
    bridge = true; audio.src = url; audio.volume = $("vol").value / 100;
    audio.play().then(() => { if (bridge && t === turn) say(`Playing the preview while ${E === SP ? "Spotify" : "YouTube"} starts the whole song…`, true); syncPlay(); }, () => { bridge = false; });
  }, 1200);
}
function endBridge() { // the whole song began: the preview fades out under it
  clearTimeout(bridgeT); if (!bridge) return; bridge = false;
  if (whyBridge) say("");
  if (audio.paused) return;
  const v = audio.volume; let n = 0;
  const step = setInterval(() => { if (bridge || ++n >= 6) { clearInterval(step); if (!bridge) { audio.pause(); } audio.volume = $("vol").value / 100; return; } audio.volume = v * (1 - n / 6); }, 50);
}
// why a song isn't playing the usual way: a line under it in the bar, for this song only
let why = "", whyFor = "", whyBridge = false;
function say(msg, isBridge) { why = msg; whyBridge = !!(msg && isBridge); whyFor = playing ? playing.track_id : ""; showWhy(); }
function showWhy() { const w = $("dWhy"); if (!w) return; const g = dockG(), n = rymBar() && window.RYMMode && RYMMode.now(), t = n ? n.msg || (n.song ? `Song ${n.song.n} of ${n.song.of}${n.song.title ? ` on ${n.album}` : ""}` : "") : why && !rymBar() && g && g === playing && g.track_id === whyFor ? why : ""; w.textContent = t; w.title = t; w.hidden = !t; }
$("dWhy").onclick = () => { const w = $("dWhy"); if (w.scrollWidth > w.clientWidth) SpotifyLink.toast(w.textContent); }; // cut off: a tap shows all of it
let ytHold = false; // paused while a song was still being looked up on YouTube: it arrives paused
const pauseAll = () => { ytHold = true; clearTimeout(bridgeT); bridge = false; audio.pause(); if (full) eng.pause(); for (const E of [SP, YTP]) if (!(full && E === eng) && !E.paused()) E.pause(); }; // everything, in case one was still starting
const wholeRelease = g => !!g.url && g.via !== "Apple preview", spId = id => /^[0-9A-Za-z]{22}$/.test(id || "");
function clip(g) {
  const was = bridge && !audio.paused && audio.src === previewOf(g); clearTimeout(bridgeT); bridge = false;
  full = false; SP.pause(); YTP.stop();
  if (!g.preview && !g.url && !g.spare) return missed(g, g.track_id);
  if (was) { audio.volume = $("vol").value / 100; began(); return syncPlay(); } // the preview filling in for it is already playing
  audio.src = previewOf(g); playClip(g);
}
function playClip(g) {
  const id = g.track_id;
  audio.play().catch(err => {
    if (err.name === "AbortError" || playing !== g || g.track_id !== id || full) return;
    if (err.name === "NotAllowedError") { failed = "blocked"; return syncPlay(); }
    missed(g, id);
  });
}
let offAt = null; // the song the connection went away under: { g, id, turn }
addEventListener("online", () => { const o = offAt; offAt = null; if (o && o.turn === turn && playing === o.g && failed === o.g && air === "song") { start(o.g); syncPlay(); } });
function missed(g, id) { // this song can't be heard: say so, and move on if something is meant to follow
  if (!full) audio.pause(); // a source that failed to load leaves the element unpaused, so the bar would show Pause and Play would only pause
  failed = g;
  if (!navigator.onLine) { offAt = { g, id, turn }; say("No internet connection. It plays by itself when the connection is back."); return syncPlay(); } // the next songs wouldn't play either
  const on = keep && ++misses < 8;
  say("Nothing can play this song here, not even a preview." + (on ? " Moving on." : keep ? " Stopped after 8 songs in a row: check the connection, then press play." : "")); syncPlay();
  if (keep && !on) misses = 0;
  const t = turn;
  if (on) setTimeout(() => { if (t === turn && playing === g && g.track_id === id) fwd.length ? goForward() : stay || g.of ? nextBy(true) : goNext(true); }, 600);
}
function start(g) { // from the top of the genre's current song
  if (window.EN_REALM) EN_REALM.pause(); // one sound at a time: a realm's player stops when music starts
  setAir("song"); // an RYM album stops and gives the bar back
  if (!g.songs) { pauseAll(); full = false; return void loadSongs(g).then(() => { if (playing === g && !(g.played && g.played.size)) { start(g); syncPlay(); } }); } // its list first: a checked key artist's song may come before the example; the last song stops meanwhile
  const id = g.track_id; turn++; failed = offAt = null; ytHold = false; peaks.fill(0); clearTimeout(bridgeT); bridge = false; why = ""; g.played = (g.played || new Set()).add(id); loadSongs(g); heardLater(g);
  if (g.yt) return ytChosen(g); // a video chosen by hand for this genre
  if (wholeRelease(g)) return clip(g); // a free release plays whole as it is
  if (SP.on() && spId(id) && !(spShort && (YTP.ready() || g.full))) return spStart(g);
  if (YTP.on() || g.full) return ytStart(g); // a whole song found on YouTube ahead needs no key
  if (!SP.on() && !YTP.on() && !g.url && !hintedSetup) { hintedSetup = true; const tip = "A 30-second preview. For whole songs, turn on Spotify or YouTube in Settings."; say(tip);
    if (!wide() && !lsGet("en-hinted")) { lsSet("en-hinted", "1"); SpotifyLink.toast(tip); } } // a phone's bar cuts it off: said in full, once
  clip(g);
}
let hintedSetup = false;
function spStart(g) {
  const id = g.track_id; full = true; eng = SP; YTP.stop(); audio.pause();
  bridgeFor(g);
  SP.start(id).catch(e => {
    if (playing !== g || g.track_id !== id || !full || eng !== SP) return;
    if (YTP.on() || g.full) { say("Spotify couldn't play this one here, so it comes from YouTube."); return ytStart(g, true); } // Spotify can't play it here: YouTube, then the preview
    if (e.message) SpotifyLink.toast(e.message, true);
    say(`Spotify couldn't play this one here${e.message ? ` (${e.message.replace(/\.$/, "")})` : ""}. Playing the 30-second preview.`);
    clip(g); syncPlay();
  });
}
function ytChosen(g) { // the video is known: no search, so no key is needed
  const id = g.track_id, t = turn; full = true; eng = YTP; SP.pause(); audio.pause(); syncPlay();
  YTP.start(g.yt).catch(e => { if (t !== turn || playing !== g || g.track_id !== id) return; SpotifyLink.toast(e.message || "YouTube's player didn't start.", true); missed(g, id); if (navigator.onLine) say("YouTube wouldn't play this video here. " + (keep ? "Moving on." : "")); });
}
function ytStart(g, keepBridge) { // the whole song on YouTube (found ahead, or looked up once and remembered), or the preview if it won't play
  const id = g.track_id, t = turn, on = keepBridge && bridge && !audio.paused; full = true; eng = YTP; SP.pause(); if (!on) audio.pause(); syncPlay();
  if (!on) bridgeFor(g); else bridge = true;
  const back = msg => { if (t !== turn || playing !== g || g.track_id !== id) return; if (msg) SpotifyLink.toast(msg, true); say(`${msg ? msg.replace(/\.$/, "") : "Not found on YouTube"}. Playing the 30-second preview.`); clip(g); syncPlay(); };
  (g.full ? Promise.resolve(g.full) : YTP.find(g)).then(v => {
    if (t !== turn || playing !== g || g.track_id !== id) return;
    if (!v) return back(""); // nothing on YouTube that fits: the preview
    const s = YTP.start(v); if (ytHold) YTP.pause(); // paused while it was looked up: it loads, but stays quiet
    return s.catch(e => back(e.message));
  }, e => back(e.message));
}
let asNew = false; // set while something from the queue starts: a genre already playing goes on to another song instead of pausing
const anew = fn => { const was = asNew; asNew = true; try { return fn(); } finally { asNew = was; } };
function play(g, goingBack) {
  if (asNew && playing === g && !rymBar() && !soundBar()) return (g.songs || []).filter(canHear).length > 1 ? nextSong(true) : (start(g), syncPlay());
  if (playing === g && !isPaused()) { pauseAll(); return; }
  ytHold = false; wake(); SP.wake(); if (window.EN_REALM) EN_REALM.pause();
  setAir("song"); // also when this resumes a paused song rather than starting one
  if (playing !== g) {
    if (playing && !goingBack) remember();
    playing = g; misses = 0; start(g);
  } else if (failed && failed !== "blocked") start(g);
  else if (full) eng.resume(); else playClip(g);
  syncPlay();
}
// one queue of what you heard: Previous steps back through it, Next steps forward again, and a new song goes on the end without losing any
const remember = () => { back.push([playing, playing.track_id]); while (fwd.length) back.push(fwd.pop()); while (back.length > 200) back.shift(); };
// ---------- songs by a given artist: Spotify when it plays here, else Apple's previews
// Apple's genre names that fit each family, to tell apart two acts with the same name (Eternal: the R&B group, not the metal band)
const APPLE_KIND = { "Pop": "pop", "Rock": "rock|alternative|metal|blues", "Indie & Alternative": "alternative|indie|rock|pop|electronic", "Metal": "metal|rock", "Punk & Hardcore": "punk|rock|alternative|metal",
  "Hip hop & Rap": "hip.hop|rap", "Electronic & Dance": "electronic|dance|house|techno|trance|drum|dubstep", "Ambient & Experimental": "electronic|ambient|avant|new age|experimental|classical",
  "R&B, Soul & Funk": "r&b|soul|funk|disco", "Jazz": "jazz", "Blues": "blues", "Country & Americana": "country|americana|bluegrass|folk", "Folk & Singer-songwriter": "folk|singer|songwriter|country|world",
  "Classical & Orchestral": "classical|opera|soundtrack", "Latin & Caribbean": "latin|salsa|tropical|reggaeton|urbano|mexic|brazil|mpb|samba|sertanejo|forr|axé|bachata|merengue|cumbia",
  "Reggae & Dub": "reggae|dancehall|dub", "Afrobeat & African": "afro|african|world|highlife", "South Asian & Filmi": "bollywood|indian|tamil|telugu|punjabi|world|devotional",
  "Religious & Gospel": "christian|gospel|inspirational|devotional|religious", "Soundtrack, Stage & Spoken": "soundtrack|anime|vocal|spoken|comedy|musical", "Children's": "children" };
const appleKind = g => { const k = g && g.families.map(f => APPLE_KIND[f]).filter(Boolean).join("|"); return k ? new RegExp(k, "i") : null; };
async function songsBy(artist, g, hint) { // hint: the song picked for them in this genre, put first when found
  let list = SP.on() ? await SP.byArtist(artist) : [];
  if (!list.length) list = spotifyFirst(await Apple.songs(artist, hint || "", appleKind(g)));
  return hintFirst(list, hint);
}
const hintFirst = (list, hint) => { // the picked song first, if it is among them
  const h = hint && plain(hint), i = h ? list.findIndex(x => plain(x.track) === h) : -1, j = i < 0 && h ? list.findIndex(x => plain(x.track).startsWith(h)) : i;
  return j > 0 ? [list[j], ...list.slice(0, j), ...list.slice(j + 1)] : list;
};
const spotifyFirst = list => SP.on() ? [...list.filter(x => !x.url), ...list.filter(x => x.url)] : list; // whole songs before Apple's previews
async function addSongs(g, artist, most, at, hint) { // puts up to `most` new songs by the artist into the list; returns the first one's place
  const found = (await songsBy(artist, g, hint)).filter(x => !g.songs.some(o => o.track_id === x.track_id || Apple.norm(o.track) === Apple.norm(x.track) && Apple.norm(o.artist) === Apple.norm(x.artist))).slice(0, most).map(x => ({ key: true, ...x }));
  const now = g.track_id; g.songs.splice(at, 0, ...found); g.at = Math.max(0, g.songs.findIndex(o => o.track_id === now));
  return found.length ? at : -1;
}
async function playAt(g, n) { // a row may still need its song found
  const s = g.songs[n]; if (!s.want) return playSong(g, n);
  wake(); SP.wake();
  const t = ++turn; SpotifyLink.toast(`Finding a song by ${s.artist}…`);
  const k = await fillRow(g, s); if (t !== turn) return;
  if (k < 0) return SpotifyLink.toast(k === -2 ? "Couldn't reach the song search. Try again in a moment." : `No playable song found for ${s.artist}.`, true);
  playSong(g, k); showSongs(g);
}
function fillRow(g, s) { // the place of the song found for the row; -1: nothing exists, so the row goes; -2: couldn't ask
  const p = s.filling ||= fillRowNow(g, s).then(r => { if (r.k === -2) s.filling = null; return r; }); // one search, shared by a look-ahead and the play that wants it
  return p.then(r => r.song ? g.songs.indexOf(r.song) : r.k);
}
async function fillRowNow(g, s) {
  let k; try { k = await addSongs(g, s.artist, 2, g.songs.indexOf(s), s.track); } catch { return { k: -2 }; }
  const song = k >= 0 ? g.songs[k] : null, i = g.songs.indexOf(s); if (i < 0) return { k: -1, song };
  g.songs.splice(i, 1); g.at = Math.max(0, g.songs.findIndex(o => o.track_id === g.track_id));
  if (k < 0) { (g.none = g.none || new Set()).add(s.artist); if (g === S.sel) showSongs(g); }
  return { k, song };
}
// while a song plays, the one Keep playing will pick next is made ready: a key artist's song still to be found is looked up,
// and a preview is fetched, so the next song starts without waiting on searches
let aheadT = 0, aheadClip = null, aheadFor = "";
function lookAhead() {
  if (!playing || aheadFor === playing.track_id) return; // once a song (began() runs on every update from the player)
  aheadFor = playing.track_id; clearTimeout(aheadT);
  aheadT = setTimeout(() => {
    const g = playing; if (!keep || stay || fwd.length || !g || !g.songs || isPaused()) return;
    const list = g.songs, can = s => s.want || s.yt || SP.on() && !s.url || s.preview || s.url || s.spare;
    for (let k = 1; k < list.length; k++) {
      const s = list[(g.at + k) % list.length];
      if (!can(s) || g.played && g.played.has(s.track_id)) continue;
      if (s.want) { fillRow(g, s).then(k => { if (g === S.sel) showSongs(g); if (k >= 0 && viaYt(g.songs[k])) YTP.prefind(g.songs[k]); }, () => {}); return; }
      if (viaYt(s)) return YTP.prefind(s); // its video looked up now, not when it is due
      const url = !s.yt && !(SP.on() && spId(s.track_id)) && !YTP.on() && (s.url || (s.preview ? "https://p.scdn.co/mp3-preview/" + s.preview : s.spare));
      if (url && (!aheadClip || aheadClip.src !== url)) { aheadClip = new Audio(); aheadClip.crossOrigin = "anonymous"; aheadClip.preload = "auto"; aheadClip.src = url; } // into the browser's cache
      return;
    }
  }, 2500); // after the song has got going, so this doesn't slow it
}
const viaYt = s => !!s && !s.yt && !s.full && !wholeRelease(s) && YTP.ready() && !(SP.on() && spId(s.track_id) && !spShort); // start() will look it up on YouTube
// a genre about to be clicked (the pointer rests on it, or it is opened): its song list is fetched, and Spotify's card made ready
let prepT = 0;
function prep(g) { clearTimeout(prepT); if (g) prepT = setTimeout(() => { shard(g.i % SHARDS); SP.warm(g.track_id); }, 120); }
async function playArtist(g, artist) { // each press plays their next song, round and round
  wake(); SP.wake();
  const t = ++turn, me = Apple.norm(artist); let list;
  try {
    await loadSongs(g);
    if (!(g.by && g.by.has(byKey(artist)))) SpotifyLink.toast(`Finding songs by ${artist}…`);
    list = await artistSongs(g, artist);
  } catch { if (t === turn) SpotifyLink.toast("Couldn't reach the song search. Try again in a moment.", true); return; }
  const want = list.length && g.songs.find(x => x.want && Apple.norm(x.artist) === me); // its place in the genre's list goes to the song
  if (t !== turn) return;
  if (!list.some(canHear)) { (g.none = g.none || new Set()).add(artist); if (g === S.sel) showSongs(g); return SpotifyLink.toast(`No playable song found for ${artist}.`, true); }
  const theirs = Apple.norm(artistOf(g)) === me, last = g.byLast && g.byLast.get(me), at = list.findIndex(x => theirs ? sameSong(x, g) : x.track_id === last); // back to an artist: on from where it was
  const next = theirs && playing !== g && at >= 0 && canHear(list[at]) ? list[at] : after(list, at)[0] || list[at];
  misses = 0; playBy(g, next, want);
}
function playSong(g, n, goingBack) {
  wake(); SP.wake();
  if (playing && !goingBack) remember();
  setSong(g, n); playing = g; start(g); syncPlay();
}
// ---------- one artist's songs: a list in the panel, a button in the player, and staying with them
var stay = false; let byOpen = true, byN = 0, byFor = "", byTimer = 0; // byN: how many of their songs show, for the artist in byFor
const heardBy = new Set();
try { byOpen = localStorage.getItem("en-by") !== "0"; } catch {}
const plain = t => Apple.norm(t.replace(/\s*(?:[([][^)\]]*remaster[^)\]]*[)\]]|-\s[^-]*remaster.*$)/i, "")) || t;
const artistOf = g => g.of || g.artist, sameSong = (a, b) => a.track_id === b.track_id || plain(a.track) === plain(b.track);
const byKey = artist => (SP.on() ? "s" : "a") + Apple.norm(artist), canHear = x => !!x.yt || SP.on() && !x.url || !!(x.preview || x.url || x.spare);
const after = (list, at) => list.slice(at + 1).concat(list.slice(0, Math.max(0, at))).filter(canHear); // the others, from here round to here
function artistSongs(g, artist) { // a list that keeps its order: the genre's own songs by them, then what the searches find
  const key = byKey(artist), me = Apple.norm(artist); g.by = g.by || new Map();
  if (!g.by.has(key)) {
    const here = ({ track, artist, track_id, preview, url, page, via, spare, yt, full }) => ({ track, artist, track_id, preview: preview || "", url: url || "", page: page || "", via: via || "", spare: spare || "", yt: yt || "", full: full || "" }); // yt: a video picked for this genre plays like any song
    const p = (async () => {
      await loadSongs(g);
      const own = [g, ...(g.songs || [])].filter(x => !x.want && x.artist && (Apple.norm(x.artist) === me || Apple.norm(x.of || "") === me)).map(here);
      const known = own.find(x => !x.via && Apple.norm(x.artist) === me), picked = (g.songs || []).find(x => x.want && x.track && Apple.norm(x.artist) === me);
      if (own.length > 1) own.sort((a, b) => g.songs.findIndex(o => o.track_id === a.track_id) - g.songs.findIndex(o => o.track_id === b.track_id));
      const mine = SP.on() ? await SP.byArtist(artist) : []; let more = [], failed = false;
      try { more = spotifyFirst(await Apple.songs(artist, known ? known.track : picked ? picked.track : "", appleKind(g))); } catch (e) { if (!mine.length && !own.length) throw e; failed = true; }
      let list = [];
      for (const x of [...own, ...mine, ...more]) {
        const o = list.find(o => sameSong(o, x));
        if (!o) list.push({ ...x, of: artist });
        else { o.album = o.album || x.album; o.spare = o.spare || x.spare || (o.url ? "" : x.url); if (SP.on() && o.url && !x.url) Object.assign(o, here(x), { spare: o.url }); }
      }
      if (failed) setTimeout(() => g.by.delete(key), 30000); // only what was known: search again later
      if (picked && !own.length) list = hintFirst(list, picked.track);
      return list;
    })();
    g.by.set(key, p); p.then(l => { p.list = l; }, () => {}); p.catch(() => g.by.delete(key));
  }
  return g.by.get(key);
}
function playBy(g, x, want) { // put with the artist's other songs in the genre's list, so Next carries on from there
  (g.byLast = g.byLast || new Map()).set(Apple.norm(x.of), x.track_id);
  let n = g.songs.findIndex(o => o.track_id === x.track_id);
  if (n >= 0) g.songs[n].of = x.of;
  else {
    const me = Apple.norm(x.of), mine = g.songs.map(o => !o.want && Apple.norm(artistOf(o)) === me).lastIndexOf(true);
    n = want ? g.songs.indexOf(want) : mine >= 0 ? mine + 1 : g.at + 1; g.songs.splice(n, 0, x);
  }
  if (want) { const w = g.songs.indexOf(want); if (w >= 0) { g.songs.splice(w, 1); if (w < n) n--; } }
  playSong(g, n); if (g === S.sel) showSongs(g);
}
async function nextBy(auto) { // another song by the artist playing
  const g = dockG(); if (!g) return surprise();
  wake(); SP.wake();
  const t = ++turn, artist = artistOf(g); let list;
  if (!(g.by && g.by.has(byKey(artist)))) SpotifyLink.toast(`Finding songs by ${artist}…`);
  try { await loadSongs(g); list = await artistSongs(g, artist); } catch { if (t === turn) { if (auto) { setStay(false); return nextSong(true); } SpotifyLink.toast("Couldn't reach the song search. Try again in a moment.", true); } return; }
  if (t !== turn) return;
  heardBy.add(g.track_id);
  const order = after(list, list.findIndex(x => sameSong(x, g)));
  if (auto) { // by itself, each song once
    const next = order.find(x => !heardBy.has(x.track_id)); if (next) return playBy(g, next);
    if (stay) SpotifyLink.toast(`That's every song found by ${artist}. Back to ${g.genre}.`);
    setStay(false); return nextSong(true);
  }
  if (!order.length) return SpotifyLink.toast(`No other songs found by ${artist}.`);
  misses = 0; playBy(g, order[0]);
}
function setStay(v) { setNext(v ? "artist" : "genre"); }
function bySongs(g, artist) { // the artist playing, opened up in the artist list: their other songs
  const key = byKey(artist), body = el("div", { className: "bysongs" }), sw = el("input", { type: "checkbox", className: "stay", checked: stay });
  sw.setAttribute("role", "switch"); sw.onchange = () => setStay(sw.checked);
  const stayRow = el("div", { className: "switches" }, el("label", {}, "Stay with this artist", sw));
  if (!byOpen) {
    const b = el("button", { className: "link", textContent: `Show more songs by ${artist}` }); b.onclick = () => setByOpen(true, g);
    body.append(el("div", { className: "foot" }, b), stayRow); return body;
  }
  if (byDone && byDone.g === g && byDone.key === key) { fillBy(g, artist, body, byDone.list, stayRow); return body; }
  body.append(el("p", { className: "quiet", textContent: "Finding their other songs…" }), stayRow); clearTimeout(byTimer);
  byTimer = setTimeout(() => artistSongs(g, artist).then(list => {
    byDone = { g, key, list }; if (body.isConnected) fillBy(g, artist, body, list, stayRow);
  }, () => {
    if (!body.isConnected) return;
    const b = el("button", { className: "link", textContent: "Try again" }); b.onclick = () => showSongs(g);
    body.replaceChildren(el("p", { className: "quiet", textContent: "Couldn't reach the song search." }), b, stayRow);
  }), g.by && g.by.has(key) ? 0 : 2000); // so clicking through genres costs no searches
  return body;
}
let byDone = null;
function setByOpen(v, g) { byOpen = v; try { localStorage.setItem("en-by", v ? "1" : "0"); } catch {} showSongs(g); }
function fillBy(g, artist, body, list, stayRow) {
  const hide = el("button", { className: "link", textContent: "Hide their songs" }); hide.onclick = () => setByOpen(false, g);
  if (list.length < 2) return body.replaceChildren(el("p", { className: "quiet", textContent: "No other songs found." }), el("div", { className: "foot" }, hide), stayRow);
  const at = list.findIndex(x => sameSong(x, g)), first = Math.max(5, at < 10 ? at + 1 : 5), who = g.slug + "|" + Apple.norm(artist);
  if (byFor !== who) { byFor = who; byN = 0; } // another artist or genre starts short again
  const some = list.slice(0, Math.max(first, byN)), left = list.length - some.length, redo = () => fillBy(g, artist, body, list, stayRow);
  const more = el("button", { className: "link", textContent: `Show ${Math.min(10, left)} more` }); more.onclick = () => { byN = some.length + 10; redo(); };
  const fewer = el("button", { className: "link", textContent: "Show fewer" }); fewer.onclick = () => { byN = 0; redo(); body.scrollIntoView({ block: "nearest" }); };
  body.replaceChildren(el("p", { className: "bylbl", textContent: `Songs by ${artist}` }), ...some.map(x => {
    const b = el("button", { className: "tune" }, ic("play"), el("span", {}, el("strong", { textContent: x.track }), el("small", { textContent: [x.album || (Apple.norm(x.artist) !== Apple.norm(artist) ? "with " + x.artist : ""), x.via].filter(Boolean).join(", ") }))); b._x = x;
    b.disabled = !canHear(x);
    b.onclick = () => { if (playing === g && sameSong(x, g)) play(g); else playBy(g, x); };
    return b;
  }), el("div", { className: "foot" }, ...(left > 0 ? [more] : []), ...(some.length > first ? [fewer] : []), hide), stayRow);
  markSongs();
}
async function nextSong(auto) { // another song of the same genre, or the one you stepped back from
  if (fwd.length) return goForward();
  const g = dockG(); if (!g) return surprise();
  const t = ++turn, list = await loadSongs(g);
  if (t !== turn) return;
  const can = s => s.want || s.yt || SP.on() && !s.url || s.preview || s.url || s.spare, fresh = ready => { for (let k = 1; k < list.length; k++) { const n = (g.at + k) % list.length; if (can(list[n]) && !(ready && list[n].want) && !(g.played && g.played.has(list[n].track_id))) return n; } return -1; };
  let n = fresh();
  if (n < 0 && SP.on()) { // all heard: ask Spotify for other songs by the same artists
    for (const s of await SP.more(g, list)) list.push(s);
    if (t !== turn) return;
    n = fresh(); if (g === S.sel) showSongs(g);
  }
  if (n < 0) { // then free releases tagged with the genre
    await freeSongs(g);
    if (t !== turn) return;
    n = fresh(); if (g === S.sel) showSongs(g);
  }
  if (n < 0) { // nothing new left, so go round again
    if (list.filter(s => can(s) && !s.want).length < 2) return SpotifyLink.toast(`Only one song is listed for ${g.genre}.`);
    g.played = new Set(); n = fresh();
    if (n >= 0) SpotifyLink.toast(`You've heard all ${list.length} songs listed for ${g.genre}. Starting over.`);
  }
  for (let tries = 0; n >= 0 && list[n].want && tries < 6; tries++) { // a key artist whose song isn't known yet
    const s = list[n], k = await fillRow(g, s); if (t !== turn) return;
    n = k >= 0 ? k : fresh(k === -2); // search unreachable: go on to a song that is known
    if (g === S.sel) showSongs(g);
  }
  if (n >= 0 && list[n].want) n = fresh(true);
  if (n < 0) return SpotifyLink.toast("Couldn't reach the song search. Try again in a moment.", true);
  if (!auto) misses = 0;
  playSong(g, n);
}
async function freeSongs(g) { // adds up to three tracks, from releases not used yet
  g.used = g.used || new Set(); let added = 0;
  try {
    const { list } = await Archive.releases(g.genre);
    for (const r of list.filter(r => !g.used.has(r.id)).slice(0, 4)) {
      g.used.add(r.id);
      const tr = (await Archive.tracks(r)).filter(x => !g.songs.some(o => o.track_id === x.track_id));
      if (!tr.length) continue;
      g.songs.push({ ...tr[Math.floor(Math.random() * tr.length)], via: "free release" });
      if (++added === 3) break;
    }
  } catch {}
  return added;
}
async function playRelease(g, r) {
  wake(); SP.wake();
  const t = ++turn; let tr;
  try { [tr] = await Promise.all([Archive.tracks(r), loadSongs(g)]); } catch { return SpotifyLink.toast("Couldn't reach the Internet Archive.", true); }
  if (t !== turn) return;
  if (!tr.length) return SpotifyLink.toast("That release has nothing that plays here.", true);
  (g.used = g.used || new Set()).add(r.id);
  for (const x of tr) x.via = "free release";
  for (const x of tr) if (!g.songs.some(o => o.track_id === x.track_id)) g.songs.push(x);
  playSong(g, g.songs.findIndex(o => o.track_id === tr[0].track_id)); showSongs(g); markFree();
}
function began() {
  lookAhead(); misses = 0; if (playing !== ranIn) { ranIn = playing; ran = 0; lastId = ""; } if (playing && playing.track_id !== lastId) { lastId = playing.track_id; ran++; }
  if (playing && !heard.has(playing.slug)) { heard.add(playing.slug); saveHeard(); if (isWeird()) refreshWeirdPanel(); }
}
// ---------- What plays next: one choice for the whole app. It is what the bar's card says, what follows by itself when a
// song or an album ends, and what Next goes to. First what you queued, then the way chosen here.
const NEXT = {
  genre: { icon: "map", name: g => `Stay in ${g || "the genre"}`, say: () => "More from this genre", how: g => `Staying in ${g || "the genre"}` },
  artist: { icon: "person", name: (g, a) => `More by ${a || "this artist"}`, say: () => "Their songs and albums, one after another", how: (g, a) => `More by ${a || "this artist"}` },
  place: { icon: "pin", name: () => `Stay in ${nextPlace}`, say: () => "Genres that began there", how: () => `Staying in ${nextPlace}`, moved: n => `Also from ${nextPlace}: ${n}` },
  similar: { icon: "axes", name: () => "Drift to similar genres", say: () => "The closest sound you haven't heard", how: () => "Drifting to similar genres", moved: n => `Drifting on: ${n}` },
  weird: { icon: "star", name: () => "Go weirder", say: () => "Further from the mainstream each time", how: () => "Getting weirder", moved: n => `Getting weirder: ${n}` },
  deep: { icon: "down", name: () => "Go deeper", say: () => "Less-heard genres each time", how: () => "Going deeper", moved: n => `Going deeper: ${n}` },
  travel: { icon: "globe", name: () => "Travel", say: () => "A new country each time", how: () => "Travelling on", moved: n => `Travelling on: ${n}` },
  any: { icon: "dice", name: () => "Surprise me", say: () => isExplore() || isRym() ? "Anything from anywhere" : "Anything from the results", how: () => "Surprising you" },
};
const LENS_NEXT = { weird: "weird", underground: "deep", world: "travel" };
let nextKind = "genre", nextPlace = "", nextLens = "", autoN = 3, ranIn = null, ran = 0, lastId = "", nextPick = null;
const went = new Set(); // the genres a drift has been through
try { const v = localStorage.getItem("en-next"); if (NEXT[v] && v !== "place") nextKind = v; autoN = Math.max(1, Math.min(20, +localStorage.getItem("en-auto-n") || 3)); stay = nextKind === "artist"; } catch {}
function setNext(k, o = {}) { // o.place: for "place"; o.lens: chosen by a lens of Show, and undone when it goes
  if (k !== nextKind || o.place) { went.clear(); nextPick = null; ran = Math.min(ran, 1); }
  nextKind = k; nextPlace = o.place || ""; nextLens = o.lens ? k : ""; stay = k === "artist"; if (stay) heardBy.clear();
  if (!o.lens && k !== "place") try { localStorage.setItem("en-next", k); GistSync.changed(); } catch {}
  if (!keep) setKeep(true);
  document.querySelectorAll(".stay").forEach(s => { s.checked = stay; }); showUpNext();
}
function lensNext(m) { // a lens sets the way on that goes with it, unless you chose one yourself
  if (LENS_NEXT[m]) { if (nextKind === "genre" || nextLens) setNext(LENS_NEXT[m], { lens: true }); } else if (nextLens) setNext("genre", { lens: true }), nextLens = "";
}
const stepsNow = () => nextKind !== "genre" && nextKind !== "artist", stepAfter = () => nextKind === "any" ? 1 : autoN;
const onRymOnly = () => isRym() || rymBar(), playsAlbums = g => { const x = twins.get(g.i); return !!x && x._play > 0; };
function nextGenre(g) { // the genre the way chosen goes to from g; the same answer until something moves
  const only = onRymOnly(), key = [nextKind, nextPlace, g.slug, S.mode, only, went.size, results.length].join("|"); if (nextPick && nextPick.key === key) return nextPick.g;
  const ok = o => o !== g && !(only && !playsAlbums(o)), fresh = l => l.filter(o => ok(o) && !went.has(o.slug) && !heard.has(o.slug)), any = l => l.filter(o => ok(o) && !went.has(o.slug));
  let pool, n = null;
  if (nextKind === "any") { pool = isRym() || !results.length ? G : results; const f = fresh(pool), l = f.length ? f : any(pool); n = l[Math.floor(Math.random() * l.length)]; }
  else if (nextKind === "place") { pool = bornIn(nextPlace).sort((a, b) => a.rank - b.rank); n = any(pool)[0]; }
  else if (nextKind === "similar") { pool = isExplore() || isRym() ? G : results; n = similarIn(g, fresh(pool)); }
  else if (nextKind === "deep") { pool = isUnder() ? results : enPool("underground"); n = similarIn(g, fresh(pool).filter(o => o.rank > g.rank + 150)); }
  else if (nextKind === "travel") { pool = isWorld() ? results : enPool("world"); const from = new Set((g.world && g.world.places) || g.places || []); n = similarIn(g, fresh(pool).filter(o => !((o.world && o.world.places) || []).some(p => from.has(p)))); }
  else { if (isWeird()) { pool = results; n = weirder(g); if (n && !ok(n)) n = null; } if (!n) { pool = isWeird() ? results : enPool("weird"); const at = pool.indexOf(g); n = similarIn(g, fresh(at > 0 ? pool.slice(0, at) : at === 0 ? [] : pool)); } }
  if (!n) { const l = any(pool).length ? any(pool) : pool.filter(ok); n = l[Math.floor(Math.random() * l.length)] || null; } // as far as it goes: from the start again
  nextPick = { key, g: n }; return n;
}
const wentTo = (g, n) => { went.add(g.slug); if (nextKind !== "any" && n && NEXT[nextKind].moved) SpotifyLink.toast(NEXT[nextKind].moved(n.genre)); };
// ---- into another genre (the dice, What plays next moving on, a queued genre): its page shows, and the genre it left is
// the step before it, for Back. When a song ends by itself, what you are in the middle of stays: the Library, Sounds, a
// search, a menu or Settings
const inTheMiddle = () => libOpen || inRealm() || menuOpen() || !$("hits").hidden || !!document.querySelector("dialog[open]") || document.activeElement.matches("textarea, input:not([type=range], [type=checkbox])");
const uncover = () => { closeMenus(); hideHits(); closeLib(true); if (inRealm()) toRealm("music"); };
function hopTo(n, byItself) { // plays it and shows its page
  if (byItself && inTheMiddle()) return play(n);
  const from = rymBar() ? null : playing;
  if (rymBar() && window.RYMMode && RYMMode.now()) showRym(RYMMode.now().slug, true);
  if (from && from !== n && (S.sel !== from || S.pg)) asStep(() => { uncover(); select(from); }, true);
  asStep(() => { uncover(); hopping = true; try { select(n, true); } finally { hopping = false; } }); centre(n);
}
function hopRym(slug, was, byItself) { // the same for one of RYM's, whose album is started by who calls this
  if (byItself && inTheMiddle()) return;
  rymIndex().then(() => { if (was) showRym(was, true); showRym(slug); }, () => {});
}
function showRym(slug, before) { // a RYM genre's page as a step of its own; before: put in before the page that opens now
  const o = rymAt.get(slug), twin = o && twins.get(o.g.i) === o.r; if (!o && !isRym()) return;
  if (isRym() ? S.rymGenre === slug && !S.pg : twin ? S.sel === o.g : S.rg === slug) return;
  asStep(() => { uncover(); if (isRym() || !twin) return RYMMode.select(slug, true); detailTab = "albums"; RYMMode.tab("albums"); hopping = true; try { select(o.g); } finally { hopping = false; } centre(o.g); }, before);
}
function autoStep(byItself) {
  const g = playing; if (!stepsNow() || !g || ran < stepAfter() || ranIn !== g) return false;
  const n = nextGenre(g); if (!n) return false;
  wentTo(g, n);
  hopTo(n, byItself);
  return true;
}
// ---- the queue: what you asked to hear next, before anything else
let queue = [];
function addQueue(x) { // { title, sub, run, g }: g, a genre, whose page shows when its turn comes
  queue.push(x);
  if (!dockG() && !rymBar() && !soundBar()) return runQueue();
  SpotifyLink.toast(queue.length === 1 ? `“${x.title}” plays next` : `“${x.title}” is number ${queue.length} in the queue`); showUpNext();
}
function runQueue(byItself = true) { const x = queue.shift(); if (!x) return false; if (x.g && x.g !== playing) hopTo(x.g, byItself); else anew(x.run); showUpNext(); return true; }
function goNext(byItself) { // Next, or a song that ended
  if (queue.length) return runQueue(!!byItself);
  if (fwd.length) return goForward();
  if (byItself && story && storyNext()) return;
  if (!byItself) misses = 0;
  if (isRym() && playing) { const x = twins.get(playing.i) || rymClose(playing, 1)[0]; if (x) { playRymAlbum(x.slug); return hopRym(x.slug, null, byItself); } } // Only RYM: a song from before is followed by albums
  if (stay) return nextBy(true);
  if (!autoStep(byItself)) nextSong(true);
}
function rymNext(g, a, on) { // rym.js asks: an album ended, or Next was pressed. true: this is what follows; false: the genre's next album
  if (queue.length) return runQueue(on !== undefined);
  if (on === false) return false; // Stop after this one
  if (nextKind === "genre") return false;
  if (nextKind === "artist") {
    const f = fold(a.artist || ""), all = byThem(f).filter(x => x.play), n = all[(all.findIndex(x => x.f === fold(a.album || "")) + 1) % (all.length || 1)];
    if (!IX) { loadIndex().catch(() => {}); return false; }
    if (!n || fold(a.album || "") === n.f) return false;
    playRymAlbum(n.at[0].g.slug, albumKey(n.at[0].g.slug, n)); return true;
  }
  const o = rymAt.get(g.slug), n = o && nextGenre(o.g); if (!n || !playsAlbums(n)) return false;
  wentTo(o.g, n); playRymAlbum(twins.get(n.i).slug); hopRym(twins.get(n.i).slug, g.slug, on !== undefined); return true;
}
// ---- the bar's card, and the menu it opens
const canNext = s => s.want || s.yt || SP.on() && !s.url || s.preview || s.url || s.spare;
function comingUp(n) { // -> [{ title, sub, run }] what follows the queue, as far as it is known
  if (rymBar()) {
    const x = window.RYMMode && RYMMode.now(); if (!x || nextKind === "artist") return [];
    if (stepsNow()) { const o = rymAt.get(x.slug), m = o && nextGenre(o.g); return m ? [{ title: "Albums from " + m.genre, sub: "", run: () => rymNext({ slug: x.slug }, x) }] : []; }
    return RYMMode.ahead(n).map(a => ({ title: a.album, sub: a.artist, run: () => RYMMode.playOn(x.slug, a.key) }));
  }
  const g = playing, out = []; if (!g || dockG() !== g) return out;
  if (stay) { const p = g.by && g.by.get(byKey(artistOf(g))), l = p && p.list; if (l) for (const x of after(l, l.findIndex(x => sameSong(x, g)))) { if (out.length === n) break; if (!heardBy.has(x.track_id)) out.push({ title: x.track, sub: x.artist, run: () => playBy(g, x) }); } return out; }
  const left = stepsNow() ? Math.max(0, stepAfter() - (ranIn === g ? ran : 0)) : n, list = g.songs || [];
  for (let k = 1; k < list.length && out.length < Math.min(n, left); k++) { const at = (g.at + k) % list.length, x = list[at]; if (canNext(x) && !(g.played && g.played.has(x.track_id))) out.push({ title: x.track || "A song by " + x.artist, sub: x.artist, run: () => x.want ? playArtist(g, x.artist) : playSong(g, list.indexOf(x)) }); }
  if (stepsNow() && out.length < n) { const m = nextGenre(g); if (m) out.push({ title: m.genre, sub: "Genre", run: () => { wentTo(g, m); hopTo(m); } }); }
  return out;
}
const nowBy = () => { const x = rymBar() && window.RYMMode && RYMMode.now(); return x ? [x.genre, x.artist] : playing ? [playing.genre, artistOf(playing)] : ["", ""]; };
function showUpNext() {
  const b = $("upNext"), on = !soundBar() && (rymBar() ? !!(window.RYMMode && RYMMode.now()) : !!playing); let first = null;
  if (!on) { if (!$("nextMenu").hidden) nextMenu(false); }
  try { first = queue[0] || (fwd.length && !rymBar() ? { title: "the song you stepped back from" } : comingUp(1)[0]); } catch {} // also early on, before everything is ready
  const say = !keep && !queue.length ? "Nothing" : first ? first.title + (first.sub && first.sub !== "Genre" ? ", " + first.sub : "") : "more " + (stay ? "by them" : "like this"), how = queue.length ? `${queue.length} in the queue` : !keep ? "Stopping after this" : NEXT[nextKind].how(...nowBy());
  b.disabled = !on; $("upTxt").textContent = on ? "Next: " + say : "What plays next"; $("upHow").textContent = on ? how : NEXT[nextKind].how("", "");
  b.setAttribute("aria-label", on ? `Next: ${say}. ${how}. Change what plays next` : "What plays next");
  if (!$("nextMenu").hidden) drawNext();
}
// ---- the sleep timer: everything pauses at a time you set
let sleepAt = 0, sleepT = 0;
const clock = t => new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
function setSleep(min) {
  sleepAt = min ? Date.now() + min * 60000 : 0; clearInterval(sleepT); if (min) sleepT = setInterval(sleepLook, 1000);
  SpotifyLink.toast(min ? `Pausing at ${clock(sleepAt)}` : "The sleep timer is off"); showUpNext();
}
function sleepLook() { // by the clock, so a computer that slept still stops on time
  if (!sleepAt || Date.now() < sleepAt) return;
  sleepAt = 0; clearInterval(sleepT);
  if (!$("dPlay").getAttribute("aria-label").startsWith("Play") || soundBar()) { if (soundBar()) { if (window.EN_REALM) EN_REALM.pause(); } else if (rymBar()) RYMMode.toggle(); else pauseAll(); }
  SpotifyLink.toast("The sleep timer paused it"); syncPlay(); showUpNext();
}
function nextMenu(open) { const m = $("nextMenu"); m.hidden = !open; $("upNext").setAttribute("aria-expanded", open); if (open) { drawNext(); const b = m.querySelector("[aria-checked=true]"); if (b) b.focus({ preventScroll: true }); } }
function drawNext() {
  const m = $("nextMenu"), by = nowBy(), had = m.contains(document.activeElement) && document.activeElement.dataset.k;
  const row = (k, icon, name, say, on, fn) => { const b = el("button", { role: "menuitemradio", ariaChecked: String(on) }, ic(icon), el("span", {}, el("strong", { textContent: name }), el("small", { textContent: say })), on ? el("b", { textContent: "✓", ariaHidden: "true" }) : null); b.setAttribute("aria-checked", on); b.dataset.k = k; b.onclick = fn; return b; };
  const kinds = Object.keys(NEXT).filter(k => k !== "place" || nextPlace);
  const after = el("select", { ariaLabel: "Move on after" }, ...[1, 2, 3, 5, 10].map(v => new Option(v === 1 ? "every song" : `${v} songs`, v))); if (![...after.options].some(o => +o.value === autoN)) after.append(new Option(autoN + " songs", autoN)); after.value = autoN;
  after.onchange = () => { autoN = +after.value; try { localStorage.setItem("en-auto-n", autoN); } catch {} GistSync.changed(); showUpNext(); };
  const line = (x, i, mine) => { const b = el("button", { className: "qrow" }, el("span", {}, el("strong", { textContent: x.title }), x.sub ? el("small", { textContent: x.sub }) : null)); b.title = "Play it now"; b.onclick = () => { if (mine) queue.splice(i, 1); anew(x.run); showUpNext(); };
    const act = (icon, label, fn) => { const y = el("button", { className: "btn icon bare", ariaLabel: `${label}: ${x.title}`, title: label }, ic(icon)); y.onclick = fn; return y; };
    return el("div", { className: "qline" }, b, mine && i ? act("up", "Sooner", () => { queue.splice(i - 1, 0, queue.splice(i, 1)[0]); showUpNext(); }) : null, mine ? act("x", "Take it out of the queue", () => { queue.splice(i, 1); showUpNext(); }) : null); };
  const next = keep ? comingUp(3) : [], empty = el("button", { className: "link", textContent: "Empty it" }); empty.onclick = () => { queue = []; showUpNext(); };
  m.replaceChildren(el("h3", { textContent: "What plays next" }), el("div", { role: "group" }, ...kinds.map(k => row(k, NEXT[k].icon, NEXT[k].name(...by), NEXT[k].say(), keep && nextKind === k, () => setNext(k, { place: k === "place" ? nextPlace : "" }))),
    row("off", "no", "Stop after this one", "Nothing follows by itself", !keep, () => setKeep(!keep))),
    ...(keep && stepsNow() && nextKind !== "any" && !rymBar() ? [el("label", { className: "after" }, "Move on after", after)] : []),
    ...(queue.length ? [el("div", { className: "qhead" }, el("h4", { textContent: "In the queue" }), empty), ...queue.map((x, i) => line(x, i, true))] : []),
    ...(next.length ? [el("div", { className: "qhead" }, el("h4", { textContent: queue.length ? "Then" : "Coming up" })), ...next.map((x, i) => line(x, i))] : []));
  const nap = el("select", { ariaLabel: "Sleep timer" }, new Option(sleepAt ? `Pausing at ${clock(sleepAt)}` : "Off", "", true, true), ...(sleepAt ? [new Option("Turn it off", "0")] : []), ...[15, 30, 45, 60, 90, 120].map(v => new Option(`In ${v} minutes`, v)));
  nap.onchange = () => setSleep(+nap.value); m.append(el("label", { className: "after" }, "Sleep timer", nap));
  if (had) { const b = m.querySelector(`[data-k="${had}"]`); if (b) b.focus({ preventScroll: true }); }
}
$("upNext").onclick = () => { const open = $("nextMenu").hidden; closeMenus(); nextMenu(open); if (open && stay && playing) artistSongs(playing, artistOf(playing)).then(() => { if (!$("nextMenu").hidden) drawNext(); }, () => {}); };
function ended() { if (keep || queue.length) goNext(true); else if (story) storyNext(); }
audio.addEventListener("playing", () => { if (full && !bridge) audio.pause(); else if (!full) began(); }); // a preview that got going after another player took over
["play", "pause", "ended"].forEach(t => audio.addEventListener(t, () => {
  syncPlay(); if (t === "ended" && (!full || bridge && !eng.begun())) { bridge = false; ended(); } // a preview ended, or the one filling in for a whole song that never began
  if (t === "play" && !beat) beat = requestAnimationFrame(pulse);
}));
for (const E of [SP, YTP]) {
  E.onchange = () => { if (!full || eng !== E) { if (!E.paused()) E === YTP ? YTP.stop() : SP.pause(); return; } /* one told to stop that started anyway, after a quick change of song */ if (!E.paused()) { if (E.begun()) { endBridge(); began(); } if (!beat) beat = requestAnimationFrame(pulse); } syncPlay(); };
  E.onended = () => { if (full && eng === E) ended(); };
}
SP.onfail = () => { if (full && eng === SP && playing) { if (YTP.on() || playing.full) { say("Spotify didn't start this one here, so it comes from YouTube."); ytStart(playing, true); } else { say("Spotify didn't start this one here. Playing the 30-second preview."); clip(playing); } syncPlay(); } }; // Spotify can't play it here: YouTube, else the preview
YTP.onfail = () => { if (full && eng === YTP && playing) { if (playing.yt) missed(playing, playing.track_id); else { say("YouTube won't play this video here. Playing the 30-second preview."); clip(playing); } syncPlay(); } }; // the video won't play here: the preview, or the next song
SP.onask = () => { if (full && eng === SP && playing) say(bridge ? "Press play on the Spotify card for the whole song. The preview plays until then." : "Press play on the Spotify card to start."); };
SP.onshort = () => { // Spotify's player only gives previews in this browser: whole songs from YouTube instead, from now on
  const g = playing;
  if (!YTP.ready()) { if (g && g.full && full && eng === SP) { SP.pause(); say("Spotify only gives previews in this browser, so this one comes from YouTube."); ytStart(g); } return; }
  setShort(true);
  if (g && full && eng === SP) { SP.pause(); say("Spotify only gives previews in this browser (not logged in to Spotify here?), so whole songs come from YouTube."); ytStart(g); }
};
SP.onrelogin = was => { const g = playing; SpotifyEmbed.reset(); setShort(false); if (g && full && eng === SP) { if (was) start(g); else playing = null; } syncPlay(); };
SP.onswitch = YTP.onswitch = () => { // Spotify or YouTube turned on or off: the song playing starts again the new way
  setShort(false); const g = playing; if (!g) return;
  const was = !isPaused(); pauseAll(); YTP.stop(); full = false;
  if (was) start(g); else playing = null; syncPlay(); if (S.sel) showSongs(S.sel);
};
new MutationObserver(() => { // YouTube's player shows in the bar, which grows to hold it
  const on = !$("ytCard").hidden; if (on === document.body.hasAttribute("data-yt")) return;
  document.body.toggleAttribute("data-yt", on); $("ytFold").hidden = !on; sizeWave(); layout(true);
}).observe($("ytCard"), { attributes: true, attributeFilter: ["hidden"] });
function setYtFold(on) { // the video folded away: the song plays on, the bar is its usual size
  document.body.toggleAttribute("data-ytfold", on); try { localStorage.setItem("en-ytfold", on ? "1" : "0"); } catch {}
  const t = on ? "Show the video" : "Fold the video away"; $("ytFold").setAttribute("aria-label", t); $("ytFold").title = t;
  if (document.body.hasAttribute("data-yt")) { sizeWave(); layout(true); }
}
try { setYtFold(localStorage.getItem("en-ytfold") === "1"); } catch {}
$("ytFold").onclick = () => setYtFold(!document.body.hasAttribute("data-ytfold"));
$("ytToPreview").onclick = () => { const g = playing; if (g) { clip(g); syncPlay(); } };
$("spBtn").addEventListener("click", () => YTP.render()); // fresh counts each time the dialog opens
function setKeep(v) {
  keep = v; try { localStorage.setItem("en-keep", v ? "1" : "0"); } catch {} GistSync.changed();
  if (window.EN_REALM) EN_REALM.showKeep(); // one setting for songs, albums and sounds
  showUpNext();
}
$("skip").onclick = () => dockG() || rymBar() || queue.length ? goNext() : surprise(); setKeep(keep);
$("dDice").onclick = () => surprise(true);
let beat = 0;
function pulse() { // runs only while something is playing
  beat = 0;
  if (an) {
    an.getByteFrequencyData(freq); an.getByteTimeDomainData(wav);
    let s = 0; for (const v of wav) s += (v - 128) ** 2;
    if (!full && audio.duration && !audio.paused) { const n = Math.min(BARS - 1, Math.floor(audio.currentTime / audio.duration * BARS)); peaks[n] = Math.max(peaks[n], Math.min(1, Math.sqrt(s / wav.length) / 42 / Math.max(.15, audio.volume))); }
  }
  drawWave(); if (S.view === "map") paintFx();
  if (!isPaused() && !document.hidden) beat = full ? setTimeout(pulse, 250) : requestAnimationFrame(pulse); // a whole song has no waveform to follow, only the time: four times a second will do
}
document.addEventListener("visibilitychange", () => { if (!document.hidden && !isPaused() && !beat) beat = requestAnimationFrame(pulse); });
const wc = $("wave").getContext("2d");
function sizeWave() { const c = $("wave"), r = devicePixelRatio || 1; c.width = Math.round(c.clientWidth * r); c.height = Math.round(c.clientHeight * r); drawWave(); }
const mmss = s => Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");
let seeking = false;
function drawRymWave() { // RYM mode, an album from YouTube: the whole album as one line, a mark where each song starts
  const c = $("wave"), w = c.width, h = c.height, css = getCSS(), pr = window.RYMMode && RYMMode.progress && RYMMode.progress();
  wc.clearRect(0, 0, w, h);
  $("tPos").textContent = pr ? rymClock(pr.pos) : ""; $("time").textContent = pr ? rymClock(pr.dur) : "";
  $("seek").disabled = !pr;
  if (!w) return;
  const at = pr ? pr.pos / pr.dur : 0, bw = w / BARS, slim = c.clientHeight < 10, cuts = pr ? pr.marks.map(m => m / pr.dur) : [];
  if (slim) { wc.fillStyle = css.rest; wc.fillRect(0, 0, w, h); wc.fillStyle = css.accent; wc.fillRect(0, 0, w * at, h); }
  else for (let i = 0; i < BARS; i++) { // a bar a step, taller where a song starts
    const lo = i / BARS, hi = (i + 1) / BARS, cut = cuts.some(m => m >= lo && m < hi), on = (i + .5) / BARS <= at, H2 = cut ? h * .9 : bw * .5;
    wc.fillStyle = on ? css.accent : css.rest; wc.beginPath(); wc.roundRect(i * bw + bw * .22, (h - H2) / 2, bw * .56, H2, bw * .28); wc.fill();
  }
  if (slim && cuts.length) { wc.fillStyle = css.base || "#000"; for (const m of cuts) wc.fillRect(Math.round(m * w) - 1, 0, 2, h); }
  if (!seeking) $("seek").value = at * 1000;
  const s = pr && pr.song; $("seek").setAttribute("aria-valuetext", pr ? rymClock(pr.pos) + (s ? `, song ${s.n} of ${s.of}` : "") : "");
}
const rymClock = s => (s >= 3600 ? Math.floor(s / 3600) + ":" + String(Math.floor(s / 60) % 60).padStart(2, "0") : Math.floor(s / 60)) + ":" + String(Math.floor(s % 60)).padStart(2, "0");
setInterval(() => { if (rymBar() && document.body.hasAttribute("data-yt") && !document.hidden) drawWave(); }, 500);
function drawWave() { // the preview's own waveform, drawn as it is heard
  if (rymBar()) return drawRymWave();
  const c = $("wave"), w = c.width, h = c.height, css = getCSS(), live = dockG() === playing && dur(), at = live ? Math.min(1, pos() / dur()) : 0;
  wc.clearRect(0, 0, w, h);
  if (!w) return;
  const bw = w / BARS, slim = c.clientHeight < 10;
  if (slim) { wc.fillStyle = css.rest; wc.fillRect(0, 0, w, h); wc.fillStyle = css.accent; wc.fillRect(0, 0, w * at, h); }
  else for (let i = 0; i < BARS; i++) {
    const on = (i + .5) / BARS <= at, H2 = Math.max(bw * .5, (live ? peaks[i] : 0) * h);
    wc.fillStyle = on ? css.accent : css.rest; wc.beginPath(); wc.roundRect(i * bw + bw * .22, (h - H2) / 2, bw * .56, H2, bw * .28); wc.fill();
  }
  if (!seeking) $("seek").value = at * 1000;
  $("tPos").textContent = live ? mmss(pos()) : ""; $("time").textContent = live ? mmss(dur()) : "";
}
audio.addEventListener("timeupdate", () => { if (!beat) drawWave(); });
$("seek").oninput = e => { seeking = true; if (!full && audio.duration && dockG() === playing) audio.currentTime = e.target.value / 1000 * audio.duration; drawWave(); };
$("seek").onchange = e => { seeking = false; if (rymBar()) { const pr = window.RYMMode && RYMMode.progress && RYMMode.progress(); if (pr) RYMMode.seek(e.target.value / 1000 * pr.dur); return drawWave(); } if (full && !bridging() && dur() && dockG() === playing) eng.seek(e.target.value / 1000 * dur()); drawWave(); };

function showCard(on) { // Spotify's player must be seen whole while it is the one playing
  if (on === document.body.hasAttribute("data-card")) return;
  document.body.toggleAttribute("data-card", on); sizeWave(); layout(true);
}
window.EN_DOCK = { card: on => showCard(on) }; // RYM mode's album players use the bar's card the same way
const dockG = () => playing || S.sel;
const lastHeard = () => hist.find(h => !h.kind && h.track && bySlug.has(h.g)); // before anything plays: the bar offers where you left off
const isOn = g => !!g && playing === g && !isPaused();
function nowText(title, by, genre, kind) { // the bar's words: the song or album, who it is by, and the genre it belongs to
  $("dTrack").textContent = $("dTrack").title = title; $("dArtist").textContent = by; $("dArtist").disabled = !genre; $("dArtist").title = genre && by ? "More by " + by : "";
  $("dGenre").textContent = genre; $("dGenre").hidden = !genre; $("dGenre").title = genre ? "Show " + genre : "";
}
$("dArtist").onclick = () => { const by = $("dArtist").textContent, one = by.split(/, | & | feat\.? /)[0]; openPage("who", findArtist(by) || !findArtist(one) ? by : one); };
const markOn = box => box.querySelectorAll(".hrow").forEach(r => { if (!r._on) return; const on = r._on(); r.classList.toggle("on", on); r._ic.setAttribute("href", on ? "#i-pause" : "#i-play"); });
function syncPlay() {
  markOn($("detail")); if (libOpen) markOn($("libWrap"));
  document.body.dataset.bar = soundBar() ? "sound" : rymBar() ? "rym" : "song";
  if (soundBar()) { showUpNext(); setAccent(); showCard(false); $("ytCard").hidden = true; return mediaSync(); } // realms.js draws the bar
  if (rymBar()) return rymDock();
  const g = dockG(), on = isOn(g), last = !g && lastHeard();
  showCard(full && eng === SP && SP.card() && g === playing);
  $("ytCard").hidden = !(full && eng === YTP && playing); // YouTube's player is shown whenever it is the one in use
  $("ytToPreview").hidden = !!(playing && playing.yt); // a video picked by hand has no preview to fall back on
  setIc("dPlayIc", on ? "pause" : "play"); $("dPlay").setAttribute("aria-label", on ? "Pause" : "Play");
  $("dTile").disabled = !g && !last; $("seek").disabled = !g; $("skip").disabled = false; $("prev").disabled = !back.length; { const t = fwd.length ? "Next: the song you stepped back from" : "Next"; $("skip").setAttribute("aria-label", t); $("skip").title = t + " (J)"; if (fwd.length) $("skip").disabled = false; }
  nowText(g ? failed === g ? offAt ? g.track : "This song can't be played" : failed === "blocked" && g === playing ? "Press play to start" : g.track : last ? last.track : "Pick a genre, any genre", g ? g.artist : last ? last.artist : "or press play for a surprise", g ? g.genre : last ? last.genre : "");
  petals($("dPetal"), g || last ? SOUND.map(d => (g || bySlug.get(last.g))[d]) : [70, 45, 85, 55, 65], "currentColor");
  $("dTile").setAttribute("aria-label", g ? "Show " + g.genre : last ? "Show " + last.genre : "Nothing playing");
  const b = $("playBtn");
  if (b) { const o = isOn(S.sel); b.replaceChildren(ic(o ? "pause" : "play"), o ? "Pause" : "Play " + (S.sel ? S.sel.genre : "")); b.setAttribute("aria-label", o ? "Pause" : "Play"); }
  const e = $("playErr"); if (e) e.hidden = !(failed && failed === S.sel);
  document.querySelectorAll(".row .play").forEach(x => x.firstChild.firstChild.setAttribute("href", isOn(x._g) ? "#i-pause" : "#i-play"));
  SpotifyLink.focus(S.sel || playing); syncSave(); markSongs(); markFree(); setAccent(); drawWave(); if (S.view === "map") paintFx();
  showWhy(); mediaSync(); showUpNext();
}
// ---------- the browser's own media controls: media keys, Chrome's media button, a phone's lock screen
const MS = "mediaSession" in navigator ? navigator.mediaSession : null;
let msKey = "";
function mediaSync() {
  if (!MS) return;
  const snd = soundBar() && window.EN_REALM ? EN_REALM.now() : null, rym = soundBar() || rymBar(), n = snd ? { album: snd.title, artist: snd.by, genre: snd.where, playing: snd.playing } : rymBar() && window.RYMMode && RYMMode.now(), g = rym ? null : dockG();
  const title = rym ? n && n.album : g && g.track, artist = rym ? n && n.artist : g && g.artist, album = rym ? n && n.genre : g && g.genre;
  const key = [title, artist, album].join("|");
  if (key !== msKey) { msKey = key; try { MS.metadata = title ? new MediaMetadata({ title, artist: artist || "", album: album || "", artwork: [{ src: "icon-192.png", sizes: "192x192", type: "image/png" }, { src: "icon-512.png", sizes: "512x512", type: "image/png" }] }) : null; } catch {} }
  try { MS.playbackState = !(title) ? "none" : (rym ? n && n.playing : isOn(g)) ? "playing" : "paused"; } catch {}
  mediaPlace();
}
// what the bar plays, whoever plays it: [where, how long], or null when it can't be told (a radio station), and a jump in it
const barTime = () => {
  if (soundBar()) return window.EN_REALM ? EN_REALM.time() : null;
  if (rymBar()) { const pr = window.RYMMode && RYMMode.progress && RYMMode.progress(); return pr && pr.dur ? [pr.pos, pr.dur] : null; }
  return playing && dur() > 0 && isFinite(dur()) ? [pos(), dur()] : null;
};
function barSeek(s) {
  if (soundBar()) { if (window.EN_REALM) EN_REALM.seek(s); } else if (rymBar()) { if (window.RYMMode && RYMMode.seek) RYMMode.seek(s); } else if (full && !bridging() && dur()) eng.seek(s); else if (!full) audio.currentTime = s;
  setTimeout(mediaPlace, 400);
}
const jump = d => { const t = barTime(); if (t) barSeek(Math.max(0, Math.min(t[1] - 1, t[0] + d))); };
function mediaPlace() { // the computer's own media panel shows how far it is
  if (!MS || !MS.setPositionState) return;
  const t = barTime(); try { t ? MS.setPositionState({ position: Math.min(t[0], t[1]), duration: t[1], playbackRate: 1 }) : MS.setPositionState(); } catch {}
}
setInterval(() => { if (MS && MS.playbackState === "playing") mediaPlace(); }, 5000);
if (MS) {
  const SND = { dPlay: "rPlay", skip: "rNext", prev: "rPrev" }, click = (id, want) => () => { const b = $(soundBar() ? SND[id] : id); if (b && !b.disabled && !b.hidden && (!want || b.getAttribute("aria-label").startsWith(want))) b.click(); }; // want: a Pause from the lock screen or a headphone never starts what is already paused
  for (const [what, fn] of [["play", click("dPlay", "Play")], ["pause", click("dPlay", "Pause")], ["nexttrack", click("skip")], ["previoustrack", click("prev")],
    ["seekto", d => barSeek(d.seekTime)], ["seekbackward", d => jump(-(d.seekOffset || 10))], ["seekforward", d => jump(d.seekOffset || 10)]])
    try { MS.setActionHandler(what, fn); } catch {}
}
// ---------- favorites: genres and songs, kept in this browser only
const favLoad = k => { try { const v = JSON.parse(localStorage.getItem(k)); return Array.isArray(v) ? v : []; } catch { return []; } };
let favG = favLoad("en-fav-genres"), favS = favLoad("en-fav-songs");
const songKey = g => g.track_id || g.page || `${g.artist}|${g.track}`;
const rymHeart = g => { const x = twins.get(g.i); return x && window.RYMMode && RYMMode.isFav("g|" + x.slug) ? "g|" + x.slug : ""; }; // kept as RYM's genre, which is the same one
const isFavG = g => favG.includes(g.slug) || !!rymHeart(g), favAt = g => favS.findIndex(s => s.id === songKey(g));
const ytFind = g => "https://www.youtube.com/results?search_query=" + encodeURIComponent(`${g.artist} ${g.track}`);
const spFind = g => "https://open.spotify.com/search/" + encodeURIComponent(`${g.artist} ${g.track}`);
function ytDownload(g, a) { // with Audio Grabber: search and save; otherwise follow the normal search link
  a.addEventListener("click", e => { if (AudioGrabber.download(g)) e.preventDefault(); });
  return a;
}
function favSave() {
  favKeep(); GistSync.changed();
}
function favKeep() {
  try { localStorage.setItem("en-fav-genres", JSON.stringify(favG)); localStorage.setItem("en-fav-songs", JSON.stringify(favS)); } catch {}
  syncFav();
}
const redraw = () => { if (S.sel) renderDetail(S.sel); else if (S.pg) drawPage(); if (libIs("saved")) renderFavList(); syncPlay(); }; // after an Undo: the hearts on the page behind it
function favGenre(g) {
  const on = isFavG(g), as = rymHeart(g); favG = on ? favG.filter(k => k !== g.slug) : [g.slug, ...favG]; if (as) dropKept("en-rym-favs", as); favSave();
  SpotifyLink.toast(on ? `Took ${g.genre} out of your Library` : `Kept ${g.genre} in your Library`, false, on && (() => { if (!isFavG(g)) { favGenre(g); redraw(); } }));
}
function favSong(g, onlyAdd) { // the S key only adds; the buttons add or take out
  const at = favAt(g);
  if (at >= 0) { if (onlyAdd) return SpotifyLink.toast("Already in your Library."); const [was] = favS.splice(at, 1); favSave(); SpotifyLink.unlike(g); return SpotifyLink.toast(`Took “${g.track}” out of your Library`, false, () => { if (favS.some(o => o.id === was.id)) return; favS.splice(Math.min(at, favS.length), 0, was); favSave(); redraw(); }); }
  const { track, artist, track_id, url, page, preview, spare, via } = g;
  favS.unshift({ id: songKey(g), track, artist, of: artistOf(g), track_id, url, page, preview, spare, via, g: g.slug, genre: g.genre });
  favSave(); SpotifyLink.toast(`Kept “${track}” by ${artist} in your Library`);
}
// artists and places: { k: "who|name" or "in|name", n: name }
let favP = favLoad("en-fav-pages");
const pageKey = (k, n) => k + "|" + fold(n), isFavP = (k, n) => favP.some(f => f.k === pageKey(k, n));
function favPage(k, n) {
  const on = isFavP(k, n), key = pageKey(k, n); favP = on ? favP.filter(f => f.k !== key) : [{ k: key, n }, ...favP];
  try { localStorage.setItem("en-fav-pages", JSON.stringify(favP)); } catch {}
  GistSync.changed(); if (libIs("saved")) renderFavList(); SpotifyLink.toast(on ? `Took ${n} out of your Library` : `Kept ${n} in your Library`, false, on && (() => { if (!isFavP(k, n)) { favPage(k, n); redraw(); } }));
}
function heartBtn(on, name, fn) { // the one heart, on any page and row
  const b = el("button", { className: "btn icon bare fav" }, ic("heart")), set = v => { b.setAttribute("aria-pressed", v); b.title = v ? "In your Library. Press to take it out" : "Keep it in your Library"; b.setAttribute("aria-label", v ? `Take ${name} out of your Library` : `Keep ${name} in your Library`); };
  set(!!on()); b.onclick = e => { e.stopPropagation(); fn(); set(!!on()); }; return b;
}
SpotifyLink.elsewhere = g => favSong(g, true); // the S key and the heart, for a song that isn't on Spotify
function syncFav() {
  const g = S.sel, st = $("gFav");
  if (g && st) { const on = isFavG(g); st.setAttribute("aria-pressed", on); st.title = on ? "In your Library. Press to take it out" : "Keep this genre in your Library"; st.setAttribute("aria-label", st.title); }
  if (g) showFavBox(g);
  syncSave();
  if (libIs("saved")) renderFavList();
}
// one way to keep a song: the heart. It goes in the Library, and also in Spotify's Liked Songs when Spotify is linked
function keepSong(g, onlyAdd) {
  const add = favAt(g) < 0, st = SpotifyLink.status(g);
  if (!add && onlyAdd) return SpotifyLink.toast("Already in your Library.");
  favSong(g);
  if (add && !st.saved && !st.working) SpotifyLink.like(g);
}
function heartTitle(g) {
  const on = favAt(g) >= 0, st = SpotifyLink.status(g);
  return on ? "In your Library. Press to take it out" : "Keep this song in your Library" + (st.linked ? " and Spotify's Liked Songs" : "") + " (S)";
}
function showFavBox(g) { // under the genre's song: where else to look for a song that isn't on Spotify
  const box = $("favBox"); if (!box || S.sel !== g) return;
  const off = SpotifyLink.status(g).none, ext = (t, href, icon = "out") => el("a", { className: "ext", href, target: "_blank", rel: "noopener" }, ic(icon), t);
  box.replaceChildren(...(off ? [el("p", { className: "quiet", textContent: "This song isn't on Spotify. Look for it elsewhere:" }), el("div", { className: "where" }, ytDownload(g, ext("Find & download on YouTube", ytFind(g), "down")), ext("Look for it on Spotify", spFind(g)))] : []));
}
// ---------- the Library: everything you kept, whatever it is, as one list with a kind and a search. RYM's are kept by rym.js
// ("en-rym-favs") and the Sounds' by realms.js ("en-realm-favs").
let favKind = "all", favQ = "";
const FAV_KINDS = [["all", "Everything"], ["songs", "Songs"], ["genres", "Genres"], ["albums", "Albums"], ["artists", "Artists"], ["sounds", "Sounds"], ["places", "Places"]];
const favFold = s => String(s || "").toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "");
const REALM_NAMES = { animals: "Animals", languages: "Languages and voices", earth: "Earth", places: "Radio", instruments: "Instruments" };
function openRymFav(f) { openRym(f.slug, f.album != null ? f.k : null, f.album != null); } // its genre's page; an album also plays
function openSoundFav(f) {
  closeLib(); if (window.RYMMode) RYMMode.close();
  loadRealms().then(() => EN_REALM.openFav(f), () => SpotifyLink.toast("Couldn't load that part of the page. Try again in a moment.", true));
}
function dropKept(key, k) { // takes a RYM or Sounds favorite out, and tells its page
  try { localStorage.setItem(key, JSON.stringify(favLoad(key).filter(f => f.k !== k))); } catch {}
  GistSync.changed(); dispatchEvent(new Event("en-synced"));
}
addEventListener("en-favs", () => { if (libIs("saved")) renderFavList(); });
window.EN_FAVS = { show: kind => { if (kind) favKind = kind; openLib("saved"); } };
function renderFavs() {
  const q = el("input", { type: "search", className: "favQ", placeholder: "Search your Library", value: favQ, ariaLabel: "Search your Library" });
  q.oninput = () => { favQ = q.value; renderFavList(); };
  const kinds = el("div", { id: "favKinds", className: "pills favKinds", role: "group", ariaLabel: "Show" });
  const all = el("button", { id: "favPlay", className: "btn solid" }, ic("play"), "Play everything saved"); all.onclick = playSaved;
  const phone = el("button", { className: "link libPhone", textContent: "Copy for the phone app" }); // the Jelly Star app's "Bring your Library over" reads this
  phone.onclick = () => {
    const text = JSON.stringify({ v: 1, g: favG, s: favS.filter(s => s.preview || s.url).map(s => ({ t: s.track, a: s.artist, p: s.preview || "", u: s.url || "", g: s.g })) });
    navigator.clipboard.writeText(text).then(() => SpotifyLink.toast("Copied. Send it to your phone and paste it in the app's Library, under Bring your Library over."), () => SpotifyLink.toast("Couldn't copy. Try again.", true));
  };
  $("libPlay").replaceChildren(all); $("favBody").replaceChildren(el("div", { className: "libBar" }, kinds, q), el("div", { id: "favList" }), ...(favG.length || favS.length ? [phone] : []),
    el("p", { className: "note", textContent: GistSync.status().google ? "Your Library is kept in this browser and with your Google sign-in, for your other devices. Songs on Spotify can also be saved to your Spotify library." : GistSync.status().linked ? "Your Library is kept in this browser and in your private gist on GitHub. Songs on Spotify can also be saved to your Spotify library." : "Your Library is kept in this browser only, on this device. Songs on Spotify can also be saved to your Spotify library." }));
  renderFavList();
}
const songRow = (s, more) => { const g = bySlug.get(s.g); return { kind: "songs", icon: "play", color: g ? g.color : "", title: s.track, sub: ["Song", s.artist, s.genre, more].filter(Boolean).join(" · "), play: g ? () => playFav(s) : null, on: () => isOn(g) && (g.track_id && g.track_id === s.track_id || !!g.page && g.page === s.page),
  heart: heartBtn(() => favS.some(o => o.id === songKey(s)), `“${s.track}”`, () => keepSong({ ...s, slug: s.g })), s }; };
const libAlbum = (f, more) => { const a = IX && IX.albums.find(x => x.f === fold(f.album) && x.fa === fold(f.artist || "")), k = f.k && f.k[0] === "a" ? f.k : albumKey(f.slug, f);
  return { kind: "albums", icon: "disc", color: rymColor(f.slug), title: f.album || "Untitled", sub: ["Album", f.artist, more].filter(Boolean).join(" · "), open: a ? () => openPage("album", a.album, a.artist) : () => openRym(f.slug, k), play: () => playRymAlbum(f.slug, k), on: () => rymBar() && !!window.RYMMode && !!RYMMode.now() && RYMMode.now().playing && RYMMode.now().album === f.album }; };
const libSound = (f, more) => ({ kind: "sounds", icon: f.r, color: REALM_TINT[f.r], title: f.title || "Untitled", sub: [REALM_SAY[f.r] || f.r, f.by, more].filter(Boolean).join(" · "), open: () => openSoundFav({ ...f, play: "" }), play: () => f.play ? loadRealms().then(() => EN_REALM.playFav(f), soundsFail) : playSoundNode({ realm: f.r, id: f.node }) });
function savedRows() { // every kept thing as a row, newest first in its kind
  const dropped = (key, f) => heartBtn(() => favLoad(key).some(x => x.k === f.k), f.title || f.album || f.name, () => dropKept(key, f.k)), rym = favLoad("en-rym-favs"), both = new Set(favG);
  const gs = favG.map(k => bySlug.get(k)).filter(Boolean).map(g => ({ kind: "genres", icon: "map", color: g.color, title: g.genre, sub: ["Genre", ...g.families.slice(0, 2)].join(" · "), find: [...g.families, ...g.regions].join(" "), open: () => goGenre(g), play: () => play(g), on: () => isOn(g), heart: heartBtn(() => isFavG(g), g.genre, () => favGenre(g)) }));
  const rg = rym.filter(f => f.album == null).filter(f => { const o = rymAt.get(f.slug); return !(o && twins.get(o.g.i) === o.r && both.has(o.g.slug)); }).map(f => ({ kind: "genres", icon: "disc", color: rymColor(f.slug), title: f.name, sub: "Genre · RYM", open: () => openRym(f.slug), play: () => playRymAlbum(f.slug), heart: dropped("en-rym-favs", f) }));
  return { songs: favS.map(s => songRow(s)), genres: [...gs, ...rg], albums: rym.filter(f => f.album != null).map(f => ({ ...libAlbum(f, f.year), heart: dropped("en-rym-favs", f) })),
    artists: favP.filter(f => f.k.startsWith("who|")).map(f => ({ kind: "artists", icon: "person", color: "#7a5283", title: f.n, sub: "Artist", open: () => openPage("who", f.n), play: () => playPage("who", f.n), heart: heartBtn(() => isFavP("who", f.n), f.n, () => favPage("who", f.n)) })),
    sounds: favLoad("en-realm-favs").map(f => ({ ...libSound(f), heart: dropped("en-realm-favs", f) })),
    places: favP.filter(f => f.k.startsWith("in|")).map(f => ({ kind: "places", icon: "pin", color: "#5f640c", title: f.n, sub: "Place", open: () => openPage("in", f.n), play: () => playPage("in", f.n), heart: heartBtn(() => isFavP("in", f.n), f.n, () => favPage("in", f.n)) })) };
}
function playPage(k, n) { // an artist or a place, without opening its page
  const fresh = asNew; // from the queue: still so once its page is ready
  Promise.all(pageNeeds(k)).then(() => { const d = { who: whoPage, in: placePage }[k]({ k, id: n, songs: [] }); d.play ? (fresh ? anew(d.play) : d.play()) : SpotifyLink.toast(`Nothing of ${n} plays here yet.`, true); }, () => SpotifyLink.toast("Couldn't load that. Try again in a moment.", true));
}
function mixed(lists) { const out = []; for (let i = 0; lists.some(l => i < l.length); i++) for (const l of lists) if (i < l.length) out.push(l[i]); return out; } // a bit of each kind in turn
const libRow = x => { const row = hitRow(x); if (x.s) row.append(ytDownload(x.s, el("a", { className: "btn icon bare hget", href: ytFind(x.s), target: "_blank", rel: "noopener", ariaLabel: `Find and download “${x.title}” on YouTube`, title: "Find and download on YouTube with Audio Grabber" }, ic("down")))); if (x.heart) row.append(x.heart); return row; };
function renderFavList() {
  const box = $("favList"), kinds = $("favKinds"); if (!box) return;
  const rows = savedRows(), t = favFold(favQ.trim()), n = k => k === "all" ? Object.values(rows).reduce((a, l) => a + l.length, 0) : rows[k].length;
  kinds.replaceChildren(...FAV_KINDS.map(([k, name]) => { const b = el("button", { className: favKind === k ? "on" : "" }, name, n(k) ? el("small", { textContent: n(k) }) : null); b.setAttribute("aria-pressed", favKind === k); b.onclick = () => { favKind = k; renderFavList(); }; return b; }));
  $("favPlay").hidden = !n("all");
  const list = (favKind === "all" ? mixed(Object.values(rows)) : rows[favKind]).filter(x => !t || favFold(x.title + " " + x.sub + " " + (x.find || "")).includes(t));
  box.replaceChildren(list.length ? el("div", { className: "librows" }, ...list.map(libRow)) : el("p", { className: "quiet", textContent: t ? "Nothing in your Library matches." : n("all") ? "None yet. Press the heart on one to keep it here." : "Nothing kept yet. Press a heart anywhere, on a genre, a song, an album, an artist, a sound or a place, to keep it here." }));
  markOn(box);
}
function playSaved() { // one after another, in a new order each time
  const list = Object.values(savedRows()).flat().filter(x => x.play && x.kind !== "sounds"), sounds = savedRows().sounds; // a sound plays on by itself: those come last
  for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  queue = [...list, ...sounds].map(x => ({ title: x.title, sub: x.kind === "songs" ? x.s.artist : x.sub.split(" · ")[0], run: x.play })); if (!keep) setKeep(true); runQueue();
}
// ---------- sync: the same Library and settings on every device, by signing in with Google, or the Library alone through
// a private gist on GitHub (sync.js)
const toSync = s => { const { id, track, artist, track_id, url, preview, ...rest } = s; return JSON.parse(JSON.stringify({ ...rest, t: track || "", a: artist || "", i: track_id || "", u: url || "", p: preview || "" })); };
function fromSync(o) {
  const { t, a, i, u, p, ...rest } = o, s = { ...rest, track: t, artist: a };
  if (i) s.track_id = i; if (u) s.url = u; if (p) s.preview = p;
  if (!s.genre) { const g = G.find(x => x.slug === s.g); if (g) s.genre = g.genre; }
  s.id = songKey(s); return s;
}
let syncSetup = false;
// The settings that go along, by the names the phone app also uses. What belongs to one device stays there: the volume, and
// the sign-ins to Spotify and YouTube. They are read from localStorage, so what another tab changed counts too
const lsGet = k => { try { return localStorage.getItem(k); } catch { return null; } }, lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
const lsBool = k => { const v = lsGet(k); return v == null ? null : v !== "0"; };
const SETTINGS = {
  keepPlaying: { get: () => lsBool("en-keep"), set: v => setKeep(!!v) },
  next: { get: () => lsGet("en-next"), set(v) { if (!NEXT[v] || v === "place") return; lsSet("en-next", v); if (nextLens || nextPlace) return; nextKind = v; stay = v === "artist"; if (stay) heardBy.clear(); went.clear(); nextPick = null; showUpNext(); } },
  moveOnAfter: { get: () => +lsGet("en-auto-n") || null, set(v) { autoN = Math.max(1, Math.min(20, +v || 3)); lsSet("en-auto-n", autoN); showUpNext(); } },
  artistOrder: { get: () => lsGet("en-asort"), set(v) { artistSort = v === "old" ? "old" : "known"; lsSet("en-asort", artistSort); if (S.sel) showSongs(S.sel); } },
  theme: { get: () => lsGet("en-theme"), set(v) { if (v !== "light" && v !== "dark") return; lsSet("en-theme", v); document.documentElement.dataset.theme = v; retheme(); } },
  checkNewGenres: { get: () => lsBool("en-auto-check"), set(v) { lsSet("en-auto-check", v ? "1" : "0"); $("autoCheck").checked = !!v; } },
  rymChartsOnly: { get: () => lsBool("en-rym-charts-only"), set: v => lsSet("en-rym-charts-only", v ? "1" : "0") },
  rymPace: { get: () => +lsGet("en-rym-pace") || null, set: v => lsSet("en-rym-pace", v) },
};
let syncTold = false; // said once, not at every try
GistSync.setup({
  read: () => ({ genres: favG.slice(), songs: favS.map(toSync), sounds: favLoad("en-realm-favs"), rym: favLoad("en-rym-favs"), rymAdded: favLoad("en-rym-added"), pages: favP.slice() }),
  write(d) {
    favG = d.genres.slice(); favS = d.songs.map(fromSync); favKeep(); favP = (d.pages || []).slice();
    try { localStorage.setItem("en-realm-favs", JSON.stringify(d.sounds)); localStorage.setItem("en-rym-favs", JSON.stringify(d.rym || [])); localStorage.setItem("en-rym-added", JSON.stringify(d.rymAdded || [])); localStorage.setItem("en-fav-pages", JSON.stringify(favP)); } catch {}
    dispatchEvent(new Event("en-synced")); // realms.js and rym.js read their favorites again
    if (libIs("saved")) renderFavList();
  },
  readSettings: () => Object.fromEntries(Object.entries(SETTINGS).map(([k, s]) => [k, s.get()])),
  writeSettings(d) { for (const k in d) if (SETTINGS[k]) SETTINGS[k].set(d[k]); },
  onchange: st => { if ($("spDialog").open) renderSync(); else if (st.stuck && !syncTold) { syncTold = true; SpotifyLink.toast("Sync has stopped. " + st.error, true); } if (!st.stuck && !st.busy) syncTold = false; if (libIs("saved")) renderFavs(); },
  onfull: () => SpotifyLink.toast("This browser has no room left for the site's data, so what you just kept may be gone when you come back.", true),
});
// Every Noise open in another tab too: what is kept, heard or taken out there counts here at once. Otherwise this tab's next
// heart would write its older list over it, and sync would take the missing ones out on the phone as well
let tabT = 0; const tabKeys = new Set();
addEventListener("storage", e => {
  tabKeys.add(e.key); clearTimeout(tabT); tabT = setTimeout(() => {
    const all = tabKeys.has(null), has = k => all || tabKeys.has(k), fav = ["en-fav-genres", "en-fav-songs", "en-fav-pages", "en-realm-favs", "en-rym-favs"].some(has), past = has("en-history");
    if (past) hist = favLoad("en-history"); if (has("en-heard")) heard = new Set(favLoad("en-heard")); tabKeys.clear();
    if (!fav) { if (past && libIs("history")) renderHist(); return; }
    if (libIs("history")) renderHist(); syncFav(); redraw();
  }, 60);
  if (e.key === "en-fav-genres" || !e.key) favG = favLoad("en-fav-genres"); if (e.key === "en-fav-songs" || !e.key) favS = favLoad("en-fav-songs"); if (e.key === "en-fav-pages" || !e.key) favP = favLoad("en-fav-pages");
  if (e.key === "en-realm-favs" || e.key === "en-rym-favs" || e.key === "en-rym-added" || !e.key) dispatchEvent(new Event("en-synced"));
});
function renderSync() { $("syncHost").replaceChildren(syncBox()); } // in Settings, under Your devices
$("spBtn").addEventListener("click", renderSync);
SpotifyLink.kept = () => favS.map(s => ({ id: s.track_id, title: s.track, artist: s.artist })); // for Settings: put them all in Liked Songs
let signing = false, signSay = "";
function syncBox() {
  const st = GistSync.status(), box = el("div", { id: "syncBox", className: "sync" }), link = (t, fn) => { const b = el("button", { className: "link", textContent: t }); b.onclick = fn; return b; };
  const now = el("button", { className: "link", textContent: st.busy ? "Syncing…" : "Sync now", disabled: st.busy }); now.onclick = () => GistSync.sync();
  const google = el("button", { id: "googleBtn", className: "btn solid", textContent: signing ? "Waiting for Google…" : st.out ? "Sign in again" : "Sign in with Google", disabled: signing });
  google.onpointerenter = google.onfocus = () => GistSync.ready().catch(() => {}); // its window has to open right at the press
  google.onclick = async () => {
    signing = true; signSay = ""; renderSync();
    try { if (await GistSync.signIn()) SpotifyLink.toast("Signed in. Your Library and settings are the same wherever you sign in."); } catch (e) { signSay = e.message; }
    signing = false; renderSync();
  };
  const said = signSay ? [el("p", { className: "err", role: "alert", textContent: signSay })] : [];
  if (st.google) {
    box.append(el("p", { textContent: "Signed in" + (st.email ? " as " + st.email : "") }),
      el("p", { className: "quiet", textContent: `Your Library and settings are the same wherever you sign in: another browser, or the phone app. Last synced ${GistSync.ago(st.last)}. Spotify and YouTube are linked on each device separately.` }),
      ...(st.error ? [el("p", { className: "err", textContent: st.error })] : []), ...said, ...(st.out ? [el("div", { className: "row" }, google)] : []),
      el("div", { className: "where" }, ...(st.out ? [] : [now]), link("Sign out", () => { GistSync.unlink(); renderSync(); SpotifyLink.toast("Signed out. Your Library stays in this browser too."); }),
        ...(st.out ? [] : [link("Delete the online copy", async () => { if (!confirm("Delete the copy of your Library and settings kept with your Google sign-in, and sign out here? What is in this browser stays. A device that is still signed in puts its own copy back, so sign out there first.")) return; try { await GistSync.forget(); SpotifyLink.toast("The online copy is deleted, and you are signed out here."); } catch (e) { signSay = e.message; } renderSync(); })])));
    return box;
  }
  if (st.can) {
    box.append(el("p", { className: "quiet", textContent: st.linked ? "Sign in to take your settings along too, and to add a device without pasting anything. What your gist holds comes along." : "Sign in on each device, and your Library and settings are the same on all of them. Spotify and YouTube stay linked on each device separately." }), el("div", { className: "row" }, google), ...said);
    if (!st.linked) return box;
  }
  box.append(el("h4", { textContent: "Sync through GitHub" }));
  if (st.linked) {
    const code = el("button", { className: "link", textContent: "Copy for the phone's sync" });
    code.onclick = () => navigator.clipboard.writeText(GistSync.phoneCode()).then(() => SpotifyLink.toast("Copied. Paste it in the app: Settings, Sync with the website."), () => SpotifyLink.toast("Couldn't copy. Try again.", true));
    const off = el("button", { className: "link", textContent: "Stop syncing in this browser" }); off.onclick = () => { GistSync.unlink(); renderSync(); };
    box.append(el("p", { className: "quiet", textContent: `Synced with ${st.login ? "@" + st.login + "'s" : "your"} private gist on GitHub, ${GistSync.ago(st.last)}. Genres, songs and saved sounds stay the same here and in the phone app.` }),
      ...(st.error ? [el("p", { className: "err", textContent: st.error })] : []), el("div", { className: "where" }, now, code, off));
    return box;
  }
  if (!syncSetup) {
    const b = el("button", { className: "link", textContent: "Set up sync" }); b.onclick = () => { syncSetup = true; renderSync(); };
    box.append(el("p", { className: "quiet", textContent: "Keep the same Library here and in the phone app, through a private gist on your GitHub account. No other server is involved." }), b);
    return box;
  }
  const inp = el("input", { type: "password", placeholder: "GitHub token (ghp_…)", autocomplete: "off", spellcheck: false, ariaLabel: "GitHub token" });
  const go = el("button", { className: "btn solid", textContent: "Start syncing" }), msg = el("p", { className: "err", hidden: true });
  go.onclick = async () => {
    go.disabled = true; go.textContent = "Connecting…"; msg.hidden = true;
    try { await GistSync.link(inp.value); syncSetup = false; renderSync(); SpotifyLink.toast("Sync is on. Your Library is in your private gist."); }
    catch (e) { msg.textContent = e.message; msg.hidden = false; go.disabled = false; go.textContent = "Start syncing"; }
  };
  const cancel = el("button", { className: "link", textContent: "Cancel" }); cancel.onclick = () => { syncSetup = false; renderSync(); };
  box.append(el("ol", {},
    el("li", {}, el("a", { href: GistSync.tokenUrl, target: "_blank", rel: "noopener", textContent: "Make a GitHub token" }), " with only the ", el("b", { textContent: "gist" }), " box ticked (it is ticked for you). Pick how long it lasts, then press Generate token."),
    el("li", { textContent: "Copy the token and paste it here. It stays in this browser and is sent only to GitHub." }),
    el("li", { textContent: "On the phone, open Settings, Sync with the website, and paste the same token (or the text from Copy for the phone's sync)." })),
    el("div", { className: "row" }, inp, go), msg, cancel);
  return box;
}
let favGo = 0;
function playFav(s) { // a saved song, from favorites or the history: find it in its genre's list, or put it there
  const g = G.find(o => o.slug === s.g); if (!g) return;
  if (inRealm()) toRealm("music");
  if (isOn(g) && g.track_id === s.track_id && !asNew) return play(g);
  const go = ++favGo, t = turn;
  loadSongs(g).then(list => {
    if (go !== favGo || t !== turn) return; // something else was chosen while its list loaded
    let n = list.findIndex(o => o.track_id && o.track_id === s.track_id || o.page && o.page === s.page);
    if (n < 0) { const { id, g: _, genre, t, k, ...song } = s; n = Math.min(g.at + 1, list.length); list.splice(n, 0, song); }
    playSong(g, n); if (S.sel === g) showSongs(g);
  });
}
// ---------- the Library is a place like the map: what you kept, what you heard and what you might like. Pages open beside it
const LIB_TABS = { saved: ["libSaved", "favBody"], history: ["histBtn", "histBody"], foryou: ["forBtn", "forBody"] };
let libTab = "saved", libOpen = false;
const libIs = t => libOpen && libTab === t;
function openLib(t = "saved") {
  hideHits(); closeMenus(); if (inRealm()) toRealm("music");
  libTab = LIB_TABS[t] ? t : "saved"; libOpen = true; $("libPlay").hidden = libTab !== "saved"; document.body.dataset.lib = libTab; $("libWrap").hidden = false; $("favBtn").setAttribute("aria-pressed", "true");
  for (const [k, [tab, pane]] of Object.entries(LIB_TABS)) { $(tab).setAttribute("aria-selected", k === libTab); $(pane).hidden = k !== libTab; }
  ({ saved: renderFavs, history: renderHist, foryou: renderFor })[libTab](); $("libWrap").scrollTop = 0;
  Promise.all([loadIndex(), ...(HAS_RYM() ? [rymIndex()] : [])]).then(() => { if (libIs("saved")) renderFavList(); else if (libIs("history")) renderHist(); }, () => {}); // colours, and pages for albums
  saveHash();
}
function closeLib(quiet) {
  if (!libOpen) return; libOpen = false; delete document.body.dataset.lib; $("libWrap").hidden = true; $("favBtn").setAttribute("aria-pressed", "false");
  if (S.view === "map") resize(); if (!quiet) saveHash();
}
$("favBtn").onclick = () => libOpen ? closeLib() : openLib("saved");
$("libSaved").onclick = () => openLib("saved");

// ---------- listening history: each song heard for 5 seconds, newest first, kept in this browser only
const HIST_MAX = 1000;
let hist = favLoad("en-history"), histAll = false;
let heardT = null;
function heardLater(g) { // called as a song starts: log it if it is still playing 5 seconds later
  const id = g.track_id, mine = heardT = {}; let n = 0;
  const look = () => {
    if (mine !== heardT || playing !== g || g.track_id !== id || failed === g) return;
    if (!isPaused()) n++; // slow to start, or paused for a moment: those seconds don't count
    if (n < 5) return void setTimeout(look, 1000);
    const { track, artist, track_id, url, page, preview, spare, via } = g;
    if (hist[0] && hist[0].track_id === track_id && hist[0].g === g.slug) return; // the same song again, straight after
    hist.unshift({ t: Date.now(), track, artist, of: artistOf(g), track_id, url, page, preview, spare, via, g: g.slug, genre: g.genre });
    if (hist.length > HIST_MAX) hist.length = HIST_MAX;
    try { localStorage.setItem("en-history", JSON.stringify(hist)); } catch {}
    if (libIs("history")) renderHist();
  };
  setTimeout(look, 1000);
}
// an RYM album or a sound (a recording, a station), 5 seconds after it starts: into the same history as the songs
let logT = 0, logKey = "";
function logLater(key, still, row) {
  if (logKey === key) return; logKey = key; clearTimeout(logT); // these events come on every change of the bar
  logT = setTimeout(() => {
    if (!still()) { logKey = ""; return; }
    if (hist[0] && hist[0].k === key) return;
    hist.unshift({ t: Date.now(), k: key, ...row }); if (hist.length > HIST_MAX) hist.length = HIST_MAX;
    try { localStorage.setItem("en-history", JSON.stringify(hist)); } catch {}
    if (libIs("history")) renderHist();
  }, 5000);
}
function logAlbum(n) { const k = RYMMode.favKey(); logLater(k, () => { const x = RYMMode.now(); return !!(x && x.playing && RYMMode.favKey() === k); }, { kind: "rym", slug: n.slug, name: n.genre, album: n.album, artist: n.artist }); }
function logSound(n) { logLater("i|" + n.key, () => { const x = EN_REALM.now(); return !!(x && x.playing && x.key === n.key); }, { kind: "sound", r: n.realm, node: n.node, play: n.play, title: n.title, by: n.by, name: n.where }); }
const dayName = ms => {
  const d = new Date(ms), today = new Date(); today.setHours(0, 0, 0, 0);
  const days = Math.round((today - new Date(d).setHours(0, 0, 0, 0)) / 864e5);
  return days === 0 ? "Today" : days === 1 ? "Yesterday" : d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", ...(d.getFullYear() !== today.getFullYear() ? { year: "numeric" } : {}) });
};
function renderHist() {
  const body = $("histBody");
  if (!hist.length) return body.replaceChildren(el("p", { className: "quiet pad", textContent: "Nothing yet. Songs, albums and sounds show up here once you have heard them for 5 seconds." }));
  const count = new Map(); for (const h of hist) if (!h.kind) count.set(h.g, (count.get(h.g) || 0) + 1);
  const top = [...count].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, n]) => [G.find(o => o.slug === k), n]).filter(([g]) => g);
  const some = histAll ? hist : hist.slice(0, 100), out = [];
  if (top.length) out.push(el("h3", { textContent: "Heard most" }), el("div", { className: "pills" }, ...top.map(([g, n]) => {
    const b = el("button", { textContent: `${g.genre} (${n})`, title: `Open ${g.genre}` }); b.onclick = () => goGenre(g); return b;
  })));
  let day = "", list = null;
  for (const h of some) {
    const d = dayName(h.t);
    if (d !== day) { day = d; list = el("div", { className: "librows" }); out.push(el("h3", { textContent: d }), list); }
    const at = new Date(h.t).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
    list.append(libRow(h.kind === "rym" ? libAlbum(h, at) : h.kind ? libSound(h, at) : { ...songRow(h, at), s: null }));
  }
  const more = el("button", { className: "link", textContent: histAll ? "Show fewer" : `Show all ${hist.length}` }); more.onclick = () => { histAll = !histAll; renderHist(); };
  const clear = el("button", { className: "link", textContent: "Clear history" });
  clear.onclick = () => { if (!confirm("Clear your whole listening history in this browser? This can't be undone.")) return; hist = []; try { localStorage.removeItem("en-history"); } catch {} heard.clear(); saveHeard(); applyFilters(); renderHist(); syncPlay(); };
  body.replaceChildren(el("p", { className: "quiet", textContent: `${hist.length.toLocaleString()} heard. Kept in this browser only.` }), ...out,
    el("div", { className: "foot" }, ...(hist.length > some.length || histAll ? [more] : []), clear)); markOn(body);
}
$("histBtn").onclick = () => openLib("history");
// ---------- For you: genres you haven't heard that sound like the ones you keep, save songs from and play most
function forYou() {
  ensureMetrics();
  const seeds = new Map(), add = (slug, w) => { const g = bySlug.get(slug); if (g) seeds.set(g, (seeds.get(g) || 0) + w); };
  for (const k of favG) add(k, 4);
  for (const s of favS) if (s.g) add(s.g, 2);
  const plays = new Map(); for (const h of hist) if (!h.kind) plays.set(h.g, (plays.get(h.g) || 0) + 1);
  for (const [k, n] of plays) add(k, Math.min(4, n * .5));
  const top = [...seeds].sort((a, b) => b[1] - a[1]).slice(0, 40), score = new Map(), from = new Map();
  for (const [seed, w] of top) closest(seed, 25).forEach((g, r) => {
    if (seeds.has(g) || heard.has(g.slug) || favG.includes(g.slug)) return;
    const v = w / (1 + r * .15), was = score.get(g) || 0; score.set(g, was + v);
    const f = from.get(g); if (!f || v > f[1]) from.set(g, [seed, v]);
  });
  return { picks: [...score].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([g]) => ({ g, like: from.get(g)[0] })), seeds: top.length };
}
function renderFor() {
  const body = $("forBody"), { picks, seeds } = forYou();
  if (!picks.length) return body.replaceChildren(el("p", { className: "quiet", textContent: seeds ? "You've heard everything that sounds like what you saved. Keep a few more genres for new ideas." : "Keep a few genres or songs, or just listen for a while: genres you haven't heard that sound like them show up here." }));
  const lucky = el("button", { className: "btn solid" }, ic("play"), "Play one for me"); lucky.onclick = () => play(picks[Math.floor(Math.random() * Math.min(8, picks.length))].g);
  body.replaceChildren(el("div", { className: "libBar" }, el("p", { className: "quiet", textContent: `Genres you haven't heard yet that sound closest to the ${seeds} genre${seeds === 1 ? "" : "s"} you keep, save songs from or play most. It changes as you listen.` }), lucky),
    el("div", { className: "librows" }, ...picks.map(({ g, like }) => libRow({ icon: "map", color: g.color, title: g.genre, sub: `Sounds like ${like.genre}` + (g.families && g.families.length ? " · " + g.families[0] : ""), open: () => goGenre(g), play: () => play(g), on: () => isOn(g), heart: heartBtn(() => isFavG(g), g.genre, () => favGenre(g)) })))); markOn(body);
}
$("forBtn").onclick = () => openLib("foryou");
function syncSave() {
  document.body.toggleAttribute("data-splinked", SpotifyLink.linked()); // linked: the heart saves, also beside Spotify's card
  if (rymBar()) return rymSave();
  const g = dockG(), s = g ? SpotifyLink.status(g) : {}, b = $("dSave");
  b.disabled = !g || s.working; b.setAttribute("aria-pressed", !!g && favAt(g) >= 0);
  b.title = g ? heartTitle(g) : "Keep this song";
  b.setAttribute("aria-label", b.title);
}
SpotifyLink.onchange = () => { syncSave(); if (S.sel) { showSongs(S.sel); showFavBox(S.sel); } };
function rymSave() { // RYM mode: the heart keeps the album playing (rym.js decides where: Spotify's library or the favorites here)
  const n = window.RYMMode && RYMMode.now(), h = (n && n.heart) || { on: false, title: "Nothing playing", off: true }, b = $("dSave");
  b.disabled = !!h.off; b.setAttribute("aria-pressed", !!h.on); b.title = h.title; b.setAttribute("aria-label", h.title);
}
SpotifyLink.onkey = () => { // S: keeps what is playing, never takes it out
  if (soundBar()) { if (window.EN_REALM) EN_REALM.key("s"); return true; }
  if (rymBar() && window.RYMMode) { RYMMode.save(true); return true; }
  const g = dockG(); if (!g) return false; keepSong(g, true); return true;
}; // S in RYM mode keeps the album, never a song of Every Noise's
$("dSave").onclick = () => { if (rymBar() && window.RYMMode) return RYMMode.save(); const g = dockG(); if (g) keepSong(g); };
function playFrom(h) { const [g, id] = h, follow = S.sel && S.sel === playing; if (follow && g !== S.sel) select(g, false); playSong(g, Math.max(0, (g.songs || []).findIndex(o => o.track_id === id)), true); if (follow) centre(g); }
function goBack() { const h = back.pop(); if (!h) return; if (playing) fwd.push([playing, playing.track_id]); playFrom(h); }
function goForward() { const h = fwd.pop(); if (!h) return; if (playing) back.push([playing, playing.track_id]); playFrom(h); }
function toggle() { if (soundBar()) return window.EN_REALM && EN_REALM.key(" "); if (rymBar()) return window.RYMMode && RYMMode.toggle(); const g = dockG(); if (g) return play(g); const last = lastHeard(); last ? playFav(last) : surprise(); }
$("prev").onclick = goBack; $("dPlay").onclick = toggle;
$("dTile").onclick = $("dGenre").onclick = () => { const g = dockG() || bySlug.get((lastHeard() || {}).g); if (g) showGenre(g); };
function showGenre(g, autoplay) { // from anywhere in the app: the music map, at this genre
  if (document.body.dataset.realm) toRealm("music");
  if (isRym()) toMode("explore");
  select(g, !!autoplay); centre(g);
}

// ---------- detail panel ----------
let kin = [], kinSet = new Set();
function similar(g, n) {
  return G.filter(o => o !== g).map(o => [o, SOUND.reduce((s, d) => s + ((o[d] - g[d]) / stats[d].sd) ** 2, 0)])
    .sort((a, b) => a[1] - b[1]).slice(0, n).map(x => x[0]);
}
let hopping = false, openedNow = null; // hopping: the music goes to the genre, rather than you; openedNow: the genre you just opened, until its albums are up
function select(g, autoplay) {
  openedNow = !hopping && navigator.userActivation && navigator.userActivation.hasBeenActive ? g : null;
  const was = !!S.sel || !!S.rg || !!S.pg; S.pg = null;
  if (S.rg) { S.rg = null; rymTint = null; accentKey = ""; RYMMode.drop(); } // the page open was one only RYM has
  S.sel = g; kin = g ? similar(g, 10) : []; kinSet = new Set(kin); chromeDirty = true; prep(g);
  $("detail").hidden = !g; g ? document.body.dataset.detail = "" : delete document.body.dataset.detail;
  if (g) {
    if (!wide() && filtersOpen()) setFilters(false);
    renderDetail(g); $("detail").scrollTop = 0;
    if (autoplay) { if (isExplore() && S.artist && S.artist.set && S.artist.set.has(g.i)) playArtist(g, S.artist.n); else if (!isOn(g)) play(g); }
  } else $("detail").replaceChildren();
  if (S.view === "list") renderList();
  if (S.view === "time") renderTimeline();
  if (S.view === "place") renderOrigins();
  if (was !== !!g && S.view === "map") layout(true);
  syncPlay(); saveHash(); draw();
}
// the panel's three tabs: the songs, where it came from, and what sounds like it
const TABS = [["listen", "Songs"], ["albums", "Albums"], ["story", "Story"], ["similar", "Similar"]];
let detailTab = "listen"; try { const t = localStorage.getItem("en-tab"); if (TABS.some(([k]) => k === t)) detailTab = t; } catch {}
const tabsNow = () => TABS.filter(([k]) => k !== "albums" || HAS_RYM());
function showTab() {
  if (detailTab === "albums" && !HAS_RYM()) detailTab = "listen";
  document.querySelectorAll("#detail .pane").forEach(p => { p.hidden = p.id !== "pane-" + detailTab; p.setAttribute("aria-labelledby", p.id.replace("pane", "tab")); });
  document.querySelectorAll("#detail .tabs button").forEach(b => { const on = b.id === "tab-" + detailTab; b.setAttribute("aria-selected", on); b.tabIndex = on ? 0 : -1; });
}
// ---------- RYM's genres among Every Noise's (data/rym-index.js, read once the page is up). A genre both have is one genre
// with one page: its albums, and what RYM says about it, are in it. The ones only RYM has are rings on the map, by the
// genre most like them, with a page of their own (rym.js draws it).
const twins = new Map(); let extraAll = [], extras = [], rymIx = null; // twins: genre -> RYM's; extras: the dots of those only RYM has, as filtered
const HAS_RYM = () => !$("mRym").hidden;
const rymIndex = () => rymIx ||= loadRym().then(() => RYMMode.load()).then(list => {
  rymAt.clear(); twins.clear(); extraAll = [];
  for (const x of list) { const o = rymPlace(x); if (!o) continue; if (o.how === "same") { if (!twins.has(o.g.i) || twins.get(o.g.i).n < x.n) twins.set(o.g.i, x); } }
  for (const x of list) { const o = rymAt.get(x.slug); if (o && !(o.how === "same" && twins.get(o.g.i) === x)) { o.how = o.how === "same" ? "hand" : o.how; extraAll.push(o); } }
  spread(extraAll); recolor();
  if (isExplore()) applyFilters();
}, e => { rymIx = null; throw e; });
function rymPlace(x) { // where a RYM genre is on the map: by the Every Noise genre the index names; a new kind, by what it is a kind of
  if (rymAt.has(x.slug)) return rymAt.get(x.slug);
  const up = !x.en && x.parent && RYMMode.all().find(y => y.slug === x.parent), p = up && rymPlace(up), g = x.en ? bySlug.get(x.en) : p && p.g;
  const o = g ? { r: x, g, how: x.how || "hand" } : null; rymAt.set(x.slug, o); return o;
}
function spread(list) { // several by one genre: a spiral out from it
  const by = new Map(); for (const o of list) (by.get(o.g.i) || by.set(o.g.i, []).get(o.g.i)).push(o);
  for (const group of by.values()) {
    group.sort((a, b) => (b.how === "same") - (a.how === "same") || b.r.n - a.r.n);
    group.forEach((o, j) => { const n = j + (group[0].how === "same" ? 0 : 1), a = n * 2.39996, d = n ? 9 * Math.sqrt(n) : 0; o.dx = Math.cos(a) * d; o.dy = Math.sin(a) * d; o.R = o.r.n ? 2.6 + Math.min(4, Math.sqrt(o.r.n) * .6) : 3; });
  }
}
function pickExtras(groups) { // which of them the search and filters leave: they have a name and no scores, family or artists here
  extras = isExplore() && !S.artist && !S.fam.size && !S.reg.size && !S.famX.size && !S.regX.size && !Object.keys(S.range).length ? extraAll.filter(o => !groups.length || groups.some(gr => gr.every(x => x.test(o.t ||= o.r.name.toLowerCase()) !== x.not))) : [];
  if (!isRym()) rymDots = extras;
}
// a genre of RYM's, from anywhere in the app: its page, at an album of it if one is named, which also plays when asked to
async function openRym(slug, key, andPlay) {
  const go = ++rymGo;
  try { await rymIndex(); } catch { return SpotifyLink.toast("Couldn't load RYM's genres. Try again in a moment.", true); }
  if (go !== rymGo) return;
  if (inRealm()) toRealm("music");
  if (isRym()) { S.rymGenre = slug; RYMMode.want(slug, key || null, !andPlay); saveHash(); return; }
  const o = rymAt.get(slug); if (!o) return;
  RYMMode.tab("albums");
  if (twins.get(o.g.i) === o.r) { if (S.sel !== o.g) { detailTab = "albums"; select(o.g); } else { detailTab = "albums"; showTab(); } centre(o.g); }
  else RYMMode.select(slug);
  if (!key) return;
  await RYMMode.full(slug).catch(() => {});
  setTimeout(() => RYMMode.reveal(key)); if (andPlay) RYMMode.playOn(slug, key);
}
let rymGo = 0;
function rymInto(g) { // the Albums tab of a genre's page, and what RYM says in its Story
  if (!HAS_RYM()) return;
  rymIndex().then(() => {
    if (S.sel !== g || !$("pane-albums")) return;
    const x = twins.get(g.i);
    if (x) { RYMMode.mountPane(x.slug, $("pane-albums"), $("rymStory")); if (openedNow === g) { openedNow = null; RYMMode.opened(x.slug); } return; } // opened: rym.js may check it for updates
    const near = rymClose(g, 10);
    $("pane-albums").replaceChildren(el("p", { className: "quiet", textContent: `RateYourMusic has no genre called ${g.genre}.` + (near.length ? " Its closest there:" : "") }), el("div", { className: "pills" }, ...near.map(x => { const b = el("button", { textContent: x.name }); b.onclick = () => openRym(x.slug); return b; })));
  }, () => { if (S.sel === g && $("pane-albums")) $("pane-albums").replaceChildren(el("p", { className: "quiet", textContent: "Couldn't load RYM's albums. Try again in a moment." })); });
}
function rymClose(g, n, not) { // RYM's genres closest to one of Every Noise's: those placed by it, then those of the genres that sound like it
  const out = new Set();
  for (const o of [g, ...similar(g, 24)]) { if (twins.has(o.i)) out.add(twins.get(o.i)); for (const x of rymBy(o)) out.add(x); if (out.size > n) break; }
  out.delete(not); return [...out].slice(0, n);
}
const rymBy = g => extraAll.filter(o => o.g === g).map(o => o.r);
// the top of every page in the panel: Back and Forward (the browser's own), and Close
function faceNav(close) {
  const b = (icon, label, fn, off) => { const x = el("button", { className: "btn icon bare", ariaLabel: label, title: label, disabled: !!off }, ic(icon)); x.onclick = fn; return x; };
  return el("div", { className: "fnav" }, b("back", "Back", () => history.back(), !stepNo()), b("fwd", "Forward", () => history.forward(), stepNo() >= stepTop), el("span"), Object.assign(b("x", "Close", close), { id: "pClose" }));
}
const openPlace = c => openPage("in", BORN[c] || c);
function bornLine(g) { // when and where it began, else how well known it is
  const x = extra(g), rank = `Number ${num(g.rank)} of ${num(N)} by popularity`;
  if (!x.o && !x.y) return [rank];
  const places = (x.o || []).slice(0, 2).flatMap((c, i, a) => { const b = el("button", { className: "link", textContent: c, title: "What else is from there" }); b.onclick = () => openPlace(c); return i ? [i === a.length - 1 ? " and " : ", ", b] : [b]; });
  return ["Began ", ...(places.length ? ["in ", ...places] : []), ...(x.y ? [places.length ? ", " + x.y : "in " + x.y] : [])];
}
function moreMenu(g) { // what else can be done with a genre
  const x = extra(g), item = (t, href) => el("a", { textContent: t, href, target: "_blank", rel: "noopener" });
  const b = el("button", { className: "btn icon bare", ariaLabel: "More", title: "More" }, ic("more")), m = el("div", { className: "pop", hidden: true });
  const like = el("button", { textContent: "Show only genres like this" }); like.onclick = () => showLike(g);
  const later = el("button", { textContent: "Add to the queue" }); later.onclick = () => addQueue({ title: g.genre, sub: "Genre", g, run: () => play(g) });
  m.append(later, ...(isExplore() ? [like] : []), item("Its artists on Every Noise", `https://everynoise.com/engenremap-${g.slug}.html`), Object.assign(g.url ? item(pageName(g), g.page) : item("This song on Spotify", "https://open.spotify.com/track/" + g.track_id), { id: "sLink" }), ...aboutLinks(g));
  b.onclick = () => { m.hidden = !m.hidden; }; m.onclick = () => { m.hidden = true; };
  const box = el("div", { className: "menu" }, b, m); box.addEventListener("focusout", e => { if (!box.contains(e.relatedTarget)) m.hidden = true; });
  return box;
}
function showLike(g) { // from every genre, not from what other filters left
  S.q = $("qf").value = ""; S.artist = null; for (const s of ["fam", "reg", "famX", "regX"]) S[s].clear(); S.range = {};
  for (const d of SOUND) S.range[d] = [Math.max(0, Math.floor(g[d] - stats[d].sd * .5)), Math.min(100, Math.ceil(g[d] + stats[d].sd * .5))];
  applyFilters(); fit();
}
function renderDetail(g) {
  const btn = (cls, txt, fn, icon) => { const b = el("button", { className: cls }, icon ? ic(icon) : null, txt); b.onclick = fn; return b; };
  const pill = (txt, fn) => btn("", txt, fn);
  const star = el("button", { id: "gFav", className: "btn icon bare fav" }, ic("heart")); star.onclick = () => favGenre(g);
  const pb = el("button", { id: "playBtn", className: "playPill" }); pb.onclick = () => play(g);
  const near = btn("wide", "Show only genres like this", () => showLike(g));
  const moves = [], why = [];
  if (isUnder()) {
    const next = deeper(g), go = btn("wide primary", next ? "Go deeper" : "As deep as it gets", () => { select(next, true); centre(next); }, "down"), no = btn("wide", "Not this", () => notThis(g), "no");
    go.disabled = !next; go.title = "The closest sound among the results that fewer people know"; no.title = "Hides it and the 100 that sound closest";
    moves.push(el("div", { className: "pair" }, go, no));
    why.push(el("h3", { textContent: match[g.i] ? "Why it's here" : "Why it's not in the results" }), el("ul", { className: "why" }, ...underReasons(g).map(t => el("li", { textContent: t }))),
      ...UM.map(m => { const i = el("i"); i.style.width = g[m.k] + "%"; return el("div", { className: "meter" }, el("span", { textContent: m.name }), el("u", {}, i), el("b", { textContent: Math.round(g[m.k]) })); }));
  }
  if (isWorld()) {
    const next = travel(g), go = btn("wide primary", next ? "Travel on" : "Nowhere new left", () => { select(next, true); centre(next); }, "globe"), no = btn("wide", "Not this", () => notThis(g), "no");
    go.disabled = !next; go.title = "The closest sound from another place"; no.title = "Hides it and the 100 that sound closest";
    moves.push(el("div", { className: "pair" }, go, no));
    why.push(el("h3", { textContent: match[g.i] ? "Why it's here" : "Why it's not in the results" }), el("ul", { className: "why" }, ...worldReasons(g).map(t => el("li", { textContent: t }))));
  }
  if (isWeird()) {
    const next = weirder(g), go = btn("wide primary", next ? "Go weirder" : "Peak weird", () => { select(next, true); centre(next); }, "up"), no = btn("wide", "Not this", () => notThis(g), "no");
    go.disabled = !next; no.title = "Hides it and the 100 that sound closest";
    moves.unshift(el("div", { className: "pair" }, go, no));
    why.push(el("h3", { textContent: "Why it doesn't fit" }), el("ul", { className: "why" }, ...reasons(g).map(t => el("li", { textContent: t }))),
      ...MEASURES.map(m => { const i = el("i"); i.style.width = (g[m.k] ?? 0) + "%"; return el("div", { className: "meter", title: m.hint }, el("span", { textContent: m.name }), el("u", {}, i), el("b", { textContent: g[m.k] === null ? "n/a" : Math.round(g[m.k]) })); }));
  }
  const link = (t, href) => el("a", { textContent: t, href, target: "_blank", rel: "noopener" });
  const tags = [...g.families.map(f => pill(f, () => { S.fam.clear(); S.famX.clear(); S.fam.add(f); applyFilters(); })), ...g.regions.map(r => pill(r, () => { S.reg.clear(); S.regX.clear(); S.reg.add(r); applyFilters(); }))];
  const songsBox = el("div", { id: "songs" }), freeBox = el("div", { id: "free" }), alsoBox = el("div", { id: "also" });
  const tabBar = el("div", { className: "tabs", role: "tablist", ariaLabel: "About this genre" }, ...tabsNow().map(([k, t]) => {
    const b = el("button", { role: "tab", textContent: t, id: "tab-" + k }); b.setAttribute("aria-controls", "pane-" + k);
    b.onkeydown = e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return; e.preventDefault(); const T = tabsNow(), n = T[(T.findIndex(x => x[0] === k) + d + T.length) % T.length][0]; $("tab-" + n).click(); $("tab-" + n).focus(); };
    b.onclick = () => { detailTab = k; try { localStorage.setItem("en-tab", k); } catch {} showTab(); if ($("detail").scrollTop > b.parentNode.offsetTop) $("detail").scrollTop = b.parentNode.offsetTop; }; return b;
  }));
  $("detail").replaceChildren(
    el("div", { className: "face" }, faceNav(() => select(null)), el("p", { className: "what", textContent: isUnder() ? `Genre · underground score ${Math.round(g.uscore)} of 100` : isWorld() && g.world ? `Genre · ${g.kind}, ${g.places.join(", ")}` : isWeird() && g.score >= 0 ? `Genre · weirdness ${Math.round(g.score)} of 100` : "Genre" }), el("h2", { textContent: g.genre }),
      el("p", { className: "born" }, ...bornLine(g)), el("div", { className: "acts" }, pb, star, moreMenu(g))),
    tabBar, el("div", { className: "in" },
      el("div", { className: "pane", id: "pane-listen", role: "tabpanel" },
        el("p", { className: "err", id: "playErr", hidden: true, textContent: "This song can't be played here." }),
        el("div", { id: "favBox" }), ...moves, songsBox, alsoBox, freeBox),
      ...(HAS_RYM() ? [el("div", { className: "pane", id: "pane-albums", role: "tabpanel" }, el("p", { className: "quiet", textContent: "Loading the albums…" }))] : []),
      el("div", { className: "pane", id: "pane-story", role: "tabpanel" }, ...why, ...about(g), el("div", { id: "tree" }), el("div", { id: "rymStory" })),
      el("div", { className: "pane", id: "pane-similar", role: "tabpanel" },
        el("h3", { textContent: "How it sounds, 0 to 100" }), bigPrint(g),
        ...(isExplore() ? [near] : []),
        ...(tags.length && isExplore() ? [el("h3", { textContent: "Filter by its tags" }), el("div", { className: "pills" }, ...tags)] : []),
        el("h3", { textContent: "Sounds closest" }),
        el("div", { className: "kin" }, ...kin.map(o => { const b = el("button", {}, glyph(o, css3(readable(o.color))), el("span", { textContent: o.genre })); b.onclick = () => { select(o, true); centre(o); }; return b; })),
        ...relatedTo(g))));
  showTab(); syncFav(); rymInto(g);
  showFree(g); showAlso(g); showTree(g);
  loadSongs(g).then(() => { if (S.sel === g) showSongs(g); });
}
// ---------- facts from other datasets (data/extra.js)
const extra = g => (window.EN_EXTRA || {})[g.slug] || {};
const names = a => a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1];
const genreLinks = window.GenreLinks ? GenreLinks.make(() => G, o => o.genre) : t => [t];
const linked = (t, g) => genreLinks(t, o => { select(o, true); centre(o); }, g); // genres named in the text go to them
function about(g) {
  const x = extra(g), born = [x.y ? "in " + x.y : "", x.o ? "in " + names(x.o) : ""].filter(Boolean).join(", "), out = [];
  if (x.d) out.push(el("p", {}, ...linked(x.d[0].toUpperCase() + x.d.slice(1) + (/[.!?]$/.test(x.d) ? "" : "."), g)));
  if (born) out.push(el("p", { className: "wdBegan", textContent: `Began ${born}.` }));
  if (x.p) out.push(el("p", {}, ...linked(`A kind of ${names(x.p)}.`, g)));
  if (out.length && x.n) out.push(el("p", { className: "quiet", textContent: `Listed as “${x.n}”.` }));
  return out.length ? [el("h3", { textContent: "About it" }), el("div", { className: "about" }, ...out)] : [];
}
function aboutLinks(g) {
  const x = extra(g), a = (t, href) => el("a", { textContent: t, href, target: "_blank", rel: "noopener" });
  return x.w ? [a("This genre on Wikipedia", "https://en.wikipedia.org/wiki/" + encodeURIComponent(x.w))] : x.q ? [a("This genre on Wikidata", "https://www.wikidata.org/wiki/" + x.q)] : [];
}
function relatedTo(g) {
  const x = extra(g), pills = (title, ids) => ids && ids.length ? [el("h3", { textContent: title }), el("div", { className: "pills" }, ...ids.map(i => { const o = G[i], b = el("button", { textContent: o.genre }); b.onclick = () => { select(o, true); centre(o); }; return b; }))] : [];
  return [...pills("Related on Every Noise", x.s), ...pills("Its opposite", x.x)];
}

// ---------- free releases from the Internet Archive
let freeOpen = false, freeTimer = 0, freeAll = false;
try { freeOpen = localStorage.getItem("en-free") === "1"; } catch {}
function showFree(g) {
  const box = $("free"); if (!box) return;
  const body = el("div", { className: "freeBody" }), d = el("details", { open: freeOpen }, el("summary", {}, el("h3", { textContent: "Free full releases" })), body);
  const load = () => {
    body.replaceChildren(el("p", { className: "quiet", textContent: "Looking on the Internet Archive…" }));
    clearTimeout(freeTimer);
    freeTimer = setTimeout(() => Archive.releases(g.genre).then(r => fillFree(g, body, r), () => {
      const b = el("button", { className: "link", textContent: "Try again" }); b.onclick = load;
      body.replaceChildren(el("p", { className: "quiet", textContent: "Couldn't reach the Internet Archive." }), b);
    }), 500); // so clicking through genres costs no requests
  };
  d.ontoggle = () => { if (d.open === freeOpen) return; freeOpen = d.open; try { localStorage.setItem("en-free", freeOpen ? "1" : "0"); } catch {} if (freeOpen && !body.childElementCount) load(); };
  box.replaceChildren(d); if (freeOpen) load();
}
function fillFree(g, body, { list }) {
  if (S.sel !== g) return;
  if (!list.length) return body.replaceChildren(el("p", { className: "quiet", textContent: `Nothing in the netlabels collection is tagged “${g.genre}”.` }));
  const more = el("button", { className: "link", textContent: freeAll ? "Show fewer" : `Show all ${list.length}` }); more.onclick = () => { freeAll = !freeAll; fillFree(g, body, { list }); };
  body.replaceChildren(...(freeAll ? list : list.slice(0, 6)).map(r => {
    const b = el("button", { className: "tune" }, ic("play"), el("span", {}, el("strong", { textContent: r.title }), el("small", { textContent: [r.by, r.year, r.cc ? r.cc[1] ? "CC " + r.cc[1].toUpperCase() : "public domain" : ""].filter(Boolean).join(", ") }))); b._r = r;
    b.onclick = () => { if (playing === g && g.page === r.page) play(g); else playRelease(g, r); };
    return b;
  }), ...(list.length > 6 ? [more] : []));
  markFree();
}
function markFree() {
  const g = S.sel;
  document.querySelectorAll("#free .tune").forEach(b => { const on = !!g && g.page === b._r.page; b.classList.toggle("on", on); b.querySelector("use").setAttribute("href", on && isOn(g) ? "#i-pause" : "#i-play"); });
}
const pageName = g => g.via === "Apple preview" ? "This song on Apple Music" : "This release on the Internet Archive";
let allAlso = false;
function showAlso(g) { // the other genres of the artist in the panel
  const box = $("also"), artist = g.artist; if (!box) return;
  loadArtists().then(() => {
    if (S.sel !== g || g.artist !== artist || $("also") !== box) return;
    const a = findArtist(artist), list = a ? [...a.set].filter(i => i !== g.i).map(i => G[i]) : [];
    if (box._a === artist && box._n === list.length && box._all === allAlso) return;
    Object.assign(box, { _a: artist, _n: list.length, _all: allAlso });
    if (!list.length) return box.replaceChildren();
    const more = el("button", { className: "link", textContent: allAlso ? "Show fewer" : `Show all ${list.length}` }); more.onclick = () => { allAlso = !allAlso; showAlso(g); };
    box.replaceChildren(el("h3", { textContent: `${artist} is also in` }), el("div", { className: "pills" }, ...(allAlso ? list : list.slice(0, 8)).map(o => {
      const b = el("button", { textContent: o.genre, title: `Play ${artist} in ${o.genre}` }); b.onclick = () => { select(o, false); centre(o); playArtist(o, artist); }; return b;
    })), ...(list.length > 8 ? [more] : []));
  }, () => {});
}
// ---------- one list of the genre's artists: key artists first, then the others on its Every Noise page.
// A row plays that artist; the artist playing opens up to show their other songs.
let allArtists = false, artistSort = "known";
try { artistSort = localStorage.getItem("en-asort") === "old" ? "old" : "known"; } catch {}
function artistRows(g) { // [{ a, song, key, year }], in the order the genre plays them
  const rows = new Map(), keys = new Set((g.keys || []).map(Apple.norm)), years = new Map((hisOf(g).h || []).map(([a, y]) => [Apple.norm(a), y]));
  const add = (a, song) => {
    const k = Apple.norm(a || ""); if (!k || g.none && g.none.has(a)) return;
    const r = rows.get(k); if (r) { r.song = r.song || song; return; }
    rows.set(k, { a, song, key: keys.has(k), year: years.get(k) });
  };
  for (const s of g.songs) if (s.via !== "free release") add(s.want ? s.artist : artistOf(s), s.want ? null : s);
  for (const a of [...(g.keys || []), ...(g.others || [])]) add(a, null);
  return [...rows.values()];
}
function showSongs(g) { // the artist list in the panel
  const box = $("songs"); if (!box || !g.songs) return;
  if (!HIS) loadHistory().then(() => { if (S.sel === g && $("songs") === box) showSongs(g); }, () => {});
  const was = box.contains(document.activeElement) ? document.activeElement : null, kept = was ? was._a ?? was.dataset.k : null;
  const rows = artistRows(g), dated = rows.filter(r => r.year).length, old = artistSort === "old" && dated >= 3, cur = Apple.norm(artistOf(g));
  if (old) rows.sort((x, y) => (x.year || 1e4) - (y.year || 1e4));
  const at = rows.findIndex(r => Apple.norm(r.a) === cur), some = allArtists ? rows : rows.slice(0, Math.max(10, at + 1));
  const sortBtn = (v, t) => { const b = el("button", { textContent: t, ariaPressed: String(artistSort === v) }); b.onclick = () => { artistSort = v; try { localStorage.setItem("en-asort", v); } catch {} GistSync.changed(); showSongs(g); }; return b; };
  const mine = !!story && story.g === g, each = el("button", { className: "wide" }, ic(mine ? "x" : "play"), mine ? "Stop going down the list" : old ? `Play its history, one song each from the oldest` : "Play one song by each, down the list");
  each.dataset.k = "each"; each.onclick = () => { if (mine) { story = null; showSongs(g); } else startStory(g, rows.map(r => r.a), 0); };
  const more = el("button", { className: "link", textContent: allArtists ? "Show fewer" : `Show all ${rows.length}` }); more.dataset.k = "more"; more.onclick = () => { allArtists = !allArtists; showSongs(g); };
  const how = el("button", { className: "link", textContent: SpotifyLink.status(g).card ? "Playing with Spotify" : SP.on() || YTP.on() ? "Playing whole songs" : "Play whole songs" }); how.title = "Whole songs from Spotify or YouTube"; how.onclick = () => SpotifyLink.open();
  const list = el("div", { className: "artists" });
  for (const r of some) {
    const me = Apple.norm(r.a) === cur, meta = [r.key ? "key artist" : "", r.year ? "started " + r.year : "", r.song ? r.song.track : "a song is found when you play it"].filter(Boolean).join(" · ");
    const b = el("button", { className: "tune arow" + (r.key ? " key" : "") }, ic("play"), el("span", {}, el("strong", { textContent: r.a }), el("small", { textContent: meta })));
    b._a = Apple.norm(r.a); b.title = me && playing === g ? "Play or pause" : "Play " + r.a;
    b.onclick = () => { if (me && playing === g) play(g); else { if (story && story.g === g) story = null; playArtist(g, r.a); } };
    list.append(me ? el("div", { className: "agroup" }, b, bySongs(g, artistOf(g))) : b); // the artist playing and their songs, as one card
  }
  box.replaceChildren(el("div", { className: "ahead" }, el("h3", { textContent: `Artists (${rows.length})` }), ...(dated >= 3 ? [el("div", { className: "seg mini", role: "group", ariaLabel: "Order" }, sortBtn("known", "Best known"), sortBtn("old", "Oldest first"))] : [])),
    ...(rows.length > 1 ? [each] : []), list,
    el("div", { className: "foot" }, ...(rows.length > some.length || allArtists ? [more] : []), how),
    ...(old ? [el("p", { className: "note", textContent: "Start years of key artists from Wikidata. A song can be from later in their career." })] : []));
  if (kept != null) { const b = [...box.querySelectorAll("button")].find(x => (x._a ?? x.dataset.k) === kept); if (b) b.focus({ preventScroll: true }); }
  markSongs();
}
function markSongs() {
  const g = S.sel, cur = g ? Apple.norm(artistOf(g)) : "";
  document.querySelectorAll("#songs .arow").forEach(b => { const on = !!g && playing === g && b._a === cur; b.classList.toggle("on", on); on ? b.setAttribute("aria-current", "true") : b.removeAttribute("aria-current"); b.querySelector("use").setAttribute("href", on && isOn(g) ? "#i-pause" : "#i-play"); });
  document.querySelectorAll("#songs .bysongs .tune").forEach(b => { const on = !!g && sameSong(b._x, g); b.classList.toggle("on", on); on ? b.setAttribute("aria-current", "true") : b.removeAttribute("aria-current"); b.querySelector("use").setAttribute("href", on && isOn(g) ? "#i-pause" : "#i-play"); });
}
function showSong(g) {
  if (!$("sLink")) return;
  Object.assign($("sLink"), g.url ? { href: g.page, textContent: pageName(g) } : { href: "https://open.spotify.com/track/" + g.track_id, textContent: "This song on Spotify" });
  if (g.songs) showSongs(g);
  showAlso(g); showFavBox(g);
}

// ---------- list ----------
const numCols = () => isUnder() ? [["uscore", "Score"], ...UM.map(m => [m.k, m.short]), ["energy", "Energy"], ["instrumental", "Instrum."]] : isWeird() ? [["score", "Weird"], ...MEASURES.map(m => [m.k, m.short])] : DIMS.map(d => [d.k, { dynamics: "Varied", instrumental: "Instrum." }[d.k] || d.name]);
let COLS = [], headBtn = {}, slim = false;
const RH = 46, LW = $("listWrap");
const head = el("div", { className: "row head" }, el("span")), space = el("div"); space.style.position = "relative";
function buildHead() {
  const nums = numCols(), isNum = new Set(nums.map(c => c[0]));
  slim = innerWidth < 700; LW.classList.toggle("slim", slim); LW.style.setProperty("--nums", nums.length);
  COLS = [["genre", "Genre"], ...(isWorld() ? [["kind", "Kind"], ["places", "Where"]] : [["families", "Family"], ["regions", "Region"]]), ...nums]; headBtn = {};
  const sortBy = (key, flip) => { if (S.sort === key && flip) S.dir *= -1; else { S.sort = key; S.dir = isNum.has(key) ? -1 : 1; } sortResults(); renderList(true); };
  if (slim) {
    const s = el("select", { ariaLabel: "Sort by" }, ...[COLS[0], ...nums].map(([key, name]) => new Option(name, key))); s.value = S.sort; s.onchange = () => sortBy(s.value);
    return head.replaceChildren(el("span"), el("span", { textContent: "Sort by" }), s);
  }
  head.replaceChildren(el("span"), ...COLS.map(([key, name]) => {
    const b = el("button", { className: isNum.has(key) ? "num" : "" }); headBtn[key] = b; b._name = name; b.onclick = () => sortBy(key, true);
    return b;
  }));
}
LW.append(head, space);
let rows_ = [], listOf = null, listFor = null;
function renderList(top) {
  if (top) LW.scrollTop = 0;
  for (const [key] of COLS) if (headBtn[key]) headBtn[key].textContent = headBtn[key]._name + (S.sort === key ? (S.dir < 0 ? " ↓" : " ↑") : "");
  if (top || listOf !== extras || listFor !== results) { listOf = extras; listFor = results; rows_ = !extras.length ? results : S.sort === "genre" ? [...results, ...extras].sort((a, b) => (a.genre || a.r.name).localeCompare(b.genre || b.r.name, undefined, { sensitivity: "base" }) * S.dir) : [...results, ...[...extras].sort((a, b) => b.r.n - a.r.n)]; } // the genres only RYM has have no scores: after the rest
  space.style.height = rows_.length * RH + "px";
  space.style.minWidth = slim ? "0" : `calc(430px + ${numCols().length * 96}px)`;
  const a = Math.max(0, Math.floor(LW.scrollTop / RH) - 8), b = Math.min(rows_.length, a + Math.ceil(LW.clientHeight / RH) + 18), rows = [];
  const nums = slim ? numCols().filter(([c]) => c === S.sort).concat([numCols()[isExplore() || isWorld() ? 5 : 0]]).slice(0, 1) : numCols();
  for (let n = a; n < b; n++) {
    const g = rows_[n]; if (g.r) { rows.push(extraRow(g, n, nums)); continue; }
    const p = el("button", { className: "play", ariaLabel: "Play " + g.genre }, ic(isOn(g) ? "pause" : "play")); p._g = g;
    p.onclick = e => { e.stopPropagation(); if (S.sel !== g) select(g, false); play(g); };
    const tags = t => el("span", { className: "tags", textContent: t.join(", "), title: t.join(", ") }), [kindOf, whereOf] = isWorld() && g.world ? [[g.kind], g.places] : [g.families, g.regions];
    const row = el("div", { className: "row body" + (g === S.sel ? " sel" : "") }, p, el("button", { className: "name", textContent: g.genre }),
      ...(slim ? [] : [tags(kindOf), tags(whereOf)]),
      ...nums.map(([c]) => { const i = el("i"); i.style.width = (g[c] ?? 0) + "%"; return el("span", { className: "num" }, el("u", {}, i), el("span", { textContent: g[c] === null ? "n/a" : Math.round(g[c]) })); }));
    row.style.setProperty("--c", css3(readable(g.color)));
    row.style.top = n * RH + "px"; row.onclick = () => select(g, false);
    rows.push(row);
  }
  space.replaceChildren(...rows);
}
function extraRow(o, n, nums) { // a genre only RYM has
  const x = o.r, p = el("button", { className: "play", ariaLabel: "Play " + x.name, disabled: !x.play }, ic("play")); p.onclick = e => { e.stopPropagation(); playRymAlbum(x.slug); };
  const row = el("div", { className: "row body" + (x.slug === S.rg ? " sel" : "") }, p, el("button", { className: "name", textContent: x.name }),
    ...(slim ? [] : [el("span", { className: "tags", textContent: "Albums only" }), el("span", { className: "tags", textContent: "Near " + o.g.genre, title: "Near " + o.g.genre })]), ...nums.map((_, i) => el("span", { className: "num none", textContent: i ? "" : `${x.n} album${x.n === 1 ? "" : "s"}` })));
  row.style.setProperty("--c", css3(readable(o.g.color))); row.style.top = n * RH + "px"; row.onclick = () => openRym(x.slug);
  return row;
}
LW.addEventListener("scroll", () => renderList());
const VIEWS = ["map", "list", "time", "place"];
function setView(v) {
  if (isRym() && v !== "map" && v !== "list") return;
  S.view = v; document.body.dataset.view = v; $("mapWrap").hidden = v !== "map"; LW.hidden = v !== "list"; $("timeWrap").hidden = v !== "time"; $("placeWrap").hidden = v !== "place";
  for (const [id, w] of [["vMap", "map"], ["vList", "list"], ["vTime", "time"], ["vPlace", "place"]]) $(id).setAttribute("aria-pressed", v === w);
  if (isRym()) { rymView(); saveHash(); return; } // RYM: its own list, or its genres on the map
  if (v === "list") { buildHead(); renderList(); } else if (v === "time") renderTimeline(); else if (v === "place") renderOrigins(); else resize();
  saveHash();
}
$("vMap").onclick = () => setView("map"); $("vList").onclick = () => setView("list");

const popToRank = ([a, b]) => [b, a].map(v => Math.max(1, Math.min(N, Math.round(1 + (100 - v) / 100 * (N - 1)))));

// ---------- export ----------
$("export").onclick = () => {
  const cols = ["genre", "rank", ...DIMS.map(d => d.k), ...(isWeird() ? ["score", ...MEASURES.map(m => m.k)] : isUnder() ? ["uscore", ...UM.map(m => m.k)] : isWorld() ? ["kind", "places"] : []), "color", "families", "regions", "artist", "track", "track_id", "slug"];
  const q = v => { v = Array.isArray(v) ? v.join("; ") : v === null ? "" : typeof v === "number" ? String(Math.round(v * 10) / 10) : String(v); if (/^[=+\-@\t]/.test(v)) v = "'" + v; return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; };
  const csv = "﻿" + [cols.join(","), ...results.map(g => cols.map(c => q(g.songs && c in g.songs[0] ? g.songs[0][c] : g[c])).join(","))].join("\r\n");
  const a = el("a", { href: URL.createObjectURL(new Blob([csv], { type: "text/csv" })), download: `every-noise-${results.length}-genres.csv` });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

// ---------- weird mode: rank by how badly a genre fits in, instead of filtering by what it is ----------
const MEASURES = [
  { k: "alone", name: "Sounds like nothing else", short: "Alone", hint: "Few genres have similar scores" },
  { k: "offmap", name: "Far from the hits", short: "Off map", hint: "Unlike the 300 most popular genres" },
  { k: "clash", name: "Shouldn't work", short: "Clash", hint: "Scores that rarely go together" },
  { k: "misfit", name: "Black sheep", short: "Misfit", hint: "Unlike the rest of its own family" },
  { k: "name", name: "Unnameable", short: "Name", hint: "No common style word in its name" },
  { k: "obscure", name: "Obscure", short: "Obscure", hint: "Low in the popularity order" },
];
const PRESETS = [
  ["All-round weird", [2, 2, 2, 2, 2, 1], "Some of everything"], ["Sonic loners", [4, 2, 0, 0, 0, 1], "Nothing sounds close"], ["Shouldn't work", [0, 0, 4, 0, 0, 1], "Clashing ingredients"],
  ["Black sheep", [1, 0, 0, 4, 0, 1], "Family misfits"], ["Unnameable", [1, 0, 0, 0, 4, 2], "Names that tell you nothing"], ["Deepest cuts", [1, 1, 0, 0, 0, 4], "Barely heard of"],
];
const STOCK = /\b(?:sleep|asmr|spa|massage|healing|therapy|(?:white|pink|brown|black|color) noise|rain|water|ocean|environmental|shush|binaural|8d|brain waves|meditation|guided|mindfulness|zen|yoga|pilates|chakra|reiki|solfeggio|\d+hz|hz|singing bowl|bells|product|background|fondo|focus|study|bgm|sound effects|ringtone|birdsong|whale song|animal singing|pet calming|calming|relaxative|lullaby|pianissimo|cover\w*|music box|backing track|(?:lo-fi|chill|trap|drill|azonto)\s?beats|lo-fi (?:sleep|study|latino|brasileiro|jazzhop)|jazzhop|workout|tabata|ballet class|dinner jazz|light music|ambient worship|instrumental worship|piano worship|halloween|erotic\w*|subliminal|drift|classify|romantico|karaoke|christmas|easy listening)\b/;
const SPOKEN = /\b(?:poetry|poesia|spoken word|mluvene slovo|reading|drama|hoerspiel|horspiel|hangoskonyvek|guidance|writing|motivation|comed\w*|komedi\w*|comic|kabar\w+|cabaret|rakugo|prank|language|oratory|bible|literature|lesen|tanci|rasskazy|pohadky|rozpravky|eventyr|barnsagor|barnasogur|bornehistorier|satuja|masallari|cuentos?|histoires?|humou?r|humoristique|piada|radio show|speech|erotik|story|stories|storytelling|theatre|bedtime|psalms|audiobook\w*|chinderlieder|detsk\w+|pisnicky|barn\w+|comptine|kinder\w*|hinos|clap and tap|football|fan chant)\b/;
const TRAD = /\b(?:traditional|folk\w*|folclor\w*|native|indigenous|aboriginal|nadaswaram|djembe|taiko|koto|shehnai|organetto|tabla|landler|zither|balafon|shantykoren|horo|kolo|darbuka|santoor|santur|sitar|sarod|sarangi|veena|veenai|guqin|guzheng|gayageum|erhu|pipa|dizi|shamisen|shakuhachi|duduk|qanun|oud|kora|mbira|marimba\w*|kaba gaida|zampogna|bagpipes?|pibroch|fiddle|concertina|accordion|fisarmonica|bandoneon|washboard|jaw harp|gong|gamelan|tanbur|dombra|dambora|kantele|hardanger|nyckelharpa|alphorn|hang|handpan|steelpan|celtic harp|harp|ukulele|banjo|fife and drum|marching|military|militar|militaire|musikkorps|guggenmusik|marsmuziek|dweilorkest|stubenmusik|tanzlmusi|volksmusik|brass band|police band|concert band|marcha\w*|banda|guitarra portuguesa|himene tarava|canto a tenore|trallalero|kapa haka|powwow|joik|throat singing|polyphony|sacred harp|ceilidh|reel|tunes|santoor|bandolim|cavaquinho|choro\w*|cuatro|charango|murga|bal-musette|musette|klapa|rebetiko|raga|carnatic|hindustani|dhrupad|qawwali|ragni|ghazal|opera|chant|gregorian|orchestra|orquesta|quartet|quintet|ensemble|symphony|choir|chamber|baroque|renaissance|medieval|classical|violin|cello|flute|recorder|organ|clarinet|trombone|trumpet|tuba|euphonium|oboe|bassoon|saxophone|piano|gagaku|noh|pansori|gugak|minyo|enka|mugham|cante|flamenco|sevillanas|fado|polka|oompah|yodel\w*|jodeln|ranchera|son jarocho|huapango|huayno|joropo|cueca|marinera|bambuco|vallenato|forro|maracatu|capoeira|nyahbinghi|mento|gwoka|gwo ka|soukous|gnawa|griot|mande|fuji|juju|apala|sega|maloya|kizomba|western|boogie-woogie|ragtime|jug band|bluegrass|old-time|sufi|bhajan|kirtan|tarana|trouvere|minnesang|trecento|ars w+|troubadour|draaiorgel|schrammelmusik|zarzuela|jugendchor|handbells|huqin|quartetto|convent|kerkkoor|polca|contra dance|marci brijuzi|klezmer|naturjodel|schwyzerorgeli|oberkrainer|uilleann pipes|\w*dulcimer|hardingfele|trikiti|izvorna|cimbalom|tulum|tar|arpa|dechovka|boeremusiek|pasodobles?|pre-war|vintage|latmiya|nohay|bikutsi|sebene|guitarra|violao|panpipe|traditionnelle|alsacienne|chiapaneca|lagu|lampung|polyphonies|slack-key|sacred steel|second line|soninke|pygmy|sindhi|byzantine|danzon|son cubano|cuban|cubano|tanzorchester|skiffle|rhythm and boogie|beach music|bamboo|(?:chinese|viet|indian|thai|korean|japanese) instrumental|cornetas|swing|frevo|meenawati|rasiya|accordeon|ethnomusicology|alpenpanorama|oeteldonk|street band|irish dance|evangelica|fo jing|palm wine guitar|chorus|jazz (?:puertorriqueno|dominicano))\b/;
// traditions fused with something odd stay in ("medieval black metal", "freak folk")
const STILL_ODD = /\b(?:experimental|avant\S*|\w*noise|japanoise|electro\w*|freak|drone\w*|\w*scape|occult|dark|industrial|improvisation|acousmatic|\w*metal|\w*punk|\w*core|\w*gaze|psych\w*|glitch|techno|house|trance|rave|weird|\w*grind|doom|deconstructed)\b/;
const TRAD_FAM = new Set(["Folk & Singer-songwriter", "Classical & Orchestral"]);
const DEF_OUT = ["Pop", "Children's"];
const WD = { w: PRESETS[0][1].slice(), n: 300, skip: 50, out: new Set(DEF_OUT), trad: true, stock: true, spoken: true, hits: true, unheard: false, rep: new Set() };
let WM = null, gone = new Uint8Array(N), edgeX = new Float32Array(N), edgeY = new Float32Array(N), eligible = [], repHidden = new Set(), holdPos = false;
let heard = new Set(); try { heard = new Set(JSON.parse(localStorage.getItem("en-heard") || "[]")); } catch {}
function isWeird() { return S.mode === "weird"; }
const tX = i => isWeird() ? edgeX[i] : G[i][S.ax], tY = i => isWeird() ? edgeY[i] : G[i][S.ay];

function ensureMetrics() {
  if (WM) return;
  WM = WeirdMetrics.compute(G);
  G.forEach((g, i) => { Object.assign(g, WM.of[i], { obscure: 100 - g.popularity, stock: STOCK.test(g.text), spokenWord: SPOKEN.test(g.text), trad: (TRAD.test(g.text) || any(g.fam, TRAD_FAM)) && !STILL_ODD.test(g.text) }); });
}
const zdist = (a, b) => { let s = 0; for (let c = 0; c < WM.D; c++) s += (WM.Z[a * WM.D + c] - WM.Z[b * WM.D + c]) ** 2; return s; };
const closest = (g, n, pool = G) => pool.filter(o => o !== g).map(o => [o, zdist(g.i, o.i)]).sort((a, b) => a[1] - b[1]).slice(0, n).map(x => x[0]);

function applyWeird() {
  ensureMetrics();
  const groups = parseQuery(S.q), total = WD.w.reduce((a, b) => a + b, 0);
  repHidden = new Set();
  for (const slug of WD.rep) { const g = bySlug.get(slug); if (g) { repHidden.add(g); closest(g, 100).forEach(o => repHidden.add(o)); } }
  let lo = Infinity, hi = -Infinity;
  for (const g of G) {
    let s = 0, w = 0;
    MEASURES.forEach((m, j) => { const v = g[m.k]; if (WD.w[j] && v !== null) { s += WD.w[j] * v; w += WD.w[j]; } });
    // without a family there is no "black sheep" verdict: use the other measures, or nothing
    g.score = w ? s / w : total ? -1 : 0;
    if (g.score >= 0) { lo = Math.min(lo, g.score); hi = Math.max(hi, g.score); }
  }
  eligible = [];
  for (const g of G) {
    const t = S.qArtist ? g.text2 : g.text;
    const ok = g.score >= 0 && g.popularity <= 100 - WD.skip && !any(g.fam, WD.out) &&
      !(WD.trad && g.trad) && !(WD.stock && g.stock) && !(WD.spoken && g.spokenWord) && !(WD.hits && g.offmap < 50) &&
      !(WD.unheard && heard.has(g.slug) && g !== S.sel) && !repHidden.has(g) &&
      (!groups.length || groups.some(gr => gr.every(x => x.test(t) !== x.not)));
    gone[g.i] = ok ? 0 : 1; match[g.i] = 0;
    if (ok) eligible.push(g);
    const r = Math.pow(Math.max(0, (g.score - lo) / Math.max(1e-6, hi - lo)), 1.7) * 50;
    const a = Math.atan2(WM.Z[g.i * WM.D], WM.Z[g.i * WM.D + 1]);
    edgeX[g.i] = 50 + r * Math.cos(a); edgeY[g.i] = 50 + r * Math.sin(a);
  }
  eligible.sort((a, b) => b.score - a.score || b.rank - a.rank);
  results = eligible.slice(0, WD.n);
  const last = results[results.length - 1];
  WD.ring = last && eligible.length > results.length ? Math.pow((last.score - lo) / Math.max(1e-6, hi - lo), 1.7) * 50 : 0;
  results.forEach(g => { match[g.i] = 1; });
  sortResults();
  refreshWeirdPanel(); renderChips();
  $("count").textContent = `${results.length.toLocaleString("en")} weirdest of ${eligible.length.toLocaleString("en")} left`;
  if (!anim && !holdPos) setPositions();
  afterFilter();
}

function glide() { holdPos = true; applyWeird(); holdPos = false; animateTo(); }

// ---- panel
const weightUI = [], outUI = new Map(), presetUI = [];
for (const [name, w, say] of PRESETS) {
  const mixBars = el("span", { className: "mix" }, ...w.map(v => { const i = el("i"); i.style.height = v * 25 + "%"; return i; })); mixBars.setAttribute("aria-hidden", "true");
  const b = el("button", {}, mixBars, el("strong", { textContent: name }), el("span", { textContent: say }));
  b.onclick = () => { WD.w = w.slice(); S.sort = "score"; S.dir = -1; glide(); };
  presetUI.push([b, w]); $("presets").append(b);
}
MEASURES.forEach((m, j) => {
  const r = el("input", { type: "range", min: 0, max: 4, step: 1, ariaLabel: m.name }), v = el("b");
  r.oninput = () => { WD.w[j] = +r.value; queueFilters(); };
  weightUI.push([r, v]);
  $("weights").append(el("div", { className: "slide" }, el("div", { className: "lab" }, el("span", { textContent: m.name }), v), r, el("div", { className: "hint", textContent: m.hint })));
});
const rangeRow = (id, prop) => { $(id).oninput = e => { WD[prop] = +e.target.value; queueFilters(); }; };
rangeRow("wN", "n"); rangeRow("wSkip", "skip");
for (const [id, prop] of [["wTrad", "trad"], ["wHits", "hits"], ["wStock", "stock"], ["wSpoken", "spoken"], ["wUnheard", "unheard"]]) $(id).onchange = e => { WD[prop] = e.target.checked; applyWeird(); };
for (const f of DATA.families) {
  const cb = el("input", { type: "checkbox" });
  cb.onchange = () => { cb.checked ? WD.out.add(f) : WD.out.delete(f); applyWeird(); };
  outUI.set(f, cb); $("outFamilies").append(el("label", {}, cb, el("span", { textContent: f })));
}
$("wReset").onclick = () => {
  Object.assign(WD, { w: PRESETS[0][1].slice(), n: 300, skip: 50, out: new Set(DEF_OUT), trad: true, stock: true, spoken: true, hits: true, unheard: false, rep: new Set() });
  S.q = $("qf").value = ""; glide();
};
$("wForget").onclick = () => { heard.clear(); saveHeard(); applyWeird(); };
function refreshWeirdPanel() {
  weightUI.forEach(([r, v], j) => { r.value = WD.w[j]; v.textContent = ["off", "a little", "some", "a lot", "most"][WD.w[j]]; });
  presetUI.forEach(([b, w]) => b.setAttribute("aria-pressed", String(w) === String(WD.w)));
  $("wN").value = WD.n; $("wNv").textContent = WD.n; $("wSkip").value = WD.skip; $("wSkipv").textContent = WD.skip + "%";
  $("wTrad").checked = WD.trad; $("wHits").checked = WD.hits; $("wStock").checked = WD.stock; $("wSpoken").checked = WD.spoken; $("wUnheard").checked = WD.unheard;
  outUI.forEach((cb, f) => { cb.checked = WD.out.has(f); }); $("outCount").textContent = WD.out.size ? `${WD.out.size} out` : "none";
  $("wForget").hidden = !heard.size; $("wForget").textContent = `Forget the ${heard.size.toLocaleString("en")} played`;
}
function saveHeard() { try { localStorage.setItem("en-heard", JSON.stringify([...heard])); } catch {} }

// ---- moves
function dig() { // a random pick from the results, unheard first
  let pool = results.filter(g => !heard.has(g.slug) && g !== S.sel);
  if (!pool.length) pool = results.filter(g => g !== S.sel);
  if (!pool.length) pool = results;
  const g = pool[Math.floor(Math.random() * pool.length)];
  if (g) { select(g, true); centre(g); }
}
$("dig").onclick = dig;
const weirder = g => closest(g, 1, eligible.filter(o => o.score > g.score + .5 && !heard.has(o.slug)))[0];
function notThis(g) { (isUnder() ? UD : isWorld() ? GD : WD).rep.add(g.slug); applyFilters(); if (results.length) dig(); else select(null); }

function reasons(g) {
  const say = {
    alone: () => `Almost nothing sounds like it. The closest is ${closest(g, 1)[0].genre}, and that is still far off.`,
    offmap: () => "Nowhere near what the popular genres sound like.",
    clash: () => {
      let best = [0];
      for (let a = 0; a < WM.D; a++) for (let b = a + 1; b < WM.D; b++) { const s = -WM.R[a][b] * WM.Q[a][g.i] * WM.Q[b][g.i]; if (s > best[0]) best = [s, a, b]; }
      const word = j => { const d = DIM[WM.SOUND[j]]; return (WM.Q[j][g.i] > 0 ? d.hi : d.lo).toLowerCase(); };
      return best[0] > 0 ? `“${word(best[1])}” and “${word(best[2])}” rarely go together.` : "An unusual mix of scores.";
    },
    misfit: () => `Sounds unlike most other ${g.families.join(" or ")} genres.`,
    name: () => "Its name contains no common style word.",
    obscure: () => `Number ${g.rank.toLocaleString("en")} of ${N.toLocaleString("en")} by popularity.`,
  };
  const top = MEASURES.filter(m => g[m.k] !== null && g[m.k] >= 85).sort((a, b) => g[b.k] - g[a.k]).slice(0, 3);
  return top.length ? top.map(m => say[m.k]()) : ["A little odd in several ways, extreme in none."];
}

function setMode(m, animate) {
  if (animate) try { localStorage.setItem("en-rym-on", m === "rym" ? "1" : "0"); } catch {} // your own switch: the app opens in RYM again next time
  if (m === "rym") { if (S.mode !== "rym") enterRym(); else if (window.RYMMode && RYMMode.loaded()) RYMMode.select(S.rymGenre); saveHash(); return; }
  const back = S.mode === "rym" ? leaveRym() : null; // the page to go on with, when only RYM has it
  S.mode = m; if (m === "weird") ensureMetrics();
  const w = m === "weird", u = m === "underground", o = m === "world"; document.body.dataset.mode = m; cssCache = null; accentKey = "";
  S.sort = w ? "score" : u ? "uscore" : "popularity"; S.dir = -1;
  gone.fill(0); setBox(false); setHover(null); stopCam(); k = 1; tx = ty = 0;
  $("explorePanel").hidden = w || u || o; $("weirdPanel").hidden = !w; $("underPanel").hidden = !u; $("worldPanel").hidden = !o; $("boxBtn").hidden = w || u || o; $("axes").hidden = w; $("fScroll").scrollTop = 0;
  $("fTitle").textContent = w ? "Tune: Weird" : u ? "Tune: Underground" : o ? "Tune: World" : "Tune";
  showPick();
  setAccent(); buildHead(); recolor(); holdPos = animate; applyFilters(); holdPos = false;
  lensNext(m); if (S.sel) renderDetail(S.sel);
  syncPlay();
  if (animate) animateTo(); else { setPositions(); draw(); }
  if (S.pg) openPage(S.pg.k, S.pg.id, S.pg.by); else if (back) openRym(back);
}
const toMode = m => { if (S.mode === m) return; setMode(m, true); };
// What the map shows: Every Noise's genres or RYM's, then all of them or the Weird, World or Underground ones. For Every
// Noise those are its modes; for RYM a test on its genres (by Every Noise's genre of the same name, and for World and
// Underground also by its name)
const FLTS = [["all", "All"], ["weird", "Weird"], ["world", "World"], ["underground", "Underground"]], fltName = f => FLTS.find(x => x[0] === f)[1];
let rymFlt = "all"; // each visit starts with all of RYM: a lens left on last time would hide most of a genre's neighbours
const enFlt = () => isExplore() || isRym() ? "all" : S.mode, curFlt = () => isRym() ? rymFlt : enFlt();
function showPick() {
  const f = curFlt();
  $("mRym").setAttribute("aria-checked", isRym());
  $("showLbl").textContent = isRym() ? "Only RYM" + (f === "all" ? "" : " · " + fltName(f)) : f === "all" ? "All genres" : fltName(f);
  for (const [id, k] of [["mExplore", "all"], ["mode", "weird"], ["mWorld", "world"], ["mUnder", "underground"]]) $(id).setAttribute("aria-pressed", f === k);
}
function pickFlt(f) {
  if (!isRym() && f !== "all" && wide() && S.mode !== f) setFilters(true); // a lens's own choices (and its Dig button) are in that panel
  if (!isRym()) return toMode(f === "all" ? "explore" : f);
  rymFlt = f;
  showPick(); rymOnly().then(() => { if (window.RYMMode && RYMMode.loaded()) RYMMode.open({ genre: S.rymGenre, q: $("qf").value }); });
}
$("mRym").onclick = () => { if (isRym()) toMode(rymFlt === "all" ? "explore" : rymFlt); else { rymFlt = enFlt(); toMode("rym"); } }; // Only RYM, on or off, with the choice above it
$("mExplore").onclick = () => pickFlt("all"); $("mode").onclick = () => pickFlt("weird"); $("mWorld").onclick = () => pickFlt("world"); $("mUnder").onclick = () => pickFlt("underground");

// Every Noise's Weird, World and Underground genres as their panels are set, without the search: for RYM's filters and
// for Play from, whatever the map shows
let pools = {}, rymTests = {}, RG = null;
function enPool(f) {
  if (f === "all") return G;
  if (pools[f]) return pools[f];
  let out;
  if (f === "weird") {
    ensureMetrics();
    const total = WD.w.reduce((a, b) => a + b, 0), sc = new Map();
    for (const g of G) { let s = 0, w = 0; MEASURES.forEach((m, j) => { const v = g[m.k]; if (WD.w[j] && v !== null) { s += WD.w[j] * v; w += WD.w[j]; } }); sc.set(g, w ? s / w : total ? -1 : 0); }
    out = G.filter(g => sc.get(g) >= 0 && g.popularity <= 100 - WD.skip && !any(g.fam, WD.out) && !(WD.trad && g.trad) && !(WD.stock && g.stock) && !(WD.spoken && g.spokenWord) && !(WD.hits && g.offmap < 50))
      .sort((a, b) => sc.get(b) - sc.get(a) || b.rank - a.rank).slice(0, WD.n);
  } else if (f === "world") {
    ensureWorld();
    out = G.filter(g => g.world && g.rank > GD.skip && GD.kinds.has(g.world.kind) && (!GD.in.size || g.world.places.some(p => GD.in.has(p))));
  } else {
    ensureUnder();
    const seed = G.map((_, i) => uSeed(i) ? 1 : 0), own = uOwn(), sc = new Map();
    out = G.filter(g => {
      const x = UC.info[g.i]; let l = 0; for (let n = 0; n < UC.K; n++) l += seed[UC.near[g.i * UC.K + n]];
      const hits = uHits(g.i);
      sc.set(g, ((hits.length ? 100 : UD.byScene && x.scene ? 50 : 0) + Math.min(100, l / (UC.K / 2) * 100) + 100 - g.popularity) / 3);
      return !Object.keys(x.out).some(k => UD.out.has(k)) && !(own && own.test(g.text)) && g.rank > UD.skip && (UD.byName && hits.length || UD.bySound && l >= UD.lean || UD.byScene && x.scene);
    }).sort((a, b) => sc.get(b) - sc.get(a) || b.rank - a.rank);
    if (UD.cap < 200) { const c = new Map(); out = out.filter(g => { if (g.families.some(x => (c.get(x) || 0) >= UD.cap)) return false; g.families.forEach(x => c.set(x, (c.get(x) || 0) + 1)); return true; }); }
  }
  return pools[f] = out;
}
function rymTest(f) {
  if (f === "all" || !RG) return null;
  if (rymTests[f]) return rymTests[f];
  const set = new Set(enPool(f)), byName = new Set();
  if (f === "world") GW.compute(RG.map(g => ({ genre: g.name, slug: g.slug, regions: [], families: [] })), () => ({}), () => false, () => false).forEach((w, i) => { if (w) byName.add(RG[i].slug); });
  if (f === "underground") for (const g of RG) { const t = g.name.toLowerCase(); if (UG.SIGNS.some(x => x.re && x.re.test(t))) byName.add(g.slug); }
  return rymTests[f] = g => byName.has(g.slug) || set.has(RYMMode.enOf(g));
}
const rymGenres = () => loadRym().then(() => RYMMode.load()).then(list => { if (RG !== list) { RG = list; rymTests = {}; } return list; }); // for the lenses
const rymOnly = () => !window.RYM_PACK ? Promise.resolve() : (rymFlt === "all" ? loadRym().then(() => RYMMode.setOnly(null)) : rymGenres().then(() => RYMMode.setOnly(rymTest(rymFlt)))).catch(() => {});

// ---------- Shuffle (N): a random genre from the mode you are in. In Explore, Weird, Underground and World, one of the
// results the map shows (search and filters included); in RYM, one of RYM's genres, narrowed the way RYM's Filters say
const shuffleFrom = () => inRealm() ? $("realmLbl").textContent : isRym() ? "RYM" + (rymFlt === "all" ? "" : " · " + fltName(rymFlt)) : { explore: "the results", weird: "Weird's results", underground: "Underground's results", world: "World's results" }[S.mode] || "the results";
try { localStorage.removeItem("en-pf"); } catch {} // the old Play from choice
const pickOne = (pool, now) => { let p = pool.filter(g => g !== now && !heard.has(g.slug)); if (!p.length) p = pool.length > 1 ? pool.filter(g => g !== now) : pool; return p[Math.floor(Math.random() * p.length)]; };
function surprise(music) { // music: always a genre, also from Sounds
  if (inRealm() && !music) return window.EN_REALM && EN_REALM.key("x"); // Sounds: something from anywhere in the world that is open
  if (isRym()) { if (inRealm()) toRealm("music"); showPick(); return rymOnly().then(() => { closeLib(true); const n = rymBar() && RYMMode.now(); if (n && n.slug) showRym(n.slug, true); RYMMode.open({ genre: S.rymGenre, q: $("qf").value }); RYMMode.shuffleList(); }); }
  if (!results.length) return SpotifyLink.toast("Nothing matches. Loosen the filters or the search.");
  return hopTo(pickOne(results, dockG()));
}

// ---------- underground mode: take out what was made to sell, let in what shows signs of being made for its own sake
function isUnder() { return S.mode === "underground"; }
function isExplore() { return S.mode === "explore"; }
function isRym() { return S.mode === "rym"; }
function inRealm() { return !!document.body.dataset.realm; }
function rymBar() { return air === "rym" || !air && !inRealm() && isRym(); } // the bar shows and controls RYM's album
function soundBar() { return air === "sound" || !air && inRealm(); } // the bar is the Sounds one
// ---------- RYM mode (rym.js, rym.css): RateYourMusic's charts and genre pages as the Wayback Machine archived them. Its
// archive (data/rym.js, published with RateYourMusic's permission) is large, so the mode is offered where data/rym-flag.js
// says the archive is there, and its code and archive load only when the mode is opened. Laid out like the other modes: its choices in the Filters panel, the
// genres where the map would be, a genre's albums in the right-hand panel, and the search box searches its genres.
let rymTint = null, rymQ = "", rymAsked = null, rymWant = false;
const RYM_V = "20261231c";
const loadRym = () => rymAsked ||= new Promise((ok, no) => {
  if (window.RYMMode) return ok();
  const css = el("link", { rel: "stylesheet", href: "rym.css?v=" + RYM_V }), s = el("script", { src: "rym.js?v=" + RYM_V });
  s.onload = () => { RYMMode.onNext(rymNext); RYMMode.onHop(hopRym); ok(); }; s.onerror = () => { rymAsked = null; s.remove(); css.remove(); no(); };
  document.head.append(css, s);
});
let enBack = null; // the genre that was open when you went to RYM
function enterRym() {
  const was = enBack = S.sel, rg = S.rg; if (was || rg) { S.rymGenre = rg; select(null); } // the page goes on there: its own, or that of the same genre
  S.mode = "rym"; document.body.dataset.mode = "rym"; cssCache = null; accentKey = ""; rymTint = null;
  setBox(false); setHover(null); stopCam(); $("axes").hidden = true;
  for (const id of ["explorePanel", "weirdPanel", "underPanel", "worldPanel"]) $(id).hidden = true;
  $("rymPanel").hidden = false; $("fScroll").scrollTop = 0; $("fTitle").textContent = "Tune: Only RYM"; $("clear").hidden = true;
  $("chips").replaceChildren(); $("fCount").hidden = true; // Every Noise's search and filters don't apply here
  showPick();
  $("qf").value = rymQ; $("qfSongs").hidden = true;
  if (S.view !== "map" && S.view !== "list") setView("map"); else rymView();
  setAccent(); syncPlay();
  rymIndex().then(rymOnly).then(() => { if (isRym() && !document.body.dataset.realm) {
    if (was && twins.has(was.i)) S.rymGenre = twins.get(was.i).slug;
    RYMMode.open({ genre: S.rymGenre, q: rymQ }); if (S.pg) openPage(S.pg.k, S.pg.id, S.pg.by); } },
    () => { SpotifyLink.toast("Couldn't load RYM mode.", true); setMode("explore", false); });
}
function leaveRym() {
  const o = S.rymGenre && rymAt.get(S.rymGenre), same = o && twins.get(o.g.i) === o.r;
  S.sel = same ? o.g : o || S.pg ? null : enBack; S.rymGenre = null; enBack = null; kin = S.sel ? similar(S.sel, 10) : []; kinSet = new Set(kin); // back at the same genre, or the one you came from
  $("detail").hidden = !S.sel && !S.pg; if (S.sel) document.body.dataset.detail = "";
  if (window.RYMMode) RYMMode.close();
  $("prev").setAttribute("aria-label", "Previous"); $("prev").title = "Previous (P)";
  $("rymPanel").hidden = true;
  rymQ = $("qf").value; $("qf").value = S.q; $("qfSongs").hidden = false; rymTint = null;
  return o && !same ? o.r.slug : null;
}
function rymSongBtns() { // an album with song marks: a song back and on, beside the play button
  const pr = rymBar() && window.RYMMode && RYMMode.progress && RYMMode.progress(), on = !!(pr && pr.songs.length > 1), s = pr && pr.song;
  $("sPrev").hidden = $("sNext").hidden = !on;
  if (on) { const last = !!s && s.n >= s.of, t = last ? "Next album" : "Next song in this album"; if ($("sNext").title !== t + " (.)") { $("sNext").title = t + " (.)"; $("sNext").setAttribute("aria-label", t); } } // past the last song: the next album
}
setInterval(() => { if (rymBar()) rymSongBtns(); else if (!$("sPrev").hidden) $("sPrev").hidden = $("sNext").hidden = true; }, 1000);
$("sPrev").onclick = () => window.RYMMode && RYMMode.skipSong(-1);
$("sNext").onclick = () => window.RYMMode && RYMMode.skipSong(1);
function rymDock() { rymDock_(); showUpNext(); }
function rymDock_() { // RYM mode: the bar shows the album playing, and its buttons step through the genre's albums
  const n = window.RYMMode && RYMMode.now();
  setIc("dPlayIc", n && n.playing ? "pause" : "play"); $("dPlay").setAttribute("aria-label", n && n.playing ? "Pause" : "Play");
  nowText(n ? n.song && n.song.title ? n.song.title : n.album : "Pick a genre, any genre", n ? n.artist : "or press play for a surprise", n ? n.genre : "");
  drawWave();
  $("dTile").disabled = !n; $("dTile").setAttribute("aria-label", n ? "Show " + n.genre : "Nothing playing");
  $("prev").disabled = !(n && n.prev); $("skip").disabled = !(n && n.next);
  rymSongBtns();
  for (const [id, t] of [["prev", "Previous album in this genre"], ["skip", "Next album in this genre"]]) { $(id).setAttribute("aria-label", t); $(id).title = t + " (" + { prev: "P", skip: "J" }[id] + ")"; }
  rymSave(); showWhy(); mediaSync();
  petals($("dPetal"), [70, 45, 85, 55, 65], "currentColor");
}
addEventListener("rym-now", e => {
  const n = e.detail; if (n && n.playing) { setAir("rym"); logAlbum(n); } else if (!n && air === "rym") air = "";
  syncPlay(); if (isRym()) draw();
});
addEventListener("sound-now", e => { // realms.js: a recording or a station started, paused or stopped
  const n = e.detail; if (n && n.playing) { setAir("sound"); logSound(n); } else if (!n && air === "sound") air = "";
  syncPlay();
});
addEventListener("rym-list", () => { if (isRym()) rymBuild(); });
$("dock").addEventListener("click", e => { // RYM mode: the bar's buttons act on RYM's albums
  if (!rymBar() || !window.RYMMode) return;
  const b = e.target.closest("button"), n = RYMMode.now();
  const open = () => { if (n) openRym(n.slug); }; // from anywhere: its genre's page
  const act = b && { dPlay: () => RYMMode.toggle(), prev: () => RYMMode.prev(), skip: () => RYMMode.next(), dTile: () => n && openPage("album", n.album, n.artist), dGenre: open }[b.id];
  if (!act) return;
  e.stopImmediatePropagation(); e.preventDefault(); act();
}, true);
addEventListener("rym-select", e => { // rym.js opened or closed a genre's page
  if (!e.detail) return;
  if (e.detail.slug) S.pg = null; else if (S.pg) return;
  const slug = e.detail.slug, o = slug && rymAt.get(slug), color = e.detail.color || (o && o.g.color);
  if (isRym()) S.rymGenre = slug; else { S.rg = slug; if (slug) { S.sel = null; kin = []; kinSet = new Set(); if (!wide() && filtersOpen()) setFilters(false); } }
  rymTint = color ? { color } : null; accentKey = ""; cssCache = null; setAccent(); syncPlay(); saveHash();
  if (S.view === "map") { chromeDirty = true; layout(true); if (o) setTimeout(() => (isRym() || S.rg === slug) && centre(o.g), 340); }
  else if (!isRym()) { if (S.view === "list") renderList(); else if (S.view === "time") renderTimeline(); else renderOrigins(); }
});
// ---------- Only RYM's map: each RYM genre by the Every Noise genre most like it (scripts/build_rym.js finds which)
const rymAt = new Map(); let rymDots = [], rymHov = null;
const RYM_HOW = { hand: "Close to", same: "The same genre as Every Noise's", name: "By its name, close to", artists: "Where most of its artists are, close to", desc: "By its description, close to", few: "Where a few of its artists are, close to" };
function rymBuild() { // the dots for the genres in RYM's list
  if (!window.RYMMode || !RYMMode.loaded()) return;
  const list = RYMMode.list();
  rymDots = list.map(rymPlace).filter(Boolean).map(o => ({ ...o })); spread(rymDots);
  if (S.view === "map") $("count").textContent = `${num(rymDots.length)} genre${rymDots.length === 1 ? "" : "s"}`;
  rymHov = null; hazeDirty = chromeDirty = true; draw();
}
function rymView() { // map or list
  if (S.view === "map") { resize(); rymBuild(); }
  else if (window.RYMMode && RYMMode.loaded()) { const n = RYMMode.list().length; $("count").textContent = `${n.toLocaleString("en")} genre${n === 1 ? "" : "s"}`; }
}
function paintDots(css) { // RYM's genres: a dot; a ring when no songs come with it, or no albums
  ctx.lineWidth = 1.25; const only = !isRym();
  for (const o of rymDots) {
    const X = sx(posX[o.g.i]) + o.dx, Y = sy(posY[o.g.i]) + o.dy; o.X = X; o.Y = Y;
    if (X < -14 || Y < -14 || X > W + 14 || Y > H + 14) { o.X = NaN; continue; }
    const c = colors[o.g.i], R = only ? Math.min(4, o.R) : o.R; ctx.beginPath(); ctx.arc(X, Y, R, 0, 7);
    if (o.r.n && !only) { ctx.fillStyle = c; ctx.fill(); ctx.strokeStyle = css.base; ctx.stroke(); }
    else { if (only) { ctx.fillStyle = css.base; ctx.fill(); ctx.lineWidth = 1.6; } ctx.strokeStyle = c; ctx.stroke(); }
  }
}
function paintNames(css, shown, { put, clash }, cap) { // names: the marked ones first, then the genres with most albums, skipping collisions and the panels
  const sel = window.RYMMode && RYMMode.genre(), now = window.RYMMode && RYMMode.now(), on = now && now.playing ? now.slug : null, placed = [];
  const marked = shown.filter(o => o.r.slug === sel || o.r.slug === on);
  ctx.strokeStyle = css.ink; ctx.lineWidth = 2;
  for (const o of marked) { ctx.beginPath(); ctx.arc(o.X, o.Y, o.R + 3.5, 0, 7); ctx.stroke(); }
  const order = marked.concat(shown.filter(o => !marked.includes(o)).sort((a, b) => b.r.n - a.r.n));
  for (const o of order) {
    if (placed.length > cap) break;
    const big = marked.includes(o), f = big ? 15 : 12.5;
    ctx.font = `${big ? 600 : 400} ${f}px ${FONT}`;
    const w = ctx.measureText(o.r.name).width, left = o.X + o.R + 5 + w > W - 6, x0 = left ? o.X - o.R - 5 - w : o.X + o.R + 5;
    const b = [x0 - 4, o.Y - f * .62 - 1, x0 + w + 4, o.Y + f * .62 + 1];
    if (!big && clash(b)) continue;
    put(b); placed.push([o, x0, f, big]);
  }
  ctx.textBaseline = "middle"; ctx.textAlign = "left"; ctx.lineJoin = "round";
  for (const [o, x0, f, big] of placed.reverse()) {
    ctx.font = `${big ? 600 : 400} ${f}px ${FONT}`;
    ctx.globalAlpha = .85; ctx.strokeStyle = css.base; ctx.lineWidth = 3.5; ctx.strokeText(o.r.name, x0, o.Y); ctx.globalAlpha = 1;
    ctx.fillStyle = big ? css.ink : labelCol[o.g.i]; ctx.fillText(o.r.name, x0, o.Y);
  }
}
function boxes() { // the names' boxes placed so far, in a grid, so that no two overlap
  const cell = 60, grid = new Map();
  const each = (b, fn) => { for (let gx = Math.floor(b[0] / cell); gx <= Math.floor(b[2] / cell); gx++) for (let gy = Math.floor(b[1] / cell); gy <= Math.floor(b[3] / cell); gy++) if (fn(gx * 4096 + gy)) return true; return false; };
  return { clash: b => each(b, key => (grid.get(key) || []).some(o => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1])), put: b => { each(b, key => { (grid.get(key) || grid.set(key, []).get(key)).push(b); }); } };
}
function paintRym(css) {
  paintDots(css); const room = boxes(); chrome.forEach(room.put);
  paintNames(css, rymDots.filter(o => o.X === o.X), room, Math.max(24, W * H / 9000));
}
function rymNear(px, py, reach) {
  let best = null, bd = 1e9;
  for (const o of rymDots) if (o.X === o.X) { const d = Math.hypot(o.X - px, o.Y - py) - o.R; if (d < reach && d < bd) { bd = d; best = o; } }
  return best;
}
function rymTip(o, px, py) {
  const tip = $("tip");
  if (o !== rymHov) {
    rymHov = o; cv.classList.toggle("over", !!o); paintFx();
    if (o) { const n = o.r.n; tip.replaceChildren(el("strong", { textContent: o.r.name }), el("div", { textContent: n ? `${n} album${n === 1 ? "" : "s"} from RateYourMusic` : "No albums archived" }), el("div", { textContent: isRym() && o.how === "same" ? "Also has songs on the whole map" : `${RYM_HOW[o.how]} ${o.g.genre}` })); }
  }
  if (o || !hover) tip.hidden = !o;
  if (o) {
    const w = tip.offsetWidth, h = tip.offsetHeight, top = py + 30;
    tip.style.left = Math.max(4, px + 18 + w > W ? px - w - 14 : px + 18) + "px";
    tip.style.top = Math.max(4, top + h > H - 110 ? py - h - 26 : top) + "px";
  }
}
window.EN_GENRES = (() => { // Every Noise's genre of the same name as a RYM genre, and a way to go to it
  const key = s => String(s || "").toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/&/g, "and").replace(/[^\p{L}\p{N}]+/gu, "");
  let by = null;
  return {
    key, byName: n => { if (!by) { by = new Map(); for (const g of G) if (!by.has(key(g.genre))) by.set(key(g.genre), g); } return by.get(key(n)) || null; },
    show: g => { toMode("explore"); select(g, true); centre(g); },
    of: x => (x.en && bySlug.get(x.en)) || null,
    same: x => { const o = rymAt.get(x.slug); return o && twins.get(o.g.i) === o.r ? o.g : null; }, heart: g => favGenre(g), kept: g => isFavG(g), // one heart for a genre both have
    take: x => { const o = !isRym() && rymAt.get(x.slug); if (!o || twins.get(o.g.i) !== o.r) return false; openRym(x.slug); return true; }, // a genre both have opens as one
    rymNear: x => { // for the page rym.js draws: what is close to it
      const o = rymAt.get(x.slug); if (!o) return { rym: [], en: [] };
      return { rym: rymClose(o.g, 12, x).map(y => ({ name: y.name, go: () => isRym() ? RYMMode.select(y.slug) : openRym(y.slug) })), en: isRym() ? [] : [o.g, ...similar(o.g, 7)].map(g => ({ name: g.genre, go: () => { select(g, true); centre(g); } })) };
    },
  };
})();
const UG = window.Underground, UM = [
  { k: "uName", name: "Its name says so", short: "Name" }, { k: "uKin", name: "The company it keeps", short: "Company" }, { k: "uObs", name: "How few know it", short: "Obscure" },
];
const UDEF = () => ({ out: new Set(UG.OUT.map(o => o.k)), signs: new Set(UG.SIGNS.map(s => s.k)), words: "", skip: 1500, lean: 10, byName: true, bySound: true, byScene: false, cap: 40, unheard: false, rep: new Set() });
const UD = UDEF(); let UC = null, uLean = null, funnel = [], uScorePool = [];
function ensureUnder() {
  if (UC) return;
  const trad = g => (TRAD.test(g.text) || any(g.fam, TRAD_FAM)) && !STILL_ODD.test(g.text);
  UC = UG.compute(G, trad, g => STOCK.test(g.text), g => SPOKEN.test(g.text)); uLean = new Uint8Array(N);
}
const uHits = i => { const h = UC.info[i].hit; return UG.SIGNS.filter(s => UD.signs.has(s.k) && h[s.k]); };
// extreme metal has its own sound, so it does not get to vouch for everything that sounds like it
const uSeed = i => uHits(i).some(s => s.k !== "extreme");
const uOwn = () => UG.make(UD.words.toLowerCase().split(",").map(s => s.trim()).filter(Boolean));
function applyUnder() {
  ensureUnder();
  const groups = parseQuery(S.q), own = uOwn(), seed = G.map((_, i) => uSeed(i) ? 1 : 0);
  const outC = {}, signC = {}, waysC = { byName: 0, bySound: 0, byScene: 0 };
  let hid = new Set();
  if (UD.rep.size) { ensureMetrics(); for (const slug of UD.rep) { const g = bySlug.get(slug); if (g) { hid.add(g); closest(g, 100).forEach(o => hid.add(o)); } } }
  let a = [], steps = [["All genres", N]];
  for (const g of G) {
    const x = UC.info[g.i];
    let l = 0; for (let n = 0; n < UC.K; n++) l += seed[UC.near[g.i * UC.K + n]];
    uLean[g.i] = l; gone[g.i] = 0; match[g.i] = 0;
    for (const key in x.out) outC[key] = (outC[key] || 0) + 1;
    const hits = uHits(g.i);
    g.uName = hits.length ? 100 : UD.byScene && x.scene ? 50 : 0; g.uKin = Math.min(100, l / (UC.K / 2) * 100); g.uObs = 100 - g.popularity;
    g.uscore = (g.uName + g.uKin + g.uObs) / 3;
    g.why = Object.keys(x.out).filter(key => UD.out.has(key)); g.ownWord = own ? (own.exec(g.text) || [null])[0] : null;
    if (!g.why.length && !g.ownWord && !hid.has(g)) a.push(g);
  }
  steps.push(["Not made to sell", a.length]);
  a = a.filter(g => g.rank > UD.skip && !(UD.unheard && heard.has(g.slug) && g !== S.sel));
  steps.push([UD.skip ? `Below rank ${num(UD.skip)}` : "Any popularity", a.length]);
  a = a.filter(g => {
    const x = UC.info[g.i], n = uHits(g.i), s = uLean[g.i] >= UD.lean;
    for (const h of n) signC[h.k] = (signC[h.k] || 0) + 1;
    if (n.length) waysC.byName++; if (s) waysC.bySound++; if (x.scene) waysC.byScene++;
    return UD.byName && n.length || UD.bySound && s || UD.byScene && x.scene;
  });
  steps.push(["Show a sign of it", a.length]);
  if (groups.length) { a = a.filter(g => { const t = S.qArtist ? g.text2 : g.text; return groups.some(gr => gr.every(x => x.test(t) !== x.not)); }); steps.push(["Match your search", a.length]); }
  a.sort((p, q) => q.uscore - p.uscore || q.rank - p.rank);
  if (UD.cap < 200) {
    const c = new Map();
    a = a.filter(g => { if (g.families.some(f => (c.get(f) || 0) >= UD.cap)) return false; g.families.forEach(f => c.set(f, (c.get(f) || 0) + 1)); return true; });
    steps.push([`At most ${UD.cap} per family`, a.length]);
  }
  results = a; results.forEach(g => { match[g.i] = 1; }); funnel = steps;
  sortResults(); refreshUnder(outC, signC, waysC); renderChips();
  $("count").textContent = `${results.length.toLocaleString("en")} underground genres`;
  afterFilter();
}
// ---- panel
const uUI = { out: new Map(), signs: new Map() };
function wordRow(host, map, item, set, words) {
  const cb = el("input", { type: "checkbox", ariaLabel: item.name }), n = el("b"); cb.setAttribute("role", "switch");
  cb.onclick = e => e.stopPropagation(); cb.onchange = () => { cb.checked ? set().add(item.k) : set().delete(item.k); applyFilters(); };
  const sw = el("span", { className: "switches" }, cb); sw.onclick = e => e.stopPropagation();
  host.append(el("div", { className: "grp" }, el("details", {}, el("summary", {}, el("span", { textContent: item.name }), n), el("p", { textContent: words })), sw));
  map.set(item.k, { cb, n });
}
for (const o of UG.OUT) wordRow($("uOut"), uUI.out, o, () => UD.out, o.k === "trad" ? "Names of folk, classical and traditional styles and instruments, plus those two families. Anything also named as experimental, noise, metal or similar stays. The list is TRAD in app.js." : "Words: " + o.list.join(", ").replace(/\*/g, "…") + (o.k === "use" || o.k === "spoken" ? ", and the longer list Weird mode uses" : ""));
for (const s of UG.SIGNS) wordRow($("uSigns"), uUI.signs, s, () => UD.signs, "Words: " + s.list.join(", ").replace(/\*/g, "…"));
for (const key of ["byName", "bySound", "byScene", "unheard"]) $("u-" + key).onchange = e => { UD[key] = e.target.checked; applyFilters(); };
for (const key of ["skip", "lean", "cap"]) $("u-" + key).oninput = e => { UD[key] = +e.target.value; queueFilters(); };
$("uWords").onchange = e => { UD.words = e.target.value; applyFilters(); };
$("uReset").onclick = () => { Object.assign(UD, UDEF()); S.q = $("qf").value = ""; applyFilters(); };
$("uDig").onclick = dig;
function refreshUnder(outC, signC, waysC) {
  uUI.out.forEach(({ cb, n }, key) => { cb.checked = UD.out.has(key); n.textContent = (outC[key] || 0).toLocaleString("en"); });
  uUI.signs.forEach(({ cb, n }, key) => { cb.checked = UD.signs.has(key); n.textContent = (signC[key] || 0).toLocaleString("en"); });
  for (const key of ["byName", "bySound", "byScene"]) { $("u-" + key).checked = UD[key]; $("n-" + key).textContent = waysC[key].toLocaleString("en"); }
  $("u-unheard").checked = UD.unheard; if (document.activeElement !== $("uWords")) $("uWords").value = UD.words;
  for (const key of ["skip", "lean", "cap"]) $("u-" + key).value = UD[key];
  $("v-skip").textContent = UD.skip ? `top ${num(UD.skip)}` : "none"; $("v-lean").textContent = `${UD.lean} of 40`; $("v-cap").textContent = UD.cap >= 200 ? "no limit" : UD.cap;
  $("funnel").replaceChildren(...funnel.map(([t, n], i) => { const b = el("i"); b.style.width = Math.max(.8, n / N * 100) + "%"; return el("div", { className: i === funnel.length - 1 ? "end" : "" }, el("span", { textContent: t }), el("b", { textContent: n.toLocaleString("en") }), el("u", {}, b)); }));
}
function underReasons(g) {
  const x = UC.info[g.i], out = [];
  if (!match[g.i]) {
    if (g.why.length) out.push(...g.why.map(key => { const o = UG.OUT.find(o => o.k === key); return `Taken out by ${o.name}${key === "trad" ? "" : `: “${x.out[key]}”`}.`; }));
    if (g.ownWord) out.push(`Taken out by your word “${g.ownWord}”.`);
    if (g.rank <= UD.skip) out.push(`Taken out for being number ${num(g.rank)} by popularity.`);
    if (!out.length) out.push("Not in the results right now: no sign strong enough, its family is full, or you hid it.");
  }
  const hits = uHits(g.i);
  if (hits.length) out.push(`Its name says “${x.hit[hits[0].k]}” (${hits[0].name.toLowerCase()}).`);
  const pals = []; for (let n = 0; n < UC.K && pals.length < 3; n++) { const j = UC.near[g.i * UC.K + n]; if (uSeed(j)) pals.push(G[j].genre); }
  out.push(uLean[g.i] ? `${uLean[g.i]} of the 40 genres that sound closest are named as underground${pals.length ? `, such as ${pals.join(", ")}` : ""}. About 3 would be usual.` : "None of the 40 genres that sound closest are named as underground.");
  if (x.scene) out.push(`A local scene: ${g.regions.join(", ")} and “${x.scene}”.`);
  out.push(`Number ${num(g.rank)} of ${num(N)} by popularity.`);
  return out;
}
// ---------- world mode: music that belongs to a place, by place and by kind
function isWorld() { return S.mode === "world"; }
const GW = window.World, GDEF = () => ({ kinds: new Set(GW.KINDS.filter(x => x.on).map(x => x.k)), in: new Set(), skip: 1000, unheard: false, rep: new Set() });
const GD = GDEF(); let worldDone = false;
const KIND = Object.fromEntries(GW.KINDS.map(x => [x.k, x]));
function ensureWorld() {
  if (worldDone) return; worldDone = true;
  GW.compute(G, extra, g => STOCK.test(g.text), g => SPOKEN.test(g.text)).forEach((w, i) => { const g = G[i]; g.world = w; g.kind = w ? KIND[w.kind].name : ""; g.places = w ? w.places : []; });
}
function applyWorld() {
  ensureWorld();
  const groups = parseQuery(S.q), kindC = {}, placeC = new Map(), hid = new Set();
  if (GD.rep.size) { ensureMetrics(); for (const slug of GD.rep) { const g = bySlug.get(slug); if (g) { hid.add(g); closest(g, 100).forEach(o => hid.add(o)); } } }
  results = [];
  for (const g of G) {
    match[g.i] = gone[g.i] = 0;
    const w = g.world; if (!w || hid.has(g) || g.rank <= GD.skip || GD.unheard && heard.has(g.slug) && g !== S.sel) continue;
    const t = S.qArtist ? g.text2 : g.text; if (groups.length && !groups.some(gr => gr.every(x => x.test(t) !== x.not))) continue;
    const here = !GD.in.size || w.places.some(p => GD.in.has(p)), kind = GD.kinds.has(w.kind);
    if (here) kindC[w.kind] = (kindC[w.kind] || 0) + 1; // a list's counts ignore its own picks
    if (kind) for (const p of w.places) placeC.set(p, (placeC.get(p) || 0) + 1);
    if (here && kind) { match[g.i] = 1; results.push(g); }
  }
  sortResults(); refreshWorld(kindC, placeC); renderChips();
  $("count").textContent = `${results.length.toLocaleString("en")} world genres`;
  afterFilter();
}
const gUI = { kinds: new Map(), places: new Map(), groups: [] };
for (const x of GW.KINDS) wordRow($("gKinds"), gUI.kinds, x, () => GD.kinds, (x.k === "local" ? "Any name from outside Europe and North America with no global style word in it, plus: " : "Words: ") + x.list.join(", ").replace(/\*/g, "…"));
for (const [name, list] of GW.PLACES) {
  const all = el("button", { className: "link", textContent: "All of it" }), sum = el("b"), box = el("div", { className: "facet" });
  all.onclick = () => { const on = list.every(p => GD.in.has(p)); for (const p of list) on ? GD.in.delete(p) : GD.in.add(p); applyFilters(); };
  for (const p of list) { const cb = el("input", { type: "checkbox" }), n = el("b"), row = el("label", {}, cb, el("span", { textContent: p }), n); cb.onchange = () => { cb.checked ? GD.in.add(p) : GD.in.delete(p); applyFilters(); }; gUI.places.set(p, { cb, n, row }); box.append(row); }
  const d = el("details", {}, el("summary", {}, el("span", { textContent: name }), sum), el("div", {}, ...(list.length > 1 ? [all] : []), box));
  gUI.groups.push({ list, sum, all, d }); $("gPlaces").append(d);
}
$("g-skip").oninput = e => { GD.skip = +e.target.value; queueFilters(); };
$("g-unheard").onchange = e => { GD.unheard = e.target.checked; applyFilters(); };
$("gReset").onclick = () => { Object.assign(GD, GDEF()); S.q = $("qf").value = ""; applyFilters(); };
$("gDig").onclick = dig;
function refreshWorld(kindC, placeC) {
  gUI.kinds.forEach(({ cb, n }, key) => { cb.checked = GD.kinds.has(key); n.textContent = (kindC[key] || 0).toLocaleString("en"); });
  gUI.places.forEach(({ cb, n, row }, p) => { const c = placeC.get(p) || 0; cb.checked = GD.in.has(p); n.textContent = c.toLocaleString("en"); row.classList.toggle("zero", !c && !cb.checked); });
  for (const { list, sum, all } of gUI.groups) {
    const picked = list.filter(p => GD.in.has(p)).length, c = list.reduce((s, p) => s + (placeC.get(p) || 0), 0);
    sum.textContent = picked ? `${picked === list.length ? "all" : picked} picked` : c.toLocaleString("en"); sum.classList.toggle("on", !!picked); all.textContent = picked === list.length ? "None of it" : "All of it";
  }
  $("g-skip").value = GD.skip; $("v-gskip").textContent = GD.skip ? `top ${num(GD.skip)}` : "none"; $("g-unheard").checked = GD.unheard;
}
function worldReasons(g) {
  const w = g.world, out = [];
  if (!w) return ["Nothing in its name ties it to a place or a tradition."];
  if (!match[g.i]) {
    if (!GD.kinds.has(w.kind)) out.push(`“${g.kind}” is switched off.`);
    if (GD.in.size && !w.places.some(p => GD.in.has(p))) out.push("It is from somewhere you haven't picked.");
    if (g.rank <= GD.skip) out.push(`Left out for being number ${num(g.rank)} by popularity.`);
    if (!out.length) out.push("Hidden by your search, or by a genre you said no to.");
  }
  const m = KIND[w.kind].re.exec(g.text);
  out.push(`${g.kind}${m ? `: its name says “${m[0]}”` : ": a local name with no global style in it"}.`);
  out.push(w.places[0] === GW.UNPLACED ? "Not tied to a single place." : `From ${w.places.join(", ")}.`, `Number ${num(g.rank)} of ${num(N)} by popularity.`);
  return out;
}
const travel = g => { const from = new Set(g.places || []); return similarIn(g, results.filter(o => !heard.has(o.slug) && !o.places.some(p => from.has(p)))); };
const deeper = g => similarIn(g, results.filter(o => o.rank > g.rank + 150 && !heard.has(o.slug)));
const similarIn = (g, pool) => { let best = null, bd = Infinity; for (const o of pool) if (o !== g) { let s = 0; for (const d of SOUND) s += ((o[d] - g[d]) / stats[d].sd) ** 2; if (s < bd) { bd = s; best = o; } } return best; };

// ---------- artists: every artist in the data and the genres they are in (data/artists.js, fetched when first needed)
let artistsAsked = null, AL = [], AM = new Map();
const fold = s => { s = s.toLowerCase(); return /^[ -~]*$/.test(s) ? s : s.normalize("NFKD").replace(/\p{M}/gu, ""); };
const DATA_V = "20261207a", SEARCH_V = "20261225a"; // SEARCH_V: change it when scripts/build_search.py has written a new data/search.js
const loadArtists = () => artistsAsked = artistsAsked || new Promise((ok, no) => {
  const s = el("script", { src: "data/artists.js?v=" + DATA_V });
  s.onload = () => { // 118,000 lines: read a slice at a time, so the page never stops to do it
    const of = t => t ? t.split(",").map(x => parseInt(x, 36)) : [], many = t => t ? t.split(",").length : 0;
    const lines = window.EN_ARTISTS.split("\n"), list = []; let at = 0;
    (function slice() {
      const end = Math.min(lines.length, at + 6000);
      for (; at < end; at++) {
        const [n, a, b] = lines[at].split("\t"); let set;
        const x = { n, f: fold(n), many: many(a) * 2 + many(b), get set() { return set = set || new Set([...of(a), ...of(b)]); } };
        list.push(x); if (!AM.has(x.f)) AM.set(x.f, x);
      }
      if (at < lines.length) return setTimeout(slice);
      AL = list; window.EN_ARTISTS = ""; ok();
    })();
  };
  s.onerror = () => { artistsAsked = null; no(); };
  document.head.append(s);
});
const findArtist = n => AM.get(fold(n));
setTimeout(() => (window.requestIdleCallback || setTimeout)(() => loadArtists().catch(() => {})), 2500); // ready before the first search
// ---------- the search box: genres, albums, artists and sounds together, each with a play button. Albums and sounds come
// from data/search.js, a small index of both archives, so neither has to load first
let IX = null, ixAsked = null;
const loadIndex = () => ixAsked ||= new Promise((ok, no) => {
  const s = el("script", { src: "data/search.js?v=" + SEARCH_V });
  s.onload = () => {
    const d = window.EN_SEARCH; window.EN_SEARCH = null;
    const rym = d.rym.map(l => { const [slug, name, play, n, near] = l.split("\t"); return { slug, name, f: fold(name), play: +play, n: +n, near }; });
    const albums = d.albums.map(l => { const [album, artist, year, play, ratings, in_] = l.split("\t"); return { album, artist, year, play: !!play, ratings: +ratings || 0, in_, f: fold(album), fa: fold(artist), get at() { return this.in_.split(",").map(x => { const [i, rank] = x.split(":"); return { g: rym[parseInt(i, 36)], rank: +rank }; }); } }; });
    const sounds = Object.entries(d.sounds).flatMap(([realm, list]) => list.map(l => { const [id, name, alt, top, n, country, says] = l.split("\t"); return { realm, id, name, alt, top, n: +n, country, says: says ? says.split(",") : [], f: fold(name), fa: fold(alt) }; }));
    ok(IX = { rym, albums, artists: Find.artistsOf(albums), sounds, places: placesOf(d.places, sounds) });
  };
  s.onerror = () => { ixAsked = null; s.remove(); no(); };
  document.head.append(s);
});
const albumKey = (slug, a) => { const f = s => String(s || "").toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/\s+/g, " ").trim(); return "a|" + slug + "|" + f(a.artist) + "|" + f(a.album); }; // as rym.js names it
const REALM_SAY = { animals: "Animals", languages: "Languages", earth: "Earth", places: "Radio", instruments: "Instruments" };
const plus = (t, x) => [t, x].filter(Boolean).join(" · ");
function searchAll(raw) { // -> [{ name, rows: [{ fit, title, sub, icon, color, open, play }] }], the best fitting kind first
  const q = fold(raw.trim()), only = isRym(), out = [];
  const add = (name, side, list) => { if (list.length) out.push({ name, side, rows: list, fit: list[0].fit }); };
  const rymTwinned = new Set(), genres = [];
  const genreRow = (fit, g) => ({ fit, title: g.genre, sub: plus("Genre", [...g.fam].filter(f => f !== UNTAGGED)[0]), icon: "map", color: g.color, open: () => openGenre(g), play: () => play(g), on: () => isOn(g) });
  const rymRow = (fit, r) => { const near = EN_GENRES.byName(r.near || r.name); return { fit, title: r.name, sub: plus(only ? "Genre on RYM" : "Genre, albums only", r.n + (r.n === 1 ? " album" : " albums")), icon: "disc", color: near ? near.color : "", open: () => openRymGenre(r.slug), play: r.play ? () => playRymAlbum(r.slug) : null }; };
  const artistRow = (fit, a) => { const of = [...a.set].map(i => G[i].genre); return { fit, title: a.n, sub: of.slice(0, 3).join(", ") + (of.length > 3 ? ` and ${of.length - 3} more` : ""), icon: "person", color: "#7a5283", open: () => openPage("who", a.n), play: () => playArtist(G[[...a.set][0]], a.n) }; };
  const makerRow = (fit, a) => ({ fit, title: a.name, sub: `${num(a.n)} album${a.n === 1 ? "" : "s"} on RYM`, icon: "person", color: "#7a5283", open: () => openPage("who", a.name), play: byThem(a.f).some(x => x.play) ? () => { const x = byThem(a.f).find(y => y.play), { slug } = x.at[0].g; playRymAlbum(slug, albumKey(slug, x)); } : null }); // someone known by their albums only
  const makers = !IX || !window.RYM_PACK ? [] : only ? IX.artists : IX.artists.filter(a => !AM.has(a.f)), byKnown = (a, b) => b.many - a.many;
  const placeRow = (fit, x) => ({ fit: fit + .3, title: x.name, sub: "Place: its music, radio and sounds", icon: "pin", color: "#5f640c", open: () => openPage("in", x.name), play: () => playPage("in", x.name) });
  const soundRow = (fit, x) => ({ fit: fit + .6, title: x.name, sub: [REALM_SAY[x.realm], x.top && x.top !== x.name ? x.top : "", x.alt && x.alt !== x.top && x.alt !== x.name ? x.alt : ""].filter(Boolean).join(" · "), icon: x.realm, color: REALM_TINT[x.realm], open: () => openSoundNode(x), play: () => playSoundNode(x) });
  const albumHit = (fit, a) => { const { g } = a.at[0], key = albumKey(g.slug, a); return { fit, title: a.album, sub: [a.artist, a.year].filter(Boolean).join(" · "), icon: "disc", color: "#46617a", open: () => openPage("album", a.album, a.artist), play: a.play ? () => playRymAlbum(g.slug, key) : null }; };
  if (!only) for (const [fit, g] of Find.best(G, q, ["text"], (a, b) => a.rank - b.rank, 5)) {
    rymTwinned.add(EN_GENRES.key(g.genre));
    genres.push(genreRow(fit, g));
  }
  if (IX && window.RYM_PACK) for (const [fit, r] of Find.best(IX.rym, q, ["f"], (a, b) => b.play - a.play, 6)) {
    if (rymTwinned.has(EN_GENRES.key(r.name))) continue;
    genres.push(rymRow(fit + .5, r));
  }
  add("Genres", 0, genres.sort((a, b) => a.fit - b.fit).slice(0, 5));
  let albums = IX && window.RYM_PACK ? Find.best(IX.albums, q, ["f", "fa"], (a, b) => b.ratings - a.ratings, 4) : []; if (IX && window.RYM_PACK && !albums.length) albums = Find.albumsBy(IX.albums, q, 4);
  add("Albums", 0, albums.map(([fit, a]) => albumHit(fit + (Find.fits(a.f, q) === fit ? .2 : .4), a)));
  add("Artists", 0, [...(only ? [] : Find.best(AL, q, ["f"], (a, b) => b.many - a.many || a.n.length - b.n.length, 4).map(([fit, a]) => artistRow(fit + .1, a))), ...Find.best(makers, q, ["f"], byKnown, 4).map(([fit, a]) => makerRow(fit + (only ? .1 : .15), a))].sort((a, b) => a.fit - b.fit).slice(0, 4));
  if (IX && !only) add("Places", 1, Find.best([...IX.places.values()], q, ["f"], (a, b) => b.n - a.n, 3).map(([fit, x]) => placeRow(fit, x)));
  if (IX && !only) add("Sounds", 1, Find.best(IX.sounds, q, ["f", "fa"], (a, b) => b.n - a.n, 8).map(([fit, x]) => soundRow(fit, x)));
  if (!out.length && IX && (only || AL.length)) { // nothing by that name: one a slip of the finger away
    const near = (list, key, by, n, row) => Find.near(list, q, key, by, n).map(([fit, x]) => row(fit, x));
    const l = [...(only ? near(IX.rym, "f", (a, b) => b.play - a.play, 4, rymRow) : [...near(G, "text", (a, b) => a.rank - b.rank, 3, genreRow), ...near(AL, "f", byKnown, 4, (fit, a) => artistRow(fit + .1, a)), ...near([...IX.places.values()], "f", (a, b) => b.n - a.n, 2, placeRow), ...near(IX.sounds, "f", (a, b) => b.n - a.n, 2, soundRow)]),
      ...near(makers, "f", byKnown, 3, (fit, a) => makerRow(fit + .2, a)), ...(window.RYM_PACK ? near(IX.albums, "f", (a, b) => b.ratings - a.ratings, 3, (fit, a) => albumHit(fit + .4, a)) : [])];
    add("Did you mean", 0, l.sort((a, b) => a.fit - b.fit).slice(0, 8));
  }
  return out.sort((a, b) => a.fit - b.fit);
}
const REALM_TINT = { animals: "#2b7a4b", languages: "#7a4fc2", earth: "#23808b", places: "#2f6fb5", instruments: "#9a6f1f" };
function openGenre(g) { hideHits(); $("q").blur(); showGenre(g); }
function openRymGenre(slug, key) { hideHits(); $("q").blur(); openRym(slug, key); }
function playRymAlbum(slug, key) { // plays it in the bar; what you are looking at stays
  rymIndex().then(() => RYMMode.playOn(slug, key)).then(x => { if (!x) SpotifyLink.toast("Nothing of it plays here.", true); }, () => SpotifyLink.toast("Couldn't load RYM's albums. Try again in a moment.", true));
}
const soundsFail = () => SpotifyLink.toast("Couldn't load that part of the page. Try again in a moment.", true);
function openSoundNode(x) { hideHits(); $("q").blur(); loadRealms().then(() => EN_REALM.openFav({ r: x.realm, node: x.id }), soundsFail); }
function playSoundNode(x) { loadRealms().then(() => EN_REALM.playNode(x.realm, x.id), soundsFail); }
function hitRow(h, first) { // a row that opens something, with a play button when it plays
  const tile = el("i", {}, ic(h.icon)); if (h.color) { const c = readable(h.color, 3); tile.style.background = css3(c); tile.style.color = contrast(c, [255, 255, 255]) >= 3 ? "#fff" : "#140c16"; }
  const b = el("button", { className: "hit" + (first === true ? " first" : "") }, tile, el("span", {}, el("strong", { textContent: h.title }), el("small", { textContent: h.sub }))); b.onclick = h.open || h.play;
  const p = h.play && h.open ? el("button", { className: "btn icon bare hplay", ariaLabel: "Play " + h.title, title: "Play it, and stay here" }, ic("play")) : null; if (p) p.onclick = h.play;
  const later = h.queue && h.play ? el("button", { className: "btn icon bare hget", ariaLabel: `Add ${h.title} to the queue`, title: "Add to the queue" }, ic("plus")) : null; if (later) later.onclick = () => addQueue({ title: h.title, sub: h.sub, run: h.play });
  const row = el("div", { className: "hrow" }, b, later, p); if (h.on) { row._on = h.on; row._ic = (p || tile).querySelector("use"); } return row;
}
let hitTurn = 0;
function showHits() {
  const q = $("q").value, t = ++hitTurn, box = $("hits"); let lost = false; // lost: a part of the search couldn't load
  if (!q.trim()) return showRecent(); if (q.trim().length < 2) return hideHits();
  const paint = () => {
    if (t !== hitTurn || document.activeElement !== $("q") && !box.contains(document.activeElement)) return;
    const parts = searchAll(q), row = hitRow, rows = () => [...box.querySelectorAll(".hit")], held = rows().indexOf(document.activeElement); // the arrow keys were on a row: they stay on it as more arrives
    const col = side => el("div", { className: "hcol" }, ...parts.filter(x => x.side === side).flatMap(x => [el("h3", { textContent: x.name }), ...x.rows.map(h => row(h, x === parts[0] && h === x.rows[0]))]));
    const cols = [col(0), col(1)].filter(c => c.childNodes.length), named = isRym() || inRealm() ? 0 : genresNamed(q);
    const foot = named ? el("button", { className: "link", textContent: `Show only the ${num(named)} genre${named === 1 ? "" : "s"} with “${q.trim()}” in the name` }) : null;
    if (foot) foot.onclick = () => { hideHits(); S.q = $("qf").value = q.trim(); applyFilters(); fit(); };
    if (!cols.length) box.replaceChildren(el("p", { className: "quiet", textContent: IX && AL.length ? `Nothing here is called “${q.trim()}”.` : lost ? "Couldn't load the whole search. Check your connection and try again." : "Searching…" }));
    else box.replaceChildren(el("div", { className: "hcols" + (cols.length > 1 ? " two" : "") }, ...cols), ...(foot ? [el("div", { className: "hfoot" }, foot)] : []));
    if (isRym() && IX && (!cols.length || parts[0].name === "Did you mean")) { const all = el("button", { className: "link", textContent: "Look in all genres" }); all.onclick = () => { $("q").focus(); setMode("explore", true); showHits(); }; box.append(el("div", { className: "hfoot" }, all)); }
    if (held >= 0) (rows()[Math.min(held, rows().length - 1)] || $("q")).focus();
    box.hidden = false; $("q").setAttribute("aria-expanded", "true");
  }, gone = () => { lost = true; paint(); };
  paint();
  if (!AL.length) loadArtists().then(paint, gone);
  if (!IX) loadIndex().then(paint, gone);
}
const genresNamed = q => { const gr = parseQuery(q); let n = 0; for (const g of G) if (gr.some(x => x.every(t => t.test(g.text) !== t.not))) n++; return n; };
function showRecent() { // the box is empty: what you looked for before
  const l = Find.recent.list(); if (!l.length || document.activeElement !== $("q")) return hideHits();
  const forget = el("button", { className: "link", textContent: "Forget them" }); forget.onclick = () => { Find.recent.clear(); hideHits(); };
  $("hits").replaceChildren(el("div", { className: "hcol" }, el("h3", { textContent: "Your last searches" }), ...l.map(t => hitRow({ icon: "clock", title: t, sub: "", open: () => { $("q").value = t; $("q").focus(); showHits(); } }))), el("div", { className: "hfoot" }, forget));
  $("hits").hidden = false; $("q").setAttribute("aria-expanded", "true");
}
$("hits").addEventListener("click", e => { if ($("q").value.trim() && e.target.closest(".hrow button")) Find.recent.add($("q").value); }, true); // it led somewhere: kept
function hideHits() { hitTurn++; $("hits").hidden = true; $("q").setAttribute("aria-expanded", "false"); }
function pickArtist(a) { // from an artist's page: shows only this artist's genres, and plays them
  hideHits(); $("q").blur();
  if (inRealm()) toRealm("music");
  if (!isExplore()) setMode("explore", false);
  S.q = $("qf").value = ""; for (const s of ["fam", "reg", "famX", "regX"]) S[s].clear(); S.range = {}; S.artist = a;
  applyFilters(); const g = G[[...a.set][0]];
  select(g, false); fit(); playArtist(g, a.n);
}
// ---------- the pages that are no genre: an artist, an album, a place. They open in the panel where a genre does, over
// whatever view is up, and everything named on one opens its own page.
let allOf = new Set(); // the lists of the open page shown whole
function openPage(k, id, by) {
  hideHits(); $("q").blur(); closeMenus();
  if (inRealm()) toRealm("music");
  rymGo++; const old = S.pg, was = !$("detail").hidden;
  if (!(old && old.k === k && old.id === id && old.by === by)) allOf = new Set();
  S.pg = { k, id, by: by || "", color: "" };
  if (S.rg || isRym()) { S.rg = S.rymGenre = null; if (window.RYMMode) RYMMode.drop(); }
  S.sel = null; kin = []; kinSet = new Set();
  if (!wide() && filtersOpen()) setFilters(false);
  $("detail").hidden = false; document.body.dataset.detail = "";
  drawPage(); $("detail").scrollTop = 0;
  const pg = S.pg; pageNeeds(k).forEach(p => p.then(() => { if (S.pg === pg) drawPage(); }, () => {}));
  if (S.view === "list") isRym() || renderList(); else if (S.view === "time") renderTimeline(); else if (S.view === "place") { if (k === "in") placeGo = id; renderOrigins(); }
  if (!was && S.view === "map") layout(true);
  saveHash(); draw();
}
const pageNeeds = k => [loadIndex(), ...(HAS_RYM() ? [rymIndex()] : []), ...(k === "album" ? [] : [loadHistory()]), ...(k === "who" ? [loadArtists()] : k === "in" ? [loadMap()] : [])];
function drawPage() {
  const pg = S.pg; if (!pg) return;
  const d = { who: whoPage, album: albumPage, in: placePage }[pg.k](pg);
  pg.color = d.color || ""; accentKey = "";
  const go = el("button", { id: "pgPlay", className: "playPill", disabled: !d.play }, ic("play"), "Play " + (d.say || d.title)); go.onclick = d.play;
  if (pg.k !== "album") d.acts = [heartBtn(() => isFavP(pg.k, d.title), d.title, () => favPage(pg.k, d.title))];
  if (d.play) d.menu = [["Add to the queue", () => addQueue({ title: d.title, sub: d.what, run: d.play })], ...(d.menu || [])];
  const menu = d.menu && d.menu.length ? pageMenu(d.menu) : null, top = $("detail").scrollTop;
  $("detail").replaceChildren(el("div", { className: "face" }, faceNav(() => select(null)), el("p", { className: "what", textContent: d.what }), el("h2", { textContent: d.title }), el("p", { className: "born" }, ...d.sub),
    el("div", { className: "acts" }, go, ...(d.acts || []), menu)), el("div", { className: "in pgIn" }, ...d.body.filter(Boolean)));
  $("detail").scrollTop = top; syncPlay();
}
function pageMenu(items) {
  const b = el("button", { className: "btn icon bare", ariaLabel: "More", title: "More" }, ic("more")), m = el("div", { className: "pop", hidden: true }, ...items.map(([t, to]) => {
    if (typeof to === "string") return el("a", { textContent: t, href: to, target: "_blank", rel: "noopener" });
    const x = el("button", { textContent: t }); x.onclick = to; return x; }));
  b.onclick = () => { m.hidden = !m.hidden; }; m.onclick = () => { m.hidden = true; };
  const box = el("div", { className: "menu" }, b, m); box.addEventListener("focusout", e => { if (!box.contains(e.relatedTarget)) m.hidden = true; }); return box;
}
function part(name, list, n, make, wrap) { // a titled list, its first n until asked for all
  if (!list.length) return null;
  const all = allOf.has(name), more = el("button", { className: "link", textContent: all ? "Show fewer" : `Show all ${num(list.length)}` }); more.onclick = () => { all ? allOf.delete(name) : allOf.add(name); drawPage(); };
  return el("section", {}, el("div", { className: "pgHead" }, el("h3", { textContent: name }), list.length > n ? more : null), el("div", { className: wrap || "" }, ...(all ? list.slice(0, 400) : list.slice(0, n)).map(x => make(x))));
}
const pillFor = (title, small, fn) => { const b = el("button", {}, title, small ? el("small", { textContent: small }) : null); b.onclick = fn; return b; };
const nameLink = (t, fn) => { const b = el("button", { className: "link", textContent: t }); b.onclick = fn; return b; };
const goGenre = g => { if (isRym() && twins.has(g.i)) return openRym(twins.get(g.i).slug); showGenre(g); };
const albumRow = (a, sub) => ({ icon: "disc", queue: true, color: albumColor(a), title: a.album, sub: sub || plus(a.artist, a.year), open: () => openPage("album", a.album, a.artist), play: a.play ? () => playRymAlbum(a.at[0].g.slug, albumKey(a.at[0].g.slug, a)) : null });
const rymColor = slug => { const o = rymAt.get(slug); return o ? o.g.color : "#46617a"; };
const albumColor = a => rymColor(a.at[0].g.slug);
const byThem = f => IX && HAS_RYM() ? IX.albums.filter(a => a.fa === f || a.fa.includes(f) && a.fa.split(/ (?:&|and|with|feat\.?|x) | \/ |, /).includes(f)) : []; // the index has the best known first
function whoPage(pg) {
  const a = findArtist(pg.id), f = fold(pg.id), name = a ? a.n : pg.id, only = isRym(), gs = a && !only ? [...a.set].map(i => G[i]) : [], albums = byThem(f);
  const h = HIS && gs.map(g => (hisOf(g).h || []).find(x => fold(x[0]) === f)).find(Boolean), g0 = gs[0];
  const rg = [...new Map(albums.flatMap(x => x.at.map(y => [y.g.slug, y]))).values()].sort((x, y) => x.rank - y.rank);
  if (g0 && !pg.songs) { // their songs, from the first genre they are in
    pg.songs = []; loadSongs(g0).then(() => { const own = Find.once([g0, ...(g0.songs || [])].filter(x => !x.want && x.artist && Apple.norm(x.artist) === Apple.norm(name) && canHear(x)), x => x.track_id); if (!pg.found && own.length) { pg.songs = own; if (S.pg === pg) drawPage(); } }, () => {}); // the ones already here, at once
    artistSongs(g0, name).then(l => { pg.songs = l.filter(canHear); pg.found = true; if (S.pg === pg) drawPage(); }, () => { pg.found = true; if (S.pg === pg) drawPage(); });
  }
  const sub = [h ? "Started in " + h[1] : "", gs.length ? `${num(gs.length)} genre${gs.length === 1 ? "" : "s"}` : "", albums.length ? `${num(albums.length)} album${albums.length === 1 ? "" : "s"} on RYM` : ""].filter(Boolean).join(" · ");
  const first = albums.find(x => x.play), q = encodeURIComponent(name);
  return { what: "Artist", title: name, sub: [sub || (IX && AL.length ? "Nothing more is known about them here" : "Looking them up…")], color: g0 ? g0.color : albums[0] ? albumColor(albums[0]) : "",
    play: g0 ? () => { setNext("artist"); playArtist(g0, name); } : first ? albumRow(first).play : null,
    menu: [...(a && isExplore() ? [["Show only their genres", () => pickArtist(a)]] : []), ["Look for them on Spotify", "https://open.spotify.com/search/" + q + "/artists"], ["Look for them on RYM", "https://rateyourmusic.com/search?searchtype=a&searchterm=" + q]],
    body: [
      g0 && !pg.songs.length ? el("section", {}, el("div", { className: "pgHead" }, el("h3", { textContent: "Songs" })), el("p", { className: "quiet", textContent: pg.found ? "No song of theirs could be found to play here." : "Finding their songs…" })) : part("Songs", pg.songs || [], 6, x => hitRow({ icon: "play", color: g0.color, title: x.track, sub: x.album || name, queue: true, play: () => isOn(g0) && g0.track_id === x.track_id ? play(g0) : loadSongs(g0).then(() => playBy(g0, { ...x, of: name })), on: () => isOn(g0) && g0.track_id === x.track_id })),
      part("Albums", albums, 6, x => hitRow(albumRow(x, plus(x.fa === f ? "" : x.artist, x.year) || "Album"))),
      only ? part("Where they rank", rg, 12, y => pillFor(y.g.name, "#" + y.rank, () => openRym(y.g.slug)), "pills") : part("Genres", gs, 16, g => pillFor(g.genre, "", () => goGenre(g)), "pills")] };
}
function albumPage(pg) {
  const f = fold(pg.id), fa = fold(pg.by), x = IX && (IX.albums.find(a => a.f === f && a.fa === fa) || IX.albums.find(a => a.f === f && (!fa || a.fa.includes(fa))));
  const who = pg.by ? nameLink(pg.by, () => openPage("who", pg.by)) : "";
  if (!x) return { what: "Album", title: pg.id, say: "it", sub: [who], body: [el("p", { className: "quiet", textContent: IX ? "This album isn't in RYM's archive." : "Loading the album…" })] };
  const top = x.at[0].g, key = albumKey(top.slug, x), ready = window.RYMMode && RYMMode.loaded() && rymAt.size, info = ready && RYMMode.about(top.slug, key);
  if (ready && !info && !pg.asked) { pg.asked = true; RYMMode.full(top.slug).then(() => { if (S.pg === pg) drawPage(); }, () => {}); }
  const ranks = x.at.slice().sort((a, b) => a.rank - b.rank), best0 = ranks[0];
  const more = byThem(x.fa).filter(a => a !== x), near = IX.albums.map(a => a !== x && a.fa !== x.fa && [a, a.at.find(y => y.g === best0.g)]).filter(y => y && y[1]).sort((a, b) => a[1].rank - b[1].rank);
  return { what: "Album", title: x.album, say: "it", sub: ["By ", who, ...(x.year ? [" · " + x.year] : [])], color: albumColor(x), play: x.play ? () => playRymAlbum(top.slug, key) : null, acts: info ? [info.star] : [],
    body: [info ? info.box : null,
      part("Where it ranks on RYM", ranks, 12, y => pillFor(y.g.name, "#" + y.rank, () => openRym(y.g.slug, albumKey(y.g.slug, x))), "pills"),
      part("More by " + x.artist, more, 4, a => hitRow(albumRow(a, a.year || "Album"))),
      part("Also at the top of " + best0.g.name, near.slice(0, 40), 5, ([a, y]) => hitRow(albumRow(a, plus(a.artist, "#" + y.rank)))),
      el("p", { className: "note", textContent: "Ranks and ratings from RateYourMusic, as the Wayback Machine archived its charts." })] };
}
// ---- places. One name a country everywhere: the archives' own names are evened out by scripts/build_search.py
const { iso: ISO_NAMES, names: PLACE_NAMES, born: BORN } = window.EN_PLACES;
const placeName = c => PLACE_NAMES[c] || (WMAP && WMAP.c[c] ? WMAP.c[c][0] : ISO_NAMES[c]) || "";
const placeCode = n => Object.keys(ISO_NAMES).concat(WMAP ? Object.keys(WMAP.c) : []).find(c => placeName(c) === n) || "";
function placesOf(at, sounds) { // every place with radio, sounds or instruments: { name, f, n, x, y }
  const m = new Map(), get = name => m.get(name) || m.set(name, { name, f: fold(name), n: 0 }).get(name);
  for (const [name, x, y] of at) Object.assign(get(name), { x, y });
  for (const s of sounds) if (s.country) get(s.country).n++;
  return m;
}
const bornIn = n => { const c = HIS && placeCode(n); return c ? G.filter(g => (hisOf(g).o || []).includes(c)) : []; };
function placePage(pg) {
  const n = pg.id, only = isRym(), born = bornIn(n).filter(g => !only || twins.has(g.i)), known = born.slice().sort((a, b) => a.rank - b.rank);
  const inOrder = born.map(g => [g, hisOf(g).y || 0]).sort((a, b) => (a[1] || 9999) - (b[1] || 9999) || a[0].rank - b[0].rank);
  const here = IX && !only ? IX.sounds.filter(s => s.country === n) : [], of = r => here.filter(s => s.realm === r), radio = of("places");
  const slugs = new Set(born.map(g => twins.get(g.i)).filter(Boolean).map(x => x.slug)), seen = new Set();
  const albums = IX && HAS_RYM() ? IX.albums.filter(a => a.at.filter(y => slugs.has(y.g.slug)).length * 2 >= a.at.length && !seen.has(a.fa) && seen.add(a.fa)).slice(0, 60) : [];
  const says = new Map(); for (const s of radio) for (const l of s.says) says.set(l, (says.get(l) || 0) + 1);
  const langs = IX ? [...says].sort((a, b) => b[1] - a[1]).map(([l]) => IX.sounds.find(s => s.realm === "languages" && s.name === l)).filter(Boolean) : [];
  const sound = s => hitRow({ icon: s.realm, color: REALM_TINT[s.realm], title: s.name, sub: s.realm === "places" ? plus("Radio", s.alt) : plus(s.top, s.realm === "instruments" ? s.alt : ""), open: () => openSoundNode(s), play: () => playSoundNode(s) });
  const count = (l, one, many) => l.length ? `${num(l.length)} ${l.length === 1 ? one : many}` : "", sub = [count(born, "genre", "genres"), count(radio, "station", "stations"), count(of("instruments"), "instrument", "instruments"), count(of("earth"), "recording", "recordings")].filter(Boolean).join(" · ");
  const g0 = known[0];
  return { what: "Place", title: n, sub: [sub || (HIS && WMAP && IX ? "Nothing from here yet" : "Looking around…")], color: g0 ? g0.color : REALM_TINT.places,
    play: only ? (albums.find(a => a.play) ? albumRow(albums.find(a => a.play)).play : null) : g0 ? () => { play(g0); setNext("place", { place: n }); } : radio[0] ? () => playSoundNode(radio[0]) : null,
    menu: S.view === "place" && !libOpen || only ? [] : [["Show it on the world map", () => { closeLib(true); placeGo = n; setView("place"); }]],
    body: [part("Genres that began here", inOrder, 12, ([g, y]) => pillFor(g.genre, y || "", () => goGenre(g)), "pills"),
      part("Albums from those genres", albums, 4, a => hitRow(albumRow(a, plus(plus(a.artist, a.year), a.at.find(y => slugs.has(y.g.slug)).g.name)))),
      part("On the radio", radio, 4, sound), part("Languages on its radio", langs, 12, s => pillFor(s.name, "", () => openSoundNode(s)), "pills"),
      part("Instruments from here", of("instruments"), 4, sound), part("Recorded here", of("earth"), 4, sound),
      el("p", { className: "note", textContent: "Where genres began is from Wikidata, for the genres it knows a country for." })] };
}
const autofilled = el => { try { return el.matches(":autofill"); } catch { try { return el.matches(":-webkit-autofill"); } catch { return false; } } };
let hitWait = 0;
$("q").addEventListener("input", e => { if (autofilled(e.target)) { e.target.value = ""; return; } clearTimeout(hitWait); hitWait = setTimeout(showHits, 60); });
$("q").addEventListener("focus", e => { e.target.select(); loadIndex().catch(() => {}); loadArtists().catch(() => {}); showHits(); });
// Enter opens the first answer. Artists and albums may still be loading then, and what fits best may be among them: a genre
// by exactly that name opens at once, anything else waits for them, at most 2 seconds when there is something to open
let entered = 0;
async function enterSearch() {
  const box = $("q"), q = box.value, t = ++entered, first = () => $("hits").querySelector(".hit.first") || $("hits").querySelector(".hit");
  const wait = [...(AL.length ? [] : [loadArtists()]), ...(IX ? [] : [loadIndex()])], all = Promise.allSettled(wait);
  showHits();
  if (wait.length && !(!isRym() && G.some(g => g.text === fold(q.trim())))) {
    await Promise.race([all, new Promise(ok => setTimeout(ok, 2000))]); if (!first()) await all;
    if (t !== entered || box.value !== q || document.activeElement !== box) return; // typed on, or went elsewhere
    showHits();
  }
  const b = first(); if (b) b.click();
}
$("q").addEventListener("keydown", e => {
  const first = () => $("hits").querySelector(".hit.first") || $("hits").querySelector(".hit");
  if (e.key === "ArrowDown" && !$("hits").hidden && first()) { e.preventDefault(); first().focus(); }
  if (e.key === "Enter") { e.preventDefault(); clearTimeout(hitWait); if (!e.target.value.trim()) return; enterSearch(); }
});
$("hits").addEventListener("keydown", e => {
  const b = [...$("hits").querySelectorAll(".hit, .hfoot button")], here = document.activeElement.closest(".hrow"), i = here ? b.indexOf(here.firstChild) : b.indexOf(document.activeElement);
  if (e.key === "ArrowDown") { e.preventDefault(); b[Math.min(b.length - 1, i + 1)].focus(); }
  if (e.key === "ArrowUp") { e.preventDefault(); i > 0 ? b[i - 1].focus() : $("q").focus(); }
  if (here && (e.key === "ArrowRight" || e.key === "ArrowLeft")) { e.preventDefault(); const x = here.querySelector(e.key === "ArrowRight" ? ".hplay" : ".hit"); if (x) x.focus(); }
});
document.querySelector(".search").addEventListener("focusout", e => { if (!e.currentTarget.contains(e.relatedTarget)) hideHits(); });

// ---------- controls ----------
for (const d of DIMS) { $("ax").append(new Option(d.name, d.k)); $("ay").append(new Option(d.name, d.k)); }
$("ac").append(new Option("Original", "original"), ...DIMS.map(d => new Option(d.name, d.k)));
for (const id of ["ax", "ay"]) $(id).onchange = e => { S[id] = e.target.value; animateTo(); saveHash(); };
$("ac").onchange = e => { S.ac = e.target.value; recolor(); draw(); saveHash(); };
$("fade").onchange = e => { S.fade = e.target.checked; draw(); };
$("qf").addEventListener("input", e => { if (isRym()) { if (window.RYMMode) RYMMode.search(e.target.value); } else { S.q = e.target.value; queueFilters(); } }); // Only RYM: it narrows RYM's genres
$("qArtist").onchange = e => { S.qArtist = e.target.checked; queueFilters(); };
function retheme() {
  EN_BAR(); cssCache = null; accentKey = ""; setIc("themeIc", getCSS().dark ? "sun" : "moon"); recolor(); setAccent(); syncPlay(); draw();
  if (S.sel) renderDetail(S.sel), syncPlay(); else if (S.pg) drawPage(); if (S.view === "list") renderList();
}
try { $("autoCheck").checked = localStorage.getItem("en-auto-check") !== "0"; } catch {}
$("spBtn").addEventListener("click", () => loadRym().then(() => { const s = RYMMode.helperSay(); $("autoHelp").textContent = s; $("autoHelp").hidden = !s; }, () => {}));
$("autoCheck").onchange = e => { try { localStorage.setItem("en-auto-check", e.target.checked ? "1" : "0"); } catch {} GistSync.changed(); };
$("theme").onclick = () => { const t = getCSS().dark ? "light" : "dark"; document.documentElement.dataset.theme = t; try { localStorage.setItem("en-theme", t); } catch {} GistSync.changed(); retheme(); };
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", retheme);
function setFilters(open) {
  open ? document.body.dataset.filters = "open" : delete document.body.dataset.filters;
  $("toggleFilters").setAttribute("aria-expanded", open);
  if (open && !wide() && (S.sel || S.pg)) select(null);
  layout(true); setTimeout(() => { chromeDirty = true; draw(); if (S.view === "list") renderList(); }, 340);
}
$("toggleFilters").onclick = () => setFilters(!filtersOpen());
$("fClose").onclick = () => { setFilters(false); $("toggleFilters").focus(); };
$("aboutBtn").onclick = () => $("aboutDialog").showModal(); $("abClose").onclick = () => $("aboutDialog").close();
for (const id of ["aboutDialog", "spDialog"]) $(id).addEventListener("click", e => { if (e.target === $(id)) { const r = $(id).getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) $(id).close(); } });
// ---- menus: what the map shows and the top-right menu
const MENUS = [["realmBtn", "realmMenu"], ["showBtn", "showMenu"], ["upNext", "nextMenu"]];
const menuOpen = () => MENUS.some(([, m]) => !$(m).hidden);
function closeMenus(focusBack) {
  for (const [b, m] of MENUS) if (!$(m).hidden) { $(m).hidden = true; $(b).setAttribute("aria-expanded", "false"); if (focusBack) $(b).focus(); }
}
for (const [b, m] of MENUS) {
  if (b !== "upNext") $(b).addEventListener("click", () => {
    const open = $(m).hidden; closeMenus(); if (!open) return;
    if (m === "showMenu") (wide() ? $("showWrap") : document.body).append($(m)); // in a narrow window the buttons scroll sideways, and an iPhone would cut the menu off with them
    $(m).hidden = false; $(b).setAttribute("aria-expanded", "true");
    const f = $(m).querySelector("[aria-pressed=true]:not(:disabled)") || $(m).querySelector("button:not(:disabled)"); if (f) f.focus({ preventScroll: true });
  });
  if (b !== "upNext") $(m).addEventListener("click", e => { if (e.target.closest("button")) closeMenus(); }); // What plays next stays: you see what it changes
  $(m).addEventListener("keydown", e => {
    const list = [...$(m).querySelectorAll("button:not(:disabled)")], i = list.indexOf(document.activeElement);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); list[(i + (e.key === "ArrowDown" ? 1 : list.length - 1)) % list.length].focus(); }
  });
}
document.addEventListener("pointerdown", e => { if (menuOpen() && !e.target.closest(".menu, .pop, #nextMenu, #upNext")) closeMenus(); });
// ---- realms: animals, languages, places and the other kinds of sound (realms.js and realms.css, fetched the first time one opens)
let realmAsked = null;
const loadRealms = () => realmAsked = realmAsked || new Promise((ok, no) => {
  document.head.append(el("link", { rel: "stylesheet", href: "realms.css?v=20261231a" }));
  const lic = el("script", { src: "data/realms/licenses.js?v=20261207g", async: false }), s = el("script", { src: "realms.js?v=20261231c", async: false }); // in this order
  s.onload = () => ok(); s.onerror = lic.onerror = () => { realmAsked = null; s.remove(); lic.remove(); no(); };
  document.head.append(lic, s);
});
window.EN_MUSIC = { // for rym.js and realms.js
  pause: () => { if (playing) pauseAll(); if (window.RYMMode && RYMMode.onAir()) RYMMode.stop(); syncPlay(); }, // also a song still starting, which would otherwise begin over the other sound
  bar: () => soundBar() ? "sound" : rymBar() ? "rym" : "song", key: k => barKey(k), mute: () => mute(), setKeep: v => setKeep(v), keep: () => keep, next: () => runQueue(), putHash: s => putHash(s), faceNav: close => faceNav(close),
  country: (realm, id) => loadIndex().then(x => (x.sounds.find(s => s.realm === realm && s.id === id) || {}).country || "", () => ""), // by the name its page has
  artist: n => openPage("who", n), album: (t, by) => openPage("album", t, by), place: n => openPage("in", n),
};
let volWas = 0;
function mute() { // M: the sound off, and back to where it was
  const v = $("vol"), on = +v.value > 0; if (on) volWas = +v.value; v.value = on ? 0 : volWas || 80; v.dispatchEvent(new Event("input"));
  SpotifyLink.toast(on ? "Muted. Press M for the sound again" : "Sound on");
}
// the bar's keys, wherever you are: they act on what is on air
function barKey(k) {
  if (soundBar()) { if (window.EN_REALM) EN_REALM.key(k); return; }
  const rym = rymBar() && window.RYMMode;
  ({ " ": toggle, j: () => rym ? RYMMode.next() : goNext(), p: () => rym ? RYMMode.prev() : goBack(), s: () => SpotifyLink.onkey(), a: () => { if (!rym) nextBy(); }, r: () => { setKeep(!keep); SpotifyLink.toast(keep ? NEXT[nextKind].how(...nowBy()) : "Stops after this one."); },
    ",": () => !$("sPrev").hidden && $("sPrev").click(), ".": () => !$("sNext").hidden && $("sNext").click() }[k] || (() => {}))();
}
function toRealm(k, p) {
  if (k !== "music") closeLib(true);
  if (k === "music") {
    if (!document.body.dataset.realm) return;
    if (window.EN_REALM) EN_REALM.close();
    $("realmLbl").textContent = "Music"; document.querySelectorAll("#realmMenu button").forEach(b => b.setAttribute("aria-pressed", b.dataset.realm === "music"));
    if (isRym() && window.RYMMode) RYMMode.open({ genre: S.rymGenre, q: $("qf").value });
    else if (S.rg) RYMMode.select(S.rg);
    resize(); syncPlay(); saveHash(); return;
  }
  if (window.RYMMode) RYMMode.close(); // its panel; an album playing plays on in the bar
  loadRealms().then(() => EN_REALM.open(k, p), () => SpotifyLink.toast("Couldn't load that part of the page. Try again in a moment.", true));
}
$("nHome").onclick = () => { closeMenus(); closeLib(); toRealm("music"); };
$("realmMenu").addEventListener("click", e => { const b = e.target.closest("button[data-realm]"); if (b) { closeLib(); toRealm(b.dataset.realm); } });
document.addEventListener("keydown", e => { // in every world: 10 seconds back or on, and the list of keys
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || document.querySelector("dialog[open]") || menuOpen() || e.target.matches("input, select, textarea, canvas")) return;
  if (e.key === "ArrowLeft" || e.key === "ArrowRight") jump(e.key === "ArrowLeft" ? -10 : 10);
  else if (e.key === "?") { e.preventDefault(); $("aboutDialog").showModal(); }
});
let clicked = null; // the button last pressed with the mouse or a finger: Space after that is Play or Pause, not the same button again. Reached with the keyboard, a button keeps its Space
document.addEventListener("pointerdown", e => { clicked = e.target.closest && e.target.closest("button"); }, true);
document.addEventListener("keydown", e => { if (e.key === "Tab" || e.key.startsWith("Arrow")) clicked = null; }, true);
document.addEventListener("keydown", e => {
  if (document.body.dataset.realm) { if (e.key === "Escape" && menuOpen()) closeMenus(true); return; } // a realm has its own keys (realms.js)
  if (document.querySelector("dialog[open]") || e.ctrlKey || e.metaKey || e.altKey) return;
  if (isRym()) { // RYM: the same keys as the other modes, where they mean something here
    const t = e.target, field = /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName) && !/^(range|checkbox|radio)$/.test(t.type);
    if (e.key === "Escape") {
      if (menuOpen()) closeMenus(true); else if (field && t.value) return; else if (field) t.blur(); else if (S.pg) select(null); else if (window.RYMMode && RYMMode.escape()) return; else if (!wide() && filtersOpen()) setFilters(false);
      return;
    }
    if (field || e.repeat) return;
    if (e.key === "/") { e.preventDefault(); $("q").focus(); return; }
    if (e.key === " ") { if (/^(BUTTON|SUMMARY|A|INPUT|SELECT)$/.test(t.tagName) && t.type !== "range" && t !== clicked) return; e.preventDefault(); barKey(" "); return; }
    if ("jpra,.".includes(e.key.toLowerCase())) return barKey(e.key.toLowerCase());
    ({ n: () => surprise(), m: () => mute(), f: () => setFilters(!filtersOpen()), w: () => pickFlt(rymFlt === "weird" ? "all" : "weird"), u: () => pickFlt(rymFlt === "underground" ? "all" : "underground"), g: () => pickFlt(rymFlt === "world" ? "all" : "world"), y: () => $("mRym").click() }[e.key.toLowerCase()] || (() => {}))();
    return;
  }
  const t = e.target, field = /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName) && !/^(range|checkbox)$/.test(t.type), press = /^(BUTTON|SUMMARY|A|INPUT|SELECT)$/.test(t.tagName) && t.type !== "range" && t !== clicked;
  if (e.key === "Escape") {
    if (menuOpen()) closeMenus(true); else if (!$("hits").hidden) { if ($("hits").contains(t)) $("q").focus(); hideHits(); } else if (boxMode) setBox(false); else if (field && t.value) return; else if (field) t.blur(); else if (!wide() && filtersOpen()) setFilters(false); else if (S.sel || S.pg) select(null); else if (S.rg) RYMMode.select(null); else closeLib();
    return;
  }
  if (field) return;
  if (e.key === "/") { e.preventDefault(); $("q").focus(); }
  else if (e.key === " ") { if (!press) { e.preventDefault(); barKey(" "); } }
  else if ("jpra,.".includes(e.key.toLowerCase())) { if (!e.repeat) barKey(e.key.toLowerCase()); }
  else if (!e.repeat) ({ n: () => surprise(), m: () => mute(), q: () => { setFilters(true); e.preventDefault(); $("qf").focus(); }, f: () => setFilters(!filtersOpen()), w: () => pickFlt(curFlt() === "weird" ? "all" : "weird"), u: () => pickFlt(curFlt() === "underground" ? "all" : "underground"), g: () => pickFlt(curFlt() === "world" ? "all" : "world"), y: () => { if (!$("mRym").hidden) toMode("rym"); } }[e.key.toLowerCase()] || (() => {}))();
});

// ---------- history: family trees, the timeline, where genres began, a genre's history in songs (data/history.js, data/worldmap.js)
let HIS = null, hisAsked = null, WMAP = null, mapAsked = null;
const script = (src, done) => new Promise((ok, no) => {
  const s = el("script", { src: src + "?v=" + DATA_V }); s.onload = () => ok(done()); s.onerror = () => { s.remove(); no(); }; document.head.append(s);
});
const loadHistory = () => hisAsked = hisAsked || script("data/history.js", () => HIS = window.EN_HISTORY || {}).catch(e => { hisAsked = null; throw e; });
const loadMap = () => mapAsked = mapAsked || script("data/worldmap.js", () => WMAP = window.EN_WORLDMAP).catch(e => { mapAsked = null; throw e; });
const hisOf = g => (HIS && g && HIS[g.slug]) || {};
const goTo = o => { select(o, true); if (S.view === "map") centre(o); };

// ---- in the panel: the family tree, and the history in songs
function showTree(g) {
  const box = $("tree"); if (!box) return;
  loadHistory().then(() => {
    if (S.sel !== g || $("tree") !== box) return;
    const h = hisOf(g), item = v => {
      if (typeof v !== "number") return el("span", { className: "plain", textContent: v, title: "Not one of the genres here" });
      const o = G[v], b = el("button", { textContent: o.genre, title: "Go to " + o.genre }); b.onclick = () => goTo(o); return b;
    };
    const row = (label, list) => list && list.length ? [el("dt", { textContent: label }), el("dd", { className: "pills" }, ...list.map(item))] : [];
    const up = [...row("Grew out of", h.f), ...row("A kind of", h.p)], down = [...row("Led to", h.l), ...row("Its own styles", h.k), ...row("Fusions", h.u)], out = [];
    if (h.c) {
      const wd = $("detail").querySelector(".wdBegan"); if (wd) wd.hidden = true;
      out.push(el("h3", { textContent: "Where and when it began" }), el("p", { textContent: h.c }));
    }
    if (up.length || down.length) out.push(el("h3", { textContent: "Family tree" }), el("dl", { className: "tree" }, ...up, el("dt", { className: "me", textContent: "This" }), el("dd", { className: "me" }, el("strong", { textContent: g.genre })), ...down));
    if (out.length) out.push(el("p", { className: "note", textContent: "From the fact boxes of Wikipedia's articles (CC BY-SA) and from Wikidata. Names in a dashed outline are not among the genres here." }));
    box.replaceChildren(...out);
    const pane = box.closest(".pane"); if (pane && !pane.querySelector("h3")) box.replaceChildren(el("p", { className: "quiet", textContent: "Nothing is known yet about where this genre came from. The Similar tab shows what sounds like it." }));
  }, () => {});
}
let story = null; // going down the artist list, one song each: { g, list: [artist], at }
function startStory(g, list, n) { story = { g, list, at: n }; if (S.sel !== g) select(g, false); playArtist(g, list[n]); if (S.sel === g) showSongs(g); }
function storyNext() { // a song ended: the next artist, if the list is still what is playing
  if (!story || playing !== story.g) { story = null; return false; }
  const g = story.g;
  if (++story.at >= story.list.length) { story = null; if (S.sel === g) showSongs(g); SpotifyLink.toast(`That was every artist listed for ${g.genre}.`); return false; }
  playArtist(g, story.list[story.at]); return true;
}

// ---- the timeline: every dated genre among the results, by when it began, one row per family
const TW = $("timeWrap"), PW = $("placeWrap");
const STOPS = [[800, 0], [1700, .05], [1900, .17], [1950, .36], [2026, 1]]; // more room where most genres began
const yearAt = f => { for (let i = 1; i < STOPS.length; i++) if (f <= STOPS[i][1]) { const [y0, f0] = STOPS[i - 1], [y1, f1] = STOPS[i]; return y0 + (f - f0) / (f1 - f0) * (y1 - y0); } return 2026; };
const fracOf = y => { y = Math.max(800, Math.min(2026, y)); for (let i = 1; i < STOPS.length; i++) if (y <= STOPS[i][0]) { const [y0, f0] = STOPS[i - 1], [y1, f1] = STOPS[i]; return f0 + (y - y0) / (y1 - y0) * (f1 - f0); } return 1; };
const whenText = (g, h) => h.c ? h.c : "Began in " + h.y;
let tlDots = new Map();
function wrapTip(host, tip, e, g, lines) {
  const b = host.getBoundingClientRect();
  tip.replaceChildren(el("strong", { textContent: g.genre }), ...lines.map(t => el("div", { textContent: t }))); tip.hidden = false;
  const x = e.clientX - b.left + host.scrollLeft, y = e.clientY - b.top + host.scrollTop, w = tip.offsetWidth;
  tip.style.left = Math.max(8, Math.min(x + 14, host.scrollLeft + b.width - w - 8)) + "px"; tip.style.top = (y + 16) + "px";
}
function renderTimeline() {
  if (S.view !== "time") return;
  if (!HIS) { TW.replaceChildren(el("p", { className: "note pad", textContent: "Loading the dates…" })); loadHistory().then(renderTimeline, () => TW.replaceChildren(el("p", { className: "note pad", textContent: "Couldn't load the dates. Try again in a moment." }))); return; }
  const fams = [...DATA.families, UNTAGGED], lanes = new Map(fams.map(f => [f, []]));
  for (const g of results) { const h = hisOf(g); if (h.y) lanes.get(g.families[0] || UNTAGGED).push(g); }
  const used = fams.filter(f => lanes.get(f).length), dated = used.reduce((s, f) => s + lanes.get(f).length, 0);
  const narrow = TW.clientWidth < 640, left = narrow ? 104 : 168, right = 24, top = 54, W2 = Math.max(TW.clientWidth - 2, 560), laneH = Math.max(34, Math.min(70, (TW.clientHeight - top - 16) / Math.max(1, used.length)));
  const H2 = top + used.length * laneH + 12, span = W2 - left - right, X = y => left + fracOf(y) * span;
  const svg = sv("svg", { width: W2, height: H2, viewBox: `0 0 ${W2} ${H2}`, role: "img", "aria-label": `${dated} of the ${results.length} genres in the results, placed by when they began. The list view has the genres as a table.` });
  const grid = sv("g", { class: "grid" }); let lastX = -99;
  for (const y of narrow ? [1000, 1800, 1900, 1950, 1970, 1990, 2010] : [1000, 1500, 1800, 1900, 1920, 1940, 1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020]) {
    if (X(y) - lastX < 36) continue; lastX = X(y);
    grid.append(sv("line", { x1: X(y), x2: X(y), y1: top - 8, y2: H2 - 8 }), sv("text", { x: X(y), y: top - 18, "text-anchor": "middle" }, y < 1900 ? String(y) : y % 100 === 0 ? String(y) : "’" + String(y).slice(2)));
  }
  svg.append(grid);
  const lines = sv("g", { class: "links" }), dots = sv("g"), labels = sv("g", { class: "lbl" }); tlDots = new Map();
  used.forEach((f, li) => {
    const y0 = top + li * laneH, mid = y0 + laneH / 2, list = lanes.get(f).slice().sort((a, b) => hisOf(a).y - hisOf(b).y), placed = [];
    svg.append(sv("text", { x: 12, y: mid + 4, class: "lane" }, narrow && f.length > 12 ? f.slice(0, 11) + "…" : f), sv("line", { x1: left - 6, x2: W2 - right, y1: y0 + laneH, y2: y0 + laneH, class: "sep" }));
    for (const g of list) {
      const r = Math.max(2.6, Math.min(7, 2.2 + (100 - g.rank / N * 100) / 22)), x = X(hisOf(g).y);
      let best = mid;
      for (let k = 0; k < 40; k++) { // nearest free spot above or below the middle of the row
        const dy = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 3, y = mid + dy;
        if (Math.abs(dy) > laneH / 2 - r - 1) break;
        if (!placed.some(p => (p.x - x) ** 2 + (p.y - y) ** 2 < (p.r + r + 1) ** 2)) { best = y; break; }
      }
      placed.push({ x, y: best, r, g });
      const c = sv("circle", { cx: x, cy: best, r, fill: g.color, class: g === S.sel ? "sel" : "" }); c._g = g; dots.append(c); tlDots.set(g.i, [x, best, r]);
    }
    const taken = [], most = narrow ? 5 : 10; // names for the best known, where they cover no dot and no other name: beside the dot, or over or under it
    for (const p of placed.slice().sort((a, b) => a.g.rank - b.g.rank)) {
      if (taken.length >= most) break;
      const w = p.g.genre.length * 6.2 + 4, spots = [[p.x + p.r + 3, p.y], [p.x - p.r - 3 - w, p.y], [p.x - w / 2, p.y - p.r - 8], [p.x - w / 2, p.y + p.r + 8]];
      const at = spots.find(([x, y]) => x > left && x + w < W2 - right && y - 6 > y0 && y + 6 < y0 + laneH && !taken.some(t => x < t[1] && x + w > t[0] && Math.abs(t[2] - y) < 12)
        && !placed.some(q => q !== p && q.x + q.r > x && q.x - q.r < x + w && Math.abs(q.y - y) < q.r + 5));
      if (at) { taken.push([at[0], at[0] + w, at[1]]); labels.append(sv("text", { x: at[0], y: at[1] + 4 }, p.g.genre)); }
    }
  });
  const sel = S.sel && tlDots.get(S.sel.i);
  if (sel) { // what it grew out of, and what it led to
    const h = hisOf(S.sel), arc = (a, b, cls) => { const mx = (a[0] + b[0]) / 2; lines.append(sv("path", { d: `M${a[0]},${a[1]} C${mx},${a[1]} ${mx},${b[1]} ${b[0]},${b[1]}`, class: cls })); };
    for (const j of (h.f || []).concat(h.p || [])) if (typeof j === "number" && tlDots.has(j)) arc(tlDots.get(j), sel, "from");
    for (const j of (h.l || []).concat(h.k || [])) if (typeof j === "number" && tlDots.has(j)) arc(sel, tlDots.get(j), "to");
  }
  svg.append(lines, dots, labels);
  const tip = el("div", { className: "vtip", hidden: true });
  svg.addEventListener("pointermove", e => { const g = e.target._g; if (!g) { tip.hidden = true; return; } wrapTip(TW, tip, e, g, [whenText(g, hisOf(g)), g.families.join(", ")].filter(Boolean)); });
  svg.addEventListener("pointerleave", () => { tip.hidden = true; });
  svg.addEventListener("click", e => { if (e.target._g) select(e.target._g, true); });
  const head = el("div", { className: "vhead" }, el("p", { textContent: `${dated.toLocaleString("en")} of ${results.length.toLocaleString("en")} genres have a known start. ` + (S.sel ? (sel ? `Lines show what ${S.sel.genre} grew out of and led to.` : `${S.sel.genre} has no known start.`) : "Pick one to see what it grew out of and led to.") }),
    el("p", { className: "note", textContent: "Dates from Wikipedia's fact boxes and Wikidata. Earlier centuries are squeezed together." }));
  TW.replaceChildren(head, svg, tip);
}

// ---- where genres began: a world map with a dot for each genre in the results, gathered on its country
let placeGo = ""; // a country to move the map to
const middles = new Map();
function middleOf(c) { // where a country's dots go, and how much room it has: the middle of its biggest piece, or its radio's for one the map leaves out
  if (middles.has(c)) return middles.get(c);
  let best = null;
  for (const ring of WMAP.c[c] ? WMAP.c[c][1].split("Z") : []) {
    const p = ring.replace(/^M/, "").split("L").map(t => t.split(",").map(Number)); if (p.length < 3) continue;
    let a = 0, x = 0, y = 0; for (let i = 0; i < p.length; i++) { const [x0, y0] = p[i], [x1, y1] = p[(i + 1) % p.length], w = x0 * y1 - x1 * y0; a += w; x += (x0 + x1) * w; y += (y0 + y1) * w; }
    if (a && (!best || Math.abs(a) > best.a)) best = { x: x / 3 / a, y: y / 3 / a, a: Math.abs(a), r: Math.sqrt(Math.abs(a) / 2 / Math.PI) };
  }
  const at = !best && IX && IX.places.get(placeName(c)); if (at && at.x != null) best = { x: at.x, y: at.y, r: .6 };
  if (best || IX) middles.set(c, best);
  return best;
}
function renderOrigins() {
  if (S.view !== "place") return;
  if (!HIS || !WMAP || !IX) { PW.replaceChildren(el("p", { className: "note pad", textContent: "Loading the map…" })); Promise.all([loadHistory(), loadMap(), loadIndex()]).then(renderOrigins, () => PW.replaceChildren(el("p", { className: "note pad", textContent: "Couldn't load the map. Try again in a moment." }))); return; }
  const by = new Map();
  for (const g of results) for (const c of hisOf(g).o || []) { if (!by.has(c)) by.set(c, []); by.get(c).push(g); }
  const mine = new Set((S.sel && hisOf(S.sel).o) || []), here = S.pg && S.pg.k === "in" ? S.pg.id : "";
  const svg = sv("svg", { role: "img", "aria-label": `World map: a dot for each of the genres in the results, on the country it began in. ${by.size} countries.` });
  const land = sv("g", {}), marks = sv("g", {}); svg.append(land, marks);
  for (const [c, [, d]] of Object.entries(WMAP.c)) { const p = sv("path", { d, class: placeName(c) === here || mine.has(c) ? "mine" : "" }); p._c = c; land.append(p); }
  const spots = [], off = [];
  for (const c of new Set([...by.keys(), ...(here && placeCode(here) ? [placeCode(here)] : [])])) {
    const list = by.get(c) || [], m = middleOf(c); if (!m) { off.push(c); continue; }
    const on = placeName(c) === here, dots = sv("g", { class: "dots" }), g = sv("g", { class: "spot" + (on ? " on" : mine.has(c) ? " mine" : "") });
    list.forEach((o, i) => { const a = i * 2.39996, d = i ? 4.4 * Math.sqrt(i) : 0; dots.append(sv("circle", { cx: (Math.cos(a) * d).toFixed(1), cy: (Math.sin(a) * d).toFixed(1), r: 2.6, class: o === S.sel ? "sel" : "" })); });
    const ring = sv("circle", { class: "ring", r: 12 }), text = sv("text", { "text-anchor": "middle" }); text.textContent = placeName(c); ring._c = text._c = c;
    g.append(ring, dots, text); marks.append(g); spots.push({ c, m, g, dots, ring, text, n: list.length, on, wide: 0 });
  }
  spots.sort((a, b) => b.on - a.on || mine.has(b.c) - mine.has(a.c) || b.n - a.n);
  const tip = el("div", { className: "vtip", hidden: true });
  svg.addEventListener("pointermove", e => { const c = e.target._c; if (!c) { tip.hidden = true; return; } const n = (by.get(c) || []).length; wrapTip(PW, tip, e, { genre: placeName(c) }, [n ? `${n} ${n === 1 ? "genre" : "genres"} began here` : "No genre in the results began here, as far as Wikidata knows"]); });
  svg.addEventListener("pointerleave", () => { tip.hidden = true; });
  svg.addEventListener("click", e => { const c = e.target._c; if (c && !svg._moved) openPage("in", placeName(c)); });
  const lay = ([x0, y0, w], bw) => { // the dots and names keep their size on the screen while the map under them grows
    const px = w / bw, boxes = [];
    for (const s of spots) {
      const need = 4.4 * Math.sqrt(Math.max(0, s.n - 1)) + 3, room = Math.max(7, s.m.r * .8 / px), k = Math.max(.3, Math.min(1, room / need)), R = need * k;
      s.g.setAttribute("transform", `translate(${s.m.x} ${s.m.y}) scale(${px})`); s.dots.setAttribute("transform", `scale(${k})`);
      s.ring.setAttribute("r", s.on ? Math.max(20, R + 10) : Math.max(9, R));
      const x = (s.m.x - x0) / px, y = (s.m.y - y0) / px + (s.on ? Math.max(20, R + 10) + 17 : R + 13), half = s.text.textContent.length * (s.on ? 4.2 : 3.4) + 5, b = [x - half, y - 12, x + half, y + 5];
      const hide = !s.on && boxes.some(o => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]); s.text.style.display = hide ? "none" : ""; if (!hide) boxes.push(b);
      s.text.setAttribute("y", y - (s.m.y - y0) / px);
    }
  };
  const btn = (icon, label, fn) => { const b = el("button", { ariaLabel: label, title: label }, ic(icon)); b.onclick = fn; return b; };
  let zoom; const frame = el("div", { className: "mframe" }, svg);
  const pill = (c, n) => { const b = el("button", {}, placeName(c), el("small", { textContent: num(n) })); b.onclick = () => openPage("in", placeName(c)); return b; };
  const top = [...by.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 8);
  const side = el("div", { className: "olist" }, el("p", { textContent: `${num(new Set([...by.values()].flat()).size)} of ${num(results.length)} genres have a known country. A dot is a genre. Press a country for its music, radio and sounds.` }),
    el("div", { className: "pills" }, ...top.map(([c, l]) => pill(c, l.length)), ...off.filter(placeName).map(c => pill(c, by.get(c).length))), el("p", { className: "note", textContent: "Countries of origin from Wikidata (CC0). Map: Natural Earth." }));
  PW.replaceChildren(frame, el("div", { className: "zoom mzoom" }, btn("plus", "Zoom in", () => zoom(2)), btn("minus", "Zoom out", () => zoom(.5)), btn("fit", "Whole world", () => zoom(0))), side, tip);
  zoom = mapZoom(svg, lay);
  const go = placeGo && spots.find(s => placeName(s.c) === placeGo); placeGo = ""; if (go) { const f = frame.getBoundingClientRect(), sheet = !wide() && !$("detail").hidden ? $("detail").getBoundingClientRect().top : f.bottom; zoom.to(go.m.x, go.m.y, Math.max(wide() ? 130 : 70, go.m.r * 9), (sheet - f.top) / 2 / f.height + (wide() ? 0 : .06)); }
}
// zoom and pan the world map, so small countries can be picked; the view stays as it was while the map is redrawn
let mapVB = null;
function mapZoom(svg, lay) {
  const box = svg.getBoundingClientRect(), shape = box.height / box.width || .5; // the frame's own shape: the map fills it
  const H0 = Math.max(WMAP.h, WMAP.w * shape * .82), W0 = H0 / shape, pts = new Map(); let start = null, pinch = 0;
  const set = ([x, y, w]) => {
    w = Math.max(W0 / 30, Math.min(W0, w)); const h = w * H0 / W0;
    const inside = (v, len, all) => len >= all ? (all - len) / 2 : Math.max(0, Math.min(all - len, v)); // no edge past the frame's, or in the middle when it all fits
    mapVB = [inside(x, w, WMAP.w), inside(y, h, WMAP.h), w, h];
    svg.setAttribute("viewBox", mapVB.map(v => Math.round(v * 10) / 10).join(" ")); svg.classList.toggle("zoomed", w < W0 - .5); lay(mapVB, box.width || 1000);
  };
  set(mapVB || [0, 0, W0]);
  const frac = (cx, cy) => { const b = svg.getBoundingClientRect(); return [(cx - b.left) / b.width, (cy - b.top) / b.height]; };
  const zoom = (f, fx = .5, fy = .5) => { if (!f) return set([0, 0, W0]); const [x, y, w, h] = mapVB, nw = Math.max(W0 / 30, Math.min(W0, w / f)); set([x + (w - nw) * fx, y + (h - nw * H0 / W0) * fy, nw]); };
  svg.addEventListener("wheel", e => { e.preventDefault(); zoom(Math.exp(-e.deltaY * (e.deltaMode ? .05 : .0016)), ...frac(e.clientX, e.clientY)); }, { passive: false });
  svg.addEventListener("dblclick", e => { e.preventDefault(); zoom(2, ...frac(e.clientX, e.clientY)); });
  svg.addEventListener("pointerdown", e => {
    if (e.button) return;
    pts.set(e.pointerId, [e.clientX, e.clientY]); svg._moved = false;
    if (pts.size === 1) start = { x: e.clientX, y: e.clientY, vb: mapVB.slice() };
    else { const [a, b] = [...pts.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); svg._moved = true; }
  });
  svg.addEventListener("pointermove", e => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 2) {
      const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pinch) zoom(d / pinch, ...frac((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)); pinch = d; return;
    }
    if (!start) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    if (!svg._moved && Math.hypot(dx, dy) < 5) return;
    if (!svg._moved) { svg._moved = true; try { svg.setPointerCapture(e.pointerId); } catch {} }
    const s = start.vb[2] / svg.getBoundingClientRect().width; set([start.vb[0] - dx * s, start.vb[1] - dy * s, start.vb[2]]);
  });
  const up = e => { pts.delete(e.pointerId); pinch = 0; if (!pts.size) start = null; else { const [p] = pts.values(); start = { x: p[0], y: p[1], vb: mapVB.slice() }; } };
  svg.addEventListener("pointerup", up); svg.addEventListener("pointercancel", up);
  zoom.to = (x, y, w, at = .5) => { // glides there: the place lands `at` this far down the frame
    const from = mapVB.slice(), to = [x - w / 2, y - w * shape * at, w], t0 = performance.now(), still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const f = t => { const e = still ? 1 : ease(Math.min(1, (t - t0) / 450)); set(from.slice(0, 3).map((v, i) => v + (to[i] - v) * e)); if (e < 1 && svg.isConnected) requestAnimationFrame(f); }; requestAnimationFrame(f);
  };
  return zoom;
}
$("vTime").onclick = () => setView("time"); $("vPlace").onclick = () => { if (S.pg && S.pg.k === "in") placeGo = S.pg.id; setView("place"); };

// ---------- shareable URL ----------
// Every place you go (a genre, RYM, a world of Sounds, a view) is a step for the browser's Back and Forward. Filters, search
// and dials only rewrite the step you are on, and so does whatever moves on by itself: one press or key makes at most one step.
const PLACE = ["mode", "library", "view", "genre", "rym", "who", "album", "by", "in", "realm", "node"];
let stepTop = 0; // the furthest step made: Forward has somewhere to go while this one is behind it
function stepNo() { return (history.state && history.state.n) || 0; }
function stepBtns() { document.querySelectorAll(".fnav").forEach(n => { n.children[0].disabled = !stepNo(); n.children[1].disabled = stepNo() >= stepTop; }); }
addEventListener("popstate", () => setTimeout(stepBtns)); stepTop = stepNo();
let presses = 0, stepped = 0, pressedAt = 0, musicAt = ""; // musicAt: the music map's own address, kept while Sounds is open
for (const t of ["pointerdown", "keydown"]) addEventListener(t, () => { presses++; pressedAt = Date.now(); }, true);
let holdStep = false, newStep = ""; // a hop into another genre is one step whoever made it, also with no press ("new"), and one put in before it leaves the press its own ("before")
function asStep(fn, before) {
  holdStep = true; try { fn(); } finally { holdStep = false; }
  newStep = before ? "before" : "new"; try { saveHash(); } finally { newStep = ""; }
}
function putHash(s) {
  if (holdStep) return;
  const was = location.hash.slice(1); if (was === s) return;
  const a = new URLSearchParams(was), b = new URLSearchParams(s), url = s ? "#" + s : location.pathname + location.search;
  if ((newStep || presses !== stepped && Date.now() - pressedAt < 8000) && PLACE.some(k => a.get(k) !== b.get(k))) { if (newStep !== "before") stepped = presses; stepTop = stepNo() + 1; history.pushState({ n: stepTop }, "", url); stepBtns(); }
  else history.replaceState(history.state, "", url);
}
const bare = s => { const p = new URLSearchParams(s); for (const k of ["library", "genre", "rym", "who", "album", "by", "in", "view"]) p.delete(k); return p.toString(); };
function stepTo(p) { // Back or Forward to a place that differs only by what is open: the map, the filters and the music stay as they are
  if (p.get("realm")) {
    if (document.body.dataset.realm === p.get("realm") && window.EN_REALM) EN_REALM.go(p.get("node")); else toRealm(p.get("realm"), p);
    return true;
  }
  if (bare(p.toString()) !== bare(musicAt)) return false;
  const lib = p.get("library"); if (lib ? !libIs(lib) : libOpen) lib ? openLib(lib) : closeLib(true);
  const pg = pageIn(p);
  if (isRym()) S.rymGenre = p.get("rym");
  if (inRealm()) toRealm("music");
  const view = VIEWS.includes(p.get("view")) ? p.get("view") : "map"; if (view !== S.view) setView(view);
  if (pg) { if (!S.pg || pageHashOf(S.pg) !== pg.join("\n")) openPage(...pg); return true; }
  if (S.pg && !p.get("genre") && !p.get("rym")) { select(null); return true; }
  if (isRym()) { if (window.RYMMode && RYMMode.loaded()) RYMMode.select(p.get("rym")); saveHash(); return true; }
  const g = bySlug.get(p.get("genre")) || null;
  if (!g && p.get("rym")) { if (S.rg !== p.get("rym")) openRym(p.get("rym")); return true; }
  if (g !== S.sel || S.rg || S.pg) { select(g, false); if (g) centre(g); }
  return true;
}
function pageHash(p) { p.set(S.pg.k, S.pg.id); if (S.pg.by) p.set("by", S.pg.by); }
const pageHashOf = pg => [pg.k, pg.id, pg.by].join("\n");
const pageIn = p => { const k = ["who", "album", "in"].find(k => p.get(k)); return k ? [k, p.get(k), p.get("by") || ""] : null; };
function saveHash() {
  if (document.body.dataset.realm) return; // a realm keeps its own place in the address (realms.js)
  const p = new URLSearchParams(); if (libOpen) p.set("library", libTab);
  if (isRym()) {
    p.set("mode", "rym");
    if (S.pg) pageHash(p); else if (S.rymGenre) p.set("rym", S.rymGenre);
    if (S.view === "list") p.set("view", "list");
    const s = p.toString();
    putHash(musicAt = s); return;
  }
  if (S.q.trim()) p.set("q", S.q.trim());
  if (S.qArtist) p.set("artists", 1);
  if (S.fam.size) p.set("family", [...S.fam].join("~"));
  if (S.reg.size) p.set("region", [...S.reg].join("~"));
  if (S.famX.size) p.set("nofamily", [...S.famX].join("~"));
  if (S.regX.size) p.set("noregion", [...S.regX].join("~"));
  for (const [d, r] of Object.entries(S.range)) p.set(d, r.join("-"));
  if (S.ax !== "bouncy") p.set("x", S.ax);
  if (S.ay !== "electric") p.set("y", S.ay);
  if (S.ac !== "original") p.set("colour", S.ac);
  if (S.view !== "map") p.set("view", S.view);
  if (isWeird()) {
    p.set("mode", "weird"); p.set("w", WD.w.join("")); p.set("n", WD.n); p.set("skip", WD.skip);
    p.set("out", [...WD.out].join("~")); p.set("flags", [WD.hits, WD.stock, WD.spoken, WD.unheard, WD.trad].map(Number).join(""));
    if (WD.rep.size) p.set("not", [...WD.rep].join("~"));
  }
  if (isUnder()) {
    p.set("mode", "underground"); p.set("take", [...UD.out].join("~")); p.set("signs", [...UD.signs].join("~"));
    p.set("u", [UD.skip, UD.lean, UD.cap].join("-")); p.set("ways", [UD.byName, UD.bySound, UD.byScene, UD.unheard].map(Number).join(""));
    if (UD.words.trim()) p.set("words", UD.words.trim());
    if (UD.rep.size) p.set("not", [...UD.rep].join("~"));
  }
  if (isWorld()) {
    p.set("mode", "world"); p.set("kinds", [...GD.kinds].join("~")); p.set("g", [GD.skip, +GD.unheard].join("-"));
    if (GD.in.size) p.set("where", [...GD.in].join("~"));
    if (GD.rep.size) p.set("not", [...GD.rep].join("~"));
  }
  if (isExplore() && S.artist) p.set("artist", S.artist.n);
  if (S.pg) pageHash(p); else if (S.sel) p.set("genre", S.sel.slug); else if (S.rg) p.set("rym", S.rg);
  putHash(musicAt = p.toString());
}
let hashFirst = true; // the app's first open, not a link followed later
function loadHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  stepped = presses;
  if (!hashFirst && stepTo(p)) return;
  S.q = $("qf").value = p.get("q") || ""; S.qArtist = $("qArtist").checked = p.has("artists");
  S.fam = new Set((p.get("family") || "").split("~").filter(x => famUI.has(x)));
  S.reg = new Set((p.get("region") || "").split("~").filter(x => regUI.has(x)));
  S.famX = new Set((p.get("nofamily") || "").split("~").filter(x => famUI.has(x))); S.regX = new Set((p.get("noregion") || "").split("~").filter(x => regUI.has(x)));
  S.range = {};
  for (const { k: d } of DIMS) { const m = /^(\d+)-(\d+)$/.exec(p.get(d) || ""); if (m && +m[1] <= +m[2] && +m[2] <= 100) S.range[d] = [+m[1], +m[2]]; }
  if (S.range.popularity) { S.range.rank = popToRank(S.range.popularity); delete S.range.popularity; } // links made before ranks
  { const m = /^(\d+)-(\d+)$/.exec(p.get("rank") || ""); if (m && +m[1] >= 1 && +m[1] <= +m[2] && +m[2] <= N) S.range.rank = [+m[1], +m[2]]; }
  S.ax = DIM[p.get("x")] ? p.get("x") : "bouncy"; S.ay = DIM[p.get("y")] ? p.get("y") : "electric";
  S.ac = DIM[p.get("colour")] ? p.get("colour") : "original";
  $("ax").value = S.ax; $("ay").value = S.ay; $("ac").value = S.ac;
  const g = bySlug.get(p.get("genre")), view = VIEWS.includes(p.get("view")) ? p.get("view") : "map";
  S.sel = null; kin = []; kinSet = new Set(); S.view = view; if (S.reg.size || S.regX.size) $("regBox").open = true;
  if (p.get("mode") === "weird") {
    if (/^[0-4]{6}$/.test(p.get("w"))) WD.w = [...p.get("w")].map(Number);
    const num = (key, a, b, d) => { const v = parseInt(p.get(key), 10); return v >= a && v <= b ? v : d; };
    WD.n = num("n", 25, 1500, 300); WD.skip = num("skip", 0, 95, 50);
    if (p.has("out")) WD.out = new Set(p.get("out").split("~").filter(f => outUI.has(f)));
    if (/^[01]{5}$/.test(p.get("flags"))) [WD.hits, WD.stock, WD.spoken, WD.unheard, WD.trad] = [...p.get("flags")].map(c => c === "1");
    WD.rep = new Set((p.get("not") || "").split("~").filter(s => bySlug.has(s)));
  }
  if (p.get("mode") === "underground") {
    const keys = (name, list, all) => p.has(name) ? new Set(p.get(name).split("~").filter(x => list.some(o => o.k === x))) : all;
    Object.assign(UD, UDEF()); UD.out = keys("take", UG.OUT, UD.out); UD.signs = keys("signs", UG.SIGNS, UD.signs); UD.words = (p.get("words") || "").slice(0, 300);
    const m = /^(\d{1,4})-(\d{1,2})-(\d{1,3})$/.exec(p.get("u") || ""); if (m) { UD.skip = Math.min(5500, +m[1]); UD.lean = Math.max(1, Math.min(40, +m[2])); UD.cap = Math.max(5, Math.min(200, +m[3])); }
    if (/^[01]{4}$/.test(p.get("ways"))) [UD.byName, UD.bySound, UD.byScene, UD.unheard] = [...p.get("ways")].map(c => c === "1");
    UD.rep = new Set((p.get("not") || "").split("~").filter(x => bySlug.has(x)));
  }
  if (p.get("mode") === "world") {
    Object.assign(GD, GDEF());
    if (p.has("kinds")) { const ks = p.get("kinds").split("~").filter(x => KIND[x]); if (ks.length) GD.kinds = new Set(ks); }
    GD.in = new Set((p.get("where") || "").split("~").filter(x => gUI.places.has(x)));
    const m = /^(\d{1,4})-([01])$/.exec(p.get("g") || ""); if (m) { GD.skip = Math.min(5500, +m[1]); GD.unheard = m[2] === "1"; }
    GD.rep = new Set((p.get("not") || "").split("~").filter(x => bySlug.has(x)));
    for (const { list, d } of gUI.groups) if (list.some(x => GD.in.has(x))) d.open = true;
  }
  { const n = p.get("artist"); S.artist = n ? { n, set: null } : null; // the list is still to come
    if (n) loadArtists().then(() => { if (!S.artist || S.artist.n !== n) return; S.artist = findArtist(n) || null; if (isExplore()) applyFilters(); }, () => {}); }
  let mode = ["weird", "underground", "world", "rym"].includes(p.get("mode")) ? p.get("mode") : "explore";
  try { if (hashFirst && !location.hash.slice(1) && localStorage.getItem("en-rym-on") === "1") mode = "rym"; } catch {} // opened plain, last left in RYM
  hashFirst = false;
  S.rymGenre = p.get("rym") || null; const rg = p.get("rym"); // without RYM's mode: the page of a genre only RYM has
  if (mode === "rym" && !window.RYM_PACK) { rymWant = true; mode = "explore"; } // until the flag says the archive is here
  setMode(mode, false);
  if (mode !== "rym") { setView(view); select(g || null, false); if (g) centre(g); else if (rg && !rymWant) openRym(rg); }
  const pg = pageIn(p); if (pg && !p.get("realm")) openPage(...pg);
  if (p.get("library") && !p.get("realm")) openLib(p.get("library")); else closeLib(true);
  if (p.get("realm")) toRealm(p.get("realm"), p); else if (document.body.dataset.realm) toRealm("music");
}
addEventListener("hashchange", loadHash);
// RYM mode's flag: a few bytes saying the archive is there (a copy without it hides the mode)
{
  const f = el("script", { src: "data/rym-flag.js?v=" + Date.now() });
  f.onload = () => { if (!window.RYM_PACK) return; $("mRym").hidden = $("autoSet").hidden = false; if (S.sel && !isRym()) renderDetail(S.sel); else if (S.pg) openPage(S.pg.k, S.pg.id, S.pg.by); /* its albums */ setTimeout(() => rymIndex().then(() => { if (libIs("saved")) renderFavList(); }, () => {}), libOpen ? 0 : 900); /* once the map is up */ if (rymWant) { rymWant = false; setMode("rym"); } };
  f.onerror = () => f.remove();
  document.head.append(f);
}

$("toggleFilters").setAttribute("aria-expanded", "false"); // the map first: Filters opens when asked, or with a lens
setIc("themeIc", getCSS().dark ? "sun" : "moon");
if (innerWidth < 760) $("q").placeholder = "Search";
recolor(); resize();
loadHash();
})();
