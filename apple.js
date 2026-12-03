"use strict";
/* 30-second previews of a given artist, from Apple's public search. Used for key artists the Every Noise lists
   have no song for. Nothing is sent but the artist's name. */
window.Apple = (() => {
const norm = s => s.toLowerCase().replace(/&/g, "and").normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, "").replace(/^the(?=.{3})/, "");
const parts = s => s.split(/\s*(?:,|&|\band\b|\bwith\b|\bfeat\.?|\bvs\.?|\+|\/|;)\s*/i).map(norm);
const cache = new Map(); let line = Promise.resolve();
async function ask(artist) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 15000);
  try {
    const r = await fetch("https://itunes.apple.com/search?" + new URLSearchParams({ term: artist, entity: "song", attribute: "artistTerm", limit: "200" }), { credentials: "omit", signal: c.signal });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return (await r.json()).results || [];
  } finally { clearTimeout(t); }
}
function pick(artist, found) {
  const me = norm(artist), solo = found.filter(x => x.previewUrl && norm(x.artistName) === me), joint = found.filter(x => x.previewUrl && norm(x.artistName) !== me && parts(x.artistName).includes(me));
  // two acts can share a name: keep the one with the most songs here, and the exact spelling if there is one
  const exact = solo.filter(x => x.artistName === artist), own = exact.length ? exact : solo, n = new Map();
  own.forEach(x => n.set(x.artistId, (n.get(x.artistId) || 0) + 1));
  const id = [...n].sort((a, b) => b[1] - a[1])[0], seen = new Set(), out = [], rest = [];
  for (const x of [...own.filter(x => x.artistId === id[0]), ...joint]) { // one per album first
    if ([...out, ...rest].some(o => o.trackName === x.trackName)) continue;
    (seen.has(x.collectionId) ? rest : out).push(x); seen.add(x.collectionId);
  }
  return [...out, ...rest].map(x => ({ track: x.trackName, artist: x.artistName, track_id: "am:" + x.trackId, preview: "", url: x.previewUrl, page: x.trackViewUrl, via: "Apple preview" }));
}
function songs(artist) {
  if (!cache.has(artist)) {
    const p = line.then(() => ask(artist)).then(f => pick(artist, f));
    line = p.catch(() => {}).then(() => new Promise(r => setTimeout(r, 1500))); // Apple allows about 20 a minute
    cache.set(artist, p); p.catch(() => cache.delete(artist));
  }
  return cache.get(artist);
}
return { songs, norm, pick };
})();
