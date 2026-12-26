"use strict";
/* Sounds: the website's realms on the phone (Animals, Languages and voices, Earth, Radio, Instruments), as lists
   instead of maps, in Explore next to Music. None of their data is in the app: it comes from the website when one is opened (the same
   data/realms/ files realms.js reads), and every sound streams from where it lives (Commons, xeno-canto, iNaturalist,
   the Internet Archive, the radio station). Sounds play on the phone's own player (window.Android) like the songs do;
   one or the other plays, never both. app.js shares its helpers in window.__app.kit, draws what plays on the Now screen
   (Sounds.now()), and calls the rest of window.Sounds at the end of this file. */
(() => {
const K = window.__app.kit, { el, ic, toast, openOut, store, btn } = K;
const $ = id => document.getElementById(id);
const NATIVE = window.Android || null;
const SITE = "https://acosmiccake.github.io/every-noise-explorer/", V = "20261207h"; // V: the data version, as in realms.js
const REALMS = {
  animals: { name: "Animals", color: "#3f8f5a", what: "Birds, insects, frogs, mammals and sea life, on the tree of life.", from: "xeno-canto, iNaturalist, GBIF, NOAA and the Macaulay Library" },
  languages: { name: "Languages and voices", color: "#7a4fc2", what: "A speaker of every language with a recording, the sounds of the IPA chart, and ways of using the voice.", from: "Lingua Libre, Wikitongues, Wikimedia Commons, the UCLA Phonetics Lab Archive, Glottolog and more" },
  earth: { name: "Earth", color: "#2f8f9a", lists: true, what: "Rain, thunder, wind, waves, rivers, ice, volcanoes and natural radio, from where each was recorded.", from: "radio aporee (Internet Archive), Wikimedia Commons, NOAA, Yellowstone, Freesound and more" },
  places: { name: "Radio", color: "#2f6fb5", lists: true, what: "Live radio stations from every country: news and talk, sport, faith, and every kind of music.", from: "Radio Browser, the open list of internet radio stations; each station streams from its own server" },
  instruments: { name: "Instruments", color: "#b5862f", what: "Instruments from all over the world in their families, each with its sounds, a photo, where it comes from and its history.", from: "Wikidata, Wikimedia Commons and English Wikipedia" },
};
const KINDS = { converted: "Converted", sonified: "Sonified", recreated: "Recreated", live: "Live" };
const fold = s => String(s || "").toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "");
const num = v => Math.round(v).toLocaleString("en");
const enc = encodeURIComponent, encPath = p => p.split("/").map(enc).join("/");
const host = u => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };
const plain = html => new DOMParser().parseFromString(String(html || ""), "text/html").body.textContent.replace(/\s+/g, " ").trim();
const setIc = (b, n) => { const u = b && b.querySelector("use"); if (u) u.setAttribute("href", "#i-" + n); };
const link = (url, text) => el("a", { href: url, textContent: text, onclick: e => { e.preventDefault(); openOut(url); } });

// ---------- favorites: sounds and whole groups, as the website keeps them ("en-realm-favs", synced through the gist), and
// shown in Library's Favorites with everything else (app.js)
const favKey = it => "i|" + it.node.realm + "|" + it.play, nodeKey = n => "n|" + n.realm + "|" + n.id;
const kept = () => store.get("en-realm-favs", []);
const isKept = k => kept().some(f => f.k === k);
function keep(k, make) {
  const l = kept(), i = l.findIndex(f => f.k === k);
  if (i >= 0) l.splice(i, 1); else l.unshift(make());
  store.set("en-realm-favs", l);
  if (window.GistSync) GistSync.changed();
  toast(i >= 0 ? "Taken out of your Library" : "Kept in your Library");
  dispatchEvent(new CustomEvent("en-favs", { detail: { from: "sounds" } }));
}
function starOf(k, label, make) {
  const b = el("button", { className: "tog heart sStar" }, ic("heart"));
  const sync = () => { const on = isKept(k); b.setAttribute("aria-pressed", String(on)); b.setAttribute("aria-label", on ? label + ": in your Library" : "Keep " + label + " in your Library"); };
  b.onclick = e => { e.stopPropagation(); keep(k, make); sync(); };
  b._sync = sync; sync(); return b;
}
const restar = () => { for (const b of document.querySelectorAll(".sStar")) if (b._sync) b._sync(); };
addEventListener("en-favs", e => { if (!(e.detail && e.detail.from === "sounds")) restar(); });
addEventListener("en-synced", restar);

