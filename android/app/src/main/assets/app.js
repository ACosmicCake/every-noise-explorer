"use strict";
/* Every Noise for a small phone: everything the website does, laid out for a 3-inch screen and up: Now, Explore and Library.
   The data and the mode helpers are the website's own files (scripts/build_phone.py copies them into assets/).
   Sound comes from the phone's player (window.Android: PlayerService.java), from the Spotify app on this phone
   (sp.js, Premium), or from YouTube's player (lib/yt.js) while the app is on screen. In a computer's browser
   the page falls back to an <audio> element, so it can be tried there too. */
(() => {
const DATA = window.EVERY_NOISE, G = DATA.genres, N = G.length;
const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(k => k != null && k !== false)); return e; };
const SVGNS = "http://www.w3.org/2000/svg";
const ic = n => { const s = document.createElementNS(SVGNS, "svg"); s.setAttribute("class", "ic"); s.setAttribute("aria-hidden", "true"); const u = document.createElementNS(SVGNS, "use"); u.setAttribute("href", "#i-" + n); s.append(u); return s; };
const setIc = (b, n) => { const u = b.querySelector("use"); if (u) u.setAttribute("href", "#i-" + n); };
const num = v => Math.round(v).toLocaleString("en");
const plural = (n, w) => `${num(n)} ${w}${n === 1 ? "" : "s"}`;
const NATIVE = window.Android || null;
const PREVIEW = "https://p.scdn.co/mp3-preview/";
const openOut = url => NATIVE ? NATIVE.openUrl(url) : window.open(url, "_blank", "noopener");
// RYM mode's links (rym.js marks them rymExt) open outside the app; its YouTube player stays on its page.
document.addEventListener("click", e => {
  const a = e.target && e.target.closest && e.target.closest("a.rymExt[href]");
  if (a && /^https?:/i.test(a.href)) { e.preventDefault(); openOut(a.href); }
});
addEventListener("rym-external", e => { if (e.detail && e.detail.url) openOut(e.detail.url); });
const UNTAGGED = "Untagged";
const DIMS = [
  { k: "electric", name: "Electric", lo: "Organic", hi: "Electric" },
  { k: "bouncy", name: "Bouncy", lo: "Atmospheric", hi: "Bouncy" },
  { k: "energy", name: "Energy", lo: "Calm", hi: "Energetic" },
  { k: "dynamics", name: "Variation", lo: "Steady", hi: "Varied" },
  { k: "instrumental", name: "Instrumental", lo: "Vocal", hi: "Instrumental" },
  { k: "popularity", name: "Popularity", lo: "Obscure", hi: "Popular" },
];
const DIM = Object.fromEntries(DIMS.map(d => [d.k, d])), SOUND = DIMS.slice(0, 5).map(d => d.k);

// ---------- storage: this page's own, on the app's https address
const store = {
  get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
if (NATIVE && store.get("en-v2") == null) { // the first version kept favorites in the app's own storage
  try {
    const old = k => { const t = NATIVE.load(k); return t ? JSON.parse(t) : null; };
    if (old("favGenres")) store.set("en-favG", old("favGenres"));
    if (old("favSongs")) store.set("en-favS", old("favSongs").map(s => ({ t: s.t, a: s.a, p: s.p || "", u: s.u || "", i: "", g: s.g })));
    if (old("from")) store.set("en-from", old("from"));
  } catch {}
  store.set("en-v2", 1);
}

// ---------- prep, as the website does it
const stats = {};
for (const { k } of DIMS) {
  const s = G.map(g => g[k]).sort((a, b) => a - b), mean = s.reduce((a, b) => a + b, 0) / N;
  stats[k] = { sd: Math.sqrt(s.reduce((a, b) => a + (b - mean) ** 2, 0) / N), t1: s[Math.floor(N / 3)], t2: s[Math.floor(N * 2 / 3)] };
}
const bySlug = new Map();
G.forEach((g, i) => {
  g.i = i; g.fam = new Set(g.families.length ? g.families : [UNTAGGED]); g.reg = new Set(g.regions.length ? g.regions : [UNTAGGED]);
  g.text = g.genre.toLowerCase(); g.text2 = (g.genre + " " + g.artist + " " + g.track).toLowerCase(); g.year = null;
  bySlug.set(g.slug, g);
});
const extra = g => (window.EN_EXTRA || {})[g.slug] || {};
const lum = hex => { const n = parseInt(hex.slice(1), 16), c = [n >> 16, n >> 8 & 255, n & 255].map(v => (v /= 255) <= .04 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; };
const onColor = hex => lum(hex) > .2 ? "#111" : "#fff";
const names = a => a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1];

// ---------- toast and sheets
let toastTimer = 0;
function toast(t, undo) { // undo: puts back what was just taken out
  const b = $("toast"); b.replaceChildren(t); b.classList.toggle("act", !!undo); b.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { b.hidden = true; }, undo ? 6000 : 3400);
  if (undo) { const u = el("button", { textContent: "Undo" }); u.onclick = () => { b.hidden = true; undo(); }; b.append(u); }
}
let sheetFill = null;
function sheet(title, fill, tall) { // fill(body) builds the contents; it runs again when something in it changes
  sheetFill = fill; $("sheetTitle").textContent = title; $("sheet").classList.toggle("tall", !!tall);
  $("sheet").hidden = $("shade").hidden = false; $("sheetBody").replaceChildren(); $("sheetBody").scrollTop = 0; refill();
}
function refill() { // drawn again where it was: scrolled as far, and the same parts folded out
  if (!sheetFill || $("sheet").hidden) return; const b = $("sheetBody"), y = b.scrollTop, folds = () => [...b.querySelectorAll("details")], was = folds().map(d => d.open);
  b.replaceChildren(); sheetFill(b); const now = folds(); if (now.length === was.length) now.forEach((d, i) => { d.open = was[i]; }); b.scrollTop = y;
}
function closeSheet() { $("sheet").hidden = $("shade").hidden = true; sheetFill = null; $("sheetBody").replaceChildren(); }
$("sheetClose").onclick = closeSheet; $("shade").onclick = closeSheet;
const opt = (icon, title, sub, fn, pressed) => { const b = el("button", { className: "opt" }, icon ? ic(icon) : null, el("span", {}, el("b", { textContent: title }), sub ? el("small", { textContent: sub }) : null)); if (pressed != null) b.setAttribute("aria-pressed", pressed); b.onclick = fn; return b; };
const sw = (title, sub, on, fn) => { const c = el("input", { type: "checkbox", checked: on }); c.setAttribute("role", "switch"); c.onchange = () => fn(c.checked); return el("label", { className: "sw" }, el("span", {}, el("b", { textContent: title }), sub ? el("small", { textContent: sub }) : null), c); };
const seg = (items, cur, fn, cls = "seg mini") => el("div", { className: cls, role: "group" }, ...items.map(([v, t]) => { const b = el("button", { textContent: t }); b.setAttribute("aria-pressed", String(v === cur)); b.onclick = () => fn(v); return b; }));
const btn = (cls, text, fn, icon) => { const b = el("button", { className: cls }, icon ? ic(icon) : null, text); b.onclick = fn; return b; };

// =====================================================================
// MODES: Explore (search and filters), Weird, Underground and World, as on the website
// =====================================================================
const S = { mode: store.get("en-mode", "explore"), q: "", qArtist: false, fam: new Set(), famX: new Set(), reg: new Set(), regX: new Set(), range: {}, like: null, artist: null, sort: "popularity", dir: -1 };
if (!["explore", "weird", "underground", "world", "rym"].includes(S.mode)) S.mode = "explore";
if (S.mode === "rym" && !window.RYM_PACK) S.mode = "explore";
let results = G.slice(), match = new Uint8Array(N).fill(1), famC = new Map(), regC = new Map();
const isWeird = () => S.mode === "weird", isUnder = () => S.mode === "underground", isWorld = () => S.mode === "world", isExplore = () => S.mode === "explore", isRym = () => S.mode === "rym";
function parseQuery(q) { // space = and, | = or, - leaves out, "quotes" = whole words
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return q.toLowerCase().split("|").map(part => {
    const terms = [];
    for (const m of part.matchAll(/(-?)(?:"([^"]+)"|(\S+))/g)) {
      const body = m[2] ?? m[3].replace(/"/g, ""); if (!body || body === "-") continue;
      const re = m[2] != null ? new RegExp(`(?<![\\p{L}\\p{N}])${esc(body)}(?![\\p{L}\\p{N}])`, "u") : null;
      terms.push({ not: m[1] === "-", test: t => re ? re.test(t) : t.includes(body) });
    }
    return terms;
  }).filter(t => t.length);
}
const any = (set, want) => { for (const w of want) if (set.has(w)) return true; return false; };
const passes = (set, inc, exc) => (!inc.size || any(set, inc)) && !(exc.size && any(set, exc));
const searched = (g, groups) => { const t = S.qArtist ? g.text2 : g.text; return !groups.length || groups.some(gr => gr.every(x => x.test(t) !== x.not)); };
let heard = new Set(store.get("en-heard", []));
const saveHeard = () => store.set("en-heard", [...heard]);

function applyFilters() {
  if (isRym()) return; pools = {}; rymTests = {}; nextPick = null; mapMade = "";
  if (isWeird()) applyWeird(); else if (isUnder()) applyUnder(); else if (isWorld()) applyWorld(); else applyExplore();
  sortResults(); afterFilter();
}
function afterFilter() { renderList(); drawMap(); }
function applyExplore() {
  const groups = parseQuery(S.q), ranges = Object.entries(S.range), bump = (m, set) => { for (const t of set) m.set(t, (m.get(t) || 0) + 1); };
  results = []; famC = new Map(); regC = new Map();
  for (const g of G) {
    match[g.i] = 0;
    if (S.artist && !S.artist.set.has(g.i)) continue;
    if (!searched(g, groups) || ranges.some(([k, [a, b]]) => g[k] < a || g[k] > b)) continue;
    const f = passes(g.fam, S.fam, S.famX), r = passes(g.reg, S.reg, S.regX);
    if (r) bump(famC, g.fam); if (f) bump(regC, g.reg);
    if (f && r) { match[g.i] = 1; results.push(g); }
  }
  S.count = results.length === N ? `All ${num(N)} genres` : `${num(results.length)} of ${num(N)} genres`;
}
function sortResults() {
  const k = S.sort, d = S.dir;
  if (k === "genre") results.sort((a, b) => a.genre.localeCompare(b.genre) * d || a.rank - b.rank);
  else if (k === "year") results.sort((a, b) => (a.year == null) - (b.year == null) || (a.year - b.year) * d || a.rank - b.rank);
  else results.sort((a, b) => ((a[k] ?? -1) - (b[k] ?? -1)) * d || a.rank - b.rank);
}

// ---- weird
const MEASURES = [
  { k: "alone", name: "Sounds like nothing else", short: "Alone" }, { k: "offmap", name: "Far from the hits", short: "Off map" }, { k: "clash", name: "Shouldn't work", short: "Clash" },
  { k: "misfit", name: "Black sheep", short: "Misfit" }, { k: "name", name: "Unnameable", short: "Name" }, { k: "obscure", name: "Obscure", short: "Obscure" },
];
const PRESETS = [["All-round weird", [2, 2, 2, 2, 2, 1]], ["Sonic loners", [4, 2, 0, 0, 0, 1]], ["Shouldn't work", [0, 0, 4, 0, 0, 1]], ["Black sheep", [1, 0, 0, 4, 0, 1]], ["Unnameable", [1, 0, 0, 0, 4, 2]], ["Deepest cuts", [1, 1, 0, 0, 0, 4]]];
const STOCK = /\b(?:sleep|asmr|spa|massage|healing|therapy|(?:white|pink|brown|black|color) noise|rain|water|ocean|environmental|shush|binaural|8d|brain waves|meditation|guided|mindfulness|zen|yoga|pilates|chakra|reiki|solfeggio|\d+hz|hz|singing bowl|bells|product|background|fondo|focus|study|bgm|sound effects|ringtone|birdsong|whale song|animal singing|pet calming|calming|relaxative|lullaby|pianissimo|cover\w*|music box|backing track|(?:lo-fi|chill|trap|drill|azonto)\s?beats|lo-fi (?:sleep|study|latino|brasileiro|jazzhop)|jazzhop|workout|tabata|ballet class|dinner jazz|light music|ambient worship|instrumental worship|piano worship|halloween|erotic\w*|subliminal|drift|classify|romantico|karaoke|christmas|easy listening)\b/;
const SPOKEN = /\b(?:poetry|poesia|spoken word|mluvene slovo|reading|drama|hoerspiel|horspiel|hangoskonyvek|guidance|writing|motivation|comed\w*|komedi\w*|comic|kabar\w+|cabaret|rakugo|prank|language|oratory|bible|literature|lesen|tanci|rasskazy|pohadky|rozpravky|eventyr|barnsagor|barnasogur|bornehistorier|satuja|masallari|cuentos?|histoires?|humou?r|humoristique|piada|radio show|speech|erotik|story|stories|storytelling|theatre|bedtime|psalms|audiobook\w*|chinderlieder|detsk\w+|pisnicky|barn\w+|comptine|kinder\w*|hinos|clap and tap|football|fan chant)\b/;
const TRAD = /\b(?:traditional|folk\w*|folclor\w*|native|indigenous|aboriginal|nadaswaram|djembe|taiko|koto|shehnai|organetto|tabla|landler|zither|balafon|shantykoren|horo|kolo|darbuka|santoor|santur|sitar|sarod|sarangi|veena|veenai|guqin|guzheng|gayageum|erhu|pipa|dizi|shamisen|shakuhachi|duduk|qanun|oud|kora|mbira|marimba\w*|kaba gaida|zampogna|bagpipes?|pibroch|fiddle|concertina|accordion|fisarmonica|bandoneon|washboard|jaw harp|gong|gamelan|tanbur|dombra|dambora|kantele|hardanger|nyckelharpa|alphorn|hang|handpan|steelpan|celtic harp|harp|ukulele|banjo|fife and drum|marching|military|militar|militaire|musikkorps|guggenmusik|marsmuziek|dweilorkest|stubenmusik|tanzlmusi|volksmusik|brass band|police band|concert band|marcha\w*|banda|guitarra portuguesa|himene tarava|canto a tenore|trallalero|kapa haka|powwow|joik|throat singing|polyphony|sacred harp|ceilidh|reel|tunes|santoor|bandolim|cavaquinho|choro\w*|cuatro|charango|murga|bal-musette|musette|klapa|rebetiko|raga|carnatic|hindustani|dhrupad|qawwali|ragni|ghazal|opera|chant|gregorian|orchestra|orquesta|quartet|quintet|ensemble|symphony|choir|chamber|baroque|renaissance|medieval|classical|violin|cello|flute|recorder|organ|clarinet|trombone|trumpet|tuba|euphonium|oboe|bassoon|saxophone|piano|gagaku|noh|pansori|gugak|minyo|enka|mugham|cante|flamenco|sevillanas|fado|polka|oompah|yodel\w*|jodeln|ranchera|son jarocho|huapango|huayno|joropo|cueca|marinera|bambuco|vallenato|forro|maracatu|capoeira|nyahbinghi|mento|gwoka|gwo ka|soukous|gnawa|griot|mande|fuji|juju|apala|sega|maloya|kizomba|western|boogie-woogie|ragtime|jug band|bluegrass|old-time|sufi|bhajan|kirtan|tarana|trouvere|minnesang|trecento|ars w+|troubadour|draaiorgel|schrammelmusik|zarzuela|jugendchor|handbells|huqin|quartetto|convent|kerkkoor|polca|contra dance|marci brijuzi|klezmer|naturjodel|schwyzerorgeli|oberkrainer|uilleann pipes|\w*dulcimer|hardingfele|trikiti|izvorna|cimbalom|tulum|tar|arpa|dechovka|boeremusiek|pasodobles?|pre-war|vintage|latmiya|nohay|bikutsi|sebene|guitarra|violao|panpipe|traditionnelle|alsacienne|chiapaneca|lagu|lampung|polyphonies|slack-key|sacred steel|second line|soninke|pygmy|sindhi|byzantine|danzon|son cubano|cuban|cubano|tanzorchester|skiffle|rhythm and boogie|beach music|bamboo|(?:chinese|viet|indian|thai|korean|japanese) instrumental|cornetas|swing|frevo|meenawati|rasiya|accordeon|ethnomusicology|alpenpanorama|oeteldonk|street band|irish dance|evangelica|fo jing|palm wine guitar|chorus|jazz (?:puertorriqueno|dominicano))\b/;
const STILL_ODD = /\b(?:experimental|avant\S*|\w*noise|japanoise|electro\w*|freak|drone\w*|\w*scape|occult|dark|industrial|improvisation|acousmatic|\w*metal|\w*punk|\w*core|\w*gaze|psych\w*|glitch|techno|house|trance|rave|weird|\w*grind|doom|deconstructed)\b/;
const TRAD_FAM = new Set(["Folk & Singer-songwriter", "Classical & Orchestral"]);
const isTrad = g => (TRAD.test(g.text) || any(g.fam, TRAD_FAM)) && !STILL_ODD.test(g.text);
const WDEF = () => ({ w: PRESETS[0][1].slice(), n: 300, skip: 50, out: new Set(["Pop", "Children's"]), trad: true, stock: true, spoken: true, hits: true, unheard: false, rep: new Set() });
const WD = WDEF(); let WM = null, eligible = [];
function ensureMetrics() {
  if (WM) return;
  WM = WeirdMetrics.compute(G);
  G.forEach((g, i) => Object.assign(g, WM.of[i], { obscure: 100 - g.popularity, stock: STOCK.test(g.text), spokenWord: SPOKEN.test(g.text), trad: isTrad(g) }));
}
const zdist = (a, b) => { let s = 0; for (let c = 0; c < WM.D; c++) s += (WM.Z[a * WM.D + c] - WM.Z[b * WM.D + c]) ** 2; return s; };
const closest = (g, n, pool = G) => pool.filter(o => o !== g).map(o => [o, zdist(g.i, o.i)]).sort((a, b) => a[1] - b[1]).slice(0, n).map(x => x[0]);
const hiddenBy = rep => { const h = new Set(); if (rep.size) { ensureMetrics(); for (const slug of rep) { const g = bySlug.get(slug); if (g) { h.add(g); closest(g, 100).forEach(o => h.add(o)); } } } return h; };
function applyWeird() {
  ensureMetrics();
  const groups = parseQuery(S.q), total = WD.w.reduce((a, b) => a + b, 0), hid = hiddenBy(WD.rep);
  for (const g of G) {
    let s = 0, w = 0;
    MEASURES.forEach((m, j) => { const v = g[m.k]; if (WD.w[j] && v !== null) { s += WD.w[j] * v; w += WD.w[j]; } });
    g.score = w ? s / w : total ? -1 : 0;
  }
  eligible = G.filter(g => g.score >= 0 && g.popularity <= 100 - WD.skip && !any(g.fam, WD.out) && !(WD.trad && g.trad) && !(WD.stock && g.stock) && !(WD.spoken && g.spokenWord) &&
    !(WD.hits && g.offmap < 50) && !(WD.unheard && heard.has(g.slug) && g !== playing) && !hid.has(g) && searched(g, groups));
  eligible.sort((a, b) => b.score - a.score || b.rank - a.rank);
  results = eligible.slice(0, WD.n); match.fill(0); results.forEach(g => { match[g.i] = 1; });
  S.count = `The ${num(results.length)} weirdest of ${num(eligible.length)}`;
}
const weirder = g => { ensureMetrics(); return closest(g, 1, eligible.filter(o => o.score > g.score + .5 && !heard.has(o.slug)))[0]; };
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
    obscure: () => `Number ${num(g.rank)} of ${num(N)} by popularity.`,
  };
  const top = MEASURES.filter(m => g[m.k] !== null && g[m.k] >= 85).sort((a, b) => g[b.k] - g[a.k]).slice(0, 3);
  return top.length ? top.map(m => say[m.k]()) : ["A little odd in several ways, extreme in none."];
}

// ---- underground
const UG = window.Underground, UM = [{ k: "uName", name: "Its name says so" }, { k: "uKin", name: "The company it keeps" }, { k: "uObs", name: "How few know it" }];
const UDEF = () => ({ out: new Set(UG.OUT.map(o => o.k)), signs: new Set(UG.SIGNS.map(s => s.k)), skip: 1500, lean: 10, byName: true, bySound: true, byScene: false, cap: 40, unheard: false, rep: new Set() });
const UD = UDEF(); let UC = null, uLean = null, funnel = [], outC = {}, signC = {}, waysC = {};
function ensureUnder() { if (UC) return; UC = UG.compute(G, isTrad, g => STOCK.test(g.text), g => SPOKEN.test(g.text)); uLean = new Uint8Array(N); }
const uHits = i => { const h = UC.info[i].hit; return UG.SIGNS.filter(s => UD.signs.has(s.k) && h[s.k]); };
const uSeed = i => uHits(i).some(s => s.k !== "extreme");
function applyUnder() {
  ensureUnder();
  const groups = parseQuery(S.q), seed = G.map((_, i) => uSeed(i) ? 1 : 0), hid = hiddenBy(UD.rep);
  outC = {}; signC = {}; waysC = { byName: 0, bySound: 0, byScene: 0 };
  let a = [], steps = [["All genres", N]];
  for (const g of G) {
    const x = UC.info[g.i]; let l = 0;
    for (let n = 0; n < UC.K; n++) l += seed[UC.near[g.i * UC.K + n]];
    uLean[g.i] = l;
    for (const key in x.out) outC[key] = (outC[key] || 0) + 1;
    const hits = uHits(g.i);
    g.uName = hits.length ? 100 : UD.byScene && x.scene ? 50 : 0; g.uKin = Math.min(100, l / (UC.K / 2) * 100); g.uObs = 100 - g.popularity;
    g.uscore = (g.uName + g.uKin + g.uObs) / 3; g.why = Object.keys(x.out).filter(key => UD.out.has(key));
    if (!g.why.length && !hid.has(g)) a.push(g);
  }
  steps.push(["Not made to sell", a.length]);
  a = a.filter(g => g.rank > UD.skip && !(UD.unheard && heard.has(g.slug) && g !== playing));
  steps.push([UD.skip ? `Below number ${num(UD.skip)}` : "Any popularity", a.length]);
  a = a.filter(g => {
    const x = UC.info[g.i], n = uHits(g.i), s = uLean[g.i] >= UD.lean;
    for (const h of n) signC[h.k] = (signC[h.k] || 0) + 1;
    if (n.length) waysC.byName++; if (s) waysC.bySound++; if (x.scene) waysC.byScene++;
    return UD.byName && n.length || UD.bySound && s || UD.byScene && x.scene;
  });
  steps.push(["Show a sign of it", a.length]);
  if (groups.length) { a = a.filter(g => searched(g, groups)); steps.push(["Match the search", a.length]); }
  a.sort((p, q) => q.uscore - p.uscore || q.rank - p.rank);
  if (UD.cap < 200) { const c = new Map(); a = a.filter(g => { if (g.families.some(f => (c.get(f) || 0) >= UD.cap)) return false; g.families.forEach(f => c.set(f, (c.get(f) || 0) + 1)); return true; }); steps.push([`At most ${UD.cap} per family`, a.length]); }
  results = a; match.fill(0); results.forEach(g => { match[g.i] = 1; }); funnel = steps;
  S.count = plural(results.length, "underground genre");
}
const similarIn = (g, pool) => { let best = null, bd = Infinity; for (const o of pool) if (o !== g) { let s = 0; for (const d of SOUND) s += ((o[d] - g[d]) / stats[d].sd) ** 2; if (s < bd) { bd = s; best = o; } } return best; };
const deeper = g => similarIn(g, results.filter(o => o.rank > g.rank + 150 && !heard.has(o.slug)));
function underReasons(g) {
  const x = UC.info[g.i], out = [];
  if (!match[g.i]) {
    if (g.why.length) out.push(...g.why.map(key => { const o = UG.OUT.find(o => o.k === key); return `Taken out by ${o.name}${key === "trad" ? "" : `: “${x.out[key]}”`}.`; }));
    if (g.rank <= UD.skip) out.push(`Taken out for being number ${num(g.rank)} by popularity.`);
    if (!out.length) out.push("Not in the list right now: no sign strong enough, its family is full, or you hid it.");
  }
  const hits = uHits(g.i);
  if (hits.length) out.push(`Its name says “${x.hit[hits[0].k]}” (${hits[0].name.toLowerCase()}).`);
  const pals = []; for (let n = 0; n < UC.K && pals.length < 3; n++) { const j = UC.near[g.i * UC.K + n]; if (uSeed(j)) pals.push(G[j].genre); }
  out.push(uLean[g.i] ? `${uLean[g.i]} of the 40 genres that sound closest are named as underground${pals.length ? `, such as ${pals.join(", ")}` : ""}. About 3 would be usual.` : "None of the 40 genres that sound closest are named as underground.");
  if (x.scene) out.push(`A local scene: ${g.regions.join(", ")} and “${x.scene}”.`);
  out.push(`Number ${num(g.rank)} of ${num(N)} by popularity.`);
  return out;
}

// ---- world
const GW = window.World, KIND = Object.fromEntries(GW.KINDS.map(x => [x.k, x]));
const GDEF = () => ({ kinds: new Set(GW.KINDS.filter(x => x.on).map(x => x.k)), in: new Set(), skip: 1000, unheard: false, rep: new Set() });
const GD = GDEF(); let worldDone = false, kindC = {}, placeC = new Map();
function ensureWorld() { if (worldDone) return; worldDone = true; GW.compute(G, extra, g => STOCK.test(g.text), g => SPOKEN.test(g.text)).forEach((w, i) => { const g = G[i]; g.world = w; g.kind = w ? KIND[w.kind].name : ""; g.places = w ? w.places : []; }); }
function applyWorld() {
  ensureWorld();
  const groups = parseQuery(S.q), hid = hiddenBy(GD.rep);
  kindC = {}; placeC = new Map(); results = []; match.fill(0);
  for (const g of G) {
    const w = g.world; if (!w || hid.has(g) || g.rank <= GD.skip || GD.unheard && heard.has(g.slug) && g !== playing || !searched(g, groups)) continue;
    const here = !GD.in.size || w.places.some(p => GD.in.has(p)), kind = GD.kinds.has(w.kind);
    if (here) kindC[w.kind] = (kindC[w.kind] || 0) + 1;
    if (kind) for (const p of w.places) placeC.set(p, (placeC.get(p) || 0) + 1);
    if (here && kind) { match[g.i] = 1; results.push(g); }
  }
  S.count = plural(results.length, "genre") + " from places";
}
const travel = g => { const from = new Set(g.places || []); return similarIn(g, results.filter(o => !heard.has(o.slug) && !o.places.some(p => from.has(p)))); };
function worldReasons(g) {
  const w = g.world, out = [];
  if (!w) return ["Nothing in its name ties it to a place or a tradition."];
  if (!match[g.i]) {
    if (!GD.kinds.has(w.kind)) out.push(`“${g.kind}” is switched off.`);
    if (GD.in.size && !w.places.some(p => GD.in.has(p))) out.push("It is from somewhere you haven't picked.");
    if (g.rank <= GD.skip) out.push(`Left out for being number ${num(g.rank)} by popularity.`);
    if (!out.length) out.push("Hidden by the search, or by a genre you said no to.");
  }
  const m = KIND[w.kind].re.exec(g.text);
  out.push(`${g.kind}${m ? `: its name says “${m[0]}”` : ": a local name with no global style in it"}.`);
  out.push(w.places[0] === GW.UNPLACED ? "Not tied to a single place." : `From ${w.places.join(", ")}.`, `Number ${num(g.rank)} of ${num(N)} by popularity.`);
  return out;
}
const stepOf = g => isUnder() ? deeper(g) : isWeird() ? weirder(g) : isWorld() ? travel(g) : null;
const STEP = { weird: ["Go weirder", "up", "Peak weird"], underground: ["Go deeper", "dig", "As deep as it gets"], world: ["Travel on", "globe", "Nowhere new left"] };
function notThis(g) { const rep = (isUnder() ? UD : isWorld() ? GD : WD).rep; rep.add(g.slug); applyFilters(); toast(`Hid ${g.genre} and the 100 that sound closest.`, () => { rep.delete(g.slug); refilter(); }); }

function setMode(m) { // what Explore shows: every genre, a lens on them, or only RYM's
  if (S.mode === m) return;
  if (isRym() && window.RYMMode) RYMMode.close();
  const heavy = m === "weird" && !WM || m === "underground" && !UC;
  S.mode = m; store.set("en-mode", m); document.body.dataset.mode = m; S.q = ""; S.sort = m === "weird" ? "score" : m === "underground" ? "uscore" : "popularity"; S.dir = -1;
  MAP.sel = null; mapCard(); renderShow(); if (heavy) toast("Working it out…");
  const go = () => {
    if (S.mode !== m) return;
    if (m === "rym") { mapMade = ""; rymOnly(); RYMMode.open({ q: "" }); rymIndex().catch(e => toast(e.message)); } else applyFilters();
    lensNext(m); LW.scrollTop = 0; renderExplore(); renderNow();
  };
  heavy ? setTimeout(go, 30) : go();
}

// ---------- artists (data/artists.js) and history (data/history.js), loaded when first needed
const fold = s => { s = s.toLowerCase(); return /^[ -~]*$/.test(s) ? s : s.normalize("NFKD").replace(/\p{M}/gu, ""); };
const script = (src, done) => new Promise((ok, no) => { const s = el("script", { src }); s.onload = () => ok(done()); s.onerror = () => { s.remove(); no(new Error("missing " + src)); }; document.head.append(s); });
let artistsAsked = null, AL = [], AM = new Map();
const loadArtists = () => artistsAsked ||= script("data/artists.js", () => {
  const of = t => t ? t.split(",").map(x => parseInt(x, 36)) : [], many = t => t ? t.split(",").length : 0;
  AL = window.EN_ARTISTS.split("\n").map(l => { const [n, a, b] = l.split("\t"); let set; return { n, f: fold(n), many: many(a) * 2 + many(b), get set() { return set ||= new Set([...of(a), ...of(b)]); } }; });
  for (const a of AL) if (!AM.has(a.f)) AM.set(a.f, a);
}).catch(e => { artistsAsked = null; throw e; });
const findArtist = n => AM.get(fold(n));
function artistHits(q) {
  q = fold(q.trim()); const out = [];
  if (q.length < 2) return out;
  for (const a of AL) { const at = a.f.indexOf(q); if (at < 0 || at > 0 && q.length < 3) continue; out.push([a.f === q ? 0 : at === 0 ? 1 : /[^\p{L}\p{N}]/u.test(a.f[at - 1]) ? 2 : 3, a]); }
  return out.sort((x, y) => x[0] - y[0] || y[1].many - x[1].many || x[1].n.length - y[1].n.length).slice(0, 4).map(x => x[1]);
}
let HIS = null, hisAsked = null;
const loadHistory = () => hisAsked ||= script("data/history.js", () => { HIS = window.EN_HISTORY || {}; for (const g of G) { const h = HIS[g.slug]; g.year = h && h.y ? h.y : null; } }).catch(e => { hisAsked = null; throw e; });
const hisOf = g => (HIS && g && HIS[g.slug]) || {};

