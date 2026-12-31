"use strict";
/* Links the listener's own Spotify account, saves tracks to their library and, if they allow it,
   plays full songs in the page with Spotify's Web Playback SDK (Premium only).
   Authorization Code with PKCE: no client secret and no server. Tokens stay in this
   browser's localStorage and are sent only to accounts.spotify.com and api.spotify.com. */
(() => {
const SCOPES = "user-library-modify user-library-read";
const PLAY_SCOPES = "streaming user-modify-playback-state user-read-email user-read-private"; // the SDK asks for the last two; nothing here reads them
const AUTH = "https://accounts.spotify.com/authorize", TOKEN = "https://accounts.spotify.com/api/token", API = "https://api.spotify.com/v1";
const K = { id: "en-sp-client", tok: "en-sp-token", pend: "en-sp-pending" };
const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(k => k != null)); return e; };

const read = (s, k) => { try { return JSON.parse(s.getItem(k)); } catch { return null; } };
const write = (s, k, v) => { try { v == null ? s.removeItem(k) : s.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
let token = read(localStorage, K.tok);
const E = window.SpotifyEmbed || null, card = () => !!E && E.on() && !on(); // Spotify's own player in the bar, see embed.js
const saved = new Map(); // track id -> boolean, for this visit
let notice = "", busy = false, current = null;
// iPhone and iPad (an iPad says it is a Mac, but has a touch screen). There, an app on the home screen has its own storage and
// cookies, apart from Safari's, and Spotify's player starts only from inside a tap
const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const HOME = navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;

class SpotifyError extends Error { constructor(msg, kind) { super(msg); this.kind = kind; } }
const linked = () => !!token;
const clientId = () => read(localStorage, K.id) || "";
const okClient = id => /^[0-9a-f]{32}$/i.test(id || "");
const invite = new URLSearchParams(location.search).get("spotify"); // a friend's link carries their app's Client ID, which isn't secret
let invited = "";
if (okClient(invite)) { if (!token) invited = invite; history.replaceState(null, "", location.pathname + location.hash); }
const redirectUri = () => location.origin + location.pathname.replace(/index\.html$/, "");
const onLoopback = location.protocol === "https:" || location.hostname === "127.0.0.1" || location.hostname === "[::1]";

// ---------- PKCE ----------
const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const random = n => b64url(crypto.getRandomValues(new Uint8Array(n)));
const challenge = async v => b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v)));

async function authorizeUrl(id, full) {
  const verifier = random(48), state = random(16);
  const p = { verifier, state, id, uri: redirectUri(), hash: location.hash, at: Date.now() };
  write(localStorage, K.pend, p); // also here: a home screen app can be closed and opened again while you sign in, which empties the other one
  if (!write(sessionStorage, K.pend, p))
    throw new SpotifyError("This browser is blocking storage, so sign-in can't work here.");
  return AUTH + "?" + new URLSearchParams({
    client_id: id, response_type: "code", redirect_uri: redirectUri(), state, scope: full ? SCOPES + " " + PLAY_SCOPES : SCOPES,
    code_challenge_method: "S256", code_challenge: await challenge(verifier),
  });
}
async function tokenRequest(body) {
  let r;
  try { r = await fetch(TOKEN, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(body), credentials: "omit" }); }
  catch { throw new SpotifyError("Couldn't reach Spotify. Check your connection.", "network"); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new SpotifyError(
    d.error === "invalid_client" ? "Spotify doesn't recognise that Client ID." :
    d.error === "invalid_grant" ? "The Spotify link has expired. Link it again." : `Spotify sign-in failed (${d.error || r.status}).`,
    d.error || "http");
  return d;
}
function storeToken(d, old = {}) {
  token = { access: d.access_token, refresh: d.refresh_token || old.refresh, expires: Date.now() + (d.expires_in || 3600) * 1000,
    id: old.id, name: old.name || "", scope: d.scope || old.scope || "" };
  write(localStorage, K.tok, token);
}
function forget(msg = "") { token = null; stopPlayer(); saved.clear(); savedU.clear(); write(localStorage, K.tok, null); notice = msg; render(); if (msg) toast(msg + " Until then, hearts keep songs only in your Library here.", true); }

async function accessToken(force) {
  if (!token) throw new SpotifyError("Spotify isn't linked.", "unlinked");
  const stale = t => Date.now() > t.expires - 60000;
  if (!force && !stale(token)) return token.access;
  const before = token.access;
  const run = async () => { // one refresh at a time, across tabs: refresh tokens can rotate
    token = read(localStorage, K.tok) || token;
    if (token.access !== before && !stale(token)) return token.access;
    const old = token;
    try { storeToken(await tokenRequest({ grant_type: "refresh_token", refresh_token: old.refresh, client_id: old.id }), old); }
    catch (e) { if (e.kind === "invalid_grant" || e.kind === "invalid_client") forget(e.message); throw e; }
    return token.access;
  };
  return navigator.locks ? navigator.locks.request("en-sp-refresh", run) : run();
}