// ---------- licenses (data/realms/licenses.js, from the website)
const LIC = () => window.EN_LICENSES || { play: {}, names: {} };
const licCode = s => String(s || "").split("@")[0], licVer = s => String(s || "").split("@")[1] || "";
const playable = s => LIC().play[licCode(s)] === true;
const licName = s => (LIC().names[licCode(s)] || licCode(s).toUpperCase()) + (licVer(s) ? " " + licVer(s) : "");

// ---------- how each source plays: audio is a file or stream for the phone's player; the rest open where they are
const ADAPT = {
  xc: (id, x) => ({ audio: x.f ? "https://xeno-canto.org/sounds/uploaded/" + encPath(x.f) : `https://xeno-canto.org/${id}/download`, src: `https://xeno-canto.org/${id}`, site: "xeno-canto" }),
  inat: (id, x) => ({ audio: "https://static.inaturalist.org/sounds/" + x.f, site: "iNaturalist" }),
  wm: f => ({ audio: "https://commons.wikimedia.org/wiki/Special:FilePath/" + enc(f), src: "https://commons.wikimedia.org/wiki/File:" + enc(f.replace(/ /g, "_")), site: "Wikimedia Commons" }),
  ia: p => ({ audio: "https://archive.org/download/" + encPath(p), src: "https://archive.org/details/" + enc(p.split("/")[0]), site: "Internet Archive" }),
  url: u => ({ audio: u, site: host(u) }),
  radio: (id, x) => ({ audio: x.u, live: true, site: "Radio Browser" }),
  sp: (id, x) => ({ audio: "https://p.scdn.co/mp3-preview/" + x.p, src: "https://open.spotify.com/track/" + id, site: "Spotify" }),
  yt: v => { const [id, span] = v.split("@"), s = parseInt((span || "").split("-")[0], 10) || 0; return { src: "https://www.youtube.com/watch?v=" + id + (s ? "&t=" + s : ""), site: "YouTube" }; },
  ml: a => ({ src: `https://macaulaylibrary.org/asset/${enc(a)}`, site: "Macaulay Library" }),
  bc: () => ({ site: "Bandcamp" }),
  sc: u => ({ src: u, site: "SoundCloud" }),
};
function how(it) {
  if (it._h !== undefined) return it._h;
  const at = it.play.indexOf(":"), kind = it.play.slice(0, at), a = ADAPT[kind];
  if (!a) return it._h = null;
  const o = a(it.play.slice(at + 1), it.x); o.kind = kind; o.src = it.credit || o.src || o.audio;
  if ((kind === "radio" || kind === "url") && it.credit) o.site = host(it.credit);
  return it._h = o;
}
const canPlay = it => playable(it.license) && !!(how(it) && how(it).audio);
let regions = null;
function where(it) {
  if (it.x.where) return it.x.where;
  if (!it.x.cc) return "";
  try { regions = regions || new Intl.DisplayNames(["en"], { type: "region" }); return regions.of(it.x.cc) || ""; } catch { return it.x.cc; }
}
const credit = it => it.x.credit || (it.play.startsWith("inat:") ? "(c) " + it.by : it.by || "");

