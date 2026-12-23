"use strict";
/* Every Noise for a small phone: everything the website does but the maps, laid out for a 3-inch screen.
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
function toast(t) { const b = $("toast"); b.textContent = t; b.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { b.hidden = true; }, 3400); }
let sheetFill = null;
function sheet(title, fill, tall) { // fill(body) builds the contents; it runs again when something in it changes
  sheetFill = fill; $("sheetTitle").textContent = title; $("sheet").classList.toggle("tall", !!tall);
  $("sheet").hidden = $("shade").hidden = false; $("sheetBody").scrollTop = 0; refill();
}
function refill() { if (!sheetFill || $("sheet").hidden) return; const b = $("sheetBody"), y = b.scrollTop; b.replaceChildren(); sheetFill(b); b.scrollTop = y; }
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
let rymQ = ""; const Q_PLACE = $("q").placeholder; // RYM mode's own search, kept apart from the genres' search
let results = G.slice(), match = new Uint8Array(N).fill(1), famC = new Map(), regC = new Map();
const isWeird = () => S.mode === "weird", isUnder = () => S.mode === "underground", isWorld = () => S.mode === "world", isExplore = () => S.mode === "explore", isRym = () => S.mode === "rym";
const MODES = { explore: ["Explore", "compass", "All 6,291 genres. Search them, and filter by family, region and sound."], weird: ["Weird", "dice", "The genres that fit in least: sounds like nothing else, shouldn't work, or nobody knows it."],
  underground: ["Underground", "dig", "Takes out what was made to sell, keeps what shows signs of being made for its own sake."], world: ["World", "globe", "Music that belongs to a place: traditions, sacred music, local scenes, by place and kind."],
  rym: ["RYM", "star", "RateYourMusic charts and genre pages, archived from the Wayback Machine."] };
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
  pools = {}; rymTests = {}; if (PF && PF.flt !== "all") pfCount = "";
  if (isWeird()) applyWeird(); else if (isUnder()) applyUnder(); else if (isWorld()) applyWorld(); else applyExplore();
  sortResults(); afterFilter();
}
function afterFilter() { renderList(); }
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
function notThis(g) { (isUnder() ? UD : isWorld() ? GD : WD).rep.add(g.slug); applyFilters(); toast(`Hid ${g.genre} and the 100 that sound closest.`); }

function setMode(m) {
  if (S.mode === m) return;
  if (m === "rym") { // its genres take the list's place, the search box searches them, Order and Filters sort and narrow them
    S.mode = m; store.set("en-mode", m); document.body.dataset.mode = m;
    $("count").textContent = ""; $("hits").hidden = true;
    $("q").value = rymQ; $("q").placeholder = "RYM genres"; $("qClear").hidden = !rymQ;
    if (window.RYMMode) { rymOnly(); RYMMode.open({ q: rymQ }); $("fBadge").hidden = RYMMode.tier() === "all"; }
    else toast("RYM is not installed in this build.");
    renderExSel();
    renderNow();
    return;
  }
  if (S.mode === "rym") { if (window.RYMMode) RYMMode.close(); rymQ = $("q").value; $("q").value = S.q; $("q").placeholder = Q_PLACE; $("qClear").hidden = !S.q; }
  const heavy = (m === "weird" && !WM) || (m === "underground" && !UC);
  S.mode = m; store.set("en-mode", m); document.body.dataset.mode = m; S.sort = m === "weird" ? "score" : m === "underground" ? "uscore" : "popularity"; S.dir = -1;
  $("count").textContent = heavy ? "Working it out…" : ""; renderExSel();
  const go = () => { applyFilters(); $("listWrap").scrollTop = 0; renderList(); renderNow(); };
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
const SPP = Sp.player, YTP = window.YouTubePlayer; setTimeout(() => SPP.warm(), 1500); let spNext = null; // { id, up }: the song Spotify was handed to play after this one, and where it sits
let playing = null, full = false, eng = null, failed = null, misses = 0, turn = 0, back = [], fwd = [], seen = !document.hidden, ytHeld = false, nativeOn = false;
let keep = store.get("en-keep", true), stay = false, auto = store.get("en-auto", true), autoN = store.get("en-auto-n", 3), ranIn = null, ran = 0, lastId = "";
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
function quietMusic() { if (playing && !isPaused()) pauseAll(); else if (full && eng) eng.pause(); if (!YTP.paused()) YTP.stop(); NP.clearQueue(); nativeOn = false; upcoming = null; renderNow(); } // a sound starts: the songs stop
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
  quitSounds();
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
  const nx = fwd.length ? null : peekNext(), after = nx && spId(nx.song.track_id) && !wholeRelease(nx.song) ? nx.song.track_id : ""; // back in the queue: Spotify doesn't go on by itself
  if (after) upcoming = nx.up; spNext = after ? { id: after, up: nx.up } : null;
  SPP.start(id, after).catch(e => {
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
  const id = g.track_id, t = turn; full = true; eng = YTP; stopNative(); SPP.stop(); renderNow();
  const back = msg => { if (t !== turn || playing !== g || g.track_id !== id) return; if (msg) toast(msg); clip(g); };
  (g.full ? Promise.resolve(g.full) : YTP.find(g)).then(v => { if (t !== turn || playing !== g || g.track_id !== id) return; if (!v) return back(""); const s = YTP.start(v); if (ytHold) YTP.pause(); return s.catch(e => back(e.message)); }, e => back(e.message));
}
function play(g, goingBack) { // the genre's current song: start it, or pause and go on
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
function playFrom(h, from, to) { // the queues change only once the song really plays, so quick taps can't lose or double one
  const [g, id] = h, t = turn; ctx = null;
  loadSongs(g).then(() => { if (t !== turn) return; const i = from.lastIndexOf(h); if (i < 0) return; from.splice(i, 1); if (playing) to.push([playing, playing.track_id]); playSong(g, Math.max(0, g.songs.findIndex(o => o.track_id === id)), true); });
}
function goBack() {
  if (rymOn()) return rymSong(-1);
  const h = back[back.length - 1]; if (!h) return toast("Nothing to go back to."); playFrom(h, back, fwd);
}
function goForward() { const h = fwd[fwd.length - 1]; if (h) playFrom(h, fwd, back); }
function toggle() {
  if (rymOn()) { RYMMode.toggle(); return renderNow(); }
  if (store.get("en-last-src", "en") === "rym" && !playing && hasRym()) { const r = store.get("en-last-rym"); if (r) return playRym(r.slug, r.key); } // where you left off
  if (playing) return play(playing);
  const last = store.get("en-last"), g = last && bySlug.get(last.g);
  if (g) { const t = turn; loadSongs(g).then(() => { if (t !== turn) return; const n = last.s ? adopt(g, songFrom(last.s)) : 0; ctx = null; playSong(g, n); }); return; }
  shuffle();
}

// ---- what comes next, worked out straight away so the player can go on by itself with the screen off
function freshIn(g, ready) { const list = g.songs || []; for (let k = 1; k < list.length; k++) { const n = ((g.at || 0) + k) % list.length, s = list[n]; if (!s.want && canHear(s) && !(g.played && g.played.has(s.track_id))) return n; } return -1; }
function peekNext() { // { song, up } or null when the next song needs a search, a step or a choice
  if (!keep || stay || story || !playing) return null;
  if (ctx) { const at = ctx.at + 1; if (at >= ctx.list.length) return null; const item = ctx.list[at]; return { song: songFrom(item), up: { item, at } }; }
  if (PF.src === "favs" || PF.src === "spotify" && PF.flt !== "all" && auto && ran + 1 >= autoN && ranIn === playing) return null;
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
function ended(byMiss) {
  if (!keep) return renderNow();
  if (fwd.length) return goForward(); // back in the queue: go on to the song you stepped back from
  if (story && storyNext()) return;
  if (ctx) return listNext(true);
  if (stay) return nextBy(true);
  if (PF.src === "favs") return shuffle(); // Favorites: the next favorite
  if (!autoStep()) nextSong(true, byMiss);
}
function next() {
  if (rymOn()) return rymSong(1); // a RYM album: its next song (in the Spotify app, or YouTube's song marks), else the next album
  if (PF.src === "favs" && !fwd.length && !ctx && !stay) return shuffle(); // Favorites: on to another genre or album of Play from
  if (fwd.length) return goForward(); if (ctx) return listNext(); if (stay) return nextBy(); nextSong();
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
  const len = list.length, gap = x => (x - (g.at || 0) + len) % len;
  for (let tries = 0, w = freshWant(g); w >= 0 && (n < 0 || gap(w) < gap(n)) && tries < 4; tries++, w = freshWant(g)) { // a key artist whose song isn't known yet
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
    const len = g.songs.length, gap = x => (x - (g.at || 0) + len) % len, w = freshWant(g), n = freshIn(g);
    if (w >= 0 && (n < 0 || gap(w) < gap(n))) return void artistSongs(g, g.songs[w].artist).catch(() => {}); // kept by artistSongs for when it is needed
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
function autoStep() { // after a few songs of a genre in Weird, World or Underground, one step further in its direction
  const g = playing, f = PF.flt; if (!auto || PF.src !== "spotify" || f === "all" || !g || ran < autoN || ranIn !== g) return false;
  const pool = enPool(f);
  let to = S.mode === f && match[g.i] ? stepOf(g) : null, how = STEP[f][0];
  if (!to) { const fresh = pool.filter(o => o !== g && !heard.has(o.slug)), anyOf = fresh.length ? fresh : pool.filter(o => o !== g); to = anyOf[Math.floor(Math.random() * anyOf.length)]; how = fresh.length ? "Moving on" : STEP[f][2] + ". Starting again"; }
  if (!to) return false;
  toast(`${how}: ${to.genre}`); startGenre(to); return true;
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
    g.by.set(key, p); p.catch(() => g.by.delete(key));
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
  try { list = await artistSongs(g, artist); } catch { if (t === turn) { if (isAuto) { setStay(false); return nextSong(true); } toast("Couldn't reach the song search. Try again in a moment."); } return; }
  if (t !== turn) return;
  heardBy.add(g.track_id);
  const order = afterIn(list, list.findIndex(x => sameSong(x, g)));
  if (isAuto) { const nx = order.find(x => !heardBy.has(x.track_id)); if (nx) return playBy(g, nx); if (stay) toast(`That's every song found by ${artist}. Back to ${g.genre}.`); setStay(false); return nextSong(true); }
  if (!order.length) return toast(`No other songs found by ${artist}.`);
  misses = 0; playBy(g, order[0]);
}
function setStay(v) { stay = v; if (v) heardBy.clear(); if (v && !keep) setKeep(true); $("stay").checked = v; renderNow(); }
function setKeep(v) { keep = v; store.set("en-keep", v); $("keep").checked = v; queueNext(); renderNow(); }
let story = null; // going down a genre's artists, one song each: { g, list: [artist], at }
function startStory(g, list) { story = { g, list, at: 0 }; ctx = null; playArtist(g, list[0]); renderPage(); }
function storyNext() {
  if (!story || playing !== story.g) { story = null; return false; }
  if (++story.at >= story.list.length) { const g = story.g; story = null; toast(`That was every artist listed for ${g.genre}.`); renderPage(); return false; }
  playArtist(story.g, story.list[story.at]); renderPage(); return true;
}

// ---- starting points: a genre, shuffle, a list of saved songs
function startGenre(g) { // a genre from the start: its artist when an artist is picked, else its own song
  ctx = null; story = null;
  if (S.artist && S.artist.set.has(g.i)) return playArtist(g, S.artist.n);
  if (playing !== g) { if (playing) remember(); playing = g; misses = 0; const t = ++turn; loadSongs(g).then(list => { if (playing !== g || t !== turn) return; const n = list.findIndex(s => s.track_id === g.track_id); setSong(g, Math.max(0, n)); start(g); renderNow(); }); renderNow(); return; }
  play(g);
}
// ---- Play from: where Shuffle and Next draw from. Spotify (Every Noise's genres, a song each), RYM (a genre's top
// album) or Favorites (starred genres, and RYM genres and albums), each narrowed to All, Weird, World or Underground
const SRCS = [["spotify", "Every Noise"], ["rym", "RYM"], ["favs", "Your Library"]], FLTS = [["all", "All"], ["weird", "Weird"], ["underground", "Underground"], ["world", "World"]];
const hasRym = () => !!(window.RYMMode && window.RYM_PACK);
let PF = store.get("en-pf", null);
if (!PF || !SRCS.some(([k]) => k === PF.src) || !FLTS.some(([k]) => k === PF.flt)) PF = { src: "spotify", flt: "all" };
if (PF.src === "rym" && !hasRym()) PF.src = "spotify";
let pools = {}, rymTests = {}, RG = null, rymLive = false, rymBack = []; // rymLive: a RYM album from Play from has the Now screen
// Every Noise's genres in Weird, World or Underground, as their Explore lists are set (without the search)
function enPool(flt) {
  if (flt === "all") return G;
  if (pools[flt]) return pools[flt];
  const keep = { mode: S.mode, q: S.q, results, match: match.slice(), count: S.count, eligible, funnel };
  S.mode = flt; S.q = "";
  try { if (flt === "weird") applyWeird(); else if (flt === "world") applyWorld(); else applyUnder(); pools[flt] = results; }
  finally { S.mode = keep.mode; S.q = keep.q; results = keep.results; match.set(keep.match); S.count = keep.count; if (keep.mode !== flt) { eligible = keep.eligible; funnel = keep.funnel; } }
  return pools[flt];
}
// a RYM genre is Weird or Underground when Every Noise's genre of the same name is; World also by its name (a place or
// a tradition in it), and Underground also when its name says so
function rymTest(flt) {
  if (flt === "all") return null;
  if (rymTests[flt]) return rymTests[flt];
  const set = new Set(enPool(flt)), byName = new Set();
  if (RG && flt === "world") GW.compute(RG.map(g => ({ genre: g.name, slug: g.slug, regions: [], families: [] })), () => ({}), () => false, () => false).forEach((w, i) => { if (w) byName.add(RG[i].slug); });
  if (RG && flt === "underground") for (const g of RG) { const t = g.name.toLowerCase(); if (UG.SIGNS.some(x => x.re && x.re.test(t))) byName.add(g.slug); }
  return rymTests[flt] = g => byName.has(g.slug) || set.has(RYMMode.enOf(g));
}
const loadRym = () => hasRym() ? RYMMode.load().then(list => { if (RG !== list) { RG = list; rymTests = {}; } return list; }) : Promise.reject(new Error("RYM is not installed in this build."));
const favGenres = () => favG.map(k => bySlug.get(k)).filter(Boolean);
// what Play from holds now: Every Noise genres, RYM genres, or favorites ({ en } or { rym, key })
async function pfPool() {
  if (PF.src === "spotify") return enPool(PF.flt);
  const rg = PF.src === "rym" || store.get("en-rym-favs", []).length ? await loadRym().catch(() => null) : null, test = rg ? rymTest(PF.flt) : null;
  if (PF.src === "rym") return (rg || []).filter(g => g._play > 0 && (!test || test(g)));
  const set = PF.flt === "all" ? null : new Set(enPool(PF.flt)), out = favGenres().filter(g => !set || set.has(g)).map(g => ({ en: g }));
  if (rg) { const by = new Map(rg.map(g => [g.slug, g])); for (const f of store.get("en-rym-favs", [])) { const g = by.get(f.slug); if (g && g._play > 0 && (!test || test(g))) out.push({ rym: g, key: f.album != null ? f.k : null }); } }
  return out;
}
const pfName = () => `${SRCS.find(x => x[0] === PF.src)[1]}${PF.flt === "all" ? "" : " · " + FLTS.find(x => x[0] === PF.flt)[1]}`;
let pfCount = "";
function pfCounted() { const want = pfName(); pfPool().then(l => { if (pfName() !== want) return; pfCount = plural(l.length, PF.src === "favs" ? "saved pick" : "genre"); renderPF(); }, () => {}); }
function setPF(src, flt) {
  if (src === "rym" && !hasRym()) return toast("RYM is not installed in this build.");
  PF = { src: src || PF.src, flt: flt || PF.flt }; store.set("en-pf", PF); pfCount = ""; renderPF();
  if ((PF.flt === "weird" && !WM) || (PF.flt === "underground" && !UC)) { $("pfLbl").textContent = "Working it out…"; setTimeout(pfCounted, 30); } else pfCounted();
  renderNow();
}
function renderPF() { // one line on the Now screen; Change opens both choices, the same names as Explore's
  $("pfName").textContent = pfName();
  $("pfLbl").textContent = pfCount || pfName();
  if (pfSheetOn && !$("sheet").hidden) refill();
}
let pfSheetOn = false;
const PF_WHY = { spotify: "Every Noise's genres, a song from each", rym: "A RYM genre's top album", favs: "The genres, RYM genres and albums you saved" };
function pfSheet() {
  pfSheetOn = true;
  sheet("Shuffle picks from", body => {
    body.append(el("div", { className: "card" }, ...SRCS.filter(([k]) => k !== "rym" || hasRym()).map(([k, t]) => opt(null, t, PF_WHY[k], () => setPF(k), PF.src === k))));
    const f = el("div", { className: "pfFlt" }, ...FLTS.map(([k, t]) => { const b = el("button", { textContent: t }); b.setAttribute("aria-pressed", PF.flt === k); b.onclick = () => setPF(null, k); return b; }));
    body.append(el("h3", { textContent: "Narrow to" }), f, el("p", { className: "quiet", textContent: pfCount ? `${pfCount} to pick from.` : "Counting…" }));
    body.append(btn("btn primary wide", "Shuffle", () => { closeSheet(); shuffle(); }, "shuffle"));
  });
}
$("pfBtn").onclick = pfSheet;
const pickFresh = (pool, isNow, seenIt) => { let fresh = pool.filter(x => !isNow(x) && !seenIt(x)); if (!fresh.length) fresh = pool.length > 1 ? pool.filter(x => !isNow(x)) : pool; return fresh[Math.floor(Math.random() * fresh.length)]; };
const rymHeard = new Set();
async function shuffle() {
  const want = pfName(); let pool;
  try { pool = await pfPool(); } catch (e) { return toast(e.message); }
  if (pfName() !== want) return;
  if (!pool.length) return toast(PF.src === "favs" ? (PF.flt === "all" ? "Nothing saved yet. Star a genre, or keep a RYM album, first." : `Nothing you saved is ${FLTS.find(x => x[0] === PF.flt)[1]}. Pick All, or save more.`) : "Nothing in " + pfName() + ".");
  if (PF.src === "spotify") return playEnGenre(pickFresh(pool, g => g === playing && !rymLive, g => PF.flt !== "all" && heard.has(g.slug)));
  if (PF.src === "rym") { const g = pickFresh(pool, g => rymLive && RYMMode.now() && RYMMode.now().slug === g.slug, g => rymHeard.has(g.slug)); return playRym(g.slug, null); }
  const cur = rymLive ? (RYMMode.now() || {}).slug : playing && playing.slug;
  const f = pickFresh(pool, x => (x.en || x.rym).slug === cur, x => x.en ? heard.has(x.en.slug) : rymHeard.has(x.rym.slug));
  return f.en ? playEnGenre(f.en) : playRym(f.rym.slug, f.key);
}
function playEnGenre(g) {
  if (!g) return;
  const t = turn; ctx = null; story = null;
  loadSongs(g).then(list => { if (t !== turn) return; const n = Math.max(0, list.findIndex(s => !s.want && canHear(s))); /* from the top of its list: a checked key artist's song first */ if (playing) remember(); playing = g; misses = 0; setSong(g, n); start(g); renderNow(); });
}
// a RYM genre's top album (or the album kept), on the Now screen whatever tab shows: in the Spotify app, or YouTube's video
function playRym(slug, key, goingBack) {
  if (!hasRym()) return toast("RYM is not installed in this build.");
  const was = rymLive && RYMMode.now(); if (was && !goingBack) { rymBack.push({ slug: was.slug, key: RYMMode.favKey() }); if (rymBack.length > 100) rymBack.shift(); }
  turn++; quitSounds(); quietMusic(); rymLive = true; rymHeard.add(slug); store.set("en-last-rym", { slug, key }); store.set("en-last-src", "rym");
  return RYMMode.playOn(slug, key).then(r => {
    if (!r) { toast("Nothing of it plays here."); rymLive = false; }
    else store.set("en-last-rym", { slug, key, name: r.g.name, album: r.a.album || "", artist: r.a.artist || "" });
    if (r) { const k = RYMMode.favKey(); rymHist = [{ slug, k, album: r.a.album || "", artist: r.a.artist || "", name: r.g.name, at: Date.now() }, ...rymHist.filter(h => h.k !== k)].slice(0, 200); store.set("en-rym-hist", rymHist); if (view === "library" && libTab === "history") renderLibrary(); }
    spSong = null; spSongCheck(2500); renderNow();
  }, e => { rymLive = false; toast(e.message || "RYM didn't load."); renderNow(); });
}
const rymOn = () => rymLive && !!window.RYMMode && RYMMode.onNow() && !!RYMMode.now();
// RYM album on the Now screen: Next and Back step through its songs, the round button to the genre's next album
let spSong = null, spSongAt = 0; // the song the Spotify app plays of a RYM album, as Spotify last said
const spAlbum = () => { const r = rymOn() && RYMMode.now(); return !!(r && r.type === "spotify" && NATIVE && Sp.status().linked); };
function spSongCheck(wait) {
  if (!spAlbum()) { spSong = null; return; }
  const t = ++spSongAt; setTimeout(() => { if (t !== spSongAt || !spAlbum()) return; Sp.remote.now().then(x => { if (t === spSongAt) { spSong = x; renderNow(); } }, () => {}); }, wait || 0);
}
function rymSong(d) {
  const r = RYMMode.now(); if (!r) return;
  if (spAlbum()) { // the album plays in the Spotify app: its next or previous song there
    if (spSong) spSong = { ...spSong, title: d > 0 ? "Next song…" : "Back a song…" }; renderNow();
    return (d > 0 ? Sp.remote.next() : Sp.remote.prev()).then(() => spSongCheck(700), e => { toast(e.message || "Spotify didn't answer."); spSongCheck(0); });
  }
  const pr = RYMMode.progress && RYMMode.progress();
  if (r.type === "youtube" && pr && pr.songs.length > 1) return RYMMode.skipSong(d); // YouTube's video with song marks: on or back a song
  rymAlbum(d);
}
function rymAlbum(d) { // the genre's next (or previous) album; past its last, another RYM genre
  const r = RYMMode.now(); if (!r) return;
  if (d < 0) { const b = rymBack.pop(); return b ? playRym(b.slug, b.key, true) : toast("Nothing to go back to."); }
  const key = RYMMode.stepKey(1);
  if (key) return playRym(r.slug, key);
  if (PF.src !== "spotify") return shuffle();
  loadRym().then(rg => { const test = rymTest(rymFlt), pool = rg.filter(g => g._play > 0 && (!test || test(g))); if (!pool.length) return; const g = pickFresh(pool, g => g.slug === r.slug, g => rymHeard.has(g.slug)); toast(`That was ${r.genre}'s last album. On to ${g.name}.`); playRym(g.slug, null); }, e => toast(e.message));
}
setInterval(() => { if (!document.hidden && view === "now" && spAlbum()) spSongCheck(0); }, 15000);
// Keep playing at a genre's last album: on to another genre the way the round button goes (Shuffle picks from: RYM keeps it RYM)
if (window.RYMMode && RYMMode.onGenreEnd) RYMMode.onGenreEnd(() => { rymAlbum(1); return true; });
addEventListener("rym-now", () => { rymLive = !!(RYMMode.onNow() && RYMMode.now()); renderNow(); }); // an album from a genre's page too
const songOf = g => ({ t: g.track, a: g.artist, p: g.preview || "", u: g.url || "", i: g.track_id || "", g: g.slug, v: g.via || "" });
const songFrom = s => ({ track: s.t, artist: s.a, track_id: s.i || (s.p ? "p:" + s.p : "u:" + s.u), preview: s.p || "", url: s.u || "", page: "", via: s.v || (s.u ? (/archive\.org/.test(s.u) ? "free release" : "Apple preview") : "") });
const songKey = s => s.i || s.p || s.u;
function playList(name, list, at) { // My songs or History: plays down the list
  if (!list.length) return;
  const item = list[at], g = bySlug.get(item.g); if (!g) return toast("That genre isn't here any more.");
  story = null; const t = turn;
  loadSongs(g).then(() => { if (t !== turn) return; const n = adopt(g, songFrom(item)); playSong(g, n); ctx = { name, list, at }; queueNext(); renderNow(); });
}
function listNext(isAuto) { if (!ctx) return; if (ctx.at + 1 >= ctx.list.length) { const name = ctx.name; ctx = null; toast(`That was the end of ${name}.`); return isAuto ? nextSong(true) : null; } playList(ctx.name, ctx.list, ctx.at + 1); }