// =====================================================================
// SONGS: each genre's example, then the songs Every Noise lists for it (data/songs), as on the website
// =====================================================================
const SHARDS = 64, shards = new Map();
const shard = k => shards.get(k) || shards.set(k, new Promise(ok => {
  if ((window.EN_SONGS || {})[k]) return ok(true);
  const sc = el("script", { src: `data/songs/${k}.js` }); sc.onload = () => ok(true); sc.onerror = () => { sc.remove(); shards.delete(k); ok(false); }; document.head.append(sc);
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
    const rows = ((window.EN_SONGS || {})[k] || {})[g.slug] || [], had = g.songs || [];
    const lead = g.songs ? [] : rows.filter(r => r[4] === 2); // key artists' songs as sure as Every Noise's own (build_songs.py marks them 2) come before its example
    g.songs = [...lead.map(row), ...(lead.some(r => r[1] === first.track_id) ? [] : [first]), ...rows.filter(r => r[1] !== first.track_id && !lead.includes(r)).map(row)];
    for (const s of had.slice(1)) if (!g.songs.some(o => o.track_id === s.track_id)) g.songs.push(s); // songs put in before the file came
    g.keys = rows.filter(r => r[4]).map(r => r[2]);
    { const seen = new Set(g.keys.map(Apple.norm)); g.others = rows.filter(r => !r[4] && !seen.has(Apple.norm(r[2])) && seen.add(Apple.norm(r[2]))).map(r => r[2]); }
    g.at = Math.max(0, g.songs.findIndex(o => o.track_id === g.track_id));
    if (fresh && lead.length && g.at) setSong(g, 0);
    if (!got) g.songsLoading = null;
    return g.songs;
  });
}
// a genre carries its current song in track, artist, track_id, preview and url, so everything that shows or saves a song follows along
function setSong(g, n) { if (!g.songs || !g.songs[n]) return; g.at = n; const { key, want, ...song } = g.songs[n]; Object.assign(g, { url: "", page: "", via: "", spare: "", of: "", yt: "", full: "" }, song); }
function adopt(g, s) { // puts a song (from favorites or history) into its genre's list, and returns its place
  if (!g.songs) g.songs = [{ track: g.track, artist: g.artist, track_id: g.track_id, preview: g.preview, url: "", page: "", via: "" }];
  let n = g.songs.findIndex(o => o.track_id === s.track_id || s.preview && o.preview === s.preview);
  if (n < 0) { n = Math.min(g.songs.length, (g.at || 0) + 1); g.songs.splice(n, 0, s); }
  return n;
}

// =====================================================================
// PLAYERS: the phone's own (previews and free releases), the Spotify app (Premium), YouTube (while on screen)
// =====================================================================
const audio = NATIVE ? null : new Audio();
const NP = NATIVE ? {
  play: (url, g) => NATIVE.play(url, g.track || "", g.artist || "", g.genre), queue: (url, s, g) => NATIVE.queue(url, s.track || "", s.artist || "", g.genre),
  clearQueue: () => NATIVE.queue(null, "", "", ""), toggle: () => NATIVE.toggle(), pause: () => NATIVE.pause(), stop: () => NATIVE.stop(),
  on: () => NATIVE.isPlaying(), pos: () => NATIVE.position() / 1000, dur: () => NATIVE.duration() / 1000, seek: s => NATIVE.seek(Math.round(s * 1000)),
} : {
  play: url => { audio.src = url; audio.play().catch(() => {}); }, queue() {}, clearQueue() {}, toggle: () => audio.paused ? audio.play().catch(() => {}) : audio.pause(), pause: () => audio.pause(), stop: () => audio.pause(),
  on: () => !audio.paused, pos: () => audio.currentTime, dur: () => audio.duration || 0, seek: s => { audio.currentTime = s; },
};
if (audio) { audio.onended = () => fromNative("ended"); audio.onerror = () => fromNative("error"); audio.onplaying = () => fromNative("playing"); audio.onpause = () => fromNative("state"); }
const SPP = Sp.player, YTP = window.YouTubePlayer; setTimeout(() => SPP.warm(), 1500);
let playing = null, full = false, eng = null, failed = null, misses = 0, turn = 0, back = [], fwd = [], seen = !document.hidden, ytHeld = false, nativeOn = false;
let keep = store.get("en-keep", true), stay = false, autoN = store.get("en-auto-n", 3), ranIn = null, ran = 0, lastId = "";
let ctx = null; // playing down a list of songs (My songs, History): { name, list: [stored songs], at }
let upcoming = null; // the song handed to the player to follow by itself: { g, n } or { item, at }
const isPaused = () => full ? eng.paused() : !(nativeOn && NP.on()), pos = () => full ? eng.pos() : nativeOn ? NP.pos() : 0, dur = () => (full ? eng.dur() : nativeOn ? NP.dur() : 0) || 0; // the phone's player is the songs' only while nativeOn: the Sounds tab may have it
let ytHold = false; // paused while a song was still being looked up on YouTube: it arrives paused
const pauseAll = () => { ytHold = true; if (full) eng.pause(); else NP.pause(); if (YTP !== eng && !YTP.paused()) YTP.stop(); }; // a video that started late goes quiet too
const wholeRelease = g => !!g.url && g.via !== "Apple preview", spId = id => /^[0-9A-Za-z]{22}$/.test(id || "");
const srcOf = s => s.url || (s.preview ? PREVIEW + s.preview : s.spare || "");
const canClip = s => !!(s.preview || s.url || s.spare);
const canHear = s => !!s.yt || SPP.on() && spId(s.track_id) || canClip(s);
function stopNative() { if (nativeOn) { NP.stop(); nativeOn = false; } }
const quitSounds = () => { if (window.Sounds) Sounds.quit(); }; // a song starts: a sound from the Sounds tab stops
function quietMusic() { leaveOutside(true); if (playing && !isPaused()) pauseAll(); else if (full && eng) eng.pause(); if (!YTP.paused()) YTP.stop(); NP.clearQueue(); nativeOn = false; upcoming = null; renderNow(); } // a sound starts: the songs stop
const quietSp = () => Sp.remote.pause().catch(e => toast("Spotify may still be playing. " + (e.message || ""))); // something else starts
function quietAll() { if (rymOn() && RYMMode.now().playing && RYMMode.now().type === "spotify" && NATIVE) quietSp(); if (window.RYMMode) RYMMode.stop(); rymLive = false; quietMusic(); } // and so does a RYM album
window.EN_MUSIC = { pause: () => { quitSounds(); quietMusic(); } }; // the RYM album player pauses songs and realm sounds
function clip(g) {
  full = false; eng = null; SPP.stop(); YTP.stop();
  const url = srcOf(g); if (!url) return missed(g, g.track_id);
  nativeOn = true; NP.play(url, g); queueNext(); renderNow();
}
function missed(g, id) { // this song can't be heard: say so, and move on if something is meant to follow
  failed = g; renderNow();
  const t = turn;
  if (keep && ++misses < 8) setTimeout(() => { if (t === turn && playing === g && g.track_id === id) ended(true); }, 700);
  else if (misses >= 8) { misses = 0; toast("Can't reach the songs. Check the internet connection."); }
}
function start(g) { // from the top of the genre's current song
  const off = !!g.yt || wholeRelease(g) || !(SPP.on() && spId(g.track_id)); // it plays outside Spotify, so what Spotify plays stops
  quitSounds(); leaveOutside(off); if (off && spAlbum()) quietSp();
  if (window.RYMMode) RYMMode.stop(); // an Every Noise song stops the RYM album player
  rymLive = false; store.set("en-last-src", "en");
  if (!g.songs) { pauseAll(); return void loadSongs(g).then(() => { if (playing === g && !(g.played && g.played.size)) start(g); }); } // its list first: a checked key artist's song may come before the example; the last song stops meanwhile
  const id = g.track_id; turn++; failed = null; ytHold = false; upcoming = null; (g.played ||= new Set()).add(id); loadSongs(g); heardLater(g); store.set("en-last", { g: g.slug, s: songOf(g) });
  if (g.yt) return ytChosen(g); // a video chosen by hand for this genre
  if (wholeRelease(g)) return clip(g);
  if (SPP.on() && spId(id)) return spStart(g);
  if ((YTP.on() || g.full) && (seen || NATIVE)) return ytStart(g); // a whole song found on YouTube ahead needs no key; in the app it plays on in the background
  clip(g);
}
function spStart(g) {
  const id = g.track_id, t = turn; full = true; eng = SPP; stopNative(); YTP.stop(); renderNow();
  SPP.start(id, spAhead()).catch(e => {
    if (t !== turn || playing !== g || eng !== SPP) return;
    if (e.message) toast(e.message);
    if (YTP.on() && (seen || NATIVE)) return ytStart(g);
    clip(g);
  });
}
function ytChosen(g) { // the video is known: no search, so no key is needed
  const id = g.track_id, t = turn; full = true; eng = YTP; stopNative(); SPP.stop(); renderNow();
  YTP.start(g.yt).catch(e => { if (t !== turn || playing !== g || g.track_id !== id) return; toast(e.message || "YouTube's player didn't start."); missed(g, id); });
}
function ytStart(g) { // look the song up on YouTube (once; it is remembered), play it there, or fall back to the preview
  const id = g.track_id, t = turn; full = true; eng = YTP; ytFinding = t; stopNative(); SPP.stop(); renderNow();
  const back = msg => { if (ytFinding === t) ytFinding = 0; if (t !== turn || playing !== g || g.track_id !== id) return; if (msg) toast(msg); clip(g); };
  (g.full ? Promise.resolve(g.full) : YTP.find(g)).then(v => { if (t !== turn || playing !== g || g.track_id !== id) return; if (!v) return back(""); ytFinding = 0; const s = YTP.start(v); if (ytHold) YTP.pause(); return s.catch(e => back(e.message)); }, e => back(e.message));
}
let asNew = false; // set while something from the queue, or "Play it now", starts: a genre already playing goes on to another song instead of pausing
const anew = fn => { const was = asNew; asNew = true; try { return fn(); } finally { asNew = was; } };
function play(g, goingBack) { // the genre's current song: start it, or pause and go on
  if (asNew && playing === g && !rymOn() && !soundsOn()) return (g.songs || []).filter(canHear).length > 1 ? nextSong(false) : (start(g), renderNow());
  if (playing === g && !isPaused()) { pauseAll(); return renderNow(); }
  ytHold = false; quitSounds();
  if (playing !== g) { if (playing && !goingBack) remember(); playing = g; misses = 0; ctx = null; loadSongs(g); start(g); }
  else if (failed) start(g);
  else if (full && (eng !== SPP || SPP.current())) eng.resume(); else if (nativeOn) NP.toggle(); else start(g); // Spotify let go of it (it played something else): start it again
  renderNow();
}
// one queue of what you heard: Back steps back through it, Next steps forward again, and a new song goes on the end without losing any
const remember = () => { back.push([playing, playing.track_id]); while (fwd.length) back.push(fwd.pop()); while (back.length > 200) back.shift(); };
function playSong(g, n, goingBack) { if (playing && !goingBack) remember(); setSong(g, n); playing = g; start(g); renderNow(); }
function playFrom(h, from, to, was = nowPage()) { // the queues change only once the song really plays, so quick taps can't lose or double one
  const [g, id] = h, t = turn; ctx = null;
  loadSongs(g).then(() => { if (t !== turn) return; const i = from.lastIndexOf(h); if (i < 0) return; from.splice(i, 1); if (playing) to.push([playing, playing.track_id]); playSong(g, Math.max(0, g.songs.findIndex(o => o.track_id === id)), true); followPage(genreAt(g), was); });
}
function goBack() {
  if (rymOn()) return outside ? rymAlbum(-1) : rymSong(-1);
  const h = back[back.length - 1]; if (!h) return toast("Nothing to go back to."); playFrom(h, back, fwd);
}
function goForward() { const h = fwd[fwd.length - 1]; if (h) playFrom(h, fwd, back); }
function toggle() {
  if (outside) return outsideToggle();
  if (rymOn()) { RYMMode.toggle(); if (spAlbum()) spSongCheck(1500); return renderNow(); }
  if (store.get("en-last-src", "en") === "rym" && !playing && hasRym()) { const r = store.get("en-last-rym"); if (r) return playRym(r.slug, r.key); } // where you left off
  if (playing) return play(playing);
  const last = store.get("en-last"), g = last && bySlug.get(last.g);
  if (g) { const t = turn; loadSongs(g).then(() => { if (t !== turn) return; const n = last.s ? adopt(g, songFrom(last.s)) : 0; ctx = null; playSong(g, n); }); return; }
  shuffle();
}

// ---- what comes next, worked out straight away so the player can go on by itself with the screen off
const onSpotify = s => !s.want && !s.yt && !!spId(s.track_id) && !wholeRelease(s); // Spotify plays this very song
const viaSpotify = () => full && eng === SPP && SPP.on();
function freshIn(g, ready) { // while Spotify plays, a genre's songs on Spotify come first: only those can follow with the app asleep
  const list = g.songs || [], sp = viaSpotify(); let first = -1;
  for (let k = 1; k < list.length; k++) { const n = ((g.at || 0) + k) % list.length, s = list[n]; if (s.want || !canHear(s) || g.played && g.played.has(s.track_id)) continue; if (!sp || onSpotify(s)) return n; if (first < 0) first = n; }
  return first;
}
const wantFirst = (g, w, n) => { const len = g.songs.length, gap = x => (x - (g.at || 0) + len) % len; return w >= 0 && (n < 0 || gap(w) < gap(n) && !(viaSpotify() && onSpotify(g.songs[n]))); }; // a key artist whose song must be looked up comes before song n
function peekNext() { // { song, up } or null when the next song needs a search, a step or a choice
  if (!keep || queue.length || held || stay || story || !playing) return null;
  if (ctx) { const at = ctx.at + 1; if (at >= ctx.list.length) return null; const item = ctx.list[at]; return { song: songFrom(item), up: { item, at } }; }
  if (stepsNow() && playedHere(playing) >= stepAfter()) return null;
  const g = playing, n = freshIn(g); if (n < 0) return null;
  return { song: g.songs[n], up: { g, n } };
}
function queueNext() {
  if (!nativeOn) return;
  if (fwd.length) { upcoming = null; return NP.clearQueue(); } // back in the queue: the next song is one already heard, chosen when this ends
  const nx = peekNext();
  if (!nx || !canClip(nx.song) || SPP.on() && spId(nx.song.track_id) && !wholeRelease(nx.song)) { upcoming = null; return NP.clearQueue(); }
  upcoming = nx.up; NP.queue(srcOf(nx.song), nx.song, nx.up.g || bySlug.get(nx.up.item.g) || playing);
  if (nx.up.item) { const g = bySlug.get(nx.up.item.g); if (g) loadSongs(g); }
}
function advanced() { // the player went on to the song it was handed
  const u = upcoming; upcoming = null; if (!u || u.item && !ctx) return;
  if (playing) remember();
  if (u.item) { const g = bySlug.get(u.item.g) || playing; ctx.at = u.at; const n = adopt(g, songFrom(u.item)); setSong(g, n); playing = g; }
  else setSong(u.g, u.n);
  const g = playing; turn++; failed = null; (g.played ||= new Set()).add(g.track_id); heardLater(g); store.set("en-last", { g: g.slug, s: songOf(g) });
  if (nativeOn) queueNext();
  renderNow(); renderList();
}

// ---- when a song ends: the next in the list, the artist's next, a step further in the mode, or the genre's next
function ended() {
  if (!keep && !queue.length) { if (nativeOn) NP.pause(); return renderNow(); } // nothing follows: the notification shows it paused
  goNext(true);
}
function next() {
  if (queue.length) return runQueue(false);
  if (rymOn()) return outside ? rymAlbum(1) : rymSong(1); // a RYM album: its next song (in the Spotify app, or YouTube's song marks), else what follows it
  if (!playing) return nextAfterLast();
  goNext(false);
}
function nextAfterLast() { // Next before anything has played: on from the song you left off at
  const l = store.get("en-last"), g = store.get("en-last-src", "en") !== "rym" && !isRym() && l && l.s && bySlug.get(l.g); if (!g) return shuffle();
  const t = turn; loadSongs(g).then(() => { if (t !== turn || playing) return; setSong(g, adopt(g, songFrom(l.s))); playing = g; (g.played ||= new Set()).add(g.track_id); goNext(false); });
}
function goNext(byItself) { // Next, or a song that ended
  if (queue.length) return runQueue(!!byItself);
  if (goOnHeld(byItself)) return;
  if (fwd.length) return goForward(); // back in the queue: go on to the song you stepped back from
  if (story && storyNext()) return;
  if (ctx) return listNext(byItself);
  if (!byItself) misses = 0;
  if (isRym() && hasRym()) { const x = twins.get(playing.i) || rymClose(playing, 1)[0]; if (x) { const from = nowPage(); playRym(x.slug, null); return hopTo(rymAtPage(x.slug), from, byItself); } } // Only RYM: a song from before is followed by albums
  if (stay) return nextBy(true);
  if (!autoStep(byItself)) nextSong(byItself);
}
async function nextSong(isAuto) {
  const g = playing; if (!g) return shuffle();
  const t = ++turn, list = await loadSongs(g); if (t !== turn) return;
  let n = freshIn(g);
  if (n < 0 && Sp.status().linked) { // all heard: other songs by the same artists, from Spotify
    const asked = g.asked ||= new Set(), have = new Set(list.map(x => x.track_id));
    for (const a of [...new Set(list.map(x => x.artist))].filter(a => !asked.has(a)).slice(0, 3)) { asked.add(a); for (const s of await Sp.byArtist(a)) if (!have.has(s.track_id)) { have.add(s.track_id); list.push(s); } }
    if (t !== turn) return; n = freshIn(g);
  }
  if (n < 0) { await freeSongs(g); if (t !== turn) return; n = freshIn(g); } // then free releases tagged with the genre
  if (n < 0) {
    if (list.filter(s => canHear(s) && !s.want).length < 2) return toast(`Only one song is listed for ${g.genre}.`);
    g.played = new Set(); n = freshIn(g);
    if (n >= 0) toast(`That's all ${list.length} songs listed for ${g.genre}. Starting over.`);
  }
  for (let tries = 0, w = freshWant(g); wantFirst(g, w, n) && tries < 4; tries++, w = freshWant(g)) { // a key artist whose song isn't known yet
    const k = await fillRow(g, g.songs[w]); if (t !== turn) return;
    n = k >= 0 && canHear(g.songs[k]) ? k : freshIn(g);
    if (k === -2) break; // the search can't be reached: go on with what is known
  }
  if (n < 0) return;
  if (!isAuto) misses = 0;
  playSong(g, n);
}
function freshWant(g) { const list = g.songs || []; for (let k = 1; k < list.length; k++) { const n = ((g.at || 0) + k) % list.length; if (list[n].want) return n; } return -1; }
async function freeSongs(g) {
  g.used ||= new Set(); let added = 0;
  try {
    const { list } = await Archive.releases(g.genre);
    for (const r of list.filter(r => !g.used.has(r.id)).slice(0, 4)) {
      g.used.add(r.id);
      const tr = (await Archive.tracks(r)).filter(x => !g.songs.some(o => o.track_id === x.track_id)); if (!tr.length) continue;
      g.songs.push({ ...tr[Math.floor(Math.random() * tr.length)], via: "free release" }); if (++added === 3) break;
    }
  } catch {}
  return added;
}
async function playRelease(g, r) {
  const t = ++turn; let tr;
  try { [tr] = await Promise.all([Archive.tracks(r), loadSongs(g)]); } catch { return toast("Couldn't reach the Internet Archive."); }
  if (t !== turn) return;
  if (!tr.length) return toast("That release has nothing that plays here.");
  (g.used ||= new Set()).add(r.id);
  for (const x of tr) { x.via = "free release"; if (!g.songs.some(o => o.track_id === x.track_id)) g.songs.push(x); }
  ctx = null; playSong(g, g.songs.findIndex(o => o.track_id === tr[0].track_id)); renderPage();
}
let aheadFor = "";
function lookAhead() { // while a song plays: a key artist's song that Keep playing will look up next is searched now, so it starts at once
  const g = playing; if (!g || !g.songs || aheadFor === g.track_id) return; aheadFor = g.track_id;
  setTimeout(() => {
    if (playing !== g || !keep || stay || story || ctx) return;
    const w = freshWant(g), n = freshIn(g);
    if (wantFirst(g, w, n)) return void artistSongs(g, g.songs[w].artist).catch(() => {}); // kept by artistSongs for when it is needed
    const x = n >= 0 && g.songs[n]; // a song that will play from YouTube: its video looked up now, not when it is due
    if (x && !x.yt && !x.full && !wholeRelease(x) && !(SPP.on() && spId(x.track_id)) && YTP.ready() && (seen || NATIVE)) YTP.prefind(x);
  }, 2500);
}
function began() { // a song is really playing
  lookAhead(); misses = 0;
  if (playing !== ranIn) { ranIn = playing; ran = 0; lastId = ""; }
  if (playing && playing.track_id !== lastId) { lastId = playing.track_id; ran++; }
  if (playing && !heard.has(playing.slug)) { heard.add(playing.slug); saveHeard(); }
}
// ---- artists: one artist's songs, from the genre's list, Spotify and Apple's search
const APPLE_KIND = { "Pop": "pop", "Rock": "rock|alternative|metal|blues", "Indie & Alternative": "alternative|indie|rock|pop|electronic", "Metal": "metal|rock", "Punk & Hardcore": "punk|rock|alternative|metal",
  "Hip hop & Rap": "hip.hop|rap", "Electronic & Dance": "electronic|dance|house|techno|trance|drum|dubstep", "Ambient & Experimental": "electronic|ambient|avant|new age|experimental|classical",
  "R&B, Soul & Funk": "r&b|soul|funk|disco", "Jazz": "jazz", "Blues": "blues", "Country & Americana": "country|americana|bluegrass|folk", "Folk & Singer-songwriter": "folk|singer|songwriter|country|world",
  "Classical & Orchestral": "classical|opera|soundtrack", "Latin & Caribbean": "latin|salsa|tropical|reggaeton|urbano|mexic|brazil|mpb|samba|sertanejo|forr|axé|bachata|merengue|cumbia",
  "Reggae & Dub": "reggae|dancehall|dub", "Afrobeat & African": "afro|african|world|highlife", "South Asian & Filmi": "bollywood|indian|tamil|telugu|punjabi|world|devotional",
  "Religious & Gospel": "christian|gospel|inspirational|devotional|religious", "Soundtrack, Stage & Spoken": "soundtrack|anime|vocal|spoken|comedy|musical", "Children's": "children" };
const appleKind = g => { const k = g && g.families.map(f => APPLE_KIND[f]).filter(Boolean).join("|"); return k ? new RegExp(k, "i") : null; };
const plain = t => Apple.norm(t.replace(/\s*(?:[([][^)\]]*remaster[^)\]]*[)\]]|-\s[^-]*remaster.*$)/i, "")) || t;
const artistOf = g => g.of || g.artist, sameSong = (a, b) => a.track_id === b.track_id || plain(a.track) === plain(b.track);
const byKey = artist => (Sp.status().linked ? "s" : "a") + Apple.norm(artist);
const afterIn = (list, at) => list.slice(at + 1).concat(list.slice(0, Math.max(0, at))).filter(canHear);
const spotifyFirst = list => SPP.on() ? [...list.filter(x => !x.url), ...list.filter(x => x.url)] : list;
function artistSongs(g, artist) { // a list that keeps its order: the genre's own songs by them, then what the searches find
  const key = byKey(artist), me = Apple.norm(artist); g.by ||= new Map();
  if (!g.by.has(key)) {
    const here = ({ track, artist, track_id, preview, url, page, via, spare, album, yt, full }) => ({ track, artist, track_id, preview: preview || "", url: url || "", page: page || "", via: via || "", spare: spare || "", album: album || "", yt: yt || "", full: full || "" });
    const p = (async () => {
      await loadSongs(g);
      const own = [g, ...(g.songs || [])].filter(x => !x.want && x.artist && (Apple.norm(x.artist) === me || Apple.norm(x.of || "") === me)).map(here);
      const known = own.find(x => !x.via && Apple.norm(x.artist) === me), picked = (g.songs || []).find(x => x.want && x.track && Apple.norm(x.artist) === me);
      const mine = await Sp.byArtist(artist); let more = [], bad = false;
      try { more = spotifyFirst(await Apple.songs(artist, known ? known.track : picked ? picked.track : "", appleKind(g))); } catch (e) { if (!mine.length && !own.length) throw e; bad = true; }
      let list = [];
      for (const x of [...own, ...mine, ...more]) {
        const o = list.find(o => sameSong(o, x));
        if (!o) list.push({ ...x, of: artist });
        else { o.album ||= x.album; o.spare ||= x.spare || (o.url ? "" : x.url); if (SPP.on() && o.url && !x.url) Object.assign(o, here(x), { spare: o.url }); }
      }
      if (bad) setTimeout(() => g.by.delete(key), 30000);
      if (picked && !own.length) { // the song picked for them in this genre goes first
        const h = plain(picked.track), i = list.findIndex(x => plain(x.track) === h), j = i < 0 ? list.findIndex(x => plain(x.track).startsWith(h)) : i;
        if (j > 0) list = [list[j], ...list.slice(0, j), ...list.slice(j + 1)];
      }
      return list;
    })();
    g.by.set(key, p); p.then(l => { p.list = l; }, () => g.by.delete(key));
  }
  return g.by.get(key);
}
async function fillRow(g, s) { // a key artist with no song known yet: find one; -1 when there is none, -2 when the search can't be reached
  let found; try { found = (await artistSongs(g, s.artist)).filter(x => canHear(x) && !g.songs.some(o => sameSong(o, x))).slice(0, 2); } catch { return -2; }
  const i = g.songs.indexOf(s); if (i < 0) return -1;
  g.songs.splice(i, 1, ...found.map(x => ({ key: true, ...x })));
  g.at = Math.max(0, g.songs.findIndex(o => o.track_id === g.track_id));
  if (!found.length) { (g.none ||= new Set()).add(s.artist); return -1; }
  return i;
}
function playBy(g, x, want) { // put with the artist's other songs in the genre's list, so Next carries on from there
  (g.byLast ||= new Map()).set(Apple.norm(x.of), x.track_id);
  let n = g.songs.findIndex(o => o.track_id === x.track_id);
  if (n >= 0) g.songs[n].of = x.of;
  else { const me = Apple.norm(x.of), mine = g.songs.map(o => !o.want && Apple.norm(artistOf(o)) === me).lastIndexOf(true); n = want ? g.songs.indexOf(want) : mine >= 0 ? mine + 1 : (g.at || 0) + 1; g.songs.splice(n, 0, x); }
  if (want) { const w = g.songs.indexOf(want); if (w >= 0) { g.songs.splice(w, 1); if (w < n) n--; } }
  ctx = null; playSong(g, n); renderPage();
}
async function playArtist(g, artist) { // each press plays their next song, round and round
  const t = ++turn, me = Apple.norm(artist); let list;
  try { await loadSongs(g); if (!(g.by && g.by.has(byKey(artist)))) toast(`Finding songs by ${artist}…`); list = await artistSongs(g, artist); }
  catch { if (t === turn) toast("Couldn't reach the song search. Try again in a moment."); return; }
  if (t !== turn) return;
  const want = list.length && g.songs.find(x => x.want && Apple.norm(x.artist) === me);
  if (!list.some(canHear)) { (g.none ||= new Set()).add(artist); renderPage(); return toast(`No playable song found for ${artist}.`); }
  const theirs = playing === g && Apple.norm(artistOf(g)) === me, last = g.byLast && g.byLast.get(me), at = list.findIndex(x => theirs ? sameSong(x, g) : x.track_id === last);
  const nx = !theirs && last == null ? list.find(canHear) : afterIn(list, at)[0] || list[at];
  misses = 0; playBy(g, nx, want);
}
const heardBy = new Set();
async function nextBy(isAuto) { // another song by the artist playing
  const g = playing; if (!g) return shuffle();
  const t = ++turn, artist = artistOf(g); let list;
  if (!(g.by && g.by.has(byKey(artist)))) toast(`Finding songs by ${artist}…`);
  try { list = await artistSongs(g, artist); } catch { if (t === turn) { if (isAuto) { setNext("genre"); return nextSong(true); } toast("Couldn't reach the song search. Try again in a moment."); } return; }
  if (t !== turn) return;
  heardBy.add(g.track_id);
  const order = afterIn(list, list.findIndex(x => sameSong(x, g)));
  if (isAuto) { const nx = order.find(x => !heardBy.has(x.track_id)); if (nx) return playBy(g, nx); if (stay) toast(`That's every song found by ${artist}. Back to ${g.genre}.`); setNext("genre"); return nextSong(true); }
  if (!order.length) return toast(`No other songs found by ${artist}.`);
  misses = 0; playBy(g, order[0]);
}
function setKeep(v) { keep = v; store.set("en-keep", v); GistSync.changed(); $("keep").checked = v; queueNext(); spRefill(true); if (soundsOn()) Sounds.requeue(); renderNow(); }
let story = null; // going down a genre's artists, one song each: { g, list: [artist], at }
function startStory(g, list) { held = null; story = { g, list, at: 0 }; ctx = null; playArtist(g, list[0]); renderPage(); }
function storyNext() {
  if (!story || playing !== story.g) { story = null; return false; }
  if (++story.at >= story.list.length) { const g = story.g; story = null; toast(`That was every artist listed for ${g.genre}.`); renderPage(); return false; }
  playArtist(story.g, story.list[story.at]); renderPage(); return true;
}

// ---- starting points: a genre, shuffle, a list of saved songs
function startGenre(g) { // a genre from the start: its artist when an artist is picked, else its own song
  letHeldGo(); ctx = null; story = null;
  if (S.artist && S.artist.set.has(g.i)) return playArtist(g, S.artist.n);
  if (playing !== g) { if (playing) remember(); playing = g; misses = 0; const t = ++turn; loadSongs(g).then(list => { if (playing !== g || t !== turn) return; const n = list.findIndex(s => s.track_id === g.track_id); setSong(g, Math.max(0, n)); start(g); renderNow(); }); renderNow(); return; }
  play(g);
}
// ---- RYM's genres among Every Noise's (data/rym-index.js), as on the website: a genre both have is one genre with one
// page; the ones only RYM has sit by the genre most like them (rings on the map) and have a page with albums
const hasRym = () => !!(window.RYMMode && window.RYM_PACK);
const twins = new Map(), rymAt = new Map(); let extraAll = [], rymIx = null, rymTests = {}, pools = {}; // twins: genre -> RYM's; extraAll: those only RYM has
const rymIndex = () => !hasRym() ? Promise.reject(new Error("RYM is not installed in this build.")) : rymIx ||= RYMMode.load().then(list => {
  rymAt.clear(); twins.clear(); extraAll = []; rymTests = {};
  for (const x of list) { const o = rymPlace(x); if (o && o.how === "same" && (!twins.has(o.g.i) || twins.get(o.g.i).n < x.n)) twins.set(o.g.i, x); }
  for (const x of list) { const o = rymAt.get(x.slug); if (o && !(o.how === "same" && twins.get(o.g.i) === x)) { if (o.how === "same") o.how = "hand"; extraAll.push(o); } }
  const by = new Map(); for (const o of extraAll) (by.get(o.g.i) || by.set(o.g.i, []).get(o.g.i)).push(o); // several by one genre: a spiral out from it
  for (const group of by.values()) group.sort((a, b) => b.r.n - a.r.n).forEach((o, j) => { const a = (j + 1) * 2.39996, d = 9 * Math.sqrt(j + 1); o.dx = Math.cos(a) * d; o.dy = Math.sin(a) * d; });
  if (window.RYMMode) dispatchEvent(new Event("en-synced")); // a genre kept on both is one heart
  mapMade = ""; drawMap(); if (view === "library") renderLibrary(); if (pageStack.length) renderPage();
  return list;
}, e => { rymIx = null; throw new Error(e && e.message === "No RYM pack" ? "RYM is not installed in this build." : "RYM's genres didn't load."); });
function rymPlace(x) { // where a RYM genre belongs: by the Every Noise genre the index names; a new kind, by what it is a kind of
  if (rymAt.has(x.slug)) return rymAt.get(x.slug);
  const up = !x.en && x.parent && RYMMode.all().find(y => y.slug === x.parent), p = up && rymPlace(up), g = x.en ? bySlug.get(x.en) : p && p.g;
  const o = g ? { r: x, g, how: x.how || "hand", dx: 0, dy: 0 } : null; rymAt.set(x.slug, o); return o;
}
const rymOf = slug => (rymAt.get(slug) || {}).r || (window.RYMMode && RYMMode.all().find(x => x.slug === slug)) || null;
const rymColor = slug => { const o = rymAt.get(slug); return o ? o.g.color : "#46617a"; };
const rymBy = g => extraAll.filter(o => o.g === g).map(o => o.r);
function rymClose(g, n, not) { // RYM's genres closest to one of Every Noise's: those placed by it, then those of the genres that sound like it
  const out = new Set();
  for (const o of [g, ...similar(g, 24)]) { if (twins.has(o.i)) out.add(twins.get(o.i)); for (const x of rymBy(o)) out.add(x); if (out.size > n) break; }
  out.delete(not); return [...out].slice(0, n);
}
// Every Noise's genres in Weird, World or Underground, as their Explore lists are set (without the search)
const FLTS = [["all", "All"], ["weird", "Weird"], ["underground", "Underground"], ["world", "World"]];
function enPool(flt) {
  if (flt === "all") return G;
  if (pools[flt]) return pools[flt];
  const was = { mode: S.mode, q: S.q, results, match: match.slice(), count: S.count, eligible, funnel };
  S.mode = flt; S.q = "";
  try { if (flt === "weird") applyWeird(); else if (flt === "world") applyWorld(); else applyUnder(); pools[flt] = results; }
  finally { S.mode = was.mode; S.q = was.q; results = was.results; match.set(was.match); S.count = was.count; if (was.mode !== flt) { eligible = was.eligible; funnel = was.funnel; } }
  return pools[flt];
}
// a RYM genre is Weird or Underground when Every Noise's genre it goes with is; World also by its name (a place or a
// tradition in it), and Underground also when its name says so
function rymTest(flt) {
  if (flt === "all") return null;
  if (rymTests[flt]) return rymTests[flt];
  const set = new Set(enPool(flt)), byName = new Set(), all = RYMMode.all();
  if (flt === "world") GW.compute(all.map(g => ({ genre: g.name, slug: g.slug, regions: [], families: [] })), () => ({}), () => false, () => false).forEach((w, i) => { if (w) byName.add(all[i].slug); });
  if (flt === "underground") for (const g of all) { const t = g.name.toLowerCase(); if (UG.SIGNS.some(x => x.re && x.re.test(t))) byName.add(g.slug); }
  return rymTests[flt] = g => byName.has(g.slug) || set.has(RYMMode.enOf(g));
}