// ---------- loading from the website, each file once
const loaded = new Map();
const script = src => {
  if (!loaded.has(src)) loaded.set(src, new Promise((ok, no) => {
    const s = el("script", { src: SITE + src + "?v=" + V }); s.onload = () => ok(); s.onerror = () => { s.remove(); loaded.delete(src); no(new Error(src)); }; document.head.append(s);
  }));
  return loaded.get(src);
};
const R = {}, wait = {};
function realmData(k) {
  if (R[k]) return Promise.resolve(R[k]);
  return wait[k] || (wait[k] = Promise.all([script("data/realms/licenses.js"), script(`data/realms/${k}/nodes.js`)]).then(() => {
    const d = (window.EN_REALM_DATA || {})[k] || { nodes: [] };
    const nodes = d.nodes.map(([id, name, parent, , , color, items, chunk, note, alt]) => ({ id, name, parent, color, items, chunk, note: note || "", alt: alt || "", realm: k, text: fold(name + " " + (alt || "")) }));
    const byId = new Map(nodes.map(n => [n.id, n])), kids = new Map();
    for (const n of nodes) if (n.parent) (kids.get(n.parent) || kids.set(n.parent, []).get(n.parent)).push(n);
    for (const n of nodes) { const p = byId.get(n.parent); n.up = p || null; if (!n.color && p) n.color = p.color; } // parents come first
    for (const n of nodes) n.total = n.items;
    for (const n of [...nodes].reverse()) if (n.up) n.up.total += n.total;
    delete window.EN_REALM_DATA[k]; // kept here instead, once
    return R[k] = { nodes, byId, kids, root: nodes[0] };
  }).finally(() => { delete wait[k]; }));
}
function itemsOf(n) { // one load at a time per group, so everyone asking gets the same sounds
  if (n.list) return Promise.resolve(n.list);
  if (!n.items || n.chunk < 0) return Promise.resolve(n.list = []);
  return n.loading || (n.loading = script(`data/realms/${n.realm}/items/${n.chunk}.js`).then(() => {
    const rows = ((window.EN_REALM_ITEMS || {})[`${n.realm}/${n.chunk}`] || {})[n.id] || [];
    return n.list = rows.map(([play, title, by, license, cr, kind, extra]) => ({ play, title, by, license, credit: cr, kind, x: extra || {}, node: n }));
  }).finally(() => { n.loading = null; }));
}
const kidsOf = n => (R[n.realm].kids.get(n.id) || []).filter(k => k.total);
const isFlat = n => REALMS[n.realm].lists && n !== R[n.realm].root && kidsOf(n).length && kidsOf(n).every(k => k.items && !kidsOf(k).length);
const groupList = async n => (await Promise.all(kidsOf(n).map(itemsOf))).flat(); // a kind of sound or station, every place's in the build's order

// =====================================================================
// THE SCREEN
// =====================================================================
let realm = "animals";
const paths = {}; // realm: the nodes open, from the top
let q = "", shown = 0;
const path = () => paths[realm] || (paths[realm] = []);
const here = () => path()[path().length - 1] || R[realm].root;