// ---------- API ----------
async function api(method, path, retried, body) {
  const t = await accessToken(retried);
  let r;
  try { r = await fetch(API + path, { method, headers: { Authorization: "Bearer " + t, ...(body ? { "Content-Type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), credentials: "omit" }); }
  catch { throw new SpotifyError("Couldn't reach Spotify. Check your connection.", "network"); }
  if (r.status === 401 && !retried) return api(method, path, true, body);
  if (!r.ok) {
    const d = await r.json().catch(() => ({})), why = (d.error && (d.error.reason || d.error.message)) || "";
    const player = path.startsWith("/me/player");
    const msg = (player && { 403: "Spotify won't play this song here.", 404: "Spotify's player in this page isn't ready.", 400: "Spotify couldn't play this song." }[r.status]) || {
      401: "Spotify no longer accepts this link. Unlink and link again.",
      403: "Spotify refused. The app owner needs Premium, and your account must be added under User Management in the Spotify dashboard.",
      429: why === "QUOTA_EXCEEDED" ? "Spotify's daily limit for your app is used up. Try again later." : "Too many requests. Wait a moment and try again.",
      400: "Spotify couldn't find this track. It may have been removed.", 404: "Spotify couldn't find this track. It may have been removed.",
    }[r.status] || `Spotify error ${r.status}.`;
    throw new SpotifyError(msg, r.status);
  }
  const text = await r.text();
  try { return text ? JSON.parse(text) : null; } catch { return null; }
}
const uris = id => "?" + new URLSearchParams({ uris: "spotify:track:" + id });
const okId = id => /^[A-Za-z0-9]{22}$/.test(id);

async function save(id) { await api("PUT", "/me/library" + uris(id)); saved.set(id, true); savedU.set("spotify:track:" + id, true); }
async function remove(id) { await api("DELETE", "/me/library" + uris(id)); saved.set(id, false); savedU.set("spotify:track:" + id, false); }
// any item by its Spotify URI (a song, or a whole album from RYM mode): the same library endpoint
const savedU = new Map(); // uri -> boolean, for this visit
const okUri = u => /^spotify:(track|album):[A-Za-z0-9]{22}$/.test(u || "");
async function saveUri(u) {
  if (!okUri(u)) throw new SpotifyError("This isn't a Spotify song or album.", "id");
  await api("PUT", "/me/library?" + new URLSearchParams({ uris: u })); savedU.set(u, true);
  const t = u.match(/^spotify:track:(\w+)$/); if (t) saved.set(t[1], true);
  render();
}
async function checkUri(u) {
  if (!okUri(u) || !linked() || savedU.has(u)) return savedU.get(u);
  const d = await api("GET", "/me/library/contains?" + new URLSearchParams({ uris: u }));
  if (Array.isArray(d) && !savedU.has(u)) savedU.set(u, !!d[0]);
  return savedU.get(u);
}
const sameName = s => s.toLowerCase().replace(/&/g, "and").normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, "").replace(/^the(?=.{3})/, "");
// The same song on Spotify, for one that came from elsewhere: its id, or "". Only the same title by the same artist
// counts, so a live version or a remix is never saved in its place. Throws when Spotify can't be asked.
async function findSong(artist, title) {
  const key = t => sameName(t.replace(/\s*[([](?:feat|ft|featuring|with)\b[^)\]]*[)\]]/gi, "").replace(/\s*(?:[([][^)\]]*remaster[^)\]]*[)\]]|-\s[^-]*remaster.*$)/i, "")) || t.trim().toLowerCase();
  const names = a => [a, ...a.split(/\s*(?:,|&|\band\b|\bwith\b|\bfeat\.?|\bft\.?|\+|\/|;)\s*/i)].map(sameName).filter(Boolean), who = names(artist || "");
  if (!who.length || !title) return "";
  const bare = title.replace(/^(?:[A-H]\d{1,2}|\d{1,3})(?:\s*[.):-]\s*|\s+)/, ""); // "B1 Song", "03. Song": as YouTube's albums number them
  for (const t of new Set([title, bare].filter(Boolean))) {
    const d = await api("GET", "/search?" + new URLSearchParams({ q: `track:"${t.replace(/"/g, "")}" artist:"${artist.replace(/"/g, "")}"`, type: "track", limit: "10" }));
    const hit = ((d && d.tracks && d.tracks.items) || []).find(x => x && okId(x.id) && key(x.name) === key(t) && (x.artists || []).some(a => who.includes(sameName(a.name))));
    if (hit) return hit.id;
  }
  return "";
}

// The heart on a song: puts it in Liked Songs too, looked up there first when it came from elsewhere, and says how that went.
// liked: songs without a Spotify id of their own that were saved, or that Spotify doesn't have (those only for this visit)
const nameKey = g => sameName(g.artist || "") + "|" + sameName(g.track || ""), liked = new Set(read(localStorage, "en-liked") || []), missing = new Set();
const isLiked = g => okId(g.track_id) ? !!saved.get(g.track_id) : liked.has(nameKey(g)) || missing.has(nameKey(g));
let toldLink = false;
async function like(g) { // g: { track, artist, track_id }, already kept in the Library
  if (!linked()) { if (!toldLink) { toldLink = true; toast("Kept in your Library. To put it in Spotify's Liked Songs too, link your Spotify account in Settings."); } return; }
  const k = okId(g.track_id) ? g.track_id : nameKey(g); if (working.has(k)) return;
  working.add(k); render();
  try {
    const id = okId(g.track_id) ? g.track_id : await findSong(g.artist, g.track);
    if (!id) { missing.add(k); toast(`Kept in your Library. Spotify doesn't seem to have “${g.track}”.`); }
    else { await save(id); if (id !== k) markLiked(k); dropLater(k); if (laters().length) setTimeout(flushLikes, 4000); toast(`“${g.track}” is in your Library and Spotify's Liked Songs`); }
  } catch (e) {
    const again = later(e); if (again) { dropLater(k); write(localStorage, LATER, [{ id: g.track_id || "", title: g.track, artist: g.artist }, ...laters()].slice(0, 500)); }
    toast(`“${g.track}” didn't go to Spotify's Liked Songs. ${e.message || ""}${again ? " It will be tried again." : ""}`, true);
  }
  working.delete(k); render();
}
// Songs kept earlier, all at once: those not in Liked Songs yet are put there, 40 at a time, the oldest first. A song without a
// Spotify id is looked up. -> { added, had, none, error }: what went before an error stays
async function saveMany(list, step) { // list: { id, title, artist }, newest first
  const out = { added: 0, had: 0, none: 0, error: "" }, all = list.slice().reverse(), q = ids => "?" + new URLSearchParams({ uris: ids.map(id => "spotify:track:" + id).join(",") });
  try {
    for (let n = 0; n < all.length; n += 40) {
      const ids = new Set();
      for (const x of all.slice(n, n + 40)) { const id = okId(x.id) ? x.id : await findSong(x.artist, x.title); if (id) ids.add(id); else out.none++; }
      if (ids.size) {
        const l = [...ids], has = await api("GET", "/me/library/contains" + q(l)), left = l.filter((id, i) => !(Array.isArray(has) && has[i]));
        if (left.length) await api("PUT", "/me/library" + q(left));
        for (const id of l) saved.set(id, true); out.added += left.length; out.had += l.length - left.length;
      }
      if (step) step(Math.min(all.length, n + 40), all.length);
    }
  } catch (e) { out.error = e.message || "Spotify didn't answer."; }
  return out;
}
const manySay = r => [r.added ? `${r.added} ${r.added === 1 ? "song" : "songs"} added to Liked Songs.` : r.error ? "" : "Nothing to add.", r.had ? `${r.had} already there.` : "", r.none ? `${r.none} not found on Spotify.` : "", r.error ? "It stopped early: " + r.error : ""].filter(Boolean).join(" ");
const later = e => ![400, 404, "id"].includes(e.kind); // worth trying again: no internet, Spotify busy, or a link that has to be made again. Only a song Spotify doesn't know is given up

