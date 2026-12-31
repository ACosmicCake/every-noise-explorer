"use strict";
/* Realms: every kind of sound other than music. app.js loads this file the first time a realm is opened, so the
   music map's first load stays as it was. Each realm has a map of nodes (data/realms/<realm>/nodes.js, read when the
   realm opens) and items to play (data/realms/<realm>/items/<n>.js, read when a node needs them).
   node: [id, name, parent, x, y, colour, items, chunk, note, other name, circle radius]   item: [play, title, by, license, credit url, kind, extra]
   A realm with thousands of nodes (Animals) is drawn as nested circles ("pack" in its nodes file): each group a circle
   holding its members, labelled as there is room.
   Sound always streams from its source. The license list is data/realms/licenses.js, the one place to switch one on or off. */
(() => {
const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(k => k != null)); return e; };
const ic = n => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("class", "ic"); s.setAttribute("aria-hidden", "true"); const u = document.createElementNS("http://www.w3.org/2000/svg", "use"); u.setAttribute("href", "#i-" + n); s.append(u); return s; };
const store = { get: (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
const fold = s => String(s || "").toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "");
const V = "20261207h"; // the version on every realm data file: bump it whenever data/realms changes, so browsers fetch the new files
const toast = (m, bad) => window.SpotifyLink ? SpotifyLink.toast(m, bad) : null;

// ---------- the realms
const REALMS = {
  animals: { name: "Animals", color: "#3f8f5a", what: "Birds, insects, frogs, mammals and sea life, on the tree of life.", from: "xeno-canto, iNaturalist, GBIF, NOAA, hand-picked Macaulay Library recordings" },
  languages: { name: "Languages and voices", color: "#7a4fc2", browse: "All language families", what: "A speaker of every language with a recording, the sounds of the IPA chart, and ways of using the voice.", from: "Glottolog, Lingua Libre, Wikitongues, Sounds of Language, the UCLA Phonetics Lab Archive, Wikimedia Commons, Tatoeba, PHOIBLE" },
  earth: { name: "Earth", color: "#2f8f9a", lists: true, browse: "All kinds of sound", what: "Rain, thunder, wind, waves, rivers, ice, volcanoes and natural radio, on a world map of where each was recorded, with the conditions it was recorded in.", from: "radio aporee (Internet Archive), Wikimedia Commons, NOAA Fisheries, Yellowstone's sound library, Stephen McGreevy's natural radio, Freesound" },
  places: { name: "Radio", color: "#2f6fb5", lists: true, browse: "All kinds of station", what: "Live radio stations from every country, on a world map: news and talk, sport, faith, and every kind of music.", from: "Radio Browser (radio-browser.info), the open list of internet radio stations; each station streams from its own server" },
  instruments: { name: "Instruments", color: "#b5862f", what: "Instruments from all over the world, in their Hornbostel–Sachs families: each with its sounds, a photo, where it comes from and its history.", from: "Wikidata, Wikimedia Commons, English Wikipedia" },
  _test: { name: "Player test", color: "#8a7f99", what: "One real item from each kind of source, for testing the player.", from: "xeno-canto, iNaturalist, Wikimedia Commons, Internet Archive, NOAA, YouTube, Macaulay Library, SoundCloud, Radio Browser", hidden: true },
};
const KINDS = { recorded: "Recorded", converted: "Converted", sonified: "Sonified", recreated: "Recreated", live: "Live" };
const KIND_TIP = { recorded: "Recorded with a microphone", converted: "Vibrations or waves shifted into the range people can hear", sonified: "Numbers turned into tones", recreated: "Synthesised or acted out", live: "A live broadcast, streaming from the station now" };

// ---------- licenses (data/realms/licenses.js)
const LIC = () => window.EN_LICENSES || { play: {}, names: {} };
const licCode = s => String(s || "").split("@")[0], licVer = s => String(s || "").split("@")[1] || "";
const playable = s => LIC().play[licCode(s)] === true;
const licName = s => (LIC().names[licCode(s)] || licCode(s).toUpperCase()) + (licVer(s) ? " " + licVer(s) : "");
function licUrl(s) {
  const c = licCode(s), v = licVer(s) || "4.0";
  if (c === "cc0") return "https://creativecommons.org/publicdomain/zero/1.0/";
  if (c === "pdm") return "https://creativecommons.org/publicdomain/mark/1.0/";
  if (c.startsWith("cc-")) return `https://creativecommons.org/licenses/${c.slice(3)}/${v}/`;
  return "";
}

// ---------- loading a realm's files once each
const loaded = new Map();
const script = src => loaded.get(src) || loaded.set(src, new Promise((ok, no) => {
  const s = el("script", { src: src + "?v=" + V }); s.onload = () => ok(); s.onerror = () => { s.remove(); loaded.delete(src); no(new Error(src)); }; document.head.append(s);
})).get(src);
const R = {}; // realm key: { nodes, byId, kids, chunks }
async function realmData(k) {
  if (R[k]) return R[k];
  try { await script(`data/realms/${k}/nodes.js`); } catch { return R[k] = { nodes: [], byId: new Map(), kids: new Map(), none: true }; }
  const d = (window.EN_REALM_DATA || {})[k] || { nodes: [] };
  const nodes = d.nodes.map(([id, name, parent, x, y, color, items, chunk, note, alt, r, f]) => ({ id, name, parent, x, y, color, items, chunk, note, alt: alt || "", r: r || 0, f: new Set(f ? f.split(" ").map(t => t.replace(/_/g, " ")) : []), realm: k, text: fold(name + " " + (alt || "")) }));
  const byId = new Map(nodes.map(n => [n.id, n])), kids = new Map();
  for (const n of nodes) if (n.parent) (kids.get(n.parent) || kids.set(n.parent, []).get(n.parent)).push(n);
  for (const n of nodes) { const p = byId.get(n.parent); n.depth = p ? p.depth + 1 : 0; n.up = p || null; if (d.pack && !n.r) n.r = d.pack.leaf; if (!n.color && p) n.color = p.color; } // parents come before their children
  for (const n of nodes) n.total = n.items; // items in the node and everything under it, for sizing dots
  for (const n of [...nodes].reverse()) if (n.parent && byId.has(n.parent)) byId.get(n.parent).total += n.total;
  return R[k] = { nodes, byId, kids, title: d.title, pack: d.pack || null, geo: d.geo || null };
}
async function itemsOf(node) {
  if (node.list) return node.list;
  if (!node.items || node.chunk < 0) return node.list = [];
  const key = `${node.realm}/${node.chunk}`;
  try { await script(`data/realms/${node.realm}/items/${node.chunk}.js`); } catch { return []; }
  const rows = ((window.EN_REALM_ITEMS || {})[key] || {})[node.id] || [];
  return node.list = rows.map((r, i) => item(r, node, i));
}
const item = ([play, title, by, license, credit, kind, extra], node, i) => ({ play, title, by, license, credit, kind: KINDS[kind] ? kind : "recorded", x: extra || {}, node, i, key: node.realm + "|" + play });

// ---------- player adapters: how each source plays. audio: a file or stream for <audio>; frame: the source's own player
const enc = encodeURIComponent, encPath = p => p.split("/").map(enc).join("/");
const host = u => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };
const ADAPT = {
  xc: (id, x) => ({ audio: x.f ? "https://xeno-canto.org/sounds/uploaded/" + encPath(x.f) : `https://xeno-canto.org/${id}/download`, src: `https://xeno-canto.org/${id}`, site: "xeno-canto", ref: "XC" + id }),
  inat: (id, x) => ({ audio: "https://static.inaturalist.org/sounds/" + x.f, site: "iNaturalist" }),
  wm: f => ({ audio: "https://commons.wikimedia.org/wiki/Special:FilePath/" + enc(f), src: "https://commons.wikimedia.org/wiki/File:" + enc(f.replace(/ /g, "_")), site: "Wikimedia Commons" }),
  ia: p => ({ audio: "https://archive.org/download/" + encPath(p), src: "https://archive.org/details/" + enc(p.split("/")[0]), site: "Internet Archive" }),
  url: u => ({ audio: u, site: host(u) }),
  radio: (id, x) => ({ audio: x.u, live: true, site: "Radio Browser" }),
  sp: (id, x) => ({ audio: "https://p.scdn.co/mp3-preview/" + x.p, src: "https://open.spotify.com/track/" + id, site: "Spotify" }), // its 30-second preview; the whole track is on Spotify
  yt: v => { const [id, span] = v.split("@"), [s, e] = (span || "").split("-").map(n => parseInt(n, 10) || 0); return { yt: id, start: s, end: e, src: "https://www.youtube.com/watch?v=" + id + (s ? "&t=" + s : ""), site: "YouTube" }; },
  ml: a => ({ frame: `https://macaulaylibrary.org/asset/${enc(a)}/embed`, src: `https://macaulaylibrary.org/asset/${enc(a)}`, site: "Macaulay Library", h: 230 }),
  bc: t => ({ frame: `https://bandcamp.com/EmbeddedPlayer/track=${enc(t)}/size=large/bgcol=ffffff/linkcol=0687f5/tracklist=false/artwork=small/transparent=true/`, site: "Bandcamp", h: 120 }),
  sc: u => ({ frame: `https://w.soundcloud.com/player/?url=${enc(u)}&auto_play=true&visual=false&show_comments=false`, src: u, site: "SoundCloud", h: 166 }),
};
function how(it) {
  const at = it.play.indexOf(":"), kind = it.play.slice(0, at), rest = it.play.slice(at + 1), a = ADAPT[kind];
  if (!a) return null;
  const o = a(rest, it.x); o.kind = kind; o.src = it.credit || o.src || o.audio || o.frame;
  if (kind === "radio" && it.credit) o.site = host(it.credit); // the station's own page; Radio Browser only lists it
  if (kind === "url" && it.credit) o.site = host(it.credit); // the link goes to the page the file is credited to, not the file
  return o;
}
const canPlay = it => playable(it.license) && !!how(it);
// download: only the source's own file, for files whose license allows it; never embeds (YouTube, Bandcamp, SoundCloud, Macaulay) or live radio
const DL = { xc: (id) => `https://xeno-canto.org/${id}/download`, inat: (id, h) => h.audio, wm: (f, h) => h.audio, ia: (p, h) => h.audio, url: (u, h) => h.audio };
function dlUrl(it) { const h = how(it); if (!h || h.live || !DL[h.kind] || !canPlay(it) || licCode(it.license) === "embed") return ""; return DL[h.kind](it.play.slice(it.play.indexOf(":") + 1), h); }
let regions = null;
function where(it) { // the place a recording was made: the build's words, or the country code's English name
  if (it.x.where) return it.x.where;
  if (!it.x.cc) return "";
  try { regions = regions || new Intl.DisplayNames(["en"], { type: "region" }); return regions.of(it.x.cc) || ""; } catch { return it.x.cc; }
}
// how good the recording is, where its source says: xeno-canto's grade (A best, E worst) and iNaturalist's research grade
// (the only iNaturalist sounds GBIF carries, so every iNat item here has it)
function quality(it) {
  if (it.node.realm !== "animals") return null;
  if (it.x.q) return { text: "Quality " + it.x.q, tip: `xeno-canto's quality grade ${it.x.q}, on a scale from A (best) to E` };
  if (it.play.startsWith("inat:")) return { text: "Research grade", tip: "iNaturalist research grade: the community agrees on what it is, and it has a date and place" };
  return null;
}
function creditLine(it) { // the credit as the source asks for it
  const h = how(it) || {};
  if (it.x.credit) return it.x.credit;
  if (h.kind === "inat") return "(c) " + it.by;
  return it.by || "";
}