function render(keepScroll) {
  const box = $("sBody"), r = REALMS[realm], y = box.scrollTop;
  const d = R[realm];
  if (!d) {
    $("sCount").textContent = "";
    box.replaceChildren(el("p", { className: "empty", textContent: "Loading " + r.name + "…" }));
    const k = realm;
    realmData(k).then(() => { if (realm === k) render(); }, () => {
      if (realm !== k) return;
      box.replaceChildren(el("p", { className: "empty", textContent: "Can't reach the website for these sounds. Check the internet connection." }), btn("btn wide", "Try again", () => render(), "loop"));
    });
    return;
  }
  $("sCount").textContent = `${num(d.root.total)} to hear`;
  const t = ++shown;
  if (q.trim()) return hits(box, d);
  const n = here(), parts = [];
  if (n !== d.root) {
    const trail = []; for (let p = n.up; p && p !== d.root; p = p.up) trail.unshift(p.name);
    const back = el("button", { className: "iconBtn", ariaLabel: "Back" }, ic("back")); back.onclick = () => { path().pop(); render(); };
    parts.push(el("div", { className: "sHead" }, back, el("span", {},
      trail.length ? el("small", { textContent: trail.join(" › ") }) : null, el("b", { textContent: n.name }),
      n.alt && !/^(family|isolates)$/.test(n.alt) ? el("em", { textContent: n.alt }) : null,
      el("small", { textContent: n.total ? `${num(n.total)} to hear` + (n.items && n.items !== n.total ? `, ${num(n.items)} here` : "") : "" })),
      playAll(n), starOf(nodeKey(n), n.name, () => ({ k: nodeKey(n), r: n.realm, node: n.id, title: n.name }))));
  } else parts.push(el("p", { className: "quiet sIntro", textContent: r.what }));
  const kids = kidsOf(n), flat = isFlat(n);
  if (kids.length && !flat) {
    const sorted = REALMS[realm].lists && n === d.root ? kids : kids.slice().sort((a, b) => b.total - a.total);
    parts.push(el("ul", { className: "list sList" }, ...sorted.map(nodeRow)));
  }
  if (flat || n.items) {
    const w = el("p", { className: "quiet", textContent: "Loading…" }); parts.push(w);
    (flat ? groupList(n) : itemsOf(n)).then(l => {
      if (t !== shown) return;
      const ul = itemList(l); w.replaceWith(ul);
      if (l.some(it => !canPlay(it))) ul.after(el("p", { className: "quiet sNote", textContent: "Rows with a globe can't be played here, because of their license or their source: they open where they came from." }));
      paint();
      if (keepScroll) box.scrollTop = y;
    }, () => { if (t === shown) w.textContent = "Can't reach the website for these sounds. Check the internet connection."; });
  }
  if (n.realm === "animals" && n.id[0] === "s") parts.push(animal(n)); // what it is, under its sounds
  if (n.realm === "instruments" && n.items) parts.push(instrument(n));
  if (n === d.root) parts.push(el("p", { className: "quiet sNote", textContent: "From " + r.from + "." }));
  box.replaceChildren(...parts);
  box.scrollTop = keepScroll ? y : 0;
}
const playAll = n => { const b = el("button", { className: "tog", ariaLabel: "Play " + n.name }, ic("play")); b.onclick = () => playNode(n.realm, n.id); return b; };
function nodeRow(n) {
  const sub = n.alt && !/^(family|isolates)$/.test(n.alt) ? n.alt : n.note && n.note !== n.up?.name && n.note !== "family" ? n.note : "";
  const main = el("button", { className: "main" }, el("i", { className: "dot" }), el("span", {}, el("b", { textContent: n.name }), sub ? el("small", { textContent: sub }) : null));
  main.firstChild.style.background = n.color || REALMS[n.realm].color; main.onclick = () => open(n);
  return el("li", {}, main, el("span", { className: "n", textContent: num(n.total) }));
}
function hits(box, d) {
  const t = fold(q.trim()), starts = [], has = [];
  for (const n of d.nodes) { if (!n.total || n === d.root) continue; const i = n.text.indexOf(t); if (i === 0 || n.text.includes(" " + t)) starts.push(n); else if (i > 0) has.push(n); if (starts.length >= 80) break; }
  const l = [...starts, ...has].slice(0, 80);
  box.replaceChildren(btn("link", `“${q.trim()}” in ${REALMS[realm].name}. Show everything again`, () => { q = ""; render(); }), l.length ? el("ul", { className: "list sList" }, ...l.map(n => {
    const li = nodeRow(n), small = li.querySelector("small"), up = n.up && n.up !== d.root ? n.up.name : "";
    if (up) { if (small) small.textContent += " · " + up; else li.querySelector(".main span").append(el("small", { textContent: up })); }
    return li;
  })) : el("p", { className: "empty", textContent: "Nothing here by that name." }));
  box.scrollTop = 0;
}
function open(n) {
  K.sounds(n.realm);
  const d = R[n.realm], p = []; for (let x = n; x && x !== d.root; x = x.up) p.unshift(x);
  realm = n.realm; paths[realm] = p; q = ""; render();
}
const LIMIT = 300;
function itemList(l) {
  const ul = el("ul", { className: "list sList" }), add = from => { for (const it of l.slice(from, from + LIMIT)) ul.append(itemRow(it, l)); };
  add(0);
  if (l.length <= LIMIT) return ul;
  let at = LIMIT; const more = btn("btn wide", `Show ${num(l.length - at)} more`, () => { add(at); at += LIMIT; paint(); if (at >= l.length) more.remove(); else more.lastChild.textContent = `Show ${num(l.length - at)} more`; });
  return el("div", {}, ul, more);
}
function itemRow(it, l) {
  const h = how(it) || {}, ok = canPlay(it), lists = REALMS[it.node.realm].lists;
  const meta = [it.x.q ? "Quality " + it.x.q : "", ...(lists ? [where(it), it.by] : [it.by, where(it)]), KINDS[it.kind] || "", licCode(it.license) === "embed" ? "" : licName(it.license), h.site].filter(Boolean).join(" · ");
  const main = el("button", { className: "main" }, el("i", { className: "pi" }, ic(ok ? "play" : "globe")), el("span", {}, el("b", { textContent: it.title }), el("small", { textContent: meta })));
  main.onclick = () => { if (cur === it && on) toggle(); else playItem(it, l); };
  const li = el("li", { className: "it" }, main, starOf(favKey(it), "“" + it.title + "”", () => ({ k: favKey(it), r: it.node.realm, node: it.node.id, play: it.play, title: it.title, by: it.by }))); li._it = it; if (ok) li._hold = () => ({ title: it.title, sub: it.by || it.node.name, icon: it.node.realm, play: () => playItem(it, l), queue: true });
  return li;
}
function paint() { // which row is playing, without building the list again
  const p = playingNow();
  for (const li of $("sBody").querySelectorAll("li.it")) {
    const it = li._it, me = on && it === cur;
    li.classList.toggle("on", me); setIc(li.querySelector(".pi"), !canPlay(it) ? "globe" : me && p ? "pause" : "play");
    const m = li.querySelector(".sMore");
    if (me && !m) { const h = how(it) || {}; li.append(el("div", { className: "sMore" }, credit(it) && credit(it) !== it.by ? credit(it) + " · " : "", h.src ? link(h.src, (h.live ? "The station" : h.site || "Source") + " ↗") : "", it.x.note ? el("div", { textContent: it.x.note }) : null)); }
    else if (!me && m) m.remove();
  }
}

