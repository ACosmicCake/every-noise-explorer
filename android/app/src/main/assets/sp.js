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
const K = { id: "en-sp-client", tok: "en-sp-token", pend: "en-sp-pending", play: "en-sp-play", ahead: "en-sp-ahead" };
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
  const r = await answer(TOKEN, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(body) }, 30000);
  const d = parsed(r.text) || {};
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
function unlink(msg = "") { token = null; saved.clear(); write(K.tok, null); notice = msg; stopWatch(); cur = ""; ahead = []; st = { ...st, paused: true, at: Date.now() }; tell("onchange", msg); }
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
// With the phone asleep a request can hang without an answer or an error, and hold up all after it: given up after 15 seconds
const asking = new Set(); // requests on their way
const dropStale = () => { for (const a of asking) if (a.look && Date.now() - a.at > 2500) a.stop.abort(); }; // asked before the phone slept: asked again instead
async function answer(url, o, wait = 15000) { // -> { status, ok, text }
  const ask = { stop: new AbortController(), at: Date.now(), look: o.method === "GET" }, late = setTimeout(() => ask.stop.abort(), wait); asking.add(ask);
  try { const r = await fetch(url, { ...o, signal: ask.stop.signal, credentials: "omit" }); return { status: r.status, ok: r.ok, text: await r.text() }; }
  catch { throw new SpErr("Couldn't reach Spotify. Check the internet connection.", "network"); }
  finally { clearTimeout(late); asking.delete(ask); }
}
const parsed = t => { try { return t ? JSON.parse(t) : null; } catch { return null; } };
async function api(method, path, body, retried) {
  const t = await access(retried);
  const r = await answer(API + path, { method, headers: { Authorization: "Bearer " + t, ...(body ? { "Content-Type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  if (r.status === 401 && !retried) return api(method, path, body, true);
  if (!r.ok) {
    const d = parsed(r.text) || {}, why = (d.error && (d.error.reason || d.error.message)) || "";
    throw new SpErr(r.status === 404 && path.startsWith("/me/player") ? "Spotify didn't answer. Open it once, then try again." :
      r.status === 403 && path.startsWith("/me/player") ? (why === "PREMIUM_REQUIRED" ? "Playing whole songs here needs Spotify Premium." : "Spotify won't play that song here.") :
      r.status === 403 ? "Spotify refused. Your account must be listed under User Management in your app's Spotify dashboard." :
      r.status === 429 ? "Too many requests to Spotify. Wait a moment." : `Spotify error ${r.status}.`, r.status);
  }
  return parsed(r.text);
}

// ---------- library
const uris = id => "?" + new URLSearchParams({ uris: "spotify:track:" + id });
async function save(id, on) {
  if (token && token.scope && !token.scope.split(" ").includes("user-library-modify")) throw new SpErr("This Spotify link can't save songs. Unlink Spotify in Settings and link it again.", "scope"); // linked long ago, with fewer permissions
  await api(on ? "PUT" : "DELETE", "/me/library" + uris(id)); saved.set(id, on);
}
async function isSaved(id) { if (!saved.has(id)) { const d = await api("GET", "/me/library/contains" + uris(id)); if (!saved.has(id)) saved.set(id, !!(Array.isArray(d) && d[0])); } return saved.get(id); }

// ---------- other songs by an artist
const same = s => s.toLowerCase().replace(/&/g, "and").normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, "").replace(/^the(?=.{3})/, "");
async function byArtist(a) {
  if (!token) return [];
  let d; try { d = await api("GET", "/search?" + new URLSearchParams({ q: `artist:"${a.replace(/"/g, "")}"`, type: "track", limit: "10" })); } catch { return []; }
  return ((d && d.tracks && d.tracks.items) || []).filter(t => t && okId(t.id) && t.is_playable !== false && t.artists.some(x => same(x.name) === same(a)))
    .map(t => ({ track: t.name, artist: t.artists.map(x => x.name).join(", "), track_id: t.id, preview: "", url: "", page: "", via: "" }));
}

// The same song on Spotify, for one that came from elsewhere: its id, or "". Only the same title by the same artist
// counts, so a live version or a remix is never saved in its place. Throws when Spotify can't be asked.
async function findSong(artist, title) {
  const key = t => same(t.replace(/\s*[([](?:feat|ft|featuring|with)\b[^)\]]*[)\]]/gi, "").replace(/\s*(?:[([][^)\]]*remaster[^)\]]*[)\]]|-\s[^-]*remaster.*$)/i, "")) || t.trim().toLowerCase();
  const names = a => [a, ...a.split(/\s*(?:,|&|\band\b|\bwith\b|\bfeat\.?|\bft\.?|\+|\/|;)\s*/i)].map(same).filter(Boolean), who = names(artist || "");
  if (!who.length || !title) return "";
  const bare = title.replace(/^(?:[A-H]\d{1,2}|\d{1,3})(?:\s*[.):-]\s*|\s+)/, ""); // "B1 Song", "03. Song": as YouTube's albums number them
  for (const t of new Set([title, bare].filter(Boolean))) {
    const d = await api("GET", "/search?" + new URLSearchParams({ q: `track:"${t.replace(/"/g, "")}" artist:"${artist.replace(/"/g, "")}"`, type: "track", limit: "10" }));
    const hit = ((d && d.tracks && d.tracks.items) || []).find(x => x && okId(x.id) && key(x.name) === key(t) && (x.artists || []).some(a => who.includes(same(a.name))));
    if (hit) return hit.id;
  }
  return "";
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

