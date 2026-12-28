"use strict";
/* Sync: the Library and the settings kept the same on every device: the website in any browser, and the phone app.
   Two ways, never both on one device:
   - Sign in with Google (FB below). Firebase's sign-in says who it is, and its Realtime Database keeps one record for each
     person, users/<id>: { rev, at, doc: the lists below and the settings, as JSON }. Its rules (firebase/database.rules.json)
     let only that person read or write it, and take a write only when its rev is one more than the one there, so a device
     that read an older version is refused, reads again and merges. Plain requests, no Firebase code here; the website loads
     Firebase's own sign-in window only when the button is pressed, the phone app uses Android's.
   - The older one, a private (secret) GitHub gist, for devices that already use it. It carries no settings. Signing in with
     Google brings what it holds along; the gist itself stays on GitHub.

   The gist:
   Each device holds a GitHub token that may only touch gists (the "gist" scope). The token stays in this browser
   or app and is sent only to api.github.com. The gist holds one file, every-noise-favorites.json:
     { v: 1, at: <ms>, genres: [slug], songs: [song], sounds: [realm favorite], rym: [RYM genre or album],
       rymAdded: [a RYM genre filled in with Fetch from RYM: { slug, at, url, desc, albums }], pages: [artist or place],
       ytIds: [the YouTube video found for a song: { k: artist|title, v: video id or "" }] }
     song: { t: title, a: artist, g: genre slug, p: preview url, u: url, i: Spotify id, ...anything else the site keeps }
   A sync reads the gist, merges it with this device's favorites and writes both back. The merge is three-way, against
   what the last sync left (kept on this device): a favorite taken out on one device goes on the other too, and one
   added on either side stays. Both the site (sync.js) and the phone app (lib/sync.js, copied by build_phone.py) use it.
   The settings are { name: value }, null when never chosen here; a name this device doesn't know is left as it is. Merged the
   same way: what was changed here since the last sync wins, else what the account has.
   The page tells it how to read and write its own with GistSync.setup({ read, write, readSettings, writeSettings, onchange }). */
window.GistSync = (() => {
const API = "https://api.github.com", FILE = "every-noise-favorites.json";
const K = { tok: "en-sync-token", gist: "en-sync-gist", base: "en-sync-base", last: "en-sync-last", login: "en-sync-login", me: "en-sync-google" }; // me: { uid, email, name, refresh, out }
// This app's Firebase project. These name the project and are meant to be public; the rules guard the data
const FB = { key: "AIzaSyCXML0E7TXBbYnMktYP0JWxMvfgOyIVPDQ", project: "every-noise-explorer", db: "https://every-noise-explorer-default-rtdb.firebaseio.com", web: "139287739383-ck9rv2lfv522ahmfhu9gfb9g4ofecoet.apps.googleusercontent.com", app: "1:139287739383:web:c4815f30cfac2b82d1ccf2" }; // web: the sign-in's client id, for the phone app; app: the website's id in Firebase
const get = (k, d = null) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } };
const put = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const fold = s => String(s || "").toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/\s+/g, " ").trim();
const LISTS = {
  genres: g => String(g),
  songs: s => s.i ? "s:" + s.i : "n:" + fold(s.a) + "|" + fold(s.t),
  sounds: f => String(f.k),
  rym: f => String(f.k),
  rymAdded: r => String(r.slug),
  pages: f => String(f.k), // artists and places: { k: "who|name" or "in|name", n: name }
  ytIds: x => String(x.k), // the YouTube video found for a song ({ k: artist|title, v: video id, or "" for none }), so no device searches for it twice
};
// the YouTube videos yt.js has found are kept by sync itself, so the site and the phone app share them whatever their pages read
const YT = "en-yt-ids";
const readYt = () => Object.entries(get(YT, {}) || {}).map(([k, v]) => ({ k, v: v || "" }));
const writeYt = list => { put(YT, Object.fromEntries(list.map(x => [x.k, x.v || ""]))); try { dispatchEvent(new Event("en-yt-ids")); } catch {} };
const ytSame = (a, b) => { if ((a || []).length !== (b || []).length) return false; const m = new Map((a || []).map(x => [x.k, x.v || ""])); return (b || []).every(x => m.get(x.k) === (x.v || "")); };
const room = () => { try { localStorage.setItem("en-sync-room", "x".repeat(20000)); localStorage.removeItem("en-sync-room"); return true; } catch { return false; } };
let page = null, busy = false, again = false, error = "", stuck = false, timer = 0; // stuck: it won't mend by itself

