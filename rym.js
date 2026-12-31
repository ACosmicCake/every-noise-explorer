"use strict";
/* RYM mode: RateYourMusic's charts and genre pages as the Wayback Machine archived them. Never live RYM.
   The data pack (data/rym.js) is built by work/rym-pilot and published with RateYourMusic's permission; a copy without
   it hides the mode.
   One file for both builds, laid out like the other modes of each:
   - website: the choices in the Filters panel on the left, the genres as a list in the middle, the genre's albums in
     the panel on the right (#detail), and the page's own search box searches the genres;
   - phone app: the genres as a list in Explore, searched with its search box, sorted and narrowed with its Order and
     Filters sheets (app.js), and a genre's albums on a page like a genre's page.
   Favorites: a star on a genre and on each album, kept in localStorage "en-rym-favs" (and the sync gist, sync.js), shown
   on the one Favorites page of each build (app.js).
   Fetched from RYM: a genre the archive left without albums or a description gets a "Fetch from RYM" button. RYM shows
   automated visits a check (Cloudflare), so the person always opens the page and passes it: the phone app opens the
   genre's page on screen and reads it once the genre shows; the website opens it in a tab, where the "Send to Every
   Noise" bookmark (made in RYM mode's Filters) sends the page back to this tab, or copies it for "Paste from RYM".
   What it reads is kept in localStorage "en-rym-added" (and the sync gist), labelled "From RYM" with the date.
   scripts/merge_rym_added.py puts a downloaded copy into data/rym.js for everyone.
   API: window.RYMMode (open, close, search, setTier, setSort, tiers, sorts, dig, escape, select, want). */