const LATER = "en-like-later", laters = () => read(localStorage, LATER) || [], likeKey = x => okId(x.id) ? x.id : nameKey({ track: x.title, artist: x.artist });
const dropLater = k => { const l = laters(); if (l.some(o => likeKey(o) === k)) write(localStorage, LATER, l.filter(o => likeKey(o) !== k)); };
const markLiked = k => { liked.add(k); write(localStorage, "en-liked", [...liked].slice(-2000)); };
let flushing = false;
async function flushLikes() { // likes that couldn't reach Spotify, tried again
  if (flushing || !linked() || !laters().length) return; flushing = true;
  let n = 0, last = null;
  for (const x of laters().reverse()) {
    const k = likeKey(x); if (!laters().some(o => likeKey(o) === k)) continue; // taken out meanwhile
    try { const id = okId(x.id) ? x.id : await findSong(x.artist, x.title); if (id) { await save(id); if (id !== k) markLiked(k); n++; last = x; } }
    catch (e) { if (later(e)) break; }
    dropLater(k);
  }
  flushing = false; if (n) { toast(n === 1 ? `“${last.title}” is in Spotify's Liked Songs now` : `${n} songs you liked are in Spotify's Liked Songs now`); render(); }
}
addEventListener("online", () => setTimeout(flushLikes, 1500)); setTimeout(flushLikes, 6000); setInterval(flushLikes, 5 * 60000);
let catching = "";
function catchUp() { // Settings: songs kept before their likes reached Spotify, or on another device
  const all = window.SpotifyLink.kept ? window.SpotifyLink.kept() : []; if (!all.length) return [];
  const b = el("button", { id: "catchUp", textContent: catching || `Put my ${all.length === 1 ? "kept song" : all.length + " kept songs"} in Liked Songs`, disabled: !!catching });
  b.onclick = async () => {
    const say = t => { catching = t; const x = $("catchUp"); if (x) { x.textContent = t; x.disabled = true; } }; say("Looking them up…");
    const r = await saveMany(all, (n, of) => say(`${n} of ${of}…`)); catching = ""; toast(manySay(r), !!r.error); render();
  };
  return [el("h3", { textContent: "Songs you kept earlier" }), el("p", { textContent: "A heart also puts the song in Spotify's Liked Songs. This does the same for the songs already in your Library." }), b];
}
const tracksOf = new Map(); // album id -> Promise of its songs, for RYM mode: Spotify's album player names only the album
function albumTracks(id) {
  if (!okId(id) || !linked()) return Promise.resolve([]);
  if (!tracksOf.has(id)) tracksOf.set(id, (async () => {
    const out = [];
    for (let off = 0; off < 500; off += 50) {
      const d = await api("GET", `/albums/${id}/tracks?` + new URLSearchParams({ limit: "50", offset: String(off) }));
      for (const t of (d && d.items) || []) if (t && okId(t.id)) out.push({ uri: "spotify:track:" + t.id, ms: t.duration_ms || 0, name: t.name || "", disc: t.disc_number || 1, n: t.track_number || 0 });
      if (!d || !d.next) break;
    }
    return out;
  })().catch(e => { tracksOf.delete(id); throw e; }));
  return tracksOf.get(id);
}
async function check(id) {
  const d = await api("GET", "/me/library/contains" + uris(id));
  if (Array.isArray(d) && !saved.has(id)) saved.set(id, !!d[0]);
}