// ---- events from the phone's player (and the <audio> stand-in)
window.fromNative = ev => {
  if (ev === "shown" || ev === "hidden") return visibility(ev === "shown");
  if (extKey && /^(ext-|next$|prev$)/.test(ev)) return extDo(ev); // the lock screen's buttons, while YouTube has the sound
  if (window.Sounds && Sounds.on()) return Sounds.ev(ev); // the Sounds tab has the player
  if (full) { if (ev === "playing") { NP.stop(); nativeOn = false; } if (ev === "next") next(); if (ev === "prev") goBack(); return; } // another player has it (and a preview that got going late stops)
  if (ev === "advanced") return advanced();
  if (ev === "stuck") { toast("Can't reach the songs. Check the internet connection."); return renderNow(); }
  if (ev === "ended") return ended();
  if (ev === "error") return playing ? missed(playing, playing.track_id) : null;
  if (ev === "next") return next();
  if (ev === "prev") return goBack();
  if (ev === "playing") began();
  renderNow();
};
function visibility(on) { // YouTube plays on with the screen off or another app in front (the phone keeps the page and player awake)
  seen = on; SPP.seen(on); if (on) SPP.warm(); // back on screen: Spotify made ready before the next press of play
  if (on && ytHeld && full && eng === YTP) { ytHeld = false; YTP.resume(); }
  if (on) renderNow();
}
// ---- a YouTube player has the sound (an Every Noise song or a RYM album): the phone's media service shows it on the
// lock screen and keeps the app awake; its buttons come back here as "ext-..." events, "next" and "prev"
let extKey = "", extSrc = "";
function extNow() {
  if (nativeOn && NP.on() || window.Sounds && Sounds.on()) return null; // the phone's own player has the sound
  const r = window.RYMMode && RYMMode.now && RYMMode.now(), rym = r && r.type === "youtube" ? r : null;
  const en = full && eng === YTP && playing ? playing : null, enOn = en && !YTP.paused();
  const song = s => s ? s.title : "";
  if (rym && (rym.playing || !enOn)) return { src: "rym", t: song(rym.song) || rym.album, a: rym.artist, g: rym.song ? rym.album : rym.genre, on: !!rym.playing };
  if (en) return { src: "en", t: en.track || en.genre, a: en.artist || "", g: en.genre || "", on: !!enOn };
  return null;
}
function syncExt() {
  if (!NATIVE || !NATIVE.ytNow) return;
  const x = extNow(), key = x ? [x.src, x.t, x.a, x.g, x.on].join("|") : "";
  if (key === extKey) return;
  extKey = key; extSrc = x ? x.src : "";
  if (x) NATIVE.ytNow(x.t || "", x.a || "", x.g || "", x.on); else NATIVE.ytEnd();
}
function extDo(ev) {
  const x = extNow(); if (!x) return;
  const want = ev === "ext-play" ? true : ev === "ext-pause" ? false : null;
  if (x.src === "rym") {
    if (ev === "next" || ev === "prev") RYMMode.skipSong(ev === "next" ? 1 : -1);
    else if (want === null || want !== x.on) RYMMode.toggle();
  } else {
    if (ev === "next") next(); else if (ev === "prev") goBack();
    else if (want === null || want !== x.on) play(playing);
  }
  setTimeout(syncExt, 400);
}
addEventListener("rym-now", () => syncExt());
document.addEventListener("visibilitychange", () => { if (!NATIVE) visibility(!document.hidden); });
YTP.onchange = () => { if (!full || eng !== YTP) { if (!YTP.paused()) YTP.stop(); return; } /* a video told to stop that started anyway */ if (!YTP.paused() && YTP.begun()) began(); renderNow(); };
YTP.onended = () => { if (full && eng === YTP) ended(); };
YTP.onfail = () => { if (full && eng === YTP && playing) { if (playing.yt) { toast("That video won't play here."); return missed(playing, playing.track_id); } toast("That video won't play here. Playing the preview."); clip(playing); } };
YTP.onswitch = () => { renderSettings(); if (playing && full) { const was = !isPaused(); pauseAll(); full = false; if (was) start(playing); } renderNow(); };
Sp.onstate = why => { if (why === "elsewhere") toast("Spotify is playing something else now."); if (full && eng === SPP && SPP.begun() && !SPP.paused()) lookAhead(); renderNow(); };
Sp.onended = () => { if (full && eng === SPP) ended(); };
// Spotify went on to the next song by itself: the screen goes with it, to the song Spotify was handed for after this one
Sp.ontrack = () => { if (full && eng === SPP) {
  if (spNext && spNext.id === SPP.current()) upcoming = spNext.up; spNext = null; // even if something cleared what comes next meanwhile
  const u = upcoming; advanced();
  if (u && playing && eng === SPP) { const nx = peekNext(), after = nx && spId(nx.song.track_id) ? nx.song.track_id : ""; if (after) { upcoming = nx.up; spNext = { id: after, up: nx.up }; } SPP.setNext(after); }
} };
Sp.onfail = e => { if (full && eng === SPP && playing) { toast(e.message || "Spotify couldn't play it."); clip(playing); } };
Sp.onchange = msg => { if (msg) toast(msg); renderSettings(); renderNow(); };
$("ytToPreview").onclick = () => { if (playing) clip(playing); };

