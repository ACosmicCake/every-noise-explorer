"use strict";
/* Spotify without any setup: Spotify's own embedded player, shown whole in the player bar.
   It uses whatever Spotify login this browser already has; nothing here sees that login.
   Loaded from open.spotify.com only after the listener switches it on. */
(() => {
const KEY = "en-sp-embed", API_URL = "https://open.spotify.com/embed/iframe-api/v1";
const get = () => { try { return localStorage.getItem(KEY) === "1"; } catch { return false; } };
const idle = () => ({ paused: true, pos: 0, dur: 0, at: 0 });
let enabled = get(), broken = "", api = null, ctl = null, making = null, st = idle(), want = "", old = "", begun = false, over = false, played = false, watch = 0, asking = false, fails = 0;
let loading = "", kicks = 0, kickTimer = 0, kickEnd = 0; // loading: the song the player was told to load, until it says it has it
const uri = id => "spotify:track:" + id;
const host = () => document.getElementById("spCard");
const now = () => st.paused ? st.pos : Math.min(st.dur || Infinity, st.pos + Date.now() - st.at);
const tell = (k, v) => { if (E[k]) E[k](v); };

function load() { // Spotify's script, once
  return api ||= new Promise((res, rej) => {
    const s = document.createElement("script"); s.src = API_URL; s.async = true;
    const no = () => { clearTimeout(t); s.remove(); api = null; rej(new Error("Couldn't load Spotify's player.")); }, t = setTimeout(no, 12000);
    window.onSpotifyIframeApiReady = A => { clearTimeout(t); res(A); };
    s.onerror = no; document.head.append(s);
  });
}
function make(id) {
  return making ||= load().then(A => new Promise((res, rej) => {
    const mine = making, h = host(), d = document.createElement("div"); h.classList.remove("ready"); h.replaceChildren(d);
    const t = setTimeout(() => { making = null; h.replaceChildren(); rej(new Error("Spotify's player didn't start.")); }, 12000);
    A.createController(d, { uri: uri(id), width: "100%", height: 80, theme: "dark" }, c => {
      const f = h.querySelector("iframe"); if (f) { f.title = "Spotify player"; f.loading = "eager"; } // not lazily, or it never starts in a tab out of sight
      c.addListener("playback_started", started); c.addListener("playback_update", update); c.addListener("error", refused);
      c.addListener("ready", () => { clearTimeout(t); loaded(); if (making === mine && ctl !== c) { ctl = c; c.now = id; fails = 0; h.classList.add("ready"); res(c); } });
    });
  }), e => { making = null; throw e; });
}
function reset() { // drops the player, so the next song makes one that sees a new login
  clearTimeout(watch); stopKicks(); loading = ""; if (ctl) try { ctl.destroy(); } catch {}
  ctl = making = null; want = ""; begun = over = false; st = idle(); old = ""; const h = host(); if (h) { h.classList.remove("ready"); h.replaceChildren(); }
}
function first(u) { // late news about the song before is ignored until ours begins
  if (!want || u === old && u !== uri(want)) return false;
  begun = played = true; resumed = Date.now(); over = false; asking = false; clearTimeout(watch); return true;
}
function started(e) { const u = e.data && e.data.playingURI; if (u) loaded(u); if (begun && !over || !u || !first(u)) return; st = { ...st, paused: false, at: Date.now() }; tell("onchange"); }
function update(e) {
  const d = e.data || {}; if (d.playingURI) loaded(d.playingURI); if (!want) return;
  if (d.playingURI === uri(want) && (!d.isPaused || d.isBuffering)) stopKicks(); // it is starting: asking again could start it over
  if (!begun && (d.isPaused || !d.playingURI || !first(d.playingURI))) return;
  if (d.playingURI === old && old !== uri(want)) return;
  const end = d.duration > 0 && (d.position >= d.duration - 150 || d.isPaused && d.position === 0 && st.dur && now() > st.dur - 1500);
  if (over) { if (end || d.isPaused) return; over = false; } // started again by hand
  if (end) { over = true; st = { paused: true, pos: 0, dur: d.duration, at: Date.now() }; tell("onchange"); return tell("onended"); }
  if (d.isPaused || (d.position || 0) !== moved.pos) moved = { pos: d.position || 0, at: Date.now(), asked: false };
  st = { paused: !!d.isPaused, pos: d.position || 0, dur: d.duration || 0, at: Date.now() };
  tell("onlength", st.dur); tell("onchange");
}
// Spotify's card can say it plays while nothing is heard. Its time then stands still: after 6 seconds it is asked to go on,
// and after 15 the bar says it is paused, so a press of play starts the song again
let moved = { pos: 0, at: 0, asked: false };
setInterval(() => {
  if (!want || !begun || over || st.paused || !ctl) return;
  const idle = Date.now() - Math.max(moved.at, resumed);
  if (idle > 15000) { st = { ...st, pos: moved.pos, paused: true, at: Date.now() }; begun = false; tell("onchange"); }
  else if (idle > 6000 && !moved.asked) { moved.asked = true; try { ctl.resume(); } catch {} }
}, 1000);
let resumed = 0;
function drop() { clearTimeout(watch); stopKicks(); want = ""; st = idle(); if (ctl) ctl.pause(); tell("onfail"); }
function refused(e) { // Spotify won't play this one here
  const d = e.data || {}, m = String(d.message || "").match(/spotify:track:(\w+)/);
  if (want && !begun && /no list|not loaded|cannot perform/i.test(d.message || "")) return kick(want, 250); // asked to play before the song had loaded: ask again
  if (want && !begun && d.recoverable === false && (!m || m[1] === want)) drop();
}
function late(id) {
  if (want !== id || begun) return;
  stopKicks();
  if (played) return drop();
  asking = true; st = { ...st, paused: true }; tell("onchange"); tell("onask"); // nothing has played yet: the browser probably wants a click on Spotify's own button
}
// Spotify's player drops play() if it arrives before the song has finished loading ("no list was loaded").
// So play() goes straight after the load (it works when the song loads fast), again the moment the player says
// it has the song, again soon after that error, and now and then until the song begins.
function loaded(u) { if (!loading || u && u !== uri(loading)) return; const id = loading; loading = ""; if (want === id && !begun && !st.paused) kick(id, 0); }
function swap(c, id) { loading = id; c.now = id; c.loadUri(uri(id)); } // another song into the player
function stopKicks() { clearTimeout(kickTimer); kicks = 0; }
function kick(id, wait) { // play(), again a few times while nothing has begun
  clearTimeout(kickTimer);
  kickTimer = setTimeout(() => {
    if (want !== id || begun || st.paused || !ctl || Date.now() > kickEnd) return;
    kicks++; ctl.play(); kick(id, Math.min(1500, 400 + kicks * 200));
  }, wait);
}
function go(id) { // play the song now loaded; the browser may still want a click on Spotify's own button
  stopKicks(); kickEnd = Date.now() + 8500; clearTimeout(watch); kick(id, 0); watch = setTimeout(() => late(id), 9000);
}
async function start(id) {
  clearTimeout(watch); stopKicks(); old = want && begun ? uri(want) : old; want = id; begun = over = false; st = { paused: false, pos: 0, dur: 0, at: Date.now() };
  const fresh = !ctl;
  try {
    const c = await make(id); if (want !== id) return;
    if (!fresh || c.now !== id) swap(c, id);
    if (want !== id || st.paused) return;
    go(id);
  } catch (e) { if (want === id) { want = ""; st = idle(); if (++fails > 1) broken = e.message; } throw e; } // one bad moment is forgiven
}
const E = window.SpotifyEmbed = {
  onchange: null, onended: null, onfail: null, onask: null, onlength: null,
  supported: /^https?:$/.test(location.protocol),
  on: () => enabled && !broken && E.supported, enabled: () => enabled, broken: () => broken, asking: () => asking,
  set(v) { enabled = v; broken = ""; try { v ? localStorage.setItem(KEY, "1") : localStorage.removeItem(KEY); } catch {} if (v) load().catch(() => {}); else reset(); },
  warm(id) { if (!E.on()) return; if (id && /^[A-Za-z0-9]{22}$/.test(id) && !ctl && !making) make(id).catch(() => {}); else load().catch(() => {}); }, // with a song: the player is made ahead, holding it, so a click only has to play
  api: load, // Spotify's script, shared with RYM mode's album player (it allows one loader per page)
  start, reset, paused: () => st.paused, begun: () => begun, pos: () => now() / 1000, dur: () => st.dur / 1000,
  pause() { clearTimeout(watch); stopKicks(); if (!want && st.paused) return; st = { ...st, pos: now(), paused: true, at: Date.now() }; if (ctl) ctl.pause(); tell("onchange"); },
  resume() {
    if (!want) return; if (!ctl) return start(want).catch(() => tell("onfail"));
    const id = want; st = { ...st, paused: false, at: Date.now() }; resumed = Date.now(); moved.asked = false; asking = false; tell("onchange");
    if (over) { over = begun = false; st.pos = 0; swap(ctl, id); go(id); return; } // played to the end: from the top
    if (begun) ctl.resume(); else go(id);
  },
  seek(s) { if (ctl) { st = { ...st, pos: s * 1000, at: Date.now() }; ctl.seek(s); } },
};
})();