// ---------- an animal: iNaturalist's photo and short description (Creative Commons photos only, credited)
const ABOUT = new Map();
async function getJSON(u) { const r = await fetch(u, { credentials: "omit" }); if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }
async function aboutData(n) {
  const sci = n.alt || n.name;
  const s = await getJSON("https://api.inaturalist.org/v1/taxa?" + new URLSearchParams({ q: sci, rank: "species,subspecies", per_page: "5" }));
  const t = (s.results || []).find(r => fold(r.name) === fold(sci)) || (s.results || [])[0];
  if (!t) return {};
  const full = ((await getJSON("https://api.inaturalist.org/v1/taxa/" + t.id)).results || [])[0] || t;
  const ph = [full.default_photo, ...(full.taxon_photos || []).map(x => x.photo)].filter(p => p && p.license_code && p.medium_url)[0];
  return { id: t.id, photo: ph ? { url: ph.medium_url, by: ph.attribution } : null, text: plain(full.wikipedia_summary).replace(/\s*\(\s*\)/g, ""), wiki: full.wikipedia_url || "" };
}
function animal(n) {
  const box = el("div", { className: "sAbout" });
  if (!ABOUT.has(n.id)) ABOUT.set(n.id, aboutData(n).catch(() => null));
  ABOUT.get(n.id).then(a => {
    if (!a) return;
    if (a.photo) box.append(el("figure", {}, el("img", { src: a.photo.url, alt: n.name, onerror: e => e.target.closest("figure").remove() }), el("figcaption", {}, a.photo.by + " · ", link(`https://www.inaturalist.org/taxa/${a.id}`, "iNaturalist ↗"))));
    if (a.text) box.append(el("p", {}, a.text.length > 320 ? a.text.slice(0, 320).replace(/\s+\S*$/, "") + "… " : a.text + " ", a.wiki ? link(a.wiki, "Wikipedia ↗") : null));
  });
  return box;
}
// ---------- an instrument: the photo, where it comes from, when it was first made, its family, about it and its history
function instrument(n) {
  const box = el("div", { className: "sAbout" }), paras = t => t.split("\n").filter(Boolean).map(p => el("p", { textContent: p }));
  itemsOf(n).then(() => {
    const a = ((window.EN_REALM_ITEMS || {})[`${n.realm}/${n.chunk}`] || {})["@" + n.id];
    if (!a) return;
    if (a.img) box.append(el("figure", {}, el("img", { src: a.img.u, alt: n.name, onerror: e => e.target.closest("figure").remove() }),
      el("figcaption", {}, `Photo: ${a.img.by} · ${licName(a.img.lic)} · `, link("https://commons.wikimedia.org/wiki/File:" + enc(a.img.f.replace(/ /g, "_")), "Commons ↗"))));
    const facts = [];
    if (a.from) facts.push(["Comes from", a.from.join(", ") + (a.how === "text" ? " (as its Wikipedia article says)" : "")]);
    if (a.when) facts.push(["First made", a.when]);
    facts.push(["Family", a.grp && a.grp !== a.fam ? `${a.fam}: ${a.grp[0].toLowerCase() + a.grp.slice(1)}` : a.fam], ["Hornbostel–Sachs", a.hs]);
    box.append(el("dl", {}, ...facts.filter(f => f[1]).flatMap(([k, v]) => [el("dt", { textContent: k }), el("dd", { textContent: v })])));
    if (a.text) box.append(el("details", {}, el("summary", { textContent: "About it" }), ...paras(a.text)));
    else if (a.desc) box.append(el("p", { textContent: a.desc[0].toUpperCase() + a.desc.slice(1) + "." }));
    if (a.hist) box.append(el("details", {}, el("summary", { textContent: "History" }), ...paras(a.hist)));
    box.append(el("p", { className: "quiet" }, ...(a.wiki ? ["Words from ", link("https://en.wikipedia.org/wiki/" + enc(a.wiki.replace(/ /g, "_")), "Wikipedia ↗"), " (CC BY-SA 4.0). "] : []), "Facts from ", link("https://www.wikidata.org/wiki/" + a.q, "Wikidata ↗"), "."));
  }, () => {});
  return box;
}