// ---------- What plays next: one choice for the whole app. It is what the card on the Now screen says, what follows by
// itself when a song or an album ends, and what Next goes to. First what you queued, then the way chosen here.
const NEXT = {
  genre: { icon: "map", name: g => `Stay in ${g || "the genre"}`, say: () => "More from this genre", how: g => `Staying in ${g || "the genre"}` },
  artist: { icon: "person", name: (g, a) => `More by ${a || "this artist"}`, say: () => "Their songs and albums, one after another", how: (g, a) => `More by ${a || "this artist"}` },
  place: { icon: "pin", name: () => `Stay in ${nextPlace}`, say: () => "Genres that began there", how: () => `Staying in ${nextPlace}`, moved: n => `Also from ${nextPlace}: ${n}` },
  similar: { icon: "axes", name: () => "Drift to similar genres", say: () => "The closest sound you haven't heard", how: () => "Drifting to similar genres", moved: n => `Drifting on: ${n}` },
  weird: { icon: "star", name: () => "Go weirder", say: () => "Further from the mainstream each time", how: () => "Getting weirder", moved: n => `Getting weirder: ${n}` },
  deep: { icon: "dig", name: () => "Go deeper", say: () => "Less-heard genres each time", how: () => "Going deeper", moved: n => `Going deeper: ${n}` },
  travel: { icon: "globe", name: () => "Travel", say: () => "A new country each time", how: () => "Travelling on", moved: n => `Travelling on: ${n}` },
  any: { icon: "dice", name: () => "Surprise me", say: () => isExplore() || isRym() ? "Anything from anywhere" : "Anything from the genres shown", how: () => "Surprising you" },
};
const LENS_NEXT = { weird: "weird", underground: "deep", world: "travel" };
let nextKind = store.get("en-next", ""), nextPlace = "", nextLens = "", nextPick = null;
if (!NEXT[nextKind] || nextKind === "place") { // before 3.0: "Shuffle picks from" Weird, Underground or World moved on by itself
  const was = store.get("en-pf", null); nextKind = was && was.src === "spotify" && store.get("en-auto", true) && LENS_NEXT[was.flt] || "genre";
}
stay = nextKind === "artist";
const went = new Set(); // the genres a drift has been through
function setNext(k, o = {}) { // o.place: for "place"; o.lens: chosen by a lens of Show, and undone when it goes
  if (k !== nextKind || o.place) { went.clear(); nextPick = null; ran = Math.min(ran, 1); }
  nextKind = k; nextPlace = o.place || ""; nextLens = o.lens ? k : ""; stay = k === "artist"; if (stay) heardBy.clear();
  if (!o.lens) { ctx = null; story = null; held = null; if (k !== "place") { store.set("en-next", k); GistSync.changed(); } }
  if (!keep && !o.lens) setKeep(true);
  queueNext(); spRefill(true); renderNow(); refill();
}
function lensNext(m) { // a lens sets the way on that goes with it, unless you chose one yourself
  if (LENS_NEXT[m]) { if (nextKind === "genre" || nextLens) setNext(LENS_NEXT[m], { lens: true }); } else if (nextLens) { setNext("genre", { lens: true }); nextLens = ""; }
}
const stepsNow = () => nextKind !== "genre" && nextKind !== "artist", stepAfter = () => nextKind === "any" ? 1 : autoN;
const playedHere = g => (ranIn === g ? ran : 0) + (g.track_id !== lastId || ranIn !== g ? 1 : 0); // songs of this genre so far, with the one playing
const playsAlbums = g => { const x = twins.get(g.i); return !!x && x._play > 0; };
function nextGenre(g) { // the genre the way chosen goes to from g; the same answer until something moves
  const only = isRym() || rymOn(), key = [nextKind, nextPlace, g.slug, S.mode, only, went.size, results.length].join("|"); if (nextPick && nextPick.key === key) return nextPick.g;
  const ok = o => o !== g && !(only && !playsAlbums(o)), fresh = l => l.filter(o => ok(o) && !went.has(o.slug) && !heard.has(o.slug)), left = l => l.filter(o => ok(o) && !went.has(o.slug));
  const near = l => l.length ? similarIn(g, l) : null, one = l => l[Math.floor(Math.random() * l.length)] || null;
  let pool, n = null;
  if (nextKind === "any") { pool = isRym() || !results.length ? G : results; const f = fresh(pool); n = one(f.length ? f : left(pool)); }
  else if (nextKind === "place") { pool = bornIn(nextPlace).sort((a, b) => a.rank - b.rank); n = left(pool)[0]; }
  else if (nextKind === "similar") { pool = isExplore() || isRym() ? G : results; n = near(fresh(pool)); }
  else if (nextKind === "deep") { pool = isUnder() ? results : enPool("underground"); n = near(fresh(pool).filter(o => o.rank > g.rank + 150)); }
  else if (nextKind === "travel") { ensureWorld(); pool = isWorld() ? results : enPool("world"); const from = new Set(g.places || []); n = near(fresh(pool).filter(o => !(o.places || []).some(p => from.has(p)))); }
  else { if (isWeird()) { pool = results; n = weirder(g); if (n && !ok(n)) n = null; } if (!n) { pool = isWeird() ? results : enPool("weird"); const at = pool.indexOf(g); n = near(fresh(at > 0 ? pool.slice(0, at) : at === 0 ? [] : pool)); } }
  if (!n) n = one(left(pool).length ? left(pool) : pool.filter(ok)); // as far as it goes: from the start again
  nextPick = { key, g: n }; return n;
}
const wentTo = (g, n) => { went.add(g.slug); if (nextKind !== "any" && n && NEXT[nextKind].moved) toast(NEXT[nextKind].moved(n.genre)); };
function autoStep(byItself) {
  const g = playing; if (!stepsNow() || !g || playedHere(g) < stepAfter()) return false;
  const n = nextGenre(g); if (!n) return false;
  wentTo(g, n); startGenre(n); hopTo(genreAt(n), genreAt(g), byItself); return true;
}
// ---- into another genre (the dice, What plays next moving on, a queued genre): its page shows, over the page of the genre
// it left, so Back goes there. When a song ends by itself, what you are in the middle of stays: a sheet, a search, the
// Library, Settings or Sounds
const genreAt = g => ({ k: "genre", g }), rymAtPage = slug => { const o = rymAt.get(slug); return o && twins.get(o.g.i) === o.r ? { k: "genre", g: o.g, tab: "albums" } : { k: "rym", slug, tab: "albums" }; };
const nowPage = () => soundsOn() || outside ? null : rymOn() ? rymAtPage(RYMMode.now().slug) : playing ? genreAt(playing) : null; // the page of the genre that plays
const inTheMiddle = () => !$("sheet").hidden || !pageNow() && (view === "library" || view === "more" || view === "explore" && (world !== "music" || !$("hits").hidden || document.activeElement === $("q")));
function hopTo(to, from, byItself) {
  if (byItself && inTheMiddle() || sameAs(pageNow(), to)) return;
  if (from && !sameAs(from, to) && !sameAs(from, pageNow())) pageStack.push(from);
  openPage(to); if (pageStack.length > 12) pageStack.splice(0, pageStack.length - 12); // hours of it don't pile up
}
function followPage(to, was) { // Back and forward through what you heard: the page goes along when it showed the genre that played
  if (!was || !sameAs(pageNow(), was) || sameAs(to, was)) return;
  sameAs(pageStack[pageStack.length - 2], to) ? closePage() : openPage(to);
}
// ---- the queue: what you asked to hear next, before anything else
let queue = [];
const anyOn = () => !!outside || !!playing || rymOn() || soundsOn();
function addQueue(x) { // { title, sub, run, page }: page, of a genre, shows when its turn comes
  queue.push(x);
  if (!anyOn()) return runQueue();
  toast(queue.length === 1 ? `“${x.title}” plays next` : `“${x.title}” is number ${queue.length} in the queue`); queued();
}
let held = null; // the list (or one song by each artist) that what you queued came in between: it goes on once the queue is empty
function runQueue(byItself = true) {
  const x = queue.shift(), from = nowPage(); if (!x) return false;
  if (ctx || story) held = { ctx, story };
  ctx = null; story = null; anew(x.run); if (x.page) hopTo(x.page, from, byItself); queued(); return true;
}
function goOnHeld(byItself) { // the queue is empty: back to the list it came in between. false when there was none
  const h = held; held = null; if (!h) return false;
  if (h.ctx) { ctx = h.ctx; listNext(byItself); return true; }
  const { g, list } = h.story, at = h.story.at + 1; if (at >= list.length) return false;
  story = { g, list, at }; playArtist(g, list[at]); renderPage(); return true;
}
const letHeldGo = () => { if (!asNew) held = null; }; // something else was chosen: the list isn't gone back to
function queued() { queueNext(); if (soundsOn()) Sounds.requeue(); spRefill(true); renderNow(); refill(); } // the player lets go of the song it was handed
function rymNext(g, a, on) { // an album ended, or Next was pressed. true: this is what follows; false: the genre's next album
  if (queue.length) return runQueue(on !== undefined);
  if (on === false) return false; // Stop after this one
  if (goOnHeld(false)) return true;
  if (nextKind === "genre") return false;
  if (nextKind === "artist") {
    if (!IX) { loadIndex().catch(() => {}); return false; }
    const all = byThem(fold(a.artist || "")).filter(x => x.play), n = all[(all.findIndex(x => x.f === fold(a.album || "")) + 1) % (all.length || 1)];
    if (!n || fold(a.album || "") === n.f) return false;
    playRym(n.at[0].g.slug, albumKey(n.at[0].g.slug, n)); return true;
  }
  const o = rymAt.get(g.slug), n = o && nextGenre(o.g); if (!n || !playsAlbums(n)) return false;
  wentTo(o.g, n); playRym(twins.get(n.i).slug, null); hopTo(rymAtPage(twins.get(n.i).slug), rymAtPage(g.slug), on !== undefined); return true;
}
function comingUp(n) { // -> [{ title, sub, run }] what follows the queue, as far as it is known
  if (held && !soundsOn()) { // the list the queue came in between
    const { ctx: c, story: y } = held, l = c || y;
    return l.list.slice(l.at + 1, l.at + 1 + n).map((s, i) => c ? { title: s.t, sub: s.a, run: () => { held = null; playList(c.name, c.list, c.at + 1 + i); } } : { title: "A song by " + s, sub: "", run: () => { held = null; story = { ...y, at: y.at + 1 + i }; playArtist(y.g, s); } });
  }
  if (soundsOn()) { const s = Sounds.now(); return s && s.next ? [{ title: s.next, sub: "", run: () => Sounds.next() }] : []; }
  if (rymOn()) {
    const x = RYMMode.now(); if (nextKind === "artist") return [];
    if (stepsNow()) { const o = rymAt.get(x.slug), m = o && nextGenre(o.g); return m && playsAlbums(m) ? [{ title: "Albums from " + m.genre, sub: "", run: () => rymNext({ slug: x.slug }, x) }] : []; }
    return RYMMode.ahead(n).map(a => ({ title: a.album, sub: a.artist, run: () => playRym(x.slug, a.key) }));
  }
  const g = playing, out = []; if (!g) return out;
  if (ctx) return ctx.list.slice(ctx.at + 1, ctx.at + 1 + n).map((s, i) => { const c = ctx; return { title: s.t, sub: s.a, run: () => playList(c.name, c.list, c.at + 1 + i) }; });
  if (story && story.g === g) return story.list.slice(story.at + 1, story.at + 1 + n).map((a, i) => ({ title: "A song by " + a, sub: "", run: () => { story.at += i; storyNext(); } }));
  if (stay) { const l = g.by && g.by.get(byKey(artistOf(g))), list = l && l.list; if (list) for (const x of afterIn(list, list.findIndex(x => sameSong(x, g)))) { if (out.length === n) break; if (!heardBy.has(x.track_id)) out.push({ title: x.track, sub: x.artist, run: () => playBy(g, x) }); } return out; }
  const left = stepsNow() ? Math.max(0, stepAfter() - playedHere(g)) : n, list = g.songs || [], at = g.at || 0;
  let rest = [...list.slice(at + 1), ...list.slice(0, at)].filter(x => (x.want || canHear(x)) && !(g.played && g.played.has(x.track_id)));
  if (viaSpotify()) rest = [...rest.filter(onSpotify), ...rest.filter(x => !onSpotify(x))]; // as freshIn goes
  for (const x of rest.slice(0, Math.min(n, left))) out.push({ title: x.track || "A song by " + x.artist, sub: x.artist, run: () => x.want ? playArtist(g, x.artist) : playSong(g, list.indexOf(x)) });
  if (stepsNow() && out.length < n) { const m = nextGenre(g); if (m) out.push({ title: m.genre, sub: "Genre", run: () => { wentTo(g, m); startGenre(m); hopTo(genreAt(m), genreAt(g)); } }); }
  return out;
}
const nowBy = () => { const x = rymOn() && RYMMode.now(); return x ? [x.genre, x.artist] : playing ? [playing.genre, artistOf(playing)] : ["", ""]; };
function nextSay() { // the card: [what is next, how]
  if (!anyOn()) return ["", NEXT[nextKind].how("", "")];
  let first = null; try { first = queue[0] || (keep && (fwd.length && !rymOn() && !soundsOn() ? { title: "the song you stepped back from" } : comingUp(1)[0])); } catch {}
  const how = queue.length ? `${queue.length} in the queue` : !keep ? "Stopping after this" : soundsOn() ? "Sounds from here" : ctx ? "Playing " + ctx.name.toLowerCase() : story ? "One song by each artist" : NEXT[nextKind].how(...nowBy());
  return [first ? first.title + (first.sub && first.sub !== "Genre" ? ", " + first.sub : "") : !keep ? "nothing" : stay ? "more by them" : "more like this", how];
}
// ---- the sleep timer: everything pauses at a time you set
let sleepAt = 0, sleepT = 0;
const clock = t => new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
function setSleep(min) { sleepAt = min ? Date.now() + min * 60000 : 0; sleepMin = min; clearInterval(sleepT); if (min) sleepT = setInterval(sleepLook, 1000); toast(min ? `Pausing at ${clock(sleepAt)}` : "The sleep timer is off"); renderNow(); refill(); }
let sleepMin = 0;
function sleepLook() { // by the clock, so a phone that dozed still stops on time
  if (!sleepAt || Date.now() < sleepAt) return;
  sleepAt = 0; sleepMin = 0; clearInterval(sleepT);
  if (soundsOn()) { if (Sounds.now().playing) Sounds.toggle(); }
  else if (outside) { if (outside.on) outsideToggle(); }
  else if (rymOn()) { if (RYMMode.now().playing) RYMMode.toggle(); }
  else if (playing && !isPaused()) pauseAll();
  toast("The sleep timer paused it"); renderNow(); refill();
}
function nextSheet() {
  if (stay && playing && !rymOn()) artistSongs(playing, artistOf(playing)).then(refill, () => {});
  sheet("What plays next", body => {
    const by = nowBy(), one = (k, icon, t, say, on, fn) => opt(icon, t, say, fn, on), kinds = Object.keys(NEXT).filter(k => k !== "place" || nextPlace), lined = !!ctx || !!story;
    if (queue.length) {
      body.append(el("div", { className: "foot" }, el("h3", { textContent: "In the queue" }), btn("link", "Empty it", () => { queue = []; queued(); })), el("ul", { className: "list qList" }, ...queue.map((x, i) => {
        const main = el("button", { className: "main" }, el("span", {}, el("b", { textContent: x.title }), x.sub ? el("small", { textContent: x.sub }) : null)); main.onclick = () => { queue.splice(i, 1); if (ctx || story) held = { ctx, story }; ctx = null; story = null; anew(x.run); queued(); };
        const act = (icon, label, fn) => { const b = el("button", { className: "tog", ariaLabel: `${label}: ${x.title}` }, ic(icon)); b.onclick = fn; return b; };
        return el("li", {}, main, i ? act("up", "Sooner", () => { queue.splice(i - 1, 0, queue.splice(i, 1)[0]); queued(); }) : null, act("x", "Take it out", () => { queue.splice(i, 1); queued(); }));
      })));
    }
    body.append(el("div", { className: "card" }, ...(lined && keep ? [one("list", "list", ctx ? "Down " + ctx.name.toLowerCase() : "One song by each artist", "In the order it is shown", true, () => {})] : []),
      ...kinds.map(k => one(k, NEXT[k].icon, NEXT[k].name(...by), NEXT[k].say(), keep && !lined && nextKind === k, () => setNext(k, { place: k === "place" ? nextPlace : "" }))),
      one("off", "no", "Stop after this one", "Nothing follows by itself", !keep, () => { setKeep(!keep); refill(); })));
    if (keep && stepsNow() && nextKind !== "any" && !lined && !rymOn()) body.append(el("div", { className: "three" }, el("span", { textContent: "Move on after this many songs" }), seg([[1, "1"], [2, "2"], [3, "3"], [5, "5"], [10, "10"]], autoN, v => { autoN = v; store.set("en-auto-n", v); GistSync.changed(); queueNext(); spRefill(true); renderNow(); refill(); })));
    body.append(el("div", { className: "three" }, el("span", { textContent: sleepAt ? `Sleep timer: pausing at ${clock(sleepAt)}` : "Sleep timer, in minutes" }), seg([[0, "Off"], [15, "15"], [30, "30"], [60, "60"], [90, "90"]], sleepMin, setSleep)));
    const next = keep ? comingUp(4) : [];
    if (next.length) body.append(el("h3", { textContent: queue.length ? "Then" : "Coming up" }), el("ul", { className: "list qList" }, ...next.map(x => { const main = el("button", { className: "main" }, el("span", {}, el("b", { textContent: x.title }), x.sub ? el("small", { textContent: x.sub }) : null)); main.onclick = () => { x.run(); renderNow(); setTimeout(refill, 300); }; return el("li", {}, main); })));
  }, true);
}

// ---- at random: from the genres Explore shows (all of them, or the lens or filters it is set to)
const pickFresh = (pool, isNow, seenIt) => { let fresh = pool.filter(x => !isNow(x) && !seenIt(x)); if (!fresh.length) fresh = pool.length > 1 ? pool.filter(x => !isNow(x)) : pool; return fresh[Math.floor(Math.random() * fresh.length)]; };
const rymHeard = new Set(); let rymLive = false, rymBack = []; // rymLive: a RYM album has the Now screen
async function shuffle() {
  const from = nowPage();
  if (isRym() && hasRym()) {
    try { await rymIndex(); } catch (e) { return toast(e.message); }
    const pool = (RYMMode.list().length ? RYMMode.list() : RYMMode.all()).filter(g => g._play > 0); if (!pool.length) return toast("Nothing in the list plays here.");
    const x = pickFresh(pool, g => rymOn() && RYMMode.now().slug === g.slug, g => rymHeard.has(g.slug)); playRym(x.slug, null); return hopTo(rymAtPage(x.slug), from);
  }
  playEnGenre(pickFresh(results.length ? results : G, g => g === playing && !rymOn(), g => !isExplore() && heard.has(g.slug)), from);
}
function playEnGenre(g, from) {
  if (!g) return;
  const t = turn; letHeldGo(); ctx = null; story = null;
  loadSongs(g).then(list => { if (t !== turn) return; const n = Math.max(0, list.findIndex(s => !s.want && canHear(s))); /* from the top of its list: a checked key artist's song first */ if (playing) remember(); playing = g; misses = 0; setSong(g, n); start(g); renderNow(); hopTo(genreAt(g), from); });
}
// a RYM genre's top album (or the album kept), on the Now screen whatever tab shows: in the Spotify app, or YouTube's video
function playRym(slug, key, goingBack, join) { // join: Spotify plays it already
  if (!hasRym()) return toast("RYM is not installed in this build.");
  letHeldGo(); ctx = null; story = null; const was = rymLive && RYMMode.now(); if (was && !goingBack) { rymBack.push({ slug: was.slug, key: RYMMode.favKey() }); if (rymBack.length > 100) rymBack.shift(); }
  const heard = outside && outside.on && !join; turn++; quitSounds(); if (outside && SPP.on()) leaveOutside(false); quietMusic(); rymLive = true; rymHeard.add(slug); store.set("en-last-rym", { slug, key }); store.set("en-last-src", "rym");
  return RYMMode.playOn(slug, key, join).then(r => {
    if (heard && !(r && RYMMode.now() && RYMMode.now().type === "spotify")) quietSp(); // the album plays elsewhere: what was on in Spotify stops
    if (!r) { toast("Nothing of it plays here."); rymLive = false; }
    else store.set("en-last-rym", { slug, key, name: r.g.name, album: r.a.album || "", artist: r.a.artist || "", sp: RYMMode.spotifyId() });
    spSong = null; spTries = 0; spSongCheck(2500); renderNow();
  }, e => { rymLive = false; toast(e.message || "RYM didn't load."); renderNow(); });
}
const rymOn = () => rymLive && !!window.RYMMode && RYMMode.onNow() && !!RYMMode.now();
// RYM album on the Now screen: Next and Back step through its songs, the round button to the genre's next album
let spTries = 0, spSong = null, spSongAt = 0, spAlb = null; // the song the Spotify app plays of a RYM album, as Spotify last said; spAlb: the last one seen to be of the album
const spAlbum = () => { const r = rymOn() && RYMMode.now(); return !!(r && r.type === "spotify" && NATIVE && Sp.status().linked); };
const spWait = x => !x || !x.on ? (seen ? 8000 : 30000) : Math.max(400, Math.min(seen ? 5000 : 20000, (x.dur - x.pos) * 1000 + 400)); // when to look again: just after a song ends, if that is sooner
const ranOut = x => { const left = x && x.on ? x.dur - x.pos - (Date.now() - x.at) / 1000 : 99; return left < 3 && left > -45; }; // the song seen last ended just now
const ofAlbum = x => { const id = RYMMode.spotifyId(), name = fold(RYMMode.now().album || ""); return x.from === "spotify:album:" + id || x.albumId === id || !!name && fold(x.album) === name; };
function spSongCheck(wait) { // follows the album in Spotify: its songs, a pause made there, and its end
  if (!spAlbum()) { spSong = spAlb = null; return; }
  const t = ++spSongAt; setTimeout(async () => {
    if (t !== spSongAt || !spAlbum()) return;
    let x; try { x = await Sp.remote.now(); } catch { return void (t === spSongAt && spSongCheck(Sp.remote.going() ? 1500 : 10000)); }
    if (t !== spSongAt || !spAlbum()) return;
    if (spAlb && Sp.remote.going() && !(x && x.on)) return spSongCheck(1000); // Play was pressed, and Spotify is still opening
    const mine = x && ofAlbum(x);
    if (mine) {
      if (!x.on && x.pos < 1 && ranOut(spAlb)) return RYMMode.spotifyOver(); // its last song ended, and Spotify stopped
      spSong = spAlb = x; RYMMode.spotifyIs(x.on);
    } else if (!spAlb) { if (++spTries === 25) RYMMode.spotifyIs(false); renderNow(); return spSongCheck(spTries < 25 ? 2000 : 10000); } // it hasn't started yet; after a while the screen stops saying it plays
    else if (ranOut(spAlb)) return RYMMode.spotifyOver(); // the album ended, and Spotify went on with a pick of its own
    else if (x && x.on && x.here) return goOutside(x);
    else if (!x || !x.on) { spAlb = stoppedAt(spAlb); RYMMode.spotifyIs(false); }
    renderNow(); spSongCheck(spWait(x));
  }, wait || 0);
}
// ---- Spotify plays something this app didn't start (chosen there, or its own radio after a song): shown as what it is
let outside = null, outAt = 0;
const soundGone = x => { if (x && x.on && soundsOn() && !Sounds.now().playing) Sounds.quit(); }; // a paused sound gives the screen to what Spotify plays
function goOutside(x) { soundGone(x); spSongAt++; outside = x; spSong = spAlb = null; if (window.RYMMode && rymOn()) RYMMode.spotifyIs(false); renderNow(); outsideCheck(spWait(x)); }
function leaveOutside(quiet) { const was = outside; outside = null; outAt++; if (quiet && was && was.on) quietSp(); } // quiet: something plays outside Spotify now
function lookIn() { // Spotify had let go of the song here: what does it play now?
  Sp.remote.now().then(async x => { const free = () => playing && full && eng === SPP && !SPP.current() && !outside; if (free() && await ownAgain(x)) return; if (free() && x && x.on && x.here) goOutside(x); else renderNow(); }, () => renderNow());
}
const songName = s => fold(s || "").replace(/\s*[-([][^-)\]]*\b(remaster(ed)?|mono|stereo|album version|single version|deluxe|feat\.?|with)\b.*$/, "").replace(/[^\p{L}\p{N}]+/gu, "") || fold(s || "");
const sameSpSong = (s, x, how) => (how === "artist" || (how === "near" ? Find.alike : Object.is)(songName(s.track), songName(x.title))) && fold(x.artist).split(", ").some(a => a && fold(s.artist || "").includes(a)); // near: a letter or two apart, as "Anemone" is "Anenome" there
const mySong = (list, x) => { // the id here of the song Spotify plays: it can go by another one there
  list = (list || []).filter(s => !s.want && spId(s.track_id));
  const s = list.find(s => s.track_id === x.id) || x.alt && list.find(s => s.track_id === x.alt) || list.find(s => sameSpSong(s, x)) || list.find(s => sameSpSong(s, x, "near")); return s ? s.track_id : "";
};
Sp.sameSong = (id, x, how) => { const s = playing && (playing.track_id === id ? playing : (playing.songs || []).find(s => s.track_id === id)) || ctx && ctx.list.map(songFrom).find(s => s.track_id === id); return !!s && sameSpSong(s, x, how); };
async function ownAgain(x) { // Spotify is on a song of the genre playing here: followed as before
  if (!x || !x.on || rymOn() || !playing || !mySong(playing.songs, x)) return false;
  const t = turn, list = playing.songs, id = await SPP.join(s => mySong(list, s)); if (!id || t !== turn) return false;
  outside = null; outAt++; full = true; eng = SPP; spTake(id); return true;
}
// Every time the app is opened, and while it stays on screen with nothing playing in it: is Spotify playing something?
// So the screen is right whatever was missed, also when the phone had closed the app or its network wasn't back yet
let glanceT = 0, quietFor = -1;
function glance(wait) {
  clearTimeout(glanceT); glanceT = setTimeout(async () => {
    if (!seen || document.hidden) return; // visibility() starts it again
    let ok = true;
    if (!anyOn()) ok = await pickUp();
    else if (SPP.on() && !outside && !spAlbum() && (soundsOn() || rymOn() || !(full && eng === SPP && SPP.current())) && !nowIs().on) { // something of the app's own is paused, not just starting
      const t = turn; if (quietFor === t) ok = await overPaused(t); else ok = false; quietFor = t;
    } else quietFor = -1;
    if (SPP.on()) glance(ok ? 8000 : 2000);
  }, wait);
}
async function overPaused(t) {
  let x; try { x = await Sp.remote.now(); } catch { return false; }
  const free = () => t === turn && !outside && !nowIs().on; if (!x || !x.on || !x.here || !free()) return true;
  if (!soundsOn()) { try { if (await ownAgain(x)) return true; } catch {} if (!free()) return true; }
  goOutside(x); return true;
}
function outsideCheck(wait) {
  const t = ++outAt; setTimeout(async () => {
    if (t !== outAt || !outside) return;
    let x; try { x = await Sp.remote.now(); } catch { return void (t === outAt && outsideCheck(Sp.remote.going() ? 1500 : 10000)); }
    if (t !== outAt || !outside) return;
    if (outside.on && Sp.remote.going() && !(x && x.on)) return outsideCheck(1000); // Play was pressed, and Spotify is still opening
    if (await ownAgain(x)) return;
    if (x && spAlbum() && x.from === "spotify:album:" + RYMMode.spotifyId()) { outside = null; return spSongCheck(0); }
    outside = x && x.here ? x : { ...outside, on: false, pos: outside.pos, at: Date.now() };
    soundGone(outside); renderNow(); outsideCheck(spWait(x));
  }, wait || 0);
}
function outsideToggle() { const x = outside, on = !x.on; outside = { ...x, on, pos: spPos(x), at: Date.now() }; renderNow(); (on ? Sp.remote.resume() : Sp.remote.pause()).then(() => outsideCheck(1500), e => { toast(e.message || "Spotify didn't answer."); outsideCheck(0); }); }
Sp.onresumed = () => { if (outside) outsideCheck(700); else if (spAlbum()) spSongCheck(700); };
Sp.remote.again = (d = 0) => { // for Play after the phone closed Spotify: the same song, where it was
  const x = outside || spAlbum() && spAlb, album = !outside && spAlbum() && RYMMode.spotifyId(), from = album ? "spotify:album:" + album : outside && /^spotify:(album|playlist):/.test(outside.from) ? outside.from : "";
  const at = x && { position_ms: Math.round(spPos(x) * 1000) }, uri = x && x.id && `spotify:${x.episode ? "episode" : "track"}:` + x.id;
  if (d && album && x && x.n) return { context_uri: from, offset: { position: Math.max(0, x.n - 1 + d) }, position_ms: 0 }; // d: a song on or back in the album
  return from ? { context_uri: from, ...(uri ? { offset: { uri }, ...at } : {}) } : uri ? { uris: [uri], ...at } : null;
};
const stoppedAt = x => { const p = spPos(x); return { ...x, on: false, pos: p < (x.dur || 0) - 3 ? p : x.pos }; }; // Spotify was closed on it, some time since it was last seen
const spPos = x => Math.min(x.dur || 0, x.pos + (x.on ? (Date.now() - x.at) / 1000 : 0));
// ---- the songs Spotify is handed, so it plays on by itself even when Android puts this app to sleep
function spAhead() {
  if (!keep || queue.length || held || stay || story || fwd.length || !playing) return [];
  const out = [];
  if (ctx) { for (const s of ctx.list.slice(ctx.at + 1).map(songFrom)) { if (!onSpotify(s) || out.length === 25) break; out.push(s.track_id); } return out; }
  const g = playing, list = g.songs || [], max = Math.min(25, stepsNow() ? stepAfter() - playedHere(g) : 25);
  for (let k = 1; k < list.length && out.length < max; k++) { const s = list[((g.at || 0) + k) % list.length]; if (onSpotify(s) && !(g.played && g.played.has(s.track_id))) out.push(s.track_id); }
  return out;
}
function spRefill(now) { // hands them over. Spotify starts the song again from where it is to take them, so only when it must: it has none left, or what follows changed (now)
  if (!full || eng !== SPP || !SPP.current()) return;
  const want = spAhead(), have = SPP.ahead(); if (have.length && (!now || have.every((x, i) => x === want[i]))) return;
  SPP.setNext(want);
}
function spTake(id) { // Spotify went on by itself, one song or several: the screen goes with it
  if (!playing || playing.track_id === id) return renderNow();
  let g = playing, n = -1;
  if (ctx) { const at = ctx.list.findIndex((s, i) => i > ctx.at && s.i === id), h = at >= 0 && bySlug.get(ctx.list[at].g); if (h) { ctx.at = at; g = h; n = adopt(h, songFrom(ctx.list[at])); } }
  if (n < 0) n = (g.songs || []).findIndex(s => s.track_id === id); if (n < 0) return;
  for (const x of g === playing ? g.songs.slice(g.at + 1, n) : []) if (onSpotify(x)) (g.played ||= new Set()).add(x.track_id); // heard, or passed, meanwhile. The others still come later
  remember(); setSong(g, n); playing = g; turn++; failed = null; (g.played ||= new Set()).add(id); heardLater(g); store.set("en-last", { g: g.slug, s: songOf(g) }); began(); renderNow(); renderList();
}
function rymSong(d) {
  const r = RYMMode.now(); if (!r) return;
  if (spAlbum()) { // the album plays in the Spotify app: its next or previous song there
    if (spSong) spSong = { ...spSong, id: "", title: d > 0 ? "Next song…" : "Back a song…" }; renderNow();
    return (d > 0 ? Sp.remote.next() : Sp.remote.prev()).then(() => spSongCheck(700), e => { toast(e.message || "Spotify didn't answer."); spSongCheck(0); });
  }
  const pr = RYMMode.progress && RYMMode.progress();
  if (r.type === "youtube" && pr && pr.songs.length > 1) { const was = r.playing; RYMMode.skipSong(d); const n = RYMMode.now(); if (!was && n && n.type === "youtube" && !n.playing) RYMMode.toggle(); return; } // YouTube's video with song marks: on or back a song
  rymAlbum(d);
}
function rymAlbum(d, byItself) { // the genre's next (or previous) album; past its last, another RYM genre
  const r = RYMMode.now(); if (!r) return;
  if (d < 0) { const b = rymBack.pop(), was = nowPage(); if (b) { playRym(b.slug, b.key, true); return followPage(rymAtPage(b.slug), was); } return toast("Nothing to go back to."); }
  const key = RYMMode.stepKey(1);
  if (rymNext({ slug: r.slug }, r, byItself || undefined)) return;
  if (key) return playRym(r.slug, key);
  rymIndex().then(rg => { const test = rymTest(rymFlt), pool = rg.filter(g => g._play > 0 && (!test || test(g))); if (!pool.length) return; const g = pickFresh(pool, g => g.slug === r.slug, g => rymHeard.has(g.slug)); toast(`That was ${r.genre}'s last album. On to ${g.name}.`); playRym(g.slug, null); hopTo(rymAtPage(g.slug), rymAtPage(r.slug), byItself); }, e => toast(e.message));
}
// What plays next goes on past an album, and past a genre's last one
if (window.RYMMode) RYMMode.onNext(rymNext);
if (window.RYMMode && RYMMode.onGenreEnd) RYMMode.onGenreEnd((g, byItself) => { rymAlbum(1, byItself); return true; });
let rymWas = "", rymSp = false, albWas = "";
addEventListener("rym-now", () => { // an album started from a page or a list too
  const r = RYMMode.now(); rymLive = !!(RYMMode.onNow() && r);
  if (rymSp && r && r.type !== "spotify" && NATIVE && Sp.status().linked) quietSp(); // from an album in Spotify to one elsewhere
  rymSp = !!r && r.type === "spotify";
  const alb = rymSp && spAlbum() ? RYMMode.spotifyId() : ""; if (alb && alb !== albWas) { spSong = spAlb = null; spTries = 0; spSongCheck(2500); } // another album in Spotify, whoever started it: followed from its first song
  albWas = alb;
  if (rymLive && r.playing && RYMMode.favKey() !== rymWas) { // into the history, and where to go on from next time
    const k = rymWas = RYMMode.favKey(); store.set("en-last-src", "rym"); store.set("en-last-rym", { slug: r.slug, key: k, name: r.genre, album: r.album, artist: r.artist, sp: RYMMode.spotifyId() });
    rymHist = [{ slug: r.slug, k, album: r.album, artist: r.artist, name: r.genre, at: Date.now() }, ...rymHist.filter(h => h.k !== k)].slice(0, 200); store.set("en-rym-hist", rymHist);
  }
  renderNow();
});
const songOf = g => ({ t: g.track, a: g.artist, p: g.preview || "", u: g.url || "", i: g.track_id || "", g: g.slug, v: g.via || "" });
const songFrom = s => ({ track: s.t, artist: s.a, track_id: s.i || (s.p ? "p:" + s.p : "u:" + s.u), preview: s.p || "", url: s.u || "", page: "", via: s.v || (s.u ? (/archive\.org/.test(s.u) ? "free release" : "Apple preview") : "") });
function playStored(s) { const g = bySlug.get(s.g); if (!g) return toast("That genre isn't here any more."); letHeldGo(); story = null; ctx = null; const t = turn; loadSongs(g).then(() => { if (t === turn) playSong(g, adopt(g, songFrom(s))); }); } // one kept song
const songKey = s => s.i || s.p || s.u;
function playList(name, list, at) { // Saved songs or your history: plays down the list
  if (!list.length) return; letHeldGo();
  const item = list[at], g = bySlug.get(item.g); if (!g) return toast("That genre isn't here any more.");
  story = null; const t = turn;
  loadSongs(g).then(() => { if (t !== turn) return; const n = adopt(g, songFrom(item)); playSong(g, n); ctx = { name, list, at }; queueNext(); renderNow(); });
}
function listNext(isAuto) { if (!ctx) return; if (ctx.at + 1 >= ctx.list.length) { const name = ctx.name; ctx = null; toast(`That was the end of ${name.toLowerCase()}.`); return nextSong(isAuto); } playList(ctx.name, ctx.list, ctx.at + 1); }