// ---------- returning from Spotify (runs before app.js reads the address) ----------
const back = new URLSearchParams(location.search);
const waiting = () => { const p = read(localStorage, K.pend); return p && Date.now() - p.at < 15 * 60000 ? p : null; }; // a sign-in that was started here and hasn't come back
let pend = read(sessionStorage, K.pend), carry = ""; // carry: the code to take to the home screen app, when Spotify came back to Safari instead
if (back.has("state") && !(pend && pend.state === back.get("state"))) pend = waiting() || pend;
const returning = back.has("state") && (back.has("code") || back.has("error"));
if (returning) {
  write(sessionStorage, K.pend, null); // single use
  if (pend && back.get("state") === pend.state) write(localStorage, K.pend, null);
  history.replaceState(null, "", location.pathname + ((pend && pend.hash) || ""));
  finish();
}
async function finish() {
  if (!pend || back.get("state") !== pend.state) {
    if (IOS && !HOME && back.has("code")) { carry = back.get("state") + "." + back.get("code"); return after(true); }
    notice = "That sign-in didn't start here, so it was ignored. Try linking again."; return after();
  }
  if (back.has("error")) {
    const e = back.get("error");
    notice = e === "access_denied" ? "You cancelled the Spotify link." :
      e === "server_error" ? "Spotify refused the link (server_error). Since February 2026 an app in development mode only works if the account that made it has Premium, and every account using it is listed under User Management in the Spotify dashboard. Check both, wait a few minutes, and link again." :
      `Spotify said: ${e}`;
    return after();
  }
  busy = true;
  try {
    const d = await tokenRequest({ grant_type: "authorization_code", code: back.get("code"), redirect_uri: pend.uri, client_id: pend.id, code_verifier: pend.verifier });
    storeToken(d, { id: pend.id }); setTimeout(flushLikes, 3000); // hearts that waited for this link
    notice = "";
    try { const me = await api("GET", "/me"); if (token) { token.name = me.display_name || me.id || ""; write(localStorage, K.tok, token); } }
    catch (e) { notice = e.message; }
    toast(notice || (can() ? "Spotify linked. Songs now play in full." : "Spotify linked. Press S to save the playing song."));
    if (token && can()) { setFull(true); }
  } catch (e) { notice = e.message; }
  busy = false; after();
}
// The other half of that: the home screen app takes the code Safari was given. Only the sign-in started here fits it
function takeCode(text) {
  const p = waiting(), at = text.trim().indexOf("."), state = text.trim().slice(0, at), code = text.trim().slice(at + 1);
  if (!p) { notice = "That sign-in is too old. Press Link Spotify again."; return render(); }
  if (at < 1 || !code || state !== p.state) { notice = "That isn't the code for this sign-in. Copy it again in Safari, or start over with Link Spotify."; return render(); }
  pend = p; write(localStorage, K.pend, null); write(sessionStorage, K.pend, null);
  back.delete("error"); back.set("state", state); back.set("code", code); render(); return finish();
}
function after(show) { const go = () => { render(); if (notice || show) open(); }; document.readyState === "loading" ? addEventListener("DOMContentLoaded", go) : go(); }

// ---------- toast ----------
let toastTimer = 0;
function toast(msg, bad, undo) { // undo: puts back what was just taken out
  const show = () => {
    const t = $("toast"); t.replaceChildren(msg); t.classList.toggle("bad", !!bad); t.hidden = false;
    if (undo) { const u = document.createElement("button"); u.textContent = "Undo"; u.onclick = () => { t.hidden = true; undo(); }; t.append(u); }
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, bad || undo ? 7000 : 3500);
  };
  document.readyState === "loading" ? addEventListener("DOMContentLoaded", show) : show();
}