// =====================================================================
// PLAYING: the phone's player (or an <audio> in a computer's browser). Next in the list is handed to the player
// straight away, so it goes on by itself with the screen off; at the end of a list, a neighbour plays if Keep playing is on
// =====================================================================
const audio = NATIVE ? null : new Audio();
let on = false, cur = null, list = [], queued = null, misses = 0, turn = 0;
const playingNow = () => on && (NATIVE ? NATIVE.isPlaying() : !audio.paused);
if (audio) { audio.onended = () => ev("ended"); audio.onerror = () => { if (audio.src) ev("error"); }; audio.onplaying = () => ev("playing"); audio.onpause = () => ev("state"); }
const favOf = it => ({ k: favKey(it), r: it.node.realm, node: it.node.id, play: it.play, title: it.title, by: it.by });
const toPlayer = it => [how(it).audio, it.title || "", it.by || "", it.node.name];
function playItem(it, l) {
  const h = how(it);
  if (!canPlay(it)) { if (h && h.src) { if (h.kind === "yt") toast("Opens on YouTube"); openOut(h.src); } else toast("This one can't be played here."); return; }
  turn++; K.quietMusic(); on = true; cur = it; list = l || [it]; queued = null; K.heardSound(favOf(it)); K.store.set("en-last-sound", favOf(it));
  if (NATIVE) { NATIVE.queue(null, "", "", ""); NATIVE.play(...toPlayer(it)); queueNext(); }
  else { audio.src = h.audio; audio.play().catch(() => {}); }
  paint(); K.renderNow();
}
function nextIn(it, live) { // the next one in the list that can play here
  const i = list.indexOf(it);
  for (let k = i + 1; k < list.length; k++) { const o = list[k]; if (canPlay(o) && (live || !how(o).live)) return o; }
  return null;
}
function queueNext() {
  if (!NATIVE) return;
  queued = how(cur).live || K.queue.any() || !K.keep() ? null : nextIn(cur); // what you queued comes first, chosen when this ends
  if (queued) NATIVE.queue(...toPlayer(queued)); else NATIVE.queue(null, "", "", "");
}
async function neighbour() { // Keep playing, at the end of a list: a sound from somewhere nearby
  const n = cur.node, up = n.up, t = turn;
  const sibs = up ? kidsOf(up).filter(k => k !== n && k.items) : [];
  for (let tries = 0; tries < 4 && sibs.length; tries++) {
    const k = sibs.splice(Math.floor(Math.random() * sibs.length), 1)[0], l = (await itemsOf(k).catch(() => [])).filter(canPlay);
    if (t !== turn || !on) return;
    if (l.length) { toast(`On to ${k.name}`); return playItem(l[Math.floor(Math.random() * l.length)], l); }
  }
}
function goOn() {
  if (K.queue.any()) return K.queue.run();
  if (!K.keep()) { if (NATIVE) NATIVE.pause(); paint(); return K.renderNow(); }
  const nx = nextIn(cur, how(cur).live);
  if (nx) return playItem(nx, list);
  if (!how(cur).live) return neighbour();
  paint(); K.renderNow();
}
function ev(e) {
  if (e === "advanced") { if (queued) cur = queued; misses = 0; queueNext(); K.heardSound(favOf(cur)); K.store.set("en-last-sound", favOf(cur)); }
  else if (e === "ended") return goOn();
  else if (e === "error") {
    if (how(cur).live) { toast("That station isn't answering right now."); }
    else if (++misses < 6) { toast(K.keep() || K.queue.any() ? "That one won't play. On to the next." : "That one won't play."); const t = turn; setTimeout(() => { if (t === turn && on) goOn(); }, 700); }
    else { misses = 0; toast("Can't reach the sounds. Check the internet connection."); }
  }
  else if (e === "stuck") toast("Can't reach the sounds. Check the internet connection.");
  else if (e === "next") return next();
  else if (e === "prev") return prev();
  else if (e === "playing") misses = 0;
  paint(); K.renderNow();
}
function toggle() {
  if (!on) return;
  if (NATIVE) NATIVE.toggle(); else if (audio.paused) audio.play().catch(() => {}); else audio.pause();
  setTimeout(() => { paint(); K.renderNow(); }, 150);
}
function next() { if (!on) return; if (K.queue.any()) return K.queue.run(); const nx = nextIn(cur, true); if (nx) return playItem(nx, list); if (!how(cur).live) neighbour(); }
function prev() {
  if (!on) return;
  const i = list.indexOf(cur);
  for (let k = i - 1; k >= 0; k--) if (canPlay(list[k])) return playItem(list[k], list);
  if (NATIVE) NATIVE.seek(0); else audio.currentTime = 0;
}
function quit() { // the songs take over
  if (!on) return;
  on = false; turn++; queued = null;
  if (NATIVE) { NATIVE.queue(null, "", "", ""); NATIVE.stop(); } else audio.pause();
  paint();
}
const secs = () => { const d = NATIVE ? NATIVE.duration() / 1000 : audio.duration; return on && d > 0 && isFinite(d) && !how(cur).live ? d : 0; };
const at = () => on ? NATIVE ? NATIVE.position() / 1000 : audio.currentTime : 0;
const seek = s => { if (NATIVE) NATIVE.seek(Math.round(s * 1000)); else audio.currentTime = s; };
// what the Now screen and the small player show while a sound is on
function now() {
  if (!on || !cur) return null;
  const n = cur.node, h = how(cur) || {}, nx = nextIn(cur, !!h.live);
  return { key: favKey(cur), title: cur.title || n.name, by: cur.by || where(cur), group: n.name, realm: n.realm, color: n.color || REALMS[n.realm].color, where: [REALMS[n.realm].name, where(cur), KINDS[cur.kind] || (h.live ? "Live" : "")].filter(Boolean).join(" · "),
    playing: playingNow(), live: !!h.live, kept: isKept(favKey(cur)), next: nx ? nx.title : "", src: h.src || "", site: h.site || "Its source" };
}
const heart = () => { if (cur) { keep(favKey(cur), () => favOf(cur)); restar(); } };
async function join(title) { // the page was made new while the phone's player went on with a sound: take it up. false when it isn't one of ours
  const f = K.store.get("en-last-sound"); if (!f || !REALMS[f.r]) return false;
  const t = turn, d = await realmData(f.r).catch(() => null), n = d && d.byId.get(f.node), l = n ? await itemsOf(n).catch(() => []) : [];
  const from = l.findIndex(x => x.play === f.play), it = from < 0 ? null : [l[from], ...l.slice(from + 1)].find(x => (x.title || "") === title); // that one, or one that followed it
  if (!it || on || t !== turn || !(NATIVE.isPlaying() || NATIVE.holds && NATIVE.holds()) || NATIVE.nowTitle() !== title) return false;
  on = true; cur = it; list = l; queueNext(); paint(); K.renderNow(); return true;
}
function reveal() { // from the small player: the list the sound is in
  if (!cur) return;
  const n = cur.node, up = n.up;
  open(REALMS[n.realm].lists && up && isFlat(up) && list.length > 1 && list.every(o => o.node.up === up) ? up : n);
  requestAnimationFrame(() => { const li = [...$("sBody").querySelectorAll("li.on")][0]; if (li) li.scrollIntoView({ block: "center" }); });
}
function back() { // Android's back button on this screen
  if (q) { q = ""; render(); return true; }
  if (R[realm] && path().length) { path().pop(); render(); return true; }
  return false;
}
async function dice() { // a sound at random, from the world on the screen
  const k = realm, d = R[k] || await realmData(k).catch(() => null);
  if (!d) return toast("Can't reach the website for these sounds.");
  const pool = d.nodes.filter(n => n.items);
  for (let tries = 0; tries < 6; tries++) {
    const n = pool[Math.floor(Math.random() * pool.length)], l = (await itemsOf(n).catch(() => [])).filter(canPlay);
    if (realm !== k) return;
    if (l.length) { open(n); return playItem(l[Math.floor(Math.random() * l.length)], n.list); }
  }
  toast("Nothing played. Try again.");
}

