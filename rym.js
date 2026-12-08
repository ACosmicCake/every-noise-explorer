"use strict";
/* RYM mode: RateYourMusic's charts and genre pages as the Wayback Machine archived them. Never live RYM.
   The data pack (data/rym.js) is made locally and kept out of the public repository; without it the mode is hidden.
   One file for both builds, laid out like the other modes of each:
   - website: the choices in the Filters panel on the left, the genres as a list in the middle, the genre's albums in
     the panel on the right (#detail), and the page's own search box searches the genres;
   - phone app: the genres as a list in Explore, searched with its search box, sorted and narrowed with its Order and
     Filters sheets (app.js), and a genre's albums on a page like a genre's page.
   API: window.RYMMode (open, close, search, setTier, setSort, tiers, sorts, dig, escape, select). */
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
  const fmt = n => (n == null || n === "" ? "" : Number(n).toLocaleString("en-US"));
  const fmtDate = s => {
    const m = /^(\d{4})-?(\d{2})/.exec(s || "");
    return m ? new Date(+m[1], +m[2] - 1, 1).toLocaleDateString("en-US", { month: "short", year: "numeric" }) : s || "";
  };
  const plural = (n, w) => fmt(n) + " " + w + (n === 1 ? "" : "s");

  const TIERS = [["all", "Every genre"], ["chart", "RYM charts"], ["page", "Genre pages"], ["seed", "Featured album"], ["curated", "Curated"], ["playable", "Plays here"], ["none", "Empty"]];
  const TIER_SAY = { chart: "The genre's top albums chart, ranked and rated", page: "Albums shown on the genre's own page, unranked", seed: "One album RYM featured for the genre", curated: "An album picked by hand where the archive had none", playable: "At least one album plays in this app", none: "Nothing archived for the genre" };
  const SORTS = [["tier", "Charts first"], ["az", "A to Z"], ["count", "Most albums"], ["play", "Most that play here"], ["date", "Newest capture"]];
  const state = { pack: null, loading: null, genre: null, q: "", tier: "all", sort: "tier", open: false, player: null, built: false, list: [] };
  let searchTimer = 0;

  // ---------- the pack
  function loadPack() {
    if (state.pack) return Promise.resolve(state.pack);
    if (state.loading) return state.loading;
    state.loading = new Promise((ok, no) => {
      const s = document.createElement("script");
      s.src = "data/rym.js" + (location.protocol === "file:" ? "" : "?v=" + encodeURIComponent(window.RYM_DATE || "1"));
      s.async = true;
      s.onload = () => {
        if (!window.RYM_DATA || !Array.isArray(window.RYM_DATA.genres)) { state.loading = null; return no(new Error("No RYM pack")); }
        state.pack = window.RYM_DATA;
        for (const g of state.pack.genres) {
          for (const a of g.albums) if (a.artist) a.artist = a.artist.replace(/\s*[&/,+]\s*$/, ""); // "Fela Kuti &": the archive's markup lost the second act
          g._curated = g.albums.some(a => a.curated);
          g._play = g.albums.filter(canPlay).length;
          g._kind = !g.albums.length ? "Empty" : g._curated ? "Curated" : g.tier === "chart" ? "Chart" : g.tier === "page" ? "Genre page" : g.tier === "seed" ? "Featured" : "Archived";
          g._find = ((g.name || "") + " " + (g.slug || "")).toLowerCase();
        }
        ok(state.pack);
      };
      s.onerror = () => { state.loading = null; no(new Error("No RYM pack")); };
      document.head.append(s);
    });
    return state.loading;
  }
  const canPlay = a => !!(a.spotify && a.spotify.id && a.spotify_playable !== false) || !!(a.youtube && a.youtube.id);
  const genreUrl = g => g.rym || "https://rateyourmusic.com/genre/" + g.slug + "/";
  const enGenre = g => (window.EN_GENRES && window.EN_GENRES.byName(g.name)) || null; // Every Noise's genre of the same name

  function inTier(g, t) {
    if (t === "all") return true;
    if (t === "curated") return g._curated;
    if (t === "playable") return g._play > 0;
    if (t === "none") return !g.albums.length;
    return g.tier === t && g.albums.length > 0 && !g._curated;
  }
  function results() {
    const q = state.q.trim().toLowerCase(), words = q ? q.split(/\s+/) : [];
    const list = state.pack.genres.filter(g => inTier(g, state.tier) && words.every(w => g._find.includes(w) || (g.desc || "").toLowerCase().includes(w)));
    const byName = (a, b) => a.name.localeCompare(b.name);
    const rank = { chart: 0, page: 1, seed: 2, none: 3 };
    const by = {
      tier: (a, b) => (rank[a.tier] ?? 9) - (rank[b.tier] ?? 9) || byName(a, b),
      az: byName,
      count: (a, b) => b.albums.length - a.albums.length || byName(a, b),
      play: (a, b) => b._play - a._play || b.albums.length - a.albums.length || byName(a, b),
      date: (a, b) => String(b.capture || "").localeCompare(String(a.capture || "")) || byName(a, b),
    }[state.sort] || byName;
    return list.sort(by);
  }
  function tiers() { // [[key, name, how many, what it means]]
    if (!state.pack) return TIERS.map(([k, t]) => [k, t, 0, TIER_SAY[k] || ""]);
    return TIERS.map(([k, t]) => [k, t, state.pack.genres.filter(g => inTier(g, k)).length, TIER_SAY[k] || ""]);
  }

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
    if (a.curated) return "Curated";
    if (a.featured) return "Featured";
    if (a.rank) return (g.tier === "chart" ? "Chart #" : "Genre page #") + a.rank;
    if (a.source === "discography") return "Discography";
    return a.source === "carousel" ? "Genre page" : "Archived";
  }
  function albumRow(g, a) {
    const meta = [a.year, a.type].filter(Boolean);
    if (a.credit && a.credit !== a.artist) meta.push("on Spotify as " + a.credit);
    if (a.curated) meta.push("from " + (a.curated_source || "another source"));
    const info = el("div", { class: "rymAInfo" },
      el("div", { class: "rymAKind" }, kindOf(g, a)),
      el("h4", { class: "rymATitle" }, a.album || "Untitled"),
      el("p", { class: "rymAArtist" }, a.artist || "Unknown artist"),
      meta.length ? el("p", { class: "rymAMeta" }, meta.join(" · ")) : null);
    if (a.rating != null) info.append(el("p", { class: "rymRating" }, el("span", { class: "rymStar" }, "★"), " " + Number(a.rating).toFixed(2), a.ratings != null ? el("span", { class: "rymRatings" }, " · " + plural(a.ratings, "rating")) : null));
    if (a.track) info.append(el("p", { class: "rymTrack" }, "Featured track: " + a.track + " ", a.video ? ext("https://www.youtube.com/watch?v=" + a.video, "video") : null));
    const acts = el("div", { class: "rymActions" });
    const sp = a.spotify && a.spotify.id && a.spotify_playable !== false, yt = a.youtube && a.youtube.id;
    if (sp) acts.append(el("button", { class: "btn small solid primary", type: "button", onclick: () => play(g, a, "spotify") }, ic("play"), IN_APP ? "Spotify" : "Play"));
    if (yt) acts.append(el("button", { class: "btn small" + (sp ? "" : " solid primary"), type: "button", onclick: () => play(g, a, "youtube") }, sp ? null : ic("play"), "YouTube"));
    if (!sp && !yt) acts.append(el("button", { class: "btn small", type: "button", onclick: () => findSpotify(g, a) }, "Find on Spotify"));
    if (a.rym) acts.append(ext(a.rym, a.rym_search ? "Search RYM" : "RYM", "link small"));
    return el("article", { class: "rymAlbum" + (state.player && state.player.a === a ? " on" : "") }, artNode(a), info, acts);
  }

  // ---------- the album player: Spotify's album player or YouTube's, at the top of the genre's albums
  function playerBox() { return state.mount && state.mount.player; }
  function stopPlayer() {
    const box = playerBox();
    if (state.player && state.player.ctl) try { state.player.ctl.destroy(); } catch {}
    state.player = null;
    if (box) { box.replaceChildren(); box.hidden = true; }
    for (const r of document.querySelectorAll(".rymAlbum.on")) r.classList.remove("on");
  }
  function say(title, note, ...rest) {
    const box = playerBox(); if (!box) return;
    const stop = el("button", { class: "btn icon bare rymStop", type: "button", "aria-label": "Stop", title: "Stop", onclick: stopPlayer }, ic("x"));
    box.replaceChildren(el("div", { class: "rymPlayHead" }, el("div", {}, el("strong", {}, title), note ? el("small", {}, note) : null), stop), ...rest);
    box.hidden = false;
  }
  function play(g, a, type) {
    stopPlayer();
    if (window.EN_MUSIC) window.EN_MUSIC.pause();
    const title = (a.artist ? a.artist + " — " : "") + (a.album || "");
    const links = el("p", { class: "rymPlayLinks" },
      a.spotify && a.spotify.id ? ext("https://open.spotify.com/album/" + a.spotify.id, "Spotify") : null,
      a.youtube && a.youtube.id ? ext("https://www.youtube.com/watch?v=" + a.youtube.id, "YouTube") : null,
      a.rym ? ext(a.rym, "RYM") : null);
    if (type === "spotify" && IN_APP) { // the phone: straight into the Spotify app, from the first song when Spotify is linked
      const url = "https://open.spotify.com/album/" + a.spotify.id, out = () => dispatchEvent(new CustomEvent("rym-external", { detail: { url } }));
      mark(g, a, "spotify");
      if (!(window.Sp && window.Sp.playAlbum)) { say(title, "Opened in Spotify", links); return out(); }
      say(title, "Starting in Spotify…", links);
      window.Sp.playAlbum(a.spotify.id).then(
        () => { if (state.player && state.player.a === a) say(title, "Playing in the Spotify app", links); },
        e => { if (!state.player || state.player.a !== a) return; say(title, (e && e.message) || "Opened in Spotify", links); out(); });
      return;
    }
    if (type === "spotify" && window.SpotifyEmbed && window.SpotifyEmbed.api && window.SpotifyEmbed.supported) { // the website: Spotify's player, started at the first song
      const host = el("div", { class: "rymSp" }), spot = el("div");
      host.append(spot);
      say(title, "Starting… Whole tracks if you are logged in to Spotify in this browser, else previews", host, links);
      mark(g, a, "spotify");
      const mine = state.player;
      window.SpotifyEmbed.api().then(A => {
        if (state.player !== mine) return;
        A.createController(spot, { uri: "spotify:album:" + a.spotify.id, width: "100%", height: 152, theme: "dark" }, c => {
          if (state.player !== mine) { try { c.destroy(); } catch {} return; }
          mine.ctl = c;
          const f = host.querySelector("iframe"); if (f) { f.title = "Spotify album player"; f.loading = "eager"; }
          const note = t => { const n = playerBox() && playerBox().querySelector(".rymPlayHead small"); if (n && state.player === mine) n.textContent = t; };
          c.addListener("ready", () => { if (state.player === mine) c.play(); });
          c.addListener("playback_update", e => { const d = e.data || {}; if (!d.isPaused && d.position > 0) note(d.duration && d.duration <= 30500 ? "Playing 30-second previews: log in to Spotify in this browser for whole tracks" : "Playing"); });
        });
      }, () => { if (state.player === mine) say(title, "Couldn't load Spotify's player.", links); });
      return;
    }
    const frame = type === "spotify"
      ? el("iframe", { src: "https://open.spotify.com/embed/album/" + a.spotify.id + "?utm_source=generator&theme=0", height: "152", loading: "eager", allow: "autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture", title: "Spotify album player" })
      : el("div", { class: "rymYt" }, el("iframe", { src: "https://www.youtube.com/embed/" + a.youtube.id + "?autoplay=1&rel=0", loading: "eager", allow: "autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture", allowfullscreen: true, title: "YouTube player" }));
    say(title, type === "spotify" ? "Whole tracks if you are logged in to Spotify in this browser, else previews" : "If the video won't play, open it on YouTube", frame, links);
    mark(g, a, type);
  }
  function mark(g, a, type) {
    state.player = { g, a, type };
    for (const r of document.querySelectorAll(".rymAlbum")) r.classList.toggle("on", r._a === a);
    const box = playerBox(); if (box) box.scrollIntoView({ block: "nearest" });
  }
  async function findSpotify(g, a) {
    const p = spot(), title = (a.artist ? a.artist + " — " : "") + (a.album || "");
    stopPlayer();
    if (!p) return say(title, "Spotify search isn't in this build.");
    if (!spotLinked(p)) return say(title, PHONE ? "Link Spotify in Settings, then try again." : "Link Spotify in the menu at the top right, then try again.");
    say(title, "Looking on Spotify for this exact album…");
    try {
      const hit = await p.searchAlbum(a.artist, a.album, a.year);
      if (!hit || hit.playable === false) return say(title, hit ? "Spotify has it, but not playable here." : "Spotify has no album with this exact artist and title.", a.rym ? el("p", { class: "rymPlayLinks" }, ext(a.rym, a.rym_search ? "Search RYM" : "Open on RYM")) : null);
      Object.assign(a, { spotify: { id: hit.id, type: "album" }, spotify_playable: hit.playable, spotify_name: hit.name, spotify_artist: hit.artist, spotify_year: hit.year });
      if (!a.art && hit.art) a.art = hit.art;
      g._play = g.albums.filter(canPlay).length;
      renderAlbums(g);
      play(g, a, "spotify");
    } catch (e) { say(title, e.message || "Spotify search failed."); }
  }

  // ---------- a genre's albums: the website's right-hand panel, or the phone's page
  function renderAlbums(g) {
    const m = state.mount; if (!m) return;
    const en = enGenre(g);
    const sub = [g._kind === "Chart" ? "RYM chart" : g._kind, g.capture ? "archived " + fmtDate(g.capture) : "", g.albums.length ? plural(g.albums.length, "album") : "", g._play ? fmt(g._play) + " play here" : ""].filter(Boolean).join(" · ");
    const close = el("button", { class: PHONE ? "iconBtn" : "btn icon bare close", type: "button", "aria-label": PHONE ? "Back" : "Close", onclick: () => PHONE ? (window.goBack && window.goBack()) : closeGenre() }, ic(PHONE ? "back" : "x"));
    const head = PHONE
      ? el("div", { class: "pHead rymPHead" }, el("div", { class: "pTop" }, close), el("h1", {}, g.name), el("p", {}, sub))
      : el("div", { class: "face" }, el("p", {}, sub), el("h2", {}, g.name), close);
    const color = en ? en.color : "";
    if (PHONE && color) { head.style.setProperty("--gc", color); head.style.setProperty("--gOn", onColor(color)); }
    const links = el("p", { class: "rymLinks" }, ext(genreUrl(g), "The genre on RYM", "link"),
      en && window.EN_GENRES.show ? el("button", { class: "link", type: "button", onclick: () => window.EN_GENRES.show(en) }, "Every Noise's " + en.genre) : null);
    const body = el("div", { class: PHONE ? "pBody rymPBody" : "in rymIn" });
    if (g.desc) body.append(el("p", { class: "rymDesc" }, g.desc));
    body.append(links);
    const player = el("div", { class: "rymPlayer", hidden: true });
    m.player = player;
    body.append(player);
    if (!g.albums.length) {
      body.append(el("div", { class: "rymEmpty" }, el("h3", {}, "Nothing archived for this genre"),
        el("p", {}, g.note || "The Wayback Machine has no chart, genre page or featured album for it."),
        ext(genreUrl(g), "Open it on RYM", "btn")));
    } else {
      const list = el("div", { class: "rymList" });
      for (const a of g.albums) { const r = albumRow(g, a); r._a = a; list.append(r); }
      body.append(list, el("p", { class: "note rymFoot" }, "As archived: titles, ranks, ratings and links from the Wayback Machine's copy of RYM. A rating is shown only where the archived page had one; none is filled in from elsewhere. Curated albums carry no RYM rank or rating."));
    }
    if (state.player && state.player.g === g) { const p = state.player; state.player = null; queueMicrotask(() => play(p.g, p.a, p.type)); }
    if (PHONE) {
      const page = $("page");
      page.replaceChildren(head, body); page.hidden = false; page.scrollTop = 0; page.dataset.rym = g.slug;
    } else {
      const d = $("detail");
      d.replaceChildren(head, body); d.hidden = false; d.scrollTop = 0; d.dataset.rym = g.slug;
      document.body.dataset.detail = "";
    }
  }
  function onColor(hex) { // black or white text on a colour, as the app does
    const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(hex || ""); if (!m) return "#111";
    const [r, g, b] = [m[1], m[2], m[3]].map(x => { const c = parseInt(x, 16) / 255; return c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; });
    return .2126 * r + .7152 * g + .0722 * b > .3 ? "#111" : "#fff";
  }
  function closeGenre(quiet) { // quiet: leaving the mode, which keeps the genre for coming back
    stopPlayer();
    state.genre = null;
    if (PHONE) { const p = $("page"); if (p.dataset.rym) { delete p.dataset.rym; p.hidden = true; p.replaceChildren(); } }
    else { const d = $("detail"); if (d.dataset.rym) { delete d.dataset.rym; d.hidden = true; d.replaceChildren(); delete document.body.dataset.detail; } }
    markList();
    if (!quiet) tell(null);
  }
  function tell(g) { dispatchEvent(new CustomEvent("rym-select", { detail: g ? { slug: g.slug, name: g.name, color: (enGenre(g) || {}).color || "" } : { slug: null } })); }
  function select(slug) {
    if (!state.pack) return;
    const g = state.pack.genres.find(x => x.slug === slug);
    if (!g) return closeGenre();
    const host = PHONE ? $("page") : $("detail");
    if (state.genre === g.slug && host && !host.hidden && host.dataset.rym === g.slug) return; // already open: keep its player going
    if (state.player && state.player.g !== g) stopPlayer();
    state.genre = g.slug;
    renderAlbums(g);
    markList();
    tell(g);
  }

  // ---------- the genres: the website's list in the middle, the phone's list in Explore
  const COLS = [["az", "Genre"], ["tier", "From"], ["count", "Albums"], ["play", "Play here"], ["date", "Archived"]];
  function renderList() {
    const m = state.mount; if (!m || !state.pack) return;
    const list = state.list = results();
    if (m.count) m.count.textContent = plural(list.length, "genre");
    const rows = [];
    if (!PHONE) {
      rows.push(el("div", { class: "rymRow rymHeadRow", role: "row" }, ...COLS.map(([k, t]) =>
        el("button", { type: "button", class: "rymCol rymCol-" + k, "aria-pressed": String(state.sort === k), onclick: () => setSort(k) }, t))));
    }
    if (!list.length) rows.push(el("p", { class: "rymNone" }, state.q ? "No RYM genre matches “" + state.q.trim() + "”." : "No genres here."));
    for (const g of list) {
      const sub = [g._kind, g.albums.length ? plural(g.albums.length, "album") : "", g.capture ? fmtDate(g.capture) : ""].filter(Boolean).join(" · ");
      const row = PHONE
        ? el("button", { type: "button", class: "rymRow", "data-slug": g.slug }, el("span", { class: "nm" }, el("b", {}, g.name), el("small", {}, sub)), el("span", { class: "sc" }, g._play ? fmt(g._play) : ""))
        : el("button", { type: "button", class: "rymRow", "data-slug": g.slug, title: g.desc || g.name },
          el("span", { class: "rymName" }, g.name), el("span", { class: "rymFrom k-" + g._kind.replace(/\s.*/, "").toLowerCase() }, g._kind),
          el("span", { class: "rymNum" }, g.albums.length ? fmt(g.albums.length) : "–"), el("span", { class: "rymNum" }, g._play ? fmt(g._play) : "–"),
          el("span", { class: "rymDate" }, fmtDate(g.capture)));
      rows.push(row);
    }
    m.list.replaceChildren(...rows);
    markList();
  }
  function markList() {
    const m = state.mount; if (!m) return;
    for (const b of m.list.querySelectorAll(".rymRow[data-slug]")) b.setAttribute("aria-current", String(b.dataset.slug === state.genre));
  }
  function renderPanel() { // website: the Filters panel
    const p = state.mount && state.mount.panel; if (!p) return;
    const tier = el("div", { class: "facet rymFacet", role: "radiogroup", "aria-label": "Which genres" }, ...tiers().map(([k, t, n, why]) => {
      const inp = el("input", { type: "radio", name: "rymTier", value: k, checked: state.tier === k, onchange: () => setTier(k) });
      return el("label", { title: why }, inp, t, el("b", {}, fmt(n)));
    }));
    const order = el("div", { class: "facet rymFacet", role: "radiogroup", "aria-label": "Order" }, ...SORTS.map(([k, t]) =>
      el("label", {}, el("input", { type: "radio", name: "rymSort", value: k, checked: state.sort === k, onchange: () => setSort(k) }), t)));
    const pk = state.pack, withAlbums = pk ? pk.genres.filter(g => g.albums.length).length : 0, ten = pk ? pk.genres.filter(g => g.albums.length >= 10).length : 0;
    p.replaceChildren(
      el("p", { class: "lead" }, "RateYourMusic's charts and genre pages, as the Wayback Machine archived them. Not live."),
      el("button", { class: "btn solid big", type: "button", title: "A random genre with albums from the list (N)", onclick: dig }, ic("dig"), "Open a random genre"),
      el("h3", {}, "Which genres"), tier,
      el("h3", {}, "Order"), order,
      el("p", { class: "note" }, pk ? `${plural(pk.genres.length, "genre")}: ${fmt(withAlbums)} with an album, ${fmt(ten)} with 10 or more. The archive is a snapshot: capture dates are on every genre, and nothing is filled in from elsewhere unless it says Curated.` : "Loading the archive…"));
  }

  // ---------- actions
  function setTier(t) { state.tier = t; renderList(); renderPanel(); if (state.mount) state.mount.list.scrollTop = 0; }
  function setSort(s) { state.sort = s; renderList(); renderPanel(); if (state.mount) state.mount.list.scrollTop = 0; }
  function search(q) {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { state.q = q || ""; renderList(); if (state.mount) state.mount.list.scrollTop = 0; }, 90);
  }
  function dig() {
    const pool = (state.list.length ? state.list : results()).filter(g => g.albums.length && g.slug !== state.genre);
    if (!pool.length) return;
    const g = pool[Math.floor(Math.random() * pool.length)];
    select(g.slug);
    const row = state.mount && state.mount.list.querySelector(`.rymRow[data-slug="${CSS.escape(g.slug)}"]`);
    if (row) row.scrollIntoView({ block: "nearest" });
  }
  function escape() { // true when it closed something
    if (state.player) { stopPlayer(); return true; }
    if (!PHONE && state.genre) { closeGenre(); return true; }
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
    if (window.EN_MUSIC) window.EN_MUSIC.pause();
    if (!state.built) {
      state.built = true;
      m.list.addEventListener("click", e => { const b = e.target.closest(".rymRow[data-slug]"); if (b) select(b.dataset.slug); });
    }
    m.list.hidden = false;
    renderPanel();
    if (state.pack) { renderList(); if (opts.genre) select(opts.genre); return; }
    m.list.replaceChildren(el("p", { class: "rymNone" }, "Loading the RYM archive…"));
    loadPack().then(() => {
      if (!state.open) return;
      renderPanel(); renderList();
      if (opts.genre) select(opts.genre);
    }, () => {
      m.list.replaceChildren(el("div", { class: "rymEmpty" }, el("h3", {}, "The RYM archive isn't installed"),
        el("p", {}, "This copy has the RYM browser but not the archive, which is made locally and kept out of the public site. Put it at data/rym.js.")));
      if (m.count) m.count.textContent = "";
    });
  }
  function close() {
    state.open = false;
    closeGenre(true);
    const m = state.mount;
    if (m && m.list) { m.list.hidden = true; }
    state.mount = null;
  }

  window.RYMMode = {
    open, close, search, setTier, setSort, dig, escape,
    select: slug => (slug ? select(slug) : closeGenre()),
    tiers, sorts: () => SORTS.slice(), tier: () => state.tier, sort: () => state.sort,
    stop: stopPlayer,
    genre: () => state.genre,
    available: () => !!window.RYM_PACK,
    loaded: () => !!state.pack,
  };
})();
