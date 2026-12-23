"use strict";
/* Spotify in the phone app. Linking uses the listener's own Spotify app (Client ID, no secret) and PKCE: the sign-in
   happens in the phone's browser and comes back through everynoise://spotify. The keys stay on this phone and go only
   to accounts.spotify.com and api.spotify.com.
   With Premium, whole songs play in the Spotify app on this phone, steered from here (Spotify Connect); the song after
   is handed over too, so it goes on with the screen off. Anyone linked can save songs to their Spotify library. */
window.Sp = (() => {
const AUTH = "https://accounts.spotify.com/authorize", TOKEN = "https://accounts.spotify.com/api/token", API = "https://api.spotify.com/v1";
const REDIRECT = "everynoise://spotify";
const SCOPES = "user-library-modify user-library-read user-read-private user-read-playback-state user-modify-playback-state user-read-currently-playing";
const K = { id: "en-sp-client", tok: "en-sp-token", pend: "en-sp-pending", play: "en-sp-play" };
const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const write = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const okClient = id => /^[0-9a-f]{32}$/i.test(id || ""), okId = id => /^[A-Za-z0-9]{22}$/.test(id || "");
const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const random = n => b64url(crypto.getRandomValues(new Uint8Array(n)));
const challenge = async v => b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v)));
const openOut = url => window.Android ? Android.openUrl(url) : window.open(url, "_blank");
class SpErr extends Error { constructor(msg, kind) { super(msg); this.kind = kind; } }

let token = read(K.tok), play = read(K.play) !== false, notice = "", saved = new Map();
const S = { onchange: null, ontrack: null, onended: null, onfail: null, onstate: null };
const tell = (k, ...a) => { if (S[k]) S[k](...a); };