// ---- events from the phone's player (and the <audio> stand-in)
window.fromNative = ev => {
  if (ev === "shown" || ev === "hidden") return visibility(ev === "shown");
  if (ev === "keep") { const n = nowIs(); if (n.keep) { n.keep(); renderNow(); } return; } // the notification's heart
  if (/^sp-/.test(ev)) return spDo(ev);
  if (extKey && /^(ext-|next$|prev$)/.test(ev)) return extDo(ev); // the lock screen's buttons, while YouTube has the sound
  if (window.Sounds && Sounds.on()) return Sounds.ev(ev); // the Sounds tab has the player
  if (full) { if (ev === "playing") { NP.stop(); nativeOn = false; } if (ev === "next") next(); if (ev === "prev") backOrTop(); return; } // another player has it (and a preview that got going late stops)
  if (ev === "advanced") return advanced();
  if (ev === "stuck") { toast("Can't reach the songs. Check the internet connection."); return renderNow(); }
  if (ev === "ended") return ended();
  if (ev === "error") return playing ? missed(playing, playing.track_id) : null;
  if (ev === "next") return next();
  if (ev === "prev") return backOrTop();
  if (ev === "playing" && !anyOn()) return void pickUp(); // Play pressed on the notification, after the page was made new
  if (ev === "playing") { if (outside) leaveOutside(true); began(); } // the app's own song, from the notification: Spotify makes way
  renderNow();
};
const backOrTop = () => { if (playing && !outside && !rymOn() && !back.length) (full ? eng : NP).seek(0); else goBack(); }; // Back on the lock screen with nothing before it: from the top, since the words that say so can't be seen there
function visibility(on) { // YouTube plays on with the screen off or another app in front (the phone keeps the page and player awake)
  seen = on; SPP.seen(on); if (on) SPP.warm(); // back on screen: Spotify made ready before the next press of play
  if (on && ytHeld && full && eng === YTP) { ytHeld = false; YTP.resume(); }
  if (on) { // what went on meanwhile, whoever started it
    if (followed && NATIVE && NATIVE.follow) NATIVE.follow(true); // asked for from the background, it can have been refused
    if (outside) outsideCheck(0); else if (spAlbum()) spSongCheck(0); else if (playing && full && eng === SPP && !SPP.current()) lookIn();
    quietFor = turn; glance(0); renderNow();
  }
}
// ---- a YouTube player has the sound (an Every Noise song or a RYM album): the phone's media service shows it on the
// lock screen and keeps the app awake; its buttons come back here as "ext-..." events, "next" and "prev"
let extKey = "", extSrc = "", extTime = null;
let ytFinding = 0, busyFrom = 0; // ytFinding: the turn whose video is being looked up
function onItsWay() { // a video being looked up, or loading; not for ever, when the internet is gone
  if (ytHold || !(ytFinding === turn && failed !== playing || YTP.loading())) { busyFrom = 0; return false; }
  return Date.now() - (busyFrom ||= Date.now()) < 90000;
}
function extNow() {
  if (nativeOn && NP.on() || window.Sounds && Sounds.on()) return null; // the phone's own player has the sound
  const r = window.RYMMode && RYMMode.now && RYMMode.now(), rym = r && r.type === "youtube" ? r : null;
  const en = full && eng === YTP && playing ? playing : null, enBusy = en && onItsWay(), enOn = en && (!YTP.paused() || enBusy); // a video on its way counts as on, or the phone falls asleep between two songs
  const song = s => s ? s.title : "";
  if (rym && (rym.playing || !enOn)) return { src: "rym", t: song(rym.song) || rym.album, a: rym.artist, g: rym.song ? rym.album : rym.genre, on: !!rym.playing, runs: !!rym.playing, time: () => { const p = RYMMode.progress && RYMMode.progress(); return p ? [p.pos, p.dur] : [0, 0]; } };
  if (en) return { src: "en", t: en.track || en.genre, a: en.artist || "", g: en.genre || "", on: !!enOn, runs: !YTP.paused(), time: () => YTP.paused() && enBusy ? [0, 0] : [YTP.pos(), YTP.dur()] };
  return null;
}
let followed = false, idleAt = 0, followKey = "", lookKey = "";
const hexOf = c => /^#[0-9a-f]{6}$/i.test(c || "") ? c : "", keptOf = n => n.keep ? n.kept ? 1 : 0 : -1; // for the notification: its colour and its heart
function syncFollow() { // while Spotify plays, a small notification keeps Android from putting this page to sleep, so it goes on following
  if (!NATIVE || !NATIVE.follow) return;
  const on = !!outside && outside.on || spAlbum() && RYMMode.now().playing || !!playing && full && eng === SPP && !SPP.paused();
  if (on) idleAt = 0; else if (followed) idleAt ||= Date.now();
  const its = !!outside || spAlbum() || !!playing && full && eng === SPP; // what is shown is Spotify's, playing or not
  const want = on || followed && (its || !seen) && Date.now() - idleAt < 600000; // paused: for ten minutes more, so its Play stays there; out of sight it can't be started again
  if (want !== followed) { followed = want; followKey = ""; NATIVE.follow(want); }
  if (!want || !NATIVE.followNow) return;
  const n = its && !soundsOn() ? nowIs() : {}, /* {}: something else plays, with its own buttons */ key = [n.title, n.by, on, keptOf(n), n.color].join("|");
  if (key !== followKey) { followKey = key; NATIVE.followNow(n.title || "", n.by || "", on, keptOf(n), hexOf(n.color)); }
}
setInterval(syncFollow, 30000);
function spDo(ev) { // the buttons of the notification shown while Spotify plays
  followKey = ""; // the button already shows the new state: say again how it is
  if (ev === "sp-next") next(); else if (ev === "sp-prev") backOrTop();
  else if (!!nowIs().on !== (ev === "sp-play")) toggle();
  renderNow(); setTimeout(syncFollow, 1500);
}
function syncExt() {
  syncFollow();
  if (!NATIVE || !NATIVE.ytNow) return;
  if (NATIVE.look) { const n = nowIs(), look = hexOf(n.color) + "|" + keptOf(n); if (look !== lookKey) { lookKey = look; NATIVE.look(hexOf(n.color), keptOf(n)); } }
  const x = extNow(), key = x ? [x.src, x.t, x.a, x.g, x.on].join("|") : "";
  if (key === extKey) return syncTime();
  extKey = key; extTime = null; extSrc = x ? x.src : "";
  if (x) NATIVE.ytNow(x.t || "", x.a || "", x.g || "", x.on); else NATIVE.ytEnd();
  syncTime();
}
function syncTime() { // the lock screen's bar: told only when the video isn't where it would be by now
  const x = extKey && NATIVE.ytAt && extNow(); if (!x) return;
  const [p, d] = x.time(), was = extTime, due = was ? was.p + (was.runs ? (Date.now() - was.at) / 1000 : 0) : 0;
  if (was && was.runs === x.runs && Math.abs(was.d - d) < 1 && Math.abs(due - p) < 2) return;
  extTime = { p, d, runs: x.runs, at: Date.now() };
  NATIVE.ytAt(Math.round(p * 1000), Math.round(d * 1000), x.runs);
}
if (NATIVE) setInterval(() => { if (extKey) syncExt(); }, 2000);
function extDo(ev) {
  const x = extNow(); if (!x) return;
  if (/^ext-seek:/.test(ev)) { const s = +ev.slice(9) / 1000; if (x.src === "rym") RYMMode.seek(s); else YTP.seek(s); extTime = { ...x, p: s, d: x.time()[1], at: Date.now() }; return void setTimeout(syncTime, 1500); }
  const want = ev === "ext-play" ? true : ev === "ext-pause" ? false : null;
  if (outside && !x.on && want !== false && /^ext-/.test(ev)) leaveOutside(true); // the video goes on, over what Spotify plays
  if (x.src === "rym") {
    if (ev === "next" || ev === "prev") RYMMode.skipSong(ev === "next" ? 1 : -1);
    else if (want === null || want !== x.on) RYMMode.toggle();
  } else {
    if (ev === "next") next(); else if (ev === "prev") backOrTop();
    else if (want === false) { pauseAll(); renderNow(); } // also one that is still loading
    else if (want === null || want !== x.on) play(playing);
  }
  setTimeout(() => { extKey = extKey && "?"; syncExt(); }, 900); // the button already shows the new state: say again how it is
}
addEventListener("rym-now", () => syncExt());
document.addEventListener("visibilitychange", () => { if (!NATIVE) visibility(!document.hidden); });
YTP.onchange = () => { if (!full || eng !== YTP) { if (!YTP.paused()) YTP.stop(); return; } /* a video told to stop that started anyway */ if (!YTP.paused() && YTP.begun()) began(); renderNow(); };
YTP.onended = () => { if (full && eng === YTP) ended(); };
YTP.onfail = () => { if (full && eng === YTP && playing) { if (playing.yt) { toast("That video won't play here."); return missed(playing, playing.track_id); } toast("That video won't play here. Playing the preview."); clip(playing); } };
YTP.onswitch = () => { renderSettings(); if (playing && full) { const was = !isPaused(); pauseAll(); full = false; if (was) start(playing); } renderNow(); };
Sp.onstate = why => { if (why === "elsewhere" && full && eng === SPP) return lookIn(); if (full && eng === SPP && SPP.begun() && !SPP.paused()) lookAhead(); renderNow(); };
Sp.onended = () => { if (full && eng === SPP) ended(); };
// Spotify went on to the next song by itself: the screen goes with it, to the song Spotify was handed for after this one
Sp.ontrack = () => { if (full && eng === SPP) { spTake(SPP.current()); spRefill(); } };
Sp.onfail = e => { if (full && eng === SPP && playing) { toast(e.message || "Spotify couldn't play it."); clip(playing); } };
Sp.onsay = msg => toast(msg); // a pause or a seek Spotify never got: the screen would say otherwise
Sp.onchange = msg => { if (msg) toast(msg); renderSettings(); renderNow(); };

// ---------- favorites and history
let favG = store.get("en-favG", []), favS = store.get("en-favS", []), hist = store.get("en-hist", []), rymHist = store.get("en-rym-hist", []), sndHist = store.get("en-sound-hist", []); // rymHist, sndHist: RYM albums and sounds played, newest first
const saveFavs = () => { store.set("en-favG", favG); store.set("en-favS", favS); GistSync.changed(); };
const rymHeart = slug => { const g = bySlug.get(slug), x = g && twins.get(g.i); return x && window.RYMMode && RYMMode.isFav("g|" + x.slug) ? "g|" + x.slug : ""; }; // kept as RYM's genre, which is the same one
const redraw = () => { if (pageStack.length) renderPage(); refill(); }; // after an Undo: the hearts on the page behind it
const isFavG = slug => favG.includes(slug) || !!rymHeart(slug), isFavS = s => favS.some(o => songKey(o) === songKey(s));
function starGenre(g) {
  const on = isFavG(g.slug), as = rymHeart(g.slug); favG = on ? favG.filter(k => k !== g.slug) : [g.slug, ...favG];
  if (as) { store.set("en-rym-favs", store.get("en-rym-favs", []).filter(f => f.k !== as)); dispatchEvent(new CustomEvent("en-favs", { detail: { from: "library" } })); }
  saveFavs(); toast(on ? `Took ${g.genre} out of your Library` : `Kept ${g.genre} in your Library`, on && (() => { if (!isFavG(g.slug)) { starGenre(g); redraw(); } })); renderLibList(); renderNow();
}
function likeSong(s) {
  const on = isFavS(s); favS = on ? favS.filter(o => songKey(o) !== songKey(s)) : [s, ...favS]; saveFavs();
  toast(on ? `Took “${s.t}” out of your Library` : `Kept “${s.t}” in your Library`, on && (() => { if (!isFavS(s)) { likeSong(s); redraw(); } })); renderLibList(); renderNow();
  if (!on) toLiked({ id: s.i, title: s.t, artist: s.a }); else dropLater(likedKey({ id: s.i, title: s.t, artist: s.a }));
}
// ---- the heart on a song also puts it in Spotify's Liked Songs, when Spotify is linked: a song that came from elsewhere
// is looked up there first, and when it can't be saved the toast says why. Taking a song out of the Library leaves
// Spotify's list alone. inLiked: songs without a Spotify id of their own that were saved, by artist and title
const likedKey = x => spId(x.id) ? x.id : fold(x.artist || "") + "|" + fold(x.title || ""), inLiked = new Set(store.get("en-liked", [])), notThere = new Set(), likedAsked = new Set();
const isLiked = x => (spId(x.id) && Sp.savedNow(x.id)) || inLiked.has(likedKey(x)) || notThere.has(likedKey(x)); // notThere: Spotify doesn't have it, so there is nothing more to do
function lookLiked(x) { // is it there already? Asked once a song
  if (!spId(x.id) || likedAsked.has(x.id) || !Sp.status().linked) return; likedAsked.add(x.id);
  Sp.isSaved(x.id).then(on => { if (on) renderNow(); }, () => {});
}
// likes that couldn't reach Spotify, with no internet or Spotify busy: kept, and tried again
const LATER = "en-like-later", laters = () => store.get(LATER, []), dropLater = k => { const l = laters(); if (l.some(o => likedKey(o) === k)) store.set(LATER, l.filter(o => likedKey(o) !== k)); };
let flushing = false;
async function flushLikes() {
  if (flushing || !Sp.status().linked || !laters().length) return; flushing = true;
  let n = 0, last = null;
  for (const x of laters().reverse()) {
    const k = likedKey(x); if (!laters().some(o => likedKey(o) === k)) continue; // taken out meanwhile
    try { const id = spId(x.id) ? x.id : await Sp.findSong(x.artist, x.title); if (id) { await Sp.save(id, true); if (id !== k) markLiked(k); n++; last = x; } }
    catch (e) { if (Sp.later(e)) break; }
    dropLater(k);
  }
  flushing = false; if (n) { toast(n === 1 ? `“${last.title}” is in Spotify's Liked Songs now` : `${n} songs you liked are in Spotify's Liked Songs now`); renderNow(); }
}
addEventListener("online", () => setTimeout(flushLikes, 1500)); setTimeout(flushLikes, 6000); setInterval(flushLikes, 5 * 60000);
const markLiked = k => { inLiked.add(k); store.set("en-liked", [...inLiked].slice(-2000)); };
async function toLiked(x) {
  if (!Sp.status().linked) return;
  const k = likedKey(x);
  try {
    const id = spId(x.id) ? x.id : await Sp.findSong(x.artist, x.title);
    if (!id) { notThere.add(k); toast(`Kept in your Library. Spotify doesn't seem to have “${x.title}”.`); }
    else { await Sp.save(id, true); if (id !== k) markLiked(k); dropLater(k); if (laters().length) setTimeout(flushLikes, 4000); toast(`“${x.title}” is in Spotify's Liked Songs`); }
  } catch (e) {
    const again = Sp.later(e); if (again) { dropLater(k); store.set(LATER, [{ id: x.id || "", title: x.title, artist: x.artist }, ...laters()].slice(0, 500)); }
    toast(`“${x.title}” didn't go to Spotify's Liked Songs. ${e.message || ""}${again ? " It will be tried again." : ""}`);
  }
  renderNow();
}
// A RYM album playing: the heart keeps the album here, and puts the song playing in Liked Songs. It is full once both
// are done, so each next song of a kept album can be liked too
const rymKept = song => RYMMode.isFav(RYMMode.favKey()) && (!song || !Sp.status().linked || isLiked(song));
async function keepRym(song) {
  if (rymKept(song)) { RYMMode.favNow(); return toast("Took the album out of your Library"); }
  const key = RYMMode.favKey(); if (!RYMMode.isFav(key)) RYMMode.favNow();
  toast("Kept in your Library");
  if (!song && spAlbum()) { // Spotify hasn't said yet which song it is on
    const x = await Sp.remote.now().catch(() => null);
    if (x && spAlbum() && RYMMode.favKey() === key && ofAlbum(x)) song = x;
  }
  if (song) return toLiked(song);
}
function keepOutside(x) { // Spotify's own pick: its heart is Spotify's
  if (!Sp.savedNow(x.id)) return toLiked(x);
  Sp.save(x.id, false).then(() => { toast(`Took “${x.title}” out of Spotify's Liked Songs`, () => toLiked(x)); renderNow(); }, e => toast(e.message));
}
let heardT = null;
function heardLater(g) { // into the history once it has played for 5 seconds
  const id = g.track_id, s = songOf(g), mine = heardT = {}; let n = 0;
  const look = () => {
    if (mine !== heardT || playing !== g || g.track_id !== id) return; // another song came
    if (!isPaused() && !(full && eng.begun && !eng.begun())) n++; // slow to start, or paused for a moment: those seconds don't count
    if (n < 5) return void setTimeout(look, 1000);
    hist.unshift({ ...s, at: Date.now() }); if (hist.length > 1000) hist.length = 1000; store.set("en-hist", hist);
  };
  setTimeout(look, 1000);
}
let heardS = null;
function heardSound(f) { // a sound, likewise
  const mine = heardS = {}; let n = 0;
  const look = () => { const s = soundsOn() && Sounds.now(); if (mine !== heardS || !s || s.key !== f.k) return; if (s.playing) n++; if (n < 5) return void setTimeout(look, 1000); sndHist = [{ ...f, at: Date.now() }, ...sndHist.filter(h => h.k !== f.k)].slice(0, 200); store.set("en-sound-hist", sndHist); };
  setTimeout(look, 1000);
}

// =====================================================================
// SCREENS: Now, Explore and Library, Settings behind Now's gear, and the pages over them
// =====================================================================
let view = "now";
const VIEWS = ["now", "explore", "library", "more"];
function show(v) {
  view = v; closePage(true); hideHits();
  for (const k of VIEWS) { $("v-" + k).hidden = k !== v; const t = $("t-" + k); if (t) t.setAttribute("aria-pressed", k === v || k === "now" && v === "more"); }
  renderNow();
  if (v === "explore") renderExplore(); if (v === "library") renderLibrary(); if (v === "more") renderSettings();
}
for (const k of ["now", "explore", "library"]) $("t-" + k).onclick = () => show(k);
$("gear").onclick = () => show("more"); $("moreBack").onclick = () => show("now");
const PAL = c => { const r = document.documentElement.style; r.setProperty("--accent", c); r.setProperty("--on", onColor(c)); };
const mmss = s => !isFinite(s) || s < 0 ? "0:00" : Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");
// the fingerprint of a genre: five petals, one per sound score
const sv = (tag, a = {}, ...kids) => { const e = document.createElementNS(SVGNS, tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); e.append(...kids); return e; };
const petals = g => SOUND.map((d, i) => { const len = 48 * (.2 + .8 * g[d] / 100), w = 48 * .2 + len * .16; return sv("path", { d: `M0 0C${-w} ${-len * .35} ${-w} ${-len * .95} 0 ${-len}C${w} ${-len * .95} ${w} ${-len * .35} 0 0Z`, transform: `rotate(${i * 72})` }); });
const REALM_SAY = { animals: "Animals", languages: "Languages", earth: "Earth", places: "Radio", instruments: "Instruments" };
const REALM_TINT = { animals: "#2b7a4b", languages: "#7a4fc2", earth: "#23808b", places: "#2f6fb5", instruments: "#9a6f1f" };