// ---------- "More like this": where to find more sounds of the same species, language or kind. Built only from the
// data's own fields (the species' GBIF key and names, a language's ISO code, a Lingua Libre file's code, an IPA sound's
// name), never guessed from titles. Each pattern was checked against real pages on 2026-12-06.
const LL_NONE = new Set(["aar", "hnj", "maw", "tdd", "yka", "wuu"]); // codes Lingua Libre's Commons categories don't have
const WIKI_AS = { "Bilabial ejective plosive": "Bilabial ejective", "Alveolar ejective plosive": "Alveolar ejective", "Velar ejective plosive": "Velar ejective" };
const VOICE_CAT = { vthroatsinging: "Throat singing", vyodelling: "Yodeling", vkulning: "Kulning", vwhistledspeech: "Whistled languages", vbeatboxing: "Beatboxing", vlullabies: "Lullabies", vululation: "Ululation", vcantuatenore: "Cantu a tenore", vspeechsynthesis: "Speech synthesis" };
const wikiPath = s => enc(s.replace(/ /g, "_"));
function moreLinks(it) {
  const n = it.node, out = [], add = (site, url) => { if (url && !out.some(o => o.url === url)) out.push({ site, url }); };
  const kind = it.play.slice(0, it.play.indexOf(":")), l = n.list || [], first = (l[0] && l[0].x) || {};
  if (it.x.more) add(it.x.more[0], it.x.more[1]); // a build's own link (Earth, Space)
  if (n.realm === "animals" && n.id[0] === "s") {
    const key = n.id.slice(1), sci = n.alt || n.name; // species nodes are "s" + the GBIF species key; alt is the scientific name when the name is English
    const xq = first.xq || (n.alt && l.some(x => x.play.startsWith("xc:")) ? n.name : ""); // xeno-canto's own English name
    const xc = () => { if (xq) add("xeno-canto", "https://xeno-canto.org/explore?query=" + enc(`en:"=${xq}"`)); else if (first.xg || kind === "xc") add(first.xg ? "xeno-canto, via GBIF" : "GBIF", `https://www.gbif.org/occurrence/search?taxon_key=${key}&media_type=Sound` + (first.xg ? "&dataset_key=" + first.xg : "")); };
    if (kind === "xc") xc(); // the source this sound came from first
    else if (kind === "inat") add("iNaturalist", "https://www.inaturalist.org/observations?sounds=true&taxon_name=" + enc(sci));
    else add("GBIF", "https://www.gbif.org/species/" + key); // NOAA's whales, seals and fish: few free recordings exist anywhere, so the species' own page
    xc(); // and xeno-canto too, when it has the species
  } else if (n.realm === "languages") {
    const ll = kind === "wm" && /^LL-Q\d+ \(([a-z-]+)\)/.exec(it.play.slice(3)), src = host(it.credit);
    if (n.id[0] === "i" && n.alt) add("Wikipedia", "https://en.wikipedia.org/wiki/" + wikiPath(WIKI_AS[n.alt] || n.alt)); // an IPA sound
    else if (VOICE_CAT[n.id]) add("Wikimedia Commons", "https://commons.wikimedia.org/wiki/Category:" + wikiPath(VOICE_CAT[n.id]));
    else if (ll && !LL_NONE.has(ll[1])) add("Lingua Libre", "https://commons.wikimedia.org/wiki/Category:Lingua_Libre_pronunciation-" + ll[1]);
    else if (src === "wikitongues.org" && n.alt) add("Wikitongues", `https://wikitongues.org/languages/${enc(n.alt)}/`);
    else if (src === "tatoeba.org" && n.alt) add("Tatoeba", "https://tatoeba.org/en/audio/index/" + enc(n.alt));
  }
  return out;
}
const moreEl = links => links.flatMap((m, i) => [i ? " · " : "", el("a", { href: m.url, target: "_blank", rel: "noopener", className: "more", textContent: m.site + " ↗" })]);

// ---------- "Fetch more sounds": a few more recordings of the same species, language or way of using the voice, fetched
// from an open API while you stay here. Animals: GBIF's index of recordings (xeno-canto, iNaturalist and others) for the
// species' GBIF key. Languages: the language's Lingua Libre category on Commons; voices: their Commons category. Only
// licenses that play here are kept; nothing is stored, a reload forgets them.
const FETCH_N = 5;
async function getJSON(u) { const r = await fetch(u, { credentials: "omit" }); if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }
const ccFromUrl = u => { u = String(u || "").toLowerCase(); if (/publicdomain\/zero/.test(u)) return "cc0"; if (/publicdomain\/mark/.test(u)) return "pdm"; const m = /licenses\/(by(?:-(?:nc|sa|nd))*)\/([\d.]+)/.exec(u); return m ? `cc-${m[1]}@${m[2]}` : ""; };
const ccFromName = s => { const low = String(s || "").trim().toLowerCase(); if (low.startsWith("cc0")) return "cc0"; if (low.startsWith("public domain") || low === "pd" || low.startsWith("pd-")) return "pd"; const m = /^cc[ -]?(by(?:[ -](?:nc|sa|nd))*)[ -]?([\d.]+)?/.exec(low); return m ? "cc-" + m[1].replace(/ /g, "-") + (m[2] ? "@" + m[2] : "") : ""; };
const plain = html => new DOMParser().parseFromString(String(html || ""), "text/html").body.textContent.replace(/\s+/g, " ").trim();
const mp3Of = f => f.replace(/\.(wav|flac|aiff?|m4a|ogg)$/i, ".mp3"); // xeno-canto keeps an mp3 beside every upload; it streams far lighter
function fetcherFor(n) {
  if (n.realm === "animals" && n.id[0] === "s") return { site: "GBIF (xeno-canto, iNaturalist and others)", run: gbifMore };
  if (n.realm === "languages") {
    const ll = (n.list || []).map(it => /^wm:LL-Q\d+ \(([a-z-]+)\)/.exec(it.play)).find(Boolean), code = ll ? ll[1] : "";
    if (VOICE_CAT[n.id]) return { site: "Wikimedia Commons", run: (n, s) => commonsMore(n, s, "Category:" + VOICE_CAT[n.id], false) };
    if (n.id[0] === "L" && code && !LL_NONE.has(code)) return { site: "Lingua Libre", run: (n, s) => commonsMore(n, s, "Category:Lingua Libre pronunciation-" + code, true) };
  }
  return null;
}
const XC_SETS = ["b1047888-ae52-4179-9dd5-5448ea342a24", "ecce3417-d4fd-4fab-9009-09ad3f3f62b3", "bcf8d1fc-6bf0-4f57-9076-7d9ae2828ec2", "6bd8ad26-218d-4657-8549-c30d69356664", "80f94317-a61f-477f-af06-037632ad6e3b"]; // xeno-canto's datasets on GBIF (scripts/realms/fetch_animals.py)
async function gbifMore(n, s) {
  if (!s.qs) { // xeno-canto first when this species' sounds come from there, then every source
    const all = `https://api.gbif.org/v1/occurrence/search?taxon_key=${enc(n.id.slice(1))}&media_type=Sound&limit=50`;
    s.qs = (n.list || []).some(it => it.play.startsWith("xc:")) ? [all + XC_SETS.map(k => "&dataset_key=" + k).join(""), all] : [all]; s.offset = 0;
  }
  const d = await getJSON(s.qs[0] + "&offset=" + s.offset);
  s.offset += 50;
  if (d.endOfRecords) { s.qs.shift(); s.offset = 0; } s.done = !s.qs.length;
  const out = [];
  for (const o of d.results || []) for (const m of (o.media || []).filter(m => m.type === "Sound").slice(0, 1)) { // one per observation, for variety
    if (!/^https:\/\//.test(m.identifier || "")) continue;
    const lic = ccFromUrl(m.license || o.license); if (!playable(lic)) continue;
    const xc = /^https:\/\/xeno-canto\.org\/sounds\/uploaded\/(.+)$/.exec(m.identifier), inat = /^https:\/\/static\.inaturalist\.org\/sounds\/(\d+)\.\w+/.exec(m.identifier);
    let play, x = { fetched: 1 }, credit = m.references || o.references || "https://www.gbif.org/occurrence/" + o.key;
    if (xc && /\d/.test(o.catalogNumber || "")) {
      const id = String(o.catalogNumber).replace(/\D/g, ""); play = "xc:" + id; x.f = mp3Of(decodeURIComponent(xc[1])); credit = "https://xeno-canto.org/" + id;
      const g = +(((o.extensions || {})["http://rs.tdwg.org/ac/terms/Multimedia"] || []).map(e => e["http://ns.adobe.com/xap/1.0/Rating"]).find(Boolean) || 0); // xeno-canto's grade, 5 = A
      if (g >= 1 && g <= 5) x.q = "EDCBA"[g - 1];
    }
    else if (inat) { play = "inat:" + inat[1]; x.f = m.identifier.split("/sounds/")[1]; }
    else if (/\.(mp3|m4a|ogg|oga|opus|wav|flac)(\?|$)/i.test(m.identifier)) play = "url:" + m.identifier;
    else continue;
    if (o.countryCode) x.cc = o.countryCode;
    out.push([play, n.name + (o.behavior ? ": " + String(o.behavior).toLowerCase() : ""), m.creator || m.rightsHolder || o.recordedBy || "", lic, credit, "recorded", x]);
  }
  return out;
}
// Lingua Libre records dictionary words, slurs and swearing included; fetched words skip the common English ones
const UNKIND = /\b(fag+(ot)?s?|nigg(er|a)s?|retard(ed|s)?|cunts?|sluts?|whores?|rap(e|ist|ed)|porn\w*|sex\w*|fuck\w*|shit\w*|dicks?|cocks?|puss(y|ies)|bitch\w*|kikes?|spics?|chinks?|trann(y|ies)|dykes?|wank\w*|twats?|bastards?|nazis?|penis\w*|vagina\w*|anus|anal|orgasm\w*|masturbat\w*|erotic\w*|nude\w*|naked)\b/i;
async function commonsMore(n, s, cat, ll) {
  const p = { action: "query", format: "json", formatversion: "2", origin: "*", generator: "categorymembers", gcmtitle: cat, gcmtype: "file", gcmlimit: "50", gcmsort: "timestamp", gcmdir: "desc", prop: "imageinfo", iiprop: "extmetadata|mime", iiextmetadatafilter: "Artist|LicenseShortName", ...(s.cont || {}) };
  const d = await getJSON("https://commons.wikimedia.org/w/api.php?" + new URLSearchParams(p));
  s.cont = d.continue || null; s.done = !d.continue;
  const out = [];
  for (const pg of (d.query || {}).pages || []) {
    const ii = (pg.imageinfo || [])[0] || {}, md = ii.extmetadata || {};
    if (!/^(audio\/|application\/ogg|video\/(webm|ogg))/.test(ii.mime || "")) continue;
    const lic = ccFromName((md.LicenseShortName || {}).value); if (!playable(lic)) continue;
    const f = pg.title.replace(/^File:/, ""), bare = f.replace(/\.\w+$/, ""), m = /^LL-Q\d+ \([^)]*\)-([^-]+)-(.+)$/.exec(bare); // Lingua Libre: "LL-Q1860 (eng)-Speaker-word"
    const word = ll && m ? m[2] : bare.replace(/_/g, " ");
    if (ll && !m || UNKIND.test(word) || !ll && /^[A-Za-z]{2,3}-[^ ]+$/.test(word)) continue; // a voice category's "De-jodeln": a word's pronunciation, not the voice
    out.push(["wm:" + f, ll ? "“" + word + "”" : word, ll ? m[1] : plain((md.Artist || {}).value).slice(0, 80), lic, "https://commons.wikimedia.org/wiki/File:" + enc(f.replace(/ /g, "_")), "recorded", { fetched: 1 }]);
  }
  return out;
}
async function fetchMore(n, btn) {
  const f = fetcherFor(n); if (!f) return;
  const s = n.fetchState = n.fetchState || {}, l = n.list || [], have = new Set(l.map(it => it.play)), add = [];
  btn.disabled = true; btn.textContent = "Fetching…";
  try {
    for (let tries = 0; add.length < FETCH_N && !s.done && tries < 4; tries++)
      for (const r of await f.run(n, s)) if (!have.has(r[0]) && add.length < FETCH_N) { have.add(r[0]); add.push(r); }
  } catch (e) { toast(`Couldn't reach ${f.site} (${e.message}).`, true); }
  for (const r of add) l.push(item(r, n, l.length));
  if (add.length) toast(`${add.length} more from ${f.site}.`); else if (s.done) toast("No more to fetch for this one.");
  if (panelFor === n) showNode(n);
}

