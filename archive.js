"use strict";
/* Free, full-length music from the Internet Archive's netlabels collection: small labels that give their
   releases away. Found by the tags the uploaders wrote. Nothing is sent but the genre's name. */
window.Archive = (() => {
const API = "https://archive.org", ROWS = 100;
const norm = s => s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}&]+/gu, "");
const list = v => v == null ? [] : Array.isArray(v) ? v : [v];
const tags = v => list(v).flatMap(s => String(s).split(/[;,|]/)).map(norm).filter(Boolean);
const first = v => list(v)[0] || "";
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
async function get(path) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 20000);
  try { const r = await fetch(API + path, { credentials: "omit", signal: c.signal }); if (!r.ok) throw new Error("HTTP " + r.status); return await r.json(); }
  finally { clearTimeout(t); }
}
const found = new Map(), opened = new Map();
const keep = (map, key, make) => { if (!map.has(key)) { const p = make(); map.set(key, p); p.catch(() => map.delete(key)); } return map.get(key); };
// releases with the genre's exact name among their tags, in random order
function releases(genre) {
  return keep(found, genre, async () => {
    const q = `collection:netlabels AND mediatype:audio AND subject:"${genre.replace(/["\\]/g, " ")}"`, p = new URLSearchParams({ q, rows: ROWS, output: "json" });
    for (const f of ["identifier", "title", "creator", "subject", "date", "licenseurl"]) p.append("fl[]", f);
    let d = (await get("/advancedsearch.php?" + p)).response, docs = d.docs;
    if (d.numFound > ROWS) { // a different page each visit
      const pages = Math.min(50, Math.ceil(d.numFound / ROWS)), page = 1 + Math.floor(Math.random() * pages);
      if (page > 1) { p.set("page", page); docs = (await get("/advancedsearch.php?" + p)).response.docs; }
    }
    const want = norm(genre);
    return { total: d.numFound, list: shuffle(docs.filter(x => /^[\w.-]+$/.test(x.identifier) && tags(x.subject).includes(want)).map(x => ({
      id: x.identifier, title: String(first(x.title) || x.identifier), by: String(list(x.creator).join(", ")), year: String(first(x.date)).slice(0, 4),
      cc: /creativecommons\.org\/(?:licenses\/([a-z-]+)|publicdomain)/.exec(first(x.licenseurl)), page: `${API}/details/${x.identifier}`,
    }))) };
  });
}
// the playable tracks of one release
function tracks(rel) {
  return keep(opened, rel.id, async () => {
    const m = await get("/metadata/" + encodeURIComponent(rel.id)), by = f => parseInt(f.track, 10) || 0, seen = new Set();
    const secs = f => { const s = String(f.length || ""); return s.includes(":") ? s.split(":").reduce((a, b) => a * 60 + +b, 0) : +s || 0; };
    return (m.files || []).filter(f => /\.mp3$/i.test(f.name) && !f.private && !(secs(f) && secs(f) < 15))
      .sort((a, b) => (a.source === "original" ? 0 : 1) - (b.source === "original" ? 0 : 1))
      .filter(f => { const base = f.name.replace(/(_vbr|_64kb)?\.mp3$/i, ""); return !seen.has(base) && seen.add(base); })
      .sort((a, b) => by(a) - by(b) || a.name.localeCompare(b.name))
      .map(f => ({ track: f.title || f.name.replace(/^.*\//, "").replace(/\.mp3$/i, "").replace(/_/g, " "), artist: String(f.artist || f.creator || rel.by || rel.title), track_id: `ia:${rel.id}/${f.name}`, preview: "",
        url: `${API}/download/${rel.id}/${f.name.split("/").map(encodeURIComponent).join("/")}`, page: rel.page, release: rel.title }));
  });
}
return { releases, tracks };
})();