// ---------- favorites and history
let favG = store.get("en-favG", []), favS = store.get("en-favS", []), hist = store.get("en-hist", []), rymHist = store.get("en-rym-hist", []); // rymHist: RYM albums played, newest first
const saveFavs = () => { store.set("en-favG", favG); store.set("en-favS", favS); GistSync.changed(); };
const isFavG = slug => favG.includes(slug), isFavS = s => favS.some(o => songKey(o) === songKey(s));
function starGenre(g) { const on = isFavG(g.slug); favG = on ? favG.filter(k => k !== g.slug) : [g.slug, ...favG]; saveFavs(); toast(on ? `Took ${g.genre} out of your Library` : `Starred ${g.genre}. It's in your Library`); renderNow(); renderPage(); }
function likeSong(s) {
  const on = isFavS(s); favS = on ? favS.filter(o => songKey(o) !== songKey(s)) : [s, ...favS]; saveFavs();
  toast(on ? `Took “${s.t}” out of your Library` : `Kept “${s.t}” in your Library`); renderNow();
  if (!on && Sp.status().linked && spId(s.i)) Sp.save(s.i, true).then(() => toast(`Kept “${s.t}” in your Library and in Spotify's`), () => {});
}
function heardLater(g) { // into the history once it has played for 5 seconds
  const id = g.track_id, t = turn;
  setTimeout(() => {
    if (t !== turn || playing !== g || g.track_id !== id || isPaused()) return;
    hist.unshift({ ...songOf(g), at: Date.now() }); if (hist.length > 1000) hist.length = 1000; store.set("en-hist", hist);
    if (view === "library" && libTab === "history") renderLibrary();
  }, 5000);
}

