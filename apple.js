"use strict";
/* The songs of a given artist, from Apple's public search: 30-second previews, and where ListenBrainz's public lookup
   knows the same song on Spotify, its Spotify id. Nothing is sent but the artist's name and the songs' titles. */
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
function pick(artist, found, hint, kind) { // kind: a pattern for Apple's genre names that fit the genre
  const me = norm(artist), solo = found.filter(x => x.previewUrl && norm(x.artistName) === me), joint = found.filter(x => x.previewUrl && norm(x.artistName) !== me && parts(x.artistName).includes(me));
  // two acts can share a name: keep the one with the most songs here, and the exact spelling if there is one
  const exact = solo.filter(x => x.artistName === artist), own = exact.length ? exact : solo, n = new Map();
  own.forEach(x => n.set(x.artistId, (n.get(x.artistId) || 0) + 1 + (kind && kind.test(x.primaryGenreName || "") ? 1000 : 0))); // the act whose songs fit the genre wins
  const sure = hint && own.find(x => norm(x.trackName) === norm(hint)); // the act who has the song we know
  const id = sure ? [sure.artistId] : [...n].sort((a, b) => b[1] - a[1])[0], seen = new Set(), out = [], rest = [];
  for (const x of [...own.filter(x => x.artistId === id[0]), ...joint]) { // one per album first
    if ([...out, ...rest].some(o => o.trackName === x.trackName)) continue;
    (seen.has(x.collectionId) ? rest : out).push(x); seen.add(x.collectionId);
  }
  return [...out, ...rest].map(x => ({ track: x.trackName, artist: x.artistName, track_id: "am:" + x.trackId, preview: "", url: x.previewUrl, page: x.trackViewUrl, via: "Apple preview", album: (x.collectionName || "").replace(/ - (Single|EP)$/, "") }));
}
function raw(artist) {
  if (!cache.has(artist)) {
    const p = line.then(() => ask(artist));
    line = p.catch(() => {}).then(() => new Promise(r => setTimeout(r, 1500))); // Apple allows about 20 a minute
    cache.set(artist, p); p.catch(() => cache.delete(artist));
  }
  return cache.get(artist);
}
async function onSpotify(list) { // gives the first songs their Spotify id; the Apple preview stays as the spare
  const c = new AbortController(), t = setTimeout(() => c.abort(), 8000);
  try {
    const r = await fetch("https://labs.api.listenbrainz.org/spotify-id-from-metadata/json", { method: "POST", credentials: "omit", signal: c.signal, headers: { "Content-Type": "application/json" },
      body: JSON.stringify(list.map(x => ({ artist_name: x.artist, release_name: x.album, track_name: x.track }))) });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const ids = (await r.json()).map(x => (x.spotify_track_ids || []).find(id => /^[A-Za-z0-9]{22}$/.test(id))), seen = new Set();
    return list.map((x, i) => !ids[i] || seen.has(ids[i]) ? x : (seen.add(ids[i]), { ...x, track_id: ids[i], url: "", page: "", via: "", spare: x.url }));
  } finally { clearTimeout(t); }
}
const both = new Map();
function songs(artist, hint, kind) { // hint: a song we know is theirs, to tell apart acts who share a name; kind: see pick
  const key = artist + "\n" + (hint || "") + "\n" + (kind ? kind.source : "");
  if (!both.has(key)) {
    const p = raw(artist).then(f => pick(artist, f, hint, kind)).then(list => !list.length ? list : onSpotify(list.slice(0, 60)).then(a => [...a, ...list.slice(60)], () => { setTimeout(() => both.delete(key), 60000); return list; }));
    both.set(key, p); p.catch(() => both.delete(key));
  }
  return both.get(key);
}
return { songs, norm, pick };
})();