// ---------- Now: what plays, whatever it is. Everything on the screen and on the small player comes from nowIs()
function whereText(g) {
  if (ctx) return `${ctx.name} · ${ctx.at + 1} of ${ctx.list.length}`;
  if (story && story.g === g) return `Its artists · ${story.at + 1} of ${story.list.length}`;
  if (isWeird() && g.score >= 0 && match[g.i]) return `Weird · ${Math.round(g.score)} of 100`;
  if (isUnder() && g.uscore != null && match[g.i]) return `Underground · ${Math.round(g.uscore)} of 100`;
  if (isWorld() && g.world && match[g.i]) return g.places.join(", ");
  return `Number ${num(g.rank)} of ${num(N)}`;
}
function nowIs() {
  const s = soundsOn() && Sounds.now();
  if (s) return { src: "sound", title: s.title, by: s.by, chip: s.group, color: s.color, icon: s.realm, on: s.playing, where: s.where, kept: s.kept, keep: () => Sounds.heart(), open: () => Sounds.reveal(), prev: true, label: "sound" };
  if (outside) { const x = outside, can = !x.episode && spId(x.id); if (can) lookLiked(x); return { ...(can ? { kept: !!Sp.savedNow(x.id), keep: () => keepOutside(x) } : {}), src: "spotify", title: outside.title, by: outside.artist, artist: outside.artist, chip: "Spotify", icon: "wave", on: outside.on, where: "Playing in Spotify", open: () => outside && Sp.openApp(outside.id, outside.episode), prev: back.length > 0 || rymBack.length > 0, label: "song" }; }
  if (rymOn()) {
    const r = RYMMode.now(), sp = r.type === "spotify" && spSong && spSong.album ? spSong : null, song = r.song ? r.song.title : sp ? sp.title : "", o = rymAt.get(r.slug);
    const liking = sp ? spId(sp.id) ? sp : null : r.song && r.song.title ? { title: r.song.title, artist: r.artist } : null; if (liking) lookLiked(liking);
    const songs = spAlbum() || r.type === "youtube" && ((RYMMode.progress && RYMMode.progress()) || { songs: [] }).songs.length > 1;
    return { src: "rym", title: song || r.album || r.genre, by: [r.artist, song ? r.album : ""].filter(Boolean).join(" · "), artist: r.artist, chip: r.genre, color: r.color || rymColor(r.slug), g: o && o.g, on: !!r.playing, yt: r.type === "youtube",
      where: r.msg || (r.type === "spotify" ? "Spotify" : r.type === "youtube" ? "YouTube" : "Deezer"), kept: rymKept(liking), keep: () => keepRym(liking), open: () => openRym(r.slug), prev: songs || rymBack.length > 0, label: songs ? "song" : "album" };
  }
  const g = playing;
  if (g) {
    const f = songOf(g), withThem = g.of && Apple.norm(g.of) !== Apple.norm(g.artist);
    return { src: "song", title: g.track || g.genre, by: (withThem ? `${g.artist} (with ${g.of})` : g.artist) || "", artist: artistOf(g), chip: g.genre, color: g.color, g, on: !isPaused(), yt: full && eng === YTP, where: (failed === g ? "Can't play this one · " : "") + whereText(g) + (full ? eng === SPP ? " · Spotify" : " · YouTube" : ""),
      kept: isFavS(f), keep: () => likeSong(f), open: () => openPage(g), prev: back.length > 0, label: "song" };
  }
  const lr = store.get("en-last-src", "en") === "rym" && hasRym() && store.get("en-last-rym"); // where you left off
  if (lr && lr.name) return { idle: true, title: lr.album || lr.name, by: lr.artist, artist: lr.artist, chip: lr.name, where: "Press play to go on", open: () => openRym(lr.slug) };
  const last = store.get("en-last"), l = last && bySlug.get(last.g);
  if (l) return { idle: true, title: last.s ? last.s.t : l.track, by: last.s ? last.s.a : l.artist, artist: last.s ? last.s.a : l.artist, chip: l.genre, color: l.color, g: l, where: "Press play to go on", open: () => openPage(l) };
  return { idle: true, title: "Press play to start", by: "6,291 genres, one song at a time", chip: "Every Noise", where: "", open: () => show("explore") };
}
let glyphOf = null;
function renderNow() {
  setTimeout(syncExt);
  const n = nowIs(), on = !!n.on;
  if (n.color) PAL(n.color);
  $("gName").textContent = n.chip; $("sTitle").textContent = n.title; $("sArtist").textContent = n.by || ""; $("sArtist").disabled = !n.artist; $("fWhere").textContent = n.where;
  const face = n.g || n.icon || "x"; // what is drawn on the colour: a genre's petals, or its kind of sound
  if (face !== glyphOf) { glyphOf = face; $("glyph").setAttribute("class", n.g ? "petals" : "ic"); $("glyph").setAttribute("viewBox", n.g ? "-50 -50 100 100" : "0 0 24 24"); $("glyph").replaceChildren(...(n.g ? petals(n.g) : [sv("use", { href: "#i-" + (n.icon || "wave") })])); }
  $("rymNow").hidden = n.src !== "rym" || !$("rymNow").childElementCount;
  const enYt = n.src === "song" && n.yt; $("face").hidden = !!n.yt; $("ytCard").hidden = !enYt; $("v-now").classList.toggle("ytOn", !!n.yt); $("v-now").dataset.src = n.src || "";
  for (const b of [$("toggle"), $("miniToggle")]) { setIc(b, on ? "pause" : "play"); b.setAttribute("aria-label", on ? "Pause" : "Play"); }
  $("like").disabled = !n.keep; $("like").setAttribute("aria-pressed", !!n.kept); $("like").setAttribute("aria-label", n.kept ? "In your Library. Press to take it out" : "Keep it in your Library");
  const what = n.label || "song"; $("prev").disabled = !n.prev;
  $("next").setAttribute("aria-label", "Next " + what); $("prev").setAttribute("aria-label", what === "song" ? "Back a song" : "Back"); $("miniNext").setAttribute("aria-label", "Next " + what);
  const [next, how] = nextSay(); $("upTxt").textContent = next ? "Next: " + next : "What plays next"; $("upHow").textContent = sleepAt ? `${how} · until ${clock(sleepAt)}` : how; $("setNextSub").textContent = how;
  // the small player under the other screens
  const mini = !n.idle && (view !== "now" || !$("page").hidden), m = $("mini");
  m.hidden = !mini; document.body.classList.toggle("mini", mini);
  { // YouTube's video moves into the small player and back, still playing (moveBefore keeps it running)
    const card = $("ytCard"), box = $("miniVid"), inMini = mini && enYt && !!box.moveBefore;
    if (inMini && card.parentNode !== box) box.moveBefore(card, null);
    else if (!inMini && card.parentNode === box) $("v-now").moveBefore(card, $("rymNow"));
    const fold = inMini && store.get("miniFold", false);
    m.classList.toggle("vid", inMini); document.body.classList.toggle("minivid", inMini); m.classList.toggle("folded", fold); document.body.classList.toggle("minifold", fold);
    $("miniFold").hidden = !inMini; $("miniFold").setAttribute("aria-label", fold ? "Show the video" : "Fold the video away");
  }
  if (mini) { $("miniTitle").textContent = n.title; $("miniSub").textContent = [n.by, n.chip].filter(Boolean).join(" · "); $("miniDot").textContent = (/[\p{L}\p{N}]/u.exec(n.by || n.chip || "") || ["♪"])[0].toUpperCase(); }
  drawMap(); markRows();
  tick();
}
const soundsOn = () => !!window.Sounds && Sounds.on();
function spSeek(s) { const x = { ...(outside || spSong), pos: s, at: Date.now() }; if (outside) outside = x; else spSong = spAlb = x; Sp.remote.seek(s).catch(e => toast(e.message)); }
function timeNow() { // [where, how long] of what plays, or null when nobody says
  if (soundsOn()) { const d = Sounds.dur(); return d ? [Sounds.pos(), d] : null; }
  if (outside || spAlbum()) { const x = outside || spSong; return x && x.dur ? [spPos(x), x.dur] : null; }
  if (rymOn()) { const p = RYMMode.progress && RYMMode.progress(); return p && p.dur ? [p.pos, p.dur] : null; }
  return playing ? [pos(), dur()] : null;
}
function tick() {
  const t = timeNow(), idle = !anyOn(); $("seekRow").hidden = !t && !idle;
  const [p, d] = t || [0, 0], v = d ? Math.min(1000, p / d * 1000) : 0;
  $("miniBar").style.setProperty("--p", v / 10 + "%");
  if (!seeking) { $("seek").value = v; $("seek").style.setProperty("--p", v / 10 + "%"); $("tPos").textContent = mmss(p); }
  $("tDur").textContent = mmss(d);
}
setInterval(() => { if (seen && ((view === "now" && $("page").hidden) || !$("mini").hidden)) tick(); }, 500);
$("miniFold").onclick = () => { store.set("miniFold", !store.get("miniFold", false)); renderNow(); };
let seeking = false;
// A slider moved by the finger only on a sideways drag or a tap. The slider itself takes no touches (pointer-events: none
// in the CSS), so a scroll that starts on it can never move it: Android's own slider jumped to the finger as soon as it
// landed, and told the song so when the finger let go, even after scrolling. zone: the area around it that takes the finger.
window.Scrub = (zone, input, o) => { // o: can() something to move; move(v) the slider follows; go(v) the song goes there; end()
  let press = null, drag = false;
  const at = e => { const r = input.getBoundingClientRect(); return Math.round(Math.max(0, Math.min(1, (e.clientX - r.left) / (r.width || 1))) * +input.max); };
  const stop = () => { press = null; drag = false; if (o.end) o.end(); };
  zone.addEventListener("pointerdown", e => { if (o.can()) press = { x: e.clientX, y: e.clientY, t: Date.now() }; });
  zone.addEventListener("pointermove", e => {
    if (!press) return;
    if (!drag) {
      const dx = Math.abs(e.clientX - press.x), dy = Math.abs(e.clientY - press.y);
      if (dy > 8 && dy >= dx) return stop(); // up or down: a scroll
      if (dx < 10) return;
      drag = true; try { zone.setPointerCapture(e.pointerId); } catch {}
    }
    o.move(at(e));
  });
  zone.addEventListener("pointerup", e => {
    if (!press) return;
    const tap = !drag && Date.now() - press.t < 500 && Math.abs(e.clientX - press.x) < 10 && Math.abs(e.clientY - press.y) < 10; // a tap goes to that spot
    if (drag || tap) { o.move(at(e)); o.go(at(e)); }
    stop();
  });
  zone.addEventListener("pointercancel", stop); // the page took the finger for scrolling
  return { dragging: () => drag };
};
{ // the Now screen's seek bar: a song, a RYM album on YouTube, or a sound
  const bar = $("seek"); let lastGo = 0;
  const len = () => (timeNow() || [0, 0])[1];
  const show = v => { bar.value = v; bar.style.setProperty("--p", v / 10 + "%"); $("tPos").textContent = mmss(v / 1000 * len()); };
  const go = v => { const d = len(), s = v / 1000 * d; lastGo = Date.now(); if (d > 0) soundsOn() ? Sounds.seek(s) : outside || spAlbum() ? spSeek(s) : rymOn() ? RYMMode.seek(s) : (full ? eng : NP).seek(s); };
  Scrub($("seekZone"), bar, { can: () => len() > 0, move: v => { seeking = true; show(v); }, go, end: () => { seeking = false; tick(); } });
  bar.oninput = e => { $("tPos").textContent = mmss(e.target.value / 1000 * len()); };
  bar.onchange = e => { if (Date.now() - lastGo > 600) go(+e.target.value); }; // keyboard and screen readers: no finger reaches the slider itself
}
$("toggle").onclick = $("miniToggle").onclick = () => soundsOn() ? Sounds.toggle() : toggle();
$("next").onclick = $("miniNext").onclick = () => soundsOn() ? Sounds.next() : next(); $("prev").onclick = () => soundsOn() ? Sounds.prev() : goBack();
$("like").onclick = () => { const n = nowIs(); if (n.keep) { n.keep(); renderNow(); } };
$("nPage").onclick = $("face").onclick = () => nowIs().open();
{ // a sideways swipe over what plays: left for the next one, right to go back
  let from = null, swiped = false; const face = $("face");
  face.addEventListener("pointerdown", e => { from = [e.clientX, e.clientY]; swiped = false; });
  face.addEventListener("pointerup", e => { if (!from) return; const dx = e.clientX - from[0], dy = e.clientY - from[1]; from = null; if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy) * 1.5) return; swiped = true; (dx < 0 ? $("next") : $("prev")).click(); setTimeout(() => { swiped = false; }, 400); });
  face.addEventListener("pointercancel", () => { from = null; });
  face.addEventListener("click", e => { if (swiped) { swiped = false; e.preventDefault(); e.stopImmediatePropagation(); } }, true);
}
$("dice").onclick = $("miniDice").onclick = () => shuffle();
$("miniOpen").onclick = () => show("now");
$("sArtist").onclick = () => { const n = nowIs(); if (n.artist) openPage({ k: "who", id: n.artist }); };
$("upNext").onclick = nextSheet; $("setNext").onclick = nextSheet;
$("nowMore").onclick = () => { const n = nowIs(); sheet(n.title, body => {
  const g = playing, go = fn => () => { closeSheet(); fn(); }, yt = "https://www.youtube.com/results?search_query=", out = [];
  if (n.artist) out.push(opt("person", n.artist, "The artist's page", go(() => openPage({ k: "who", id: n.artist }))));
  if (n.open && n.chip !== "Every Noise") out.push(opt(n.src === "sound" ? n.icon : "map", n.chip, n.src === "sound" ? "Where it is in Sounds" : n.src === "spotify" ? "Opens the Spotify app" : "The genre's page", go(n.open)));
  if (n.src === "sound") { const s = Sounds.now(); if (s && s.src) out.push(opt("globe", "Where it comes from", s.site, () => openOut(s.src))); }
  if (n.src === "rym") {
    const r = RYMMode.now(), slug = r.slug, k = RYMMode.favKey();
    out.push(opt("disc", r.album || "The album", "The album's page", go(() => openPage({ k: "album", id: r.album, by: r.artist }))),
      opt("next", "Next album in " + r.genre, "", go(() => { const key = RYMMode.stepKey(1); key ? playRym(slug, key) : rymAlbum(1); })),
      keepRow(() => isFavRym(slug), r.genre, () => rymGenreFav(slug)),
      opt("search", "Find it on YouTube", "Opens YouTube's search", () => openOut(yt + encodeURIComponent(`${r.artist} ${r.album}`))));
  }
  if (n.src === "song") {
    const spOk = spId(g.track_id), q = encodeURIComponent(`${g.artist} ${g.track}`), st = Sp.status();
    out.push(opt("person", "Another song by them", "Plays now, then goes on as before", go(() => nextBy())), keepRow(() => isFavG(g.slug), g.genre, () => starGenre(g)));
    if (full && eng === YTP && !g.yt) out.push(opt("play", "Play the preview instead", "Thirty seconds, without YouTube", go(() => { if (playing) clip(playing); })));
    out.push(spOk ? opt("play", "Open in Spotify", "The Spotify app plays the whole song", () => Sp.openApp(g.track_id)) : opt("search", "Look for it on Spotify", "Opens Spotify's search", () => openOut("https://open.spotify.com/search/" + q)));
    if (st.linked && spOk) out.push(opt("heart", "Save to your Spotify library", "", () => Sp.save(g.track_id, true).then(() => toast("Saved to your Spotify library"), e => toast(e.message))));
    out.push(opt("search", "Find it on YouTube", "Opens YouTube's search", () => openOut(yt + q)));
    if (g.page) out.push(opt("globe", g.via === "Apple preview" ? "This song on Apple Music" : "This release on the Internet Archive", "", () => openOut(g.page)));
  }
  body.append(el("div", { className: "card" }, ...out), btn("btn wide", "Play something at random", go(shuffle), "shuffle"));
}); };
const keepRow = (on, name, fn) => opt("heart", on() ? `Take ${name} out of your Library` : `Keep ${name} in your Library`, "", () => { fn(); refill(); }, on());

// ---------- rows: the same everywhere. A tile with its kind, a name, a line; the heart or a play button at the end. A
// press opens it (or plays it, when there is nothing to open), the tile always plays, and a long press shows what else
function heartBtn(on, name, fn) { // the one heart, on any page and row
  const b = el("button", { className: "tog heart" }, ic("heart")), set = () => { const v = !!on(); b.setAttribute("aria-pressed", v); b.setAttribute("aria-label", v ? `Take ${name} out of your Library` : `Keep ${name} in your Library`); };
  set(); b.onclick = e => { e.stopPropagation(); fn(); set(); }; return b;
}
function hitRow(h) { // { icon, color, title, sub, open, play, on, heart, queue }
  const tile = el("i", { className: "tile" + (h.icon === "disc" ? " sq" : "") }, ic(h.icon)); if (h.color) { tile.style.background = h.color; tile.style.color = onColor(h.color); }
  const b = el("button", { className: "hit" }, tile, el("span", {}, el("b", { textContent: h.title }), h.sub ? el("small", { textContent: h.sub }) : null));
  b.onclick = e => { const go = h.play && tile.contains(e.target) ? h.play : h.open || h.play; if (go) { go(); setTimeout(markRows, 60); } };
  const p = !h.heart && h.play && h.open ? el("button", { className: "tog", ariaLabel: "Play " + h.title }, ic("play")) : null; if (p) p.onclick = () => { h.play(); setTimeout(markRows, 60); };
  const row = el("div", { className: "hrow" }, b, p, h.heart || null); row._hold = () => h; if (h.on) { row._on = h.on; row._ic = p || tile; row._is = p ? "play" : h.icon; }
  return row;
}
function markRows() { // which row plays, wherever rows are
  const paused = !nowIs().on;
  for (const r of document.querySelectorAll(".hrow")) if (r._on) { const on = !!r._on(); r.classList.toggle("on", on); setIc(r._ic, on ? paused ? "play" : "pause" : r._is); }
}
function rowSheet(h) {
  sheet(h.title, body => body.append(el("div", { className: "card" }, ...[
    h.play && opt("play", "Play it now", h.sub || "", () => { closeSheet(); held = null; anew(h.play); }),
    h.play && opt("plus", "Add to the queue", queue.length ? `After ${plural(queue.length, "other")}` : "Plays when this one ends", () => { closeSheet(); addQueue({ title: h.title, sub: h.sub, run: h.play }); }),
    h.open && opt("fwd", "Open it", "", () => { closeSheet(); h.open(); }),
    ...(h.more ? h.more() : [])].filter(Boolean))));
}
{ // a long press on any row with more to offer
  let t = 0, from = null, held = false;
  const off = () => { clearTimeout(t); t = 0; };
  addEventListener("pointerdown", e => { held = false; off(); const r = e.target.closest && e.target.closest(".hrow, .row, li"), hold = r && r._hold; if (!hold) return; from = [e.clientX, e.clientY]; t = setTimeout(() => { t = 0; held = true; rowSheet(hold()); }, 520); }, { passive: true });
  addEventListener("pointermove", e => { if (t && Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 9) off(); }, { passive: true });
  addEventListener("pointerup", off); addEventListener("pointercancel", off);
  addEventListener("click", e => { if (held) { held = false; e.preventDefault(); e.stopPropagation(); } }, true);
  addEventListener("contextmenu", e => { if (!(e.target.closest && e.target.closest("input, textarea, a"))) e.preventDefault(); });
}

// ---------- Explore: one search over everything, and music or a world of sounds under it. Music is a map, a list or places,
// of the genres Show and the filters leave
let world = "music", exView = ["map", "list", "places"].includes(store.get("en-view")) ? store.get("en-view") : "map";
const WORLDS = [["music", "Music", "disc"], ...Object.keys(REALM_SAY).map(k => [k, REALM_SAY[k], k])];
$("worlds").replaceChildren(...WORLDS.map(([k, t, icon]) => { const b = el("button", {}, ic(icon), t); b.dataset.k = k; b.onclick = () => { setWorld(k); }; return b; }));
function setWorld(k) { world = k; if (k !== "music") Sounds.set(k); hideHits(); renderExplore(); const b = [...$("worlds").children].find(x => x.dataset.k === k); if (b) b.scrollIntoView({ block: "nearest", inline: "center" }); }
function setView(v) { exView = v; store.set("en-view", v); renderExplore(); }
$("vMap").onclick = () => setView("map"); $("vList").onclick = () => setView("list"); $("vPlaces").onclick = () => setView("places");
const MODES = { explore: ["All genres", "map", "Everything: 6,291 genres with songs, and the ones only RYM has, with albums"], weird: ["Weird", "dice", "The genres that fit in least: sounds like nothing else, or nobody knows it"],
  underground: ["Underground", "dig", "Takes out what was made to sell, keeps what was made for its own sake"], world: ["World", "globe", "Music that belongs to a place: traditions, sacred music, local scenes"], rym: ["Only RYM", "disc", "RateYourMusic's genres and albums, and nothing else"] };
const renderShow = () => { $("showLbl").textContent = isExplore() ? "All genres" : MODES[S.mode][0] + (isRym() && rymFlt !== "all" ? ", " + rymFlt : ""); };
$("showBtn").onclick = () => sheet("Show", body => body.append(el("div", { className: "card" }, ...Object.entries(MODES).filter(([k]) => k !== "rym" || hasRym()).map(([k, [t, icon, why]]) => opt(icon, t, why, () => { closeSheet(); setMode(k); }, S.mode === k)))));
function renderExplore() {
  if (view !== "explore") return;
  const snd = world !== "music", v = exView, rym = isRym();
  for (const b of $("worlds").children) b.setAttribute("aria-pressed", b.dataset.k === world);
  $("music").hidden = snd; $("sounds").hidden = !snd;
  if (snd) return Sounds.render(true);
  for (const [k, id] of [["map", "vMap"], ["list", "vList"], ["places", "vPlaces"]]) $(id).setAttribute("aria-pressed", k === v);
  $("music").dataset.view = v; $("mapWrap").hidden = v !== "map"; $("placeWrap").hidden = v !== "places"; $("listHead").hidden = v !== "list";
  LW.hidden = v !== "list" || rym; $("rymWrap").hidden = v !== "list" || !rym; $("empty").hidden = v === "places" || rym || results.length > 0;
  renderShow(); renderChips();
  if (hasRym() && !rymIx) rymIndex().catch(() => {});
  if (v === "list") { $("sortBtn").textContent = sortName(); if (rym) { if (window.RYMMode) RYMMode.setSort(RYMMode.sort()); } else renderList(); }
  else if (v === "map") mapSize(); else renderPlaces();
}
const RH = 50, LW = $("listWrap");
function scoreOf(g) { return isWeird() ? Math.round(g.score) : isUnder() ? Math.round(g.uscore) : S.sort === "year" ? (g.year || "") : SOUND.includes(S.sort) ? Math.round(g[S.sort]) : ""; }
function subOf(g) {
  if (isWorld() && g.world) return [g.places.join(", "), g.kind].join(" · ");
  if (isWeird()) { const top = MEASURES.filter(m => g[m.k] !== null && g[m.k] >= 85).sort((a, b) => g[b.k] - g[a.k]).slice(0, 2).map(m => m.short); return [top.join(", ") || "Odd all round", g.families[0]].filter(Boolean).join(" · "); }
  if (S.sort === "year" && g.year) return `Began ${g.year} · ${g.families[0] || ""}`;
  return [...g.families.slice(0, 1), ...g.regions.slice(0, 1)].join(" · ") || `Number ${num(g.rank)}`;
}
const genreHit = g => ({ icon: "map", color: g.color, title: g.genre, sub: plus("Genre", g.families[0]), open: () => openPage(g), play: () => playing === g && !rymOn() && !soundsOn() ? play(g) : startGenre(g), on: () => playing === g && !rymOn() && !soundsOn(), more: () => [keepRow(() => isFavG(g.slug), g.genre, () => starGenre(g)), opt("map", "Show it on the map", "", () => { closeSheet(); showOnMap(g); })] });
let listAt = -1;
function renderList() {
  if (view !== "explore" || world !== "music" || exView !== "list" || isRym()) return;
  $("count").textContent = S.count || ""; $("empty").hidden = results.length > 0; LW.hidden = !results.length;
  $("space").style.height = results.length * RH + "px";
  const a = Math.max(0, Math.floor(LW.scrollTop / RH) - 6), b = Math.min(results.length, a + Math.ceil((LW.clientHeight || 400) / RH) + 12), rows = []; listAt = a;
  for (let n = a; n < b; n++) {
    const g = results[n], h = genreHit(g), on = h.on(), go = on && !isPaused(), p = el("button", { className: "pl", ariaLabel: (go ? "Pause " : "Play ") + g.genre }, el("i", {}, ic(go ? "pause" : "play")));
    p.style.setProperty("--c", g.color); p.style.setProperty("--cOn", onColor(g.color)); p.onclick = () => { h.play(); renderList(); };
    const nm = el("button", { className: "nm" }, el("b", { textContent: g.genre }), el("small", { textContent: subOf(g) })); nm.onclick = h.open;
    const row = el("div", { className: "row" + (on ? " on" : "") }, p, nm, el("span", { className: "sc", textContent: scoreOf(g) })); row._hold = () => h;
    row.style.top = n * RH + "px"; rows.push(row);
  }
  $("space").replaceChildren(...rows);
}
let listFrame = 0; LW.addEventListener("scroll", () => { if (!listFrame) listFrame = requestAnimationFrame(() => { listFrame = 0; const a = Math.max(0, Math.floor(LW.scrollTop / RH) - 6); if (a !== listAt) renderList(); }); }, { passive: true });
function renderChips() {
  const out = [], chip = (t, fn, cls) => { const b = el("button", { className: cls || "" }, t, ic("x")); b.onclick = () => { fn(); refilter(); }; out.push(b); };
  if (S.q) chip(`“${S.q}” in the name`, () => { S.q = ""; });
  if (isExplore()) {
    if (S.artist) chip("Artist: " + S.artist.n, () => { S.artist = null; });
    if (S.like) chip("Like " + S.like, () => { S.range = {}; S.like = null; });
    else for (const [k, [a]] of Object.entries(S.range)) chip(`${a <= 0 ? DIM[k].lo : DIM[k].hi}`, () => { delete S.range[k]; });
    for (const f of S.fam) chip(f, () => S.fam.delete(f)); for (const f of S.famX) chip(f, () => S.famX.delete(f), "no");
    for (const r of S.reg) chip(r, () => S.reg.delete(r)); for (const r of S.regX) chip(r, () => S.regX.delete(r), "no");
  }
  if (isWorld()) for (const p of GD.in) chip(p, () => GD.in.delete(p));
  $("chips").replaceChildren(...out); $("chips").hidden = !out.length;
  const changed = isRym() ? rymFlt !== "all" || RYMMode.tier() !== "all" : isExplore() ? out.length > 0 || S.qArtist : isWeird() ? JSON.stringify([...WD.w, WD.n, WD.skip, WD.trad, WD.stock, WD.spoken, WD.hits, WD.unheard, WD.rep.size, ...WD.out]) !== JSON.stringify([...WDEF().w, 300, 50, true, true, true, true, false, 0, ...WDEF().out]) : isUnder() ? UD.rep.size > 0 || UD.skip !== 1500 || UD.cap !== 40 || !UD.byName || !UD.bySound || UD.byScene || UD.unheard || UD.out.size !== UG.OUT.length || UD.signs.size !== UG.SIGNS.length : GD.in.size > 0 || GD.skip !== 1000 || GD.unheard || GD.rep.size > 0 || GD.kinds.size !== GW.KINDS.filter(x => x.on).length;
  $("fBadge").hidden = !changed;
}
function refilter() { if (isRym()) { RYMMode.search(S.q); rymOnly(); } else applyFilters(); LW.scrollTop = 0; renderExplore(); }
// Only RYM can be narrowed too, to its Weird, World or Underground genres
let rymFlt = store.get("en-rym-flt", "all"); if (!FLTS.some(([k]) => k === rymFlt)) rymFlt = "all";
function rymOnly() {
  if (!hasRym()) return;
  if (rymFlt === "all") return RYMMode.setOnly(null);
  rymIndex().then(() => { if (isRym()) RYMMode.setOnly(rymTest(rymFlt)); }, () => {});
}
addEventListener("rym-list", () => { if (isRym()) { mapMade = ""; drawMap(); } });

// ---- the map: every genre where its sound puts it, bouncy to the right and electric to the top, over a haze of their colours
const cv = $("map"), cx = cv.getContext("2d"), hz = document.createElement("canvas"), FONT = '"Inter Variable", system-ui, sans-serif';
const MAP = { W: 0, H: 0, k: innerWidth < 300 ? 4 : 2.6, x: 0, y: 0, dots: [], faint: [], sel: null, set: false }; let mapTap = 0, mapMade = "", mapFrame = 0;
const PADM = { l: 16, r: 16, t: 46, b: 16 }, HZ = 128;
const bX = v => PADM.l + v / 100 * (MAP.W - PADM.l - PADM.r), bY = v => PADM.t + (1 - v / 100) * (MAP.H - PADM.t - PADM.b), sX = o => bX(o.g.bouncy) * MAP.k + MAP.x + (o.dx || 0), sY = o => bY(o.g.electric) * MAP.k + MAP.y + (o.dy || 0);
function mapMake() { // the dots of the genres shown, the best known last (drawn on top); names go by the same order
  const key = [S.mode, results.length, S.q, extraAll.length, isRym() ? RYMMode.list().length : 0, results[0] && results[0].slug].join("|"); if (key === mapMade) return; mapMade = key;
  const plain = isExplore() && !S.artist && !S.fam.size && !S.famX.size && !S.reg.size && !S.regX.size && !Object.keys(S.range).length, groups = plain ? parseQuery(S.q) : [];
  const ring = o => ({ g: o.g, r: o.r, dx: o.dx, dy: o.dy, name: o.r.name, color: o.g.color, R: 2.6 + Math.min(4, Math.sqrt(o.r.n || 0) * .6), w: o.r.n || 0, ring: o.how !== "same" });
  if (isRym()) { MAP.dots = RYMMode.list().map(x => rymAt.get(x.slug)).filter(Boolean).map(ring).sort((a, b) => a.w - b.w); MAP.faint = G; }
  else {
    const by = isWeird() ? "score" : isUnder() ? "uscore" : "popularity", big = isExplore();
    MAP.dots = results.map(g => ({ g, name: g.genre, color: g.color, R: big ? 1.4 + Math.sqrt(Math.max(0, g.size - 100)) * .7 : 3.4, w: g[by] })).sort((a, b) => a.w - b.w);
    if (plain) MAP.dots = [...extraAll.filter(o => !groups.length || groups.some(gr => gr.every(t => t.test(o.r.name.toLowerCase()) !== t.not))).map(ring).map(o => ({ ...o, w: -1 })), ...MAP.dots];
    MAP.faint = results.length < N ? G.filter(g => !match[g.i]) : [];
  }
  const h = hz.getContext("2d"), cells = new Map(); hz.width = hz.height = HZ; // the haze: the dots' colours, blurred into each other
  for (const o of MAP.dots) { const x = o.g.bouncy / 100 * (HZ - 24) + 12, y = (1 - o.g.electric / 100) * (HZ - 24) + 12, k = (x >> 2) * 64 + (y >> 2), n = parseInt(o.color.slice(1), 16), c = cells.get(k); if (c) { c[0] += x; c[1] += y; c[2] += n >> 16; c[3] += n >> 8 & 255; c[4] += n & 255; c[5]++; } else cells.set(k, [x, y, n >> 16, n >> 8 & 255, n & 255, 1]); }
  const a = Math.min(.5, .04 + 2.6 / Math.sqrt(MAP.dots.length || 1));
  for (const [x, y, r, g, b, m] of cells.values()) { const f = h.createRadialGradient(x / m, y / m, 0, x / m, y / m, 11), c = `${Math.round(r / m)} ${Math.round(g / m)} ${Math.round(b / m)}`; f.addColorStop(0, `rgb(${c} / ${1 - (1 - a) ** Math.min(m, 24)})`); f.addColorStop(1, `rgb(${c} / 0)`); h.fillStyle = f; h.fillRect(x / m - 11, y / m - 11, 22, 22); }
}
function mapSize() {
  const r = $("mapWrap").getBoundingClientRect(), W = Math.round(r.width), H = Math.round(r.height); if (!W || !H) return;
  if (W !== MAP.W || H !== MAP.H) {
    const c = MAP.W ? [(MAP.W / 2 - MAP.x) / MAP.k / MAP.W, (MAP.H / 2 - MAP.y) / MAP.k / MAP.H] : null, d = Math.min(3, devicePixelRatio || 1);
    MAP.W = W; MAP.H = H; cv.width = W * d; cv.height = H * d; cv.style.width = W + "px"; cv.style.height = H + "px";
    if (c) { MAP.x = W / 2 - c[0] * W * MAP.k; MAP.y = H / 2 - c[1] * H * MAP.k; clampMap(); }
  }
  if (!MAP.set) { MAP.set = true; const n = nowIs(), g = n.g || bySlug.get("shoegaze") || G[0]; centreOn(g); }
  drawMap();
}
if (window.ResizeObserver) new ResizeObserver(() => { if (view === "explore" && exView === "map" && world === "music") mapSize(); }).observe($("mapWrap"));
function clampMap() { const { W, H, k } = MAP; MAP.x = Math.min(W * .3, Math.max(W * .7 - W * k, MAP.x)); MAP.y = Math.min(H * .3, Math.max(H * .7 - H * k, MAP.y)); }
function centreOn(g, k) { if (k) MAP.k = k; MAP.x = MAP.W / 2 - bX(g.bouncy) * MAP.k; MAP.y = MAP.H / 2 - bY(g.electric) * MAP.k; clampMap(); }
function zoomAt(px, py, k) { k = Math.max(1, Math.min(30, k)); MAP.x = px - (px - MAP.x) * k / MAP.k; MAP.y = py - (py - MAP.y) * k / MAP.k; MAP.k = k; clampMap(); drawMap(); }
function drawMap() { if (!mapFrame && view === "explore" && exView === "map" && world === "music" && $("page").hidden) mapFrame = requestAnimationFrame(() => { mapFrame = 0; try { paintMap(); } catch (e) { console.error(e); } }); }
const nameW = new Map();
function paintMap() {
  const { W, H, k } = MAP; if (!W || $("mapWrap").hidden) return; mapMake();
  const d = Math.min(3, devicePixelRatio || 1), grow = Math.min(2.2, Math.sqrt(k)), n = nowIs(); cx.setTransform(d, 0, 0, d, 0, 0); cx.clearRect(0, 0, W, H);
  cx.imageSmoothingQuality = "high"; cx.globalAlpha = .62 * Math.max(.4, 1 - Math.log2(k) * .12);
  { const s = 100 / (HZ - 24), x0 = bX(-12 * s) * k + MAP.x, y0 = bY(100 + 12 * s) * k + MAP.y; cx.drawImage(hz, x0, y0, bX(100 + 12 * s) * k + MAP.x - x0, bY(-12 * s) * k + MAP.y - y0); }
  cx.globalAlpha = 1;
  if (MAP.faint.length) { cx.fillStyle = "rgb(255 255 255 / .16)"; cx.beginPath(); for (const g of MAP.faint) { const X = sX({ g }), Y = sY({ g }); if (X > -4 && Y > -4 && X < W + 4 && Y < H + 4) { cx.moveTo(X + 1.2, Y); cx.arc(X, Y, 1.2, 0, 7); } } cx.fill(); }
  const seen = []; cx.lineWidth = 1.1;
  for (const o of MAP.dots) {
    const X = sX(o), Y = sY(o); if (X < -10 || Y < -10 || X > W + 10 || Y > H + 10) continue;
    const R = Math.min(10, o.R * grow * (W < 300 ? .55 : .8)); o.X = X; o.Y = Y; o.rr = R; seen.push(o); cx.beginPath(); cx.arc(X, Y, R, 0, 7);
    if (o.ring) { cx.strokeStyle = o.color; cx.lineWidth = 1.6; cx.stroke(); cx.lineWidth = 1.1; } else { cx.fillStyle = o.color; cx.fill(); if (R > 2.6) { cx.strokeStyle = "rgb(13 13 16 / .85)"; cx.stroke(); } }
  }
  const boxes = [[0, 0, W, PADM.t - 8]], clash = b => boxes.some(a => b[0] < a[2] && b[2] > a[0] && b[1] < a[3] && b[3] > a[1]); // no name under the buttons, or over another
  cx.textBaseline = "middle"; cx.lineJoin = "round";
  const is = o => MAP.sel && o.g === MAP.sel.g && (o.r || null) === (MAP.sel.r || null), mine = o => n.g && !n.idle && !o.r && o.g === n.g, tags = [];
  const tag = o => { cx.font = `600 13px ${FONT}`; const w = cx.measureText(o.name).width, left = o.X + 16 + w + 14 > W, x = left ? Math.max(4, o.X - 14 - w - 16) : o.X + 14; tags.push([o, x, w]); boxes.push([Math.min(x, o.X - 10), o.Y - 13, Math.max(x + w + 16, o.X + 10), o.Y + 13]); };
  for (const o of seen) if (is(o) || mine(o)) tag(o);
  const cap = Math.max(9, W * H / 5200), names = [];
  for (let i = seen.length - 1; i >= 0 && names.length < cap; i--) {
    const o = seen[i]; if (is(o) || mine(o) || o.X < 2 || o.X > W - 2 || o.Y > H) continue;
    const f = isExplore() && !o.r ? Math.min(15, Math.round(11 + (o.g.size - 100) / 12)) : 12, key = o.name + f; let w = nameW.get(key); if (w == null) { cx.font = `500 ${f}px ${FONT}`; nameW.set(key, w = cx.measureText(o.name).width); }
    const x = o.X + o.rr + 4 + w > W - 3 ? o.X - o.rr - 4 - w : o.X + o.rr + 4; if (x < 2) continue;
    const b = [x - 4, o.Y - f * .7, x + w + 4, o.Y + f * .7]; if (clash(b)) continue; boxes.push(b); names.push([o, x, f]);
  }
  cx.lineWidth = 3; cx.strokeStyle = "rgb(13 13 16 / .85)"; cx.fillStyle = "#f2f2f5";
  for (const [o, x, f] of names) { cx.font = `500 ${f}px ${FONT}`; cx.strokeText(o.name, x, o.Y); cx.fillText(o.name, x, o.Y); }
  for (const [o, x, w] of tags) { // the genre playing, and the one pressed: on its own colour
    cx.beginPath(); cx.arc(o.X, o.Y, 8, 0, 7); cx.fillStyle = o.color; cx.fill(); cx.lineWidth = 2.6; cx.strokeStyle = "#fff"; cx.stroke();
    cx.beginPath(); cx.roundRect(x, o.Y - 12, w + 16, 24, 12); cx.fillStyle = o.color; cx.fill(); cx.font = `600 13px ${FONT}`; cx.fillStyle = onColor(o.color); cx.fillText(o.name, x + 8, o.Y + .5);
  }
  $("mapFit").hidden = MAP.k < 1.3; $("mapWrap").classList.toggle("card", !!MAP.sel); MAP.seen = seen;
}
{ // one finger moves the map, two zoom it, a tap picks the nearest genre, two taps zoom in
  const pts = new Map(); let start = null, moved = false, v = [0, 0], last = 0, tapAt = 0, tapP = [0, 0], glide = 0;
  const at = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }, mid = () => { const [a, b] = [...pts.values()]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.hypot(a[0] - b[0], a[1] - b[1])]; };
  cv.addEventListener("pointerdown", e => { cancelAnimationFrame(glide); pts.set(e.pointerId, at(e)); try { cv.setPointerCapture(e.pointerId); } catch {} if (pts.size === 1) { start = at(e); moved = false; v = [0, 0]; last = performance.now(); } else moved = true; });
  cv.addEventListener("pointermove", e => {
    if (!pts.has(e.pointerId)) return; const p = at(e), was = pts.get(e.pointerId);
    if (pts.size === 2) { const a = mid(); pts.set(e.pointerId, p); const b = mid(); MAP.x += b[0] - a[0]; MAP.y += b[1] - a[1]; return zoomAt(b[0], b[1], MAP.k * b[2] / (a[2] || 1)); }
    if (!moved && Math.hypot(p[0] - start[0], p[1] - start[1]) < 8) return;
    const t = performance.now(), dt = Math.max(1, t - last); last = t; if (moved) v = [(p[0] - was[0]) / dt * .6 + v[0] * .4, (p[1] - was[1]) / dt * .6 + v[1] * .4];
    moved = true; pts.set(e.pointerId, p); MAP.x += p[0] - was[0]; MAP.y += p[1] - was[1]; clampMap(); drawMap();
  });
  const up = e => {
    if (!pts.delete(e.pointerId)) return; const p = at(e);
    if (e.type === "pointercancel" || pts.size) return;
    if (moved) { if (performance.now() - last > 60 || Math.hypot(...v) < .15) return; let t0 = performance.now(); const go = t => { const dt = Math.min(40, t - t0); t0 = t; MAP.x += v[0] * dt; MAP.y += v[1] * dt; clampMap(); drawMap(); v = v.map(x => x * .94 ** (dt / 16)); if (Math.hypot(...v) > .02) glide = requestAnimationFrame(go); }; glide = requestAnimationFrame(go); return; }
    if (Date.now() - tapAt < 320 && Math.hypot(p[0] - tapP[0], p[1] - tapP[1]) < 30) { tapAt = 0; return zoomAt(p[0], p[1], MAP.k * 2); }
    tapAt = Date.now(); tapP = p; let best = null, bd = 30;
    for (const o of MAP.seen || []) { const d = Math.hypot(o.X - p[0], o.Y - p[1]) - o.rr * .5; if (d <= bd) { bd = d; best = o; } }
    MAP.sel = best; mapCard(); drawMap(); mapTap = Date.now();
  };
  cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
}
$("mapFit").onclick = () => { MAP.k = 1; MAP.x = MAP.y = 0; drawMap(); };
$("mapCard").addEventListener("click", e => { if (Date.now() - mapTap < 400) { e.stopPropagation(); e.preventDefault(); } }, true); // the card comes up under the finger that chose the dot: that same tap must not press it
function mapCard() {
  const o = MAP.sel, box = $("mapCard"); box.hidden = !o; if (!o) return;
  const x = o.r || twins.get(o.g.i), from = !o.r && (extra(o.g).o || [])[0], albums = x && x.n ? plural(x.n, "album") : "";
  box.replaceChildren(hitRow({ ...(o.r ? rymHit(o.r) : genreHit(o.g)), sub: plus(o.r ? albums || "No albums yet" : albums ? "Songs and " + albums : "Songs", from ? BORN[from] || from : o.r ? "only on RYM" : o.g.families[0]) }));
}
function showOnMap(g, r) { // from a genre's page or a row
  closePage(true); hideHits(); world = "music"; exView = "map"; store.set("en-view", "map");
  if (isRym() && !r) r = twins.get(g.i); // there every dot is a genre of RYM's
  const shown = () => isRym() ? !!r && RYMMode.list().some(x => x.slug === r.slug) : r ? isExplore() && !changedExplore() : !!match[g.i];
  if (!shown()) { if (isRym() && r && rymAt.has(r.slug) && twins.get(g.i) === r) r = null; const was = isExplore() ? "" : MODES[S.mode][0]; setMode("explore"); if (!shown()) { clearFilters(); applyFilters(); } toast(was ? `${r ? r.name : g.genre} isn't in ${was} as it is set now, so the map shows all genres` : "The filters are off, so the map can show it"); }
  show("explore"); MAP.sel = { g, r: r || null }; const o = r && rymAt.get(r.slug); mapSize(); centreOn(g, Math.max(MAP.k, 5)); if (o) { MAP.x -= o.dx || 0; MAP.y -= o.dy || 0; } MAP.y -= 28; mapCard(); drawMap();
}
const changedExplore = () => !!(S.q || S.artist || S.fam.size || S.famX.size || S.reg.size || S.regX.size || Object.keys(S.range).length);
function clearFilters() { S.q = ""; S.artist = null; S.fam.clear(); S.famX.clear(); S.reg.clear(); S.regX.clear(); S.range = {}; S.like = null; S.qArtist = false; }