// ---------- the player
const audio = new Audio(); audio.preload = "none";
let cur = null, list = [], at = -1, frame = null, ytp = null, failed = false, back = [], held = false; // held: paused while a YouTube player was still loading
let keep = window.EN_MUSIC ? EN_MUSIC.keep() : true; // one setting with the music's
const heard = new Set();
try { const v = localStorage.getItem("en-vol"); audio.volume = v === null ? .8 : Math.min(1, Math.max(0, +v || 0)); } catch {}
const pauseMusic = () => { if (window.EN_MUSIC) EN_MUSIC.pause(); }; // songs and RYM's albums
function stopAll() { audio.pause(); audio.removeAttribute("src"); audio.load(); if (ytp) { try { ytp.destroy(); } catch {} ytp = null; } if (frame) { frame.remove(); frame = null; } $("rEmbed").hidden = true; $("rEmbed").replaceChildren(); document.body.removeAttribute("data-rembed"); }
async function playItem(it, from, goingBack) {
  if (!canPlay(it)) { window.open(it.credit, "_blank", "noopener"); return; }
  if (cur && !goingBack && cur !== it) { back.push(cur); if (back.length > 100) back.shift(); }
  pauseMusic(); stopAll(); cur = it; failed = false; held = false; heard.add(it.key);
  if (from) { list = from; at = from.indexOf(it); }
  const h = how(it);
  if (h.audio) { audio.src = h.audio; audio.play().catch(e => { if (cur !== it || e.name === "AbortError") return; /* paused before it began, e.g. music started */ if (e.name === "NotAllowedError") { failed = "blocked"; return sync(); } fail(it); }); }
  else if (h.yt) startYT(it, h);
  else { // the source's own player, shown in the bar as its terms ask
    frame = el("iframe", { src: h.frame, title: it.title + ", " + h.site, allow: "autoplay; encrypted-media", loading: "eager" });
    frame.style.height = h.h + "px"; frame.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
    $("rEmbed").replaceChildren(frame); $("rEmbed").hidden = false; document.body.setAttribute("data-rembed", "");
  }
  sync();
  const group = (off(it.node) || REALMS[it.node.realm].lists) && it.node.up; // an IPA sound, an Earth recording: its panel may be the list of its group
  if (sel && it.node.realm === realm && sel !== it.node && sel !== group && !$("rPanel").hidden) { select(group || it.node); if (!group) centre(it.node); } // Keep playing moved on to another node: the panel and the map follow it
  else showNode(sel === group && group ? group : it.node, true);
}
let misses = 0;
function fail(it, why) { failed = true; audio.pause(); sync(); toast(`${it.title} can't be played here${why ? " (" + why + ")" : ""}${keep ? ". On to the next." : "."}`, true); if (keep && ++misses < 6) setTimeout(() => { if (cur === it) next(true); }, 800); }
// YouTube through its IFrame API, so the bar knows when the video ends; the video is shown while it plays
function ytApi() {
  if (window.YT && YT.Player) return Promise.resolve();
  if (!document.querySelector('script[src*="youtube.com/iframe_api"]')) document.head.append(el("script", { src: "https://www.youtube.com/iframe_api" }));
  return new Promise((ok, no) => { let n = 0; const t = setInterval(() => { if (window.YT && YT.Player) { clearInterval(t); ok(); } else if (++n > 100) { clearInterval(t); no(new Error("YouTube's player didn't load.")); } }, 100); });
}
async function startYT(it, h) {
  const box = el("div"); $("rEmbed").replaceChildren(box); $("rEmbed").hidden = false; document.body.setAttribute("data-rembed", "yt");
  try { await ytApi(); } catch (e) { if (cur === it) { toast(e.message, true); fail(it); } return; }
  if (cur !== it || !box.isConnected) return; // something else, or the same one asked for again, took over meanwhile
  ytp = new YT.Player(box, { host: "https://www.youtube-nocookie.com", videoId: h.yt, playerVars: { autoplay: held ? 0 : 1, start: h.start || undefined, end: h.end || undefined, playsinline: 1, rel: 0 },
    events: { onReady: e => { e.target.setVolume(Math.round(audio.volume * 100)); if (held) { e.target.pauseVideo(); setTimeout(() => { if (cur === it) held = false; }, 3000); } else e.target.playVideo(); sync(); }, onStateChange: e => { if (cur !== it) return; if (e.data === 1 && held) { held = false; return e.target.pauseVideo(); } /* paused while it was loading: it stays quiet */ if (e.data === 0) ended(); if (e.data === 1) misses = 0; sync(); }, onError: e => { if (cur === it) fail(it, "YouTube error " + e.data); } } });
}
const ytLoading = () => !!cur && !frame && !!how(cur) && !!how(cur).yt && !(ytp && ytp.getPlayerState) && !failed;
const isPaused = () => !cur ? true : ytLoading() ? held : ytp && ytp.getPlayerState ? ytp.getPlayerState() !== 1 && ytp.getPlayerState() !== 3 : frame ? false : audio.paused;
function toggle() {
  if (!cur) return surprise();
  if (!canPlay(cur)) return;
  const h = how(cur);
  if (h.audio) { if (audio.paused) { pauseMusic(); if (failed) return playItem(cur, null, true); audio.play().catch(() => fail(cur)); } else audio.pause(); }
  else if (failed) return playItem(cur, null, true);
  else if (ytLoading()) { held = !held; if (!held) pauseMusic(); } // Play or Pause before the video is there: kept for when it is
  else if (ytp && ytp.getPlayerState) { if (isPaused()) { pauseMusic(); held = false; ytp.playVideo(); } else ytp.pauseVideo(); }
  else if (frame) stopAll(), cur = null; // a source's own player has its own controls; this closes it
  sync();
}
function pause() { if (!cur) return; held = ytLoading() || !!ytp && !!ytp.getPlayerState && [-1, 3].includes(ytp.getPlayerState()); audio.pause(); if (ytp && ytp.pauseVideo) ytp.pauseVideo(); if (frame) { stopAll(); cur = null; } sync(); }
async function next(auto) { // the next item in the node, then a node not heard yet
  if (!auto) misses = 0;
  if (EN_MUSIC.next()) return; // what you queued comes first
  const pool = list.filter(x => canPlay(x) && itemOk(x));
  const fresh = pool.filter(x => !heard.has(x.key)), idx = list.indexOf(cur);
  let n = null;
  for (let k = 1; k <= list.length; k++) { const c = list[(idx + k) % list.length]; if (c && canPlay(c) && itemOk(c) && !heard.has(c.key)) { n = c; break; } }
  if (!n && !fresh.length) n = await otherNode();
  if (n) return playItem(n, n.node.list);
  if (!auto) toast("Nothing else to play here yet.");
}
async function otherNode() {
  const d = R[cur ? cur.node.realm : realm]; if (!d) return null;
  const at = cur && cur.node, near = n => !at ? 0 : n.parent === at.parent ? 2 : at.up && n.up && n.up.parent === at.up.parent ? 1 : 0; // the same family first, then its order
  const cand = d.nodes.filter(n => n.items && n !== at && nodeOk(n) && (!off(n) || (at && off(at)) || fOn())).map(n => [near(n) + Math.random(), n]).sort((a, b) => b[0] - a[0]).map(x => x[1]);
  for (const n of cand.slice(0, 12)) { const l = await itemsOf(n); const f = l.filter(x => canPlay(x) && itemOk(x) && !heard.has(x.key)); if (f.length) return f[Math.floor(Math.random() * f.length)]; }
  return null;
}
async function surprise() {
  const k = realm, d = await realmData(k); if (realm !== k) return; // pressed while the realm was still loading: as soon as it is there
  const cand = d.nodes.filter(n => n.items && nodeOk(n) && (!off(n) || fOn())).sort(() => Math.random() - .5);
  for (const n of cand.slice(0, 12)) { const all = await itemsOf(n), l = all.filter(x => canPlay(x) && itemOk(x)); if (l.length) { if (!(fOpen && narrow())) select(n); return playItem(l[Math.floor(Math.random() * l.length)], all); } }
  toast(fOn() ? "Nothing matches these filters." : "Nothing in this realm plays yet.");
}
function ended() { if (keep && cur && !how(cur).live) next(true); else sync(); }
audio.addEventListener("ended", ended);
audio.addEventListener("playing", () => { misses = 0; sync(); });
audio.addEventListener("error", () => { if (cur && how(cur) && how(cur).audio && audio.getAttribute("src")) fail(cur); });
["play", "pause", "timeupdate", "durationchange"].forEach(t => audio.addEventListener(t, () => t === "timeupdate" || t === "durationchange" ? time() : sync()));
const mmss = s => Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");
let seeking = false;
function time() {
  const live = cur && how(cur) && how(cur).live, d = audio.duration;
  $("rTime").textContent = !cur || !how(cur).audio ? "" : live ? "Live" : d && isFinite(d) ? mmss(d) : ""; $("rPos").textContent = cur && how(cur).audio && !live && d && isFinite(d) ? mmss(audio.currentTime) : "";
  if (!seeking) $("rSeek").value = d && isFinite(d) ? audio.currentTime / d * 1000 : 0;
  $("rSeek").style.setProperty("--at", $("rSeek").value / 10 + "%");
  $("rSeek").disabled = !cur || !how(cur).audio || live || !isFinite(d);
}

