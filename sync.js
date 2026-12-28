"use strict";
/* Sync: favorites kept the same on the website and the phone app, through one private (secret) GitHub gist.
   Each device holds a GitHub token that may only touch gists (the "gist" scope). The token stays in this browser
   or app and is sent only to api.github.com. The gist holds one file, every-noise-favorites.json:
     { v: 1, at: <ms>, genres: [slug], songs: [song], sounds: [realm favorite], rym: [RYM genre or album],
       rymAdded: [a RYM genre filled in with Fetch from RYM: { slug, at, url, desc, albums }], pages: [artist or place],
       ytIds: [the YouTube video found for a song: { k: artist|title, v: video id or "" }] }
     song: { t: title, a: artist, g: genre slug, p: preview url, u: url, i: Spotify id, ...anything else the site keeps }
   A sync reads the gist, merges it with this device's favorites and writes both back. The merge is three-way, against
   what the last sync left (kept on this device): a favorite taken out on one device goes on the other too, and one
   added on either side stays. Both the site (sync.js) and the phone app (lib/sync.js, copied by build_phone.py) use it.
   The page tells it how to read and write its own favorites with GistSync.setup({ read, write, onchange }). */
window.GistSync = (() => {
const API = "https://api.github.com", FILE = "every-noise-favorites.json";
const K = { tok: "en-sync-token", gist: "en-sync-gist", base: "en-sync-base", last: "en-sync-last", login: "en-sync-login" };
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
function merge(local, remote, base) { // three lists of one kind -> the merged list; base is the keys the last sync left
  const out = {};
  for (const [name, key] of Object.entries(LISTS)) {
    if (!local[name]) { if (remote[name]) out[name] = remote[name]; continue; } // a kind this device doesn't know: left as it is
    const L = (local[name] || []).filter(x => x != null), R = (remote[name] || []).filter(x => x != null);
    const lk = new Map(L.map(x => [key(x), x])), rk = new Map(R.map(x => [key(x), x])), had = new Set(base && remote[name] ? base[name] || [] : []); // a kind missing there was dropped by an older app, not emptied by you
    const list = [], seen = new Set();
    const add = (k, x) => { if (seen.has(k)) return; seen.add(k); list.push(x); };
    for (const x of R) { const k = key(x); if (!lk.has(k) && !had.has(k)) add(k, x); } // added on the other device since
    for (const x of L) { const k = key(x); if (rk.has(k)) add(k, typeof x === "object" ? { ...rk.get(k), ...filled(x) } : x); else if (!had.has(k)) add(k, x); } // kept here; a favorite taken out there goes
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

// ---------- syncing
async function sync() {
  if (!page || !linked()) return;
  if (busy) { again = true; return; }
  busy = true; error = ""; tell();
  try {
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
function unlink() { for (const k of Object.values(K)) put(k, null); error = ""; stuck = false; tell(); }
const linked = () => !!get(K.tok);
const status = () => ({ linked: linked(), login: get(K.login, ""), last: get(K.last, 0), busy, error, stuck });
const phoneCode = () => linked() && get(K.gist) ? `ENSYNC1:${get(K.tok)}:${get(K.gist)}` : "";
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

return { setup, sync, changed, link, unlink, status, phoneCode, tokenUrl, ago, merge, songKey: LISTS.songs };
})();