// ---- places: the countries, with what each has. Its page has the rest
const PL = window.EN_PLACES, BORN = PL.born;
let WMAP = null, mapAsked = null;
const loadMap = () => mapAsked ||= script("data/worldmap.js", () => WMAP = window.EN_WORLDMAP).catch(e => { mapAsked = null; throw e; });
const placeName = c => PL.names[c] || (WMAP && WMAP.c[c] ? WMAP.c[c][0] : PL.iso[c]) || "";
const placeCode = n => Object.keys(PL.iso).concat(WMAP ? Object.keys(WMAP.c) : []).find(c => placeName(c) === n) || "";
const bornIn = n => { const c = HIS && placeCode(n); return c ? G.filter(g => (hisOf(g).o || []).includes(c)) : []; };
const openPlace = c => openPage({ k: "in", id: BORN[c] || c });
function renderPlaces() {
  const box = $("placeWrap");
  if (!HIS || !WMAP || !IX) { box.replaceChildren(el("p", { className: "empty", textContent: "Looking around the world…" })); Promise.all([loadHistory(), loadMap(), loadIndex()]).then(() => { if (exView === "places") renderPlaces(); }, () => box.replaceChildren(el("p", { className: "empty", textContent: "Couldn't load the places. Try again in a moment." }))); return; }
  const at = new Map(), get = n => at.get(n) || at.set(n, { n, gs: [], s: 0 }).get(n), some = !isRym() && results.length < N;
  for (const g of G) if (isRym() ? twins.has(g.i) : !some || match[g.i]) for (const c of hisOf(g).o || []) { const n = placeName(c); if (n) get(n).gs.push(g); }
  if (!some && !isRym()) for (const x of IX.places.values()) if (x.n) get(x.name).s = x.n;
  const list = [...at.values()].sort((a, b) => b.gs.length - a.gs.length || b.s - a.s || a.n.localeCompare(b.n)), y = box.scrollTop;
  box.replaceChildren(el("p", { className: "quiet sIntro", textContent: `${plural(list.length, "place")}${some ? " with the genres shown" : isRym() ? " with RYM's genres" : ""}. Where genres began is from Wikidata, for those it knows a country for.` }), ...list.map(({ n, gs, s }) => {
    const top = gs.reduce((a, g) => !a || g.rank < a.rank ? g : a, null);
    return hitRow({ icon: "pin", color: top ? top.color : REALM_TINT.places, title: n, sub: plus(gs.length ? plural(gs.length, "genre") : "", s ? plural(s, "sound") : ""), open: () => openPage({ k: "in", id: n }), play: top ? () => { setNext("place", { place: n }); isRym() ? playRym(twins.get(top.i).slug, null) : startGenre(top); } : null });
  })); box.scrollTop = y;
}

// ---- the search box: genres, albums, artists, places and sounds together. Albums, places and sounds come from
// data/search.js, a small index of both archives
let IX = null, ixAsked = null;
function placesOf(at, sounds) { // every place with radio, sounds or instruments: { name, f, n }
  const m = new Map(), get = name => m.get(name) || m.set(name, { name, f: fold(name), n: 0 }).get(name);
  for (const [name] of at) get(name);
  for (const s of sounds) if (s.country) get(s.country).n++;
  return m;
}
const loadIndex = () => ixAsked ||= script("data/search.js", () => {
  const d = window.EN_SEARCH; window.EN_SEARCH = null;
  const rym = d.rym.map(l => { const [slug, name, play, n, near] = l.split("\t"); return { slug, name, f: fold(name), play: +play, n: +n, near }; });
  const albums = d.albums.map(l => { const [album, artist, year, play, ratings, in_] = l.split("\t"); return { album, artist, year, play: !!play, ratings: +ratings || 0, in_, f: fold(album), fa: fold(artist), get at() { return this.in_.split(",").map(x => { const [i, rank] = x.split(":"); return { g: rym[parseInt(i, 36)], rank: +rank }; }); } }; });
  const sounds = Object.entries(d.sounds).flatMap(([realm, list]) => list.map(l => { const [id, name, alt, top, n, country, says] = l.split("\t"); return { realm, id, name, alt, top, n: +n, country, says: says ? says.split(",") : [], f: fold(name), fa: fold(alt) }; }));
  return IX = { rym, albums, artists: Find.artistsOf(albums), sounds, places: placesOf(d.places, sounds) };
}).catch(e => { ixAsked = null; throw e; });
const albumKey = (slug, a) => { const f = s => String(s || "").toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/\s+/g, " ").trim(); return "a|" + slug + "|" + f(a.artist) + "|" + f(a.album); }; // as rym.js names it
const plus = (...t) => t.filter(Boolean).join(" · ");
const rymHit = (r, only) => ({ icon: "disc", color: rymColor(r.slug), title: r.name, sub: plus(only ? "Genre on RYM" : "Genre, albums only", plural(r.n, "album")), open: () => openRym(r.slug), play: (r._play ?? r.play) ? () => playRym(r.slug, null) : null, on: () => rymOn() && RYMMode.now().slug === r.slug, more: () => [keepRow(() => isFavRym(r.slug), r.name, () => rymGenreFav(r.slug))] });
const artistHit = a => ({ icon: "person", color: "#7a5283", title: a.n, sub: [...a.set].map(i => G[i].genre).slice(0, 3).join(", ") + (a.set.size > 3 ? ` and ${a.set.size - 3} more` : ""), open: () => openPage({ k: "who", id: a.n }), play: () => playArtist(G[[...a.set][0]], a.n) });
const soundHit = x => ({ icon: x.realm, color: REALM_TINT[x.realm], title: x.name, sub: plus(REALM_SAY[x.realm], x.top && x.top !== x.name ? x.top : "", x.alt && x.alt !== x.top && x.alt !== x.name ? x.alt : ""), open: () => Sounds.openFav({ r: x.realm, node: x.id }), play: () => Sounds.playNode(x.realm, x.id) });
const albumHit = (a, sub) => ({ icon: "disc", color: rymColor(a.at[0].g.slug), title: a.album, sub: sub || plus(a.artist, a.year), open: () => openPage({ k: "album", id: a.album, by: a.artist }), play: a.play ? () => playRym(a.at[0].g.slug, albumKey(a.at[0].g.slug, a)) : null, on: () => rymOn() && RYMMode.now().album === a.album });
const makerHit = a => { const x = byThem(a.f).find(y => y.play); return { icon: "person", color: "#7a5283", title: a.name, sub: plural(a.n, "album") + " on RYM", open: () => openPage({ k: "who", id: a.name }), play: x ? albumHit(x).play : null }; }; // someone known by their albums only
const placeHit = x => ({ icon: "pin", color: "#5f640c", title: x.name, sub: "Place: its music, radio and sounds", open: () => openPage({ k: "in", id: x.name }), play: () => playPage("in", x.name) });
function searchAll(raw) { // -> [{ name, rows, fit }], the best fitting kind first
  const q = fold(raw.trim()), only = isRym() && world === "music", out = [], genres = [], had = new Set(), byKnown = (a, b) => b.many - a.many, makers = !IX || !hasRym() ? [] : only ? IX.artists : IX.artists.filter(a => !findArtist(a.name));
  const add = (name, list) => { if (list.length) out.push({ name, rows: list.map(x => x[1]), fit: list[0][0] }); };
  if (!only) for (const [fit, g] of Find.best(G, q, ["text"], (a, b) => a.rank - b.rank, 5)) { had.add(EN_GENRES.key(g.genre)); genres.push([fit, genreHit(g)]); }
  if (IX && hasRym()) for (const [fit, r] of Find.best(IX.rym, q, ["f"], (a, b) => b.play - a.play, 6)) if (!had.has(EN_GENRES.key(r.name))) genres.push([fit + .5, rymHit(r, only)]);
  add("Genres", genres.sort((a, b) => a[0] - b[0]).slice(0, 5));
  let albums = IX && hasRym() ? Find.best(IX.albums, q, ["f", "fa"], (a, b) => b.ratings - a.ratings, 4) : []; if (IX && hasRym() && !albums.length) albums = Find.albumsBy(IX.albums, q, 4);
  add("Albums", albums.map(([fit, a]) => [fit + (Find.fits(a.f, q) === fit ? .2 : .4), albumHit(a)]));
  add("Artists", [...(only ? [] : Find.best(AL, q, ["f"], (a, b) => b.many - a.many || a.n.length - b.n.length, 4).map(([fit, a]) => [fit + .1, artistHit(a)])), ...Find.best(makers, q, ["f"], byKnown, 4).map(([fit, a]) => [fit + (only ? .1 : .15), makerHit(a)])].sort((a, b) => a[0] - b[0]).slice(0, 4));
  if (IX && !only) {
    add("Places", Find.best([...IX.places.values()], q, ["f"], (a, b) => b.n - a.n, 3).map(([fit, x]) => [fit + .3, placeHit(x)]));
    add("Sounds", Find.best(IX.sounds, q, ["f", "fa"], (a, b) => b.n - a.n, 6).map(([fit, x]) => [fit + (world === x.realm ? 0 : .6), soundHit(x)]));
  }
  if (!out.length && IX && (only || AL.length)) { // nothing by that name: one a slip of the finger away
    const near = (list, key, by, n, less, hit) => Find.near(list, q, key, by, n).map(([d, x]) => [d + less, hit(x)]);
    const l = [...(only ? near(IX.rym, "f", (a, b) => b.play - a.play, 4, 0, r => rymHit(r, only)) : [...near(G, "text", (a, b) => a.rank - b.rank, 3, 0, genreHit), ...near(AL, "f", byKnown, 4, .1, artistHit), ...near([...IX.places.values()], "f", (a, b) => b.n - a.n, 2, .3, placeHit), ...near(IX.sounds, "f", (a, b) => b.n - a.n, 2, .6, soundHit)]),
      ...near(makers, "f", byKnown, 3, .2, makerHit), ...(hasRym() ? near(IX.albums, "f", (a, b) => b.ratings - a.ratings, 3, .4, a => albumHit(a)) : [])];
    add("Did you mean", l.sort((a, b) => a[0] - b[0]).slice(0, 8));
  }
  return out.sort((a, b) => a.fit - b.fit);
}
let qTimer = 0, hitTurn = 0;
const genresNamed = q => { const gr = parseQuery(q); let n = 0; for (const g of G) if (gr.some(x => x.every(t => t.test(g.text) !== t.not))) n++; return n; };
function showHits() {
  const q = $("q").value.trim(), t = ++hitTurn, box = $("hits"); if (q.length < 2) return $("q").value ? void (box.hidden = true) : showRecent();
  const paint = () => {
    if (t !== hitTurn) return;
    const parts = searchAll(q), done = IX && AL.length, foot = [];
    if (world !== "music") foot.push(btn("btn wide", `Everything in ${REALM_SAY[world]} with “${q}”`, () => { hideHits(); Sounds.search(world, q); }, world));
    else { const n = isRym() ? RYMMode.all().filter(g => (g.name || "").toLowerCase().includes(q.toLowerCase())).length : genresNamed(q); if (done && isRym() && (!parts.length || parts[0].name === "Did you mean")) foot.push(btn("btn wide", "Look in all genres", () => { setMode("explore"); $("q").value = q; $("qClear").hidden = false; showHits(); }, "search")); if (n) foot.push(btn("btn wide", `Show only the ${plural(n, "genre")} with “${q}” in the name`, () => { hideHits(); S.q = q; refilter(); }, "filter")); }
    box.replaceChildren(...parts.flatMap(p => [el("h3", { textContent: p.name }), ...p.rows.map(hitRow)]), ...(parts.length ? [] : [el("p", { className: "empty", textContent: done ? `Nothing here is called “${q}”.` : "Searching…" })]), ...foot);
    box.hidden = false; markRows();
  };
  paint(); box.scrollTop = 0;
  if (!AL.length) loadArtists().then(paint, () => {});
  if (!IX) loadIndex().then(paint, () => {});
}
function showRecent() { // the box is empty: what you looked for before
  const l = Find.recent.list(), box = $("hits"); hitTurn++; if (!l.length) return void (box.hidden = true);
  box.replaceChildren(el("div", { className: "foot" }, el("h3", { textContent: "Your last searches" }), btn("link", "Forget them", () => { Find.recent.clear(); hideHits(); })),
    ...l.map(t => { const b = el("button", { className: "hit" }, el("i", { className: "tile" }, ic("clock")), el("span", {}, el("b", { textContent: t }))); b.onclick = () => { $("q").value = t; $("qClear").hidden = false; showHits(); }; return el("div", { className: "hrow" }, b); }));
  box.hidden = false; box.scrollTop = 0; $("qClear").hidden = false;
}
$("hits").addEventListener("click", e => { if ($("q").value && e.target.closest(".hrow button")) Find.recent.add($("q").value); }, true); // it led somewhere: kept
$("q").onfocus = () => { if (!$("q").value) showRecent(); };
function hideHits() { hitTurn++; clearTimeout(qTimer); $("hits").hidden = true; $("q").value = ""; $("qClear").hidden = true; $("q").blur(); }
$("q").oninput = () => { $("qClear").hidden = !$("q").value; clearTimeout(qTimer); qTimer = setTimeout(showHits, 160); };
$("qClear").onclick = () => { const again = !!$("q").value; hideHits(); if (again) $("q").focus(); };
$("q").addEventListener("keydown", e => { if (e.key === "Enter") { showHits(); $("q").blur(); } });
function pickArtist(a) { // from an artist's page: shows only this artist's genres, and plays them
  closePage(true); world = "music"; if (!isExplore()) setMode("explore"); clearFilters(); S.artist = a; applyFilters(); LW.scrollTop = 0; exView = "list"; show("explore");
  story = null; ctx = null; playArtist(G[[...a.set][0]], a.n);
}

// ---- order and filters
const SORTS = () => [
  ...(isWeird() ? [["Weirdest", "score", -1]] : isUnder() ? [["Most underground", "uscore", -1]] : []),
  ["Most popular", "popularity", -1], ["Least known", "popularity", 1], ["A to Z", "genre", 1], ["Oldest first", "year", 1], ["Newest first", "year", -1],
  ["Most energetic", "energy", -1], ["Calmest", "energy", 1], ["Most electric", "electric", -1], ["Most organic", "electric", 1], ["Bounciest", "bouncy", -1], ["Most atmospheric", "bouncy", 1], ["Most instrumental", "instrumental", -1], ["Most vocal", "instrumental", 1], ["Most varied", "dynamics", -1],
];
const sortName = () => isRym() ? (RYMMode.sorts().find(([k]) => k === RYMMode.sort()) || ["", "Order"])[1] : (SORTS().find(([, k, d]) => k === S.sort && d === S.dir) || ["Order"])[0];
$("sortBtn").onclick = () => sheet("Order", body => body.append(el("div", { className: "card" }, ...(isRym()
  ? RYMMode.sorts().map(([k, t]) => opt(null, t, "", () => { closeSheet(); RYMMode.setSort(k); $("sortBtn").textContent = sortName(); }, RYMMode.sort() === k))
  : SORTS().map(([t, k, d]) => opt(null, t, k === "year" ? "When it began, from Wikipedia and Wikidata. Undated ones last." : "", async () => {
    closeSheet();
    if (k === "year") { try { await loadHistory(); } catch { return toast("Couldn't load the dates."); } }
    S.sort = k; S.dir = d; sortResults(); LW.scrollTop = 0; renderExplore();
  }, S.sort === k && S.dir === d))))));
$("filterBtn").onclick = () => sheet(isExplore() ? "Filters" : MODES[S.mode][0], fillFilters, true);
const EN_KEY = s => String(s || "").toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/&/g, "and").replace(/[^\p{L}\p{N}]+/gu, "");
window.EN_GENRES = (() => { // for rym.js: Every Noise's genre that goes with a RYM genre, and its page
  let by = null;
  return {
    key: EN_KEY, byName: n => { if (!by) { by = new Map(); for (const g of G) if (!by.has(EN_KEY(g.genre))) by.set(EN_KEY(g.genre), g); } return by.get(EN_KEY(n)) || null; },
    of: x => (x.en && bySlug.get(x.en)) || null, show: g => openPage(g), take: x => { openRym(x.slug); return true; },
    same: x => { const o = rymAt.get(x.slug); return o && twins.get(o.g.i) === o.r ? o.g : null; }, heart: g => starGenre(g), kept: g => isFavG(g.slug), // one heart for a genre both have
  };
})();
Object.assign(window.EN_MUSIC, { artist: n => openPage({ k: "who", id: n }), album: (t, by) => openPage({ k: "album", id: t, by }), place: n => openPage({ k: "in", id: n }) }); // the names in RYM's lists
const changeAll = fn => v => { fn(v); refilter(); refill(); };
function facet(names, counts, inc, exc) { // first press keeps only these, second leaves them out, third clears
  return el("div", { className: "pills" }, ...names.filter(n => counts.get(n) || inc.has(n) || exc.has(n)).map(n => {
    const b = el("button", { className: exc.has(n) ? "no" : "" }, n, el("span", { className: "n", textContent: num(counts.get(n) || 0) }));
    b.setAttribute("aria-pressed", inc.has(n));
    b.onclick = changeAll(() => { if (inc.has(n)) { inc.delete(n); exc.add(n); } else if (exc.has(n)) exc.delete(n); else inc.add(n); });
    return b;
  }));
}
function fillFilters(body) {
  const reset = (fn, what) => btn("btn wide", "Reset " + what, changeAll(fn));
  if (isRym()) {
    body.append(el("h3", { textContent: "Narrow to" }), el("div", { className: "card" }, ...FLTS.map(([k, t]) => opt(null, k === "all" ? "Every RYM genre" : t, k === "all" ? "" : MODES[k][2], () => { rymFlt = k; store.set("en-rym-flt", k); refilter(); refill(); }, rymFlt === k))));
    body.append(el("h3", { textContent: "Which genres" }), el("div", { className: "card" }, ...RYMMode.tiers().map(([k, t, n, why]) => opt(null, `${t} · ${num(n)}`, why, () => { RYMMode.setTier(k); renderChips(); refill(); }, RYMMode.tier() === k))));
  } else if (isExplore()) {
    body.append(el("div", { className: "card" }, sw("Search songs and artists too", "Words match the genre's own song and artist", S.qArtist, changeAll(v => { S.qArtist = v; }))));
    body.append(el("h3", { textContent: "How it sounds" }), el("div", { className: "card" }, ...DIMS.map(d => {
      const r = S.range[d.k], v = !r ? "any" : r[0] <= 0 ? "lo" : "hi";
      return el("div", { className: "three" }, el("span", { textContent: d.name }), seg([["lo", d.lo], ["any", "Any"], ["hi", d.hi]], S.like ? "any" : v, changeAll(x => { if (S.like) { S.range = {}; S.like = null; } if (x === "any") delete S.range[d.k]; else S.range[d.k] = x === "lo" ? [0, stats[d.k].t1] : [stats[d.k].t2, 100]; })));
    })));
    body.append(el("h3", { textContent: "Families" }), facet([...DATA.families, UNTAGGED], famC, S.fam, S.famX));
    const regs = el("details", {}, el("summary", {}, el("h3", { textContent: `Regions${S.reg.size + S.regX.size ? ` (${S.reg.size + S.regX.size})` : ""}` })), facet([...DATA.regions, UNTAGGED], regC, S.reg, S.regX));
    regs.open = S.reg.size + S.regX.size > 0; body.append(regs);
    body.append(el("p", { className: "note", textContent: "Press a name once to keep only it, again to leave it out, a third time to clear it." }), reset(() => { S.fam.clear(); S.famX.clear(); S.reg.clear(); S.regX.clear(); S.range = {}; S.like = null; S.qArtist = false; S.artist = null; }, "filters"));
  } else if (isWeird()) {
    body.append(el("h3", { textContent: "What kind of weird" }), el("div", { className: "card" }, ...PRESETS.map(([t, w]) => opt(null, t, w.map((v, j) => v ? MEASURES[j].short : "").filter(Boolean).join(", "), changeAll(() => { WD.w = w.slice(); }), String(w) === String(WD.w)))));
    body.append(el("h3", { textContent: "How much each counts" }), el("div", { className: "card" }, ...MEASURES.map((m, j) => el("div", { className: "three" }, el("span", { textContent: m.name }), seg([[0, "Off"], [1, "1"], [2, "2"], [4, "Max"]], WD.w[j] === 3 ? 2 : WD.w[j], changeAll(v => { WD.w[j] = v; }))))));
    body.append(el("h3", { textContent: "Leave out" }), el("div", { className: "card" },
      sw("Traditions", "Folk, classical and traditional styles", WD.trad, changeAll(v => { WD.trad = v; })), sw("Mood and function music", "Sleep, study, workout, covers…", WD.stock, changeAll(v => { WD.stock = v; })),
      sw("Spoken word", "Comedy, poetry, audiobooks…", WD.spoken, changeAll(v => { WD.spoken = v; })), sw("Near the hits", "Sounds like the 300 most popular", WD.hits, changeAll(v => { WD.hits = v; })),
      sw("Heard already", plural(heard.size, "genre") + " played so far", WD.unheard, changeAll(v => { WD.unheard = v; }))));
    body.append(el("h3", { textContent: "Families left out" }), el("div", { className: "pills" }, ...DATA.families.map(f => { const b = btn("", f, changeAll(() => { WD.out.has(f) ? WD.out.delete(f) : WD.out.add(f); })); b.setAttribute("aria-pressed", WD.out.has(f)); return b; })));
    body.append(el("h3", { textContent: "How many" }), el("div", { className: "card" }, el("div", { className: "three" }, el("span", { textContent: "Show" }), seg([[100, "100"], [300, "300"], [1000, "1,000"], [N, "All"]], WD.n, changeAll(v => { WD.n = v; }))),
      el("div", { className: "three" }, el("span", { textContent: "Skip the most popular" }), seg([[0, "0"], [25, "25%"], [50, "50%"], [75, "75%"]], WD.skip, changeAll(v => { WD.skip = v; })))));
    body.append(reset(() => Object.assign(WD, WDEF()), "Weird"));
  } else if (isUnder()) {
    body.append(el("div", { className: "funnel" }, ...funnel.map(([t, n], i) => { const b = el("i"); b.style.width = Math.max(1, n / N * 100) + "%"; return el("div", { className: i === funnel.length - 1 ? "end" : "" }, el("span", { textContent: t }), el("b", { textContent: num(n) }), el("u", {}, b)); })));
    body.append(el("h3", { textContent: "Take out" }), el("div", { className: "card" }, ...UG.OUT.map(o => sw(o.name, `${num(outC[o.k] || 0)} genres`, UD.out.has(o.k), changeAll(v => { v ? UD.out.add(o.k) : UD.out.delete(o.k); })))));
    body.append(el("h3", { textContent: "Signs of underground" }), el("div", { className: "card" },
      sw("Its name says so", `${num(waysC.byName || 0)} genres`, UD.byName, changeAll(v => { UD.byName = v; })), sw("It sounds like ones that do", `${num(waysC.bySound || 0)} genres`, UD.bySound, changeAll(v => { UD.bySound = v; })),
      sw("A local scene", `${num(waysC.byScene || 0)} genres`, UD.byScene, changeAll(v => { UD.byScene = v; }))));
    body.append(el("h3", { textContent: "Words that count" }), el("div", { className: "pills" }, ...UG.SIGNS.map(s => { const b = el("button", {}, s.name, el("span", { className: "n", textContent: num(signC[s.k] || 0) })); b.setAttribute("aria-pressed", UD.signs.has(s.k)); b.onclick = changeAll(() => { UD.signs.has(s.k) ? UD.signs.delete(s.k) : UD.signs.add(s.k); }); return b; })));
    body.append(el("div", { className: "card" }, el("div", { className: "three" }, el("span", { textContent: "Skip the top" }), seg([[0, "0"], [500, "500"], [1500, "1,500"], [3000, "3,000"]], UD.skip, changeAll(v => { UD.skip = v; }))),
      el("div", { className: "three" }, el("span", { textContent: "Per family" }), seg([[20, "20"], [40, "40"], [100, "100"], [200, "Any"]], UD.cap, changeAll(v => { UD.cap = v; }))),
      el("div", { className: "three" }, el("span", { textContent: "Sounds-like needs" }), seg([[5, "5"], [10, "10"], [15, "15"]], UD.lean, changeAll(v => { UD.lean = v; }))),
      sw("Leave out what I've heard", "", UD.unheard, changeAll(v => { UD.unheard = v; }))));
    body.append(reset(() => Object.assign(UD, UDEF()), "Underground"));
  } else {
    body.append(el("h3", { textContent: "Kinds" }), el("div", { className: "card" }, ...GW.KINDS.map(x => sw(x.name, `${num(kindC[x.k] || 0)} genres`, GD.kinds.has(x.k), changeAll(v => { v ? GD.kinds.add(x.k) : GD.kinds.delete(x.k); })))));
    body.append(el("h3", { textContent: "Places" }));
    for (const [name, list] of GW.PLACES) {
      const picked = list.filter(p => GD.in.has(p)).length, c = list.reduce((s, p) => s + (placeC.get(p) || 0), 0);
      const d = el("details", {}, el("summary", {}, el("span", { className: "opt" }, el("span", {}, el("b", { textContent: name }), el("small", { textContent: picked ? `${picked} picked` : `${num(c)} genres` })))),
        el("div", { className: "pills" }, ...list.filter(p => placeC.get(p) || GD.in.has(p)).map(p => { const b = el("button", {}, p, el("span", { className: "n", textContent: num(placeC.get(p) || 0) })); b.setAttribute("aria-pressed", GD.in.has(p)); b.onclick = changeAll(() => { GD.in.has(p) ? GD.in.delete(p) : GD.in.add(p); }); return b; })));
      d.open = picked > 0; body.append(d);
    }
    body.append(el("div", { className: "card" }, el("div", { className: "three" }, el("span", { textContent: "Skip the top" }), seg([[0, "0"], [500, "500"], [1000, "1,000"], [2000, "2,000"]], GD.skip, changeAll(v => { GD.skip = v; }))),
      sw("Leave out what I've heard", "", GD.unheard, changeAll(v => { GD.unheard = v; }))), reset(() => Object.assign(GD, GDEF()), "World"));
  }
}