// ---------- the bar: what is playing, who made it, its license, where it is from, what kind of sound it is
function sync() {
  requestAnimationFrame(() => { const d = $("rDock"), h = d ? d.offsetHeight : 0; if (h) document.body.style.setProperty("--rdock", h + "px"); else document.body.style.removeProperty("--rdock"); }); // 0 while the music's bar is the one shown
  const it = cur, on = !isPaused(), h = it && how(it);
  $("rPlayIc").setAttribute("href", on ? "#i-pause" : "#i-play"); $("rPlay").setAttribute("aria-label", on ? "Pause" : "Play");
  $("rPrev").disabled = !back.length; $("rNext").disabled = !it;
  const card = $("rNow");
  if (!it) card.replaceChildren(el("span", { className: "txt" }, el("strong", { textContent: REALMS[realm] ? REALMS[realm].name : "Realms" }), el("span", { className: "by", textContent: "Pick a node, or press play for a surprise" })));
  else {
    const lic = licUrl(it.license), licEl = lic ? el("a", { href: lic, target: "_blank", rel: "noopener", textContent: licName(it.license) }) : el("span", { textContent: licName(it.license) });
    const status = failed === "blocked" ? "Press play to start" : failed ? "This one can't be played here" : "";
    card.replaceChildren(
      (b => { b.onclick = () => openNode(cur.node); return b; })(el("button", { className: "tile", ariaLabel: "Show " + it.node.name }, ic(it.node.realm))),
      el("span", { className: "txt" },
        (b => { b.onclick = () => openNode(cur.node); return b; })(el("button", { className: "ttl", textContent: it.title, title: "Show it: " + it.title })),
        el("span", { className: "by" }, status ? el("b", { textContent: status + " · " }) : null, ...[el("span", { textContent: KINDS[it.kind], title: KIND_TIP[it.kind] }), where(it) && el("span", { className: "where", textContent: where(it) }), creditLine(it), (q => q && el("span", { textContent: q.text, title: q.tip }))(quality(it)), licName(it.license) && licEl, el("a", { href: h.src, target: "_blank", rel: "noopener", textContent: (h.ref ? h.ref + " at " : "") + h.site + " ↗" })].filter(x => x && (typeof x !== "object" || x.textContent || x.childNodes.length)).flatMap((x, i) => i ? [" · ", x] : [x])),
        (m => m.length ? el("span", { className: "by morel" }, "More like this at ", ...moreEl(m)) : null)(moreLinks(it))));
  }
  $("rFav").disabled = !it; $("rFav").setAttribute("aria-pressed", !!it && isFav(it));
  const dl = it ? dlUrl(it) : "", a = $("rDl"); a.hidden = !dl;
  if (dl) { a.href = dl; const t = `Download from ${h.site}: ${creditLine(it)}, ${licName(it.license)}. Keep the credit and license with it.`; a.title = t; a.setAttribute("aria-label", t); }
  time(); markRows();
  if (!it) card.dataset.idle = ""; else delete card.dataset.idle;
  $("rDock").style.setProperty("--accent", REALMS[it ? it.node.realm : realm] ? REALMS[it ? it.node.realm : realm].color : "");
  dispatchEvent(new CustomEvent("sound-now", { detail: nowIs() })); // the bar at the bottom is this one while it plays (app.js)
}
// what is on air here, for the app: its bar, the media keys and the listening history
function nowIs() {
  if (!cur) return null;
  const n = cur.node;
  return { key: cur.key, title: cur.title, by: creditLine(cur), where: `${n.name}, ${REALMS[n.realm].name}`, realm: n.realm, node: n.id, play: cur.play, playing: !isPaused() && failed !== true && failed !== "blocked" };
}
function markRows() { pinNow(); document.querySelectorAll("#rPanel .ritem").forEach(b => { const o = b._it === cur && !isPaused(); b.classList.toggle("on", b._it === cur); const u = b.querySelector(".pl use"); if (u) u.setAttribute("href", o ? "#i-pause" : canPlay(b._it) ? "#i-play" : "#i-out"); }); }
function showKeep() { if (!built) return; const v = keep = EN_MUSIC.keep(); $("rKeep").setAttribute("aria-pressed", v); $("rKeep").title = v ? "Keep playing is on: more will follow (R)" : "Keep playing is off: stops after this one (R)"; }

// ---------- favorites: nodes and items from any realm, kept in this browser only
let favs = store.get("en-realm-favs", []);
addEventListener("en-synced", () => { favs = store.get("en-realm-favs", []); if (panelFor === "favs") showFavs(); if (realm && sel) showNode(sel); }); // sync.js brought the phone's
const favKey = it => "i|" + it.key, nodeKey = n => "n|" + n.realm + "|" + n.id;
const isFav = it => favs.some(f => f.k === favKey(it)), isFavN = n => favs.some(f => f.k === nodeKey(n));
function toggleFav(it) {
  const k = favKey(it), i = favs.findIndex(f => f.k === k);
  if (i >= 0) favs.splice(i, 1); else favs.unshift({ k, r: it.node.realm, node: it.node.id, play: it.play, title: it.title, by: it.by });
  store.set("en-realm-favs", favs); sync(); if (panelFor === "favs") showFavs(); if (window.GistSync) GistSync.changed();
}
function toggleFavN(n) {
  const k = nodeKey(n), i = favs.findIndex(f => f.k === k);
  if (i >= 0) favs.splice(i, 1); else favs.unshift({ k, r: n.realm, node: n.id, title: n.name });
  store.set("en-realm-favs", favs); if (sel === n) showNode(n); if (window.GistSync) GistSync.changed();
}
async function openFav(f) {
  if (f.r !== realm || !document.body.dataset.realm) await open(f.r); // also from the music, where no realm is open
  const d = R[f.r], n = d && d.byId.get(f.node); if (!n) return toast("That one isn't in the realm any more.", true);
  select(n); centre(n);
  if (f.play) { const l = await itemsOf(n), it = l.find(x => x.play === f.play); if (it) playItem(it, l); else toast("That recording isn't in the realm any more.", true); }
}
async function playFav(f) { // a kept recording, without opening its page: from the Library
  build(); const d = await realmData(f.r), n = d.byId.get(f.node); if (!n) return toast("That one isn't in the realm any more.", true);
  const l = await itemsOf(n), it = l.find(x => x.play === f.play); if (it) playItem(it, l); else toast("That recording isn't in the realm any more.", true);
}
function showFavs() {
  panelFor = "favs"; const p = $("rPanel"); p.hidden = false; document.body.setAttribute("data-rpanel", "");
  const close = el("button", { className: "btn icon bare close", ariaLabel: "Close" }, ic("x")); close.onclick = () => select(null);
  const rows = favs.length ? favs.map(f => { const b = el("button", { className: "ritem fav" }, el("span", { className: "badge", textContent: (REALMS[f.r] || {}).name || f.r }), el("span", { className: "t" }, el("strong", { textContent: f.title }), el("small", { textContent: f.play ? f.by || "" : "A whole node" }))); b.onclick = () => openFav(f); return b; })
    : [el("p", { className: "quiet", textContent: "Nothing kept yet. The star next to a node or a recording keeps it here, in this browser only." })];
  p.replaceChildren(el("div", { className: "face" }, el("p", { textContent: "Every realm" }), el("h2", { textContent: "Your Library" }), close), el("div", { className: "in" }, ...rows));
}