// =====================================================================
// SCREENS
// =====================================================================
let view = "now";
const VIEWS = ["now", "explore", "sounds", "library", "more"];
function show(v) {
  view = v; closePage(true); // RYM's list stays open behind the other tabs, scrolled where it was
  if (v === "explore" && isRym()) document.body.dataset.mode = "rym";
  else if (isRym()) document.body.dataset.mode = "explore";
  for (const k of VIEWS) { $("v-" + k).hidden = k !== v; $("t-" + k).setAttribute("aria-pressed", k === v); }
  if (v === "explore") {
    if (isRym()) { $("q").placeholder = "RYM genres"; if (window.RYMMode && !RYMMode.isOpen()) { rymOnly(); RYMMode.open({ q: $("q").value }); } if (window.RYMMode) $("fBadge").hidden = RYMMode.tier() === "all"; }
    else { $("rymWrap").hidden = true; renderList(); }
  }
  if (v === "library") renderLibrary(); if (v === "more") renderSettings(); if (v === "sounds" && window.Sounds) Sounds.render(true);
  renderNow();
}
for (const k of VIEWS) $("t-" + k).onclick = () => show(k);
const PAL = c => { const r = document.documentElement.style; r.setProperty("--accent", c); r.setProperty("--on", onColor(c)); };
const mmss = s => !isFinite(s) || s < 0 ? "0:00" : Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");
function whereText(g) {
  if (ctx) return `${ctx.name} · ${ctx.at + 1} of ${ctx.list.length}`;
  if (story && story.g === g) return `Its artists · ${story.at + 1} of ${story.list.length}`;
  if (isWeird() && g.score >= 0 && match[g.i]) return `Weird · ${Math.round(g.score)} of 100`;
  if (isUnder() && g.uscore != null && match[g.i]) return `Underground · ${Math.round(g.uscore)}`;
  if (isWorld() && g.world && match[g.i]) return g.places.join(", ");
  return `Number ${num(g.rank)} of ${num(N)}`;
}
function renderNow() {
  setTimeout(syncExt);
  if (rymOn()) return renderRymNow();
  $("rymNow").hidden = true; $("likeGenre").hidden = false; $("keepBtn").parentNode.style.display = "";
  const g = playing, on = !!g && !isPaused(), yt = full && eng === YTP && !!g;
  $("keepBtn").setAttribute("aria-pressed", !!keep); $("stayBtn").setAttribute("aria-pressed", !!stay);
  if (g) {
    PAL(g.color);
    $("gName").textContent = g.genre; $("sTitle").textContent = g.track || ""; $("sArtist").textContent = (g.of && Apple.norm(g.of) !== Apple.norm(g.artist) ? `${g.artist} (with ${g.of})` : g.artist) || "";
    $("fWhere").textContent = (failed === g ? "Can't play this one · " : "") + whereText(g) + (full ? eng === SPP ? " · Spotify" : " · YouTube" : "");
    $("ytSong").textContent = `${g.track} · ${g.artist}`;
  }
  $("fOpen").hidden = !g; $("face").hidden = yt; $("ytLine").hidden = !yt; $("ytToPreview").hidden = !!(g && g.yt); if (yt) $("ytCard").hidden = false; $("v-now").classList.toggle("ytOn", !$("ytCard").hidden); $("sArtist").disabled = !g;
  for (const b of [$("toggle"), $("miniToggle")]) { setIc(b, on ? "pause" : "play"); b.setAttribute("aria-label", on ? "Pause" : "Play"); }
  const s = g && songOf(g), fs = !!s && isFavS(s), fg = !!g && isFavG(g.slug);
  $("likeSong").disabled = !g; $("likeSong").setAttribute("aria-pressed", fs); $("likeSong").setAttribute("aria-label", fs ? "In your Library" : "Keep this song");
  $("likeGenre").disabled = !g; $("likeGenre").setAttribute("aria-pressed", fg); $("likeGenre").setAttribute("aria-label", fg ? "In your genres" : "Star this genre");
  $("next").disabled = $("byNext").disabled = !g; $("prev").disabled = !back.length;
  $("byNext").setAttribute("aria-pressed", stay); setIc($("byNext"), "person"); $("byNext").setAttribute("aria-label", "Another song by this artist"); $("next").setAttribute("aria-label", "Next song"); $("prev").setAttribute("aria-label", "Back");
  renderPF();
  // the small player under the other screens
  const mini = !!g && (view !== "now" || !$("page").hidden);
  $("mini").hidden = !mini; document.body.classList.toggle("mini", mini);
  { // YouTube's video moves into the small player and back, still playing (moveBefore keeps it running)
    const card = $("ytCard"), box = $("miniVid"), inMini = mini && yt && !card.hidden && !!box.moveBefore;
    if (inMini && card.parentNode !== box) box.moveBefore(card, null);
    else if (!inMini && card.parentNode === box) $("v-now").moveBefore(card, $("ytLine"));
    $("mini").classList.toggle("vid", inMini); document.body.classList.toggle("minivid", inMini);
    const fold = inMini && store.get("miniFold", false);
    $("miniFold").hidden = !inMini; $("miniFold").setAttribute("aria-label", fold ? "Show the video" : "Fold the video away");
    $("mini").classList.toggle("folded", fold); document.body.classList.toggle("minifold", fold);
  }
  if (g) { $("miniTitle").textContent = g.track || g.genre; $("miniSub").textContent = `${g.artist} · ${g.genre}`; $("miniDot").style.background = g.color; }
  $("miniNext").setAttribute("aria-label", "Next song");
  if (window.Sounds) Sounds.mini(); // a sound from the Sounds tab shows there instead
  showUpNext();
  tick();
}
// what Keep playing plays when this song ends, worked out the way ended() goes on
function upNext() {
  const g = playing; if (!g || rymOn()) return "";
  if (!keep) return "Nothing. Keep playing is off";
  if (fwd.length) return "The song you stepped back from";
  if (story && story.g === g && story.list[story.at + 1]) return "A song by " + story.list[story.at + 1];
  if (ctx) { const it = ctx.list[ctx.at + 1]; return it ? `${it.t}, ${it.a}` : `The end of ${ctx.name}`; }
  if (stay) return "Another song by " + artistOf(g);
  if (PF.src === "favs") return "Another pick from your Library";
  const done = (ranIn === g ? ran : 0) + (g.track_id !== lastId || ranIn !== g ? 1 : 0);
  if (auto && PF.src === "spotify" && PF.flt !== "all" && done >= autoN) {
    const to = S.mode === PF.flt && match[g.i] ? stepOf(g) : null, how = { weird: "Weirder", underground: "Deeper", world: "Travel on" }[PF.flt];
    return to ? `${how}: ${to.genre}` : `Another ${FLTS.find(x => x[0] === PF.flt)[1]} genre`;
  }
  const n = g.songs ? freshIn(g) : -1;
  if (n >= 0) { const s = g.songs[n]; return `${s.track}, ${s.artist}`; }
  return "More from " + g.genre;
}
function showUpNext() { let t = ""; try { t = upNext(); } catch {} $("upNext").hidden = !t; $("upTxt").textContent = t; $("upNext").disabled = !keep; }
$("upNext").onclick = () => { if (keep) next(); };
function renderRymNow() { // a RYM album from Play from: the genre, the album and its artist; the player under them
  const r = RYMMode.now(), on = !!r.playing, yt = r.type === "youtube";
  if (r.color) PAL(r.color);
  const sp = r.type === "spotify" && spSong && spSong.album ? spSong : null, song = r.song ? r.song.title : sp ? sp.title : "";
  $("gName").textContent = r.genre; $("sTitle").textContent = song || r.album || ""; $("sArtist").textContent = r.artist || ""; $("sArtist").disabled = true;
  $("fWhere").textContent = "RYM · " + (song ? r.album + " · " : "") + (r.msg || (r.type === "spotify" ? "In the Spotify app" : r.type === "youtube" ? "YouTube" : "Deezer"));
  $("fOpen").hidden = false; $("face").hidden = yt; $("ytCard").hidden = true; $("ytLine").hidden = true; $("rymNow").hidden = false;
  $("v-now").classList.toggle("ytOn", yt);
  for (const b of [$("toggle"), $("miniToggle")]) { setIc(b, on ? "pause" : "play"); b.setAttribute("aria-label", on ? "Pause" : "Play"); }
  const fav = RYMMode.isFav(RYMMode.favKey());
  $("likeSong").disabled = true; $("likeSong").setAttribute("aria-pressed", false);
  $("likeGenre").disabled = false; $("likeGenre").setAttribute("aria-pressed", fav); $("likeGenre").setAttribute("aria-label", fav ? "In your Library" : "Keep this album");
  const songs = spAlbum() || r.type === "youtube" && RYMMode.progress && (RYMMode.progress() || { songs: [] }).songs.length > 1;
  $("next").disabled = false; $("prev").disabled = !songs && !rymBack.length; $("keepBtn").parentNode.style.display = "none"; // Keep playing and Same artist are for Every Noise's songs
  $("next").setAttribute("aria-label", songs ? "Next song" : "Next album"); $("prev").setAttribute("aria-label", songs ? "Back a song" : "Previous album");
  $("byNext").disabled = false; setIc($("byNext"), "library"); $("byNext").setAttribute("aria-pressed", false); $("byNext").setAttribute("aria-label", "Next album in " + r.genre);
  renderPF();
  const mini = view !== "now" || !$("page").hidden;
  $("mini").hidden = !mini; document.body.classList.toggle("mini", mini); $("mini").classList.remove("vid", "folded"); document.body.classList.remove("minivid", "minifold"); $("miniFold").hidden = true;
  $("miniTitle").textContent = r.album || r.genre; $("miniSub").textContent = `${r.artist} · ${r.genre}`; $("miniDot").style.background = r.color || "var(--accent)";
  $("seek").value = 0; $("seek").style.setProperty("--p", "0%"); $("tPos").textContent = $("tDur").textContent = "";
  if (window.Sounds) Sounds.mini();
}
function tick() {
  if (rymOn()) return;
  const d = playing ? dur() : 0, p = playing ? pos() : 0;
  if (!seeking) { const v = d ? Math.min(1000, p / d * 1000) : 0; $("seek").value = v; $("seek").style.setProperty("--p", v / 10 + "%"); $("miniBar").style.setProperty("--p", (window.Sounds && Sounds.on() ? Sounds.bar() : v / 10) + "%"); $("tPos").textContent = mmss(p); }
  $("tDur").textContent = mmss(d);
}
setInterval(() => { if (!document.hidden && ((view === "now" && $("page").hidden) || !$("mini").hidden)) tick(); }, 500);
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
{ // the Now screen's seek bar
  const bar = $("seek"); let lastGo = 0;
  const show = v => { bar.value = v; bar.style.setProperty("--p", v / 10 + "%"); $("tPos").textContent = mmss(v / 1000 * dur()); };
  const go = v => { const d = dur(); lastGo = Date.now(); if (playing && d > 0) (full ? eng : NP).seek(v / 1000 * d); };
  Scrub($("seekZone"), bar, { can: () => !rymOn() && !!playing && dur() > 0, move: v => { seeking = true; show(v); }, go, end: () => { seeking = false; tick(); } });
  bar.oninput = e => { $("tPos").textContent = mmss(e.target.value / 1000 * dur()); };
  bar.onchange = e => { if (Date.now() - lastGo > 600) go(+e.target.value); }; // keyboard and screen readers: no finger reaches the slider itself
}
const soundsOn = () => window.Sounds && Sounds.on();
$("toggle").onclick = toggle; $("miniToggle").onclick = () => soundsOn() ? Sounds.toggle() : toggle(); $("next").onclick = next; $("miniNext").onclick = () => soundsOn() ? Sounds.next() : next(); $("prev").onclick = goBack;
$("shuffle").onclick = () => shuffle(); $("byNext").onclick = () => rymOn() ? rymAlbum(1) : nextBy();
// the ways to play, always on the Now screen: Keep playing and Stay with the artist
$("keepBtn").onclick = () => setKeep(!keep); $("stayBtn").onclick = () => setStay(!stay);
$("likeSong").onclick = () => !rymOn() && playing && likeSong(songOf(playing));
$("likeGenre").onclick = () => { if (rymOn()) { toast(RYMMode.favNow() ? "Kept in your Library" : "Taken out of your Library"); return renderNow(); } if (playing) starGenre(playing); };
$("gName").onclick = $("fOpen").onclick = () => { if (rymOn()) return openRymFav({ slug: RYMMode.now().slug }); if (playing) openPage(playing); };
$("miniOpen").onclick = () => soundsOn() ? Sounds.reveal() : show("now");
$("sArtist").onclick = () => playing && artistSheet(playing, artistOf(playing));
$("nowMore").onclick = () => sheet("Playing", body => {
  const g = playing, out = [];
  const rn = rymOn() ? RYMMode.now() : null;
  if (rn) {
    out.push(el("h3", { textContent: rn.album || rn.genre }), el("div", { className: "card" },
      opt("compass", "Its genre's page", `${rn.genre}: all its albums, its history`, () => { closeSheet(); openRymFav({ slug: rn.slug }); }),
      opt("search", "Find it on YouTube", "Opens YouTube's search", () => openOut("https://www.youtube.com/results?search_query=" + encodeURIComponent(`${rn.artist} ${rn.album}`)))));
    return body.append(...out);
  }
  if (g) {
    const spOk = spId(g.track_id), q = encodeURIComponent(`${g.artist} ${g.track}`), st = Sp.status();
    const list = [opt("search", "Find it on YouTube", "Opens YouTube's search", () => openOut("https://www.youtube.com/results?search_query=" + q))];
    list.unshift(spOk ? opt("play", "Open in Spotify", "The Spotify app plays the whole song", () => Sp.openApp(g.track_id)) : opt("search", "Look for it on Spotify", "Opens Spotify's search", () => openOut("https://open.spotify.com/search/" + q)));
    if (st.linked && spOk) list.push(opt("heart", "Save to your Spotify library", "", () => Sp.save(g.track_id, true).then(() => toast("Saved to your Spotify library"), e => toast(e.message))));
    if (g.page) list.push(opt("globe", g.via === "Apple preview" ? "This song on Apple Music" : "This release on the Internet Archive", "", () => openOut(g.page)));
    out.push(el("h3", { textContent: g.track }), el("div", { className: "card" }, ...list));
  }
  body.append(...out);
});
let pressTimer = 0;
$("shuffle").addEventListener("touchstart", () => { pressTimer = setTimeout(() => { pressTimer = -1; $("nowMore").click(); }, 550); }, { passive: true });
$("shuffle").addEventListener("touchend", e => { if (pressTimer === -1) e.preventDefault(); clearTimeout(pressTimer); pressTimer = 0; });