(() => {
  const $ = id => document.getElementById(id);
  const PHONE = !!$("v-explore");
  const IN_APP = !!window.Android; // the Android app: Spotify's album player doesn't fit its screen, so albums open in Spotify
  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === "class") n.className = v;
      else if (k === "text") n.textContent = v;
      else if (k.startsWith("on") && typeof v === "function") n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids) if (kid != null && kid !== false) n.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    return n;
  };
  const ic = name => {
    const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), u = document.createElementNS("http://www.w3.org/2000/svg", "use");
    s.setAttribute("class", "ic"); s.setAttribute("aria-hidden", "true"); u.setAttribute("href", "#i-" + name); s.append(u); return s;
  };
  const ext = (href, text, cls) => el("a", { class: ((cls || "") + " rymExt").trim(), href, target: "_blank", rel: "noopener" }, text);
  const NUM = new Intl.NumberFormat("en-US"), MONTH = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric" }), dates = new Map();
  const fmt = n => (n == null || n === "" ? "" : NUM.format(Number(n)));
  const fmtDate = s => { // made once per month: toLocaleDateString builds a formatter on every call, which was slow
    const m = /^(\d{4})-?(\d{2})/.exec(s || "");
    if (!m) return s || "";
    const k = m[1] + m[2];
    if (!dates.has(k)) dates.set(k, MONTH.format(new Date(+m[1], +m[2] - 1, 1)));
    return dates.get(k);
  };
  const plural = (n, w) => fmt(n) + " " + w + (n === 1 ? "" : "s");

  const TIERS = [["all", "Every genre"], ["chart", "RYM charts"], ["page", "Genre pages"], ["seed", "Featured album"], ["curated", "Curated"], ["added", "Added albums"], ["playable", "Plays here"], ["fetched", "Fetched from RYM"], ["none", "Empty"]];
  const TIER_SAY = { chart: "The genre's top albums chart, ranked and rated", page: "Albums shown on the genre's own page, unranked", seed: "One album RYM featured for the genre", curated: "An album picked by hand where the archive had none", added: "Thin or empty in the archive, so albums were added from Wikidata or Every Noise, each labelled", playable: "At least one album plays in this app", fetched: "Filled in from RYM's live page with Fetch from RYM", none: "Nothing archived for the genre" };
  const SORTS = [["tier", "Charts first"], ["az", "A to Z"], ["count", "Most albums"], ["play", "Most that play here"], ["date", "Newest capture"]];
  const state = { pack: null, loading: null, genre: null, q: "", tier: "all", sort: "tier", open: false, player: null, last: null, now: null, flash: "", tab: "albums", page: { face: null }, built: false, list: [] };
  let searchTimer = 0;

  // ---------- favorites: genres and albums, { k, slug, name, album?, artist?, year?, art? }
  const FAV = "en-rym-favs";
  const fold = s => String(s || "").toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/\s+/g, " ").trim();
  const favLoad = () => {
    let v; try { v = JSON.parse(localStorage.getItem(FAV)); } catch {} if (!Array.isArray(v)) return [];
    let mended = false; // hearts from when some albums had RYM's rating and dates in the artist's name, or no name
    for (const f of v) if (f && f.album != null) { const a = String(f.artist || "").replace(/ \d\.\d\d(?: [\d.,]+k?){2,} .*$/, "") || "Various Artists"; if (a !== f.artist) { f.artist = a; f.k = keyA(f, f); mended = true; } }
    if (mended) try { localStorage.setItem(FAV, JSON.stringify(v)); } catch {}
    return v;
  };
  const keyG = g => "g|" + g.slug, keyA = (g, a) => "a|" + g.slug + "|" + fold(a.artist) + "|" + fold(a.album);
  let favs = favLoad();
  const tail = k => k[0] === "a" ? "a|" + k.split("|").slice(2).join("|") : k; // one heart an album, whichever genre's chart it was kept from
  const isFav = k => favs.some(f => tail(f.k) === tail(k));
  // albums Find on Spotify matched, so they play from Spotify next time too: "artist|album" -> { id, playable }
  const FOUND = "en-rym-found";
  const found = (() => { try { const v = JSON.parse(localStorage.getItem(FOUND)); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; } catch { return {}; } })();
  const foundKey = a => fold(a.artist) + "|" + fold(a.album);
  function remember(a, hit) {
    found[foundKey(a)] = { id: hit.id, playable: hit.playable !== false };
    const keys = Object.keys(found); if (keys.length > 3000) for (const k of keys.slice(0, keys.length - 3000)) delete found[k];
    try { localStorage.setItem(FOUND, JSON.stringify(found)); } catch {}
  }
  function toggleFav(k, make) {
    const on = !isFav(k);
    if (on) favs.unshift(make()); else favs = favs.filter(f => tail(f.k) !== tail(k));
    try { localStorage.setItem(FAV, JSON.stringify(favs)); } catch {}
    if (window.GistSync) window.GistSync.changed();
    dispatchEvent(new CustomEvent("en-favs", { detail: { from: "rym" } }));
    refreshStars(); if (state.player || state.last) announce(); // the album's star in the list and the bar's heart agree
    return on;
  }
  const twin = g => window.EN_GENRES ? window.EN_GENRES.same(g) : null; // Every Noise's, when it is the same genre
  const favG = g => twin(g) ? window.EN_GENRES.heart(twin(g)) : toggleFav(keyG(g), () => ({ k: keyG(g), slug: g.slug, name: g.name }));
  const favA = (g, a) => toggleFav(keyA(g, a), () => ({ k: keyA(g, a), slug: g.slug, name: g.name, album: a.album || "", artist: a.artist || "", year: a.year || "", art: a.art || "" }));
  function starBtn(k, label, cls, fn, kept) { // the star: pressed when kept
    const b = el("button", { class: cls, type: "button" }, ic("heart"));
    const sync = () => { const on = kept ? kept() : isFav(k); b.setAttribute("aria-pressed", String(on)); b.setAttribute("aria-label", on ? label + ": in your Library" : "Add " + label + " to your Library"); b.title = on ? "In your Library. Press to take it out" : "Add to your Library"; };
    b.addEventListener("click", e => { e.stopPropagation(); fn(); sync(); });
    b._sync = sync; sync();
    return b;
  }
  const refreshStars = () => { for (const b of document.querySelectorAll(".rymFav")) if (b._sync) b._sync(); };
  addEventListener("en-favs", e => { if (e.detail && e.detail.from === "rym") return; favs = favLoad(); refreshStars(); if (state.player || state.last) announce(); });
  addEventListener("en-synced", () => { favs = favLoad(); refreshStars(); });

  // ---------- the pack
  // An index of the genres (data/rym-index.js), and a genre's albums and history from data/rym/ when its page opens or it
  // plays (full); the phone app has the same files in its own storage.
  const SPLIT = true, SPLIT_V = "1"; // SPLIT_V: change it when scripts/build_rym.js writes the files another way
  const ver = () => location.protocol === "file:" ? "" : "?v=" + encodeURIComponent(window.RYM_DATE || "1") + (SPLIT ? "." + SPLIT_V : "");
  const script = src => new Promise((ok, no) => { const s = document.createElement("script"); s.src = src + ver(); s.async = true; s.onload = () => ok(); s.onerror = () => { s.remove(); no(new Error(src)); }; document.head.append(s); });
  const tidy = g => { for (const a of g.albums) if (a.artist) a.artist = a.artist.replace(/\s*[&/,+]\s*$/, ""); }; // "Fela Kuti &": the archive's markup lost the second act
  const files = new Map();
  function full(g) { // -> a promise of the genre with its albums
    if (!g._lazy) return Promise.resolve(g);
    if (!files.has(g.in)) files.set(g.in, script("data/rym/" + g.in + ".js").catch(e => { files.delete(g.in); throw e; }));
    return files.get(g.in).then(() => {
      if (!g._lazy) return g;
      Object.assign(g, window.RYM_ALBUMS[g.in][g.slug]); g._lazy = false; tidy(g); derive(g); rebuild(g);
      return g;
    });
  }
  const fullFail = () => { if (SL() && SL().toast) SL().toast("Couldn't load RYM's albums. Try again in a moment.", true); };
  function loadPack() {
    if (state.pack) return Promise.resolve(state.pack);
    if (state.loading) return state.loading;
    state.loading = script(SPLIT ? "data/rym-index.js" : "data/rym.js").then(() => {
      const pack = SPLIT ? window.RYM_INDEX : window.RYM_DATA;
      if (!pack || !Array.isArray(pack.genres)) throw new Error("No RYM pack");
      state.pack = pack;
      for (const g of pack.genres) {
        if (SPLIT) { g.albums = []; g._lazy = true; } else tidy(g);
        if (g.fetched) { g._fetched = g.fetched; g._fetchUrl = g.fetched_url || ""; } // merged into the pack by scripts/merge_rym_added.py
        derive(g);
      }
      for (const r of newLoad()) addNewGenre(r);
      for (const r of addedLoad()) fills.set(r.slug, r);
      const filled = pack.genres.filter(g => fills.has(g.slug) || !SPLIT && (g.about || g.chart_at));
      if (SPLIT) Promise.all(filled.map(full)).then(l => { if (l.length) refresh(); }, () => {}); else filled.forEach(rebuild);
      state.liveRead = liveLoad().then(recs => { // what earlier runs read from live RYM, kept in this browser's database
        if (!recs.length) return;
        // Before helper 1.8, a genre RYM didn't know by its address got RYM's overall chart saved as its own: the same
        // albums under many genres. Those charts are dropped, to be read again.
        const sig = r => r.chart && r.chart.albums && r.chart.albums.length >= 10 ? r.chart.albums.slice(0, 5).map(a => a.rym || a.album).join("|") : "";
        const seen = new Map();
        for (const r of recs) { const k = sig(r); if (k) seen.set(k, (seen.get(k) || 0) + 1); }
        for (const r of recs) if ((seen.get(sig(r)) || 0) >= 3) { delete r.chart; livePut(r); }
        for (const r of recs) { live.set(r.slug, r); const g = pack.genres.find(x => x.slug === r.slug); if (g) rebuild(g); }
        refresh();
      });
      return pack;
    }).catch(e => { state.loading = null; throw e; });
    return state.loading;
  }
  function derive(g) { // the fields worked out from a genre's albums
    for (const a of g.albums) if (!(a.spotify && a.spotify.id)) { const f = found[foundKey(a)]; if (f) Object.assign(a, { spotify: { id: f.id, type: "album" }, spotify_playable: f.playable }); }
    if (!g._lazy) Object.assign(g, { n: g.albums.length, play: g.albums.filter(canPlay).length, curated: g.albums.some(a => a.curated), added: g.albums.some(a => a.filled), only: g.albums.every(a => a.filled) }); // else as the index counted them
    g._curated = !!g.curated; g._added = !!g.added; g._play = g.play;
    g._kind = !g.n ? (g.tier === "new" ? "New on RYM" : "Empty") : g._fetched ? "From RYM" : g._curated ? "Curated" : g.only ? "Added" : g.tier === "chart" ? "Chart" : g.tier === "page" ? "Genre page" : g.tier === "seed" ? "Featured" : "Archived";
    g._find = ((g.name || "") + " " + (g.slug || "")).toLowerCase();
  }
  const ytOf = a => a.youtube && (a.youtube.id || a.youtube.list) ? a.youtube : null;
  const ytUrl = y => y.list ? "https://www.youtube.com/playlist?list=" + y.list : "https://www.youtube.com/watch?v=" + y.id;
  const canPlay = a => !!(a.spotify && a.spotify.id && a.spotify_playable !== false) || !!ytOf(a) || !!(a.deezer && a.deezer.id);
  const genreUrl = g => g.rym || "https://rateyourmusic.com/genre/" + g.slug + "/";
  // Every Noise's genre for a RYM genre: the one it was placed by hand next to, else the one of the same name
  const enGenre = g => (window.EN_GENRES && (window.EN_GENRES.of(g) || (g.near && window.EN_GENRES.byName(g.near)) || window.EN_GENRES.byName(g.name))) || null;

  function inTier(g, t) {
    if (t === "all") return true;
    if (t === "curated") return g._curated;
    if (t === "added") return g._added;
    if (t === "playable") return g._play > 0;
    if (t === "fetched") return !!g._fetched;
    if (t === "none") return !g.n;
    return g.tier === t && g.n > 0 && !g._curated;
  }
  function results() {
    const q = state.q.trim().toLowerCase(), words = q ? q.split(/\s+/) : [];
    const keep = state.only; // the phone's Weird, World and Underground: a test app.js hands over with setOnly
    const list = state.pack.genres.filter(g => inTier(g, state.tier) && (!keep || keep(g)) && words.every(w => g._find.includes(w) || (g.desc || "").toLowerCase().includes(w)));
    const byName = (a, b) => a.name.localeCompare(b.name);
    const rank = { chart: 0, page: 1, seed: 2, none: 3 };
    const by = {
      tier: (a, b) => (rank[a.tier] ?? 9) - (rank[b.tier] ?? 9) || byName(a, b),
      az: byName,
      count: (a, b) => b.n - a.n || byName(a, b),
      play: (a, b) => b._play - a._play || b.n - a.n || byName(a, b),
      date: (a, b) => String(b.capture || "").localeCompare(String(a.capture || "")) || byName(a, b),
    }[state.sort] || byName;
    return list.sort(by);
  }
  function tiers() { // [[key, name, how many, what it means]]
    if (!state.pack) return TIERS.map(([k, t]) => [k, t, 0, TIER_SAY[k] || ""]);
    return TIERS.map(([k, t]) => [k, t, state.pack.genres.filter(g => inTier(g, k)).length, TIER_SAY[k] || ""]);
  }

  // ---------- Fetch from RYM: one genre's live page, opened by the person, for a genre the archive left empty.
  // RYM puts automated visits through a check (Cloudflare) that a person has to pass, so nothing here gets past it by
  // itself: the phone app shows the page on screen and reads it once the genre shows (RymFetch.java), and the website
  // opens it in a tab, from where the "Send to Every Noise" bookmark sends the page here (or copies it, for "Paste from
  // RYM"). Kept on this device ("en-rym-added", a list of { slug, at, url, desc, albums }) and in the sync gist, and
  // merged over the archive's empty genre when the pack loads.
  const ADDED = "en-rym-added";
  // Kinds of a genre that RYM lists and the archive lacks, found by Check for updates: kept on this device and added to
  // the list as genres of their own (empty until their page is fetched)
  const NEWG = "en-rym-new", ADD_KINDS = true;
  const newLoad = () => { try { const v = JSON.parse(localStorage.getItem(NEWG)); return Array.isArray(v) ? v.filter(r => r && r.slug && r.name) : []; } catch { return []; } };
  function addNewGenre(r) { // -> the genre, added to the pack, or null if it is there already
    if (!state.pack || state.pack.genres.some(x => x.slug === r.slug)) return null;
    const g = { slug: r.slug, name: r.name, desc: r.desc || "", albums: [], tier: "new", found: r.at, parent: r.parent || "", rym: "https://rateyourmusic.com/genre/" + encodeURIComponent(r.slug) + "/" };
    state.pack.genres.push(g); derive(g); return g;
  }
  const addedLoad = () => { try { const v = JSON.parse(localStorage.getItem(ADDED)); return Array.isArray(v) ? v.filter(r => r && r.slug) : []; } catch { return []; } };
  let fetching = null;
  const needsFetch = g => !g.n || !g.desc;
  const inApp = () => !!(window.Android && typeof window.Android.rymFetch === "function");
  // A genre as shown: the pack's (g._orig), with an empty genre filled from what was fetched (fills, from Fetch from RYM;
  // live.page, from a run), the history and hierarchy of its live genre page, and its live chart merged into the albums.
  const fills = new Map(), live = new Map(); // slug -> fill record; slug -> { slug, page: {...}, chart: {...} }
  function applyAdded(g, r) { fills.set(r.slug, r); rebuild(g); }
  function rebuild(g) {
    if (g._lazy) return; // when its albums are read
    if (!g._orig && !fills.has(g.slug) && !live.has(g.slug) && !g.about && !g.chart_at) return; // as the archive has it
    if (!g._orig) g._orig = { desc: g.desc, albums: g.albums, about: g.about || "", parents: g.parents || null, children: g.children || null, chartAt: g.chart_at || "" };
    const o = g._orig, f = fills.get(g.slug), L = live.get(g.slug) || {}, p = L.page, c = L.chart;
    let albums = o.albums, desc = o.desc || "";
    g._fetched = g.fetched || ""; g._fetchUrl = g.fetched_url || "";
    if (f) {
      if (!albums.length && f.albums && f.albums.length) { albums = f.albums.map(a => ({ ...a })); g._fetched = f.at; }
      if (!desc && f.desc) { desc = f.desc; g._fetched = f.at; }
      g._fetchUrl = f.url || "";
    }
    if (p) {
      if (!albums.length && p.albums && p.albums.length) { albums = p.albums.map(a => ({ ...a, source: "fetched", fetched: p.at })); g._fetched = p.at; g._fetchUrl = p.url || ""; }
      if (!desc && p.desc) { desc = p.desc; g._fetched = g._fetched || p.at; }
    }
    if (p && p.update && p.albums && p.albums.length && albums.length) { // Check for updates: what RYM's page shows that the list lacks, at the end
      const have = new Set(); for (const a of albums) { if (relKey(a)) have.add(relKey(a)); have.add(nameKey(a)); }
      const more = p.albums.filter(a => !(relKey(a) && have.has(relKey(a))) && !have.has(nameKey(a))).map(a => ({ ...a, source: "fetched", fetched: p.at }));
      if (more.length) albums = [...albums, ...more];
    }
    g._about = p && p.about || o.about; g._parents = p ? p.parents : o.parents; g._children = p ? p.children : o.children; g._pageAt = p ? p.at : "";
    g._charted = c && c.albums && c.albums.length ? c.at : o.chartAt;
    if (c && c.albums && c.albums.length) albums = mergeChart(albums, c);
    g.desc = desc; g.albums = albums;
    for (const p of [state.player, state.last]) if (p && p.g === g && !albums.includes(p.a)) p.a = albums.find(a => keyA(g, a) === keyA(g, p.a)) || p.a; // the album playing, in the new list, so Next goes on from it
    derive(g);
  }
  const relKey = a => String(a.rym || "").replace(/^https?:\/\/(www\.)?/, "").replace(/\/+$/, "").toLowerCase();
  const nameKey = a => fold(a.artist) + "|" + fold(a.album);
  function mergeChart(base, c) { // the live chart first, in its order (an album the archive had keeps its links), then the rest
    const byRel = new Map(), byName = new Map(), used = new Set(), out = [];
    for (const a of base) { if (relKey(a)) byRel.set(relKey(a), a); byName.set(nameKey(a), a); }
    for (const x of c.albums) {
      const m = (relKey(x) && byRel.get(relKey(x))) || byName.get(nameKey(x));
      if (m && !used.has(m)) { used.add(m); out.push({ ...m, rank: x.rank, rating: x.rating ?? m.rating, ratings: x.ratings ?? m.ratings, year: m.year || x.year, type: m.type || x.type, spotify: m.spotify || x.spotify || null, youtube: m.youtube || x.youtube || null, updated: c.at }); }
      else out.push({ ...x, source: "chart-live", fetched: c.at });
    }
    for (const a of base) if (!used.has(a)) out.push(a.rank && a.source !== "fetched" ? { ...a, stale: true } : a);
    return out;
  }
  function refresh() { // after the albums of some genres changed
    if (state.mount) { renderList(); renderPanel(); }
    const g = state.genre && state.pack.genres.find(x => x.slug === state.genre); if (g) renderAlbums(g); if (pane) pane.draw();
  }
  // the browser's database for what runs read (too big for localStorage): "en-rym-live", one record per genre
  let dbP = null;
  function db() {
    if (!dbP) dbP = new Promise((ok, no) => {
      if (!window.indexedDB) return no(new Error("No IndexedDB"));
      const r = indexedDB.open("en-rym-live", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("genres", { keyPath: "slug" });
      r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
    });
    return dbP;
  }
  const liveLoad = () => db().then(d => new Promise(ok => { const q = d.transaction("genres").objectStore("genres").getAll(); q.onsuccess = () => ok(q.result || []); q.onerror = () => ok([]); }), () => []);
  const livePut = rec => db().then(d => new Promise(ok => { const t = d.transaction("genres", "readwrite"); t.objectStore("genres").put(rec); t.oncomplete = ok; t.onerror = ok; }), () => {});
  // the phone app: RYM's page on screen until the genre shows -> { html } or { error }. chart: the genre's chart instead
  // of its genre page (app 2.22 and on), at chartG, the chart's own address, when RYM doesn't know it by the genre's name
  const appChart = () => !!(window.Android && typeof window.Android.rymFetchChart === "function");
  function appPage(slug, chart, chartG) {
    return new Promise(ok => {
      let t = 0;
      const got = (s, d) => { if (s === slug) done(d); };
      const done = d => { clearTimeout(t); if (window.rymFetched === got) window.rymFetched = null; ok(d || { error: "No answer." }); };
      t = setTimeout(() => done({ error: "RYM's page didn't show the genre in time." }), 200000);
      window.rymFetched = got;
      try { if (chart) window.Android.rymFetchChart(slug, chartG || "", true); else window.Android.rymFetch(slug, true); } catch (e) { done({ error: "This version of the app can't fetch from RYM. Update it." }); }
    });
  }
  const clean = s => String(s || "").replace(/\s+/g, " ").trim();
  const abs = u => !u ? "" : u.startsWith("//") ? "https:" + u : u.startsWith("/") ? "https://rateyourmusic.com" + u : u;
  const credit = box => clean([...box.querySelectorAll("a.artist")].map(a => (a.querySelector(".ui_name_locale_original") || a).textContent).join(" ").replace(/\s+\//g, " /"));
  function parseGenrePage(html) { // RYM's genre page -> { desc, albums } or { blocked } or { missing }
    const doc = new DOMParser().parseFromString(html, "text/html");
    if (busy(doc)) return { busy: true, missing: true };
    if (/just a moment|attention required|access denied|verify you are human/i.test(doc.title) || doc.querySelector("#challenge-form, #challenge-running, .cf-turnstile, #cf-wrapper")) return { blocked: true };
    const short = doc.querySelector("#page_genre_description_short .rendered_text, #page_genre_description_short");
    const meta = (doc.querySelector('meta[name="description"]') || {}).content || "";
    let desc = short ? clean(short.textContent.replace(/Read more\s*$/, "")) : "";
    if (!desc && meta && !/online community of people who love music/i.test(meta)) desc = clean(meta);
    const albums = [];
    for (const li of doc.querySelectorAll('li[id^="page_section_charts_carousel_item_"]')) { // the genre's top albums
      const rel = li.querySelector(".page_section_charts_carousel_title a.release") || li.querySelector('a[href^="/release/"]');
      const title = li.querySelector(".page_section_charts_carousel_title");
      const img = li.querySelector("img");
      if (!rel) continue;
      albums.push({ rank: +(/(\d+)$/.exec(li.id) || [])[1] || albums.length + 1, artist: (title && credit(title)) || (/\/various-artists\//.test(rel.getAttribute("href")) ? "Various Artists" : ""),
        album: clean(rel.textContent), year: null, type: releaseType(rel.getAttribute("href")), art: abs(img && img.getAttribute("src")), rym: abs(rel.getAttribute("href")) });
    }
    if (!albums.length) for (const li of doc.querySelectorAll('li[id^="component_discography_item_"]')) { // else its releases
      const rel = li.querySelector("a.component_discography_item_link, a.release") || li.querySelector('a[href^="/release/"]');
      if (!rel) continue;
      const det = li.querySelector('[class*="component_discography_item_details"]'), spans = det ? [...det.querySelectorAll(":scope > span")].map(x => clean(x.textContent)).filter(Boolean) : [];
      const avg = li.querySelector('[class*="component_discography_item_details_average_num"]'), cnt = li.querySelector('[class*="component_discography_item_details_ratings"] .abbr');
      const img = li.querySelector("img");
      albums.push({ rank: null, artist: credit(li), album: clean((rel.querySelector(".ui_name_locale_original") || rel).textContent), year: +(spans.find(x => /^\d{4}$/.test(x)) || 0) || null,
        type: spans.find(x => !/^\d{4}$/.test(x)) || releaseType(rel.getAttribute("href")), rating: avg ? parseFloat(avg.textContent) || null : null, ratings: cnt ? countOf(cnt.textContent) : null, art: abs(img && img.getAttribute("src")), rym: abs(rel.getAttribute("href")) });
      if (albums.length >= 40) break;
    }
    const full = doc.querySelector("#page_genre_description_full .rendered_text, #page_genre_description_full");
    const about = full ? paras(full) : "";
    const { parents, children } = hierarchy(doc);
    if (!desc && !albums.length && !doc.querySelector(".page_genre_description, #page_genre_section_charts, #page_genre_section_hierarchy, [id^='component_discography']")) return { missing: true, busy: busy(doc) };
    return { desc, albums, about, parents, children };
  }
  const paras = node => { // text with its line breaks: paragraphs joined by blank lines
    const n = node.cloneNode(true);
    for (const b of n.querySelectorAll("br")) b.replaceWith("\n");
    for (const b of n.querySelectorAll("p, div, li")) b.append("\n");
    for (const b of n.querySelectorAll(".page_genre_description_full_btn, a[onclick]")) b.remove();
    return n.textContent.split(/\n\s*\n|\n/).map(clean).filter(Boolean).join("\n\n");
  };
  const genreLink = a => { const m = /\/genre\/([^/]+)\/?/.exec(a.getAttribute("href") || ""); return m ? { name: clean(a.textContent), slug: decodeURIComponent(m[1]) } : null; };
  function hierarchy(doc) { // RYM's Hierarchy box: the genres above this one (top first), and the tree of its kinds
    const sec = doc.querySelector("#page_genre_section_hierarchy");
    if (!sec) return { parents: null, children: null };
    const cur = sec.querySelector(".hierarchy_list_item_current");
    const own = li => { for (const c of li.children) if (c.tagName !== "UL" && !c.classList.contains("hierarchy_list_children")) { const a = c.querySelector('a[href*="/genre/"]'); if (a) return a; } return null; };
    const parents = [];
    for (let li = cur && cur.parentElement && cur.parentElement.closest("li"); li && sec.contains(li); li = li.parentElement && li.parentElement.closest("li")) { const a = own(li); if (a) { const x = genreLink(a); if (x) parents.unshift(x); } }
    const kids = ul => [...ul.children].filter(li => li.tagName === "LI" && li.classList.contains("hierarchy_list_item")).map(li => {
      const a = own(li), x = a && genreLink(a); if (!x) return null;
      const p = li.querySelector(":scope > .hierarchy_list_item_details > p, :scope > div > p");
      return { ...x, desc: p ? clean(p.textContent) : "", children: [...li.children].filter(c => c.tagName === "UL").flatMap(kids) };
    }).filter(Boolean);
    const box = sec.querySelector(".hierarchy_list_children");
    const children = box ? [...box.children].filter(c => c.tagName === "UL").flatMap(kids) : [];
    return { parents, children };
  }
  const BUSY = /too many requests|rate.?limit|being rate limited|error 1015|slow down|temporarily unavailable|service unavailable|bad gateway|gateway time-?out|\b(429|500|502|503|504)\b|internal server error/i;
  const busy = doc => BUSY.test(doc.title || "") || BUSY.test(((doc.querySelector("#en-body") || {}).textContent || "").slice(0, 600));
  function parseChartPage(html) { // RYM's chart of a genre's top albums -> { albums } or { blocked } or { missing, busy }
    const doc = new DOMParser().parseFromString(html, "text/html");
    if (busy(doc)) return { busy: true, missing: true };
    if (/just a moment|attention required|access denied|verify you are human/i.test(doc.title) || doc.querySelector("#challenge-form, #challenge-running, .cf-turnstile, #cf-wrapper")) return { blocked: true };
    const box = doc.querySelector("#page_charts_section_charts");
    if (!box && !/albums of all time/i.test(doc.title)) return { missing: true, busy: busy(doc) };
    // RYM shows its overall chart ("Best albums of all time") for a genre it doesn't know by that address
    if (/albums of all time/i.test(doc.title) && !/best\s+\S.*?\s+albums of all time/i.test(doc.title)) return { generic: true };
    const albums = [];
    for (const w of (box || doc).querySelectorAll('div[id^="pos"]')) {
      const rank = +(/^pos(\d+)$/.exec(w.id) || [])[1]; if (!rank) continue;
      const rel = w.querySelector("a.page_charts_section_charts_item_link") || w.querySelector('a[href^="/release/"]');
      if (!rel) continue;
      const t = w.querySelector(".page_charts_section_charts_item_title .ui_name_locale_original") || rel;
      const who = w.querySelector(".page_charts_section_charts_item_credited_links_primary");
      const date = clean((w.querySelector(".page_charts_section_charts_item_title_date_compact span, .page_charts_section_charts_item_date span") || {}).textContent);
      const avg = w.querySelector(".page_charts_section_charts_item_details_average_num"), cnt = w.querySelector(".page_charts_section_charts_item_details_ratings");
      const typ = w.querySelector(".page_charts_section_charts_item_release_type");
      const a = { rank, artist: (who && credit(who)) || (/\/various-artists\//.test(rel.getAttribute("href")) ? "Various Artists" : ""), album: clean(t.textContent),
        year: +((/(\d{4})/.exec(date) || [])[1]) || null, type: clean(typ && typ.textContent) || releaseType(rel.getAttribute("href")),
        rating: avg ? parseFloat(avg.textContent) || null : null, ratings: cnt ? countOf(cnt.textContent) : null, reviews: null, rym: abs(rel.getAttribute("href")) };
      Object.assign(a, streams(w.querySelector("[data-links]")));
      albums.push(a);
    }
    return { albums };
  }
  // The chart's own address on a genre page ("See full chart"), when RYM doesn't know the chart by the genre's name: the
  // part after g:, or ""
  function chartG(html, g) {
    const doc = typeof html === "string" ? new DOMParser().parseFromString(html, "text/html") : html;
    const a = doc.querySelector('#page_genre_section_charts a[href*="/charts/top/album/all-time/g:"]') || doc.querySelector('a[href*="/charts/top/album/all-time/g:"]');
    const m = a && /\/all-time\/g:([^/?#]+)/.exec(a.getAttribute("href"));
    const own = encodeURIComponent(g.slug).replace(/-/g, "%2d").toLowerCase();
    return m && /^[\p{L}\p{N}%._-]{1,200}$/u.test(m[1]) && m[1].toLowerCase() !== own ? m[1] : "";
  }
  function streams(node) { // RYM's media links: the default Spotify album and YouTube video
    const out = {}; let d;
    try { d = JSON.parse(node ? node.getAttribute("data-links") : "null"); } catch { d = null; }
    if (!d || typeof d !== "object") return out;
    const pick = e => { const k = Object.keys(e || {}); return k.find(x => e[x] && e[x].default) || k[0]; };
    const sp = pick(d.spotify), yt = pick(d.youtube);
    if (sp && /^[A-Za-z0-9]{22}$/.test(sp)) out.spotify = { id: sp, type: (d.spotify[sp] && d.spotify[sp].type) || "album" };
    if (yt && /^[A-Za-z0-9_-]{11}$/.test(yt)) out.youtube = { id: yt };
    return out;
  }
  const releaseType = u => ({ album: "Album", ep: "EP", single: "Single", comp: "Compilation", mixtape: "Mixtape", video: "Video", djmix: "DJ Mix" })[(/\/release\/([^/]+)\//.exec(u || "") || [])[1]] || "";
  const countOf = s => { const m = /([\d.,]+)\s*([km])?/i.exec(s || ""); if (!m) return null; const n = parseFloat(m[1].replace(/,/g, "")); return Math.round(n * (m[2] ? (m[2].toLowerCase() === "k" ? 1e3 : 1e6) : 1)); };
  // the bookmark: run on a RYM genre page, it sends the page's description, charts and releases to the Every Noise tab
  // that opened it, and copies them too, for "Paste from RYM" when that tab can't be reached. It reads only that page.
  const BOOKMARK = "javascript:" + encodeURIComponent(`(()=>{var m=/^\\/genre\\/([^/]+)\\/?$/.exec(location.pathname);if(!/(^|\\.)rateyourmusic\\.com$/.test(location.hostname)||!m){alert("Open a genre's page on RateYourMusic first, then press this bookmark.");return}var q=function(s){return Array.prototype.map.call(document.querySelectorAll(s),function(e){return e.outerHTML}).join("")};var d={enRym:1,slug:decodeURIComponent(m[1]),url:location.href,html:"<title>"+document.title.replace(/</g,"")+"</title>"+q(".page_genre_description")+q("#page_genre_section_charts")+q("li[id^=component_discography_item_]")};var t=JSON.stringify(d),sent=0;try{navigator.clipboard.writeText(t)}catch(e){}addEventListener("message",function(e){if(e.data&&e.data.enRymGot===d.slug){sent=1;document.title="Sent to Every Noise";setTimeout(function(){window.close()},700)}});try{if(window.opener)window.opener.postMessage(d,"*")}catch(e){}setTimeout(function(){if(!sent)alert("Copied. In Every Noise, press Paste from RYM on this genre.")},1500)})()`);
  function bookmarkLink() {
    return el("a", { class: "btn small rymMark", href: BOOKMARK, title: "Drag this to your bookmarks bar", onclick: e => { e.preventDefault(); alert("Drag this button to your bookmarks bar. Then, on a RYM genre page, press the bookmark to send the page here."); } }, "Send to Every Noise");
  }
  function takePage(g, html, url) { // a RYM genre page's HTML -> kept and shown; or the reason it wasn't, as a string
    const p = parseGenrePage(html);
    if (p.busy) return "RYM says it's busy or limiting visits right now. Try again in a while.";
    if (p.blocked) return "That was RYM's check, not the genre's page. Pass the check, then try again.";
    if (p.missing) return "That didn't look like a RYM genre page. Nothing was changed.";
    if (!p.albums.length && !(p.desc && !g.desc)) return "RYM's page has nothing new for this genre yet: no albums" + (g.desc ? "" : " and no description") + ".";
    const at = new Date().toISOString().slice(0, 10);
    const rec = { slug: g.slug, at, url: url || genreUrl(g), desc: p.desc, albums: p.albums.map(a => ({ ...a, reviews: null, spotify: null, youtube: null, source: "fetched", fetched: at })) };
    const all = addedLoad().filter(r => r.slug !== g.slug); all.unshift(rec);
    try { localStorage.setItem(ADDED, JSON.stringify(all)); } catch {}
    if (window.GistSync) window.GistSync.changed();
    applyAdded(g, rec);
    redraw(g);
    if (!PHONE && state.mount) { renderList(); renderPanel(); }
    return "";
  }
  // ---------- Check for updates: the genre's live RYM genre page read again (the same way as Fetch from RYM), then its
  // live chart (the top 40, as Update all genres reads it), and what they show that this list lacks brought back: albums,
  // the chart's current ranks and ratings, a newer description and history, and kinds the archive doesn't have
  let updWant = "";
  const today = () => new Date().toISOString().slice(0, 10);
  function takeUpdate(g, html, url) { // the genre page -> { out: [what changed, in words], at } or { say: why not }
    const p = parseGenrePage(html);
    if (p.busy) return { say: "RYM says it's busy or limiting visits right now. Try again in a while." };
    if (p.blocked) return { say: "That was RYM's check, not the genre's page. Pass the check, then try again." };
    if (p.missing) return { say: "That didn't look like a RYM genre page. Nothing was changed." };
    const at = today(), had = g.albums.slice(), hadDesc = g.desc || "", hadAbout = g._about || "";
    const rec = live.get(g.slug) || { slug: g.slug };
    rec.page = { v: 2, at, url: url || genreUrl(g), desc: p.desc || "", about: p.about || "", parents: p.parents || [], children: p.children || [], albums: (p.albums || []).map(x => ({ ...x, art: undefined })), update: true };
    const cg = chartG(html, g); if (cg) rec.chartG = cg; // where its chart is, for the next step
    live.set(g.slug, rec); livePut(rec);
    if (!g.albums.length && p.albums.length) { // an empty genre: what Fetch from RYM would keep, synced like it
      const f = { slug: g.slug, at, url: url || genreUrl(g), desc: p.desc, albums: p.albums.map(a => ({ ...a, reviews: null, spotify: null, youtube: null, source: "fetched", fetched: at })) };
      const all = addedLoad().filter(r => r.slug !== g.slug); all.unshift(f);
      try { localStorage.setItem(ADDED, JSON.stringify(all)); } catch {}
      if (window.GistSync) window.GistSync.changed();
      fills.set(g.slug, f);
    }
    rebuild(g);
    const newAlbums = g.albums.length - had.length;
    const flat = [], walk = (list, parent) => { for (const x of list || []) { flat.push({ slug: x.slug, name: x.name, desc: x.desc || "", parent }); walk(x.children, x.slug); } };
    walk(p.children, g.slug);
    const known = new Set(state.pack.genres.map(x => x.slug)), fresh = flat.filter((x, i) => x.slug && !known.has(x.slug) && flat.findIndex(y => y.slug === x.slug) === i);
    if (ADD_KINDS && fresh.length) {
      const keep = newLoad(); for (const x of fresh) { keep.push({ ...x, at }); addNewGenre({ ...x, at }); }
      try { localStorage.setItem(NEWG, JSON.stringify(keep)); } catch {}
    }
    updDrawn(g);
    const names = l => l.slice(0, 4).map(x => x.name).join(", ") + (l.length > 4 ? " and " + (l.length - 4) + " more" : "");
    const out = [];
    if (newAlbums > 0) out.push(plural(newAlbums, "album") + " from its genre page the list didn't have, at the end of it");
    if (fresh.length) out.push(plural(fresh.length, "kind") + " the archive lacks (" + names(fresh) + ")" + (ADD_KINDS ? ", added to the RYM list" : ""));
    if (!hadDesc && g.desc) out.push("its description");
    if (p.about && p.about !== hadAbout) out.push(hadAbout ? "its newer history" : "its history");
    return { out, at };
  }
  function takeChart(g, html, url) { // the genre's chart -> { out: [what changed], n: albums on it } or { say: why not }
    const c = parseChartPage(html);
    if (c.busy) return { say: "RYM said it's busy, so its chart wasn't read. Try again in a while." };
    if (c.blocked) return { say: "RYM's check came up instead of its chart, so the chart wasn't read." };
    if (c.missing && !saysMissing(html)) return { say: "That didn't look like RYM's chart for the genre, so the chart wasn't read." };
    const at = today(), had = g.albums.length, rec = live.get(g.slug) || { slug: g.slug };
    const albums = c.missing || c.generic ? [] : c.albums || []; // RYM's overall chart, or none: the genre has no chart there
    rec.chart = { v: 3, at, url: url || chartUrl(g), albums };
    live.set(g.slug, rec); livePut(rec);
    rebuild(g);
    updDrawn(g);
    const more = g.albums.length - had;
    return { out: more > 0 ? [plural(more, "album") + " from its chart the list didn't have"] : [], n: albums.length };
  }
  function updDrawn(g) { // after a step of Check for updates: the genre's page and the list drawn again
    redraw(g);
    if (state.mount) { if (PHONE) renderList(); else { renderList(); renderPanel(); } }
  }
  // What Check for updates found, in words. chart: takeChart's answer, or { say } when the chart wasn't read
  function updSay(out, at, chart) {
    const all = out.concat(chart && chart.out || []);
    const head = all.length ? "New from RYM, read " + at + ": " + all.join("; ") + "." : "Up to date: RYM's genre page" + (chart && chart.out ? " and chart show" : " shows") + " nothing this list lacks (read " + at + ").";
    const tail = !chart ? "" : chart.say ? " " + chart.say : chart.n ? " Its chart's " + plural(chart.n, "album") + " now lead the list, with RYM's current ranks and ratings." : " RYM has no chart for this genre.";
    return head + tail;
  }
  const updLine = g => { const b = showing(g) && document.querySelector(".rymUpd"); return b || null; }; // the page was drawn again: its new line
  const showing = g => state.genre === g.slug || !!(pane && pane.g === g && pane.albums.isConnected); // its page is open
  async function checkUpdates(g, box) {
    const tell = (msg, ...more) => { box = updLine(g) || box; box.hidden = false; box.replaceChildren(el("p", { class: "rymFetchSay" }, msg), ...more); };
    const again = () => el("button", { class: "btn small", type: "button", onclick: () => checkUpdates(g, box) }, "Try again");
    if (inApp()) {
      if (fetching) return tell("Already reading " + fetching + " from RYM. One genre at a time.");
      fetching = g.name;
      tell("RYM's genre page is open: pass its check if it asks, and it closes by itself once the genre shows. Its chart comes next.");
      let d; try { d = await appPage(g.slug); } catch (e) { d = { error: e.message }; }
      if (d.status === 404) { fetching = null; return tell("RYM has no page for this genre at " + genreUrl(g) + "."); }
      if (d.error || !d.html) { fetching = null; return tell(d.error || "RYM's page didn't come through.", again()); }
      const r = takeUpdate(g, d.html, d.url);
      if (!r.out) { fetching = null; return tell(r.say, again()); }
      if (!appChart()) { fetching = null; return tell(updSay(r.out, r.at) + " Update the app to check its chart too."); }
      tell("Genre page read. Now its chart on RYM: pass the check if it asks.");
      let c; try { c = await appPage(g.slug, true, (live.get(g.slug) || {}).chartG); } catch (e) { c = { error: e.message }; }
      fetching = null;
      const chart = c.html ? takeChart(g, c.html, c.url) : c.status === 404 ? takeChart(g, "<title>Not found</title>", c.url) : { say: "Its chart didn't come through: " + (c.error || "no page") + "." };
      return tell(updSay(r.out, r.at, chart));
    }
    if (IN_APP) return tell("Update the app to check RYM for updates.");
    if (!helper) { updWant = g.slug; return helperSetup(g, box, tell); }
    if (asked && (asked.auto || asked.box.isConnected && asked.g !== g)) return tell("Already fetching " + asked.g.name + ". Finish or close that RYM tab first.");
    asked = { g, box, update: true, step: "page" };
    tell("RYM's genre page is open in the next tab, then its chart. Pass RYM's check if it asks; what's new comes back here by itself and the tabs close.");
    dispatchEvent(new CustomEvent("en-rym-ext:fetch", { detail: JSON.stringify({ slug: g.slug }) }));
  }
  function updHelper(d) { // the helper's page for Check for updates: its genre page, then its chart
    const a = asked;
    a.box = updLine(a.g) || a.box;
    if (typeof d.html !== "string") { return askedOver("RYM's page came back empty.", again()); }
    if (a.step === "page") {
      const r = takeUpdate(a.g, d.html, d.url);
      a.box = updLine(a.g) || a.box;
      if (!r.out) return askedOver(r.say, again());
      a.out = r.out; a.at = r.at;
      if (!helperRuns) return askedOver(updSay(r.out, r.at) + " Update the RYM helper to check its chart too.");
      a.step = "chart";
      askedTell("Genre page read. Now its chart opens in the next tab: pass RYM's check if it asks.");
      if (a.auto) autoWatch();
      dispatchEvent(new CustomEvent("en-rym-ext:fetch", { detail: JSON.stringify({ slug: a.g.slug, run: !!a.auto, kind: "chart", g: (live.get(a.g.slug) || {}).chartG || "" }) }));
      return;
    }
    const chart = takeChart(a.g, d.html, d.url);
    a.box = updLine(a.g) || a.box;
    a.read = !!chart.out;
    askedOver(updSay(a.out, a.at, chart));
  }
  function updBox(g) { // the button and its line, on every genre's page
    const box = el("div", { class: "rymFetch rymUpd", hidden: true });
    const btn = el("button", { class: "link rymUpdBtn", type: "button", title: "Opens this genre's live RYM page and its chart for you, and brings back what's new: albums, current ranks and ratings, its history, and kinds the archive lacks", onclick: () => checkUpdates(g, box) }, "Check for updates");
    return { btn, box };
  }
  // ---------- by itself: opening a genre that was never read from live RYM checks it for updates and then plays its top
  // album (Settings, "Check new genres"; on unless switched off, kept in AUTO_KEY). Only where the RYM helper is, so in a
  // computer's browser. The RYM tab stays in the background, as in a run, and comes forward only for RYM's check. One
  // genre at a time: of those opened meanwhile the last one follows, if it is still open. When the check doesn't come
  // through, the top album the list already has plays.
  const AUTO_KEY = "en-auto-check", AUTO_WAIT = 1200, AUTO_SLOW = 60000, AUTO_REST = 15 * 60000; // before starting; for a page; after RYM said it's busy
  const autoOn = () => { try { return localStorage.getItem(AUTO_KEY) !== "0"; } catch { return true; } };
  const tried = new Set(); // genres checked by themselves since the page loaded, also when it didn't work
  let autoT = 0, autoQueued = null, autoRest = 0;
  // Its genre page was read, by a check, a fetch or a run. A run of charts only (the run's default) isn't a check for updates
  const everRead = g => { const r = live.get(g.slug); return !!(g.page_at || g.fetched || fills.has(g.slug) || r && r.page); };
  const canCheck = () => helperRuns && /^(1\.([8-9]|\d\d)|[2-9])/.test(helper);
  const helperSay = () => canCheck() ? "" : !helper ? "The RYM helper isn't answering in this browser. Switch it on in chrome://extensions, then reload this page." : "The RYM helper here is version " + helper + ", which is too old for this. Reload it in chrome://extensions, then reload this page.";
  let helperTold = false;
  function opened(slug) { // the person opened this genre's page
    clearTimeout(autoT); autoQueued = null;
    const g = !PHONE && state.pack && state.pack.genres.find(x => x.slug === slug);
    if (g && autoOn() && !tried.has(slug)) autoT = setTimeout(() => autoCheck(g), AUTO_WAIT); // not for genres only passed by
  }
  async function autoCheck(g) {
    try { await state.liveRead; await full(g); } catch { return; }
    if (!autoOn() || !showing(g) || tried.has(g.slug) || everRead(g)) return;
    if (run) return; // a run gets to it
    if (!canCheck()) { // nothing to check with: said once, and only in a browser that had a helper
      if (!helperTold && (helper || live.size) && SL() && SL().toast) { helperTold = true; SL().toast("New genres aren't checked: " + helperSay(), true); }
      return;
    }
    if (asked) { autoQueued = g; return; }
    tried.add(g.slug);
    if (Date.now() < autoRest) return autoPlay(g);
    asked = { g, box: updLine(g) || el("div"), update: true, step: "page", auto: true, was: state.player && state.player.g };
    askedTell("Reading its genre page on RYM, then its chart, in a tab in the background.");
    if (SL() && SL().toast) SL().toast("Checking RYM for updates to " + g.name + ". Its top album plays next.");
    autoWatch();
    dispatchEvent(new CustomEvent("en-rym-ext:fetch", { detail: JSON.stringify({ slug: g.slug, run: true }) }));
  }
  function autoWatch() { // a page that doesn't come in a minute isn't waited for
    const a = asked; clearTimeout(a.slow);
    a.slow = setTimeout(() => { if (asked === a) askedOver("RYM didn't answer in a minute.", again()); }, AUTO_SLOW);
  }
  function autoCheckUp() { // RYM's check is up in its tab: that takes as long as the person needs
    clearTimeout(asked.slow);
    askedTell("RYM's check is up in the RYM tab. Pass it there and this goes on.");
  }
  function autoOver(a, msg) {
    clearTimeout(a.slow);
    dispatchEvent(new Event("en-rym-ext:stop")); // closes the RYM tab
    if (/busy/i.test(msg)) autoRest = Date.now() + AUTO_REST;
    if (!a.read && showing(a.g) && SL() && SL().toast) SL().toast(a.g.name + ": " + msg, true);
    const p = state.player;
    if (!a.hands && autoOn() && !(p && p.g !== a.was)) autoPlay(a.g); // you started something else meanwhile: that stays
  }
  function autoPlay(g) {
    const p = state.player;
    if (!showing(g) || p && p.g === g) return;
    if (!playGenre(g) && g.albums.length && spot() && spotLinked(spot())) findSpotify(g, g.albums[0]); // nothing has a link yet: look for the top one
  }
  function autoNext() { // the last genre opened meanwhile, once the RYM tab is closed
    const g = autoQueued; autoQueued = null;
    if (g) { clearTimeout(autoT); autoT = setTimeout(() => autoCheck(g), 1500); }
  }
  // a song picked or the music paused while the check runs: the album doesn't come over that
  const HANDS = "#pane-listen button, #pane-listen [role=button], #dPlay";
  addEventListener("click", e => { if (asked && asked.auto && e.target.closest && e.target.closest(HANDS)) asked.hands = true; }, true);
  addEventListener("keydown", e => { if (asked && asked.auto && e.key === " " && !e.target.matches("input, textarea, button, select")) asked.hands = true; }, true);

  function takeSent(d) { // what the bookmark sent or copied: { enRym, slug, url, html } -> "" or the reason
    if (!d || d.enRym !== 1 || typeof d.slug !== "string" || typeof d.html !== "string") return "That isn't a page from the Send to Every Noise bookmark.";
    const g = state.pack && state.pack.genres.find(x => x.slug === d.slug);
    if (!g) return "This archive has no RYM genre called " + d.slug + ".";
    if (g._lazy) { full(g).then(() => { const say = takeSent(d); if (say) SL().toast(say, true); }, fullFail); return ""; }
    const url = /^https:\/\/(www\.)?rateyourmusic\.com\/genre\//.test(d.url || "") ? d.url : "";
    if (updWant === d.slug) { // the bookmark reads genre pages only, so no chart this way
      updWant = ""; const r = takeUpdate(g, d.html, url), b = updLine(g);
      if (b) { b.hidden = false; b.replaceChildren(el("p", { class: "rymFetchSay" }, r.out ? updSay(r.out, r.at) + " Its chart is checked with the RYM helper." : r.say)); }
      return "";
    }
    return takePage(g, d.html, url);
  }
  addEventListener("message", e => { // the bookmark, in the RYM tab this page opened
    if (!/^https:\/\/(www\.)?rateyourmusic\.com$/.test(e.origin) || !e.data || e.data.enRym !== 1) return;
    const why = takeSent(e.data);
    if (!why && e.source) e.source.postMessage({ enRymGot: e.data.slug }, e.origin);
    const box = document.querySelector(".rymFetch");
    if (box && why) box.replaceChildren(el("p", { class: "rymFetchSay" }, why));
  });
  async function pasteSent(g, box, tell) {
    let t = "";
    try { t = await navigator.clipboard.readText(); } catch {}
    if (!t) { // no clipboard access: a box to paste into
      const area = el("textarea", { class: "rymPaste", rows: 2, placeholder: "Paste here (Ctrl+V)", "aria-label": "Paste what the bookmark copied" });
      area.addEventListener("input", () => { const why = fromText(area.value); if (why) tell(why); });
      tell("Paste what the bookmark copied:", area); area.focus();
      return;
    }
    const why = fromText(t); if (why) tell(why);
    function fromText(x) {
      let d; try { d = JSON.parse(x); } catch { return "Nothing from RYM was copied yet. On RYM's genre page, press the Send to Every Noise bookmark first (the genre has to be showing, not RYM's check), then Paste from RYM."; }
      if (d && d.slug && d.slug !== g.slug) return "That's RYM's page for " + d.slug + ", not this genre. Open " + g.name + " on RYM and press the bookmark there.";
      return takeSent(d);
    }
  }
  // the RYM helper (extension/rym-helper, a Chrome extension loaded once): it opens the RYM tab, waits while the person
  // passes RYM's check, sends the page back here and closes the tab. Without it, the bookmark and Paste from RYM.
  let helper = "", asked = null; // helper: its version once it answers; asked: { g, box } of the genre being fetched
  const fromHelper = e => { try { return JSON.parse(e.detail) || {}; } catch { return {}; } };
  const askedTell = (msg, ...more) => { if (asked && asked.box.isConnected) { asked.box.hidden = false; asked.box.replaceChildren(el("p", { class: "rymFetchSay" }, msg), ...more); } };
  const askedOver = (msg, ...more) => { const a = asked; askedTell(msg, ...more); asked = null; if (a) { if (a.auto) autoOver(a, msg); autoNext(); } }; // the fetch in hand is done, or it didn't work
  const again = () => asked ? el("button", { class: "btn small", type: "button", onclick: (a => () => (a.update ? checkUpdates : fetchGenre)(a.g, a.box))(asked) }, "Try again") : null;
  let helperRuns = false; // helper 1.2 and on: "Fill all empty genres"
  addEventListener("en-rym-ext:ready", e => { const d = fromHelper(e); const had = helper; helper = d.version || "1"; helperRuns = !!d.run; if (!had && state.mount) renderPanel(); });
  addEventListener("en-rym-ext:opened", e => { const d = fromHelper(e); if (run && run.cur === d.slug) { if (d.error) { if (/gone/.test(d.error)) runStop("The RYM tab was closed, so the run stopped."); else runBusy(d.error); } return; } if (d.error && asked && d.slug === asked.g.slug) askedOver(asked.step === "chart" ? updSay(asked.out, asked.at, { say: "Its chart wasn't read: " + d.error }) : d.error, again()); });
  addEventListener("en-rym-ext:closed", e => { const d = fromHelper(e); if (run && (d.run || run.cur === d.slug)) return runStop("The RYM tab was closed, so the run stopped. Start it again to go on from here."); if (asked && d.slug === asked.g.slug) askedOver(asked.step === "chart" ? updSay(asked.out, asked.at, { say: "Its chart wasn't read: the RYM tab was closed before it showed." }) : "The RYM tab was closed before the genre showed. Nothing was changed.", again()); });
  addEventListener("en-rym-ext:check", e => { const d = fromHelper(e); if (run && run.cur === d.slug) return runCheck(); if (asked && asked.auto && d.slug === asked.g.slug) autoCheckUp(); });
  addEventListener("en-rym-ext:page", e => {
    const d = fromHelper(e);
    if (run && run.cur === d.slug) return d.kind && d.kind !== (run.step === "find" ? "page" : run.step) ? undefined : typeof d.html === "string" ? runPage(d) : runBusy("RYM's page came back empty");
    if (asked && asked.update && d.slug === asked.g.slug) return updHelper(d);
    const why = takeSent(d);
    if (why) askedOver(why, again()); else { asked = null; autoNext(); }
  });

  // ---------- Update all genres from RYM: the helper's one RYM tab goes through every genre, fewest albums first: its
  // genre page (description, history, hierarchy, and albums when the archive has none) and its chart (the top 40, merged
  // into the album list). One page every so often (the pace, chosen in the panel), with a break every BREAK_EVERY pages;
  // when RYM stops answering or says it is busy, it waits 5, 15, 30, then 60 minutes before trying again, and stops after
  // that. A page with no genre on it is taken as RYM's check, and the run waits for the person. What it read is kept per
  // genre, and a genre read in the last 30 days is skipped, so a stopped or closed run goes on where it was; its totals
  // are kept in localStorage RUN_KEY until it finishes.
  const PACES = [30, 45, 60, 120], RUN_SLOW = 120000, PAGE_SLOW = 60000, BACKOFF = [5, 15, 30, 60], FRESH = 30 * 864e5, BREAK_EVERY = 40, BREAK_MIN = 10;
  const RUN_KEY = "en-rym-run", PACE_KEY = "en-rym-pace", ONLY_KEY = "en-rym-charts-only";
  const chartsOnly = () => localStorage.getItem(ONLY_KEY) !== "0"; // Charts only (the default): genre pages are left alone
  const pace = () => { const v = +localStorage.getItem(PACE_KEY); return (PACES.includes(v) ? v : 45) * 1000; };
  const runSaved = () => { try { return JSON.parse(localStorage.getItem(RUN_KEY)) || null; } catch { return null; } };
  const runSave = () => { try { if (run) localStorage.setItem(RUN_KEY, JSON.stringify({ pages: run.pages, charts: run.charts, albums: run.albums, at: new Date().toISOString() })); } catch {} };
  // Each genre's chart first (the top 40, what matters most), then its genre page; whatever is already fresh is skipped
  const runNext = () => { // run.i and run.step for the next page to read, from run.i on
    for (; run.i < run.list.length; run.i++) {
      const r = live.get(run.list[run.i].slug);
      if (!fresh(r, "chart")) { run.step = "chart"; return; }
      if (!run.chartsOnly && !fresh(r, "page")) { run.step = "page"; return; }
    }
  };
  let run = null; // { list, i, step: "chart" | "page", pages, charts, albums, fails, cur, say, timer, slow, since }
  // Read in the last 30 days. Records from before helper 1.4 could hold RYM's check read as "no page" or "no chart", and
  // empty charts from before 1.5 were read at a wrong address (a dash where RYM wants %2d), so those are read again.
  const fresh = (r, k) => r && r[k] && Date.now() - Date.parse(r[k].at) < FRESH && (r[k].v >= (k === "chart" ? 3 : 2) || (k === "page" ? !r[k].missing : (r[k].albums || []).length > 0));
  const saysMissing = html => /not found|\b404\b|doesn.t exist|does not exist|no such/i.test(String(html || "").replace(/<[^>]+>/g, " "));
  const toRun = () => !state.pack ? [] : state.pack.genres.filter(g => { const r = live.get(g.slug); return !((chartsOnly() || fresh(r, "page")) && fresh(r, "chart")); })
    .sort((a, b) => a.n - b.n || a.name.localeCompare(b.name));
  const chartUrl = g => "https://rateyourmusic.com/charts/top/album/all-time/g:" + encodeURIComponent(g.slug).replace(/-/g, "%2d") + "/"; // RYM writes a dash in a chart's genre as %2d
  function runStart() {
    if (run || !helperRuns) return;
    if (asked && asked.auto) { clearTimeout(asked.slow); asked = null; } // the run takes over its RYM tab
    const list = toRun();
    if (!list.length) return;
    const was = runSaved() || {};
    run = { list, i: 0, step: "chart", pages: was.pages || 0, charts: was.charts || 0, albums: was.albums || 0, fails: 0, cur: null, say: "", timer: 0, slow: 0, since: 0, chartsOnly: chartsOnly() };
    runNext();
    runSave();
    state.runSaid = "";
    runGo();
  }
  function runGo() {
    if (!run) return;
    if (run.i >= run.list.length) return runStop("Done: every genre is up to date.");
    const g = run.list[run.i];
    run.cur = g.slug;
    run.say = run.step === "find" ? "RYM didn't know " + g.name + "'s chart by its name; reading its genre page for the chart's link…" : "Reading " + g.name + "'s " + (run.step === "page" ? "genre page" : "chart") + " on RYM…";
    clearTimeout(run.slow);
    // A genre page that hasn't come back in a minute (and isn't RYM's check) is left for later; a chart that hasn't come back in 2 minutes means RYM isn't answering
    run.slow = run.step !== "chart" ? setTimeout(runSkip, PAGE_SLOW) : setTimeout(() => runBusy("RYM didn't answer for 2 minutes"), RUN_SLOW);
    renderPanel();
    dispatchEvent(new CustomEvent("en-rym-ext:fetch", { detail: JSON.stringify({ slug: g.slug, run: true, kind: run.step === "find" ? "page" : run.step, g: run.step !== "chart" ? undefined : run.g && run.g.slug === g.slug ? run.g.g : (live.get(g.slug) || {}).chartG }) }));
  }
  function runBusy(why) { // RYM isn't answering: wait longer each time, then the same page again
    if (!run) return;
    clearTimeout(run.slow); clearTimeout(run.timer);
    if (run.fails >= BACKOFF.length) return runStop(why + " again after waiting an hour, so the run stopped. Start it again later; it goes on from here.");
    const m = BACKOFF[run.fails++];
    run.say = why + ". Waiting " + m + " minutes, then trying again (" + run.fails + " of " + BACKOFF.length + ").";
    renderPanel();
    run.timer = setTimeout(runGo, m * 60000);
  }
  function runSkip() { // the genre page didn't come back: on to the next genre
    if (!run || run.step === "chart") return;
    const g = run.list[run.i];
    run.i++; runNext();
    run.say = g.name + ": its genre page didn't come back in a minute, so it's left for later.";
    renderPanel();
    clearTimeout(run.timer);
    run.timer = setTimeout(runGo, 5000);
  }
  function runCheck(again) { // RYM's check is up: the person is needed, however long it takes
    if (!run) return;
    clearTimeout(run.slow); clearTimeout(run.timer);
    run.say = "RYM's check is up in the RYM tab. Pass it there and the run goes on.";
    if (again) run.timer = setTimeout(runGo, 3 * 60000); // an older helper sent the check back as a page: ask again later
    renderPanel();
  }
  function runPage(d) { // a page came back for the genre in hand
    clearTimeout(run.slow);
    const g = run.list[run.i], at = new Date().toISOString().slice(0, 10), rec = live.get(g.slug) || { slug: g.slug };
    if (run.step === "find") { // the genre page, for the address of its chart ("See full chart")
      const p = parseGenrePage(d.html);
      if (p.blocked) return runCheck(true);
      if (p.busy) return runBusy("RYM said it's busy");
      if (p.missing && !d.genre && !saysMissing(d.html)) return runCheck(true);
      const cg = chartG(d.html, g);
      if (!p.missing) { rec.page = { v: 2, at, url: d.url || genreUrl(g), desc: p.desc || "", about: p.about || "", parents: p.parents || [], children: p.children || [], albums: (p.albums || []).map(x => ({ ...x, art: undefined })) }; run.pages++; }
      if (cg && !(run.g && run.g.slug === g.slug)) {
        run.g = { slug: g.slug, g: cg }; run.step = "chart"; rec.chartG = cg;
        live.set(g.slug, rec); livePut(rec); rebuild(g);
        run.say = g.name + ": its chart is at g:" + decodeURIComponent(cg) + " on RYM.";
        renderPanel(); clearTimeout(run.timer); run.timer = setTimeout(runGo, pace());
        return;
      }
      rec.chart = { v: 3, at, url: d.url || genreUrl(g), albums: [] };
      run.charts++;
      run.say = g.name + ": no chart on RYM.";
    } else if (run.step === "page") {
      const p = parseGenrePage(d.html);
      if (p.blocked) return runCheck(true);
      if (p.busy) return runBusy("RYM said it's busy");
      // The helper says whether RYM showed its genre page; a small genre's page can have nothing on it this reads, and
      // that is still the page, not a check
      if (p.missing && !d.genre && !saysMissing(d.html)) return runCheck(true); // no genre and no "not found": a check
      const none = p.missing && !d.genre;
      rec.page = none ? { v: 2, at, url: d.url || genreUrl(g), missing: true } : { v: 2, at, url: d.url || genreUrl(g), desc: p.desc || "", about: p.about || "", parents: p.parents || [], children: p.children || [], albums: (p.albums || []).map(a => ({ ...a, art: undefined })) };
      run.pages++;
      run.say = g.name + ": " + (none ? "RYM has no genre page by this name." : p.missing ? "genre page read; RYM has little on it yet." : "genre page read" + (p.about ? ", with its history" : "") + (p.children && p.children.length ? ", " + plural(p.children.length, "kind") : "") + ".");
    } else {
      const c = parseChartPage(d.html);
      if (c.blocked) return runCheck(true);
      if (c.busy) return runBusy("RYM said it's busy");
      if (c.missing && !d.genre && !saysMissing(d.html)) return runCheck(true);
      if (c.generic && !(run.g && run.g.slug === g.slug)) { // look for the chart's address on the genre page
        run.step = "find"; run.say = g.name + ": RYM showed its overall chart, not this genre's.";
        renderPanel(); clearTimeout(run.timer); run.timer = setTimeout(runGo, pace());
        return;
      }
      if (c.generic) c.albums = [];
      rec.chart = { v: 3, at, url: d.url || chartUrl(g), albums: c.albums || [] };
      run.charts++; run.albums += (c.albums || []).length;
      run.say = g.name + ": " + ((c.albums || []).length ? plural(c.albums.length, "album") + " on its chart." : "no chart on RYM.");
    }
    run.fails = 0;
    live.set(g.slug, rec); livePut(rec); rebuild(g);
    const was = run.step;
    runNext(); // this genre's page after its chart, else the next genre's chart
    redraw(g);
    if (!PHONE && (was === "page" || run.chartsOnly)) renderList();
    runSave();
    run.since++;
    let wait = pace();
    if (run.since >= BREAK_EVERY) { run.since = 0; wait = BREAK_MIN * 60000; run.say += " Taking a " + BREAK_MIN + "-minute break."; }
    else { const n = run.list[run.i]; run.say += n ? " Next: " + n.name + "'s " + (run.step === "page" ? "genre page" : "chart") + " in " + wait / 1000 + " seconds." : ""; }
    renderPanel();
    run.timer = setTimeout(runGo, wait);
  }
  function runStop(msg) {
    if (!run) return;
    clearTimeout(run.timer); clearTimeout(run.slow);
    const r = run; run = null;
    dispatchEvent(new Event("en-rym-ext:stop"));
    const done = r.i >= r.list.length;
    try { if (done) localStorage.removeItem(RUN_KEY); } catch {}
    state.runSaid = (msg || "Stopped.") + " So far this run read " + plural(r.pages, "genre page") + " and " + plural(r.charts, "chart") + " (" + plural(r.albums, "album") + ")." + (done ? "" : " Progress is saved: Resume goes on from here, even after closing the page.");
    renderList(); renderPanel();
  }
  function runView() { // the Filters panel's part for it
    if (!state.pack || !helper) return null;
    if (!helperRuns || !/^(1\.([8-9]|\d\d)|[2-9])/.test(helper)) return el("p", { class: "note" }, "To update every genre from RYM in one go, update the RYM helper to 1.8: get its new version, then reload it in chrome://extensions.");
    const box = el("div", { class: "rymRun" });
    if (run) {
      const n = run.list.length;
      box.append(el("p", { class: "rymRunHead" }, `Updating genres from RYM: ${fmt(Math.min(run.i + 1, n))} of ${fmt(n)}`),
        el("progress", { max: n, value: run.i }), el("p", { class: "note" }, run.say),
        el("p", { class: "note" }, `${plural(run.pages, "genre page")} and ${plural(run.charts, "chart")} read so far. Keep this tab open; the RYM tab works in the background and comes forward if RYM's check needs you.`),
        el("button", { class: "btn small", type: "button", onclick: () => runStop("Stopped.") }, "Stop"));
    } else {
      const left = toRun().length, was = runSaved(), gap = pace();
      if (state.runSaid) box.append(el("p", { class: "note" }, state.runSaid));
      else if (was) box.append(el("p", { class: "note" }, `A run is saved from ${was.at.slice(0, 10)}: ${plural(was.pages, "genre page")} and ${plural(was.charts, "chart")} read so far.`));
      const hours = Math.ceil(left * (chartsOnly() ? 1 : 2) * (gap + 5000 + BREAK_MIN * 60000 / BREAK_EVERY) / 3600000);
      if (left) box.append(el("button", { class: "btn small solid primary", type: "button", onclick: runStart, title: (chartsOnly() ? "Its chart" : "Its chart and its genre page") + ", one page every " + gap / 1000 + " seconds, in one RYM tab" }, (was ? "Resume: " : "Update ") + plural(left, "genre") + " from RYM"),
        el("label", { class: "note" }, el("input", { type: "checkbox", checked: chartsOnly(), onchange: e => { try { localStorage.setItem(ONLY_KEY, e.target.checked ? "1" : "0"); } catch {} if (window.GistSync) GistSync.changed(); renderPanel(); } }), " Charts only (no genre pages: no history or hierarchy)"),
        el("label", { class: "note" }, "One page every ", el("select", { onchange: e => { try { localStorage.setItem(PACE_KEY, e.target.value); } catch {} if (window.GistSync) GistSync.changed(); renderPanel(); } },
          ...PACES.map(v => el("option", { value: v, selected: v * 1000 === gap }, v < 60 ? v + " seconds" : v / 60 + (v === 60 ? " minute" : " minutes"))))),
        el("p", { class: "note" }, `Fewest albums first. For each genre it reads its chart (the top 40, added to the album list)${chartsOnly() ? "" : ", then its genre page (description, history, hierarchy)"}, with a ${BREAK_MIN}-minute break every ${BREAK_EVERY} pages: about ${plural(hours, "hour")} for all. If a page shows no genre, that's RYM's check: the RYM tab comes forward and the run waits for you. If RYM stops answering it waits, up to an hour. Stop any time; progress is saved and Resume goes on from there.`));
      else box.append(el("p", { class: "note" }, "Every genre was read from RYM in the last 30 days."));
    }
    return box;
  }
  dispatchEvent(new Event("en-rym-ext:ping"));
  function helperSetup(g, box, tell) { // how to install the helper, and the bookmark for now
    const steps = el("ol", { class: "rymSteps" },
      el("li", {}, "In Chrome, open ", el("code", {}, "chrome://extensions"), " and switch on Developer mode (top right)."),
      el("li", {}, "Press Load unpacked and choose the ", el("code", {}, "extension\\rym-helper"), " folder inside your Every Noise folder."),
      el("li", {}, "Reload this page and press Fetch from RYM again."));
    tell("One-time setup: the RYM helper extension makes this automatic. It opens the RYM tab, waits while you pass RYM's check, brings the albums back here and closes the tab.", steps,
      el("button", { class: "btn small", type: "button", onclick: () => { window.open(genreUrl(g), "en-rym"); tell("RYM's page is open in a new tab. Once the genre shows, press your Send to Every Noise bookmark there. To add the bookmark, drag this to your bookmarks bar:", bookmarkLink(), el("button", { class: "btn small", type: "button", onclick: () => pasteSent(g, box, tell) }, "Paste from RYM")); } }, "Use the bookmark instead"));
  }
  async function fetchGenre(g, box) {
    const tell = (msg, ...more) => box.replaceChildren(el("p", { class: "rymFetchSay" }, msg), ...more);
    if (inApp()) {
      if (fetching) return tell("Already fetching " + fetching + ". One genre at a time.");
      fetching = g.name;
      tell("RYM's page is open: pass its check if it asks, and it closes by itself once the genre shows.");
      let d; try { d = await appPage(g.slug); } catch (e) { d = { error: e.message }; }
      fetching = null;
      const again = el("button", { class: "btn small", type: "button", onclick: () => fetchGenre(g, box) }, "Try again");
      if (d.status === 404) return tell("RYM has no page for this genre at " + genreUrl(g) + ".");
      if (d.error || !d.html) return tell(d.error || "RYM's page didn't come through.", again);
      const why = takePage(g, d.html, d.url);
      if (why) tell(why, again);
      return;
    }
    if (IN_APP) return tell("Update the app to fetch from RYM.");
    if (!helper) return helperSetup(g, box, tell);
    if (asked && (asked.auto || asked.box.isConnected && asked.g !== g)) return tell("Already fetching " + asked.g.name + ". Finish or close that RYM tab first.");
    asked = { g, box };
    tell("RYM's page is open in the next tab. Pass its check if it asks; the albums come back here by themselves and the tab closes.");
    dispatchEvent(new CustomEvent("en-rym-ext:fetch", { detail: JSON.stringify({ slug: g.slug }) }));
  }
  function fetchBox(g) { // the button, on a genre still missing albums or a description
    if (!needsFetch(g)) return null;
    const box = el("div", { class: "rymFetch" });
    const what = !g.albums.length && !g.desc ? "albums and description" : !g.albums.length ? "albums" : "description";
    box.append(el("button", { class: "btn small solid primary", type: "button", title: "Opens this genre's page on RYM for you, and adds what it shows here", onclick: () => fetchGenre(g, box) }, "Fetch from RYM"),
      el("p", { class: "rymFetchSay" }, "The archive has no " + what + " for it. This opens its live RYM page for you (pass RYM's check if it asks) and adds what it shows here, labelled From RYM."));
    return box;
  }
  function addedExport() { // website: what was fetched, as a file for scripts/merge_rym_added.py
    const blob = new Blob([JSON.stringify({ v: 2, added: addedLoad(), live: [...live.values()] })], { type: "application/json" });
    const a = el("a", { href: URL.createObjectURL(blob), download: "rym-added.json" });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  addEventListener("en-synced", () => { // the other device's fetches
    if (!state.pack) return;
    const had = new Set(fills.keys());
    fills.clear(); for (const r of addedLoad()) fills.set(r.slug, r);
    for (const g of state.pack.genres) if (fills.has(g.slug) || had.has(g.slug)) rebuild(g);
    refresh();
  });

  // ---------- cover art: the archived picture, else Apple's cover for the same artist and album, else a letter.
  // RYM's own image host refuses pictures shown on other sites, so those are not even tried. Apple is asked one album at
  // a time, only for rows on screen, and a refusal (Apple allows about 20 searches a minute) pauses the queue instead of
  // marking the album as having no cover.
  const art = new Map(), queue = [];
  let asking = false, pausedTill = 0;
  const artKey = a => (a.artist || "") + "|" + (a.album || "");
  const norm = s => String(s || "").toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/&/g, " and ")
    .replace(/\[[^\]]*\]|\([^)]*\)/g, " ").replace(/\b(remaster(ed)?|deluxe|edition|expanded|anniversary|version|bonus)\b/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  function pump() {
    if (asking || !queue.length) return;
    const wait = pausedTill - Date.now();
    if (wait > 0) { setTimeout(pump, wait); return; }
    const job = queue.shift();
    if (!job.node.isConnected) { pump(); return; }
    const k = artKey(job.a);
    if (art.has(k)) { show(job, art.get(k)); pump(); return; }
    asking = true;
    fetch("https://itunes.apple.com/search?" + new URLSearchParams({ term: job.a.artist + " " + job.a.album, entity: "album", limit: "8" }), { credentials: "omit" })
      .then(r => {
        if (r.status === 403 || r.status === 429) { pausedTill = Date.now() + 60000; queue.unshift(job); return null; }
        return r.ok ? r.json() : { results: [] };
      })
      .then(d => {
        if (!d) return;
        const who = norm(job.a.artist), what = norm(job.a.album);
        const hit = (d.results || []).find(x => x.artworkUrl100 && norm(x.artistName) === who && norm(x.collectionName) === what);
        const url = hit ? hit.artworkUrl100.replace(/100x100(bb)?/, "300x300bb") : "";
        art.set(k, url); show(job, url);
      })
      .catch(() => { pausedTill = Date.now() + 15000; queue.unshift(job); })
      .finally(() => { asking = false; setTimeout(pump, 700); });
  }
  function show(job, url) {
    if (!url || !job.node.isConnected) return;
    const im = el("img", { class: "rymArt", src: url, alt: "", loading: "lazy", referrerpolicy: "no-referrer" });
    im.addEventListener("error", () => im.replaceWith(letter(job.a)), { once: true });
    job.node.replaceWith(im);
  }
  const letter = a => el("div", { class: "rymArt ph", "aria-hidden": "true" }, (a.artist || a.album || "?").slice(0, 1).toUpperCase());
  const watcher = "IntersectionObserver" in window ? new IntersectionObserver(es => {
    for (const e of es) if (e.isIntersecting) { watcher.unobserve(e.target); queue.push(e.target._job); pump(); }
  }, { rootMargin: "200px" }) : null;
  function lookUp(node, a) {
    if (!a.artist || !a.album || !/^https?:$/.test(location.protocol)) return;
    const k = artKey(a);
    if (art.has(k)) { if (art.get(k)) queueMicrotask(() => show({ node, a }, art.get(k))); return; }
    node._job = { node, a };
    if (watcher) watcher.observe(node); else { queue.push(node._job); pump(); }
  }
  function artNode(a) {
    const dead = !a.art || /(^|\.)snmc\.io\//.test(a.art.replace(/^https?:\/\//, ""));
    if (dead) { const p = letter(a); lookUp(p, a); return p; }
    const img = el("img", { class: "rymArt", src: a.art, alt: "", loading: "lazy", referrerpolicy: "no-referrer" });
    img.addEventListener("error", () => { const p = letter(a); img.replaceWith(p); lookUp(p, a); }, { once: true });
    return img;
  }

  // ---------- an album
  const spot = () => (window.SpotifyLink && window.SpotifyLink.searchAlbum ? window.SpotifyLink : window.Sp && window.Sp.searchAlbum ? window.Sp : null);
  const spotLinked = p => !!p && (p.linked ? p.linked() : p.status ? !!p.status().linked : false);
  function kindOf(g, a) {
    if (a.source === "chart-live") return "RYM chart #" + a.rank + ", new " + a.fetched;
    if (a.updated) return "RYM chart #" + a.rank + ", updated " + a.updated;
    if (a.stale) return (a.rank ? "Archived #" + a.rank : "Archived");
    if (a.source === "fetched") return "From RYM" + (a.rank ? " #" + a.rank : "") + ", fetched " + a.fetched;
    if (a.curated) return "Curated";
    if (a.source === "everynoise") return "From Every Noise";
    if (a.filled) return "Added from Wikidata";
    if (a.featured) return "Featured";
    if (a.rank) return (g.tier === "chart" ? "Chart #" : "Genre page #") + a.rank;
    if (a.source === "discography") return "Discography";
    return a.source === "carousel" ? "Genre page" : "Archived";
  }
  function albumRow(g, a) {
    const meta = [a.year, a.type].filter(Boolean);
    if (a.credit && a.credit !== a.artist) meta.push("on Spotify as " + a.credit);
    if (a.curated) meta.push("from " + (a.curated_source || "another source"));
    if (a.filled) meta.push(a.filled);
    const info = el("div", { class: "rymAInfo" },
      el("div", { class: "rymAKind" }, kindOf(g, a)),
      el("h4", { class: "rymATitle" }, !a.album ? "Untitled" : el("button", { class: "nameLink", type: "button", onclick: () => window.EN_MUSIC.album(a.album, a.artist || "") }, a.album)),
      el("p", { class: "rymAArtist" }, !a.artist ? "Unknown artist" : el("button", { class: "nameLink", type: "button", onclick: () => window.EN_MUSIC.artist(a.artist) }, a.artist)),
      meta.length ? el("p", { class: "rymAMeta" }, meta.join(" · ")) : null);
    if (a.rating != null) info.append(el("p", { class: "rymRating" }, el("span", { class: "rymStar" }, "★"), " " + Number(a.rating).toFixed(2), a.ratings != null ? el("span", { class: "rymRatings" }, " · " + plural(a.ratings, "rating")) : null));
    const via = a.via ? Object.entries(a.via).map(([k, v]) => ({ artist: "full credit", year: "year", spotify: "Spotify link", youtube: "YouTube link", deezer: "Deezer link", bandcamp: "Bandcamp link" }[k] || k) + " from " + v) : [];
    if (via.length) info.append(el("p", { class: "rymVia" }, "Not from RYM: " + via.join(", ")));
    if (a.track) info.append(el("p", { class: "rymTrack" }, "Featured track: " + a.track + " ", a.video ? ext("https://www.youtube.com/watch?v=" + a.video, "video") : null));
    const acts = el("div", { class: "rymActions" });
    const sp = a.spotify && a.spotify.id && a.spotify_playable !== false, yt = ytOf(a), dz = a.deezer && a.deezer.id;
    if (sp) acts.append(el("button", { class: "btn small solid primary", type: "button", onclick: () => play(g, a, "spotify") }, ic("play"), IN_APP ? "Spotify" : "Play"));
    if (yt) acts.append(el("button", { class: "btn small" + (sp ? "" : " solid primary"), type: "button", onclick: () => play(g, a, "youtube") }, sp ? null : ic("play"), "YouTube"));
    if (dz) acts.append(el("button", { class: "btn small" + (sp || yt ? "" : " solid primary"), type: "button", onclick: () => play(g, a, "deezer") }, sp || yt ? null : ic("play"), "Deezer"));
    if (!sp && !yt && !dz) { // nothing plays here: where to look for it
      acts.append(ext("https://www.youtube.com/results?search_query=" + encodeURIComponent([a.artist, a.album].filter(Boolean).join(" ")), "Find on YouTube", "btn small"));
      acts.append(el("button", { class: "btn small", type: "button", onclick: () => findSpotify(g, a) }, "Find on Spotify"));
    }
    if (a.bandcamp) acts.append(ext(a.bandcamp, "Bandcamp", "link small"));
    if (a.rym) acts.append(ext(a.rym, a.rym_search ? "Search RYM" : "RYM", "link small"));
    acts.append(starBtn(keyA(g, a), "“" + (a.album || "Untitled") + "”", (PHONE ? "iconBtn" : "btn icon bare") + " rymFav", () => favA(g, a)));
    const row = el("article", { class: "rymAlbum" + (state.player && state.player.a === a ? " on" : "") }, artNode(a), info, acts);
    row.dataset.key = keyA(g, a);
    return row;
  }
  function aboutAlbum(slug, key) { // for the album's own page (app.js): its cover, rating and where it plays, and its heart; null until its genre's albums are here
    const g = state.pack && state.pack.genres.find(x => x.slug === slug), a = g && !g._lazy && g.albums.find(x => keyA(g, x) === key); if (!a) return null;
    const box = albumRow(g, a), star = box.querySelector(".rymFav");
    star.className = "btn icon bare fav rymFav"; box.className = "rymAlbum rymAbout"; box._a = a; delete box.dataset.key;
    box.querySelectorAll(".rymATitle, .rymAArtist").forEach(x => x.remove());
    return { box, star };
  }


  // ---------- YouTube albums: where the player is, through the messages YouTube's embedded player sends (its iframe
  // API, without its script), and where each song starts: the video's chapters, or the playlist's songs one after
  // another (data/rym-yt.js, made by work/rym-pilot/ytmarks.py, loaded the first time an album plays from YouTube).
  const ytParts = {}, ytAsked = {}, YT_SHARDS = 32, YT_V = "20261209a"; // YT_V: change it when ytmarks.py writes new marks
  const ytKey = a => a.youtube.list || a.youtube.id;
  const ytShard = k => [...k].reduce((n, c) => n + c.charCodeAt(0), 0) % YT_SHARDS; // as ytmarks.py splits them
  function loadYtMarks(a) { // the one small file this album's marks are in
    const n = ytShard(ytKey(a));
    if (ytParts[n]) return Promise.resolve(ytParts[n]);
    return ytAsked[n] || (ytAsked[n] = new Promise(ok => {
      const s = document.createElement("script"), done = () => { ytParts[n] = (window.RYM_YT || {})[n] || { v: {}, l: {} }; ok(ytParts[n]); };
      s.src = "data/rym-yt/" + String(n).padStart(2, "0") + ".js" + (location.protocol === "file:" ? "" : "?v=" + YT_V);
      s.async = true; s.onload = done; s.onerror = () => { s.remove(); done(); };
      document.head.append(s);
    }));
  }
  const ytSend = (p, func, args = []) => { try { p.frame.contentWindow.postMessage(JSON.stringify({ event: "command", func, args }), "*"); } catch {} };
  const LATE = "Press play on the video to start";
  function ytListen(p) {
    setTimeout(() => { if (state.player === p && p.playing && (!p.yt.heard || p.yt.state === -1 || p.yt.state === 5)) { p.playing = false; note(p, LATE); } }, 30000); // it never started: the bar doesn't say it plays // asks the player to report, again until it does
    let n = 0;
    const ask = () => {
      if (state.player !== p || p.yt.heard || n++ > 40) return;
      try { p.frame.contentWindow.postMessage(JSON.stringify({ event: "listening", id: "rym", channel: "widget" }), "*"); } catch {}
      ytSend(p, "addEventListener", ["onError"]); // told only to those who ask
      setTimeout(ask, 250);
    };
    p.frame.addEventListener("load", () => { n = 0; ask(); });
    if (vol != null) setTimeout(() => ytSend(p, "setVolume", [vol]), 1200);
  }
  addEventListener("message", e => {
    const p = state.player;
    if (!p || p.type !== "youtube" || !p.frame || e.source !== p.frame.contentWindow) return;
    let d; try { d = typeof e.data === "string" ? JSON.parse(e.data) : e.data; } catch { return; }
    if (!d || typeof d !== "object") return;
    const y = p.yt; y.heard = true;
    const i = d.info;
    if (d.event === "onReady") ytSend(p, p.hush ? "pauseVideo" : "playVideo");
    if (d.event === "onError") return ytBad(p);
    if (!i || typeof i !== "object") return;
    if (typeof i.currentTime === "number") { y.t = i.currentTime; y.at = performance.now(); }
    if (typeof i.duration === "number" && i.duration > 0) y.d = i.duration;
    if (Array.isArray(i.playlist) && i.playlist.length) y.ids = i.playlist;
    if (typeof i.playlistIndex === "number" && i.playlistIndex >= 0 && i.playlistIndex !== y.idx) { y.idx = i.playlistIndex; y.d = 0; y.t = typeof i.currentTime === "number" ? i.currentTime : 0; y.at = performance.now(); }
    if (i.videoData && i.videoData.title) y.title = i.videoData.title;
    if (typeof i.playerState === "number") {
      y.state = i.playerState;
      if (i.playerState === 2) p.hush = false;
      if (i.playerState === 1 && p.hush) { p.hush = false; return ytSend(p, "pauseVideo"); } // paused while it was still loading: it stays quiet
      const on = i.playerState === 1 || i.playerState === 3;
      if (i.playerState === 1) { bad = 0; if (p.msg === LATE) p.msg = ""; }
      if (i.playerState !== -1 && on !== p.playing) { p.playing = on; announce(); }
      if (i.playerState === 0 && (!y.ids || (y.idx || 0) >= y.ids.length - 1)) albumOver(p); // the video, or the playlist's last one, ended
    }
    if (y.want != null && y.idx === y.want.i && y.d > 0) { ytSend(p, "seekTo", [y.want.t, true]); y.t = y.want.t; y.at = performance.now(); y.want = null; }
    const s = songNow(p); if (s && s.key !== y.song) { y.song = s.key; announce(); }
  });
  let bad = 0; // videos in a row that wouldn't play
  function ytBad(p) { // YouTube won't play this one here (taken down, or not allowed outside YouTube): the playlist's next, else the next album
    const y = p.yt, n = y.ids ? y.ids.length : 0;
    if (n && (y.idx || 0) < n - 1) { if ((y.skips = (y.skips || 0) + 1) < n) return ytSend(p, "nextVideo"); }
    p.playing = false; note(p, "YouTube won't play this album here");
    if (++bad < 6) setTimeout(() => { if (state.player === p && !p.playing) albumOver(p); }, 1500);
  }
  function ytTimeline(p) { // the album as one line: { songs: [{ at, title }], total, pos } in seconds
    const a = p.a, y = p.yt, m = ytParts[ytShard(ytKey(a))] || { v: {}, l: {} };
    const live = y.t + (p.playing && y.state === 1 && y.at ? (performance.now() - y.at) / 1000 : 0);
    if (a.youtube.list) {
      const songs = m.l[a.youtube.list];
      if (songs && songs.length > 1 && (!y.ids || y.ids.length === songs.length)) {
        let at = 0; const out = songs.map(([len, title]) => { const s = { at, title: bare(title), len }; at += len || 0; return s; });
        const idx = y.idx || 0, start = out[idx] ? out[idx].at : 0, len = y.d || (out[idx] && out[idx].len) || 0;
        return { songs: out, total: at, pos: start + Math.min(live, len || live), whole: true };
      }
      const n = y.ids ? y.ids.length : 0; // no list of songs: the song playing is the line, and the bar says which
      return { songs: [], total: y.d || 0, pos: Math.min(live, y.d || live), of: n, idx: y.idx || 0 };
    }
    const marks = m.v[a.youtube.id] || [];
    return { songs: marks.map(([at, title]) => ({ at, title: bare(title) })), total: y.d || 0, pos: Math.min(live, y.d || live) };
  }
  function songNow(p) { // the song playing: { n, of, title, key }
    if (p && p.type === "spotify" && p.songs && p.songIdx != null) { const t = p.songs[p.songIdx]; return { n: p.songIdx + 1, of: p.songs.length, title: t.name, key: p.songIdx }; }
    if (!p || p.type !== "youtube" || !p.yt) return null;
    const tl = ytTimeline(p);
    if (tl.songs.length) {
      let i = 0; while (i + 1 < tl.songs.length && tl.songs[i + 1].at <= tl.pos + .25) i++;
      return { n: i + 1, of: tl.songs.length, title: tl.songs[i].title, key: i };
    }
    if (tl.of > 1) return { n: tl.idx + 1, of: tl.of, title: p.yt.title || "", key: tl.idx + "|" + (p.yt.title || "") };
    return null;
  }
  function progress() { // for the website's bar: where the album is, its songs, and seeking
    const p = state.player;
    if (!p || p.type !== "youtube" || !p.yt || !p.yt.heard) return null;
    const tl = ytTimeline(p);
    if (!(tl.total > 0)) return null;
    return { pos: Math.max(0, Math.min(tl.total, tl.pos)), dur: tl.total, marks: tl.songs.slice(1).map(s => s.at), songs: tl.songs, song: songNow(p) };
  }
  function seek(sec) {
    const p = state.player; if (!p || p.type !== "youtube" || !p.yt) return;
    const tl = ytTimeline(p);
    if (tl.whole) { // a playlist as one line: to the song, then into it
      let i = 0; while (i + 1 < tl.songs.length && tl.songs[i + 1].at <= sec) i++;
      const into = Math.max(0, sec - tl.songs[i].at);
      if (i === (p.yt.idx || 0)) { ytSend(p, "seekTo", [into, true]); p.yt.t = into; p.yt.at = performance.now(); }
      else { p.yt.want = { i, t: into }; ytSend(p, "playVideoAt", [i]); }
    } else { ytSend(p, "seekTo", [sec, true]); p.yt.t = sec; p.yt.at = performance.now(); }
    announce();
  }
  let vol = null;
  function volume(v) { vol = Math.round(Math.max(0, Math.min(1, v)) * 100); const p = state.player; if (p && p.type === "youtube" && p.frame) ytSend(p, "setVolume", [vol]); }
  const bare = t => String(t || "").replace(/^\s*\d{1,2}\s*(?:[.)\-–—:]\s*)+/, "").trim().replace(/^"(.+)"$/, "$1"); // "01. Song": the bar numbers it
  function songList(p) { // the phone: a line for the album, as the website's bar has, and its songs, each a press away
    const box = el("ol", { class: "rymSongs" }), seekr = el("input", { type: "range", min: 0, max: 1000, value: 0, class: "rymSeek", "aria-label": "Position in the album" }), time = el("span", { class: "rymTime" });
    let dragging = false;
    const zone = el("div", { class: "scrub" }, seekr), toAt = v => { const pr = progress(); if (pr) seek(v / 1000 * pr.dur); };
    if (window.Scrub) window.Scrub(zone, seekr, { can: () => !!progress(), move: v => { dragging = true; seekr.value = v; }, go: toAt, end: () => { dragging = false; } }); // the phone: only a sideways drag or a tap moves it, never a scroll
    seekr.addEventListener("input", () => { if (!window.Scrub) dragging = true; });
    seekr.addEventListener("change", () => { dragging = false; toAt(+seekr.value); }); // keyboard and screen readers
    const sb = (d, label, path) => { const b = el("button", { type: "button", class: "rymSkip", "aria-label": label, title: label, onclick: () => skipSong(d) }); b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}" fill="currentColor"/></svg>`; return b; };
    const back = sb(-1, "Previous song", "M11.5 6.5v11L4 12zM20 6.5v11L12.5 12z"), on = sb(1, "Next song", "M4 6.5v11l7.5-5.5zM12.5 6.5v11L20 12z");
    const bar = el("div", { class: "rymYtBar", hidden: true }, back, zone, on, time), wrap = el("div", {}, bar, box);
    const fill = () => {
      if (state.player !== p) return;
      const pr = progress(); bar.hidden = !pr;
      const marked = !!(pr && pr.songs.length > 1); back.hidden = on.hidden = !marked; if (marked && pr.song) on.disabled = pr.song.n >= pr.song.of;
      if (pr) { if (!dragging) seekr.value = Math.round(pr.pos / pr.dur * 1000); time.textContent = clock(pr.pos) + " / " + clock(pr.dur); seekr.style.setProperty("--at", (pr.pos / pr.dur * 100).toFixed(2) + "%"); seekr.style.setProperty("--marks", pr.marks.map(m => `linear-gradient(var(--base),var(--base)) ${(m / pr.dur * 100).toFixed(2)}% 50% / 2px 100% no-repeat`).join(",") || "none"); }
      const tl = ytTimeline(p), now = songNow(p);
      if (!tl.songs.length) { box.hidden = true; return; }
      box.hidden = false;
      if (box.childElementCount !== tl.songs.length) box.replaceChildren(...tl.songs.map((s, i) => el("li", {}, el("button", { type: "button", onclick: () => seek(s.at) }, el("span", { class: "n" }, String(i + 1)), el("span", { class: "t" }, s.title || "Song " + (i + 1)), el("span", { class: "d" }, clock(s.at))))));
      [...box.children].forEach((li, i) => li.classList.toggle("on", !!now && now.n === i + 1));
    };
    p.fill = fill;
    return wrap;
  }
  const clock = s => Math.floor(s / 3600) ? Math.floor(s / 3600) + ":" + String(Math.floor(s / 60) % 60).padStart(2, "0") + ":" + String(Math.floor(s % 60)).padStart(2, "0") : Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");

  // ---------- the album player. Website: in the player bar at the bottom, like every other mode's songs: Spotify's or
  // Deezer's player as the bar's card, YouTube's video at the bar's left; its buttons step through the genre's albums.
  // Phone: at the top of the genre's page, and Spotify albums go straight to the Spotify app.
  const pick = a => a.spotify && a.spotify.id && a.spotify_playable !== false ? "spotify" : ytOf(a) ? "youtube" : a.deezer && a.deezer.id ? "deezer" : null;
  const playableIn = g => g ? g.albums.filter(canPlay) : [];
  const dock = () => (window.EN_DOCK && !PHONE ? window.EN_DOCK : null);
  // phone: the album plays on the Now screen (state.onNow, in the box app.js hands over with setHost), or on the genre's page
  let nowNext = false, nowBox = null;
  function playerBox() { return PHONE ? (state.onNow ? nowBox : state.mount && state.mount.player) : $("rymCard"); }
  function clearDock() {
    const d = dock(); if (!d) return;
    const c = $("rymCard"); if (c) { c.replaceChildren(); c.className = ""; }
    const v = $("ytCard"); if (v) { const x = v.querySelector(".rymYtv"); if (x) x.remove(); v.hidden = true; }
    d.card(false);
  }
  function stopPlayer(quiet) {
    if (state.player && state.player.ctl) try { state.player.ctl.destroy(); } catch {}
    if (state.player && state.player.tick) clearInterval(state.player.tick);
    if (state.player && state.player.kick) clearTimeout(state.player.kick);
    if (state.player && state.player.endT) clearTimeout(state.player.endT);
    if (state.player && state.player.watch) clearInterval(state.player.watch);
    if (state.player) state.last = { g: state.player.g, a: state.player.a, type: state.player.type, onNow: state.onNow };
    state.player = null;
    if (PHONE) { for (const box of [nowBox, state.mount && state.mount.player]) if (box) { box.replaceChildren(); box.hidden = true; } }
    else clearDock();
    for (const r of document.querySelectorAll(".rymAlbum.on")) r.classList.remove("on");
    if (!quiet) announce();
  }
  function announce() { // tells the player bar (app.js) and the genre's panel what is playing
    const p = state.player, l = p || state.last, g = l && l.g, list = playableIn(g), i = l ? list.indexOf(l.a) : -1;
    const now = l && l.g ? { slug: g.slug, genre: g.name, album: l.a.album || "", artist: l.a.artist || "", type: l.type, playing: !!(p && p.playing), msg: (p && p.msg) || state.flash || "",
      color: (enGenre(g) || {}).color || "", prev: i > 0, next: i < list.length - 1 || !!state.onNext || othersTo(g).length > 0, song: p ? songNow(p) : null, heart: heart() } : null;
    state.now = now;
    dispatchEvent(new CustomEvent("rym-now", { detail: now }));
    if (PHONE) markList();
    syncFace();
  }
  function say(title, note, ...rest) { // phone: a line at the top of the genre's page
    const box = playerBox(); if (!box) return;
    const stop = el("button", { class: "btn icon bare rymStop", type: "button", "aria-label": "Stop", title: "Stop", onclick: () => stopPlayer() }, ic("x"));
    box.replaceChildren(el("div", { class: "rymPlayHead" }, el("div", {}, el("strong", {}, title), note ? el("small", {}, note) : null), stop), ...rest);
    box.hidden = false;
  }
  // ---------- the bar's heart: keeps what is playing. With Spotify linked, the song playing (or, before one is known,
  // the album) goes to the Spotify library; otherwise the album goes to the favorites here, and the toast says why.
  const SL = () => window.SpotifyLink || null;
  const spLinked = () => !!(SL() && SL().linked && SL().linked() && SL().saveUri);
  const saveUriOf = p => p && p.a.spotify && p.a.spotify.id ? (p.type === "spotify" && p.track) || "spotify:album:" + p.a.spotify.id : "";
  function checkSaved(p) {
    const u = saveUriOf(p); if (!u || !spLinked()) return;
    SL().checkUri(u).then(() => { if (state.player === p || state.last === p) announce(); }, () => {});
  }
  function heart() { // what the bar's heart shows: { on, title }
    const p = state.player || state.last; if (!p) return { on: false, title: "Nothing playing", off: true };
    const u = saveUriOf(p), what = u.includes(":track:") ? "the song playing to your Liked Songs" : "this album to Your Library (Albums)";
    if (u && spLinked() && saving.has(u)) return { on: isFav(keyA(p.g, p.a)), title: "Saving…", off: true };
    const kept = isFav(keyA(p.g, p.a)) && !songLeft(p);
    return { on: kept, title: kept ? "In your Library. Press to take it out" : "Keep this album in your Library" + (u && spLinked() ? ", and save " + what : songLeft(p) ? ", and save the song playing to your Liked Songs" : "") + " (S)" };
  }
  const saving = new Set();
  const ytSong = p => { const s = p.type === "youtube" && spLinked() && SL().like && songNow(p); return s && s.title ? { track: s.title, artist: p.a.artist || "" } : null; }; // a song on YouTube, looked up on Spotify when it is liked
  function songLeft(p) { // the song playing isn't in Liked Songs yet: the heart isn't full, so each song of a kept album can be liked
    if (!spLinked()) return false;
    const u = saveUriOf(p); if (u.includes(":track:")) return !SL().savedUri(u);
    const s = ytSong(p); return !!s && !SL().isLiked(s);
  }
  async function saveNow(onlyAdd) { // onlyAdd: the S key, which never takes anything out
    const p = state.player || state.last; if (!p) return;
    const S = SL(), u = saveUriOf(p), toast = (m, bad) => S && S.toast ? S.toast(m, bad) : null;
    const kept = isFav(keyA(p.g, p.a)), was = kept && !songLeft(p), yt = ytSong(p); if (was && onlyAdd) return toast("Already in your Library."); if (was || !kept) favA(p.g, p.a);
    if (!was && yt && !SL().isLiked(yt)) { toast("Kept in your Library."); await SL().like(yt); return announce(); }
    if (!was && u && spLinked() && !saving.has(u) && !S.savedUri(u)) {
      const song = p.songs && p.songs.find(t => t.uri === u);
      saving.add(u); announce();
      try {
        if (u.includes(":track:")) await S.like({ track: song ? song.name : "The song playing", artist: p.a.artist || "", track_id: u.slice(14) }); // says how it went, and tries again later when Spotify can't be reached
        else { await S.saveUri(u); toast("Kept in your Library, and saved the album “" + (p.a.album || "Untitled") + "” in Spotify. Spotify didn't say which song was playing, so none went to Liked Songs."); }
      }
      catch (e) { toast((e && e.message) || "Kept in your Library, but Spotify didn't save it.", true); }
      saving.delete(u); announce();
      return;
    }
    if (was) return toast("Taken out of your Library.");
    if (p.type !== "spotify" || spLinked()) return toast("Kept in your Library.");
    toast(p.preview
      ? "Kept in your Library. Spotify plays only previews here, so its card isn't logged in and its + can't save. Log in to Spotify in this browser, or link your account in Settings so this heart saves to Spotify."
      : "Kept in your Library. To save to Spotify from this heart, link your account in Settings; the + on the Spotify card saves only when it is logged in.");
  }
  function note(p, msg) { if (state.player === p) { p.msg = msg; announce(); } }
  function play(g, a, type) {
    type = type || pick(a); if (!type) return;
    stopPlayer(true);
    state.onNow = PHONE && !!nowBox; nowNext = false; // the phone: every album plays on the Now screen, and goes on whatever you open
    if (window.EN_MUSIC) window.EN_MUSIC.pause();
    if (window.EN_REALM && window.EN_REALM.pause) window.EN_REALM.pause(); // one sound at a time: a realm's sound stops when an album starts
    const title = (a.artist ? a.artist + " — " : "") + (a.album || "");
    const links = el("p", { class: "rymPlayLinks" },
      a.spotify && a.spotify.id ? ext("https://open.spotify.com/album/" + a.spotify.id, "Spotify") : null,
      ytOf(a) ? ext(ytUrl(a.youtube), "YouTube") : null,
      a.deezer && a.deezer.id ? ext("https://www.deezer.com/album/" + a.deezer.id, "Deezer") : null,
      a.bandcamp ? ext(a.bandcamp, "Bandcamp") : null,
      a.rym ? ext(a.rym, "RYM") : null);
    const p = mark(g, a, type);
    const allow = "autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture";
    if (type === "spotify" && IN_APP) { // the phone: straight into the Spotify app, from the first song when Spotify is linked
      const url = "https://open.spotify.com/album/" + a.spotify.id, out = () => dispatchEvent(new CustomEvent("rym-external", { detail: { url } }));
      if (!(window.Sp && window.Sp.playAlbum)) { say(title, "Opened in Spotify", links); return out(); }
      if (joining) return say(title, "Plays in the Spotify app", links); // it plays there already: only the screen was made new
      say(title, "Starting in Spotify…", links);
      window.Sp.playAlbum(a.spotify.id).then(
        () => { if (state.player === p) say(title, "Plays in the Spotify app", links); },
        e => { if (state.player !== p) return; p.playing = false; announce(); say(title, (e && e.message) || "Opened in Spotify", links); out(); }); // not playing until Spotify says so
      return;
    }
    const ytSrc = () => (a.youtube.list ? "https://www.youtube.com/embed/videoseries?list=" + a.youtube.list + "&" : "https://www.youtube.com/embed/" + a.youtube.id + "?") + "autoplay=1&rel=0&enablejsapi=1";
    if (type === "youtube") {
      const frame = el("iframe", { src: ytSrc(), loading: "eager", allow, allowfullscreen: true, referrerpolicy: "strict-origin-when-cross-origin", title: "YouTube player" }); // YouTube refuses to play without knowing the site
      p.frame = frame; p.yt = { t: 0, d: 0, at: 0, idx: 0, state: -1, heard: false };
      ytListen(p);
      loadYtMarks(a).then(() => { if (state.player === p) { announce(); if (p.fill) p.fill(); } });
      if (PHONE) { say(title, a.youtube.list ? "The album's playlist on YouTube" : "If the video won't play, open it on YouTube", el("div", { class: "rymYt" }, frame), songList(p), links); p.tick = setInterval(() => p.fill && p.fill(), 1000); }
      else { const v = $("ytCard"); v.append(el("div", { class: "rymYtv" }, frame)); v.hidden = false; }
      return;
    }
    if (type === "deezer") {
      const frame = el("iframe", { src: "https://widget.deezer.com/widget/auto/album/" + a.deezer.id + "?autoplay=true&tracklist=false", height: PHONE ? "152" : "80", loading: "eager", allow, title: "Deezer album player" });
      p.msg = "Deezer: whole tracks when logged in to Deezer here, else previews";
      if (PHONE) say(title, p.msg, frame, links);
      else { const c = $("rymCard"); c.className = "on"; c.replaceChildren(frame); dock().card(true); }
      announce();
      return;
    }
    // Spotify: its player made with Spotify's iFrame API and told to play from the first song once ready
    const host = PHONE ? el("div", { class: "rymSp" }) : $("rymCard"), spot = el("div");
    host.replaceChildren(spot);
    if (PHONE) say(title, "Starting… Whole tracks if you are logged in to Spotify here, else previews", host, links);
    else { host.className = "on"; dock().card(true); }
    if (!(window.SpotifyEmbed && window.SpotifyEmbed.api && window.SpotifyEmbed.supported)) {
      host.replaceChildren(el("iframe", { src: "https://open.spotify.com/embed/album/" + a.spotify.id + "?utm_source=generator&theme=0", height: PHONE ? "152" : "80", loading: "eager", allow, title: "Spotify album player" }));
      return;
    }
    note(p, "Starting…");
    const noCard = () => { // Spotify's player can't come up (blocked, or no connection): the same album from elsewhere, or a word about it
      if (state.player !== p || p.begun || p.kickEnd || !p.playing) return;
      const other = ytOf(a) ? "youtube" : a.deezer && a.deezer.id ? "deezer" : "";
      if (other && navigator.onLine) { play(g, a, other); return note(state.player, "Spotify's player didn't load, so this comes from " + (other === "youtube" ? "YouTube" : "Deezer")); }
      p.playing = false; p.stalled = true; note(p, navigator.onLine ? "Spotify's player didn't load. Press play to try again" : "No internet connection. Press play when it is back");
    };
    setTimeout(noCard, 15000); // it loaded, but never said it was ready
    window.SpotifyEmbed.api().then(A => {
      if (state.player !== p) return;
      A.createController(spot, { uri: "spotify:album:" + a.spotify.id, width: "100%", height: PHONE ? 152 : 80, theme: "dark" }, c => {
        if (state.player !== p) { try { c.destroy(); } catch {} return; }
        p.ctl = c;
        const f = host.querySelector("iframe"); if (f) { f.title = "Spotify album player"; f.loading = "eager"; }
        // Spotify's player drops play() while the album is still loading ("no list was loaded"), so it is asked
        // again now and then until the album begins, for up to 8 seconds; then the card's own button is needed.
        const kick = (wait, n = 0) => { clearTimeout(p.kick); p.kick = setTimeout(() => {
          if (state.player !== p || p.begun || !p.playing) return;
          if (Date.now() > p.kickEnd) { p.playing = false; note(p, "Press play on the Spotify card to start"); return; }
          c.play(); kick(Math.min(1500, 400 + n * 200), n + 1);
        }, wait); };
        p.restart = () => { p.playing = true; p.msg = "Starting…"; p.kickEnd = Date.now() + 8000; kick(0); };
        // Spotify's card can say it plays while nothing is heard: stuck loading, or a play() it quietly dropped. While
        // it plays, its time moves about once a second; when it hasn't moved for 6 s it is asked to go on, and after
        // 12 s the bar stops saying "playing" and the next press of play makes the card again.
        p.moved = Date.now(); p.lastPos = -1;
        p.watch = setInterval(() => {
          if (state.player !== p) return clearInterval(p.watch);
          if (!p.playing || !p.begun || p.stalled) return;
          const idle = Date.now() - p.moved;
          if (idle > 12000) { p.playing = false; p.stalled = true; note(p, "Spotify stopped answering. Press play to start it again"); }
          else if (idle > 6000 && !p.nudged) { p.nudged = true; try { c.resume(); } catch {} }
        }, 1000);
        c.addListener("ready", () => { if (state.player !== p) return; p.kickEnd = Date.now() + 8000; kick(0); });
        c.addListener("error", e => { const m = String((e.data && e.data.message) || ""); if (state.player === p && !p.begun && /no list|not loaded|cannot perform/i.test(m)) kick(300); });
        const heard = u => { if (state.player !== p || !/^spotify:track:/.test(u || "") || u === p.track) return; p.track = u; checkSaved(p); announce(); }; // the song playing, for the heart
        // Spotify's album player names only the album, not the song in it, so the heart would save the album. With
        // Spotify linked, the album's songs are fetched and the one playing is told by its length, in album order.
        if (spLinked() && SL().albumTracks) SL().albumTracks(a.spotify.id).then(t => { if (state.player === p && t.length) { p.songs = t; if (p.at) whichSong(p, { duration: p.at.dur, position: p.at.pos }); } }, () => {});
        c.addListener("playback_started", e => { const d = e.data || {}; if (state.player !== p) return; if (!p.begun) p.moved = Date.now(); p.begun = true; clearTimeout(p.kick); heard(d.playingURI); });
        c.addListener("playback_update", e => {
          const d = e.data || {}; if (state.player !== p) return;
          if (d.playingURI && (!d.isPaused || d.isBuffering)) { if (!p.begun) p.moved = Date.now(); p.begun = true; clearTimeout(p.kick); } // starting: asking again could start it over (the first "buffering", with no song yet, isn't a start)
          if (!d.isPaused && d.playingURI && (d.position || 0) !== p.lastPos) { if (p.lastPos >= 0 || d.position > 0) { p.moved = Date.now(); p.nudged = false; if (p.stalled) { p.stalled = false; p.msg = ""; } } p.lastPos = d.position || 0; }
          heard(d.playingURI); whichSong(p, d);
          if (!p.begun) return; // until it starts, "paused" only means the album is still loading
          if (!d.isPaused) { p.byHand = false; clearTimeout(p.endT); }
          const was = p.at; p.at = { pos: d.position || 0, dur: d.duration || 0, u: d.playingURI };
          // the album's last song ran out: Spotify stops there (between songs it goes straight on), so the next album follows
          if (d.isPaused && !p.byHand && was && was.dur > 0 && was.pos >= was.dur - 2000 && (!d.position || d.position >= (d.duration || was.dur) - 1500))
            { clearTimeout(p.endT); p.endT = setTimeout(() => { if (state.player === p && !p.playing && !p.byHand) albumOver(p); }, 1500); }
          const on = !d.isPaused && !p.stalled, prev = on && d.position > 0 ? !!(d.duration && d.duration <= 30500) : !!p.preview;
          const msg = on && d.position > 0 ? (prev ? "30-second previews: log in to Spotify in this browser for whole tracks" : "") : p.msg;
          if (on && !p.playing) p.moved = Date.now();
          if (on !== p.playing || msg !== p.msg || prev !== p.preview) { p.playing = on; p.msg = msg; p.preview = prev; announce(); if (PHONE) { const n = playerBox() && playerBox().querySelector(".rymPlayHead small"); if (n) n.textContent = msg || "Playing"; } }
        });
      });
    }, noCard);
  }
  function whichSong(p, d) { // the song playing in a Spotify album, from its length: { i } into p.songs
    if (!p.songs || !d || !(d.duration > 31000) || /^spotify:track:/.test(p.track || "") && !p.songs.some(t => t.uri === p.track)) return; // previews all last 30 s
    const near = t => !!t && Math.abs(t.ms - d.duration) <= 1500, was = p.songIdx == null ? -1 : p.songIdx;
    const anew = d.duration !== p.songMs || (p.songPos > d.duration - 5000 && (d.position || 0) < 5000); // a new song: another length, or the same length from the top
    p.songPos = d.position || 0;
    if (!anew && was >= 0) return;
    let i = -1;
    if (was >= 0 && near(p.songs[was + 1]) && anew) i = was + 1;
    else if (was >= 0 && near(p.songs[was])) i = was;
    else i = p.songs.findIndex(near);
    p.songMs = d.duration;
    if (i < 0 || i === was) return;
    p.songIdx = i; p.track = p.songs[i].uri; checkSaved(p); announce();
  }
  const inSpotify = () => { const p = state.player; return p && p.type === "spotify" && IN_APP ? p : null; }; // an album the Spotify app plays: app.js watches it there
  function spotifyIs(on) { const p = inSpotify(); if (p && p.playing !== on) { p.playing = on; announce(); } }
  function albumOver(p) { // an album played to its end: with Keep playing on (the bar's setting, R), the genre's next album
    if (state.player !== p || p.over) return; p.over = true;
    let keep = true; try { keep = !/^(0|false)$/.test(localStorage.getItem("en-keep")); } catch {} // the phone keeps it as true or false
    if (state.onNext && state.onNext(p.g, p.a, keep)) return; // What plays next
    const list = playableIn(p.g), a = list[list.indexOf(p.a) + 1];
    if (keep && !a && moveOn(p.g, true)) return; // the genre's last album: on to another RYM genre
    if (!keep || !a) { p.playing = false; note(p, a ? "Album over. Keep playing is off (R)" : "That was the genre's last album here"); return; }
    nowNext = !!state.onNow; play(p.g, a);
  }
  // when a genre runs out, another RYM genre from the list shown (never Every Noise's), one not yet played this time if there is one
  const movedFrom = new Set();
  const othersTo = g => (state.list.length ? state.list : results()).filter(x => x._play > 0 && x !== g);
  const HEARD = ["electric", "bouncy", "energy", "dynamics", "instrumental"];
  function nearest(g, pool) { // the dozen that sound most like it, by the scores of Every Noise's genre of the same name; all of them when it has none
    const a = enGenre(g); if (!a || a.energy == null) return pool;
    const far = pool.map(x => [x, enGenre(x)]).filter(([, b]) => b && b !== a).map(([x, b]) => [x, HEARD.reduce((s, k) => s + (a[k] - b[k]) ** 2, 0)]).sort((x, y) => x[1] - y[1]).slice(0, 12).map(x => x[0]);
    return far.length ? far : pool;
  }
  function moveOn(g, byItself) { // byItself: its last album ended, rather than Next pressed
    if (state.genreEnd) return state.genreEnd(g, byItself) !== false; // the phone picks it, by its Shuffle-picks-from choice
    const pool = othersTo(g); if (!pool.length) return false;
    movedFrom.add(g.slug);
    const fresh = pool.filter(x => !movedFrom.has(x.slug)), from = nearest(g, fresh.length ? fresh : pool), n = from[Math.floor(Math.random() * from.length)];
    if (!fresh.length) movedFrom.clear();
    if (SL() && SL().toast) SL().toast(`That was ${g.name}'s last album. On to ${n.name}.`);
    nowNext = !!state.onNow;
    full(n).then(() => { play(n, playableIn(n)[0]); if (state.onHop) state.onHop(n.slug, g.slug, byItself); }, fullFail); // app.js shows its page
    const row = rowAt(n.slug); if (row) row.scrollIntoView({ block: "nearest" });
    return true;
  }
  function mark(g, a, type) {
    const p = state.player = { g, a, type, playing: true, msg: "" };
    for (const r of document.querySelectorAll(".rymAlbum")) r.classList.toggle("on", r._a === a);
    if (PHONE && !state.onNow) { const box = playerBox(); if (box) box.scrollIntoView({ block: "nearest" }); }
    announce();
    return p;
  }
  function playGenre(g, hop) { // its top album that plays here
    if (g._lazy) { if (!g._play) return false; full(g).then(() => playGenre(g, hop), fullFail); return true; }
    const a = playableIn(g)[0];
    if (!a) return false;
    if (!PHONE && state.genre !== g.slug && !(pane && pane.g === g)) select(g.slug, hop); // the phone's Now screen has it
    play(g, a);
    return true;
  }
  function toggle() { // the player bar's play button, Space
    const p = state.player;
    if (!p) {
      const l = state.last, g = state.genre && state.pack.genres.find(x => x.slug === state.genre);
      if (l && (!g || l.g === g)) { nowNext = !!l.onNow; return play(l.g, l.a, l.type); }
      if (g && playGenre(g)) return;
      return shuffle();
    }
    if (p.ctl && !p.begun && p.restart) { // Spotify's album hasn't started yet: stop asking, or ask again
      if (p.playing) { p.playing = false; clearTimeout(p.kick); try { p.ctl.pause(); } catch {} } else p.restart();
      announce(); return;
    }
    if (p.stalled) return play(p.g, p.a, p.type); // Spotify's card stopped answering: a new one
    if (p.ctl) { p.playing = !p.playing; p.byHand = !p.playing; if (p.playing) { p.moved = Date.now(); p.nudged = false; } p.ctl.togglePlay(); announce(); return; } // the state first: Spotify can answer before togglePlay returns
    if (p.type === "spotify" && IN_APP && window.Sp && window.Sp.remote) { // the album plays in the Spotify app: pause or go on there
      (p.playing ? window.Sp.remote.pause() : window.Sp.remote.resume()).catch(e => note(p, (e && e.message) || "Spotify didn't answer"));
      p.playing = !p.playing; announce(); return;
    }
    if (p.type === "youtube" && p.frame && p.frame.contentWindow) {
      p.frame.contentWindow.postMessage(JSON.stringify({ event: "command", func: p.playing ? "pauseVideo" : "playVideo", args: [] }), "*");
      p.playing = !p.playing; p.hush = !p.playing && p.yt.state !== 1 && p.yt.state !== 2; announce(); return;
    }
    stopPlayer(); // Deezer's player can't be paused from outside: stop, and play again from the start
  }
  function skipSong(d) { // the lock screen's next and previous: a song on in the album, else the next album
    const pr = progress(), s = pr && pr.song;
    if (pr && s && pr.songs.length > 1) {
      const t = s.n - 1 + d;
      if (t >= 0 && t < pr.songs.length) return seek(pr.songs[t].at);
      if (d < 0) return seek(0);
    }
    step(d);
  }
  function step(d) { // the previous or next album in the genre that plays here
    const l = state.player || state.last; if (!l) return;
    if (d > 0 && state.onNext && state.onNext(l.g, l.a)) return;
    const list = playableIn(l.g), a = list[list.indexOf(l.a) + d];
    if (a) { nowNext = !!(state.player ? state.onNow : l.onNow); play(l.g, a); }
    else if (d > 0) moveOn(l.g); // past the genre's last album: another RYM genre
  }
  function shuffle() { // a random genre from the list, and its top album
    const pool = (state.list.length ? state.list : results()).filter(g => g._play > 0 && g.slug !== state.genre);
    if (!pool.length) return;
    const g = pool[Math.floor(Math.random() * pool.length)];
    playGenre(g, true);
    const row = rowAt(g.slug);
    if (row) row.scrollIntoView({ block: "nearest" });
  }
  function tellFind(title, msg, extra) { // phone: on the page; website: in the player bar
    if (PHONE) return say(title, msg, extra);
    state.flash = msg; announce(); state.flash = "";
  }
  async function findSpotify(g, a) {
    const p = spot(), title = (a.artist ? a.artist + " — " : "") + (a.album || "");
    stopPlayer(true); const me = state.last = { g, a, type: null };
    if (!p) return tellFind(title, "Spotify search isn't in this build.");
    if (!spotLinked(p)) return tellFind(title, PHONE ? "Link Spotify in Settings, then try again." : "Link Spotify in Settings, at the top right, then try again.");
    tellFind(title, "Looking on Spotify for this exact album…");
    const still = () => state.last === me && !state.player; // nothing else was started while Spotify answered
    try {
      const hit = await p.searchAlbum(a.artist, a.album, a.year);
      if (!hit || hit.playable === false) return still() && tellFind(title, hit ? "Spotify has it, but not playable here." : "Spotify has no album with this exact artist and title.", a.rym ? el("p", { class: "rymPlayLinks" }, ext(a.rym, a.rym_search ? "Search RYM" : "Open on RYM")) : null);
      Object.assign(a, { spotify: { id: hit.id, type: "album" }, spotify_playable: hit.playable, spotify_name: hit.name, spotify_artist: hit.artist, spotify_year: hit.year });
      remember(a, hit); // kept on this device, so the album has its Play button next time
      if (!a.art && hit.art) a.art = hit.art;
      derive(g);
      redraw(g);
      if (still()) play(g, a, "spotify");
    } catch (e) { if (still()) tellFind(title, e.message || "Spotify search failed."); }
  }

  // ---------- a genre's albums: the website's right-hand panel (the same face, play button and tabs as any genre's
  // panel), or the phone's page
  function renderAlbums(g) {
    const m = state.mount || state.page;
    const sub = [g._kind === "Chart" ? "RYM chart" : g._kind, g.capture ? "archived " + fmtDate(g.capture) : "", g._fetched ? "fetched " + g._fetched : "", g.n ? plural(g.n, "album") : "", g._play ? fmt(g._play) + " play here" : ""].filter(Boolean).join(" · ");
    // website: the page of a genre only RYM has, and of every genre while Only RYM is on. The same face and tabs as any
    // genre's page (app.js), without songs
    const go = el("button", { class: "playPill", type: "button", "aria-label": "Play", onclick: () => faceGo(g) }, ic("play"));
    const song = el("p", { class: "born" });
    m.face = { g, go, song };
    const near = window.EN_GENRES.rymNear(g), pills = (t, l) => l.length ? [el("h3", {}, t), el("div", { class: "pills" }, ...l.map(x => el("button", { type: "button", onclick: x.go }, x.name)))] : [];
    const panes = { albums: el("div", { class: "pane", id: "rymPane-albums", role: "tabpanel" }, ...albumsPane(g)),
      story: el("div", { class: "pane", id: "rymPane-story", role: "tabpanel" }, ...storyPane(g)),
      similar: el("div", { class: "pane", id: "rymPane-similar", role: "tabpanel" }, ...pills("Close to it on RYM", near.rym), ...pills("Close to it, with songs", near.en)) };
    const tabs = el("div", { class: "tabs", role: "tablist", "aria-label": "About this genre" }, ...[["albums", "Albums"], ["story", "Story"], ["similar", "Similar"]].map(([k, t]) =>
      el("button", { role: "tab", type: "button", id: "rymTab-" + k, "aria-controls": "rymPane-" + k, onclick: () => { state.tab = k; showTab(); } }, t)));
    function showTab() {
      for (const k of Object.keys(panes)) { panes[k].hidden = state.tab !== k; $("rymTab-" + k) && $("rymTab-" + k).setAttribute("aria-selected", String(state.tab === k)); }
    }
    const d = $("detail"), same = !d.hidden && d.dataset.rym === g.slug, top = same ? d.scrollTop : 0; // drawn again: where you were
    d.replaceChildren(el("div", { class: "face" }, window.EN_MUSIC.faceNav(closeGenre), el("p", { class: "what" }, "Genre"), el("h2", {}, g.name), el("p", { class: "born" }, sub),
      el("div", { class: "acts" }, go, starBtn(keyG(g), g.name, "btn icon bare fav rymFav", () => favG(g), () => twin(g) ? window.EN_GENRES.kept(twin(g)) : isFav(keyG(g)))), song), tabs, el("div", { class: "in rymIn" }, panes.albums, panes.story, panes.similar));
    d.hidden = false; d.dataset.rym = g.slug;
    document.body.dataset.detail = "";
    showTab(); syncFace(); d.scrollTop = top;
    if (g._lazy) full(g).then(() => { if (state.genre === g.slug) renderAlbums(g); }, () => { const w = $("rymPane-albums"); if (w && state.genre === g.slug) w.replaceChildren(el("p", { class: "quiet" }, "Couldn't load the albums. "), el("button", { class: "link", type: "button", onclick: () => renderAlbums(g) }, "Try again")); });
  }
  function albumList(g) {
    const list = el("div", { class: "rymList" });
    for (const a of g.albums) { const r = albumRow(g, a); r._a = a; list.append(r); }
    return { list, empty: el("div", { class: "rymEmpty" }, el("h3", {}, "Nothing archived for this genre"),
      el("p", {}, g.note || "The Wayback Machine has no chart, genre page or featured album for it."),
      fetchBox(g) || ext(genreUrl(g), "Open it on RYM", "btn")) };
  }
  const whence = g => (g.tier === "chart" ? "RateYourMusic's chart of the genre" : g.tier === "page" ? "The albums on RateYourMusic's page for the genre" : g.tier === "seed" ? "An album RateYourMusic featured for the genre" : "Albums for a genre of RateYourMusic's") + (g.capture ? ", archived " + fmtDate(g.capture) : "") + ".";
  function albumsPane(g) { // the genre's albums, under a line saying whose list it is and from when
    if (g._lazy) return [el("p", { class: "quiet" }, "Loading the albums…")];
    const { list, empty } = albumList(g);
    return g.albums.length ? [el("p", { class: "quiet rymWhence" }, whence(g) + " ", ext(genreUrl(g), "Open it on RYM", "link")), list, el("p", { class: "note rymFoot" }, "As archived: titles, ranks, ratings and links from the Wayback Machine's copy of RYM. Ratings are only ever RYM's own. Anything from elsewhere says so: Curated, Added, or Not from RYM with its source.")] : [empty];
  }
  function storyPane(g) { // what RYM says about it
    if (g._lazy) return [el("p", { class: "quiet" }, "Loading…")];
    const upd = updBox(g), updRow = el("div", { class: "rymUpdRow" }, upd.btn, g._pageAt ? el("small", { class: "rymSrc" }, "last read " + g._pageAt) : null);
    return [g.desc ? el("p", { class: "rymDesc" }, ...descLinks(g)) : g.albums.length ? fetchBox(g) : null, ...story(g),
      el("h3", {}, "Where this comes from"),
      el("p", { class: "rymDesc" }, g.tier === "chart" ? "RYM's chart of the genre's top albums, as the Wayback Machine saved it" + (g.capture ? " on " + fmtDate(g.capture) : "") + "."
        : g.tier === "page" ? "The albums shown on the genre's own RYM page, as the Wayback Machine saved it" + (g.capture ? " on " + fmtDate(g.capture) : "") + "."
        : g.tier === "seed" ? "One album RYM featured for the genre." : "The archive has nothing of RYM's own for this genre."),
      g._fetched ? el("p", { class: "rymDesc" }, "Filled in on " + g._fetched + " from RYM's live page (" + (g._fetchUrl || genreUrl(g)) + ") with Fetch from RYM, because the archive had " + (g._orig && g._orig.albums.length ? "no description" : "no albums") + ". Kept on this device and in your synced Library.") : null,
      g._added ? el("p", { class: "rymDesc" }, "Albums marked Added come from Wikidata (filed under the genre with this RYM genre ID) or from Every Noise's genre of the same name, because the archive had fewer than ten.") : null,
      updRow, upd.box].filter(Boolean);
  }
  // RYM's albums and its words about a genre inside that genre's own page (app.js), when RYM has the same genre
  let pane = null; // { g, albums, story, draw }: the one on the page now
  function mountPane(slug, albums, story) {
    const g = state.pack && state.pack.genres.find(x => x.slug === slug); if (!g) return;
    const me = pane = { g, albums, draw() { if (pane !== me || !albums.isConnected) return; albums.replaceChildren(...albumsPane(g)); story.replaceChildren(el("h3", {}, "From RateYourMusic"), ...storyPane(g)); } };
    me.draw();
    if (g._lazy) return full(g).then(me.draw, () => { if (pane === me) albums.replaceChildren(el("p", { class: "quiet" }, "Couldn't load the albums. "), el("button", { class: "link", type: "button", onclick: () => mountPane(slug, albums, story) }, "Try again")); });
    return Promise.resolve();
  }
  function reveal(key) { // the album in the page that is open: brought into view, and marked for a moment
    const r = $(PHONE ? "page" : "detail").querySelector(`.rymAlbum[data-key="${CSS.escape(key)}"]`); if (!r) return;
    r.scrollIntoView({ block: "center" }); r.classList.add("found"); setTimeout(() => r.classList.remove("found"), 2500);
  }
  function redraw(g) { if (state.genre === g.slug) renderAlbums(g); if (pane && pane.g === g) pane.draw(); }
  function faceGo(g) {
    const p = state.player;
    if (p && p.g === g) return toggle();
    const l = state.last;
    if (l && l.g === g && !p) return play(l.g, l.a, l.type);
    playGenre(g);
  }
  function syncFace() { // the panel's play button shows what the genre plays, and whether it is playing
    const f = (state.mount || state.page).face; if (!f || !f.go.isConnected) return;
    const p = state.player, l = p || state.last, mine = l && l.g === f.g ? l.a : null, a = mine || playableIn(f.g)[0];
    const on = !!(p && p.g === f.g && p.playing);
    f.song.hidden = !a; f.go.hidden = !a && !f.g._play;
    if (!a && f.g._play) f.go.replaceChildren(ic("play"), "Play " + f.g.name);
    if (!a) return;
    f.go.replaceChildren(ic(on ? "pause" : "play"), on ? "Pause" : "Play " + f.g.name); f.go.setAttribute("aria-label", on ? "Pause" : "Play " + f.g.name);
    f.song.textContent = `${mine ? on ? "Playing" : "Next" : "Starts with"} ${a.album || "Untitled"}${a.artist ? ` by ${a.artist}` : ""}`;
  }
  function onColor(hex) { // black or white text on a colour, as the app does
    const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(hex || ""); if (!m) return "#111";
    const [r, g, b] = [m[1], m[2], m[3]].map(x => { const c = parseInt(x, 16) / 255; return c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; });
    return .2126 * r + .7152 * g + .0722 * b > .3 ? "#111" : "#fff";
  }
  function closeGenre(quiet) { // quiet: leaving the mode, which keeps the genre for coming back
    state.page.face = null; if (state.mount) state.mount.face = null;
    state.genre = null;
    if (!PHONE) { const d = $("detail"); if (d.dataset.rym) { delete d.dataset.rym; d.hidden = true; d.replaceChildren(); delete document.body.dataset.detail; } }
    markList();
    if (!quiet) tell(null);
  }
  function tell(g) { dispatchEvent(new CustomEvent("rym-select", { detail: g ? { slug: g.slug, name: g.name, color: (enGenre(g) || {}).color || "" } : { slug: null } })); }
  let genreLinks = null; // RYM genres named in a genre's About text open that genre
  function story(g) { // from its live RYM genre page: the history, and where it sits among RYM's genres
    const out = [], when = g._pageAt ? ", read " + g._pageAt : "";
    const go = x => { const h = state.pack.genres.find(y => y.slug === x.slug); return h ? el("button", { class: "link rymGo", type: "button", title: x.desc || "", onclick: () => select(h.slug) }, x.name) : ext("https://rateyourmusic.com/genre/" + encodeURIComponent(x.slug) + "/", x.name, "link"); };
    if (g._about) {
      const paras = g._about.split(/\n\n+/);
      const more = paras.length > 2 ? el("details", { class: "rymMore" }, el("summary", {}, "Read the rest"), ...paras.slice(2).map(t => el("p", { class: "rymDesc" }, t))) : null;
      out.push(el("h3", {}, "History", el("small", { class: "rymSrc" }, " from RYM" + when)), ...paras.slice(0, 2).map(t => el("p", { class: "rymDesc" }, t)), more);
    }
    if ((g._parents && g._parents.length) || (g._children && g._children.length)) {
      out.push(el("h3", {}, "Hierarchy", el("small", { class: "rymSrc" }, " from RYM" + when)));
      if (g._parents && g._parents.length) out.push(el("p", { class: "rymDesc rymPath" }, "Part of: ", ...g._parents.flatMap((x, i) => i ? [" › ", go(x)] : [go(x)]), " › ", el("strong", {}, g.name)));
      const tree = (list, depth) => el("ul", { class: "rymTree" }, ...list.map(x => el("li", {}, go(x), x.children && x.children.length
        ? (depth ? el("details", {}, el("summary", {}, plural(x.children.length, "kind")), tree(x.children, depth + 1)) : tree(x.children, depth + 1)) : null)));
      if (g._children && g._children.length) out.push(el("p", { class: "rymDesc" }, "Its kinds:"), tree(g._children, 0));
    }
    return out.filter(Boolean);
  }
  function descLinks(g) {
    if (!window.GenreLinks) return [g.desc];
    if (!genreLinks) genreLinks = window.GenreLinks.make(() => state.pack ? state.pack.genres : [], x => x.name);
    return genreLinks(g.desc, x => select(x.slug), g);
  }
  function select(slug, hop) { // hop: the music went there, rather than the person opening it
    if (!state.pack) return;
    const g = state.pack.genres.find(x => x.slug === slug);
    if (!g) return closeGenre();
    if ((PHONE || !state.open) && window.EN_GENRES.take(g)) return; // a genre Every Noise has too: its one page (app.js); the phone's app.js has a page for them all
    const host = $("detail");
    if (state.genre === g.slug && host && !host.hidden && host.dataset.rym === g.slug) return; // already open: keep its player going
    state.genre = g.slug; pane = null; if (host) host.scrollTop = 0;
    renderAlbums(g);
    markList();
    tell(g);
    if (!hop && navigator.userActivation && navigator.userActivation.hasBeenActive) opened(g.slug); // not the one the page starts with
  }

  // ---------- the genres: the website's list in the middle, with the same rows as every other mode's list (a play button
  // in the genre's colour, its name, its facts, and bars for the numbers); the phone's list in Explore
  const COLS = [["az", "Genre"], ["tier", "From"], ["date", "Archived"], ["count", "Albums", "num"], ["play", "Play here", "num"]];
  // The list builds its rows a chunk at a time, as it scrolls (2,700 rows at once froze phones for a second or more),
  // and keeps each genre's row to reuse when the list is shown again. markList touches only the rows whose state changed.
  const CHUNK = 60, rowCache = new Map();
  let shown = 0, marked = new Set(), header = null;
  const bar = (n, of) => { const i = el("i"); i.style.width = Math.min(100, of ? n / of * 100 : 0) + "%"; return el("u", {}, i); };
  function rowFor(g) {
    const sig = [g.n, g._play, g.capture, g._kind, (g.desc || "").length].join("|"), hit = rowCache.get(g.slug);
    if (hit && hit._sig === sig && hit._g === g) return hit;
    const en = enGenre(g);
    let row;
    if (PHONE) { // the same row as the other modes': its play button in its genre's colour, the name, a number
      const sub = [g._kind, g.n ? plural(g.n, "album") : "", g.capture ? fmtDate(g.capture) : ""].filter(Boolean).join(" · ");
      row = el("div", { class: "row rymRow", "data-slug": g.slug },
        el("button", { type: "button", class: "pl play", "aria-label": g._play ? "Play " + g.name : g.name + ": nothing plays here", disabled: !g._play }, el("i", {}, ic("play"))),
        el("button", { type: "button", class: "nm" }, el("b", {}, g.name), el("small", {}, sub)),
        el("span", { class: "sc", title: "Albums that play here" }, g._play ? fmt(g._play) : ""));
      if (en) { row.style.setProperty("--c", en.color); row.style.setProperty("--cOn", onColor(en.color)); }
    } else {
      row = el("div", { class: "row rymBody", "data-slug": g.slug, title: g.desc || g.name },
        el("button", { class: "play", type: "button", "aria-label": g._play ? "Play " + g.name : g.name + ": nothing plays here", disabled: !g._play }, ic("play")),
        el("button", { class: "name", type: "button" }, g.name),
        el("span", { class: "tags" }, g._kind),
        el("span", { class: "tags" }, fmtDate(g.capture) || "–"),
        el("span", { class: "num" }, bar(g.n, 40), el("span", {}, g.n ? fmt(g.n) : "–")),
        el("span", { class: "num" }, bar(g._play, g.n), el("span", {}, g._play ? fmt(g._play) : "–")));
      if (en) row.style.setProperty("--c", en.color);
    }
    row._sig = sig; row._g = g;
    rowCache.set(g.slug, row);
    return row;
  }
  function renderList() {
    const m = state.mount; if (!m || !state.pack) return;
    const list = state.list = results();
    if (m.count) m.count.textContent = plural(list.length, "genre");
    const top = [];
    if (!PHONE) {
      header = el("div", { class: "row head rymHead", role: "row" }, el("span"), ...COLS.map(([k, t, c]) =>
        el("button", { type: "button", class: c || "", "aria-pressed": String(state.sort === k), onclick: () => setSort(k) }, t + (state.sort === k && k !== "az" ? " ↓" : ""))));
      top.push(header);
    }
    if (!list.length) top.push(el("p", { class: "rymNone" }, state.q ? "No RYM genre matches “" + state.q.trim() + "”." : "No genres here."));
    shown = 0;
    m.list.replaceChildren(...top);
    more(m, Math.max(CHUNK, Math.ceil((m.list.scrollTop + (m.list.clientHeight || 800)) / 40) + 20));
    requestAnimationFrame(onListScroll);
    dispatchEvent(new CustomEvent("rym-list")); // the website's map shows the same genres
  }
  function more(m, n) { // n more rows at the end of the list
    const list = state.list || [], end = Math.min(list.length, shown + (n || CHUNK));
    if (end <= shown) return;
    const frag = document.createDocumentFragment();
    for (let i = shown; i < end; i++) { const r = rowFor(list[i]); markRow(r); frag.append(r); }
    shown = end;
    m.list.append(frag);
  }
  function onListScroll() {
    const m = state.mount; if (!m || !state.list || shown >= state.list.length) return;
    const l = m.list; if (!l.clientHeight) return; // hidden (the website's map): nothing to fill
    if (l.scrollTop + l.clientHeight > l.scrollHeight - 1600) { more(m, CHUNK * 2); requestAnimationFrame(onListScroll); } // a tall screen fills up
  }
  function rowAt(slug) { // a genre's row, built and in the list if it is in the list at all
    const m = state.mount; if (!m || !state.list) return null;
    const i = state.list.findIndex(g => g.slug === slug);
    if (i < 0) return null;
    if (i >= shown) more(m, i + 1 - shown + CHUNK);
    return rowCache.get(slug) || null;
  }
  function markRow(b) {
    const slug = b.dataset.slug, on = slug === state.genre, p = state.player;
    if (PHONE) b.setAttribute("aria-current", String(on)); else b.classList.toggle("sel", on);
    const pl = PHONE && b.querySelector(".pl");
    const now = !!(p && p.playing && p.g.slug === slug);
    if (pl && !pl.disabled) { // pause on the genre that is playing, as in the other modes
      if (pl.dataset.now !== String(now)) { pl.dataset.now = String(now); pl.firstChild.replaceChildren(ic(now ? "pause" : "play")); pl.setAttribute("aria-label", (now ? "Pause " : "Play ") + b._g.name); }
      b.classList.toggle("on", now);
    }
    if (on || now) marked.add(slug);
  }
  function markList() {
    const m = state.mount; if (!m) return;
    const p = state.player, want = new Set([...marked, state.genre, p && p.g && p.g.slug].filter(Boolean));
    marked = new Set();
    for (const slug of want) { const r = rowCache.get(slug); if (r) markRow(r); }
  }
  function renderPanel() { // website: the Filters panel
    const p = state.mount && state.mount.panel; if (!p) return;
    const tier = el("div", { class: "facet rymFacet", role: "radiogroup", "aria-label": "Which genres" }, ...tiers().map(([k, t, n, why]) => {
      const inp = el("input", { type: "radio", name: "rymTier", value: k, checked: state.tier === k, onchange: () => setTier(k) });
      return el("label", { title: why }, inp, t, el("b", {}, fmt(n)));
    }));
    const order = el("div", { class: "facet rymFacet", role: "radiogroup", "aria-label": "Order" }, ...SORTS.map(([k, t]) =>
      el("label", {}, el("input", { type: "radio", name: "rymSort", value: k, checked: state.sort === k, onchange: () => setSort(k) }), t)));
    const pk = state.pack, withAlbums = pk ? pk.genres.filter(g => g.n).length : 0, ten = pk ? pk.genres.filter(g => g.n >= 10).length : 0;
    p.replaceChildren(...[
      el("p", { class: "lead" }, "RateYourMusic's charts and genre pages, as the Wayback Machine archived them. Not live."),
      el("button", { class: "btn solid big", type: "button", title: "A random genre from the list, playing its top album (N)", onclick: shuffle }, ic("dig"), "Play a random genre"),
      el("h3", {}, "Which genres"), tier,
      el("h3", {}, "Order"), order,
      el("p", { class: "note" }, pk ? `${plural(pk.genres.length, "genre")}: ${fmt(withAlbums)} with an album, ${fmt(ten)} with 10 or more. The archive is a snapshot: capture dates are on every genre. Anything from elsewhere is labelled: Curated, Added, or Not from RYM.` : "Loading the archive…"),
      pk && (pk.genres.some(g => g._fetched) || live.size) ? el("p", { class: "note" }, plural(pk.genres.filter(g => g._fetched).length, "genre") + " filled in from RYM" + (live.size ? ", " + plural(live.size, "genre") + " read by runs" : "") + ", kept in this browser. ",
        el("button", { class: "link", type: "button", onclick: addedExport, title: "A file for scripts/merge_rym_added.py, which adds them to data/rym.js" }, "Download them")) : null,
      runView(),
      helper ? el("p", { class: "note" }, "The RYM helper extension is installed: Fetch from RYM opens the genre's page, waits while you pass RYM's check, and brings it back by itself.")
        : el("p", { class: "note" }, "Fetch from RYM is automatic with the RYM helper extension (extension\\rym-helper: Load unpacked in chrome://extensions). Without it, this bookmark sends a RYM genre page back here: drag it to your bookmarks bar. ", bookmarkLink()),
      el("p", { class: "note" }, "Charts, genres, ratings and descriptions are RateYourMusic's (", el("a", { href: "https://rateyourmusic.com/", target: "_blank", rel: "noopener" }, "rateyourmusic.com"), "), shared here with its developers' permission, from pages the Internet Archive's Wayback Machine saved.")].filter(Boolean));
  }

  // ---------- actions
  function setTier(t) { state.tier = t; renderList(); renderPanel(); if (state.mount) state.mount.list.scrollTop = 0; }
  function setSort(s) { state.sort = s; renderList(); renderPanel(); if (state.mount) state.mount.list.scrollTop = 0; }
  function search(q) {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { state.q = q || ""; renderList(); if (state.mount) state.mount.list.scrollTop = 0; }, 90);
  }
  function dig() {
    const pool = (state.list.length ? state.list : results()).filter(g => g.n && g.slug !== state.genre);
    if (!pool.length) return;
    const g = pool[Math.floor(Math.random() * pool.length)];
    select(g.slug);
    const row = rowAt(g.slug);
    if (row) row.scrollIntoView({ block: "nearest" });
  }
  function escape() { // true when it closed something: the genre's panel, as in the other modes
    if (!PHONE && state.genre) { closeGenre(); return true; }
    if (PHONE && state.player) { stopPlayer(); return true; }
    return false;
  }

  function open(opts = {}) {
    const m = state.mount = {
      list: $("rymWrap"),
      panel: PHONE ? null : $("rymPanel"),
      count: $("count"),
      player: null,
    };
    if (!m.list) return;
    state.open = true;
    if (opts.q != null) state.q = opts.q;
    if (!state.built) {
      state.built = true;
      m.list.addEventListener("scroll", onListScroll, { passive: true });
      m.list.addEventListener("click", e => {
        const b = e.target.closest("[data-slug]"); if (!b) return;
        const g = state.pack && state.pack.genres.find(x => x.slug === b.dataset.slug); if (!g) return;
        if (e.target.closest(".play")) { const p = state.player; if (p && p.g === g) toggle(); else playGenre(g); } else select(g.slug);
      });
    }
    m.list.hidden = false;
    renderPanel();
    if (state.pack) { renderList(); if (opts.genre) select(opts.genre); doWant(); return; }
    m.list.replaceChildren(el("p", { class: "rymNone" }, "Loading the RYM archive…"));
    loadPack().then(() => {
      if (!state.open) return;
      renderPanel(); renderList();
      if (opts.genre) select(opts.genre);
      doWant();
    }, () => {
      m.list.replaceChildren(el("div", { class: "rymEmpty" }, el("h3", {}, "The RYM archive isn't installed"),
        el("p", {}, "This copy has the RYM browser but not its archive, data/rym.js. Try reloading the page.")));
      if (m.count) m.count.textContent = "";
    });
  }
  // a favorite opened from the Favorites page: its genre, and the album if it was one (shown, and played if it plays here)
  function want(slug, key, look) { state.want = { slug, key: key || null, look }; // look: shown, not played
    if (state.pack && state.open) doWant(); }
  // the phone's Shuffle from "All RYM genres": a random genre of the whole archive (not just the filtered list), its top
  // album playing on its page, once RYM mode is open
  function shuffleAll() { state.want = { shuffle: true }; if (state.pack && state.open) doWant(); }
  function doWant() {
    const w = state.want; if (!w || !state.pack) return;
    state.want = null;
    if (w.list) return shuffle(); // the website's Play from: a genre of the list as it is narrowed now
    if (w.shuffle) {
      const pool = state.pack.genres.filter(g => g._play > 0 && g.slug !== state.genre);
      const g = pool[Math.floor(Math.random() * pool.length)];
      if (!g) return;
      playGenre(g, true);
      const r = rowAt(g.slug);
      if (r) r.scrollIntoView({ block: "nearest" });
      return;
    }
    const g = state.pack.genres.find(x => x.slug === w.slug);
    if (!g) return;
    if (state.genre !== g.slug) select(g.slug);
    const row = rowAt(g.slug);
    if (row) row.scrollIntoView({ block: "nearest" });
    if (w.play && !w.key) { playGenre(g); return; } // a favorite genre from Play from: its top album
    if (!w.key || !w.key.startsWith("a|")) return;
    if (g._lazy) { full(g).then(() => { if (state.genre === g.slug) { state.want = w; doWant(); } }, fullFail); return; }
    const a = g.albums.find(x => keyA(g, x) === w.key);
    if (!a) return;
    if (!PHONE) { state.tab = "albums"; const t = $("rymTab-albums"); if (t) t.click(); }
    const host = PHONE ? $("page") : $("detail"), r = host && host.querySelector(`.rymAlbum[data-key="${CSS.escape(w.key)}"]`);
    if (r) r.scrollIntoView({ block: "center" });
    if (canPlay(a) && !w.look) play(g, a);
  }
  // the phone's Now screen: a genre's top album (or the album kept as a favorite), played in the box set with setHost,
  // whatever tab is showing. Resolves to what plays, or null when nothing of it plays here
  let joining = false;
  function playOn(slug, albumKey, join) { // join: the album plays in the Spotify app already, so it isn't started again
    return loadPack().then(() => {
      const g = state.pack.genres.find(x => x.slug === slug); if (!g) return null;
      return full(g); }).then(g => { if (!g) return null;
      const list = playableIn(g), a = (albumKey && list.find(x => keyA(g, x) === albumKey)) || list[0];
      if (!a) return null;
      nowNext = true; joining = !!join; try { play(g, a); } finally { joining = false; }
      return { g, a };
    });
  }
  function close() {
    state.open = false;
    closeGenre(true);
    announce();
    const m = state.mount;
    if (m && m.list) { m.list.hidden = true; }
    state.mount = null;
  }

  window.RYMMode = {
    open, close, search, setTier, setSort, dig, escape,
    select: (slug, hop) => (slug ? select(slug, hop) : closeGenre()), opened, helperSay,
    want, mountPane, pane: () => pane && pane.albums, reveal, about: aboutAlbum, tab: k => { state.tab = k; }, full: slug => { const g = state.pack.genres.find(x => x.slug === slug); return g ? full(g) : Promise.resolve(); }, drop: () => closeGenre(true), progress, seek, volume, skipSong,
    tiers, sorts: () => SORTS.slice(), tier: () => state.tier, sort: () => state.sort,
    list: () => state.list || [],
    all: () => (state.pack && state.pack.genres) || [], // every genre, whatever the search and filters
    stop: () => { state.onNow = false; stopPlayer(); }, // something else plays now
    onAir: () => !PHONE && !!state.player, // an album is in the website's bar, playing or paused
    save: saveNow, toggle, next: () => step(1), prev: () => step(-1), shuffle, shuffleAll, now: () => state.now,
    genre: () => state.genre,
    available: () => !!window.RYM_PACK,
    isOpen: () => !!state.open,
    stepKey: d => { const l = state.player || state.last; if (!l) return null; const list = playableIn(l.g), a = list[list.indexOf(l.a) + d]; return a ? keyA(l.g, a) : null; }, // the album d on in the genre that plays
    shuffleList: () => { state.want = { list: true }; if (state.pack && state.open) doWant(); },
    wantPlay: (slug, key) => { state.want = { slug, key: key || null, play: true }; if (state.pack && state.open) doWant(); },
    onNext: fn => { state.onNext = fn; }, // (genre, album) -> true when it plays what follows itself
    ahead: n => { const l = state.player || state.last; if (!l) return []; const list = playableIn(l.g), at = list.indexOf(l.a); return list.slice(at + 1, at + 1 + n).map(a => ({ album: a.album || "Untitled", artist: a.artist || "", key: keyA(l.g, a) })); },
    onHop: fn => { state.onHop = fn; }, // (genre, the one before, by itself): it went on into another genre
    onGenreEnd: fn => { state.genreEnd = fn || null; },
    setOnly: fn => { state.only = fn || null; if (state.pack && state.open) { renderList(); if (state.mount) state.mount.list.scrollTop = 0; } },
    load: () => loadPack().then(p => p.genres), playOn, spotifyIs, spotifyOver: () => { const p = inSpotify(); if (p) albumOver(p); }, spotifyId: () => { const p = inSpotify(); return p && p.a.spotify ? p.a.spotify.id : ""; }, setHost: el => { nowBox = el; }, onNow: () => !!(state.onNow && (state.player || state.last)),
    isFav: k => isFav(k), favNow: () => { const p = state.player || state.last; if (!p) return false; favA(p.g, p.a); announce(); return isFav(keyA(p.g, p.a)); },
    favKey: () => { const p = state.player || state.last; return p ? keyA(p.g, p.a) : ""; }, playable: g => g._play > 0,
    enOf: g => enGenre(g), open_: slug => select(slug),
    loaded: () => !!state.pack,
  };
})();