$("sDice").onclick = dice;
function set(k) { if (REALMS[k] && k !== realm) { realm = k; q = ""; } }
function search(k, t) { set(k); q = t; render(); }
async function playNode(k, id) { // a group from a search or a page: one of its own sounds first, then any of those under it
  const d = await realmData(k).catch(() => null), n = d && d.byId.get(id); if (!n) return toast("Can't reach the website for these sounds.");
  const under = x => [x, ...(d.kids.get(x.id) || []).flatMap(under)], all = under(n).filter(x => x.items), rest = all.filter(x => x !== n).sort(() => Math.random() - .5);
  for (const x of (n.items ? [n, ...rest] : rest).slice(0, 12)) { const l = await itemsOf(x).catch(() => []), it = l.find(canPlay); if (it) return playItem(it, l); }
  toast(`Nothing of ${n.name} plays here yet.`);
}
async function playFav(f) { // a kept recording, without opening its page
  const d = await realmData(f.r).catch(() => null), n = d && d.byId.get(f.node); if (!n) return toast(d ? "That one isn't in Sounds any more." : "Can't reach the website for these sounds.");
  const l = await itemsOf(n).catch(() => []), it = l.find(x => x.play === f.play); if (it) playItem(it, l); else toast("That recording isn't in Sounds any more.");
}

async function openFav(f) { // from the Library, a search or a page: the group, and the sound if it was one
  if (!REALMS[f.r]) return;
  q = ""; K.sounds(f.r); set(f.r); render();
  const d = await realmData(f.r).catch(() => null); if (!d) return;
  const n = d.byId.get(f.node); if (!n) return toast("That one isn't in Sounds any more.");
  open(n);
  if (!f.play) return;
  const l = await itemsOf(n), it = l.find(x => x.play === f.play);
  if (!it) return toast("That recording isn't in Sounds any more.");
  if (canPlay(it)) playItem(it, l); else toast("This one opens where it came from: press it in the list.");
  for (let n = 0; n < 30; n++) { // the list draws once its sounds are in: then mark the one playing and show it
    const li = [...$("sBody").querySelectorAll("li.it")].find(x => x._it === it);
    if (li) { paint(); li.scrollIntoView({ block: "center" }); return; }
    await new Promise(r => setTimeout(r, 100));
  }
}
window.Sounds = { join, on: () => on, now, ev, quit, back, reveal, render, set, search, toggle, next, prev, heart, openFav, playFav, playNode, dur: secs, pos: at, seek, requeue: () => { if (on) queueNext(); }, keepOf: k => REALMS[k] };
})();
