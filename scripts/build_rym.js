"use strict";
/* Splits RYM's archive (data/rym.js, 11.6 MB) into what the website loads: an index of every genre, read once, and each
   genre's albums, read when its page opens or it plays. Run it again whenever data/rym.js changes, then
   scripts/build_search.py:   node scripts/build_rym.js

   data/rym-index.js  window.RYM_INDEX = { version, generated, source, per, genres: [...] }: a genre without its albums and
                      its history, plus n (albums), play (albums that play here), curated and added (albums of those kinds),
                      only (every album is an added one), in (the file its albums are in), and its place on the map:
                      en (the slug of the Every Noise genre it goes by) and how (HOW below; "same" is the same genre)
   data/rym/<in>.js   window.RYM_ALBUMS[<in>] = { slug: { albums, about, parents, children } } */
const fs = require("fs"), path = require("path"), vm = require("vm");
const DATA = path.join(__dirname, "..", "data"), PER = 10;
const load = f => { const w = {}; vm.runInNewContext(fs.readFileSync(path.join(DATA, f), "utf8"), { window: w }); return w; };
const G = load("genres.js").EVERY_NOISE.genres, pack = load("rym.js").RYM_DATA;

const fold = s => s.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "");
const key = s => String(s || "").toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/&/g, "and").replace(/[^\p{L}\p{N}]+/gu, ""); // as app.js compares names
const byKey = new Map(); for (const g of G) if (!byKey.has(key(g.genre))) byKey.set(key(g.genre), g);
const by = n => byKey.get(key(n)) || null;
const artists = new Map();
for (const line of load("artists.js").EN_ARTISTS.split("\n")) {
  const [n, a, b] = line.split("\t"), of = t => t ? t.split(",").map(x => parseInt(x, 36)) : [];
  if (!artists.has(fold(n))) artists.set(fold(n), new Set([...of(a), ...of(b)]));
}

// Each RYM genre goes by the Every Noise genre most like it, found by, in turn: a choice made by hand (the archive's
// "near", for genres the rules below miss or misplace); the same name; the end of its name ("Acoustic Texas Blues" by texas
// blues); where most of its albums' artists are; the first genre its description names; where a few of its artists are.
const SKIP = new Set(["tone", "poetry", "sound", "music", "vocal", "vocals", "song", "songs", "voice", "dance", "band", "bands", "piano", "guitar"]);
function place(r) { // -> [genre, how] or null
  let g = r.near && by(r.near); if (g) return [g, key(g.genre) === key(r.name) ? "same" : "hand"];
  g = by(r.name); if (g) return [g, "same"];
  const w = r.name.replace(/\bmusic\b/gi, " ").trim().split(/[\s-]+/).filter(Boolean);
  for (let s = 0; s < w.length; s++) if (w.length - s >= 2 || s === 0) { g = by(w.slice(s).join(" ")); if (g) return [g, "name"]; }
  const votes = new Map(); let hit = 0, top = null, most = 0;
  for (const a of r.albums) for (const n of String(a.artist || "").split(/\s+(?:&|\/|and)\s+|,\s*/)) {
    const set = n.trim() && artists.get(fold(n.trim())); if (!set) continue;
    hit++; for (const i of set) { const c = (votes.get(i) || 0) + 1; votes.set(i, c); if (c > most) { most = c; top = G[i]; } }
  }
  if (hit >= 3 && most >= 2) return [top, "artists"];
  const t = fold(r.desc || "").split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  for (let i = 0; i < t.length; i++) for (let n = Math.min(4, t.length - i); n >= 1; n--) {
    const name = t.slice(i, i + n).join(" "); if (n === 1 && (name.length < 4 || SKIP.has(name))) continue;
    g = by(name); if (g) return [g, "desc"];
  }
  return hit >= 2 && top ? [top, "few"] : null;
}
const plays = a => !!(a.spotify && a.spotify.id && a.spotify_playable !== false || a.youtube && (a.youtube.id || a.youtube.list) || a.deezer && a.deezer.id); // as rym.js's canPlay

const files = [], how = {};
const genres = pack.genres.map((r, i) => {
  const { albums, about, parents, children, ...g } = r, at = place(r), file = Math.floor(i / PER);
  (files[file] = files[file] || {})[r.slug] = { albums, about, parents, children };
  how[at ? at[1] : "none"] = (how[at ? at[1] : "none"] || 0) + 1;
  if (g.rym === `https://rateyourmusic.com/genre/${r.slug}/`) delete g.rym; // the address rym.js gives a genre without one
  return { ...g, in: file, n: albums.length, play: albums.filter(plays).length, curated: albums.some(a => a.curated) || undefined, added: albums.some(a => a.filled) || undefined, only: albums.length && albums.every(a => a.filled) || undefined, en: at ? at[0].slug : undefined, how: at ? at[1] : undefined };
});
const dir = path.join(DATA, "rym"); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir);
files.forEach((f, i) => fs.writeFileSync(path.join(dir, i + ".js"), `(window.RYM_ALBUMS=window.RYM_ALBUMS||{})[${i}]=${JSON.stringify(f)};\n`));
const index = "window.RYM_INDEX=" + JSON.stringify({ version: pack.version, generated: pack.generated, source: pack.source, genres }) + ";\n";
fs.writeFileSync(path.join(DATA, "rym-index.js"), index);
console.log(`${genres.length} genres in an index of ${(index.length / 1e6).toFixed(2)} MB, and ${files.length} files of albums; placed by`, how);
