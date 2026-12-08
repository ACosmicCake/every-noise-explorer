"use strict";
/* Spotify without any setup: Spotify's own embedded player, shown whole in the player bar.
   It uses whatever Spotify login this browser already has; nothing here sees that login.
   Loaded from open.spotify.com only after the listener switches it on. */
(() => {
const KEY = "en-sp-embed", API_URL = "https://open.spotify.com/embed/iframe-api/v1";
const get = () => { try { return localStorage.getItem(KEY) === "1"; } catch { return false; } };
const idle = () => ({ paused: true, pos: 0, dur: 0, at: 0 });
let enabled = get(), broken = "", api = null, ctl = null, making = null, st = idle(), want = "", old = "", begun = false, over = false, played = false, watch = 0, asking = false, fails = 0;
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
    const h = host(), d = document.createElement("div"); h.classList.remove("ready"); h.replaceChildren(d);
    const t = setTimeout(() => { making = null; h.replaceChildren(); rej(new Error("Spotify's player didn't start.")); }, 12000);
    A.createController(d, { uri: uri(id), width: "100%", height: 80, theme: "dark" }, c => {
      const f = h.querySelector("iframe"); if (f) { f.title = "Spotify player"; f.loading = "eager"; } // not lazily, or it never starts in a tab out of sight
      c.addListener("playback_started", started); c.addListener("playback_update", update); c.addListener("error", refused);
      c.addListener("ready", () => { clearTimeout(t); if (making) { ctl = c; c.now = id; fails = 0; h.classList.add("ready"); res(c); } });
    });
  }), e => { making = null; throw e; });
}
function reset() { // drops the player, so the next song makes one that sees a new login
  clearTimeout(watch); if (ctl) try { ctl.destroy(); } catch {}
  ctl = making = null; want = ""; begun = over = false; st = idle(); old = ""; const h = host(); if (h) { h.classList.remove("ready"); h.replaceChildren(); }
}
function first(u) { // late news about the song before is ignored until ours begins
  if (!want || u === old && u !== uri(want)) return false;
  begun = played = true; over = false; asking = false; clearTimeout(watch); return true;
}
function started(e) { const u = e.data && e.data.playingURI; if (begun && !over || !u || !first(u)) return; st = { ...st, paused: false, at: Date.now() }; tell("onchange"); }
function update(e) {
  const d = e.data || {}; if (!want) return;
  if (!begun && (d.isPaused || !d.playingURI || !first(d.playingURI))) return;
  if (d.playingURI === old && old !== uri(want)) return;
  const end = d.duration > 0 && (d.position >= d.duration - 150 || d.isPaused && d.position === 0 && st.dur && now() > st.dur - 1500);
  if (over) { if (end || d.isPaused) return; over = false; } // started again by hand
  if (end) { over = true; st = { paused: true, pos: 0, dur: d.duration, at: Date.now() }; tell("onchange"); return tell("onended"); }
  st = { paused: !!d.isPaused, pos: d.position || 0, dur: d.duration || 0, at: Date.now() };
  tell("onlength", st.dur); tell("onchange");
}
function drop() { clearTimeout(watch); want = ""; st = idle(); if (ctl) ctl.pause(); tell("onfail"); }
function refused(e) { // Spotify won't play this one here
  const d = e.data || {}, m = String(d.message || "").match(/spotify:track:(\w+)/);
  if (want && !begun && d.recoverable === false && (!m || m[1] === want)) drop();
}
function late(id) {
  if (want !== id || begun) return;
  if (played) return drop();
  asking = true; st = { ...st, paused: true }; tell("onchange"); tell("onask"); // nothing has played yet: the browser probably wants a click on Spotify's own button
}
async function start(id) {
  clearTimeout(watch); old = want && begun ? uri(want) : old; want = id; begun = over = false; st = { paused: false, pos: 0, dur: 0, at: Date.now() };
  const fresh = !ctl;
  try {
    const c = await make(id); if (want !== id) return;
    if (!fresh || c.now !== id) c.loadUri(uri(id));
    c.now = id;
    if (st.paused) return;
    c.play(); watch = setTimeout(() => late(id), 9000);
  } catch (e) { if (want === id) { want = ""; st = idle(); if (++fails > 1) broken = e.message; } throw e; } // one bad moment is forgiven
}
const E = window.SpotifyEmbed = {
  onchange: null, onended: null, onfail: null, onask: null, onlength: null,
  supported: /^https?:$/.test(location.protocol),
  on: () => enabled && !broken && E.supported, enabled: () => enabled, broken: () => broken, asking: () => asking,
  set(v) { enabled = v; broken = ""; try { v ? localStorage.setItem(KEY, "1") : localStorage.removeItem(KEY); } catch {} if (v) load().catch(() => {}); else reset(); },
  warm() { if (E.on()) load().catch(() => {}); },
  api: load, // Spotify's script, shared with RYM mode's album player (it allows one loader per page)
  start, reset, paused: () => st.paused, begun: () => begun, pos: () => now() / 1000, dur: () => st.dur / 1000,
  pause() { clearTimeout(watch); if (!want && st.paused) return; st = { ...st, pos: now(), paused: true, at: Date.now() }; if (ctl) ctl.pause(); tell("onchange"); },
  resume() { if (!want) return; if (!ctl) return start(want).catch(() => tell("onfail")); st = { ...st, paused: false, at: Date.now() }; if (over) { over = begun = false; st.pos = 0; ctl.loadUri(uri(want)); } begun ? ctl.resume() : ctl.play(); if (!begun) { const id = want; clearTimeout(watch); watch = setTimeout(() => late(id), 9000); } tell("onchange"); },
  seek(s) { if (ctl) { st = { ...st, pos: s * 1000, at: Date.now() }; ctl.seek(s); } },
};
})();