// ---------- full songs: Spotify's own player, running in this page ----------
const can = () => !!token && (token.scope || "").split(" ").includes("streaming");
let full = (() => { try { return localStorage.getItem("en-sp-full") !== "0"; } catch { return true; } })();
let sdk = null, device = "", ready = null, passing = false, sdkJs = null, broken = "", st = { paused: true, pos: 0, dur: 0, at: 0 }, want = "", cur = "", old = "", begun = false, over = false, watch = 0, vol = .8;
const on = () => full && can() && !broken;
function setFull(v) { full = v; broken = ""; try { localStorage.setItem("en-sp-full", v ? "1" : "0"); } catch {} if (on()) ahead(); if (P.onswitch) P.onswitch(); render(); }
function stopPlayer() { clearTimeout(watch); if (sdk) sdk.disconnect(); sdk = null; device = ""; ready = null; st = { paused: true, pos: 0, dur: 0, at: 0 }; }
function fatal(msg, pass) { const was = on(); broken = msg; passing = !!pass; /* worth another try later */ clearTimeout(watch); stopPlayer(); if (was) toast(msg + " Playing 30-second previews instead.", true); render(); }
function loadSdk() { // Spotify's script, once
  if (window.Spotify && window.Spotify.Player) return Promise.resolve();
  return sdkJs ||= new Promise((res, rej) => {
    window.onSpotifyWebPlaybackSDKReady = res;
    const s = el("script", { src: "https://sdk.scdn.co/spotify-player.js", async: true });
    s.onerror = () => { s.remove(); sdkJs = null; rej(new Error()); };
    document.head.append(s);
  });
}
const ahead = () => { (IOS ? loadSdk() : boot()).catch(() => {}); }; // so the first click can start it. On an iPhone the player itself is made in the tap (wake), or it stays silent
function boot() { // resolves once this page is a Spotify device
  return ready ||= new Promise((res, rej) => {
    const no = (msg, pass) => { clearTimeout(timer); fatal(msg, pass); rej(new SpotifyError("", "fatal")); };
    const timer = setTimeout(() => { if (!device) no("Spotify's player didn't start.", true); }, 15000);
    const make = () => {
      if (!token) return no("Spotify isn't linked.");
      if (sdk) try { sdk.disconnect(); } catch {} // the one that dropped out: two players here would fight over the song
      sdk = new Spotify.Player({ name: "Every Noise Explorer", volume: vol, getOAuthToken: cb => accessToken().then(cb, () => {}) });
      const mine = sdk; // one that was let go may still report
      sdk.addListener("ready", d => { if (sdk !== mine) return; device = d.device_id; clearTimeout(timer); res(); });
      sdk.addListener("not_ready", () => { if (sdk !== mine) return; device = ""; ready = null; if (want && begun && !st.paused) gone(); });
      sdk.addListener("initialization_error", () => no("This browser can't run Spotify's player."));
      sdk.addListener("authentication_error", () => no("Spotify didn't accept the permission to play. Link again."));
      sdk.addListener("account_error", () => no("Full songs need Spotify Premium."));
      sdk.addListener("playback_error", () => fail());
      sdk.addListener("autoplay_failed", () => { st.paused = true; if (P.onchange) P.onchange(); toast("Press play to start."); clearTimeout(watch); });
      sdk.addListener("player_state_changed", s => { if (sdk === mine) changed(s); });
      sdk.connect().then(ok => { if (!ok) no("Spotify's player couldn't connect.", true); });
    };
    if (window.Spotify && window.Spotify.Player) return make(); // at once, so it is still inside the tap
    loadSdk().then(make, () => no("Couldn't load Spotify's player.", true));
  });
}
const now = () => st.paused ? st.pos : Math.min(st.dur || Infinity, st.pos + Date.now() - st.at);
function fail() { clearTimeout(watch); if (!want || begun) return; want = ""; st = { paused: true, pos: 0, dur: 0, at: 0 }; if (sdk) sdk.pause().catch(() => {}); if (P.onfail) P.onfail(); }
let lost = false; // the song left this player, so there is nothing here to go on with: play starts it again where it was
function gone() { lost = true; st = { ...st, pos: now(), paused: true, at: Date.now() }; if (P.onchange) P.onchange(); }
// Back on screen. An iPhone puts a home screen app to sleep, which cuts its player off without a word: Spotify no longer knows
// this device, so songs failed or fell back to previews until the app was closed. A paused player is dropped, and the next
// tap makes a new one that goes on where the song was; one that should be playing is asked whether it still is
let hiddenAt = 0;
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { hiddenAt = Date.now(); return; }
  if (broken && passing) { broken = ""; passing = false; if (can() && full) ahead(); render(); }
  if (!IOS || !sdk || !device) return;
  if (!st.paused) { const mine = sdk; mine.getCurrentState().then(s => { if (sdk === mine && begun && !st.paused) changed(s); }, () => {}); }
  else if (hiddenAt && Date.now() - hiddenAt > 30000) { renew(); if (want && begun && !over) gone(); }
});
function renew() { if (sdk) try { sdk.disconnect(); } catch {} sdk = null; device = ""; ready = null; }
function changed(s) {
  if (!want) return;
  if (!s) return gone(); // playback moved to another device
  const t = s.track_window.current_track, uri = t && t.uri;
  if (!begun) { // until our song starts, late news about the song before it is ignored
    if (!uri || s.paused || (uri === old && old !== "spotify:track:" + want)) return;
    begun = true; over = false; cur = uri; clearTimeout(watch);
  } else if (!over) {
    const near = st.dur && now() > st.dur - 2500, done = s.paused && s.position === 0 && (near || (s.track_window.previous_tracks || []).some(x => x.uri === cur));
    if (uri !== cur || done) { over = true; st = { ...st, paused: true, pos: 0, at: Date.now() }; if (P.onchange) P.onchange(); if (P.onended) P.onended(); return; }
  }
  if (over) { if (s.paused || uri !== cur) return; over = false; } // started again by hand
  lost = false; st = { paused: s.paused, pos: s.position, dur: s.duration, at: Date.now() };
  if (P.onchange) P.onchange();
}
async function startSong(id, from = 0) {
  if (!okId(id)) throw new SpotifyError("", "id");
  want = id; old = cur; begun = over = lost = false; st = { paused: false, pos: from, dur: 0, at: Date.now() }; clearTimeout(watch);
  try {
    await boot();
    if (want !== id || st.paused) return;
    const go = () => api("PUT", "/me/player/play?" + new URLSearchParams({ device_id: device }), false, { uris: ["spotify:track:" + id], ...(from ? { position_ms: Math.round(from) } : {}) });
    for (let n = 0, again = false; ; n++) { // a new device can take a moment before Spotify knows it
      try { await go(); break; }
      catch (e) { if (e.kind !== 404 || n >= 3 && again) throw e; if (n >= 3) { again = true; n = -1; renew(); await boot(); if (want !== id) return; continue; } /* Spotify has forgotten this player: a new one */ await new Promise(r => setTimeout(r, 500 + n * 500)); if (want !== id) return; }
    }
    if (want === id && st.paused && !begun) sdk.pause().catch(() => {});
    if (want === id && !begun) watch = setTimeout(() => { if (want === id) fail(); }, 8000);
  } catch (e) { if (want === id) { want = ""; st = { paused: true, pos: 0, dur: 0, at: 0 }; } throw e; }
}
async function more(g, list) {
  if (!linked()) return []; // other songs by the artists listed for this genre
  const asked = g.asked || (g.asked = new Set()), have = new Set(list.map(x => x.track_id)), found = [];
  const left = [...new Set(list.map(x => x.artist))].filter(a => !asked.has(a)), take = left.length > 3 ? 3 : 10;
  for (const a of left.slice(0, 4)) {
    asked.add(a);
    let d; try { d = await api("GET", "/search?" + new URLSearchParams({ q: `artist:"${a.replace(/"/g, "")}"`, type: "track", limit: "10" })); } catch { break; }
    const own = ((d && d.tracks && d.tracks.items) || []).filter(t => t && okId(t.id) && !have.has(t.id) && t.is_playable !== false && t.artists.some(x => x.name.toLowerCase() === a.toLowerCase()));
    for (const t of own.slice(0, take)) { have.add(t.id); found.push({ track: t.name, artist: a, track_id: t.id, preview: "" }); }
  }
  return found;
}
async function byArtist(a) {
  if (!linked()) return [];
  let d; try { d = await api("GET", "/search?" + new URLSearchParams({ q: `artist:"${a.replace(/"/g, "")}"`, type: "track", limit: "10" })); } catch { return []; }
  const same = s => s.toLowerCase().replace(/&/g, "and").normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, "").replace(/^the(?=.{3})/, "");
  return ((d && d.tracks && d.tracks.items) || []).filter(t => t && okId(t.id) && t.is_playable !== false && t.artists.some(x => same(x.name) === same(a)))
    .map(t => ({ track: t.name, artist: t.artists.map(x => x.name).join(", "), track_id: t.id, preview: "", url: "", page: "", via: "" }));
}
const sdkPlayer = {
  start: startSong, paused: () => st.paused, begun: () => begun, pos: () => now() / 1000, dur: () => st.dur / 1000,
  pause() { clearTimeout(watch); if (st.paused && !want) return; st = { ...st, pos: now(), paused: true, at: Date.now() }; if (sdk) sdk.pause().catch(() => {}); if (P.onchange) P.onchange(); },
  resume() { if (lost && want) { old = ""; cur = ""; startSong(want, st.pos).catch(() => P.onfail && P.onfail()); if (P.onchange) P.onchange(); return; } if (!sdk) return; if (!begun) { const id = want; if (id) startSong(id).catch(() => P.onfail && P.onfail()); return; } st = { ...st, paused: false, at: Date.now() }; sdk.resume().catch(() => {}); if (P.onchange) P.onchange(); },
  seek(s) { if (!sdk) return; st = { ...st, pos: s * 1000, at: Date.now() }; sdk.seek(Math.round(s * 1000)).catch(() => {}); },
};
let by = sdkPlayer; // whichever of the two started the current song
const P = {
  on: () => on() || card(), card: () => by === E && !!E, more, byArtist, onchange: null, onended: null, onfail: null, onswitch: null, onshort: null, onask: null,
  start(id) { const next = on() || !E ? sdkPlayer : E; if (next !== by) by.pause(); by = next; return by.start(id); },
  paused: () => by.paused(), begun: () => by.begun(), pos: () => by.pos(), dur: () => by.dur(),
  pause() { by.pause(); }, resume() { by.resume(); }, seek(s) { by.seek(s); },
  volume(v) { vol = v; if (sdk) sdk.setVolume(v).catch(() => {}); },
  wake() { if (!on()) return; if (IOS && !ready) boot().catch(() => {}); if (sdk && sdk.activateElement) sdk.activateElement(); }, // must run inside a click
  warm(id) { if (!on() && E && E.on()) E.warm(id); }, // a song about to be clicked: Spotify's card is made ahead, holding it
};
let hinted = false, short = false;
if (E) Object.assign(E, {
  onchange: () => by === E && P.onchange && P.onchange(), onended: () => by === E && P.onended && P.onended(), onfail: () => by === E && P.onfail && P.onfail(),
  onask: () => { toast("Press play on the Spotify card to start."); if (by === E && P.onask) P.onask(); },
  onlength(ms) {
    short = ms > 0 && ms < 31000; if (!short) return;
    if (P.onshort && window.YouTubePlayer && window.YouTubePlayer.ready()) return P.onshort(); // whole songs from YouTube instead
    if (!hinted) { hinted = true; toast(IOS ? "Spotify's player gives only previews on an iPhone or iPad. For whole songs, link your account or add YouTube in Settings." : "Spotify is playing a preview. For whole songs, log in to Spotify, or add YouTube: use Spotify in Settings, at the top right."); }
  },
});
function setCard(v) { E.set(v); hinted = short = false; if (P.onswitch) P.onswitch(); render(); }