// ---- one artist: their songs, staying with them, and their other genres
function artistSheet(g, artist) {
  sheet(artist, body => {
    const box = el("div"), also = el("div");
    body.append(el("div", { className: "card" }, sw("Stay with this artist", "Next plays their other songs", stay, v => { setStay(v); refill(); })), box, also);
    box.append(el("p", { className: "quiet", textContent: "Finding their songs…" }));
    artistSongs(g, artist).then(list => {
      if (!box.isConnected) return;
      const ul = el("ul", { className: "list" }), at = list.findIndex(x => playing === g && sameSong(x, g)), first = Math.max(8, at + 1);
      let shown = first;
      const foot = el("div", { className: "foot" }), grow = () => { ul.querySelectorAll("li").forEach((li, i) => { li.hidden = i >= shown; }); const left = list.length - Math.min(shown, list.length);
        foot.replaceChildren(...(left > 0 ? [btn("link", `Show ${Math.min(10, left)} more`, () => { shown += 10; grow(); })] : []), ...(shown > first && list.length > first ? [btn("link", "Show fewer", () => { shown = first; grow(); box.scrollIntoView({ block: "start" }); })] : [])); };
      for (const x of list) {
        const on = playing === g && sameSong(x, g), li = el("li", { className: on ? "on" : "" });
        const b = el("button", { className: "main" }, el("i", { className: "pi" }, ic(on && !isPaused() ? "pause" : "play")), el("span", {}, el("b", { textContent: x.track }), el("small", { textContent: [x.album || (Apple.norm(x.artist) !== Apple.norm(artist) ? "with " + x.artist : ""), x.via].filter(Boolean).join(" · ") || artist })));
        b.disabled = !canHear(x); b.onclick = () => { if (on) play(g); else playBy(g, x); refill(); };
        li.append(b); ul.append(li);
      }
      box.replaceChildren(el("h3", { textContent: plural(list.length, "song") }), ul, foot); grow();
    }, () => { if (box.isConnected) box.replaceChildren(el("p", { className: "quiet", textContent: "Couldn't reach the song search." })); });
    loadArtists().then(() => {
      const a = findArtist(artist), list = a ? [...a.set].filter(i => i !== g.i).map(i => G[i]) : [];
      if (!list.length || !also.isConnected) return;
      also.append(el("h3", { textContent: "Also in" }), el("div", { className: "pills" }, ...list.slice(0, 24).map(o => btn("", o.genre, () => { closeSheet(); playArtist(o, artist); }))));
    }, () => {});
  }, true);
}