// ---------- pages, over whatever is open: a genre (Songs, Albums, Story, Similar), a genre only RYM has, an artist, an album,
// a place. Everything named on one opens its own page; Back goes through them
let pageStack = [], pageTab = store.get("en-tab", "songs"), artistN = 0, artistFor = null, artistSort = store.get("en-asort", "known"), freeOpen = false;
const pageNow = () => pageStack[pageStack.length - 1] || null, sameAs = (a, b) => a && b && a.k === b.k && a.g === b.g && a.slug === b.slug && a.id === b.id && (a.by || "") === (b.by || "");
function openPage(x) {
  const pg = x.genre ? { k: "genre", g: x } : { ...x }; closeSheet(); if (view === "explore" && !$("hits").hidden) $("q").blur();
  if (sameAs(pageNow(), pg)) Object.assign(pageNow(), pg.tab ? { tab: pg.tab } : {}); else pageStack.push(pg);
  $("page").hidden = false; renderPage(true); renderNow();
  if (pg.k !== "genre" && pg.k !== "rym") { const me = pageNow(); pageNeeds(pg.k).forEach(p => p.then(() => { if (pageNow() === me) renderPage(); }, () => {})); }
}
function closePage(all) { if (all) pageStack = []; else pageStack.pop(); if (!pageStack.length) { $("page").hidden = true; $("page").replaceChildren(); if (!all) { if (view === "explore") renderExplore(); if (view === "library") renderLibrary(); } } else renderPage(true); renderNow(); }
const goTo = o => openPage(o);
const pageNeeds = k => [loadIndex(), ...(hasRym() ? [rymIndex()] : []), ...(k === "album" ? [] : [loadHistory()]), ...(k === "who" ? [loadArtists()] : k === "in" ? [loadMap()] : [])];
// a genre of RYM's, from anywhere: its page, at an album of it if one is named
function openRym(slug, key) {
  return rymIndex().then(() => {
    const o = rymAt.get(slug), r = rymOf(slug); if (!r) return toast("That genre isn't in RYM's archive.");
    openPage(o && twins.get(o.g.i) === r ? { k: "genre", g: o.g, tab: "albums" } : { k: "rym", slug, tab: "albums" });
    if (key) RYMMode.full(slug).then(() => setTimeout(() => RYMMode.reveal(key), 50), () => {});
  }, e => toast(e.message));
}
function pageHead(d) { // { what, title, sub, color, play, say, on, heart, menu, map }
  const back = el("button", { className: "iconBtn", ariaLabel: "Back" }, ic("back")); back.onclick = () => closePage();
  const map = d.map ? el("button", { className: "iconBtn", ariaLabel: "Show it on the map" }, ic("map")) : null; if (map) map.onclick = d.map;
  const go = el("button", { className: "playPill", disabled: !d.play }, ic(d.on ? "pause" : "play"), el("span", {}, d.on ? "Pause" : "Play", d.on ? null : el("span", { className: "who", textContent: " " + (d.say || d.title) }))); go.onclick = d.play;
  const more = d.menu && d.menu.length ? el("button", { className: "iconBtn ring", ariaLabel: "More" }, ic("more")) : null; if (more) more.onclick = () => sheet(d.title, b => b.append(el("div", { className: "card" }, ...d.menu)));
  if (d.heart) d.heart.className = "iconBtn ring heart";
  const head = el("div", { className: "pHead" }, el("div", { className: "pTop" }, back, map), el("p", { className: "what", textContent: d.what }), el("h1", { textContent: d.title }), el("p", {}, ...d.sub), el("div", { className: "pActs" }, go, d.heart || null, more));
  if (d.color) { head.style.setProperty("--gc", d.color); head.style.setProperty("--gOn", onColor(d.color)); }
  return head;
}
function pageBar(head) { // Back and the name, once the header has scrolled away
  const back = el("button", { className: "iconBtn", ariaLabel: "Back" }, ic("back")), name = el("button", { className: "pBarName", textContent: head.querySelector("h1").textContent, title: "To the top" });
  back.onclick = () => closePage(); name.onclick = () => $("page").scrollTo({ top: 0, behavior: "smooth" });
  return el("div", { className: "pBar" }, el("div", {}, back, name));
}
const pastHead = () => { const h = $("page").querySelector(".pHead"); $("page").classList.toggle("past", !!h && $("page").scrollTop > h.offsetHeight + 4); };
$("page").addEventListener("scroll", pastHead, { passive: true });
const queueOpt = (title, sub, run, page) => opt("plus", "Add to the queue", queue.length ? `After ${plural(queue.length, "other")}` : "Plays when this one ends", () => { closeSheet(); addQueue({ title, sub, run, page }); });
function renderPage(top) {
  const pg = pageNow(), box = $("page"); if (!pg || box.hidden) return;
  const y = top ? 0 : box.scrollTop, stay = (head, ...rest) => { box.replaceChildren(head, pageBar(head), ...rest); box.scrollTop = y; pastHead(); markRows(); };
  if (pg.k === "genre") return genrePage(pg, stay); if (pg.k === "rym") return rymPage(pg, stay);
  const d = { who: whoPage, album: albumPage, in: placePage }[pg.k](pg), body = el("div", { className: "pBody" }, ...d.body.filter(Boolean));
  if (d.color) { body.style.setProperty("--gc", d.color); body.style.setProperty("--gOn", onColor(d.color)); }
  if (pg.k !== "album") d.heart = heartBtn(() => isFavP(pg.k, d.title), d.title, () => favPage(pg.k, d.title));
  if (d.play) d.menu = [queueOpt(d.title, d.what, d.play), ...(d.menu || [])];
  stay(pageHead(d), body);
}
function bornLine(g) { // when and where it began, else how well known it is
  const x = extra(g); if (!x.o && !x.y) return [`Number ${num(g.rank)} of ${num(N)} by popularity`];
  const places = (x.o || []).slice(0, 2).flatMap((c, i) => { const b = btn("nameLink", BORN[c] || c, () => openPlace(c)); return i ? [" and ", b] : [b]; });
  return ["Began ", ...(places.length ? ["in ", ...places] : []), ...(x.y ? [places.length ? ", " + x.y : "in " + x.y] : [])];
}
const lensLine = g => isUnder() && g.uscore != null && UC ? `Underground, ${Math.round(g.uscore)} of 100` : isWorld() && g.world ? `${g.kind} · ${g.places.join(", ")}` : isWeird() && g.score >= 0 ? `Weird, ${Math.round(g.score)} of 100` : "";
function pageTabs(tabs, cur, go) { const t = el("div", { className: "tabs", role: "tablist" }, ...tabs.map(([k, name]) => { const b = el("button", { textContent: name }); b.setAttribute("role", "tab"); b.setAttribute("aria-selected", k === cur); b.onclick = () => go(k); return b; })); return t; }
function toTab(pg, k) { // stays just under the header
  pg.tab = k; const box = $("page"), head = box.querySelector(".pHead"), at = head ? Math.min(box.scrollTop, head.offsetHeight) : 0; renderPage(); box.scrollTop = at;
}
const albumHost = (pg, slug) => { // RYM's albums and story, filled by rym.js and kept while the page is drawn again
  if (!pg.albums || RYMMode.pane() !== pg.albums) { pg.albums = el("div", { className: "rymPane" }); pg.story = el("div", { className: "rymPane" }); pg.mount = true; }
  return (body, cur) => { pg.albums.hidden = cur !== "albums"; pg.story.hidden = cur !== "story"; body.append(pg.albums, pg.story); return () => { if (pg.mount) { pg.mount = false; RYMMode.mountPane(slug, pg.albums, pg.story); } }; };
};
function genrePage(pg, stay) {
  const g = pg.g, tabs = [["songs", "Songs"], ...(hasRym() ? [["albums", "Albums"]] : []), ["story", "Story"], ["similar", "Similar"]], cur = tabs.some(([k]) => k === (pg.tab || pageTab)) ? pg.tab || pageTab : "songs";
  const on = playing === g && !rymOn() && !soundsOn(), x = twins.get(g.i), lens = lensLine(g); pg.tab = cur;
  if (hasRym() && !rymIx) rymIndex().catch(() => {});
  const head = pageHead({ what: "Genre", title: g.genre, sub: lens ? [lens] : bornLine(g), color: g.color, on: on && !isPaused(), play: () => { on ? play(g) : startGenre(g); renderPage(); }, heart: heartBtn(() => isFavG(g.slug), g.genre, () => starGenre(g)), map: () => showOnMap(g),
    menu: [queueOpt(g.genre, "Genre", () => startGenre(g), genreAt(g)), ...(x && x._play > 0 ? [opt("disc", "Play its albums", "From RateYourMusic's chart of it", () => { closeSheet(); playRym(x.slug, null); })] : []), opt("dice", "Something like it", "A genre close to it, at random", () => { closeSheet(); const l = similar(g, 12), n = l[Math.floor(Math.random() * l.length)]; startGenre(n); openPage(n); }), ...(isExplore() ? [] : [opt("no", "Not this", "Hides it and the 100 that sound closest", () => { closeSheet(); notThis(g); closePage(); })])] });
  const body = el("div", { className: "pBody" }); body.style.setProperty("--gc", g.color); body.style.setProperty("--gOn", onColor(g.color));
  let mount = null;
  if (cur === "songs") songsTab(g, body);
  else if (cur === "albums") {
    if (x) mount = albumHost(pg, x.slug)(body, cur);
    else if (!RYMMode.loaded() || !rymAt.size) { body.append(el("p", { className: "quiet", textContent: "Loading the albums…" })); rymIndex().catch(() => body.replaceChildren(el("p", { className: "quiet", textContent: "Couldn't load RYM's albums. Try again in a moment." }))); }
    else { const near = rymClose(g, 10); body.append(el("p", { className: "quiet", textContent: `RateYourMusic has no genre called ${g.genre}.` + (near.length ? " Its closest there:" : "") }), el("div", { className: "pills" }, ...near.map(r => btn("", r.name, () => openRym(r.slug))))); }
  }
  else if (cur === "story") { storyTab(g, body); if (x) mount = albumHost(pg, x.slug)(body, cur); } else similarTab(g, body);
  stay(head, pageTabs(tabs, cur, k => { pageTab = k; store.set("en-tab", k); toTab(pg, k); }), body);
  if (mount) mount();
}
function rymPage(pg, stay) { // a genre only RYM has: albums and words, no songs
  const r = rymOf(pg.slug), o = rymAt.get(pg.slug); if (!r) return closePage();
  const cur = ["albums", "story", "similar"].includes(pg.tab) ? pg.tab : "albums", on = rymOn() && RYMMode.now().slug === r.slug, color = rymColor(r.slug);
  const start = () => { on ? toggle() : playRym(r.slug, null); setTimeout(renderPage, 100); };
  const head = pageHead({ what: "Genre", title: r.name, sub: [plus(r.n ? plural(r.n, "album") : "No albums yet", "only on RateYourMusic")], color, on: on && RYMMode.now().playing, play: r._play > 0 ? start : null, heart: heartBtn(() => isFavRym(r.slug), r.name, () => rymGenreFav(r.slug)), map: o ? () => showOnMap(o.g, r) : null,
    menu: [...(r._play > 0 ? [queueOpt(r.name, "Genre", () => playRym(r.slug, null), rymAtPage(r.slug))] : []), opt("globe", "Open it on RYM", "", () => openOut("https://rateyourmusic.com/genre/" + r.slug + "/"))] });
  const body = el("div", { className: "pBody" }); let mount = null; body.style.setProperty("--gc", color); body.style.setProperty("--gOn", onColor(color));
  if (cur === "similar") { if (o) { const near = rymClose(o.g, 12, r); if (near.length) body.append(el("h3", { textContent: "Close to it on RYM" }), el("div", { className: "pills" }, ...near.map(x => btn("", x.name, () => openRym(x.slug))))); body.append(el("h3", { textContent: "Close to it, with songs" }), el("div", { className: "pills" }, ...[o.g, ...similar(o.g, 7)].map(g => btn("", g.genre, () => openPage(g))))); } }
  else mount = albumHost(pg, r.slug)(body, cur);
  stay(head, pageTabs([["albums", "Albums"], ["story", "Story"], ["similar", "Similar"]], cur, k => toTab(pg, k)), body);
  if (mount) mount();
}

// ---- an artist, an album, a place
let allOf = new Set(), allFor = null; // the lists of the open page shown whole
function part(name, list, n, make, wrap) { // a titled list, its first n until asked for all
  if (allFor !== pageNow()) { allFor = pageNow(); allOf = new Set(); }
  if (!list.length) return null;
  const all = allOf.has(name), more = list.length > n ? btn("link", all ? "Show fewer" : `All ${num(list.length)}`, () => { all ? allOf.delete(name) : allOf.add(name); renderPage(); }) : null;
  return el("section", {}, el("div", { className: "foot" }, el("h3", { textContent: name }), more), el("div", { className: wrap || "" }, ...(all ? list.slice(0, 300) : list.slice(0, n)).map(x => make(x))));
}
const pillFor = (title, small, fn) => { const b = el("button", {}, title, small ? el("span", { className: "n", textContent: small }) : null); b.onclick = fn; return b; };
const byThem = f => IX && hasRym() ? IX.albums.filter(a => a.fa === f || a.fa.includes(f) && a.fa.split(/ (?:&|and|with|feat\.?|x) | \/ |, /).includes(f)) : []; // the index has the best known first
function whoPage(pg) {
  const a = findArtist(pg.id), f = fold(pg.id), name = a ? a.n : pg.id, only = isRym(), gs = a && !only ? [...a.set].map(i => G[i]) : [], albums = byThem(f), g0 = gs[0];
  const h = HIS && gs.map(g => (hisOf(g).h || []).find(x => fold(x[0]) === f)).find(Boolean), rg = [...new Map(albums.flatMap(x => x.at.map(y => [y.g.slug, y]))).values()].sort((x, y) => x.rank - y.rank);
  if (g0 && !pg.songs) { pg.songs = []; const got = l => { pg.songs = l; pg.found = true; if (pageNow() === pg) renderPage(); }; loadSongs(g0).then(() => { const own = Find.once([g0, ...(g0.songs || [])].filter(x => !x.want && x.artist && Apple.norm(x.artist) === Apple.norm(name) && canHear(x)), x => x.track_id); if (!pg.found && own.length) { pg.songs = own; if (pageNow() === pg) renderPage(); } }, () => {}); artistSongs(g0, name).then(l => got(l.filter(canHear)), () => got(pg.songs)); } // their songs, from the first genre they are in
  const sub = plus(h ? "Started in " + h[1] : "", gs.length ? plural(gs.length, "genre") : "", albums.length ? `${plural(albums.length, "album")} on RYM` : ""), first = albums.find(x => x.play), q = encodeURIComponent(name), on = x => playing === g0 && !rymOn() && !soundsOn() && sameSong(x, g0);
  return { what: "Artist", title: name, sub: [sub || (IX && AL.length ? "Nothing more is known about them here" : "Looking them up…")], color: g0 ? g0.color : albums[0] ? rymColor(albums[0].at[0].g.slug) : "",
    play: g0 ? () => { setNext("artist"); playArtist(g0, name); } : first ? albumHit(first).play : null,
    menu: [a && isExplore() && opt("filter", "Show only their genres", "", () => { closeSheet(); pickArtist(a); }), opt("search", "Look for them on Spotify", "", () => openOut("https://open.spotify.com/search/" + q + "/artists")), opt("search", "Look for them on RYM", "", () => openOut("https://rateyourmusic.com/search?searchtype=a&searchterm=" + q))].filter(Boolean),
    body: [g0 && !pg.songs.length ? el("section", {}, el("h3", { textContent: "Songs" }), el("p", { className: "quiet", textContent: pg.found ? "No song of theirs could be found to play here." : "Finding their songs…" })) : part("Songs", pg.songs || [], 6, x => hitRow({ icon: "play", color: g0.color, title: x.track, sub: plus(x.album || (Apple.norm(x.artist) !== Apple.norm(name) ? "with " + x.artist : ""), x.via) || name, play: () => on(x) ? play(g0) : loadSongs(g0).then(() => playBy(g0, { ...x, of: name })), on: () => on(x), heart: songHeart({ ...songOf(x), g: g0.slug }) })),
      part("Albums", albums, 6, x => hitRow(albumHit(x, plus(x.fa === f ? "" : x.artist, x.year) || "Album"))),
      only ? part("Where they rank", rg, 12, y => pillFor(y.g.name, "#" + y.rank, () => openRym(y.g.slug)), "pills") : part("Genres", gs, 16, g => pillFor(g.genre, "", () => openPage(g)), "pills")] };
}
function albumPage(pg) {
  const f = fold(pg.id), fa = fold(pg.by), x = IX && (IX.albums.find(a => a.f === f && a.fa === fa) || IX.albums.find(a => a.f === f && (!fa || a.fa.includes(fa)))), who = pg.by ? btn("nameLink", pg.by, () => openPage({ k: "who", id: pg.by })) : "";
  if (!x) return { what: "Album", title: pg.id, say: "it", sub: [who], body: [el("p", { className: "quiet", textContent: IX ? "This album isn't in RYM's archive." : "Loading the album…" })] };
  const top = x.at[0].g, key = albumKey(top.slug, x), ready = hasRym() && RYMMode.loaded() && rymAt.size, info = ready && RYMMode.about(top.slug, key);
  if (ready && !info && !pg.asked) { pg.asked = true; RYMMode.full(top.slug).then(() => { if (pageNow() === pg) renderPage(); }, () => {}); }
  const ranks = x.at.slice().sort((a, b) => a.rank - b.rank), best0 = ranks[0], more = byThem(x.fa).filter(a => a !== x), near = IX.albums.map(a => a !== x && a.fa !== x.fa && [a, a.at.find(y => y.g === best0.g)]).filter(y => y && y[1]).sort((a, b) => a[1].rank - b[1].rank);
  const on = rymOn() && RYMMode.now().album === x.album;
  return { what: "Album", title: x.album, say: "it", sub: ["By ", who, ...(x.year ? [" · " + x.year] : [])], color: rymColor(top.slug), on: on && RYMMode.now().playing, play: x.play ? () => { on ? toggle() : playRym(top.slug, key); setTimeout(renderPage, 100); } : null, heart: info ? info.star : null,
    body: [info ? info.box : null, part("Where it ranks on RYM", ranks, 12, y => pillFor(y.g.name, "#" + y.rank, () => openRym(y.g.slug, albumKey(y.g.slug, x))), "pills"),
      part("More by " + x.artist, more, 4, a => hitRow(albumHit(a, a.year || "Album"))), part("Also at the top of " + best0.g.name, near.slice(0, 40), 5, ([a, y]) => hitRow(albumHit(a, plus(a.artist, "#" + y.rank)))),
      el("p", { className: "note", textContent: "Ranks and ratings from RateYourMusic, as the Wayback Machine archived its charts." })] };
}
function placePage(pg) {
  const n = pg.id, only = isRym(), born = bornIn(n).filter(g => !only || twins.has(g.i)), known = born.slice().sort((a, b) => a.rank - b.rank), g0 = known[0];
  const inOrder = born.map(g => [g, hisOf(g).y || 0]).sort((a, b) => (a[1] || 9999) - (b[1] || 9999) || a[0].rank - b[0].rank);
  const here = IX && !only ? IX.sounds.filter(s => s.country === n) : [], of = r => here.filter(s => s.realm === r), radio = of("places"), slugs = new Set(born.map(g => twins.get(g.i)).filter(Boolean).map(x => x.slug)), seen = new Set();
  const albums = IX && hasRym() ? IX.albums.filter(a => a.at.filter(y => slugs.has(y.g.slug)).length * 2 >= a.at.length && !seen.has(a.fa) && seen.add(a.fa)).slice(0, 60) : [], first = albums.find(a => a.play);
  const says = new Map(); for (const s of radio) for (const l of s.says) says.set(l, (says.get(l) || 0) + 1);
  const langs = IX ? [...says].sort((a, b) => b[1] - a[1]).map(([l]) => IX.sounds.find(s => s.realm === "languages" && s.name === l)).filter(Boolean) : [], sound = s => hitRow({ ...soundHit(s), sub: s.realm === "places" ? plus("Radio", s.alt) : plus(s.top, s.realm === "instruments" ? s.alt : "") });
  const sub = plus(born.length ? plural(born.length, "genre") : "", radio.length ? plural(radio.length, "station") : "", of("instruments").length ? plural(of("instruments").length, "instrument") : "", of("earth").length ? plural(of("earth").length, "recording") : "");
  return { what: "Place", title: n, sub: [sub || (HIS && WMAP && IX ? "Nothing from here yet" : "Looking around…")], color: g0 ? g0.color : REALM_TINT.places,
    play: only ? (first ? albumHit(first).play : null) : g0 ? () => { startGenre(g0); setNext("place", { place: n }); } : radio[0] ? () => Sounds.playNode("places", radio[0].id) : null,
    body: [part("Genres that began here", inOrder, 12, ([g, y]) => pillFor(g.genre, y || "", () => only ? openRym(twins.get(g.i).slug) : openPage(g)), "pills"), part("Albums from those genres", albums, 4, a => hitRow(albumHit(a, plus(a.artist, a.year)))),
      part("On the radio", radio, 4, sound), part("Languages on its radio", langs, 12, s => pillFor(s.name, "", () => Sounds.openFav({ r: s.realm, node: s.id })), "pills"), part("Instruments from here", of("instruments"), 4, sound), part("Recorded here", of("earth"), 4, sound),
      el("p", { className: "note", textContent: "Where genres began is from Wikidata, for the genres it knows a country for." })] };
}

// ---- a genre's songs: one artist a row, the ones Every Noise puts first at the top
function songsTab(g, body) {
  if (!isExplore() && !isRym()) {
    const to = stepOf(g), [t, icon, none] = STEP[S.mode], go = btn("btn wide", to ? `${t}: ${to.genre}` : none, () => { startGenre(to); openPage(to); }, icon); go.disabled = !to; body.append(go);
  }
  const box = el("div"); body.append(box);
  if (!g.songs || !HIS) { box.append(el("p", { className: "quiet", textContent: "Loading its songs…" })); Promise.all([loadSongs(g), loadHistory().catch(() => {})]).then(() => { const p = pageNow(); if (p && p.g === g) renderPage(); }); }
  else songList(g, box);
  const free = el("details", {}, el("summary", {}, el("h3", { textContent: "Free full releases" })), el("div", { className: "freeBody" }));
  free.open = freeOpen; free.ontoggle = () => { freeOpen = free.open; if (free.open) fillFree(g, free.lastChild); };
  body.append(free); if (freeOpen) fillFree(g, free.lastChild);
}
function artistRows(g) {
  const rows = new Map(), keys = new Set((g.keys || []).map(Apple.norm)), years = new Map((hisOf(g).h || []).map(([a, y]) => [Apple.norm(a), y]));
  const add = (a, song) => { const k = Apple.norm(a || ""); if (!k || g.none && g.none.has(a)) return; const r = rows.get(k); if (r) { r.song ||= song; return; } rows.set(k, { a, song, key: keys.has(k), year: years.get(k) }); };
  for (const s of g.songs) if (s.via !== "free release") add(s.want ? s.artist : artistOf(s), s.want ? null : s);
  for (const a of [...(g.keys || []), ...(g.others || [])]) add(a, null);
  return [...rows.values()];
}
const songHeart = s => heartBtn(() => isFavS(s), `“${s.t}”`, () => likeSong(s));
function songList(g, box) {
  const rows = artistRows(g), dated = rows.filter(r => r.year).length, old = artistSort === "old" && dated >= 3, cur = playing === g ? Apple.norm(artistOf(g)) : "";
  if (old) rows.sort((x, y) => (x.year || 1e4) - (y.year || 1e4));
  if (artistFor !== g) { artistFor = g; artistN = 0; } // another genre starts short again
  const at = rows.findIndex(r => Apple.norm(r.a) === cur), first = Math.max(12, at + 1), some = rows.slice(0, Math.max(first, artistN)), left = rows.length - some.length, live = playing === g && !rymOn() && !soundsOn();
  if (dated >= 3) box.append(el("div", { className: "foot" }, el("small", { className: "quiet", textContent: plural(rows.length, "artist") }), seg([["known", "Best known"], ["old", "Oldest"]], artistSort, v => { artistSort = v; store.set("en-asort", v); GistSync.changed(); renderPage(); })));
  const mine = !!story && story.g === g;
  if (rows.length > 1) box.append(btn("btn wide", mine ? "Stop going down the list" : old ? "Play its history, oldest first" : "Play one song by each", () => { if (mine) { story = null; renderPage(); renderNow(); } else startStory(g, rows.map(r => r.a)); }, mine ? "x" : old ? "clock" : "play"));
  const ul = el("ul", { className: "list" });
  for (const r of some) {
    const song = live && Apple.norm(r.a) === cur ? { ...songNowOf(g) } : r.song, me = live && Apple.norm(r.a) === cur, li = el("li", { className: me ? "on" : "" }), s = song && { ...songOf(song), g: g.slug };
    const b = el("button", { className: "main" }, el("i", { className: "pi" }, ic(me && !isPaused() ? "pause" : "play")), el("span", {}, el("b", { textContent: song ? song.track : r.a }), el("small", { textContent: plus(song ? r.a : "a song is found when you play it", old && r.year ? r.year : "") })));
    const start = () => { if (story && story.g === g) story = null; const n = r.song ? g.songs.indexOf(r.song) : -1; ctx = null; n >= 0 && canHear(r.song) ? playSong(g, n) : playArtist(g, r.a); };
    b.onclick = () => me ? play(g) : start();
    const h = { title: song ? song.track : r.a, sub: r.a, play: start, more: () => [...(s ? [keepRow(() => isFavS(s), `“${s.t}”`, () => likeSong(s))] : []), opt("person", r.a, "The artist's page: songs, albums and genres", () => openPage({ k: "who", id: r.a })), opt("next", "Stay with them", "More of their songs follow", () => { closeSheet(); setNext("artist"); if (!me) playArtist(g, r.a); })] };
    li._hold = () => h; const more = el("button", { className: "tog", ariaLabel: "More: " + h.title }, ic("more")); more.onclick = () => rowSheet(h);
    li.append(b, ...(s ? [songHeart(s)] : []), more); ul.append(li);
  }
  box.append(ul);
  if (left > 0 || some.length > first) box.append(el("div", { className: "foot" }, left > 0 ? btn("link", `Show ${Math.min(20, left)} more`, () => { artistN = some.length + 20; renderPage(); }) : null, some.length > first ? btn("link", "Show fewer", () => { artistN = 0; renderPage(); }) : null));
}
const songNowOf = g => ({ track: g.track, artist: g.artist, track_id: g.track_id, preview: g.preview, url: g.url, via: g.via });
function fillFree(g, box) {
  box.replaceChildren(el("p", { className: "quiet", textContent: "Looking on the Internet Archive…" }));
  Archive.releases(g.genre).then(({ list }) => {
    if (!box.isConnected) return;
    if (!list.length) return box.replaceChildren(el("p", { className: "quiet", textContent: `Nothing in the netlabels collection is tagged “${g.genre}”.` }));
    const ul = el("ul", { className: "list" });
    for (const r of list.slice(0, 10)) { const on = playing === g && g.page === r.page, b = el("button", { className: "main" }, el("i", { className: "pi" }, ic(on && !isPaused() ? "pause" : "play")), el("span", {}, el("b", { textContent: r.title }), el("small", { textContent: [r.by, r.year, r.cc ? r.cc[1] ? "CC " + r.cc[1].toUpperCase() : "public domain" : ""].filter(Boolean).join(", ") }))); b.onclick = () => on ? play(g) : playRelease(g, r); ul.append(el("li", { className: on ? "on" : "" }, b)); }
    box.replaceChildren(ul);
  }, () => { if (box.isConnected) box.replaceChildren(el("p", { className: "quiet", textContent: "Couldn't reach the Internet Archive." })); });
}
const meter = (name, v, note) => { const i = el("i"); i.style.width = (v ?? 0) + "%"; return el("div", { className: "meter" }, el("span", {}, name, note ? el("small", { textContent: note }) : null), el("u", {}, i), el("b", { textContent: v == null ? "–" : Math.round(v) })); };
const genreLinks = window.GenreLinks ? GenreLinks.make(() => G, o => o.genre) : t => [t];
const linked = (t, g) => genreLinks(t, o => goTo(o), g); // genres named in the About text open their page
function storyTab(g, body) {
  if (isWeird() && g.score != null) body.append(el("h3", { textContent: "Why it doesn't fit" }), el("ul", { className: "why" }, ...reasons(g).map(t => el("li", { textContent: t }))), ...MEASURES.map(m => meter(m.name, g[m.k])));
  if (isUnder() && UC) body.append(el("h3", { textContent: match[g.i] ? "Why it's here" : "Why it's not in the list" }), el("ul", { className: "why" }, ...underReasons(g).map(t => el("li", { textContent: t }))), ...UM.map(m => meter(m.name, g[m.k])));
  if (isWorld() && worldDone) body.append(el("h3", { textContent: match[g.i] ? "Why it's here" : "Why it's not in the list" }), el("ul", { className: "why" }, ...worldReasons(g).map(t => el("li", { textContent: t }))));
  const x = extra(g), born = [x.y ? "in " + x.y : "", x.o ? "in " + names(x.o) : ""].filter(Boolean).join(", "), about = [];
  if (x.d) about.push(el("p", {}, ...linked(x.d[0].toUpperCase() + x.d.slice(1) + (/[.!?]$/.test(x.d) ? "" : "."), g)));
  const h = hisOf(g);
  if (h.c) about.push(el("p", { textContent: "Began: " + h.c + "." })); else if (born) about.push(el("p", { textContent: `Began ${born}.` }));
  if (x.p) about.push(el("p", {}, ...linked(`A kind of ${names(x.p)}.`, g)));
  if (about.length) body.append(el("h3", { textContent: "About it" }), el("div", { className: "about" }, ...about));
  const tree = el("div"); body.append(tree);
  if (!HIS) { loadHistory().then(() => { const p = pageNow(); if (p && p.g === g && p.tab === "story") renderPage(); }, () => {}); }
  else {
    const item = v => typeof v !== "number" ? el("span", { textContent: v }) : btn("", G[v].genre, () => goTo(G[v]));
    const row = (label, list) => list && list.length ? [el("dt", { textContent: label }), el("dd", { className: "pills" }, ...list.map(item))] : [];
    const up = [...row("Grew out of", h.f), ...row("A kind of", h.p)], down = [...row("Led to", h.l), ...row("Its own styles", h.k), ...row("Fusions", h.u)];
    if (up.length || down.length) tree.append(el("h3", { textContent: "Family tree" }), el("dl", { className: "tree" }, ...up, el("dt", { textContent: "This" }), el("dd", { className: "me" }, el("strong", { textContent: g.genre })), ...down), el("p", { className: "note", textContent: "From Wikipedia's fact boxes (CC BY-SA) and Wikidata. Names in a dashed outline aren't among the genres here." }));
    if (!about.length && !up.length && !down.length && isExplore()) tree.append(el("p", { className: "quiet", textContent: "Nothing is known yet about where this genre came from. Similar shows what sounds like it." }));
  }
  const link = (t, href) => { const a = el("a", { textContent: t, href }); a.onclick = e => { e.preventDefault(); openOut(href); }; return a; };
  body.append(el("div", { className: "links" }, link("Its artists on Every Noise", `https://everynoise.com/engenremap-${g.slug}.html`), x.w ? link("On Wikipedia", "https://en.wikipedia.org/wiki/" + encodeURIComponent(x.w)) : x.q ? link("On Wikidata", "https://www.wikidata.org/wiki/" + x.q) : null));
}
function similar(g, n) { return G.filter(o => o !== g).map(o => [o, SOUND.reduce((s, d) => s + ((o[d] - g[d]) / stats[d].sd) ** 2, 0)]).sort((a, b) => a[1] - b[1]).slice(0, n).map(x => x[0]); }
function similarTab(g, body) {
  body.append(el("h3", { textContent: "How it sounds, 0 to 100" }), ...DIMS.map(d => meter(d.name, g[d.k], `${d.lo} – ${d.hi}`)));
  if (isExplore()) body.append(btn("btn wide", "Show only genres like this", () => {
    clearFilters(); if (exView === "places") exView = "list";
    for (const d of SOUND) S.range[d] = [Math.max(0, Math.floor(g[d] - stats[d].sd * .5)), Math.min(100, Math.ceil(g[d] + stats[d].sd * .5))];
    S.like = g.genre; world = "music"; applyFilters(); show("explore"); LW.scrollTop = 0;
  }));
  const pills = (title, list) => list.length ? [el("h3", { textContent: title }), el("div", { className: "pills" }, ...list.map(o => btn("", o.genre, () => goTo(o))))] : [];
  body.append(...pills("Sounds closest", similar(g, 10)));
  const x = extra(g);
  body.append(...pills("Related on Every Noise", (x.s || []).map(i => G[i])), ...pills("Its opposite", (x.x || []).map(i => G[i])));
  const tags = [...g.families.map(f => [f, () => { S.fam.clear(); S.famX.clear(); S.fam.add(f); }]), ...g.regions.map(r => [r, () => { S.reg.clear(); S.regX.clear(); S.reg.add(r); }])];
  if (tags.length) body.append(el("h3", { textContent: "Its tags" }), el("div", { className: "pills" }, ...tags.map(([t, fn]) => btn("", t, () => { if (!isExplore()) setMode("explore"); clearFilters(); fn(); applyFilters(); world = "music"; if (exView === "places") exView = "list"; show("explore"); LW.scrollTop = 0; }))));
}