// ---------- save button in the genre panel ----------
const working = new Set();
async function act(g, kind) {
  const id = g.track_id, title = g.track, by = g.artist;
  if (!okId(id)) return window.SpotifyLink.elsewhere ? window.SpotifyLink.elsewhere(g) : toast("This one isn't on Spotify."); // app.js keeps it in the site's own favorites
  if (!linked() && card()) return toast("Press + on the Spotify card to save the song that is playing.");
  if (!linked()) return open();
  if (working.has(id)) return;
  if (kind === "save" && saved.get(id)) return toast("Already in your library.");
  working.add(id); render();
  try {
    if (kind === "save") { await save(id); toast(`Saved “${title}” by ${by}`); }
    else { await remove(id); toast(`Removed “${title}” from your library`); }
  } catch (e) { toast(e.message, true); }
  working.delete(id); render();
}
let checkTimer = 0, currentId = "";
function focus(g) { // the genre the S key saves
  if (g === current && (!g || g.track_id === currentId)) return;
  current = g; currentId = g ? g.track_id : ""; clearTimeout(checkTimer);
  const box = $("saveBox"); if (g && box && box._g === g) fill(box, g);
  if (!g) return;
  if (linked() && !saved.has(g.track_id) && okId(g.track_id)) // wait, so scanning past genres costs no requests
    checkTimer = setTimeout(() => check(g.track_id).then(render, () => {}), 400);
}
function mount(g) { // returns the node app.js puts in the panel
  const box = el("div", { id: "saveBox" }); box._g = g;
  fill(box, g);
  return box;
}
const status = g => ({ none: !okId(g.track_id), linked: linked(), saved: !!saved.get(g.track_id), working: working.has(g.track_id), card: card() && !linked() });
function fill(box, g) {
  if (!okId(g.track_id)) return box.replaceChildren(); // app.js offers its own favorites instead
  const id = g.track_id, on = saved.get(id), wait = working.has(id);
  const b = el("button", { className: "wide save" + (on ? " saved" : ""), disabled: wait || !!on });
  b.textContent = wait ? "Working…" : !linked() ? card() ? "Save it with the + on the Spotify card" : "Save to Spotify (link your account)" : on ? "✓ In your Spotify library" : "Save to my Spotify library";
  b.title = linked() && !on ? "Shortcut: S" : "";
  b.onclick = () => act(g, "save");
  let rm = null;
  if (linked() && on && !wait) { rm = el("button", { className: "link", textContent: "Remove from library" }); rm.onclick = () => act(g, "remove"); }
  box.replaceChildren(b, ...(rm ? [rm] : []));
}