// ---------- explore: the list, search, chips, modes, filters and order
const RH = 50, LW = $("listWrap");
function scoreOf(g) { return isWeird() ? Math.round(g.score) : isUnder() ? Math.round(g.uscore) : S.sort === "year" ? (g.year || "") : SOUND.includes(S.sort) ? Math.round(g[S.sort]) : ""; }
function subOf(g) {
  if (isWorld() && g.world) return [g.places.join(", "), g.kind].join(" · ");
  if (isWeird()) { const top = MEASURES.filter(m => g[m.k] !== null && g[m.k] >= 85).sort((a, b) => g[b.k] - g[a.k]).slice(0, 2).map(m => m.short); return [top.join(", ") || "Odd all round", g.families[0]].filter(Boolean).join(" · "); }
  if (S.sort === "year" && g.year) return `Began ${g.year} · ${g.families[0] || ""}`;
  return [...g.families.slice(0, 1), ...g.regions.slice(0, 1)].join(" · ") || `Number ${num(g.rank)}`;
}
let listAt = -1;
function renderList() {
  if (view !== "explore") return;
  $("count").textContent = S.count || ""; $("empty").hidden = results.length > 0; LW.hidden = !results.length;
  $("space").style.height = results.length * RH + "px";
  const a = Math.max(0, Math.floor(LW.scrollTop / RH) - 6), b = Math.min(results.length, a + Math.ceil((LW.clientHeight || 400) / RH) + 12), rows = []; listAt = a;
  for (let n = a; n < b; n++) {
    const g = results[n], on = playing === g, p = el("button", { className: "pl", ariaLabel: (on && !isPaused() ? "Pause " : "Play ") + g.genre }, el("i", {}, ic(on && !isPaused() ? "pause" : "play")));
    p.style.setProperty("--c", g.color); p.style.setProperty("--cOn", onColor(g.color));
    p.onclick = () => { if (playing === g) play(g); else startGenre(g); renderList(); };
    const nm = el("button", { className: "nm" }, el("b", { textContent: g.genre }), el("small", { textContent: subOf(g) })); nm.onclick = () => openPage(g);
    const row = el("div", { className: "row" + (on ? " on" : "") }, p, nm, el("span", { className: "sc", textContent: scoreOf(g) }));
    row.style.top = n * RH + "px"; rows.push(row);
  }
  $("space").replaceChildren(...rows);
  renderChips();
}
let listFrame = 0; LW.addEventListener("scroll", () => { if (!listFrame) listFrame = requestAnimationFrame(() => { listFrame = 0; const a = Math.max(0, Math.floor(LW.scrollTop / RH) - 6); if (a !== listAt) renderList(); }); }, { passive: true });
function renderChips() {
  const out = [], chip = (t, fn, cls) => { const b = el("button", { className: cls || "" }, t, ic("x")); b.onclick = () => { fn(); applyFilters(); renderList(); }; out.push(b); };
  if (S.artist) chip("Artist: " + S.artist.n, () => { S.artist = null; });
  if (isExplore()) {
    if (S.like) chip("Like " + S.like, () => { S.range = {}; S.like = null; });
    else for (const [k, [a, b]] of Object.entries(S.range)) chip(`${a <= 0 ? DIM[k].lo : DIM[k].hi}`, () => { delete S.range[k]; });
    for (const f of S.fam) chip(f, () => S.fam.delete(f)); for (const f of S.famX) chip(f, () => S.famX.delete(f), "no");
    for (const r of S.reg) chip(r, () => S.reg.delete(r)); for (const r of S.regX) chip(r, () => S.regX.delete(r), "no");
  }
  if (isWorld()) for (const p of GD.in) chip(p, () => GD.in.delete(p));
  $("chips").replaceChildren(...out); $("chips").hidden = !out.length;
  const changed = isExplore() ? out.length > 0 || S.qArtist : isWeird() ? JSON.stringify([...WD.w, WD.n, WD.skip, WD.trad, WD.stock, WD.spoken, WD.hits, WD.unheard, WD.rep.size, ...WD.out]) !== JSON.stringify([...WDEF().w, 300, 50, true, true, true, true, false, 0, ...WDEF().out]) : isUnder() ? UD.rep.size > 0 || UD.skip !== 1500 || UD.cap !== 40 || !UD.byName || !UD.bySound || UD.byScene || UD.unheard || UD.out.size !== UG.OUT.length || UD.signs.size !== UG.SIGNS.length : GD.in.size > 0 || GD.skip !== 1000 || GD.unheard || GD.rep.size > 0 || GD.kinds.size !== GW.KINDS.filter(x => x.on).length;
  $("fBadge").hidden = !changed;
}
let qTimer = 0, hitTurn = 0;
$("q").oninput = () => {
  if (isRym()) { $("qClear").hidden = !$("q").value; if (window.RYMMode) RYMMode.search($("q").value); return; }
  S.q = $("q").value; $("qClear").hidden = !S.q;
  clearTimeout(qTimer); qTimer = setTimeout(() => { applyFilters(); LW.scrollTop = 0; renderList(); showHits(); }, 160);
};
$("qClear").onclick = () => { $("q").value = ""; $("q").oninput(); };
$("q").addEventListener("keydown", e => { if (e.key === "Enter") $("q").blur(); });
function showHits() {
  const q = $("q").value, t = ++hitTurn;
  if (q.trim().length < 2 || /["|]|(^|\s)-/.test(q)) return ($("hits").hidden = true);
  loadArtists().then(() => {
    if (t !== hitTurn) return;
    const list = artistHits(q); if (!list.length) return ($("hits").hidden = true);
    $("hits").replaceChildren(el("p", { textContent: "Artists" }), ...list.slice(0, 3).map(a => {
      const of = [...a.set].map(i => G[i].genre), b = el("button", {}, el("b", { textContent: a.n }), el("small", { textContent: of.slice(0, 2).join(", ") + (of.length > 2 ? ` and ${of.length - 2} more` : "") }));
      b.onclick = () => pickArtist(a); return b;
    }));
    $("hits").hidden = false;
  }, () => {});
}
function pickArtist(a) { // shows only this artist's genres, and plays them
  $("hits").hidden = true; $("q").value = ""; S.q = ""; $("qClear").hidden = true; $("q").blur();
  if (!isExplore()) setMode("explore");
  S.fam.clear(); S.famX.clear(); S.reg.clear(); S.regX.clear(); S.range = {}; S.like = null; S.artist = a;
  applyFilters(); LW.scrollTop = 0; renderList();
  const g = G[[...a.set][0]]; story = null; ctx = null; playArtist(g, a.n);
}
// Explore: Every Noise or RYM, then All, Weird, World or Underground (Every Noise's modes; for RYM, a test on its genres)
let rymFlt = store.get("en-rym-flt", "all"); if (!FLTS.some(([k]) => k === rymFlt)) rymFlt = "all";
function rymOnly() { // RYM's list narrowed to its Weird, World or Underground genres, once its archive is in
  if (!window.RYMMode) return;
  if (rymFlt === "all") return RYMMode.setOnly(null);
  loadRym().then(() => { if (isRym()) RYMMode.setOnly(rymTest(rymFlt)); }, () => {});
}
function renderExSel() {
  const src = isRym() ? "rym" : "en", flt = isRym() ? rymFlt : isExplore() ? "all" : S.mode;
  $("exSrc").replaceChildren(...[["en", "Every Noise"], ["rym", "RYM"]].filter(([k]) => k !== "rym" || hasRym()).map(([k, t]) => { const b = el("button", { textContent: t }); b.setAttribute("aria-pressed", src === k); b.onclick = () => exPick(k, null); return b; }));
  $("exFlt").replaceChildren(...FLTS.map(([k, t]) => { const b = el("button", { textContent: t }); b.setAttribute("aria-pressed", flt === k); b.onclick = () => exPick(null, k); return b; }));
}
function exPick(src, flt) {
  src = src || (isRym() ? "rym" : "en"); flt = flt || (isRym() ? rymFlt : isExplore() ? "all" : S.mode);
  if (src === "rym") {
    rymFlt = flt; store.set("en-rym-flt", flt);
    if (!isRym()) setMode("rym");
    else { const heavy = (flt === "weird" && !WM) || (flt === "underground" && !UC); if (heavy) $("count").textContent = "Working it out…"; setTimeout(rymOnly, heavy ? 30 : 0); renderExSel(); }
    return;
  }
  setMode(flt === "all" ? "explore" : flt); renderExSel();
}
const SORTS = () => [
  ...(isWeird() ? [["Weirdest", "score", -1]] : isUnder() ? [["Most underground", "uscore", -1]] : []),
  ["Most popular", "popularity", -1], ["Least known", "popularity", 1], ["A to Z", "genre", 1], ["Oldest first", "year", 1], ["Newest first", "year", -1],
  ["Most energetic", "energy", -1], ["Calmest", "energy", 1], ["Most electric", "electric", -1], ["Most organic", "electric", 1], ["Bounciest", "bouncy", -1], ["Most atmospheric", "bouncy", 1], ["Most instrumental", "instrumental", -1], ["Most vocal", "instrumental", 1], ["Most varied", "dynamics", -1],
];
$("sortBtn").onclick = () => sheet("Order", body => body.append(el("div", { className: "card" }, ...SORTS().map(([t, k, d]) => opt(null, t, k === "year" ? "When it began, from Wikipedia and Wikidata. Undated ones last." : "", async () => {
  closeSheet(); S.sort = k; S.dir = d;
  if (k === "year") { try { await loadHistory(); } catch { return toast("Couldn't load the dates."); } }
  sortResults(); LW.scrollTop = 0; renderList();
}, S.sort === k && S.dir === d)))));
$("filterBtn").onclick = () => sheet(isExplore() ? "Filters" : MODES[S.mode][0], fillFilters, true);
{ // RYM mode: the same two buttons sort and narrow its genres
  const order = $("sortBtn").onclick, filters = $("filterBtn").onclick;
  $("sortBtn").onclick = () => !isRym() || !window.RYMMode ? order() : sheet("Order", body => body.append(el("div", { className: "card" },
    ...RYMMode.sorts().map(([k, t]) => opt(null, t, "", () => { closeSheet(); RYMMode.setSort(k); }, RYMMode.sort() === k)))));
  $("filterBtn").onclick = () => !isRym() || !window.RYMMode ? filters() : sheet("Which genres", body => body.append(el("div", { className: "card" },
    ...RYMMode.tiers().map(([k, t, n, why]) => opt(null, `${t} · ${num(n)}`, why, () => { closeSheet(); RYMMode.setTier(k); $("fBadge").hidden = k === "all"; }, RYMMode.tier() === k)))));
}
window.EN_GENRES = (() => { // Every Noise's genre of the same name as a RYM genre, and a way to go to it
  const key = s => String(s || "").toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/&/g, "and").replace(/[^\p{L}\p{N}]+/gu, "");
  let by = null;
  return {
    byName: n => { if (!by) { by = new Map(); for (const g of G) if (!by.has(key(g.genre))) by.set(key(g.genre), g); } return by.get(key(n)) || null; },
    show: g => { setMode("explore"); openPage(g); },
  };
})();
const changeAll = fn => v => { fn(v); applyFilters(); renderList(); refill(); };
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
  if (isExplore()) {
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

// ---------- a genre's page: Listen, Story and Similar
let pageStack = [], pageTab = store.get("en-tab", "listen"), artistN = 0, artistFor = null, artistSort = store.get("en-asort", "known"), freeOpen = false;
function openPage(g) { if (pageStack[pageStack.length - 1] !== g) pageStack.push(g); $("page").hidden = false; $("page").scrollTop = 0; renderPage(true); renderNow(); }
function closePage(all) { if ($("page").dataset.rym && window.RYMMode) RYMMode.select(null); if (all) pageStack = []; else pageStack.pop(); if (!pageStack.length) { $("page").hidden = true; $("page").replaceChildren(); } else renderPage(true); renderNow(); }
const goTo = o => openPage(o);
function renderPage(top) {
  const g = pageStack[pageStack.length - 1]; if (!g || $("page").hidden) return;
  const y = top ? 0 : $("page").scrollTop;
  const on = playing === g && !isPaused(), c = g.color, cOn = onColor(c);
  const backB = el("button", { className: "iconBtn", ariaLabel: "Back" }, ic("back")); backB.onclick = () => closePage();
  const star = el("button", { className: "iconBtn", ariaLabel: isFavG(g.slug) ? "In your genres" : "Star this genre" }, ic("star")); star.setAttribute("aria-pressed", isFavG(g.slug)); star.onclick = () => starGenre(g);
  const pb = el("button", { className: "pPlay", ariaLabel: on ? "Pause" : "Play " + g.genre }, ic(on ? "pause" : "play")); pb.onclick = () => { if (playing === g) play(g); else startGenre(g); renderPage(); };
  const sub = isUnder() && g.uscore != null ? `Underground score ${Math.round(g.uscore)} of 100` : isWorld() && g.world ? `${g.kind} · ${g.places.join(", ")}` : isWeird() && g.score >= 0 ? `Weirdness ${Math.round(g.score)} of 100` : `Number ${num(g.rank)} of ${num(N)} by popularity`;
  const head = el("div", { className: "pHead" }, el("div", { className: "pTop" }, backB, star), el("h1", { textContent: g.genre }), el("p", { textContent: sub }), rymTwin(g), pb);
  head.style.setProperty("--gc", c); head.style.setProperty("--gOn", cOn);
  const tabs = seg([["listen", "Listen"], ["story", "Story"], ["similar", "Similar"]], pageTab, v => { pageTab = v; store.set("en-tab", v); renderPage(true); }, "seg");
  const body = el("div", { className: "pBody" }); body.style.setProperty("--gc", c); body.style.setProperty("--gOn", cOn);
  if (pageTab === "listen") listenTab(g, body); else if (pageTab === "story") storyTab(g, body); else similarTab(g, body);
  const oldHead = $("page").querySelector(".pHead"), keepTabs = top && !!oldHead && $("page").scrollTop >= oldHead.offsetHeight - 2; // switching tabs: stay just under the header
  $("page").replaceChildren(head, tabs, body); $("page").scrollTop = top ? (keepTabs ? $("page").querySelector(".pHead").offsetHeight : 0) : y;
}
// the same genre in RYM: its page when the archive has one by this name, else RYM's genres searched for the name
let rymTwins = null;
function rymTwin(g) {
  if (!hasRym()) return null;
  if (!RYMMode.loaded()) { loadRym().then(() => renderPage(), () => {}); return null; }
  if (!rymTwins) { rymTwins = new Map(); const by = EN_GENRES.byName; for (const r of (RYMMode.all ? RYMMode.all() : RYMMode.list())) { const e = (r.near && by(r.near)) || by(r.name); if (e && !rymTwins.has(e.slug)) rymTwins.set(e.slug, r); } }
  const r = rymTwins.get(g.slug), n = r && r.albums ? r.albums.length : 0;
  const b = el("button", { className: "twin" }, el("span", { textContent: !r ? "Look for it on RYM" : (r.name.toLowerCase() === g.genre.toLowerCase() ? "Also on RYM" : "On RYM as " + r.name) + (n ? `, ${plural(n, "album")}` : "") }), ic("up"));
  b.onclick = () => { if (r) return openRymFav({ slug: r.slug }); setMode("rym"); show("explore"); $("q").value = g.genre; $("q").oninput(); };
  return b;
}
function listenTab(g, body) {
  if (!isExplore()) {
    const to = stepOf(g), [t, icon, none] = STEP[S.mode];
    const go = btn("btn primary", to ? t : none, () => { startGenre(to); openPage(to); }, icon); go.disabled = !to;
    body.append(el("div", { className: "pair" }, go, btn("btn", "Not this", () => { notThis(g); closePage(); }, "no")));
  }
  const box = el("div"); body.append(box);
  if (!g.songs || !HIS) { box.append(el("p", { className: "quiet", textContent: "Loading its artists…" })); Promise.all([loadSongs(g), loadHistory().catch(() => {})]).then(() => { if (pageStack[pageStack.length - 1] === g) renderPage(); }); }
  else artistList(g, box);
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
function artistList(g, box) {
  const rows = artistRows(g), dated = rows.filter(r => r.year).length, old = artistSort === "old" && dated >= 3, cur = playing === g ? Apple.norm(artistOf(g)) : "";
  if (old) rows.sort((x, y) => (x.year || 1e4) - (y.year || 1e4));
  if (artistFor !== g) { artistFor = g; artistN = 0; } // another genre starts short again
  const at = rows.findIndex(r => Apple.norm(r.a) === cur), first = Math.max(12, at + 1), some = rows.slice(0, Math.max(first, artistN)), left = rows.length - some.length;
  box.append(el("div", { className: "foot" }, el("h3", { textContent: `Artists (${rows.length})` }), dated >= 3 ? seg([["known", "Best known"], ["old", "Oldest"]], artistSort, v => { artistSort = v; store.set("en-asort", v); renderPage(); }) : null));
  const mine = !!story && story.g === g;
  if (rows.length > 1) box.append(btn("btn wide", mine ? "Stop going down the list" : old ? "Play its history, oldest first" : "Play one song by each", () => { if (mine) { story = null; renderPage(); } else startStory(g, rows.map(r => r.a)); }, mine ? "x" : old ? "clock" : "play"));
  const ul = el("ul", { className: "list" });
  for (const r of some) {
    const me = Apple.norm(r.a) === cur, li = el("li", { className: (me ? "on" : "") + (r.key ? " key" : "") });
    const meta = [r.year ? "from " + r.year : "", r.song ? r.song.track : "a song is found when you play it"].filter(Boolean).join(" · ");
    const b = el("button", { className: "main" }, el("i", { className: "pi" }, ic(me && !isPaused() ? "pause" : "play")), el("span", {}, el("b", { textContent: r.a }), el("small", { textContent: meta })));
    b.onclick = () => { if (me) play(g); else { if (story && story.g === g) story = null; playArtist(g, r.a); } };
    const more = el("button", { className: "tog", ariaLabel: "Songs by " + r.a }, ic("more")); more.onclick = () => artistSheet(g, r.a);
    li.append(b, more); ul.append(li);
  }
  box.append(ul);
  if (left > 0 || some.length > first) box.append(el("div", { className: "foot" }, ...(left > 0 ? [btn("link", `Show ${Math.min(12, left)} more`, () => { artistN = some.length + 12; renderPage(); })] : []), ...(some.length > first ? [btn("link", "Show fewer", () => { artistN = 0; renderPage(); })] : [])));
  if (old) box.append(el("p", { className: "note", textContent: "Start years of key artists, from Wikidata. A song can be from later in their career." }));
}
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
  if (!HIS) { loadHistory().then(() => { if (pageStack[pageStack.length - 1] === g && pageTab === "story") renderPage(); }, () => {}); }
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
    for (const d of SOUND) S.range[d] = [Math.max(0, Math.floor(g[d] - stats[d].sd * .5)), Math.min(100, Math.ceil(g[d] + stats[d].sd * .5))];
    S.like = g.genre; applyFilters(); closePage(true); show("explore"); LW.scrollTop = 0; renderList();
  }));
  const pills = (title, list) => list.length ? [el("h3", { textContent: title }), el("div", { className: "pills" }, ...list.map(o => btn("", o.genre, () => goTo(o))))] : [];
  body.append(...pills("Sounds closest", similar(g, 10)));
  const x = extra(g);
  body.append(...pills("Related on Every Noise", (x.s || []).map(i => G[i])), ...pills("Its opposite", (x.x || []).map(i => G[i])));
  const tags = [...g.families.map(f => [f, () => { S.fam.clear(); S.famX.clear(); S.fam.add(f); }]), ...g.regions.map(r => [r, () => { S.reg.clear(); S.regX.clear(); S.reg.add(r); }])];
  if (tags.length) body.append(el("h3", { textContent: "Its tags" }), el("div", { className: "pills" }, ...tags.map(([t, fn]) => btn("", t, () => { if (!isExplore()) setMode("explore"); S.artist = null; fn(); applyFilters(); closePage(true); show("explore"); LW.scrollTop = 0; renderList(); }))));
}