// ---------- the map: nodes where the realm's build put them, sized by how much they hold
let realm = "", sel = null, panelFor = "", hover = null, cam = { x: 500, y: 500, k: 1 }, W = 0, H = 0, cv, cx;
function css() { const s = getComputedStyle(document.body); return { ink: s.getPropertyValue("--ink").trim(), ink2: s.getPropertyValue("--ink2").trim(), line: s.getPropertyValue("--line").trim(), base: s.getPropertyValue("--panel0").trim() }; }
const rad = n => Math.max(5, Math.min(48, 4 + Math.sqrt(n.total || 0) * 3)) * Math.min(2, Math.max(.6, Math.sqrt(cam.k)));
const toScreen = n => [(n.x - cam.x) * cam.k + W / 2, (n.y - cam.y) * cam.k + H / 2];
function resize() { const r = devicePixelRatio || 1; W = innerWidth; H = innerHeight; cv.width = W * r; cv.height = H * r; cv.style.width = W + "px"; cv.style.height = H + "px"; cx.setTransform(r, 0, 0, r, 0, 0); drawNow(); }
function fit() {
  const d = R[realm]; if (!d || !d.nodes.length) return;
  // a pack is fitted to its top groups (the root circle has room to spare round them); a map to its places
  const tops = d.pack ? d.nodes.filter(n => n.depth === 1) : [], on = d.geo ? d.nodes.filter(n => n.items && !off(n)) : d.nodes;
  const xs = tops.length ? tops.flatMap(n => [n.x - n.r, n.x + n.r]) : on.map(n => n.x), ys = tops.length ? tops.flatMap(n => [n.y - n.r, n.y + n.r]) : on.map(n => n.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), a = room();
  const side = d.pack || d.geo ? 20 : 90; // room for the names of the nodes at the edges
  cam.k = Math.min(d.pack ? 400 : 4, Math.min((a.r - a.l - side * 2) / Math.max(1, x1 - x0), (a.b - a.t) / Math.max(1, y1 - y0)));
  cam.x = (x0 + x1) / 2 - ((a.l + a.r) / 2 - W / 2) / cam.k; cam.y = (y0 + y1) / 2 - ((a.t + a.b) / 2 - H / 2) / cam.k;
  draw();
}
// the part of the window that nothing covers: between the top bar, the player and the page at the right
function room() {
  const dock = document.getElementById(document.body.dataset.bar === "sound" ? "rDock" : "dock"), b = dock && dock.offsetHeight ? dock.getBoundingClientRect().top : H - 96;
  const chips = $("rOff"), t = chips && !chips.hidden ? chips.getBoundingClientRect().bottom : document.getElementById("top").getBoundingClientRect().bottom, side = id => { const p = $(id); return p && !p.hidden && !narrow() ? p.offsetWidth : 0; };
  return { l: side("rFilters") + 8, r: W - side("rPanel") - 8, t: (narrow() ? 60 : t) + 24, b: b - 24 };
}
function centre(n) {
  const d = R[n.realm];
  if (off(n)) return;
  const k0 = cam.k;
  if (d && d.geo && n.items) cam.k = Math.max(cam.k, Math.min(W, H) / 160); // a language is shown with its neighbours round it
  if (d && d.pack) { const g = n.items && n.up ? n.up : n, room = Math.min(W, H - 200) * .42; cam.k = Math.min(400, Math.max(cam.k, room / Math.max(g.r, d.pack.leaf * 4))); } // a species is shown with its family round it
  const k = cam.k; cam.k = k0; glide({ x: n.x, y: n.y, k });
}
// the camera eases to where it is going, instead of jumping (and lands at once for those who ask for less motion)
let glideRaf = 0;
function glide(to, ms = 480) {
  cancelAnimationFrame(glideRaf);
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || !cv) { Object.assign(cam, to); return draw(); }
  const from = { ...cam }, t0 = performance.now(), ease = t => 1 - (1 - t) ** 3, lk0 = Math.log(from.k), lk1 = Math.log(to.k);
  (function step(now) {
    const t = Math.min(1, (now - t0) / ms), e = ease(t), k = Math.exp(lk0 + (lk1 - lk0) * e);
    cam.k = k; cam.x = from.x + (to.x - from.x) * e; cam.y = from.y + (to.y - from.y) * e; drawNow();
    if (t < 1) glideRaf = requestAnimationFrame(step); else glideRaf = 0;
  })(t0);
}
let drawRaf = 0;
function draw() { if (!drawRaf) drawRaf = requestAnimationFrame(() => { drawRaf = 0; drawNow(); }); } // one drawing a frame, however many moves ask for it
function drawNow() {
  if (!cv || !realm) return;
  const d = R[realm], c = css();
  cx.clearRect(0, 0, W, H);
  if (!d || !d.nodes.length) return;
  if (d.pack) return drawPack(d, c);
  if (d.geo) return drawGeo(d, c);
  cx.lineWidth = 1; cx.strokeStyle = c.line;
  for (const n of d.nodes) { const p = d.byId.get(n.parent); if (!p) continue; const [a, b] = toScreen(n), [e, f] = toScreen(p); cx.beginPath(); cx.moveTo(a, b); cx.lineTo(e, f); cx.stroke(); }
  const playingNode = cur && !isPaused() ? cur.node : null;
  for (const n of d.nodes) {
    const [a, b] = toScreen(n), r = rad(n); if (a < -60 || b < -60 || a > W + 60 || b > H + 60) continue;
    cx.globalAlpha = n.total ? 1 : .45; cx.fillStyle = n.color || "#888"; cx.beginPath(); cx.arc(a, b, r, 0, 7); cx.fill(); cx.globalAlpha = 1;
    if (n === sel || n === hover || n === playingNode) { cx.lineWidth = 3; cx.strokeStyle = c.ink; cx.beginPath(); cx.arc(a, b, r + 4, 0, 7); cx.stroke(); cx.lineWidth = 1; cx.strokeStyle = c.line; }
  }
  cx.font = "600 13px 'Inter Variable', system-ui, sans-serif"; cx.textAlign = "center"; cx.textBaseline = "top"; cx.fillStyle = c.ink;
  for (const n of d.nodes) { const [a, b] = toScreen(n), r = rad(n); if (r < 9 && d.nodes.length > 60 && n !== sel && n !== hover) continue; cx.fillText(n.name, a, b + r + 5, 220); }
}
// nested circles: groups are tinted circles, species are dots; labels go where they fit, the bigger groups first
const onScreen = (a, b, r) => a + r > 0 && b + r > 0 && a - r < W && b - r < H;
function drawPack(d, c) {
  const k = cam.k, playingNode = cur && !isPaused() ? cur.node : null, labels = [];
  for (const n of d.nodes) {
    const [a, b] = toScreen(n), r = n.r * k;
    if (n.up && n.up.r * k < 3) continue; // its group is too small on screen to show what is inside
    if (!onScreen(a, b, r + 2)) continue;
    if (!n.items) { // a group
      if (!n.depth) continue;
      cx.globalAlpha = n.depth === 1 ? .10 : .13; cx.fillStyle = n.color; cx.beginPath(); cx.arc(a, b, r, 0, 7); cx.fill();
      cx.globalAlpha = .5; cx.strokeStyle = n.color; cx.lineWidth = 1; cx.stroke(); cx.globalAlpha = 1;
      if (r > 26 && r < Math.max(W, H) * .9) labels.push([n, a, n.depth === 1 && r > 120 ? b - r + 22 : b, r]);
    } else {
      const s = Math.max(1.3, r), no = !nodeOk(n);
      cx.globalAlpha = no ? .1 : 1; cx.fillStyle = n.color; cx.beginPath(); cx.arc(a, b, s, 0, 7); cx.fill(); cx.globalAlpha = 1;
      if (s >= 5 && !no) labels.push([n, a, b + s + 3, s]);
    }
    if (n === sel || n === hover || n === playingNode) { cx.lineWidth = 2.5; cx.strokeStyle = c.ink; cx.beginPath(); cx.arc(a, b, Math.max(4, r) + 3, 0, 7); cx.stroke(); }
  }
  // labels: the selected and hovered ones first, then big groups, then species; none on top of another
  const prio = ([n, , , r]) => (n === sel || n === hover ? 1e9 : 0) + (n.items ? 0 : 1e6 / n.depth) + r;
  labels.sort((p, q) => prio(q) - prio(p));
  const boxes = []; cx.textAlign = "center"; cx.textBaseline = "middle";
  for (const [n, a, b] of labels.slice(0, 600)) {
    const size = n.items ? 12 : n.depth === 1 ? 18 : n.depth === 2 ? 15 : 13;
    cx.font = `${n.items ? 500 : 650} ${size}px 'Inter Variable', system-ui, sans-serif`;
    const w = Math.min(220, cx.measureText(n.name).width), y = n.items ? b + size / 2 : b, box = [a - w / 2 - 3, y - size / 2 - 2, a + w / 2 + 3, y + size / 2 + 2];
    if (boxes.some(o => box[0] < o[2] && box[2] > o[0] && box[1] < o[3] && box[3] > o[1])) continue;
    boxes.push(box);
    cx.lineWidth = 3; cx.strokeStyle = c.base; cx.strokeText(n.name, a, y, 220); cx.fillStyle = c.ink; cx.fillText(n.name, a, y, 220);
  }
}
function nodeAtPack(d, x, y) { // the species under the pointer, else the smallest group round it
  let best = null, bd = 1e18, grp = null;
  for (const n of d.nodes) {
    if (n.up && n.up.r * cam.k < 3) continue;
    const [a, b] = toScreen(n), q = (a - x) ** 2 + (b - y) ** 2;
    if (n.items) { if (!nodeOk(n)) continue; const r = Math.max(1.3, n.r * cam.k) + 5; if (q < r * r && q < bd) { bd = q; best = n; } }
    else if (n.depth && q < (n.r * cam.k) ** 2 && (!grp || n.depth > grp.depth)) grp = n;
  }
  return best || grp;
}
// a map: the realm's places as dots (every other known place a faint dot behind them), groups that aren't places as
// headings over their own dots, labels where they fit, the most spoken first. A dot's r is its label weight (a place's
// is 1 or more); r .5 marks a symbol drawn in its dot (the IPA chart), r .7 a dot that always has its label.
const off = n => n.r < 0; // a node kept off the map (the IPA chart): reached from its button under the search, not drawn, not picked at random

// ---------- filters (Earth): narrow the map, the lists, the dice and "keep playing" to recordings with every chosen facet.
// Within a group any chosen value will do (rain or hail); across groups all must hold (rain, in Africa, at night). A place's
// tokens are the union of its recordings', so a dot shows when one of its recordings matches, and its list only those.
const FILTERS = { earth: [["snd", "Kind of sound"], ["cont", "Continent"], ["set", "Setting"], ["how", "How strong"], ["on", "Falling on"],
  ["time", "Time of day"], ["season", "Season"], ["zone", "Zone"], ["kind", "Recorded or converted"], ["src", "Source"]],
  places: [["snd", "Kind of station"], ["cont", "Continent"], ["country", "Country"], ["lang", "Language"], ["genre", "Tagged"], ["place", "Where on the map"]],
  instruments: [["fam", "Family"], ["grp", "Group"], ["cont", "Comes from"], ["country", "Country"], ["era", "First made"]] };