// ---------- linking
async function link(id) {
  id = (id || "").trim();
  if (!okClient(id)) throw new SpErr("A Client ID is 32 letters and numbers. Copy it from your app in the Spotify dashboard.");
  write(K.id, id);
  const verifier = random(48), state = random(16);
  write(K.pend, { verifier, state, id });
  openOut(AUTH + "?" + new URLSearchParams({ client_id: id, response_type: "code", redirect_uri: REDIRECT, state, scope: SCOPES, code_challenge_method: "S256", code_challenge: await challenge(verifier) }));
}
async function tokenRequest(body) {
  let r;
  try { r = await fetch(TOKEN, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(body), credentials: "omit" }); }
  catch { throw new SpErr("Couldn't reach Spotify. Check the internet connection.", "network"); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new SpErr(d.error === "invalid_client" ? "Spotify doesn't recognise that Client ID." : d.error === "invalid_grant" ? "The Spotify link has expired. Link it again." : `Spotify sign-in failed (${d.error || r.status}).`, d.error || "http");
  return d;
}
function keep(d, old = {}) {
  token = { access: d.access_token, refresh: d.refresh_token || old.refresh, expires: Date.now() + (d.expires_in || 3600) * 1000, id: old.id, name: old.name || "", premium: old.premium, scope: d.scope || old.scope || "" };
  write(K.tok, token);
}
// the browser sends the sign-in back to the app, which calls this with what came after the "?"
window.spotifyBack = async query => {
  const back = new URLSearchParams(query || ""), pend = read(K.pend);
  write(K.pend, null);
  if (!pend || back.get("state") !== pend.state) { notice = "That sign-in didn't start here, so it was ignored. Try linking again."; return tell("onchange", notice); }
  if (back.has("error")) {
    const e = back.get("error");
    notice = e === "access_denied" ? "You cancelled the Spotify link." : e === "server_error" ? "Spotify refused the link. An app in development mode works only if the account that made it has Premium, and every account using it is listed under User Management in the Spotify dashboard." : "Spotify said: " + e;
    return tell("onchange", notice);
  }
  try {
    keep(await tokenRequest({ grant_type: "authorization_code", code: back.get("code"), redirect_uri: REDIRECT, client_id: pend.id, code_verifier: pend.verifier }), { id: pend.id });
    notice = "";
    try { const me = await api("GET", "/me"); token.name = me.display_name || me.id || ""; token.premium = me.product === "premium"; write(K.tok, token); } catch (e) { notice = e.message; }
    tell("onchange", notice || (token.premium ? "Spotify linked. Songs now play whole in the Spotify app." : "Spotify linked. Whole songs need Premium; you can save songs to your library."));
  } catch (e) { notice = e.message; tell("onchange", notice); }
};
function unlink(msg = "") { token = null; saved.clear(); write(K.tok, null); notice = msg; stopWatch(); cur = ""; tell("onchange", msg); }
let refreshing = null; // one refresh at a time: a second one with the same refresh token could be refused, and unlink Spotify
async function access(force) {
  if (!token) throw new SpErr("Spotify isn't linked.", "unlinked");
  if (!force && Date.now() < token.expires - 60000) return token.access;
  return refreshing ||= (async () => {
    try { keep(await tokenRequest({ grant_type: "refresh_token", refresh_token: token.refresh, client_id: token.id }), token); }
    catch (e) { if (e.kind === "invalid_grant" || e.kind === "invalid_client") unlink(e.message); throw e; }
    return token.access;
  })().finally(() => { refreshing = null; });
}
async function api(method, path, body, retried) {
  const t = await access(retried);
  let r;
  try { r = await fetch(API + path, { method, headers: { Authorization: "Bearer " + t, ...(body ? { "Content-Type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), credentials: "omit" }); }
  catch { throw new SpErr("Couldn't reach Spotify. Check the internet connection.", "network"); }
  if (r.status === 401 && !retried) return api(method, path, body, true);
  if (!r.ok) {
    const d = await r.json().catch(() => ({})), why = (d.error && (d.error.reason || d.error.message)) || "";
    throw new SpErr(r.status === 404 && path.startsWith("/me/player") ? "The Spotify app isn't open on this phone." :
      r.status === 403 && path.startsWith("/me/player") ? (why === "PREMIUM_REQUIRED" ? "Playing whole songs here needs Spotify Premium." : "Spotify won't play that song here.") :
      r.status === 403 ? "Spotify refused. Your account must be listed under User Management in your app's Spotify dashboard." :
      r.status === 429 ? "Too many requests to Spotify. Wait a moment." : `Spotify error ${r.status}.`, r.status);
  }
  const text = await r.text();
  try { return text ? JSON.parse(text) : null; } catch { return null; }
}

// ---------- library
const uris = id => "?" + new URLSearchParams({ uris: "spotify:track:" + id });
async function save(id, on) { await api(on ? "PUT" : "DELETE", "/me/library" + uris(id)); saved.set(id, on); }
async function isSaved(id) { if (!saved.has(id)) { const d = await api("GET", "/me/library/contains" + uris(id)); saved.set(id, !!(Array.isArray(d) && d[0])); } return saved.get(id); }

// ---------- other songs by an artist
const same = s => s.toLowerCase().replace(/&/g, "and").normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, "").replace(/^the(?=.{3})/, "");
async function byArtist(a) {
  if (!token) return [];
  let d; try { d = await api("GET", "/search?" + new URLSearchParams({ q: `artist:"${a.replace(/"/g, "")}"`, type: "track", limit: "10" })); } catch { return []; }
  return ((d && d.tracks && d.tracks.items) || []).filter(t => t && okId(t.id) && t.is_playable !== false && t.artists.some(x => same(x.name) === same(a)))
    .map(t => ({ track: t.name, artist: t.artists.map(x => x.name).join(", "), track_id: t.id, preview: "", url: "", page: "", via: "" }));
}

// ---------- the player: the Spotify app on this phone, steered by Spotify Connect
let cur = "", after = "", device = "", st = { paused: true, pos: 0, dur: 0, at: 0 }, begun = false, watch = 0, hidden = false;
// gen: which start the answers belong to, so a late answer about an earlier song never counts for this one. chain: the
// play requests go one after another, so on a slow connection they can't arrive out of order and leave Spotify on an
// earlier song than the one shown. startedAt and asked: a start Spotify hasn't taken after 5 seconds is asked again.
let gen = 0, chain = Promise.resolve(), startedAt = 0, asked = 0, playBody = null;
const inTurn = fn => { const p = chain.then(fn); chain = p.catch(() => {}); return p; };
const on = () => !!token && token.premium !== false && play && /user-modify-playback-state/.test(token.scope || "");
const now = () => st.paused ? st.pos : Math.min(st.dur || Infinity, st.pos + Date.now() - st.at);
const known = () => { try { return device = localStorage.getItem("en-sp-device") || ""; } catch { return ""; } };
const onDev = () => device ? "?device_id=" + encodeURIComponent(device) : ""; // pause this phone's Spotify, not whatever is active
// This phone's Spotify, as Spotify Connect sees it. When it isn't there (the Spotify app isn't running), the app is
// opened by itself and this waits up to 20 seconds for it to show up, so playing needs nothing from the person.
let waking = null;
const wake = () => window.Android && Android.wakeSpotify ? Android.wakeSpotify() : openOut("spotify:"); // opens Spotify, and comes back here
async function findDevice() {
  try { return await lookDevice(); }
  catch (e) {
    if (e.kind !== "nodevice" || !window.Android) throw e;
    if (!waking) waking = (async () => {
      wake();
      for (let t = 0; t < 20; t++) {
        await new Promise(r => setTimeout(r, 1000));
        try { return await lookDevice(); } catch (x) { if (x.kind !== "nodevice") throw x; }
      }
      throw new SpErr("Spotify didn't show up after opening it. Press play there once, then try again.", "nodevice");
    })().finally(() => { waking = null; });
    return waking;
  }
}
// The phone's Spotify is listed but asleep and won't take the play: open the app and try again for up to 15 seconds
async function wakeThenPlay(go) {
  device = ""; await findDevice();
  try { return await go(); } catch (e) { if (e.kind !== 404 && e.kind !== 502 || !window.Android) throw e; }
  wake();
  for (let t = 0; t < 15; t++) {
    await new Promise(r => setTimeout(r, 1000));
    try { device = ""; await lookDevice(); return await go(); } catch (e) { if (e.kind !== 404 && e.kind !== 502 && e.kind !== "nodevice") throw e; }
  }
  throw new SpErr("Spotify didn't start playing after opening it. Press play there once, then try again.", "nodevice");
}
async function lookDevice() {
  const d = await api("GET", "/me/player/devices"), list = (d && d.devices) || [];
  // only ever this phone: never a laptop or speaker, and never another phone on the account
  const N = window.Android, low = t => (t || "").toLowerCase().trim();
  const model = low(N && N.model ? N.model() : ""), short = low(N && N.model ? N.model().split(" ").slice(1).join(" ") : ""); // "unihertz jelly star", "jelly star"
  const generic = new Set(["pro", "plus", "max", "mini", "lite", "ultra", "phone", "edition", "the", "and", "5g", "4g"]);
  const words = model.split(/\s+/).filter(w => w.length > 2 && !generic.has(w));
  let mine = ""; try { mine = localStorage.getItem("en-sp-device") || ""; } catch {}
  const score = x => { const n = low(x.name); if (x.id === mine) return 100; if (model && (n === model || n === short || n.includes(model) || short && n.includes(short))) return 50; return words.filter(w => n.includes(w)).length; };
  const ranked = list.map(x => [score(x), x]).filter(([sc]) => sc > 0).sort((a, b) => b[0] - a[0] || b[1].is_active - a[1].is_active);
  const phones = list.filter(x => x.type === "Smartphone");
  const phone = ranked.length ? ranked[0][1] : phones.length === 1 ? phones[0] : null; // several phones and none is clearly this one: play here instead
  if (phone) try { localStorage.setItem("en-sp-device", phone.id); } catch {}
  if (!phone) throw new SpErr("Open the Spotify app once, so this phone shows up in Spotify, then press play again.", "nodevice");
  return device = phone.id;
}
async function start(id, next) { // plays id, then next (if given) by itself
  if (!okId(id)) throw new SpErr("", "id");
  cur = id; after = okId(next) ? next : ""; begun = false; st = { paused: false, pos: 0, dur: 0, at: Date.now() }; gen++; startedAt = Date.now(); asked = 0;
  const body = playBody = { uris: ["spotify:track:" + id, ...(after ? ["spotify:track:" + after] : [])] };
  const go = () => inTurn(async () => { if (cur !== id) return; const dev = device || known() || await findDevice(); if (cur !== id) return; return api("PUT", "/me/player/play?" + new URLSearchParams({ device_id: dev }), body); }); // a newer song may have been asked for meanwhile; this phone's Spotify from last time is tried without a lookup
  try { await go(); }
  catch (e) {
    if (e.kind !== 404 && e.kind !== 502) throw e;
    if (cur !== id) return; await wakeThenPlay(go); // the phone's Spotify had gone to sleep: wake it by name, else open it
  }
  if (cur !== id) { if (!cur) api("PUT", "/me/player/pause" + onDev()).catch(() => {}); return; } // stopped while it was starting: the late start is undone
  if (st.paused) api("PUT", "/me/player/pause" + onDev()).catch(() => {}); // paused while it was starting
  poll(1200);
}
function setNext(next) { // the song after changed: start again from where this one is, with the new one after
  next = okId(next) ? next : "";
  if (next === after || !cur) return;
  after = next;
  if (!begun) return;
  const id = cur, body = playBody = { uris: ["spotify:track:" + cur, ...(after ? ["spotify:track:" + after] : [])] };
  inTurn(() => cur === id ? api("PUT", "/me/player/play?" + new URLSearchParams({ device_id: device }), { ...body, position_ms: Math.round(now()) }) : null).catch(() => {});
}
function stopWatch() { clearTimeout(watch); watch = 0; }
function poll(ms) { stopWatch(); if (cur) watch = setTimeout(check, hidden ? Math.max(ms, 10000) : ms); } // out of sight: less often, but on, so Keep playing hands Spotify the next song before it runs out
async function check() { // what the Spotify app is doing
  watch = 0; if (!cur) return;
  const g0 = gen, want = cur;
  let d; try { d = await api("GET", "/me/player"); } catch { if (g0 === gen) poll(5000); return; }
  if (g0 !== gen || cur !== want) return; // asked before another song started: that start keeps its own watch
  const id = d && d.item && d.item.id;
  if (!d || !id) { // nothing playing: it ended, or Spotify was closed
    if (begun) { const was = cur; cur = ""; st.paused = true; if (now() > st.dur - 4000) tell("onended", was); else tell("onstate"); }
    else poll(1500);
    return;
  }
  if (id === cur) {
    st = { paused: !d.is_playing, pos: d.progress_ms || 0, dur: (d.item.duration_ms) || 0, at: Date.now() };
    if (d.is_playing) begun = true;
    if (begun && !d.is_playing && st.pos === 0) { cur = ""; tell("onended", id); return; }
    tell("onstate");
  } else if (id === after && begun) { // went on to the next song by itself
    const was = cur; cur = id; after = ""; st = { paused: !d.is_playing, pos: d.progress_ms || 0, dur: d.item.duration_ms || 0, at: Date.now() };
    tell("ontrack", was, id);
  } else if (begun) { cur = ""; st.paused = true; tell("onstate", "elsewhere"); return; } // something else is playing in Spotify now
  else if (!st.paused && Date.now() - startedAt > 5000 && asked < 2 && playBody) { // still on another song: the start was lost or overtaken, so ask again
    asked++; const body = playBody; inTurn(() => cur === want ? api("PUT", "/me/player/play?" + new URLSearchParams({ device_id: device }), body) : null).catch(() => {});
  }
  poll(st.paused ? 4000 : Math.max(400, Math.min(2000, st.dur - now() + 400))); // near the end, look again just after it: the next song shows as it starts
}
// Made ready before the first song: a fresh key, and this phone's Spotify found, so pressing play sends just the play
function warm() {
  if (!on()) return;
  access(Date.now() > token.expires - 10 * 60000).catch(() => {});
  if (!device) lookDevice().catch(() => {}); // never opens Spotify by itself; that waits for a press of play
}
// The app's page was made new (Android stops it now and then to free memory) while Spotify played on: take the song up
// again where it is. mine(id): whether it is one the page knows. Resolves to its id, or "" when Spotify plays something else
async function join(mine) {
  if (!on() || cur) return "";
  const g0 = gen, d = await api("GET", "/me/player"), id = d && d.is_playing && d.item && d.item.id;
  if (!id || cur || g0 !== gen || !mine(id)) return "";
  cur = id; after = ""; begun = true; gen++; device = (d.device && d.device.id) || device; st = { paused: false, pos: d.progress_ms || 0, dur: d.item.duration_ms || 0, at: Date.now() };
  poll(1000); return id;
}
const player = {
  join,
  on, start, setNext, warm,
  paused: () => st.paused, begun: () => begun, pos: () => now() / 1000, dur: () => st.dur / 1000, current: () => cur,
  pause() { if (!cur) return; st = { ...st, pos: now(), paused: true, at: Date.now() }; api("PUT", "/me/player/pause" + onDev()).catch(() => {}); tell("onstate"); poll(3000); },
  resume() { if (!cur) return; if (!begun) return start(cur, after).catch(e => tell("onfail", e)); st = { ...st, paused: false, at: Date.now() }; (async () => api("PUT", "/me/player/play?" + new URLSearchParams({ device_id: device || await findDevice() })))().catch(e => tell("onfail", e)); tell("onstate"); poll(1500); },
  seek(s) { if (!cur) return; st = { ...st, pos: s * 1000, at: Date.now() }; api("PUT", "/me/player/seek?" + new URLSearchParams({ position_ms: Math.round(s * 1000), ...(device ? { device_id: device } : {}) })).catch(() => {}); },
  stop() { if (cur && !st.paused) api("PUT", "/me/player/pause" + onDev()).catch(() => {}); cur = ""; after = ""; begun = false; st = { paused: true, pos: 0, dur: 0, at: 0 }; stopWatch(); },
  seen(v) { hidden = !v; if (cur) poll(v ? 100 : 10000); }, // the page can be seen again: catch up with Spotify
};

// ---------- settings
function setPlay(v) { play = v; write(K.play, v); tell("onchange", ""); }
const status = () => ({ linked: !!token, name: token ? token.name : "", premium: token ? token.premium : null, play, notice, clientId: read(K.id) || "" });
// RYM mode's "Find on Spotify": the album only when the artist and the title are the same once case, accents, punctuation
// and words like "remastered" or "(deluxe edition)" are set aside. Never another album by the same artist.
function albumKey(s) {
  return String(s || "").toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/&/g, " and ")
    .replace(/\s*[([][^)\]]*[)\]]/g, " ").replace(/\s+-\s+.*$/, "")
    .replace(/\b(remaster(ed)?|deluxe|edition|expanded|anniversary|version|bonus)\b/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

async function searchAlbum(artist, album, year) {
  if (!token) throw new SpErr("Spotify isn't linked.", "unlinked");
  const want = albumKey(album), who = albumKey(artist);
  if (!want || !who) return null;
  const q = `artist:"${String(artist || "").replace(/"/g, "")}" album:"${String(album || "").replace(/"/g, "")}"`;
  const d = await api("GET", "/search?" + new URLSearchParams({ q, type: "album", limit: "10" }));
  for (const a of (d && d.albums && d.albums.items) || []) {
    if (!a || !okId(a.id) || albumKey(a.name) !== want) continue;
    const names = (a.artists || []).map(x => albumKey(x.name));
    if (!names.includes(who) && albumKey((a.artists || []).map(x => x.name).join(" and ")) !== who) continue;
    const y = parseInt((a.release_date || "").slice(0, 4), 10);
    if (year && y && y < Number(year) - 1) continue; // released before the album: another record with the same name
    return { id: a.id, name: a.name, artist: (a.artists || []).map(x => x.name).join(", "), year: y || null,
      art: (a.images && a.images[0] && a.images[0].url) || "", playable: a.is_playable !== false };
  }
  return null;
}

// RYM mode: a whole album from its first song, in this phone's Spotify app. Every Noise's own song stops first.
async function playAlbum(id) {
  if (!okId(id)) throw new SpErr("", "id");
  if (!on()) throw new SpErr("", "off");
  const was = !!cur; player.stop(); if (was) await new Promise(r => setTimeout(r, 300)); // its pause goes first, when a song of ours was playing there
  const go = async () => api("PUT", "/me/player/play?" + new URLSearchParams({ device_id: device || await findDevice() }), { context_uri: "spotify:album:" + id, offset: { position: 0 }, position_ms: 0 });
  try { await go(); }
  catch (e) { if (e.kind !== 404 && e.kind !== 502) throw e; await wakeThenPlay(go); } // the phone's Spotify had gone to sleep
}

// RYM albums playing in the Spotify app: pause and go on there
const remote = {
  pause: () => api("PUT", "/me/player/pause" + onDev()),
  resume: async () => api("PUT", "/me/player/play?" + new URLSearchParams({ device_id: device || await findDevice() })),
  next: () => api("POST", "/me/player/next" + onDev()), // a song on or back in the album
  prev: () => api("POST", "/me/player/previous" + onDev()),
  now: async () => { const d = await api("GET", "/me/player/currently-playing"); const t = d && d.item; return t ? { title: t.name, artist: (t.artists || []).map(x => x.name).join(", "), n: t.track_number, album: t.album && t.album.name, on: !!d.is_playing } : null; },
};

Object.assign(S, { link, unlink, status, setPlay, save, isSaved, byArtist, okId, player, redirect: REDIRECT, playAlbum, remote, openApp: id => openOut(okId(id) ? "https://open.spotify.com/track/" + id : "spotify:"), searchAlbum });
return S;
})();