// ---------- library: one Favorites list (genres, songs, RYM's genres and albums, and sounds, with a filter and a search)
// and what you've heard. RYM's favorites are kept by lib/rym.js ("en-rym-favs"), the sounds' by sounds.js ("en-realm-favs").
let libTab = "favs", libKind = "all", libQ = "";
for (const k of ["favs", "history"]) $("lib-" + k).onclick = () => { libTab = k; renderLibrary(); };
const LIB_KINDS = [["all", "All"], ["genres", "Genres"], ["songs", "Songs"], ["rym", "RYM"], ["sounds", "Sounds"]];
const REALM_NAME = { animals: ["Animals", "#3f8f5a"], languages: ["Languages and voices", "#7a4fc2"], earth: ["Earth", "#2f8f9a"], places: ["Radio", "#2f6fb5"], instruments: ["Instruments", "#b5862f"] };
const libFold = s => String(s || "").toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "");
function dropKept(key, k) { store.set(key, store.get(key, []).filter(f => f.k !== k)); GistSync.changed(); dispatchEvent(new CustomEvent("en-favs", { detail: { from: "library" } })); renderLibList(); }
addEventListener("en-favs", e => { if (view === "library" && !(e.detail && e.detail.from === "library")) renderLibrary(); });
function openRymFav(f) { // its genre's page in RYM mode, and the album if it was one
  if (!window.RYMMode) return toast("RYM is not installed in this build.");
  setMode("rym"); show("explore");
  RYMMode.want(f.slug, f.album != null ? f.k : null); // after the tab, which closes any page open
}
function openSoundFav(f) { show("sounds"); if (window.Sounds && Sounds.openFav) Sounds.openFav(f); }
const dayName = t => { const d = new Date(t), now = new Date(), day = 864e5, z = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(), n = Math.round((z(now) - z(d)) / day); return n === 0 ? "Today" : n === 1 ? "Yesterday" : n < 7 ? d.toLocaleDateString("en", { weekday: "long" }) : d.toLocaleDateString("en", { day: "numeric", month: "long", year: d.getFullYear() === now.getFullYear() ? undefined : "numeric" }); };
function songRow(s, onPlay, tog) {
  const g = bySlug.get(s.g), on = !!playing && songKey(songOf(playing)) === songKey(s);
  const main = el("button", { className: "main" }, el("i", { className: "pi" }, ic(on && !isPaused() ? "pause" : "play")), el("span", {}, el("b", { textContent: s.t }), el("small", { textContent: [s.a, g && g.genre].filter(Boolean).join(" · ") })));
  main.onclick = () => on ? play(playing) : onPlay();
  return el("li", { className: on ? "on" : "" }, main, tog);
}
let rymMore = false;
function renderLibrary() {
  for (const k of ["favs", "history"]) $("lib-" + k).setAttribute("aria-pressed", k === libTab);
  const box = $("libBody"), y = box.scrollTop;
  if (libTab === "favs") {
    const q = el("input", { type: "search", placeholder: "Search your Library", value: libQ, autocomplete: "off", enterkeyhint: "search" });
    q.oninput = () => { libQ = q.value; renderLibList(); };
    box.replaceChildren(el("label", { className: "find libFind" }, ic("search"), q), el("div", { id: "libKinds", className: "pills libKinds" }), el("div", { id: "libList" }),
      btn("link", "Bring your Library over from the website", importSheet));
    renderLibList();
    box.scrollTop = y;
    return;
  }
  const ul = el("ul", { className: "list" }); box.replaceChildren();
  if (rymHist.length) { // RYM albums, newest first: one tap plays it again
    const n = Math.min(rymHist.length, rymMore ? 50 : 5), list = el("ul", { className: "list" }, ...rymHist.slice(0, n).map(h => {
      const en = window.EN_GENRES && EN_GENRES.byName && EN_GENRES.byName(h.name), on = rymOn() && RYMMode.favKey() === h.k;
      const main = el("button", { className: "main" }, el("i", { className: "dot" }), el("span", {}, el("b", { textContent: h.album || h.name }), el("small", { textContent: [h.artist, h.name, dayName(h.at)].filter(Boolean).join(" · ") })));
      main.firstChild.style.background = en ? en.color : "var(--accent)"; main.onclick = () => { playRym(h.slug, h.k); show("now"); };
      return el("li", { className: on ? "on" : "" }, main);
    }));
    box.append(el("h3", { textContent: "RYM albums" }), list);
    if (rymHist.length > 5) box.append(btn("link", rymMore ? "Show fewer" : `Show ${Math.min(45, rymHist.length - 5)} more`, () => { rymMore = !rymMore; renderLibrary(); }));
  }
  if (!hist.length) box.append(el("p", { className: "empty", textContent: rymHist.length ? "No Every Noise songs yet." : "Nothing yet. Songs show up here after five seconds of playing, RYM albums once they start." }));
  else {
    const count = new Map(); for (const h of hist) count.set(h.g, (count.get(h.g) || 0) + 1);
    const most = [...count].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k]) => bySlug.get(k)).filter(Boolean);
    box.append(el("h3", { textContent: "Heard most" }), el("div", { className: "pills" }, ...most.map(g => btn("", `${g.genre} ${count.get(g.slug)}`, () => openPage(g)))));
    let day = "";
    hist.slice(0, 300).forEach((s, n) => {
      const d = dayName(s.at); if (d !== day) { day = d; ul.append(el("li", { className: "head", textContent: d })); }
      const t = el("button", { className: "tog", ariaLabel: isFavS(s) ? "In your songs" : "Save this song" }, ic("heart")); t.setAttribute("aria-pressed", isFavS(s));
      t.onclick = () => { const { at, ...song } = s; likeSong(song); renderLibrary(); };
      ul.append(songRow(s, () => playList("History", hist.slice(n).map(({ at, ...x }) => x), 0), t));
    });
  }
  box.append(ul);
  if (libTab === "history" && (hist.length || rymHist.length)) box.append(btn("link", "Clear the history", () => sheet("Clear the history?", b => b.append(el("p", { className: "quiet", textContent: `Forgets all ${plural(hist.length, "song")}${rymHist.length ? ` and ${plural(rymHist.length, "RYM album")}` : ""} heard. What you saved stays.` }), el("div", { className: "pair" }, btn("btn", "Keep it", closeSheet), btn("btn primary", "Clear it", () => { hist = []; rymHist = []; store.set("en-hist", hist); store.set("en-rym-hist", rymHist); closeSheet(); renderLibrary(); }))))));
  box.scrollTop = y;
}
function renderLibList() {
  const box = $("libList"), kinds = $("libKinds"); if (!box) return;
  const t = libFold(libQ.trim()), hit = (...s) => !t || libFold(s.join(" ")).includes(t);
  const mine = favGenres(), rym = store.get("en-rym-favs", []), snd = store.get("en-realm-favs", []);
  const all = { genres: mine.length, songs: favS.length, rym: rym.length, sounds: snd.length };
  kinds.replaceChildren(...LIB_KINDS.map(([k, name]) => {
    const b = el("button", {}, name, el("span", { className: "n", textContent: num(k === "all" ? Object.values(all).reduce((a, b) => a + b, 0) : all[k]) }));
    b.setAttribute("aria-pressed", libKind === k); b.onclick = () => { libKind = k; renderLibList(); }; return b;
  }));
  const out = [], want = k => libKind === "all" || libKind === k;
  const section = (k, title, rows, none, extra) => {
    if (!want(k)) return;
    if (libKind === "all" && !rows.length && (t || !all[k])) return; // All: only the kinds with something to show
    out.push(el("h3", { className: "libHead", textContent: `${title} (${num(rows.length)})` }));
    if (extra && rows.length && !t) out.push(extra);
    out.push(rows.length ? el("ul", { className: "list" }, ...rows) : el("p", { className: "empty", textContent: t ? "None match." : none }));
  };
  const star = (label, fn) => { const b = el("button", { className: "tog", ariaLabel: label }, ic("star")); b.setAttribute("aria-pressed", "true"); b.onclick = fn; return b; };
  section("genres", "Genres", mine.filter(g => hit(g.genre, ...g.families)).map(g => {
    const on = playing === g, main = el("button", { className: "main" }, el("i", { className: "dot" }), el("span", {}, el("b", { textContent: g.genre }), el("small", { textContent: g.families.join(", ") || "Number " + num(g.rank) })));
    main.firstChild.style.background = g.color; main.onclick = () => openPage(g);
    const p = el("button", { className: "tog", ariaLabel: "Play " + g.genre }, ic(on && !isPaused() ? "pause" : "play")); p.onclick = () => { on ? play(g) : startGenre(g); renderLibList(); };
    return el("li", { className: on ? "on" : "" }, main, p);
  }), "No genres yet. Press the star while one plays, or on a genre's page.", libKind === "genres" ? btn("big slim", "Shuffle what I saved", () => { setPF("favs", "all"); shuffle(); show("now"); }, "shuffle") : null);
  const songs = favS.map((s, n) => [s, n]).filter(([s]) => hit(s.t, s.a, (bySlug.get(s.g) || {}).genre));
  section("songs", "Songs", songs.map(([s, n]) => {
    const tg = el("button", { className: "tog", ariaLabel: `Take “${s.t}” out` }, ic("heart")); tg.setAttribute("aria-pressed", "true"); tg.onclick = () => { likeSong(s); renderLibList(); };
    return songRow(s, () => playList("My songs", favS.slice(), n), tg);
  }), "No songs yet. Press the heart while one plays.", libKind === "songs" ? btn("big slim", "Shuffle my songs", () => { playList("My songs", favS.slice().sort(() => Math.random() - .5), 0); show("now"); }, "shuffle") : null);
  section("rym", "RYM", rym.filter(f => hit(f.name, f.album, f.artist)).map(f => {
    const album = f.album != null, en = window.EN_GENRES && EN_GENRES.byName(f.name);
    const main = el("button", { className: "main" }, el("i", { className: "dot" }), el("span", {}, el("b", { textContent: album ? f.album || "Untitled" : f.name }),
      el("small", { textContent: album ? [f.artist, f.year, f.name].filter(Boolean).join(" · ") : "RYM genre" })));
    main.firstChild.style.background = en ? en.color : "var(--accent)"; main.onclick = () => openRymFav(f);
    return el("li", {}, main, star(`Take ${album ? "“" + (f.album || "Untitled") + "”" : f.name} out of your Library`, () => dropKept("en-rym-favs", f.k)));
  }), "Nothing from RYM yet. Press the star on a RYM genre or album.");
  section("sounds", "Sounds", snd.filter(f => hit(f.title, f.by, (REALM_NAME[f.r] || [])[0])).map(f => {
    const [rn, rc] = REALM_NAME[f.r] || [f.r, "var(--accent)"];
    const main = el("button", { className: "main" }, el("i", { className: "dot" }), el("span", {}, el("b", { textContent: f.title || "Untitled" }), el("small", { textContent: [rn, f.play ? f.by : "A whole group"].filter(Boolean).join(" · ") })));
    main.firstChild.style.background = rc; main.onclick = () => openSoundFav(f);
    return el("li", {}, main, star(`Take ${f.title || "it"} out of your Library`, () => dropKept("en-realm-favs", f.k)));
  }), "No sounds yet. Press the star next to a sound or a group in Sounds.");
  if (!out.length) out.push(el("p", { className: "empty", textContent: t ? "Nothing saved matches." : "Nothing kept yet. Press a star or a heart anywhere to keep it here." }));
  box.replaceChildren(...out);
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
  for (const s of d.s) { const o = { t: s.t || "", a: s.a || "", p: s.p || "", u: s.u || "", i: s.i || "", g: s.g || "" }; if ((o.p || o.u || o.i) && o.t && bySlug.has(o.g) && !isFavS(o)) { favS.push(o); ns++; } }
  saveFavs(); closeSheet(); toast(`Added ${plural(ng, "genre")} and ${plural(ns, "song")}.`); renderLibrary(); renderNow();
}
$("importBtn").onclick = importSheet;