// ---------- link dialog ----------
function open() { render(); const d = $("spDialog"); if (!d.open) d.showModal(); }
async function start(again) {
  const id = again === true ? (token && token.id) || invited || clientId() : $("spId").value.trim(), withPlay = again === true || $("spFull").checked;
  if (!okClient(id)) { notice = "A Client ID is 32 letters and numbers. Copy it from your app's page in the Spotify dashboard."; return render(); }
  write(localStorage, K.id, id);
  try { location.assign(await authorizeUrl(id, withPlay)); } catch (e) { notice = e.message; render(); }
}
function fullBody() {
  if (!can()) {
    const b = el("button", { className: "primary", textContent: "Allow full songs" }); b.onclick = () => start(true);
    return [el("h3", { textContent: "Full songs" }), el("p", { textContent: "Right now you hear 30-second previews. To play whole songs in this page, Spotify asks you to approve a few more permissions: playing music here, and your account type and email, which Spotify's player requires. This page never reads them. Needs Premium." }), b];
  }
  const box = el("input", { type: "checkbox", checked: full }); box.setAttribute("role", "switch"); box.onchange = () => setFull(box.checked);
  return [el("h3", { textContent: "Full songs" }), el("div", { className: "switches" }, el("label", {}, "Play full songs", box)),
    el("p", { className: "hint", textContent: broken ? broken + " Switch this off and on to try again." : full ? "Songs play in this page through your Spotify account. The moving waveform only works with previews." : "Playing 30-second previews." })];
}
function inviteBody() {
  const link = redirectUri() + "?spotify=" + token.id, b = el("button", { textContent: "Copy invite link" }); b.onclick = () => copyText(b, link);
  return [el("h3", { textContent: "Invite friends" }), el("p", { textContent: "Up to 5 people can share your Spotify app, each with their own account. Add their Spotify email under User Management in your Spotify dashboard, then send them this link. They skip the setup." }), b];
}
function dialogBody() {
  const ext = (t, href) => el("a", { textContent: t, href, target: "_blank", rel: "noopener" });
  const note = notice ? [el("p", { className: "spNote", textContent: notice, role: "alert" })] : [];
  if (busy) return [el("p", { textContent: "Finishing the link…" })];
  if (carry && !linked()) {
    const b = el("button", { className: "primary", textContent: "Copy the code" }); b.onclick = () => copyText(b, carry);
    return [...note, el("p", { className: "lead", textContent: "One more step: take this to the app" }),
      el("p", { textContent: "Spotify came back to Safari, and the app on your home screen can't see that. Copy this code, open Every Noise from your home screen, and paste it under Settings. It works once, for a few minutes." }),
      el("span", { className: "spUri" }, el("code", { textContent: carry })), el("div", { className: "spRow" }, b)];
  }
  if (linked()) {
    const un = el("button", { textContent: "Unlink" }); un.onclick = () => forget();
    return [...note, el("p", { textContent: token.name ? `Linked as ${token.name}.` : "Your Spotify account is linked." }),
      el("p", { textContent: "Use the button in a genre's panel, or press S, to save its song. Spotify asks you to link again every 6 months." }),
      ...fullBody(), ...catchUp(), ...inviteBody(),
      el("p", {}, "Unlink deletes the sign-in from this browser. To revoke access completely, remove the app at ", ext("spotify.com/account/apps", "https://www.spotify.com/account/apps/"), "."), un];
  }
  if (!onLoopback) {
    const alt = location.hostname === "localhost" ? el("a", { textContent: "Open this page at 127.0.0.1 instead", href: location.href.replace("//localhost", "//127.0.0.1") }) : null;
    return [...note, el("p", { textContent: alt ? "Spotify doesn't allow sign-in from “localhost”." : "Spotify doesn't allow sign-in from a file opened directly." }),
      alt || el("p", {}, "Close this tab and double-click ", el("b", { textContent: "Start Every Noise.bat" }), " in the project folder.")];
  }
  const copy = el("button", { textContent: "Copy" }); copy.onclick = () => copyText(copy, redirectUri());
  const go = el("button", { className: "primary", textContent: "Link Spotify" });
  if (invited) {
    go.onclick = () => start(true); const no = el("button", { className: "link", textContent: "Set up something else" }); no.onclick = () => { invited = ""; render(); };
    return [...note, el("p", { className: "lead", textContent: "A friend shared their Spotify link with you." }),
      el("p", { textContent: "Sign in with your own account to save songs and play them in full here. It works once your friend has added your Spotify email to their app, and full songs need Premium." }),
      el("div", { className: "spRow" }, go), no, el("p", { className: "hint", textContent: "You sign in on Spotify's own page. Neither this page nor your friend sees your password, and this browser remembers the link." })];
  }
  const paste = [];
  if (IOS && HOME && waiting()) {
    const code = el("input", { id: "spCode", type: "text", autocomplete: "off", spellcheck: false, placeholder: "Code from Safari", value: ($("spCode") && $("spCode").value) || "" }), use = el("button", { className: "primary", textContent: "Finish linking" });
    code.setAttribute("aria-label", "Code from Safari"); use.onclick = () => takeCode(code.value); code.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); takeCode(code.value); } };
    paste.push(el("p", { className: "lead", textContent: "Did Spotify open in Safari?" }), el("p", { textContent: "Copy the code shown there and paste it here to finish linking this app." }), el("div", { className: "spRow" }, code, use));
  }
  const input = el("input", { id: "spId", type: "text", autocomplete: "off", spellcheck: false, placeholder: "Client ID", value: ($("spId") && $("spId").value) || clientId() });
  input.setAttribute("aria-label", "Client ID");
  input.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); start(); } };
  input.onpaste = () => setTimeout(() => { if (okClient(input.value.trim())) go.focus(); });
  const fullBox = el("input", { id: "spFull", type: "checkbox", checked: !($("spFull") && $("spFull").checked === false) }); fullBox.setAttribute("role", "switch");
  go.onclick = () => start();
  const was = $("spOwn"), own = el("details", { id: "spOwn", className: "spOwn", open: was ? was.open : !E || !E.supported || !!clientId() || IOS },
    el("summary", {}, el("span", {}, el("strong", { textContent: "Link your account to this page" }), el("small", { textContent: "This page's own player and save button. Needs Premium and a one-time setup of about two minutes." }))),
    el("ol", {},
      el("li", {}, "Copy this address:", el("span", { className: "spUri" }, el("code", { textContent: redirectUri() }), copy)),
      el("li", {}, "Open ", ext("Spotify's Create app page", "https://developer.spotify.com/dashboard/create"), ". Any name works. Paste the address under Redirect URIs, and tick Web API and Web Playback SDK."),
      el("li", {}, "Save, then paste the app's Client ID here. Never paste the Client secret; it isn't needed.")),
    el("div", { className: "switches" }, el("label", {}, "Also play full songs here (asks for more permissions)", fullBox)),
    el("div", { className: "spRow" }, input, go),
    el("p", { className: "hint", textContent: "You sign in on Spotify's own page. This page never sees your password, and this browser remembers the link." }));
  return [...note, ...paste, ...(E && E.supported ? IOS ? [own, ...cardBody()] : cardBody() : []), ...(IOS && E && E.supported ? [] : [own])];
}
async function copyText(b, text) { try { await navigator.clipboard.writeText(text); b.textContent = "Copied"; } catch { b.textContent = "Select and copy it"; } }
let wentToLogin = false;
function cardBody() { // no setup: Spotify's own player, with the login this browser already has
  const ext = (t, href) => el("a", { textContent: t, href, target: "_blank", rel: "noopener" });
  const privacy = ext("Privacy", "privacy.html");
  const say = "Songs play in Spotify's player, in the bar below, and its + saves them to your library. Your browser keeps you logged in.";
  if (IOS) { // Safari and home screen apps keep Spotify's player from seeing any login, so logging in would change nothing
    const b = el("button", { textContent: E.enabled() ? "Turn off" : "Use Spotify's player for previews" }); b.onclick = () => setCard(!E.enabled());
    return [el("p", { textContent: E.broken() || "Without linking, Spotify's own player gives only 30-second previews on an iPhone or iPad, even if you are logged in to Spotify. For whole songs, link your account above (needs Premium) or add YouTube below." }),
      el("div", { className: "spRow" }, b), el("p", { className: "hint" }, "It loads Spotify's player, which sets Spotify's own cookies. ", privacy)];
  }
  if (!E.enabled()) {
    const b = el("button", { className: "primary big", textContent: "Use Spotify here" }); b.onclick = () => setCard(true);
    return [el("p", { className: "lead", textContent: "Use your own Spotify account. No setup." }), el("p", { textContent: say }), b,
      el("p", { className: "hint" }, "Loads Spotify's player, which sets Spotify's own cookies. ", privacy)];
  }
  const login = el("button", { className: "primary", textContent: "Log in to Spotify" }), off = el("button", { textContent: "Turn off" });
  login.onclick = () => { wentToLogin = true; window.open("https://accounts.spotify.com/login", "_blank", "noopener"); };
  off.onclick = () => setCard(false);
  return [el("p", { className: "lead", textContent: E.broken() ? E.broken() : short ? "Spotify is on, playing previews." : "Spotify is on." }),
    el("p", { textContent: E.broken() ? "Turn it off and on to try again. An ad or tracker blocker may be stopping it." : say }),
    el("div", { className: "spRow" }, login, off),
    el("p", { className: "hint" }, "Already logged in to Spotify in this browser? Then there's nothing to do. If you still hear only previews, the browser is blocking Spotify's cookies here, as Safari, Firefox and Brave often do, or it is a phone browser. ", privacy)];
}
addEventListener("focus", () => { // back from Spotify's login page: make a player that knows about it
  if (!wentToLogin || !E) return;
  wentToLogin = false; hinted = short = false; const was = by === E && !E.paused(); if (P.card() && P.onrelogin) P.onrelogin(was); else E.reset(); render();
});
function render() {
  const b = $("spBtn"); if (!b) return;
  $("spLabel").textContent = "Settings: " + (linked() ? "Spotify linked" : card() ? IOS ? "Spotify previews" : "Spotify on" : "Spotify") + " and YouTube";
  b.title = linked() ? (token.name ? "Linked as " + token.name : "Linked") : card() ? "Spotify is on" : "Link Spotify to save songs and play them in full";
  b.setAttribute("aria-label", $("spLabel").textContent); b.title = "Whole songs from Spotify or YouTube. " + b.title;
  $("spBody").replaceChildren(...dialogBody());
  const box = $("saveBox"); if (box && box._g) fill(box, box._g);
  if (window.SpotifyLink && SpotifyLink.onchange) SpotifyLink.onchange();
}
function init() {
  $("spBtn").onclick = () => { notice = ""; open(); };
  $("spClose").onclick = () => $("spDialog").close();
  $("spDialog").addEventListener("close", () => { notice = ""; });
  addEventListener("storage", e => { if (e.key === K.tok) { token = read(localStorage, K.tok); if (!token) { saved.clear(); savedU.clear(); stopPlayer(); } render(); } });
  document.addEventListener("keydown", e => {
    if (e.key.toLowerCase() !== "s" || e.ctrlKey || e.metaKey || e.altKey || e.repeat || document.querySelector("dialog[open]")) return;
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== "range" && e.target.type !== "checkbox") return;
    if (window.SpotifyLink.onkey && window.SpotifyLink.onkey()) return; // RYM mode: the album playing, not a song of Every Noise's
    if (current) act(current, "save"); // saves only, never removes
  });
  render();
  if (invited) open();
  if (card()) E.warm();
  if (on()) ahead();
  setInterval(() => { if (token && Date.now() > token.expires - 5 * 60000) accessToken(true).catch(() => {}); }, 60000); // a fresh key ahead, so no song waits for one
}
document.readyState === "loading" ? addEventListener("DOMContentLoaded", init) : init();
// RYM mode's "Find on Spotify": the album only when the artist and the title are the same once case, accents, punctuation
// and words like "remastered" or "(deluxe edition)" are set aside. Never another album by the same artist.
function albumKey(s) {
  return String(s || "").toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/&/g, " and ")
    .replace(/\s*[([][^)\]]*[)\]]/g, " ").replace(/\s+-\s+.*$/, "")
    .replace(/\b(remaster(ed)?|deluxe|edition|expanded|anniversary|version|bonus)\b/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

async function searchAlbum(artist, album, year) {
  if (!token) throw new SpotifyError("Spotify isn't linked.", "unlinked");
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

window.SpotifyLink = { mount, focus, status, save: g => act(g, "save"), like, isLiked, unlike: g => dropLater(okId(g.track_id) ? g.track_id : nameKey(g)), kept: null, saveUri, checkUri, savedUri: u => savedU.get(u), albumTracks, cardOn: () => card(), onchange: null, elsewhere: null, onkey: null, challenge, authorizeUrl, open, toast, player: P, searchAlbum, linked: () => !!token };
})();