const F_ORDER = { time: ["dawn", "morning", "midday", "afternoon", "evening", "night"], season: ["spring", "summer", "autumn", "winter"], how: ["light", "heavy"], era: ["Before the common era", "Before 1500", "1500 to 1799", "1800s", "1900s", "2000s"] };
let flt = {}, fOpen = false; // group -> Set of chosen values; whether the filters panel (on the left) is open
const narrow = () => matchMedia("(max-width: 900px)").matches; // a phone: one panel at a time, at the bottom
const fOn = () => Object.values(flt).some(v => v.size);
const sndOf = n => n.parent === "unplaced" ? n.name : n.alt; // the phenomenon a place (or an unplaced list) belongs to
function nodeOk(n, skip) {
  if (!n.items) return true;
  for (const [g, v] of Object.entries(flt)) { if (!v.size || g === skip) continue; if (g === "snd" ? !v.has(sndOf(n)) : ![...v].some(x => n.f.has(g + ":" + x))) return false; }
  return true;
}
function itemOk(it) {
  if (!fOn() || !FILTERS[it.node.realm]) return true;
  const f = it.x.f || [...it.node.f]; // an instrument's recordings have no facets of their own: they have the instrument's
  for (const [g, v] of Object.entries(flt)) { if (!v.size) continue; if (g === "snd" ? !v.has(sndOf(it.node)) : ![...v].some(x => f.includes(g + ":" + x))) return false; }
  return true;
}
const fLabel = (g, v) => g === "src" || g === "country" || g === "grp" ? v : g === "place" ? (v === "own" ? "At the station's own place" : "Placed in its country") : g === "kind" ? KINDS[v] || v : g === "time" ? ({ night: "At night", dawn: "At dawn", midday: "Around midday" }[v] || "In the " + v) : g === "zone" ? (v === "tropics" ? "In the tropics" : "In the " + v) : v[0].toUpperCase() + v.slice(1);
function fSet(g, v, on) { (flt[g] = flt[g] || new Set())[on ? "add" : "delete"](v); fChanged(); }
function fClear() { flt = {}; fChanged(); }
function fChanged() {
  heard.clear(); draw(); saveHash(); fChip();
  if (fOpen) showFilters(); if (panelFor && panelFor.id) showNode(panelFor);
}
function fChip() { const b = $("rFilt"); if (!b) return; const n = Object.values(flt).reduce((a, v) => a + v.size, 0); b.textContent = n ? `Filters · ${n}` : "Filters"; b.setAttribute("aria-pressed", n > 0 || fOpen); }
function showFilters() {
  const d = R[realm], groups = FILTERS[realm]; if (!d || !groups) return;
  if (narrow() && panelFor) select(null); // a phone has room for one panel
  fOpen = true; const p = $("rFilters"); p.hidden = false; document.body.setAttribute("data-rfilt", "");
  const places = d.nodes.filter(n => n.items && nodeOk(n)), onMap = places.filter(n => !off(n));
  const close = el("button", { className: "btn icon bare close", ariaLabel: "Close the filters" }, ic("x")); close.onclick = hideFilters;
  const go = el("button", { className: "btn", textContent: "Play from these" }); go.onclick = () => { misses = 0; surprise(); };
  const clear = el("button", { className: "btn", textContent: "Clear all", disabled: !fOn() }); clear.onclick = fClear;
  const face = el("div", { className: "fhead" }, el("h2", { textContent: "Filters" }),
    el("p", { textContent: fOn() ? `${onMap.length.toLocaleString("en")} ${realm === "instruments" ? (onMap.length === 1 ? "instrument matches" : "instruments match") : onMap.length === 1 ? "place on the map matches" : "places on the map match"}` + (places.length > onMap.length ? `, and ${places.length - onMap.length} lists without a place` : "") : "Pick what to hear: the map, the lists and the dice keep to it." }), close);
  const body = el("div", { className: "in filters" }, el("div", { className: "fbtns" }, go, clear));
  for (const [g, name] of groups) {
    const count = new Map(); // places that would match with this value, given the other groups' choices
    for (const n of d.nodes) { if (!n.items || !nodeOk(n, g)) continue; if (g === "snd") { const v = sndOf(n); count.set(v, (count.get(v) || 0) + 1); } else for (const t of n.f) if (t.startsWith(g + ":")) { const v = t.slice(g.length + 1); count.set(v, (count.get(v) || 0) + 1); } }
    const chosen = flt[g] || new Set();
    for (const v of chosen) if (!count.has(v)) count.set(v, 0);
    if (!count.size) continue;
    const ord = F_ORDER[g], vals = [...count.keys()].sort((a, b) => ord ? ord.indexOf(a) - ord.indexOf(b) : g === "snd" ? 0 : count.get(b) - count.get(a));
    const fam = g === "snd" ? new Map(d.nodes.filter(n => n.alt === "family").map(n => [n.name, n.color])) : null;
    body.append(el("h3", { textContent: name }), el("div", { className: "kids" }, ...vals.map(v => {
      const on = chosen.has(v), b = el("button", { className: "chip", disabled: !on && !count.get(v) }, fam ? el("i", { style: "background:" + (fam.get(v) || "var(--ink2)") }) : null, fLabel(g, v), el("b", { textContent: count.get(v).toLocaleString("en") }));
      b.setAttribute("aria-pressed", on); b.onclick = () => fSet(g, v, !on); return b;
    })));
  }
  p.replaceChildren(face, body); draw();
}
function hideFilters() { fOpen = false; const p = $("rFilters"); if (p) p.hidden = true; document.body.removeAttribute("data-rfilt"); fChip(); }
let land = null; // the land under a world map (data/realms/land.js), drawn faintly so the dots have a world round them
const geoDot = n => n.r === .5 ? Math.max(7, 6 * cam.k) : n.r === .7 ? Math.max(4, 3.5 * cam.k) : Math.max(2.4, 1.9 * cam.k);
function drawGeo(d, c) {
  const k = cam.k, bg = d.geo.bg || [], playingNode = cur && !isPaused() ? cur.node : null;
  const fam = sel && (sel.items ? sel.up : sel.depth === 1 ? sel : null); // a family picked: the rest fades
  if (land) { cx.save(); cx.translate(W / 2 - cam.x * k, H / 2 - cam.y * k); cx.scale(k * d.geo.w / land.w, k * d.geo.h / land.h); cx.beginPath(); cx.rect(0, -land.h, land.w, land.h * 3); cx.clip(); /* a ring across the 180° line is drawn twice, a map-width apart: only the map's own width shows */ cx.fillStyle = c.ink; cx.globalAlpha = .075; cx.fill(land.path); cx.globalAlpha = .22; cx.strokeStyle = c.ink2; cx.lineWidth = 1 / k; cx.stroke(land.path); cx.restore(); cx.globalAlpha = 1; }
  cx.fillStyle = c.ink2; cx.globalAlpha = .28; const s = Math.max(1, 1.1 * k);
  for (let i = 0; i < bg.length; i += 2) { const a = (bg[i] - cam.x) * k + W / 2, b = (bg[i + 1] - cam.y) * k + H / 2; if (a > -2 && b > -2 && a < W + 2 && b < H + 2) cx.fillRect(a - s / 2, b - s / 2, s, s); }
  cx.globalAlpha = 1;
  const labels = [];
  for (const n of d.nodes) {
    if (off(n)) continue;
    const [a, b] = toScreen(n);
    if (!n.items) { if (n.depth && !n.alt && onScreen(a, b, 200)) labels.push([n, a, b - (n.depth === 1 ? 18 : 10), 1e7 / n.depth]); continue; } // headings for groups that aren't families
    const r = geoDot(n); if (!onScreen(a, b, r + 2)) continue;
    const no = !nodeOk(n); cx.globalAlpha = no ? .07 : fam && n.up !== fam ? .22 : 1; cx.fillStyle = n.color;
    cx.beginPath(); cx.arc(a, b, r, 0, 7); cx.fill(); cx.globalAlpha = 1;
    if (n.r === .5) { cx.fillStyle = c.base; cx.font = `600 ${Math.round(r * 1.15)}px 'Inter Variable', system-ui, sans-serif`; cx.textAlign = "center"; cx.textBaseline = "middle"; cx.fillText(n.name, a, b + 1); } // an IPA symbol in its dot
    else if (!no) labels.push([n, a, b + r + 8, (fam && n.up === fam ? 1e5 : 0) + (n.r === .7 ? 1e6 : n.r)]);
    if (n === sel || n === hover || n === playingNode) { cx.lineWidth = 2.5; cx.strokeStyle = c.ink; cx.beginPath(); cx.arc(a, b, r + 3, 0, 7); cx.stroke(); }
  }
  if (fam) { const [a, b] = toScreen(fam); labels.push([fam, a, b, 1e8]); }
  const prio = ([n, , , w]) => (n === sel || n === hover ? 1e9 : 0) + w;
  labels.sort((p, q) => prio(q) - prio(p));
  const boxes = []; cx.textAlign = "center"; cx.textBaseline = "middle";
  for (const [n, a, b] of labels.slice(0, 700)) {
    const head = !n.items, size = head ? (n.depth === 1 ? 17 : 14) : 12;
    cx.font = `${head ? 650 : 500} ${size}px 'Inter Variable', system-ui, sans-serif`;
    const w = Math.min(220, cx.measureText(n.name).width), box = [a - w / 2 - 3, b - size / 2 - 2, a + w / 2 + 3, b + size / 2 + 2];
    if (boxes.some(o => box[0] < o[2] && box[2] > o[0] && box[1] < o[3] && box[3] > o[1])) continue;
    boxes.push(box);
    cx.lineWidth = 3; cx.strokeStyle = c.base; cx.strokeText(n.name, a, b, 220); cx.fillStyle = head && n.depth === 1 && n.alt ? n.color : c.ink; cx.fillText(n.name, a, b, 220);
  }
}
function nodeAtGeo(d, x, y) { let best = null, bd = 1e18; for (const n of d.nodes) { if (!n.items || off(n) || !nodeOk(n)) continue; const [a, b] = toScreen(n), r = geoDot(n) + 5, q = (a - x) ** 2 + (b - y) ** 2; if (q < r * r && q < bd) { bd = q; best = n; } } return best; }
function nodeAt(x, y) { const d = R[realm]; if (!d) return null; if (d.pack) return nodeAtPack(d, x, y); if (d.geo) return nodeAtGeo(d, x, y); let best = null, bd = 1e9; for (const n of d.nodes) { const [a, b] = toScreen(n), r = rad(n) + 6, q = (a - x) ** 2 + (b - y) ** 2; if (q < r * r && q < bd) { bd = q; best = n; } } return best; }
function bindMap() {
  let drag = null, moved = false;
  cv.addEventListener("pointerdown", e => { if (e.button) return; cancelAnimationFrame(glideRaf); drag = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y }; moved = false; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener("pointermove", e => {
    if (drag) { cancelAnimationFrame(glideRaf); const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.abs(dx) + Math.abs(dy) > 4) moved = true; if (moved) { $("rTip").hidden = true; cam.x = drag.cx - dx / cam.k; cam.y = drag.cy - dy / cam.k; draw(); } return; }
    const n = nodeAt(e.clientX, e.clientY); if (n !== hover) { hover = n; draw(); }
    const t = $("rTip"); if (!n) { t.hidden = true; cv.style.cursor = ""; return; }
    cv.style.cursor = "pointer"; t.hidden = false; t.replaceChildren(el("strong", { textContent: n.name }), ...(n.alt ? [el("em", { textContent: n.alt })] : []), el("div", { textContent: n.total ? `${n.total.toLocaleString("en")} to play` : n.note || "Nothing to play yet" }));
    const low = room().b + 16 - t.offsetHeight, y = e.clientY + 14; // over the pointer where the player is in the way
    t.style.left = Math.max(4, Math.min(W - t.offsetWidth - 8, e.clientX + 14)) + "px"; t.style.top = Math.max(4, y > low ? e.clientY - 14 - t.offsetHeight : y) + "px";
  });
  cv.addEventListener("pointercancel", () => { drag = null; });
  cv.addEventListener("pointerup", e => { if (drag && !moved) { const n = nodeAt(e.clientX, e.clientY); select(n); if (n && n.items) playFirst(n); } drag = null; }); // a dot with sounds starts its first one
  cv.addEventListener("pointerleave", () => { hover = null; $("rTip").hidden = true; draw(); });
  cv.addEventListener("wheel", e => { e.preventDefault(); cancelAnimationFrame(glideRaf); const f = Math.exp(-e.deltaY * .0015), x = (e.clientX - W / 2) / cam.k + cam.x, y = (e.clientY - H / 2) / cam.k + cam.y; cam.k = Math.min((R[realm] || {}).pack ? 400 : 40, Math.max(.05, cam.k * f)); /* the same limit centre() uses */ cam.x = x - (e.clientX - W / 2) / cam.k; cam.y = y - (e.clientY - H / 2) / cam.k; draw(); }, { passive: false });
  addEventListener("resize", () => { if (realm) resize(); });
}