// ---------- sync: the same favorites here and on the website, through a private gist on GitHub (lib/sync.js)
// Songs this app can't play (no preview, link or Spotify id, or a genre it doesn't have), genres it doesn't have, and
// the realms' saved sounds are kept aside, so they stay in the gist for the website.
const SONG = ["t", "a", "p", "u", "i", "g"], playableHere = s => (s.p || s.u || s.i) && s.t && bySlug.has(s.g);
GistSync.setup({
  read: () => ({ genres: favG.concat(store.get("en-sync-genres", [])), songs: favS.concat(store.get("en-sync-songs", [])), sounds: store.get("en-realm-favs", []), rym: store.get("en-rym-favs", []), rymAdded: store.get("en-rym-added", []) }),
  write(d) { // the website's extra song fields stay in the gist: the merge keeps them
    const songs = d.songs.map(o => Object.fromEntries(SONG.map(k => [k, o[k] || ""])));
    favG = d.genres.filter(k => bySlug.has(k)); store.set("en-sync-genres", d.genres.filter(k => !bySlug.has(k)));
    favS = songs.filter(playableHere); store.set("en-sync-songs", songs.filter(o => !playableHere(o)));
    store.set("en-favG", favG); store.set("en-favS", favS); store.set("en-realm-favs", d.sounds); store.set("en-rym-favs", d.rym || []); store.set("en-rym-added", d.rymAdded || []);
    dispatchEvent(new Event("en-synced")); // lib/rym.js and sounds.js read their favorites again
    renderNow(); if (view === "library") renderLibrary();
  },
  onchange: () => { if (view === "more") renderSync(); },
});
function renderSync() {
  const st = GistSync.status(), box = $("syncBody");
  if (st.linked) {
    box.replaceChildren(...[el("p", { className: "lead", textContent: "Synced with the website" }),
      el("p", { textContent: `Through ${st.login ? "@" + st.login + "'s" : "your"} private gist on GitHub. Last synced ${GistSync.ago(st.last)}.` }),
      st.error ? el("p", { className: "err", textContent: st.error }) : null,
      el("div", { className: "pair" }, btn("btn", st.busy ? "Syncing…" : "Sync now", () => GistSync.sync()), btn("btn", "Stop syncing", () => { GistSync.unlink(); renderSync(); }))].filter(Boolean));
  } else {
    const b = el("button", { className: "rowBtn" }, el("span", {}, el("b", { textContent: "Sync with the website" }), el("small", { textContent: "Starred genres and saved songs stay the same on both, through a private gist on GitHub" })));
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
$("stay").checked = stay; $("stay").onchange = e => setStay(e.target.checked);
$("auto").checked = auto; $("auto").onchange = e => { auto = e.target.checked; store.set("en-auto", auto); if (auto && !keep) setKeep(true); renderSettings(); queueNext(); };
function renderSettings() {
  $("autoN").replaceChildren(...seg([[1, "1"], [3, "3"], [5, "5"], [10, "10"]], autoN, v => { autoN = v; store.set("en-auto-n", v); renderSettings(); queueNext(); }).childNodes);
  $("autoN").parentNode.hidden = !auto;
  const size = store.get("en-size", "m");
  $("sizeSeg").replaceChildren(...seg([["s", "Small"], ["m", "Medium"], ["l", "Large"]], size, v => { store.set("en-size", v); $("vp").setAttribute("content", `width=${{ s: 240, m: 216, l: 196 }[v]}, user-scalable=no`); renderSettings(); setTimeout(renderList, 50); }, "seg").childNodes);
  renderSync();
  const st = Sp.status(), box = $("spBody");
  if (st.linked) {
    box.replaceChildren(...[el("p", { className: "lead", textContent: "Spotify is linked" }), el("p", { textContent: `As ${st.name || "your account"}${st.premium === false ? " (Free: whole songs need Premium; songs you save go to your library too)" : st.premium ? " (Premium)" : ""}.` }),
      st.premium === false ? null : sw("Play whole songs in Spotify", "The Spotify app on this phone plays them; this app steers it, even with the screen off", st.play, v => Sp.setPlay(v)),
      st.notice ? el("p", { className: "err", textContent: st.notice }) : null,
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
  YTP.render(); // lib/yt.js fills #ytBody
  const ver = NATIVE && NATIVE.version ? NATIVE.version() : "";
  $("ver").textContent = ver ? `Version ${ver}` : "";
}

// ---------- Android's back button: close what's open, then go back to Now; false lets the app go to the background
window.goBack = () => {
  if (!$("sheet").hidden) { closeSheet(); return true; }
  if (!$("hits").hidden) { $("hits").hidden = true; return true; }
  if (!$("page").hidden) { closePage(); return true; }
  if (view === "sounds" && window.Sounds && Sounds.back()) return true;
  if (view !== "now") { show("now"); return true; }
  return false;
};

// ---------- start
document.body.dataset.mode = S.mode === "rym" ? "explore" : S.mode;
const begin = () => {
  if (window.RYMMode) RYMMode.setHost($("rymNow"));
  applyFilters(); renderExSel(); renderPF(); pfCounted();
  const lr = store.get("en-last-src", "en") === "rym" && hasRym() && store.get("en-last-rym");
  if (lr && lr.name) { renderNow(); $("gName").textContent = lr.name; $("sTitle").textContent = lr.album; $("sArtist").textContent = lr.artist; $("fWhere").textContent = "RYM · Press play to go on"; renderSettings(); $("boot").remove(); return; }
  const last = store.get("en-last"), g = last && bySlug.get(last.g);
  if (g) { playing = null; PAL(g.color); $("gName").textContent = g.genre; $("sTitle").textContent = last.s ? last.s.t : g.track; $("sArtist").textContent = last.s ? last.s.a : g.artist; $("fWhere").textContent = "Press play to go on"; }
  renderNow(); if (g) { $("fOpen").hidden = true; }
  renderSettings();
  $("boot").remove();
};
// what the first search and the Weird and Underground filters need, worked out while the phone is idle, so those taps don't wait
setTimeout(() => { const jobs = [() => loadArtists().catch(() => {}), ensureMetrics, ensureUnder, ensureWorld], idle = window.requestIdleCallback || (f => setTimeout(f, 200));
  const go = () => idle(() => { if (document.hidden) return setTimeout(go, 5000); const j = jobs.shift(); if (!j) return; try { j(); } catch {} setTimeout(go, 600); }); go(); }, 8000);
setTimeout(() => { try { begin(); } catch (e) { $("boot").querySelector("small").textContent = "Something went wrong: " + e.message; throw e; } }, S.mode === "explore" || S.mode === "world" ? 0 : 30);
window.__app = { G, S, results: () => results, playing: () => playing, startGenre, setMode, openPage, show,
  kit: { el, ic, toast, sheet, closeSheet, opt, btn, openOut, store, quietMusic, renderNow, show, keep: () => keep } }; // what sounds.js shares
})();