// ---------- the merge
function merge(local, remote, base, both = (there, x) => ({ ...there, ...filled(x) })) { // both: one that is on both sides
  // three lists of one kind -> the merged list; base is the keys the last sync left
  const out = {};
  for (const [name, key] of Object.entries(LISTS)) {
    if (!local[name]) { if (remote[name]) out[name] = remote[name]; continue; } // a kind this device doesn't know: left as it is
    const L = (local[name] || []).filter(x => x != null), R = (remote[name] || []).filter(x => x != null);
    const lk = new Map(L.map(x => [key(x), x])), rk = new Map(R.map(x => [key(x), x])), had = new Set(base && remote[name] ? base[name] || [] : []); // a kind missing there was dropped by an older app, not emptied by you
    const list = [], seen = new Set();
    const add = (k, x) => { if (seen.has(k)) return; seen.add(k); list.push(x); };
    for (const x of R) { const k = key(x); if (!lk.has(k) && !had.has(k)) add(k, x); } // added on the other device since
    for (const x of L) { const k = key(x); if (rk.has(k)) add(k, typeof x === "object" ? both(rk.get(k), x) : x); else if (!had.has(k)) add(k, x); } // kept here; a favorite taken out there goes
    out[name] = list;
  }
  return out;
}
const filled = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== "" && v != null)); // an empty field here doesn't wipe one the other device has
const keysOf = doc => Object.fromEntries(Object.entries(LISTS).map(([n, key]) => [n, (doc[n] || []).map(key)]));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---------- GitHub
async function gh(method, path, body, token = get(K.tok)) {
  const r = await fetch(API + path, {
    method, cache: "no-store",
    headers: { Accept: "application/vnd.github+json", Authorization: "Bearer " + token, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (r.status === 401) throw Object.assign(new Error("GitHub didn't accept the token. It may have expired or been deleted."), { bad: true });
  if (r.status === 403 || r.status === 404) {
    const t = await r.text().catch(() => "");
    if (/rate limit/i.test(t)) throw new Error("GitHub asked to wait a little. It will try again later.");
    throw Object.assign(new Error(path.startsWith("/gists") ? "The token can't reach gists. Make one with the \"gist\" box ticked." : "GitHub refused."), { bad: r.status === 403, gone: r.status === 404 && path.startsWith("/gists/") });
  }
  if (!r.ok) throw new Error("GitHub answered " + r.status + ". It will try again later.");
  return r.status === 204 ? null : r.json();
}
async function findGist(token) { // the gist an earlier device made, else a new secret one
  for (let n = 1; n <= 10; n++) {
    const list = await gh("GET", `/gists?per_page=100&page=${n}`, null, token);
    const hit = list.find(g => g.files && g.files[FILE]);
    if (hit) return hit.id;
    if (list.length < 100) break;
  }
  const made = await gh("POST", "/gists", { description: "Every Noise favorites, kept in step by the website and the phone app", public: false, files: { [FILE]: { content: JSON.stringify(blank()) } } }, token);
  return made.id;
}
const blank = () => ({ v: 1, at: 0, genres: [], songs: [], sounds: [], rym: [], rymAdded: [] });
async function readGist(id) {
  return docOf(await gh("GET", "/gists/" + id));
}
const revOf = (g, n = 0) => g && g.history && g.history[n] ? g.history[n].version : "";
async function docOf(g) { // -> { doc, rev, none }. A file that can't be read is an error, never an empty list: the merge would take that as "all taken out", and empty this device too
  const f = g.files && g.files[FILE], rev = revOf(g);
  if (!f) return { doc: blank(), rev, none: true };
  let text = f.content;
  if (f.truncated && f.raw_url) { const r = await fetch(f.raw_url, { cache: "no-store" }); if (!r.ok) throw new Error("GitHub answered " + r.status + ". It will try again later."); text = await r.text(); }
  let d; try { d = JSON.parse(text); } catch {}
  if (!d || typeof d !== "object" || Array.isArray(d)) throw new Error("The favorites kept on GitHub couldn't be read, so nothing was changed. It will try again later.");
  return { doc: { ...blank(), ...d }, rev };
}

// ---------- Google: who it is (Firebase's sign-in), and that person's record (its Realtime Database)
const later = () => new Error("Couldn't reach Google. It will try again later.");
const signedOut = () => Object.assign(new Error("Google signed this device out. Sign in again to go on syncing."), { bad: true, out: true });
let pass = null; // { uid, id, until }: the hour-long pass the refresh token gets
async function post(url, body, form) {
  let r; try { r = await fetch(url + "?key=" + FB.key, { method: "POST", headers: { "Content-Type": form ? "application/x-www-form-urlencoded" : "application/json" }, body: form ? new URLSearchParams(body) : JSON.stringify(body) }); } catch { throw later(); }
  const d = await r.json().catch(() => ({}));
  if (r.ok) return d;
  const code = d.error && d.error.message || "";
  throw /TOKEN_EXPIRED|INVALID_REFRESH_TOKEN|USER_NOT_FOUND|USER_DISABLED/.test(code) ? signedOut() : Object.assign(later(), { code });
}
async function idToken(fresh) {
  const me = get(K.me); if (!me || me.out) throw signedOut();
  if (!fresh && pass && pass.uid === me.uid && pass.until > Date.now()) return pass.id;
  const d = await post("https://securetoken.googleapis.com/v1/token", { grant_type: "refresh_token", refresh_token: me.refresh }, true);
  const now = get(K.me); if (!now || now.uid !== me.uid) throw signedOut(); // signed out, or as someone else, meanwhile
  put(K.me, { ...now, refresh: d.refresh_token || now.refresh });
  pass = { uid: me.uid, id: d.id_token, until: Date.now() + (+d.expires_in || 3600) * 1000 - 120000 };
  return pass.id;
}
async function record(method, path, body, fresh) { // -> the answer, or REFUSED
  const me = get(K.me), id = await idToken(fresh);
  let r; try { r = await fetch(`${FB.db}/users/${me.uid}${path}.json?auth=${id}`, { method, cache: "no-store", body: body === undefined ? undefined : JSON.stringify(body) }); } catch { throw later(); }
  if (r.status === 401 || r.status === 403) { if (!fresh) { const now = await record(method, path, body, true); return now; } return REFUSED; }
  if (!r.ok) throw r.status === 413 ? Object.assign(new Error("Your Library has grown too big to sync."), { full: true }) : later();
  return r.json();
}
const REFUSED = {};
let seen = null; // { uid, rev, here }: what the last sync left there and here, so that a look with nothing new is one small request
// On both sides: what is there wins and is filled in from here, so two devices that know a song a little differently don't
// keep writing over each other; of a RYM genre fetched twice, the later one. The order of a list doesn't count as a change
const none = v => v == null || v === "";
const either = (there, x) => { if (String(x.at || "") > String(there.at || "") && x.slug) return { ...there, ...filled(x) }; const o = { ...x, ...there }; for (const k in x) if (none(there[k])) o[k] = x[k]; return o; };
const flat = v => Array.isArray(v) ? "[" + v.map(flat).join() + "]" : v && typeof v === "object" ? "{" + Object.keys(v).filter(k => !none(v[k])).sort().map(k => k + ":" + flat(v[k])).join() + "}" : JSON.stringify(v);
const alike = (a = [], b = []) => a.length === b.length && flat(a.map(flat).sort()) === flat(b.map(flat).sort());
const sorted = o => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => v != null).sort(([a], [b]) => a < b ? -1 : 1));
function mergeSettings(L, R, base) { // R: the account's
  const out = { ...R };
  for (const [k, v] of Object.entries(L)) if (v != null && (R[k] == null || base && k in base && base[k] !== v)) out[k] = v;
  return sorted(out);
}
const hereNow = () => JSON.stringify([page.read(), page.readSettings ? page.readSettings() : {}, readYt()]);
async function cloudSync() {
  const uid = get(K.me).uid, mine = () => { const m = get(K.me); return !!m && m.uid === uid; }, here = hereNow();
  if (seen && seen.uid === uid && seen.here === here) { const rev = await record("GET", "/rev"); if (rev === seen.rev && mine()) return void put(K.last, Date.now()); }
  for (let n = 0; n < 6; n++) {
    const got = await record("GET", ""); if (!mine()) return;
    if (got === REFUSED) throw new Error("Google refused to open your Library. It will try again later.");
    let there = null;
    if (got) { try { there = JSON.parse(got.doc); } catch {} if (!there || typeof there !== "object" || Array.isArray(there)) throw new Error("The Library kept with your Google sign-in couldn't be read, so nothing was changed. It will try again later."); }
    const base = there ? get(K.base) : null; // nothing there: what is here goes in, and nothing counts as taken out
    const [lists, settings, yt] = JSON.parse(here), local = { ...lists, ytIds: yt }, remote = { ...blank(), ...there };
    const merged = merge(local, remote, base, either), set = mergeSettings(settings, remote.settings || {}, base && base.settings), names = Object.keys(LISTS).filter(k => k !== "ytIds");
    let rev = got ? got.rev : 0;
    if (!there || !names.every(k => alike(merged[k], remote[k])) || !ytSame(merged.ytIds, remote.ytIds) || !same(set, sorted(remote.settings))) {
      const doc = JSON.stringify({ ...remote, ...merged, settings: set, v: 1 });
      if (await record("PUT", "", { rev: rev + 1, at: Date.now(), doc }) === REFUSED) { await new Promise(ok => setTimeout(ok, 200 + Math.random() * 600)); continue; } // another device wrote in between: read that and merge again
      rev++;
    }
    if (!mine()) return;
    if (hereNow() !== here) { again = true; return; } // something changed here while Google answered: merge again rather than write over it
    if (!names.every(k => alike(merged[k], local[k]))) page.write(merged);
    if (!ytSame(merged.ytIds, local.ytIds)) writeYt(merged.ytIds);
    const news = Object.fromEntries(Object.entries(settings).filter(([k, v]) => set[k] != null && set[k] !== v).map(([k]) => [k, set[k]]));
    if (Object.keys(news).length && page.writeSettings) page.writeSettings(news);
    if (!room()) throw Object.assign(new Error("There is no room left to save your Library here."), { full: true });
    put(K.base, { ...keysOf(merged), settings: set }); put(K.last, Date.now()); stuck = false;
    seen = { uid, rev, here: hereNow() };
    return;
  }
  throw new Error("Another device is saving at the same moment. It will try again shortly.");
}
async function adopt(me) { // signed in: { uid, email, name, refresh }
  while (busy) await new Promise(ok => setTimeout(ok, 100));
  if (get(K.tok)) { await sync(); while (busy) await new Promise(ok => setTimeout(ok, 100)); } // the gist's latest first, so what another device kept there comes along
  const was = get(K.me), old = { tok: get(K.tok), gist: get(K.gist), login: get(K.login), last: get(K.last) };
  pass = seen = null; if (!was || was.uid !== me.uid) put(K.base, null);
  for (const k of ["tok", "gist", "login", "last"]) put(K[k], null);
  put(K.me, me); stuck = false;
  await sync(); while (busy) await new Promise(ok => setTimeout(ok, 100));
  if (error && old.tok && !get(K.last)) { const e = error; unlink(); for (const k in old) put(K[k], old[k]); tell(); throw new Error(e); } // it never got through: back to the gist
  if (error) throw new Error(error);
}
const SDK = "https://www.gstatic.com/firebasejs/13.5.1/";
let sdk = null;
const ready = () => sdk ||= Promise.all([import(SDK + "firebase-app.js"), import(SDK + "firebase-auth.js")]).then(([a, f]) => ({ f, auth: f.initializeAuth(a.initializeApp({ apiKey: FB.key, authDomain: FB.project + ".firebaseapp.com", projectId: FB.project, appId: FB.app }), { persistence: f.inMemoryPersistence, popupRedirectResolver: f.browserPopupRedirectResolver }) })).catch(() => { sdk = null; throw new Error("Couldn't load Google's sign-in. Check the connection and try again."); });
async function signIn() { // on the website: Google's window
  const { f, auth } = await ready(), g = new f.GoogleAuthProvider(); g.setCustomParameters({ prompt: "select_account" });
  let u; try { u = (await f.signInWithPopup(auth, g)).user; } catch (e) {
    const c = e && e.code || "";
    if (/popup-closed|cancelled-popup/.test(c)) return false;
    throw new Error(/popup-blocked/.test(c) ? "The browser blocked Google's window. Allow pop-ups for this page and try again." : /unauthorized-domain/.test(c) ? "Google sign-in only works on the website itself, not on this copy of it." : "Google's sign-in didn't finish. Try again.");
  }
  await adopt({ uid: u.uid, email: u.email || "", name: u.displayName || "", refresh: u.refreshToken }); return true;
}
async function signInWith(googleToken) { // in the phone app: Android's own sign-in gives a token
  let d; try { d = await post("https://identitytoolkit.googleapis.com/v1/accounts:signInWithIdp", { postBody: new URLSearchParams({ id_token: googleToken, providerId: "google.com" }).toString(), requestUri: "http://localhost", returnSecureToken: true }); }
  catch (e) { throw e.code ? new Error("Google's sign-in didn't finish. Try again.") : e; }
  await adopt({ uid: d.localId, email: d.email || "", name: d.displayName || "", refresh: d.refreshToken });
}
async function forget() { // takes the copy kept with the sign-in away, then signs out here
  while (busy) await new Promise(ok => setTimeout(ok, 100));
  busy = true; try { if (await record("DELETE", "") === REFUSED) throw new Error("Google refused. Try again later."); } finally { busy = false; }
  unlink();
}

// ---------- syncing
async function sync() {
  if (!page || !linked()) return;
  if (busy) { again = true; return; }
  busy = true; error = ""; tell();
  try {
    if (get(K.me)) return void await cloudSync();
    let id = get(K.gist);
    if (!id) { id = await findGist(get(K.tok)); put(K.gist, id); }
    let got;
    try { got = await readGist(id); } catch (e) { if (!e.gone) throw e; put(K.gist, null); put(K.base, null); id = await findGist(get(K.tok)); put(K.gist, id); got = await readGist(id); }
    if (got.none) put(K.base, null); // the file is gone: what is here goes into a new one
    let { doc: remote, rev } = got;
    const before = JSON.stringify(page.read()), local = { ...JSON.parse(before), ytIds: readYt() }, favs = Object.keys(LISTS).filter(n => n !== "ytIds");
    let merged = merge(local, remote, get(K.base));
    for (let n = 0; n < 4 && (got.none || !favs.every(n => same(merged[n], remote[n])) || !ytSame(merged.ytIds, remote.ytIds)); n++) {
      const g = await gh("PATCH", "/gists/" + id, { files: { [FILE]: { content: JSON.stringify({ ...remote, v: 1, at: Date.now(), ...merged }, null, 1) } } }), under = revOf(g, 1);
      if (!rev || !under || under === rev) break; // it went over what was read
      const other = (await docOf(await gh("GET", `/gists/${id}/${under}`))).doc; // the other device wrote in between: its version is taken in as well, or its new favorites would be lost
      const sent = merged; merged = merge(sent, other, keysOf(remote)); remote = { ...remote, ...sent }; rev = revOf(g); got = {};
    }
    if (JSON.stringify(page.read()) !== before) { again = true; return; } // a favorite changed here while GitHub answered: writing now would lose it, so merge again
    if (!favs.every(n => same(merged[n], local[n]))) page.write(merged);
    if (!ytSame(merged.ytIds, local.ytIds)) writeYt(merged.ytIds);
    if (!room()) throw Object.assign(new Error("There is no room left to save favorites here."), { full: true }); // what couldn't be saved here must not count as taken out
    put(K.base, keysOf(merged)); put(K.last, Date.now()); stuck = false;
  } catch (e) {
    error = e.message || "Couldn't reach GitHub. It will try again later.";
    stuck = !!(e.bad || e.full);
    if (e.out && get(K.me)) put(K.me, { ...get(K.me), out: true, refresh: "" });
    if (e.bad && /token/.test(error)) error += " Set up sync again with a new one.";
  } finally {
    busy = false; tell();
    if (again) { again = false; sync(); }
  }
}
function changed() { // a favorite was added or taken out here: sync shortly, once the taps have settled
  if (page && page.onfull && !room()) setTimeout(page.onfull, 1200); // the browser refused to save it; said after the heart's own words
  if (!linked()) return;
  clearTimeout(timer); timer = setTimeout(sync, 1500);
}
async function link(token) {
  token = String(token || "").trim();
  let gist = null;
  const code = token.match(/^ENSYNC1:([^:\s]+):([0-9a-f]+)$/i); // "Copy for the phone" on a device that already syncs
  if (code) { token = code[1]; gist = code[2]; }
  if (!/^[A-Za-z0-9_]{20,255}$/.test(token)) throw new Error("That doesn't look like a GitHub token.");
  const me = await gh("GET", "/user", null, token);
  if (!gist) gist = await findGist(token);
  put(K.tok, token); put(K.gist, gist); put(K.login, me.login || ""); put(K.base, null);
  await sync();
  if (error) throw new Error(error);
}
function unlink() { for (const k of Object.values(K)) put(k, null); pass = seen = null; error = ""; stuck = false; tell(); }
const linked = () => !!(get(K.me) || get(K.tok));
const status = () => ({ linked: linked(), google: !!get(K.me), out: !!(get(K.me) || {}).out, email: (get(K.me) || {}).email || "", can: !!FB.key, login: get(K.login, ""), last: get(K.last, 0), busy, error, stuck });
const phoneCode = () => get(K.tok) && get(K.gist) ? `ENSYNC1:${get(K.tok)}:${get(K.gist)}` : "";
const tokenUrl = "https://github.com/settings/tokens/new?scopes=gist&description=Every%20Noise%20sync";
function tell() { if (page && page.onchange) try { page.onchange(status()); } catch {} }
function ago(t) {
  if (!t) return "not yet";
  const s = Math.round((Date.now() - t) / 1000);
  return s < 45 ? "just now" : s < 3600 ? Math.round(s / 60) + " min ago" : s < 86400 ? Math.round(s / 3600) + " h ago" : new Date(t).toLocaleDateString();
}

function setup(p) { // p: { read() -> { genres, songs, sounds, rym }, write(doc), onchange(status), onfull() }
  page = p;
  if (linked()) setTimeout(sync, 800);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") sync(); });
  setInterval(() => { if (document.visibilityState === "visible") sync(); }, 120000);
}

return { setup, sync, changed, signIn, signInWith, forget, ready, webId: FB.web, link, unlink, status, phoneCode, tokenUrl, ago, merge, songKey: LISTS.songs };
})();