// ---------- the player: the Spotify app on this phone, steered by Spotify Connect
let cur = "", ahead = [], device = "", st = { paused: true, pos: 0, dur: 0, at: 0 }, begun = false, watch = 0, hidden = false;
// gen: which start the answers belong to, so a late answer about an earlier song never counts for this one. chain: the
// play requests go one after another, so on a slow connection they can't arrive out of order and leave Spotify on an
// earlier song than the one shown. startedAt and asked: a start Spotify hasn't taken after 5 seconds is asked again.
let gen = 0, chain = Promise.resolve(), startedAt = 0, asked = 0, playBody = null;
const inTurn = fn => { const p = chain.then(fn); chain = p.catch(() => {}); return p; };
const on = () => !!token && token.premium !== false && play && /user-modify-playback-state/.test(token.scope || "");
const now = () => st.paused ? st.pos : Math.min(st.dur || Infinity, st.pos + Date.now() - st.at);
const known = () => { try { return device = localStorage.getItem("en-sp-device") || ""; } catch { return ""; } };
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
const hand = list => { ahead = list; write(K.ahead, list); }; // kept, for a page made new meanwhile
async function start(id, next = []) { // plays id, then the songs in next by itself, also while this page sleeps
  if (!okId(id)) throw new SpErr("", "id");
  cur = id; hand(next.filter(okId)); begun = false; st = { paused: false, pos: 0, dur: 0, at: Date.now() }; gen++; startedAt = Date.now(); landed = asked = going = 0; owed = false; before = lastId;
  const body = playBody = { uris: [id, ...ahead].map(x => "spotify:track:" + x) };
  const go = () => inTurn(async () => { if (cur !== id) return; const dev = device || known() || await findDevice(); if (cur !== id) return; return api("PUT", "/me/player/play?" + new URLSearchParams({ device_id: dev }), body); }); // a newer song may have been asked for meanwhile; this phone's Spotify from last time is tried without a lookup
  try { await go(); }
  catch (e) {
    if (e.kind !== 404 && e.kind !== 502) throw e;
    if (cur !== id) return;
    try { device = ""; await lookDevice(); await go(); } // Spotify was opened anew, so it goes by another id
    catch (x) { if (![404, 502, "nodevice"].includes(x.kind)) throw x; if (cur !== id) return; await wakeThenPlay(go); } // it had gone to sleep: wake it by name, else open it
  }
  if (cur !== id) { if (!cur) hush(); return; } // stopped while it was starting: the late start is undone
  if (st.paused) hush(); // paused while it was starting
  landed = Date.now(); poll(1200);
}
function setNext(next) { // the songs after changed: start again from where this one is, with the new ones after
  next = next.filter(okId);
  if (!cur || next.join() === ahead.join()) return;
  hand(next); owed = true; tries = 0;
  if (begun && !st.paused) tellNext(); // paused, telling Spotify would start the music: it is told with the next Play. Not begun: check() tells it
}
let landed = 0; // when Spotify said yes to a start
const lost = () => !begun && !st.paused && landed && Date.now() - landed > 12000 && going <= Date.now(); // it said yes, but closed before the song began
function giveUp() { st = { ...st, paused: true, pos: 0, at: Date.now() }; tell("onstate"); } // shown paused; the next Play starts it again
let owed = false, tries = 0; // owed: Spotify doesn't have the songs after this one yet
function tellNext() {
  const id = cur, g0 = gen, same = () => cur === id && g0 === gen; owed = false; tries++;
  inTurn(() => { if (!same()) return; if (st.paused) { owed = true; return; } playBody = listBody(); return control("PUT", "/me/player/play", {}, { body: { ...playBody, position_ms: Math.round(now()) }, still: () => same() && !st.paused }); }).catch(() => { if (same()) owed = true; }); // it didn't take them: again at the next look
}
const listBody = () => ({ uris: [cur, ...ahead].map(x => "spotify:track:" + x) });
function stopWatch() { clearTimeout(watch); watch = 0; }
function poll(ms) { stopWatch(); if (cur) watch = setTimeout(check, ms); } 
// Spotify can play a song under another id than it was asked for (another release of it, where the first isn't available)
const songOf = t => ({ id: t.id || "", alt: (t.linked_from && t.linked_from.id) || "", title: t.name || "", artist: t.artists ? t.artists.map(x => x.name).join(", ") : (t.show && t.show.name) || "", ...(t.type === "episode" ? { episode: true } : {}) });
function ourId(t) {
  const s = songOf(t), all = [cur, ...ahead].filter(Boolean);
  const of = all.includes(s.id) ? s.id : all.includes(s.alt) ? s.alt : all.includes(aliases.get(s.id)) ? aliases.get(s.id) : ["", "near"].map(how => S.sameSong && all.find(id => S.sameSong(id, s, how))).find(Boolean);
  const fresh = cur && !begun && s.id !== before && Date.now() - startedAt < 15000 && (t.at || 0) < Date.now() - startedAt + 2000; // what began just after our start, by the same artist: that song, whatever Spotify calls it
  const id = of || (fresh && S.sameSong && S.sameSong(cur, s, "artist") ? cur : ""); if (id && id !== s.id) aliases.set(s.id, id);
  return id || s.id;
}
const aliases = new Map(); let lastId = "", before = ""; // aliases: Spotify's id for a song -> the one it was asked for by. before: what Spotify was on when a song was started
const PLAYING = "/me/player?additional_types=track,episode"; // without this, a podcast looks like nothing playing
let busy = 0; // times in a row Spotify said "too many requests"
async function check() { // what the Spotify app is doing
  watch = 0; if (!cur) return;
  const g0 = gen, want = cur, left = st.dur - st.pos - (Date.now() - st.at), was0 = !st.paused && begun && st.dur > 0 && left < 3000 && left > -45000; // was0: its song ran out just now, not an hour ago while this page slept
  let d; try { d = heardOn(await api("GET", PLAYING)); busy = 0; } catch (e) { if (g0 === gen) poll(e.kind === 429 ? Math.min(120000, 5000 * 2 ** ++busy) : 5000); return; }
  if (g0 !== gen || cur !== want) return; // asked before another song started: that start keeps its own watch
  const id = d && d.item && ourId({ ...d.item, at: d.progress_ms }); if (d && d.item) lastId = d.item.id;
  if (!d || !id) { // nothing playing: it ended, or Spotify was closed
    if (begun && was0) { cur = ""; st.paused = true; tell("onended", want); }
    else if (begun) { // closed, or paused for so long that Spotify forgot the song: it is kept with its place, for the next Play
      if (!st.paused) { const p = now(); st = { ...st, paused: true, pos: st.dur && p > st.dur - 3000 ? st.pos : p, at: Date.now() }; tell("onstate"); }
      poll(hidden ? 20000 : 4000);
    }
    else { if (lost()) giveUp(); poll(st.paused ? (hidden ? 20000 : 4000) : 1500); }
    return;
  }
  if (id === cur) {
    st = { paused: !d.is_playing, pos: d.progress_ms || 0, dur: (d.item.duration_ms) || 0, at: Date.now() };
    if (d.is_playing) begun = true;
    if (was0 && !d.is_playing && st.pos === 0) { cur = ""; tell("onended", id); return; }
    if (owed && begun && !st.paused && tries < 4) tellNext();
    tell("onstate");
  } else if (ahead.includes(id) && begun) { // went on by itself, one song or several
    const was = cur; cur = id; ahead = ahead.slice(ahead.indexOf(id) + 1); st = { paused: !d.is_playing, pos: d.progress_ms || 0, dur: d.item.duration_ms || 0, at: Date.now() };
    tell("ontrack", was, id);
  } else if (was0) { cur = ""; st.paused = true; tell("onended", want); return; } // the last song handed over ended, and Spotify went on with a pick of its own
  else if (begun) { cur = ""; st.paused = true; tell("onstate", "elsewhere"); return; } // something else is playing in Spotify now
  else if (!st.paused && Date.now() - startedAt > 5000 && asked < 2 && playBody) { // still on another song: the start was lost or overtaken, so ask again
    asked++; const body = playBody; inTurn(() => cur === want ? api("PUT", "/me/player/play?" + new URLSearchParams({ device_id: device }), body) : null).catch(() => {});
  } else if (lost()) giveUp();
  poll(st.paused ? (hidden ? 20000 : 4000) : Math.max(400, Math.min(hidden ? 20000 : 2000, st.dur - now() + 400))); // near the end, look again just after it: the next song shows as it starts
}
// Made ready before the first song: a fresh key, and this phone's Spotify found, so pressing play sends just the play
function warm() {
  if (!on()) return;
  access(Date.now() > token.expires - 10 * 60000).catch(() => {});
  if (!device) lookDevice().catch(() => {}); // never opens Spotify by itself; that waits for a press of play
}
// The app's page was made new (Android stops it now and then to free memory) while Spotify played on: take the song up
// again where it is. mine(song): its id on the page, or "". Resolves to its id, or "" when Spotify plays something else
async function join(mine) {
  if (!on() || cur) return "";
  const g0 = gen, d = await api("GET", PLAYING), id = d && d.is_playing && d.item && mine(songOf(d.item));
  if (!id || cur || g0 !== gen) return "";
  const had = read(K.ahead) || []; cur = id; ahead = had.slice(had.indexOf(id) + 1); begun = true; owed = false; gen++; device = (d.device && d.device.id) || device; st = { paused: false, pos: d.progress_ms || 0, dur: d.item.duration_ms || 0, at: Date.now() };
  poll(1000); return id;
}
// A press of a control. Spotify gives this phone a new id now and then, and refuses the old one as if it weren't open:
// find it again and repeat, and at last ask for wherever Spotify is playing, when that is this phone
let playsOn = ""; // the device Spotify last said it plays on
const heardOn = d => { playsOn = (d && d.is_playing && d.device && d.device.id) || (d ? playsOn : ""); return d; };
async function control(method, path, q = {}, { body, still = () => true } = {}) { // still: whether it is still wanted, once the phone's new id is found
  const go = dev => still() ? api(method, path + "?" + new URLSearchParams({ ...q, ...(dev ? { device_id: dev } : {}) }), body) : null;
  try { return await go(playsOn || device || known()); } // where it plays now, also when it was moved to a speaker or a computer
  catch (e) {
    if (e.kind !== 404) throw e;
    playsOn = device = ""; try { return await go(await lookDevice()); } catch (x) { if (x.kind !== 404 && x.kind !== "nodevice") throw x; }
    const d = await api("GET", "/me/player"), v = d && d.device; if (!v || v.type !== "Smartphone") throw e;
    if (v.id) device = v.id; return go("");
  }
}
// Goes on with what is paused. The phone may have closed Spotify meanwhile, and then it has nothing to go on with: it is
// opened, and body (the song or album, and where it was) is played there
const hush = () => { control("PUT", "/me/player/pause", {}, { still: () => st.paused && going <= Date.now() }).catch(e => { if (![403, 404, "nodevice", "unlinked"].includes(e.kind)) tell("onsay", "Spotify didn't pause. " + e.message); }); }; // unless something else was started meanwhile
async function goOn(body, all) { // all: Spotify has to have the whole list, not just go on
  const again = () => api("PUT", "/me/player/play?" + new URLSearchParams({ device_id: device }), body);
  try { return await control("PUT", "/me/player/play", {}, all ? { body } : {}); }
  catch (e) {
    if (e.kind === 403) { // it plays already, or has nothing to play
      const d = body && await api("GET", PLAYING); if (!body || d && d.item) return "as it was";
      if (!window.Android) throw e; return wakeThenPlay(again);
    }
    if (!body || !window.Android || e.kind !== 404 && e.kind !== 502 && e.kind !== "nodevice") throw e;
    return wakeThenPlay(again);
  }
}
const player = {
  join,
  on, start, setNext, warm,
  paused: () => st.paused, begun: () => begun, pos: () => now() / 1000, dur: () => st.dur / 1000, current: () => cur, ahead: () => ahead,
  pause() { if (!cur) return; st = { ...st, pos: now(), paused: true, at: Date.now() }; hush(); tell("onstate"); poll(3000); },
  resume() { if (!cur) return; if (!begun) return start(cur, ahead).catch(e => tell("onfail", e)); const id = cur, g0 = gen, all = owed; owed = false; st = { ...st, paused: false, at: Date.now() }; stopWatch(); tell("onstate");
    goOn({ ...listBody(), position_ms: Math.round(st.pos) }, all).then(how => { if (cur === id && g0 === gen) { if (all && how === "as it was") { owed = true; tries = 0; } // it played already, and didn't take the new list
      if (st.paused) quiet(() => cur === id && g0 === gen && st.paused); poll(1500); } }, e => { if (cur === id && g0 === gen) tell("onfail", e); }); },
  seek(s) { if (!cur) return; st = { ...st, pos: s * 1000, at: Date.now() }; const id = cur; control("PUT", "/me/player/seek", { position_ms: Math.round(s * 1000) }, { still: () => cur === id }).catch(e => tell("onsay", e.message)); },
  stop() { const on = cur && !st.paused; cur = ""; ahead = []; begun = owed = false; st = { paused: true, pos: 0, dur: 0, at: 0 }; stopWatch(); if (on) hush(); },
  seen(v) { hidden = !v; if (v) dropStale(); if (cur) poll(v ? 100 : 10000); }, // the page can be seen again: catch up with Spotify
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
  await starting(go().catch(e => { if (e.kind !== 404 && e.kind !== 502) throw e; return wakeThenPlay(go); })); // the phone's Spotify had gone to sleep
  if (unwanted()) quiet(unwanted);
}