// ---------- the panel: a node, where it sits, what is under it and what it holds
async function playFirst(n) { const l = await itemsOf(n), it = l.find(canPlay); if (it && sel === n) playItem(it, l); }
function select(n) {
  sel = n; draw(); saveHash();
  if (n && fOpen && narrow()) hideFilters();
  if (!n) { panelFor = ""; $("rPanel").hidden = true; document.body.removeAttribute("data-rpanel"); return; }
  showNode(n);
}
async function showNode(n, quiet) {
  if (quiet && (panelFor !== n || sel !== n)) return markRows();
  panelFor = n; const p = $("rPanel"), d = R[n.realm]; p.hidden = false; document.body.setAttribute("data-rpanel", "");
  const trail = []; for (let q = d.byId.get(n.parent); q; q = d.byId.get(q.parent)) trail.unshift(q);
  const star = el("button", { className: "btn icon bare fav", ariaLabel: "Keep in your Library", title: "Keep in your Library" }, ic("heart")); star.setAttribute("aria-pressed", isFavN(n)); star.onclick = () => toggleFavN(n);
  const crumbs = el("p", { className: "trail" }, ...trail.flatMap((q, i) => { const b = el("button", { className: "link", textContent: q.name }); b.onclick = () => { select(q); centre(q); }; return i ? [" › ", b] : [b]; }));
  const go = el("button", { className: "playPill" }, ic("play"), "Play " + n.name); go.onclick = () => playNode(n.realm, n.id);
  const face = el("div", { className: "face" }, EN_MUSIC.faceNav(() => select(null)), trail.length ? crumbs : el("p", { className: "what", textContent: "World of sound" }), el("h2", { textContent: n.name }), n.alt && !/^(family|isolates)$/.test(n.alt) ? el("p", { className: "alt", textContent: n.alt }) : null,
    el("p", { className: "born", textContent: n.total ? `${n.total.toLocaleString("en")} to play` + (n.items && n.items !== n.total ? `, ${n.items.toLocaleString("en")} here` : "") : "" }), el("div", { className: "acts" }, n.total ? go : null, star));
  const body = el("div", { className: "in" });
  const kids = (d.kids.get(n.id) || []).slice().sort((a, b) => b.total - a.total), flat = kids.length && kids.every(k => k.items && (off(k) || REALMS[n.realm].lists));
  if (kids.length && !flat) body.append(el("h3", { textContent: "In it" }), el("div", { className: "kids" }, ...kids.map(k => { const b = el("button", { className: "chip" }, el("i", { style: "background:" + k.color }), k.name, el("b", { textContent: k.total ? k.total.toLocaleString("en") : "–" })); b.onclick = () => { select(k); centre(k); }; return b; })));
  p.replaceChildren(face, body);
  if (n.items && /^(places|earth|instruments)$/.test(n.realm)) EN_MUSIC.country(n.realm, n.id).then(c => { // what else is from there: the country's own page
    if (!c || panelFor !== n || !face.isConnected) return;
    const b = el("button", { className: "link", textContent: c, title: "What else is from there" }); b.onclick = () => EN_MUSIC.place(c); face.querySelector(".born").append(" · From ", b);
  });
  if (n.realm === "animals" && n.id[0] === "s") body.append(about(n));
  if (n.realm === "instruments" && n.items) body.append(instAbout(n));
  if (flat) { const ls = await Promise.all((d.kids.get(n.id) || []).map(itemsOf)); /* in the build's order: one country after another */ if (panelFor !== n) return; const all = ls.flat(), l = all.filter(itemOk); if (l.length < all.length) body.append(el("p", { className: "quiet", textContent: `${l.length} of ${all.length} match your filters.` })); if (n.note) body.append(el("p", { className: "quiet", textContent: n.note })); body.append(el("h3", { textContent: "Listen" }), ...l.map(it => row(it, l))); return markRows(); }
  if (!n.items) { if (!kids.length || n.note) body.append(el("p", { className: "quiet", textContent: n.note || "Nothing to play here yet." })); return; }
  const wait = el("p", { className: "quiet", textContent: "Loading…" }); body.append(wait);
  const l = await itemsOf(n); if (panelFor !== n) return;
  wait.remove();
  const shown = l.filter(itemOk); if (shown.length < l.length) body.append(el("p", { className: "quiet", textContent: `${shown.length} of ${l.length} match your filters.` }));
  const more = [...new Map(l.flatMap(moreLinks).map(m => [m.url, m])).values()];
  if (more.length) body.append(el("p", { className: "morelinks" }, "More like this at ", ...moreEl(more)));
  body.append(el("h3", { textContent: "Listen" }), ...shown.map(it => row(it, l)));
  const fm = fetcherFor(n);
  if (fm && !(n.fetchState && n.fetchState.done)) { const b = el("button", { className: "btn fetchmore", textContent: "Fetch more sounds", title: `Fetch a few more from ${fm.site}, without leaving` }); b.onclick = () => fetchMore(n, b); body.append(b); }
  if (l.some(x => !canPlay(x))) body.append(el("p", { className: "note", textContent: "Rows marked with an arrow can't be played here, because of their license or their source. They open where they came from." }));
  if (l.some(x => x.x.why)) for (const x of l.filter(x => x.x.why)) body.append(el("p", { className: "note", textContent: `${x.title}: ${x.x.why}` }));
  markRows();
}
function row(it, l) {
    const ok = canPlay(it);
    const b = el("button", { className: "ritem", title: ok ? "Play" : "Its license doesn't allow playing it here: opens it at the source" },
      el("span", { className: "pl" }, ic(ok ? "play" : "out")),
      el("span", { className: "t" }, el("strong", { textContent: it.title }), el("small", { textContent: [it.x.fetched ? "Just fetched" : "", quality(it) && quality(it).text, ...(REALMS[it.node.realm].lists ? [where(it), it.by] : [it.by, where(it)]), licName(it.license), how(it) && how(it).site].filter(Boolean).join(" · ") }), it.x.note ? el("small", { className: "note", textContent: it.x.note }) : null),
      el("span", { className: "kind k-" + it.kind, textContent: KINDS[it.kind], title: KIND_TIP[it.kind] }));
    b._it = it; b.onclick = () => { if (cur === it) toggle(); else playItem(it, l); };
    const s = el("button", { className: "btn icon bare star", ariaLabel: "Keep in your Library" }, ic("heart")); s.setAttribute("aria-pressed", isFav(it)); s.onclick = () => { toggleFav(it); s.setAttribute("aria-pressed", isFav(it)); };
    return el("div", { className: "rrow" }, b, s);
}

// ---------- an animal: what it looks like and where in the world it lives, beside its sounds. The photo and the short
// description are iNaturalist's (only photos with a Creative Commons license or CC0, credited as iNaturalist asks); the map
// is GBIF's: every place the species has been recorded, with a pin where the sound playing was made.
const ABOUT = new Map();
async function aboutData(n) {
  const sci = n.alt || n.name;
  const s = await getJSON("https://api.inaturalist.org/v1/taxa?" + new URLSearchParams({ q: sci, rank: "species,subspecies", per_page: "5" }));
  const t = (s.results || []).find(r => fold(r.name) === fold(sci)) || (s.results || [])[0];
  if (!t) return {};
  const full = ((await getJSON("https://api.inaturalist.org/v1/taxa/" + t.id)).results || [])[0] || t;
  const photos = [full.default_photo, ...(full.taxon_photos || []).map(x => x.photo)].filter(p => p && p.license_code && p.medium_url);
  const ph = photos[0];
  return { id: t.id, photo: ph ? { url: ph.medium_url, by: ph.attribution, lic: ph.license_code } : null, text: plain(full.wikipedia_summary).replace(/\s*\(\s*\)/g, ""), wiki: full.wikipedia_url || "" };
}
function about(n) {
  const box = el("div", { className: "about" }), key = n.id.slice(1);
  const map = el("div", { className: "rmini", title: "Where it has been recorded: GBIF's map of its occurrences" },
    ...[0, 1].map(i => el("img", { src: `https://tile.gbif.org/4326/omt/0/${i}/0@1x.png?style=gbif-middle`, alt: "", loading: "lazy", onerror: e => { e.target.style.visibility = "hidden"; } })),
    ...[0, 1].map(i => el("img", { src: `https://api.gbif.org/v2/map/occurrence/density/0/${i}/0@1x.png?srs=EPSG:4326&taxonKey=${enc(key)}&style=orange.marker&bin=hex&hexPerTile=60`, alt: "", loading: "lazy", className: "dens", onerror: e => { e.target.style.visibility = "hidden"; } })), /* half the world with no records sends no picture: no broken-image icon */
    el("span", { className: "pin", hidden: true }));
  const where_ = el("p", { className: "mapcap" });
  box.append(el("h3", { textContent: "Where in the world" }), map, where_);
  const fill = a => {
    if (panelFor !== n || !a) return;
    const parts = [];
    if (a.photo) parts.push(el("figure", { className: "photo" }, el("img", { src: a.photo.url, alt: n.name, loading: "lazy", onerror: e => e.target.closest("figure").remove() /* a photo that won't load: none, not a broken-image icon */ }), el("figcaption", {}, a.photo.by + " · ", el("a", { href: `https://www.inaturalist.org/taxa/${a.id}`, target: "_blank", rel: "noopener", textContent: "iNaturalist ↗" }))));
    if (a.text) parts.push(el("p", { className: "summary" }, a.text.length > 280 ? a.text.slice(0, 280).replace(/\s+\S*$/, "") + "… " : a.text + " ", a.wiki ? el("a", { href: a.wiki, target: "_blank", rel: "noopener", textContent: "Wikipedia ↗" }) : null));
    box.prepend(...parts);
  };
  if (ABOUT.has(n.id)) ABOUT.get(n.id).then(fill);
  else { const pr = aboutData(n).catch(() => null); ABOUT.set(n.id, pr); pr.then(fill); }
  requestAnimationFrame(pinNow);
  return box;
}
function pinNow() { // the pin on an animal's map: where the recording playing was made
  const m = document.querySelector("#rPanel .rmini"); if (!m) return;
  const pin = m.querySelector(".pin"), cap = document.querySelector("#rPanel .mapcap"), it = cur && cur.node === panelFor ? cur : null, ll = it && it.x.ll;
  pin.hidden = !ll;
  if (ll) { pin.style.left = (ll[1] + 180) / 360 * 100 + "%"; pin.style.top = (90 - ll[0]) / 180 * 100 + "%"; }
  cap.textContent = (it ? (where(it) ? `This recording: ${where(it)}${ll ? ` (${Math.abs(ll[0]).toFixed(1)}° ${ll[0] < 0 ? "S" : "N"}, ${Math.abs(ll[1]).toFixed(1)}° ${ll[1] < 0 ? "W" : "E"})` : ""}, the pin. ` : "") : "") + "Orange: everywhere it has been recorded or seen (GBIF).";
}

// ---------- an instrument: its photo, where it comes from, when it was first made, its family and its history, beside its
// sounds. The build put them in the instrument's items file under "@" + its id: the photo from Wikimedia Commons (credited,
// with its license), the facts from Wikidata, the words from English Wikipedia (CC BY-SA, credited under them).
function instAbout(n) {
  const box = el("div", { className: "about inst" });
  const link = (href, text) => el("a", { href, target: "_blank", rel: "noopener", textContent: text });
  const paras = t => t.split("\n").filter(Boolean).map(p => el("p", { className: "summary", textContent: p }));
  itemsOf(n).then(() => {
    const a = ((window.EN_REALM_ITEMS || {})[`${n.realm}/${n.chunk}`] || {})["@" + n.id];
    if (panelFor !== n || !a) return;
    if (a.img) box.append(el("figure", { className: "photo" }, el("img", { src: a.img.u, alt: n.name, loading: "lazy", onerror: e => e.target.closest("figure").remove() }),
      el("figcaption", {}, `Photo: ${a.img.by} · ${licName(a.img.lic)} · `, link("https://commons.wikimedia.org/wiki/File:" + enc(a.img.f.replace(/ /g, "_")), "Wikimedia Commons ↗"))));
    const facts = [];
    if (a.from) facts.push(["Comes from", a.from.join(", ") + (a.how === "text" ? " (as its Wikipedia article says)" : "")]);
    if (a.when) facts.push(["First made", a.when]);
    facts.push(["Family", a.grp && a.grp !== a.fam ? `${a.fam}: ${a.grp[0].toLowerCase() + a.grp.slice(1)}` : a.fam], ["Hornbostel–Sachs", a.hs]);
    box.append(el("dl", { className: "facts" }, ...facts.flatMap(([k, v]) => [el("dt", { textContent: k }), el("dd", { textContent: v })])));
    if (a.text) box.append(el("h3", { textContent: "About it" }), ...paras(a.text));
    else if (a.desc) box.append(el("p", { className: "summary", textContent: a.desc[0].toUpperCase() + a.desc.slice(1) + "." }));
    if (a.hist) box.append(el("h3", { textContent: "History" }), ...paras(a.hist));
    box.append(el("p", { className: "credit" }, ...(a.wiki ? ["Words from ", link("https://en.wikipedia.org/wiki/" + enc(a.wiki.replace(/ /g, "_")), "Wikipedia ↗"), " (CC BY-SA 4.0). "] : []),
      "Facts from ", link("https://www.wikidata.org/wiki/" + a.q, "Wikidata ↗"), "."));
  });
  return box;
}