// ---------- the Library: everything you kept, whatever it is, as one list with a kind and a search; what you heard, day by
// day; and genres you haven't heard that sound like them. RYM's are kept by lib/rym.js ("en-rym-favs"), the sounds' by
// sounds.js ("en-realm-favs"), artists and places here ("en-fav-pages", as on the website)
let libTab = "saved", libKind = "all", libQ = "", histN = 60;
for (const k of ["saved", "history", "foryou"]) $("lib-" + k).onclick = () => { libTab = k; histN = 60; renderLibrary(); $("libBody").scrollTop = 0; };
const LIB_KINDS = [["all", "Everything"], ["songs", "Songs"], ["genres", "Genres"], ["albums", "Albums"], ["artists", "Artists"], ["sounds", "Sounds"], ["places", "Places"]];
const libFold = s => String(s || "").toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "");
let favP = store.get("en-fav-pages", []); // artists and places: { k: "who|name" or "in|name", n: name }
const pageKey = (k, n) => k + "|" + fold(n), isFavP = (k, n) => favP.some(f => f.k === pageKey(k, n));
function favPage(k, n) {
  const on = isFavP(k, n), key = pageKey(k, n); favP = on ? favP.filter(f => f.k !== key) : [{ k: key, n }, ...favP]; store.set("en-fav-pages", favP);
  GistSync.changed(); toast(on ? `Took ${n} out of your Library` : `Kept ${n} in your Library`, on && (() => { if (!isFavP(k, n)) { favPage(k, n); redraw(); } })); renderLibList();
}
const rymTail = k => k[0] === "a" ? "a|" + k.split("|").slice(2).join("|") : k; // one heart an album, whichever genre's chart it was kept from
const keptIn = (key, f) => store.get(key, []).some(x => rymTail(x.k) === rymTail(f.k));
function keepIn(key, f, name) { // a RYM or Sounds favorite in or out, and its own code told
  const l = store.get(key, []), on = keptIn(key, f); store.set(key, on ? l.filter(x => rymTail(x.k) !== rymTail(f.k)) : [f, ...l]);
  GistSync.changed(); dispatchEvent(new CustomEvent("en-favs", { detail: { from: "library" } })); toast(on ? `Took ${name} out of your Library` : `Kept ${name} in your Library`, on && (() => { if (!keptIn(key, f)) { keepIn(key, f, name); redraw(); } })); renderLibList(); renderNow();
}
const isFavRym = slug => { const o = rymAt.get(slug); return o && twins.get(o.g.i) === o.r ? isFavG(o.g.slug) : keptIn("en-rym-favs", { k: "g|" + slug }); };
const rymGenreFav = slug => { const o = rymAt.get(slug), r = rymOf(slug); o && twins.get(o.g.i) === o.r ? starGenre(o.g) : r && keepIn("en-rym-favs", { k: "g|" + slug, slug, name: r.name }, r.name); };
addEventListener("en-favs", e => { if (view === "library" && !(e.detail && e.detail.from === "library")) renderLibList(); });
const dayName = t => { const d = new Date(t), now = new Date(), day = 864e5, z = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(), n = Math.round((z(now) - z(d)) / day); return n === 0 ? "Today" : n === 1 ? "Yesterday" : n < 7 ? d.toLocaleDateString("en", { weekday: "long" }) : d.toLocaleDateString("en", { day: "numeric", month: "long", year: d.getFullYear() === now.getFullYear() ? undefined : "numeric" }); };
const songLib = (s, down) => { const g = bySlug.get(s.g), on = () => !!playing && !rymOn() && !soundsOn() && songKey(songOf(playing)) === songKey(s); // down: plays on down the list it is in
  return { kind: "songs", icon: "wave", color: g ? g.color : "", title: s.t, sub: plus("Song", s.a), find: g ? g.genre : "", play: () => on() && !asNew ? play(playing) : down && !asNew ? down() : playStored(s), on, heart: songHeart(s), s, more: () => [opt("person", s.a, "The artist's page", () => openPage({ k: "who", id: s.a })), ...(g ? [opt("map", g.genre, "The genre's page", () => openPage(g))] : [])] }; };
const albumLib = f => { const a = IX && IX.albums.find(x => x.f === fold(f.album) && x.fa === fold(f.artist || "")), k = f.k && f.k[0] === "a" ? f.k : albumKey(f.slug, f);
  return { kind: "albums", icon: "disc", color: rymColor(f.slug), title: f.album || "Untitled", sub: plus("Album", f.artist), find: f.name, open: a ? () => openPage({ k: "album", id: a.album, by: a.artist }) : () => openRym(f.slug, k), play: () => playRym(f.slug, k), on: () => rymOn() && rymTail(RYMMode.favKey()) === rymTail(k), heart: heartBtn(() => keptIn("en-rym-favs", { k }), f.album || "it", () => keepIn("en-rym-favs", { k, slug: f.slug, name: f.name, album: f.album || "", artist: f.artist || "", year: f.year || "", art: f.art || "" }, `“${f.album || "Untitled"}”`)) }; };
const soundLib = f => ({ kind: "sounds", icon: REALM_SAY[f.r] ? f.r : "wave", color: REALM_TINT[f.r], title: f.title || "Untitled", sub: plus(REALM_SAY[f.r] || f.r, f.play ? f.by : "a whole group"), open: () => Sounds.openFav({ ...f, play: "" }), play: () => f.play ? Sounds.playFav(f) : Sounds.playNode(f.r, f.node), on: () => soundsOn() && Sounds.now().key === f.k, heart: heartBtn(() => keptIn("en-realm-favs", f), f.title || "it", () => keepIn("en-realm-favs", f, f.title || "it")) });
function savedRows() { // every kept thing as a row, newest first in its kind
  const rym = store.get("en-rym-favs", []), both = new Set(favG);
  const gs = favG.map(k => bySlug.get(k)).filter(Boolean).map(g => ({ ...genreHit(g), kind: "genres", sub: plus("Genre", g.families[0]), find: [...g.families, ...g.regions].join(" "), heart: heartBtn(() => isFavG(g.slug), g.genre, () => starGenre(g)) }));
  const rg = rym.filter(f => f.album == null).filter(f => { const o = rymAt.get(f.slug); return !(o && twins.get(o.g.i) === o.r && both.has(o.g.slug)); }).map(f => ({ kind: "genres", icon: "disc", color: rymColor(f.slug), title: f.name, sub: "Genre · RYM", open: () => openRym(f.slug), play: () => playRym(f.slug, null), heart: heartBtn(() => keptIn("en-rym-favs", f), f.name, () => keepIn("en-rym-favs", f, f.name)) }));
  const pages = (k, kind, icon, color, sub) => favP.filter(f => f.k.startsWith(k + "|")).map(f => ({ kind, icon, color, title: f.n, sub, open: () => openPage({ k, id: f.n }), play: () => playPage(k, f.n), heart: heartBtn(() => isFavP(k, f.n), f.n, () => favPage(k, f.n)) }));
  return { songs: favS.map((s, n) => songLib(s, () => playList("Saved songs", favS.slice(), n))), genres: [...gs, ...rg], albums: rym.filter(f => f.album != null).map(albumLib), artists: pages("who", "artists", "person", "#7a5283", "Artist"), sounds: store.get("en-realm-favs", []).map(soundLib), places: pages("in", "places", "pin", "#5f640c", "Place") };
}
function playPage(k, n) { // an artist or a place, without opening its page
  const fresh = asNew; // from the queue: still so once its page is ready
  Promise.all(pageNeeds(k)).then(() => { const d = { who: whoPage, in: placePage }[k]({ k, id: n, songs: [] }); d.play ? (fresh ? anew(d.play) : d.play()) : toast(`Nothing of ${n} plays here yet.`); }, () => toast("Couldn't load that. Try again in a moment."));
}
function mixed(lists) { const out = []; for (let i = 0; lists.some(l => i < l.length); i++) for (const l of lists) if (i < l.length) out.push(l[i]); return out; } // a bit of each kind in turn
function playSaved() { // one after another, in a new order each time
  const rows = savedRows(), list = [...rows.songs.map(x => ({ ...x, play: () => playStored(x.s) })), ...rows.genres, ...rows.albums, ...rows.artists, ...rows.places].filter(x => x.play).sort(() => Math.random() - .5); // a sound plays on by itself: those come last
  queue = [...list, ...rows.sounds].map(x => ({ title: x.title, sub: x.kind === "songs" ? x.s.a : x.sub.split(" · ")[0], run: x.play })); if (!keep) setKeep(true); runQueue(); show("now");
}
function renderLibrary() {
  for (const k of ["saved", "history", "foryou"]) $("lib-" + k).setAttribute("aria-pressed", k === libTab);
  const box = $("libBody"), y = box.scrollTop;
  if (hasRym() && !rymIx) rymIndex().catch(() => {}); if (!IX) loadIndex().then(() => { if (view === "library") renderLibList(); }, () => {});
  if (libTab === "saved") {
    const q = el("input", { type: "search", placeholder: "Search your Library", value: libQ, autocomplete: "off", enterkeyhint: "search" }); q.oninput = () => { libQ = q.value; renderLibList(); };
    box.replaceChildren(el("div", { id: "libKinds", className: "chips libKinds" }), btn("btn primary wide", "Play everything saved", playSaved, "play"), el("label", { className: "find libFind" }, ic("search"), q), el("div", { id: "libList" }), btn("link", "Bring your Library over from the website", importSheet));
    renderLibList();
  } else if (libTab === "history") renderHistory(box); else renderFor(box);
  box.scrollTop = y; markRows();
}
function renderLibList() {
  const box = $("libList"), kinds = $("libKinds"); if (!box || view !== "library" || libTab !== "saved") return;
  const rows = savedRows(), t = libFold(libQ.trim()), n = k => k === "all" ? Object.values(rows).reduce((a, l) => a + l.length, 0) : rows[k].length, x = kinds.scrollLeft;
  kinds.replaceChildren(...LIB_KINDS.map(([k, name]) => { const b = el("button", {}, name, n(k) ? el("span", { className: "n", textContent: num(n(k)) }) : null); b.setAttribute("aria-pressed", libKind === k); b.onclick = () => { libKind = k; renderLibList(); }; return b; })); kinds.scrollLeft = x;
  kinds.nextSibling.hidden = !n("all");
  const list = (libKind === "all" ? mixed(Object.values(rows)) : rows[libKind]).filter(x => !t || libFold(x.title + " " + x.sub + " " + (x.find || "")).includes(t));
  box.replaceChildren(...(list.length ? list.slice(0, 400).map(hitRow) : [el("p", { className: "empty", textContent: t ? "Nothing in your Library matches." : n("all") ? "None yet. Press the heart on one to keep it here." : "Nothing kept yet. Press a heart anywhere, on a song, a genre, an album, an artist, a sound or a place, to keep it here." })]));
  markRows();
}
function renderHistory(box) {
  const songs = hist.map(({ at, ...s }) => s), all = [...hist.map((h, i) => ({ at: h.at, row: () => songLib(songs[i], () => playList("Your history", songs.slice(i, i + 300), 0)) })), ...rymHist.map(h => ({ at: h.at, row: () => albumLib(h) })), ...sndHist.map(h => ({ at: h.at, row: () => soundLib(h) }))].sort((a, b) => b.at - a.at);
  if (!all.length) return box.replaceChildren(el("p", { className: "empty", textContent: "Nothing yet. What you hear shows up here after five seconds." }));
  const count = new Map(); for (const h of hist) count.set(h.g, (count.get(h.g) || 0) + 1);
  const most = [...count].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k]) => bySlug.get(k)).filter(Boolean), out = most.length > 2 ? [el("h3", { textContent: "Heard most" }), el("div", { className: "pills" }, ...most.map(g => pillFor(g.genre, count.get(g.slug), () => openPage(g))))] : [];
  let day = ""; for (const h of all.slice(0, histN)) { const d = dayName(h.at); if (d !== day) { day = d; out.push(el("h3", { textContent: d })); } out.push(hitRow(h.row())); }
  if (all.length > histN) out.push(btn("btn wide", "Show more", () => { histN += 100; renderLibrary(); }));
  out.push(btn("link", "Clear the history", () => sheet("Clear the history?", b => b.append(el("p", { className: "quiet", textContent: `Forgets everything heard: ${plural(hist.length, "song")}, ${plural(rymHist.length, "album")} and ${plural(sndHist.length, "sound")}. What you saved stays.` }), el("div", { className: "pair" }, btn("btn", "Keep it", closeSheet), btn("btn primary", "Clear it", () => { hist = []; rymHist = []; sndHist = []; store.set("en-hist", hist); store.set("en-rym-hist", rymHist); store.set("en-sound-hist", sndHist); heard.clear(); saveHeard(); applyFilters(); closeSheet(); renderLibrary(); }))))));
  box.replaceChildren(...out);
}
function forYou() { // genres you haven't heard that sound like the ones you keep, save songs from and play most
  ensureMetrics();
  const seeds = new Map(), add = (slug, w) => { const g = bySlug.get(slug); if (g) seeds.set(g, (seeds.get(g) || 0) + w); }, plays = new Map();
  for (const k of favG) add(k, 4); for (const s of favS) if (s.g) add(s.g, 2); for (const h of hist) plays.set(h.g, (plays.get(h.g) || 0) + 1); for (const [k, n] of plays) add(k, Math.min(4, n * .5));
  const top = [...seeds].sort((a, b) => b[1] - a[1]).slice(0, 40), score = new Map(), from = new Map();
  for (const [seed, w] of top) closest(seed, 25).forEach((g, r) => {
    if (seeds.has(g) || heard.has(g.slug) || favG.includes(g.slug)) return;
    const v = w / (1 + r * .15); score.set(g, (score.get(g) || 0) + v); const f = from.get(g); if (!f || v > f[1]) from.set(g, [seed, v]);
  });
  return [...score].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([g]) => ({ g, like: from.get(g)[0] }));
}
function renderFor(box) {
  const picks = forYou();
  if (!picks.length) return box.replaceChildren(el("p", { className: "empty", textContent: "Keep a few genres or songs, or just listen for a while: genres you haven't heard that sound like them show up here." }));
  box.replaceChildren(el("p", { className: "quiet sIntro", textContent: "Genres you haven't heard yet that sound closest to what you keep and play most. It changes as you listen." }), btn("btn primary wide", "Play one for me", () => { startGenre(picks[Math.floor(Math.random() * Math.min(8, picks.length))].g); show("now"); }, "play"),
    ...picks.map(({ g, like }) => hitRow({ ...genreHit(g), sub: "Like " + like.genre, heart: heartBtn(() => isFavG(g.slug), g.genre, () => starGenre(g)) })));
}
function importSheet() {
  sheet("Bring your Library over", body => {
    const ta = el("textarea", { placeholder: "Paste here" });
    body.append(el("p", { className: "quiet", textContent: "On the website, open Library and press Copy for the phone app. Send that text to this phone, then paste it here." }), ta,
      el("div", { className: "pair" }, btn("btn", "Cancel", closeSheet), btn("btn primary", "Add them", () => importFavs(ta.value))));
  });
}
function importFavs(text) {
  let d; try { d = JSON.parse(text.trim()); } catch { return toast("That isn't the text from the website."); }
  if (!d || !Array.isArray(d.g) || !Array.isArray(d.s)) return toast("That isn't the text from the website.");
  let ng = 0, ns = 0;
  for (const k of d.g) if (bySlug.has(k) && !isFavG(k)) { favG.push(k); ng++; }
  for (const s of d.s) { if (!s) continue; const o = { t: s.t || "", a: s.a || "", p: s.p || "", u: s.u || "", i: s.i || "", g: s.g || "" }; if ((o.p || o.u || o.i) && o.t && bySlug.has(o.g) && !isFavS(o)) { favS.push(o); ns++; } }
  saveFavs(); closeSheet(); toast(`Added ${plural(ng, "genre")} and ${plural(ns, "song")}.`); renderLibrary(); renderNow();
}
$("importBtn").onclick = importSheet;

// ---------- sync: the same Library and settings here and on the website, by signing in with Google, or the Library alone
// through a private gist on GitHub (lib/sync.js)
// Songs this app can't play (no preview, link or Spotify id, or a genre it doesn't have), genres it doesn't have, and
// the realms' saved sounds are kept aside, so they stay there for the website.
const SONG = ["t", "a", "p", "u", "i", "g"], playableHere = s => (s.p || s.u || s.i) && s.t && bySlug.has(s.g);
let syncTold = false; // said once, not at every try
// The settings that go along, by the names the website also uses (SETTINGS in its app.js). phoneSize is the phones' own.
const SETTINGS = {
  keepPlaying: { get: () => store.get("en-keep", null), set(v) { if (!!v !== keep) setKeep(!!v); else store.set("en-keep", keep); } },
  next: { get: () => store.get("en-next", null), set(v) { if (!NEXT[v] || v === "place") return; store.set("en-next", v); if (nextLens || nextPlace) return; nextKind = v; stay = v === "artist"; if (stay) heardBy.clear(); went.clear(); nextPick = null; queueNext(); renderNow(); } },
  moveOnAfter: { get: () => store.get("en-auto-n", null), set(v) { autoN = Math.max(1, Math.min(20, +v || 3)); store.set("en-auto-n", autoN); renderNow(); } },
  artistOrder: { get: () => store.get("en-asort", null), set(v) { artistSort = v === "old" ? "old" : "known"; store.set("en-asort", artistSort); } },
  phoneSize: { get: () => store.get("en-size", null), set(v) { if (SIZES[v]) setSize(v); } },
};
GistSync.setup({
  read: () => ({ genres: favG.concat(store.get("en-sync-genres", [])), songs: favS.concat(store.get("en-sync-songs", [])), sounds: store.get("en-realm-favs", []), rym: store.get("en-rym-favs", []), rymAdded: store.get("en-rym-added", []), pages: favP.slice() }),
  write(d) { // the website's extra song fields stay in the gist: the merge keeps them
    const songs = d.songs.map(o => Object.fromEntries(SONG.map(k => [k, o[k] || ""])));
    favG = d.genres.filter(k => bySlug.has(k)); store.set("en-sync-genres", d.genres.filter(k => !bySlug.has(k)));
    favS = songs.filter(playableHere); store.set("en-sync-songs", songs.filter(o => !playableHere(o)));
    store.set("en-favG", favG); store.set("en-favS", favS); store.set("en-realm-favs", d.sounds); store.set("en-rym-favs", d.rym || []); store.set("en-rym-added", d.rymAdded || []); favP = (d.pages || []).slice(); store.set("en-fav-pages", favP);
    dispatchEvent(new Event("en-synced")); // lib/rym.js and sounds.js read their favorites again
    renderNow(); if (view === "library") renderLibrary();
  },
  readSettings: () => Object.fromEntries(Object.entries(SETTINGS).map(([k, s]) => [k, s.get()])),
  writeSettings(d) { for (const k in d) if (SETTINGS[k]) SETTINGS[k].set(d[k]); if (view === "more") renderSettings(); },
  onchange: st => { if (view === "more") renderSync(); else if (st.stuck && !syncTold) { syncTold = true; toast("Sync has stopped. " + st.error); } if (!st.stuck && !st.busy) syncTold = false; },
  onfull: () => toast("This phone has no room left for the app's data, so what you just kept may be gone when it opens again."),
});
let signing = false, signSay = "";
const canGoogle = () => GistSync.status().can && !!(NATIVE && NATIVE.googleSignIn);
function googleIn() { signing = true; signSay = ""; renderSync(); NATIVE.googleSignIn(GistSync.webId); }
window.googleBack = async (token, why) => { // Android's sign-in: a token, or "" and why not ("" when you closed it)
  if (token) try { await GistSync.signInWith(token); toast("Signed in. Your Library and settings are the same wherever you sign in."); } catch (e) { signSay = e.message; } else signSay = why || "";
  signing = false; renderSync();
};
function renderSync() {
  const st = GistSync.status(), box = $("syncBody");
  const google = btn("btn primary wide", signing ? "Waiting for Google…" : st.out ? "Sign in again" : "Sign in with Google", googleIn); google.id = "googleBtn"; google.disabled = signing;
  const said = signSay ? el("p", { className: "err", textContent: signSay }) : null;
  if (st.google) {
    box.replaceChildren(...[el("p", { className: "lead", textContent: st.out ? "Signed out by Google" : "Signed in" }), el("p", { textContent: `${st.email ? st.email + ". " : ""}Your Library and settings are the same wherever you sign in. Last synced ${GistSync.ago(st.last)}.` }),
      st.error ? el("p", { className: "err", textContent: st.error }) : null, said, st.out && canGoogle() ? google : null,
      el("div", { className: "pair" }, st.out ? null : btn("btn", st.busy ? "Syncing…" : "Sync now", () => GistSync.sync()), btn("btn", "Sign out", () => { GistSync.unlink(); renderSync(); toast("Signed out. Your Library stays on this phone too."); }))].filter(Boolean));
    return;
  }
  if (canGoogle()) {
    const top = [el("p", { className: "lead", textContent: "The same on every device" }), el("p", { textContent: st.linked ? "Sign in to take your settings along too. What your gist holds comes along." : "Sign in here and on the website, and your Library and settings are the same on both." }), google, said].filter(Boolean);
    if (!st.linked) return box.replaceChildren(...top);
    box.replaceChildren(...top, el("p", { textContent: `Until then it syncs through ${st.login ? "@" + st.login + "'s" : "your"} private gist on GitHub. Last synced ${GistSync.ago(st.last)}.` }), ...(st.error ? [el("p", { className: "err", textContent: st.error })] : []),
      el("div", { className: "pair" }, btn("btn", st.busy ? "Syncing…" : "Sync now", () => GistSync.sync()), btn("btn", "Stop syncing", () => { GistSync.unlink(); renderSync(); })));
    return;
  }
  if (st.linked) {
    box.replaceChildren(...[el("p", { className: "lead", textContent: "Synced with the website" }),
      el("p", { textContent: `Through ${st.login ? "@" + st.login + "'s" : "your"} private gist on GitHub. Last synced ${GistSync.ago(st.last)}.` }),
      st.error ? el("p", { className: "err", textContent: st.error }) : null,
      el("div", { className: "pair" }, btn("btn", st.busy ? "Syncing…" : "Sync now", () => GistSync.sync()), btn("btn", "Stop syncing", () => { GistSync.unlink(); renderSync(); }))].filter(Boolean));
  } else {
    const b = el("button", { className: "rowBtn" }, el("span", {}, el("b", { textContent: "Sync with the website" }), el("small", { textContent: "What you keep with a heart stays the same on both, through a private gist on GitHub" })));
    b.onclick = syncSheet; box.replaceChildren(b);
  }
}
function syncSheet() {
  sheet("Sync with the website", body => {
    const ta = el("textarea", { placeholder: "Paste the token or the text here", autocomplete: "off", spellcheck: false }), msg = el("p", { className: "err", hidden: true });
    const go = btn("btn primary", "Start syncing", async () => {
      go.disabled = true; go.textContent = "Connecting…"; msg.hidden = true;
      try { await GistSync.link(ta.value); closeSheet(); renderSync(); toast("Sync is on."); }
      catch (e) { msg.textContent = e.message; msg.hidden = false; go.disabled = false; go.textContent = "Start syncing"; }
    });
    body.append(el("p", { className: "quiet", textContent: "On the website, open Settings and press Copy for the phone's sync (once sync is on there). Send that text to this phone and paste it here. Or paste a GitHub token that has only the gist box ticked." }), ta, msg,
      el("div", { className: "pair" }, btn("btn", "Cancel", closeSheet), go));
  });
}

// ---------- settings
$("keep").checked = keep; $("keep").onchange = e => setKeep(e.target.checked);
let catching = "";
function catchUp() { // songs kept before their likes reached Spotify, or on another device
  const b = btn("btn wide", catching || `Put my ${plural(favS.length, "kept song")} in Liked Songs`, async () => {
    if (catching) return; const say = t => { catching = t; const x = $("catchUp"); if (x) { x.textContent = t; x.disabled = true; } }; say("Looking them up…");
    const r = await Sp.saveMany(favS.map(s => ({ id: s.i, title: s.t, artist: s.a })), (n, of) => say(`${n} of ${of}…`));
    catching = ""; toast(Sp.manySay(r)); renderSettings(); renderNow();
  }, "heart"); b.id = "catchUp"; b.disabled = !!catching; return b;
}
const SIZES = { s: 240, m: 216, l: 196 };
function setSize(v) { store.set("en-size", v); $("vp").setAttribute("content", `width=${SIZES[v]}, user-scalable=no`); if (view === "more") renderSettings(); setTimeout(renderNow, 50); }
function renderSettings() {
  const size = store.get("en-size", "m");
  $("sizeSeg").replaceChildren(...seg([["s", "Small"], ["m", "Medium"], ["l", "Large"]], size, v => { setSize(v); GistSync.changed(); }, "seg").childNodes);
  renderSync();
  const st = Sp.status(), box = $("spBody");
  if (st.linked) {
    box.replaceChildren(...[el("p", { className: "lead", textContent: "Spotify is linked" }), el("p", { textContent: `As ${st.name || "your account"}${st.premium === false ? " (Free: whole songs need Premium; songs you save go to your library too)" : st.premium ? " (Premium)" : ""}.` }),
      st.premium === false ? null : sw("Play whole songs in Spotify", "The Spotify app on this phone plays them; this app steers it, even with the screen off", st.play, v => Sp.setPlay(v)),
      st.notice ? el("p", { className: "err", textContent: st.notice }) : null, favS.length ? catchUp() : null,
      el("div", { className: "pair" }, btn("btn", "Open Spotify", () => Sp.openApp()), btn("btn", "Unlink", () => Sp.unlink("")))].filter(Boolean)); // an empty part would show as "null"
  } else {
    const input = el("input", { className: "field", placeholder: "Your app's Client ID", value: st.clientId, autocomplete: "off", spellcheck: false }), msg = el("p", { className: "err", hidden: !st.notice, textContent: st.notice });
    const copy = btn("btn", "Copy", async () => { try { await navigator.clipboard.writeText(Sp.redirect); copy.textContent = "Copied"; } catch { copy.textContent = "Select it"; } });
    const go = btn("btn primary wide", "Link Spotify", () => Sp.link(input.value).catch(e => { msg.textContent = e.message; msg.hidden = false; }));
    const a = (t, href) => { const x = el("a", { textContent: t, href }); x.onclick = e => { e.preventDefault(); openOut(href); }; return x; };
    box.replaceChildren(el("p", { className: "lead", textContent: "Spotify" }), el("p", { textContent: "With Premium, whole songs play in the Spotify app on this phone, steered from here, screen off or not. Linked without Premium, saved songs also go to your Spotify library." }),
      el("ol", { className: "steps" },
        el("li", {}, "In the ", a("Spotify dashboard", "https://developer.spotify.com/dashboard"), ", make an app (any name), with Web API ticked."),
        el("li", {}, "Add this Redirect URI:", el("div", { className: "copyRow" }, el("code", { textContent: Sp.redirect }), copy)),
        el("li", {}, "Under User Management, add the Spotify account you listen with."),
        el("li", {}, "Paste the app's Client ID here. Spotify's sign-in opens in the browser and comes back.")),
      input, go, msg);
  }
  const sp = st.linked && st.play && st.premium !== false, yt = YTP.on();
  $("wholeSay").textContent = sp && yt ? "Whole songs play in Spotify, and from YouTube when Spotify doesn't have them." : sp ? "Whole songs play in the Spotify app. What it doesn't have plays as a 30-second preview." : yt ? "Whole songs come from YouTube." : "Songs play as 30-second previews. Link Spotify (Premium) or YouTube to hear them whole.";
  YTP.render(); // lib/yt.js fills #ytBody
  const ver = NATIVE && NATIVE.version ? NATIVE.version() : "";
  $("ver").textContent = ver ? `Version ${ver}` : "";
}

// ---------- Android's back button: close what's open, then go back to Now; false lets the app go to the background
window.goBack = () => {
  if (!$("sheet").hidden) { closeSheet(); return true; }
  if (!$("page").hidden) { closePage(); return true; }
  if (view === "explore" && !$("hits").hidden) { hideHits(); return true; }
  if (view === "explore" && world !== "music") { if (!Sounds.back()) setWorld("music"); return true; }
  if (view === "explore" && MAP.sel && exView === "map") { MAP.sel = null; mapCard(); drawMap(); return true; }
  if (view !== "now") { show("now"); return true; }
  return false;
};

// ---------- start
document.body.dataset.mode = S.mode;
const begin = () => {
  if (window.RYMMode) RYMMode.setHost($("rymNow"));
  if (isRym()) { rymOnly(); RYMMode.open({ q: "" }); } applyFilters();
  renderShow(); renderNow(); renderSettings();
  $("boot").remove(); document.readyState === "complete" ? glance(0) : addEventListener("load", () => glance(0)); // once sounds.js is in too
};
// Android can stop this page to free memory while the music plays on, in the phone's own player or in Spotify. The new page
// takes up what is playing, so it doesn't say "Press play to go on" over a song you can hear
let picking = false;
async function pickUp() {
  if (picking) return true; picking = true; // false: Spotify couldn't be asked
  const l = store.get("en-last"), g = l && l.s && bySlug.get(l.g), t = turn, free = () => t === turn && !anyOn();
  const go = (n, way) => { if (n < 0 || !free()) return; setSong(g, n); playing = g; (g.played ||= new Set()).add(g.track_id); way(); renderNow(); };
  const held = () => !!(NATIVE && NATIVE.holds && NATIVE.holds()); // our own song is there, paused
  const own = async () => {
    const title = NATIVE.nowTitle(); if (window.Sounds && await Sounds.join(title) || !g || !free()) return true;
    const list = await loadSongs(g); // the song this page started last, or one that followed it
    go(l.s.t === title ? adopt(g, songFrom(l.s)) : list.findIndex(x => x.track === title), () => { nativeOn = true; queueNext(); }); return true;
  };
  try {
    if (NATIVE && NATIVE.nowTitle && NATIVE.isPlaying()) return await own();
    if (!NATIVE || !SPP.on()) return held() ? await own() : true;
    const x = await Sp.remote.now(); if (!free()) return true;
    if (held() && !(x && x.on)) return await own();
    if (!x) return true;
    const r = store.get("en-last-src", "en") === "rym" && hasRym() && store.get("en-last-rym");
    if (!x.on) { // paused there, on a later song of the genre than this app saw: that is where you left off
      if (g && !r && x.id !== l.s.i) { const list = await loadSongs(g), id = mySong(list, x), o = id && id !== l.s.i && list.find(o => o.track_id === id); if (o && free()) { store.set("en-last", { g: g.slug, s: { t: o.track, a: o.artist, p: o.preview || "", u: o.url || "", i: o.track_id, g: g.slug, v: o.via || "" } }); renderNow(); } }
      return true;
    }
    if (r && r.name && (r.sp && x.from === "spotify:album:" + r.sp || !!r.album && fold(x.album) === fold(r.album))) { playRym(r.slug, r.key, true, true); return true; }
    if (g && !r) {
      await loadSongs(g); adopt(g, songFrom(l.s)); if (!free()) return true;
      const id = await SPP.join(s => mySong(g.songs, s)); if (id) { go(g.songs.findIndex(o => o.track_id === id), () => { full = true; eng = SPP; }); return true; }
    }
    if (x.here && free()) goOutside(x);
    return true;
  } catch { return false; } // as when nothing plays, until it can be asked
  finally { picking = false; }
}
// what the first search and the Weird and Underground filters need, worked out while the phone is idle, so those taps don't wait
setTimeout(() => { const jobs = [() => hasRym() && rymIndex().catch(() => {}), () => loadArtists().catch(() => {}), () => loadIndex().catch(() => {}), () => loadHistory().catch(() => {}), ensureMetrics, ensureUnder, ensureWorld], idle = window.requestIdleCallback || (f => setTimeout(f, 200));
  const go = () => idle(() => { if (document.hidden) return setTimeout(go, 5000); const j = jobs.shift(); if (!j) return; try { j(); } catch {} setTimeout(go, 600); }); go(); }, 4000);
setTimeout(() => { try { begin(); } catch (e) { $("boot").querySelector("small").textContent = "Something went wrong: " + e.message; throw e; } }, S.mode === "explore" || S.mode === "world" ? 0 : 30);
// While you type, the keyboard takes half the screen: the small player and the tabs make way
{
  let tall = innerHeight, wide = innerWidth;
  const look = () => { if (innerWidth !== wide) { wide = innerWidth; tall = innerHeight; } tall = Math.max(tall, innerHeight); const f = document.activeElement; document.body.classList.toggle("typing", innerHeight < tall * .8 && !!f && f.matches("input:not([type=checkbox]):not([type=range]), textarea")); };
  addEventListener("resize", look); document.addEventListener("focusin", look); document.addEventListener("focusout", () => setTimeout(look, 50));
}
window.__app = { G, S, results: () => results, playing: () => playing, startGenre, setMode, openPage, show, queue: () => queue, setNext, nowIs, MAP,
  kit: { el, ic, toast, btn, openOut, store, quietMusic: quietAll, renderNow, keep: () => keep, heardSound, queue: { any: () => queue.length > 0, run: runQueue }, sounds: k => { world = k; if (view !== "explore" || !$("page").hidden) show("explore"); else { hideHits(); renderExplore(); } } } }; // what sounds.js shares
})();