// RYM albums playing in the Spotify app: pause and go on there
const unless403 = e => { if (e.kind !== 403) throw e; }; // it is paused, or plays, already
const step = async d => {
  try { return await control("POST", "/me/player/" + (d > 0 ? "next" : "previous")); }
  catch (e) { // Spotify was closed meanwhile: opened again, on that song
    const body = window.Android && [404, 502, "nodevice"].includes(e.kind) && remote.again(d); if (!body) throw e;
    return starting(wakeThenPlay(() => api("PUT", "/me/player/play?" + new URLSearchParams({ device_id: device }), body)));
  }
};
// Play was pressed and Spotify may have to open first: until it answers, and for 4 seconds after, "not playing" isn't news
let going = 0;
const pauseIt = () => control("PUT", "/me/player/pause").catch(e => { if (![403, 404, "nodevice"].includes(e.kind)) throw e; }); // closed meanwhile: it is quiet already
// Paused while Spotify was still opening: a play it has taken may only begin a moment later, so look until it stays quiet
async function quiet(still) {
  for (let t = 0, off = 0; t < 8 && off < 3 && still(); t++) {
    if (!off) await pauseIt().catch(() => {});
    await new Promise(r => setTimeout(r, 900)); if (!still()) return;
    const x = await remote.now().catch(() => ({ on: true })); off = x && x.on ? 0 : off + 1;
  }
}
const unwanted = () => !going && !cur; // Pause was pressed since, and nothing else was started
const starting = p => { const mine = going = Infinity; return p.then(x => { if (going === mine) going = Date.now() + 4000; return x; }, e => { going = 0; throw e; }); };
const remote = {
  going: () => going > Date.now(),
  pause: () => { const early = going > Date.now(); going = 0; return early ? pauseIt().then(() => { quiet(unwanted); }) : pauseIt(); }, // early: the play may still be on its way
  again: () => null, // what to play when Spotify was closed meanwhile; app.js knows
  resume: () => { const g = starting(goOn(remote.again())); return g.then(() => { if (unwanted()) return void quiet(unwanted); if (S.onresumed) S.onresumed(); }); }, // paused again while Spotify opened: then it stays quiet
  next: () => step(1), // a song on or back in the album
  prev: () => step(-1),
  seek: s => control("PUT", "/me/player/seek", { position_ms: Math.round(s * 1000) }),
  now: async () => { // what Spotify plays, whoever started it
    const d = heardOn(await api("GET", PLAYING)), t = d && d.item; if (!t) return null;
    return { ...songOf(t), n: t.track_number, album: (t.album && t.album.name) || (t.show && t.show.name) || "", albumId: (t.album && t.album.id) || "", from: (d.context && d.context.uri) || "",
      on: !!d.is_playing, pos: (d.progress_ms || 0) / 1000, dur: (t.duration_ms || 0) / 1000, at: Date.now(), here: !d.device || d.device.type === "Smartphone" };
  },
};

Object.assign(S, { link, unlink, status, setPlay, save, isSaved, savedNow: id => saved.get(id), findSong, saveMany, manySay, later, byArtist, okId, player, redirect: REDIRECT, playAlbum, remote, openApp: (id, episode) => openOut(okId(id) ? `https://open.spotify.com/${episode ? "episode" : "track"}/` + id : "spotify:"), searchAlbum });
return S;
})();