// ---------- the page around it
let built = false;
function build() {
  if (built) return; built = true;
  cv = el("canvas", { id: "rMap", tabIndex: 0, ariaLabel: "Map of the realm" }); cx = cv.getContext("2d");
  document.body.append(
    el("main", { id: "rStage" }, cv, el("div", { id: "rTip", hidden: true }), el("div", { id: "rEmpty", hidden: true }), el("nav", { id: "rOff", hidden: true, ariaLabel: "Not on the map" })),
    el("aside", { id: "rPanel", hidden: true, ariaLabel: "Selected node" }),
    el("aside", { id: "rFilters", hidden: true, ariaLabel: "Filters" }),
    el("section", { id: "rDock", className: "bar", ariaLabel: "Player" },
      el("div", { id: "rEmbed", hidden: true }),
      el("div", { id: "rNow", className: "now" }),
      el("div", { className: "ctl" },
        el("button", { id: "rPrev", className: "btn icon bare", ariaLabel: "Previous", title: "Previous (P)" }, ic("prev")),
        el("button", { id: "rPlay", className: "go", ariaLabel: "Play", title: "Play or pause (Space)" }, (() => { const s = ic("play"); s.firstChild.id = "rPlayIc"; return s; })()),
        el("button", { id: "rNext", className: "btn icon bare", ariaLabel: "Next", title: "Next (J)" }, ic("skip")),
        el("button", { id: "rAny", className: "btn icon bare", ariaLabel: "Something from anywhere in the realm", title: "Something from anywhere in the realm (X)" }, ic("dice"))),
      el("div", { className: "wave" }, el("span", { id: "rPos" }), el("input", { type: "range", id: "rSeek", min: 0, max: 1000, value: 0, ariaLabel: "Position" }), el("span", { id: "rTime" })),
      el("div", { className: "side" },
        el("button", { id: "rKeep", className: "btn icon bare", ariaLabel: "Keep playing" }, ic("loop")),
        el("button", { id: "rFav", className: "btn icon bare", ariaLabel: "Keep in your Library", title: "Keep in your Library (S)" }, ic("heart")),
        el("a", { id: "rDl", className: "btn icon bare", hidden: true, download: "", target: "_blank", rel: "noopener" }, ic("down")),
        el("label", { className: "vol", title: "Volume" }, ic("vol"), el("input", { type: "range", id: "rVol", min: 0, max: 100, value: Math.round(audio.volume * 100), ariaLabel: "Volume" })))));
  $("rPlay").onclick = toggle; $("rNext").onclick = () => next(); $("rAny").onclick = () => key("x");
  $("rPrev").onclick = () => { const it = back.pop(); if (it) playItem(it, it.node.list, true); };
  $("rKeep").onclick = () => { EN_MUSIC.setKeep(!keep); toast(keep ? "Keeps playing: the rest of the node, then another." : "Stops after each one."); };
  $("rFav").onclick = () => cur && toggleFav(cur);
  // one volume for the whole site: this slider moves the music's, which tells everything that plays
  const vol = document.getElementById("vol"), showVol = v => { audio.volume = v / 100; if (ytp && ytp.setVolume) ytp.setVolume(v); $("rVol").value = v; $("rVol").style.setProperty("--at", v + "%"); };
  $("rVol").oninput = e => { vol.value = e.target.value; vol.dispatchEvent(new Event("input")); };
  addEventListener("en-volume", e => showVol(e.detail)); showVol(+vol.value);
  $("rSeek").oninput = e => { seeking = true; if (audio.duration && isFinite(audio.duration)) audio.currentTime = e.target.value / 1000 * audio.duration; };
  $("rSeek").onchange = () => { seeking = false; };
  showKeep(); bindMap();
  document.addEventListener("keydown", e => { // the realm's own keys; app.js leaves them alone while a realm is open
    if (!realm || document.querySelector("dialog[open]") || e.ctrlKey || e.metaKey || e.altKey) return;
    if (document.getElementById("hits").contains(e.target) || e.defaultPrevented) return;
    const t = e.target, field = /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName) && !/^(range|checkbox)$/.test(t.type), press = /^(BUTTON|SUMMARY|A|INPUT|SELECT)$/.test(t.tagName) && t.type !== "range";
    if (e.key === "Escape") { if (field) t.blur(); else if (sel || panelFor) select(null); else if (fOpen) hideFilters(); return; }
    if (field) return;
    if (e.key === "/") { e.preventDefault(); document.getElementById("q").focus(); }
    else if (e.key === " ") { if (!press) { e.preventDefault(); EN_MUSIC.key(" "); } } // the bar's keys go to what is on air: this realm's sound, or the music playing on
    else if (e.repeat) return;
    else if (e.key.toLowerCase() === "m") EN_MUSIC.mute();
    else if (e.key.toLowerCase() === "x" || e.key.toLowerCase() === "n") key("x");
    else if ("jpra,.".includes(e.key.toLowerCase())) EN_MUSIC.key(e.key.toLowerCase());
  });
}
// plays something of a node, and of what is under it, without opening its page: from the search and the node's own button
async function playNode(k, id) {
  build(); const d = await realmData(k), n = d.byId.get(id); if (!n) return toast("Couldn't load that sound. Try again in a moment.", true);
  if (cur && canPlay(cur) && isPaused() && !failed && (cur.node === n || cur.node.up === n)) return toggle();
  const under = q => [q, ...(d.kids.get(q.id) || []).flatMap(under)], all = under(n).filter(q => q.items);
  misses = 0; const rest = all.filter(q => q !== n).sort(() => Math.random() - .5), order = n.items ? [n, ...rest] : rest; // its own sounds first, then any of those under it
  for (const q of order.slice(0, 12)) { const l = await itemsOf(q), ok = l.filter(canPlay), it = ok.find(x => !heard.has(x.key)) || ok[0]; if (it) return playItem(it, l); }
  toast(`Nothing of ${n.name} plays here yet.`, true);
}
// the bar's keys and buttons, also pressed from the music map while a sound plays on there
function key(k) {
  ({ " ": toggle, j: () => next(), p: () => $("rPrev").click(), r: () => $("rKeep").click(), s: () => cur && !isFav(cur) && toggleFav(cur),
    x: () => { if (!realm) return next(); misses = 0; surprise(); } }[k] || (() => {}))();
}
async function openNode(n) { // the place on its map of what is playing, from anywhere in the app
  if (n.realm !== realm || !document.body.dataset.realm) await open(n.realm);
  select(n); centre(n);
}
function emptyCard(k) { // a realm whose map isn't built yet says what it will hold and where it will come from
  const r = REALMS[k], box = $("rEmpty");
  box.replaceChildren(el("div", { className: "panel card" }, el("h2", { textContent: r.name }), el("p", { textContent: r.what }), el("p", { className: "quiet", textContent: "Being built. Nothing plays here yet." }), el("p", { className: "note", textContent: "Sources: " + r.from + "." })));
  box.hidden = false;
}
function saveHash() {
  if (!realm) return;
  const p = new URLSearchParams(); p.set("realm", realm); if (sel) p.set("node", sel.id);
  const f = Object.entries(flt).flatMap(([g, v]) => [...v].map(x => g + ":" + x)); if (f.length) p.set("f", f.join("|"));
  EN_MUSIC.putHash(p.toString()); // a step for the browser's Back
}
async function open(k, p) {
  if (!REALMS[k]) return;
  build();
  const r = REALMS[k]; realm = k; document.body.dataset.realm = k; document.body.style.setProperty("--realm", r.color);
  $("realmLbl").textContent = r.name;
  document.querySelectorAll("#realmMenu button").forEach(b => b.setAttribute("aria-pressed", b.dataset.realm === k));
  $("rEmpty").hidden = true; sel = null; select(null); hideFilters();
  resize(); sync();
  const d = await realmData(k); if (realm !== k) return;
  if (!d.nodes.length) { emptyCard(k); draw(); saveHash(); return; }
  if (d.geo && !land) script("data/realms/land.js").then(() => { const L = window.EN_REALM_LAND; if (L) { land = { path: new Path2D(L.d), w: L.w, h: L.h }; draw(); } }).catch(() => {});
  const offs = d.nodes.filter(n => off(n) && !n.items && n.depth === 1), root = d.nodes[0];
  $("rOff").replaceChildren(...(d.geo ? [root, ...offs] : []).map(n => { const b = el("button", { className: "chip", textContent: n === root ? (REALMS[k].browse || "Everything here") : n.name }); b.onclick = () => panelFor === n ? select(null) : select(n); return b; }));
  flt = {}; for (const t of ((p && p.get && p.get("f")) || "").split("|").filter(Boolean)) { const i = t.indexOf(":"); if (i > 0) (flt[t.slice(0, i)] = flt[t.slice(0, i)] || new Set()).add(t.slice(i + 1)); }
  if (FILTERS[k]) { const fb = el("button", { id: "rFilt", className: "chip filt", title: "Narrow the map, the lists and the dice" }); fb.onclick = () => fOpen ? hideFilters() : showFilters(); $("rOff").append(fb); fChip(); }
  $("rOff").hidden = !d.geo && !FILTERS[k];
  fit();
  const want = p && p.get && p.get("node"), n = want && d.byId.get(want);
  if (fOn()) showFilters();
  if (n) { select(n); centre(n); } else saveHash();
}
function close() { // back to music: what plays here goes on until music starts
  realm = ""; sel = null; delete document.body.dataset.realm; document.body.style.removeProperty("--realm");
  $("rPanel") && ($("rPanel").hidden = true); document.body.removeAttribute("data-rpanel"); hideFilters();
}
window.EN_REALM = { open, close, pause, REALMS, openFav, playFav, playNode, key, showKeep, now: () => nowIs(), playing: () => !!cur && !isPaused(),
  seek: s => { if (cur && how(cur).audio && isFinite(audio.duration)) audio.currentTime = s; },
  time: () => cur && how(cur).audio && audio.duration > 0 && isFinite(audio.duration) ? [audio.currentTime, audio.duration] : null,
  go: id => { const n = id && R[realm] && R[realm].byId.get(id); select(n || null); if (n) centre(n); } };
})();
