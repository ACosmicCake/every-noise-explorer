"use strict";
/* The search box's matching, for the website and the phone app (scripts/build_phone.py copies it there).
   best() finds names in a list: as typed, else by the same letters however the name is spaced and dotted ("hiphop",
   "guns n roses"). albumsBy() takes an artist and an album typed together. near() forgives a slip of the finger.
   recent keeps the last searches that led somewhere, on this device only. */
window.Find = (() => {
const squeezed = s => s.replace(/&/g, "and").replace(/[^\p{L}\p{N}]+/gu, ""), NICK = { rnb: "r&b", dnb: "drum and bass", "d&b": "drum and bass" };

// how well a name fits what was typed: 0 the whole name, 1 its start, 2 the start of a word in it, 3 inside a word, 9 not at all
function fits(name, q) {
  const at = name.indexOf(q); if (at < 0) return 9;
  if (name === q) return 0;
  if (at === 0) return 1;
  for (let i = at; i >= 0; i = name.indexOf(q, i + 1)) if (/[^\p{L}\p{N}]/u.test(name[i - 1])) return 2;
  return q.length < 3 ? 9 : 3;
}

function best(list, q, keys, by, n) { // -> [[fit, item]], the n that fit best; by: which comes first among equals; keys: where its names are
  const out = new Map(); let exact = false;
  for (const x of list) { let f = 9; for (const k of keys) { const v = fits(x[k], q); if (v < f) f = v; if (!f) break; } if (f < 9) out.set(x, f); if (!f) exact = true; }
  const sq = squeezed(NICK[q] || q);
  if (!exact && sq.length > 2) for (const x of list) {
    for (const k of x._sq ??= keys.map(k => squeezed(x[k]))) if (k === sq) { out.set(x, .1); break; } else if (k.startsWith(sq) && !out.has(x)) out.set(x, 2.5);
  }
  return [...out].map(([x, f]) => [f, x]).sort((a, b) => a[0] - b[0] || by(a[1], b[1])).slice(0, n);
}

function albumsBy(albums, q, n) { // "radiohead ok computer": every word starts one in the title or the artist's name
  const words = q.split(" ").filter(Boolean); if (words.length < 2) return [];
  return albums.filter(a => words.every(w => fits(a.f, w) < 3 || fits(a.fa, w) < 3)).sort((a, b) => b.ratings - a.ratings).slice(0, n).map(a => [2.2, a]);
}

function slips(a, b, most) { // letters wrong, missing, extra or swapped with the next one; most + 1 when there are more
  if (Math.abs(a.length - b.length) > most) return most + 1;
  let two = [], one = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i]; let low = i;
    for (let j = 1; j <= b.length; j++) {
      let v = Math.min(one[j] + 1, row[j - 1] + 1, one[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, two[j - 2] + 1);
      row.push(v); if (v < low) low = v;
    }
    if (low > most) return most + 1; two = one; one = row;
  }
  return one[b.length];
}
const alike = (a, b) => a === b || Math.min(a.length, b.length) > 5 && a.replace(/\D/g, "") === b.replace(/\D/g, "") && slips(a, b, 2) < 3; // one name spelled two ways; "part 1" isn't "part 2"
function near(list, q, key, by, n) { // names a slip or two away from what was typed
  const most = q.length < 4 ? 0 : q.length < 8 ? 1 : 2, out = []; if (!most) return out;
  for (const x of list) { if (Math.abs(x[key].length - q.length) > most) continue; const d = slips(q, x[key], most); if (d <= most) out.push([d, x]); }
  return out.sort((a, b) => a[0] - b[0] || by(a[1], b[1])).slice(0, n);
}

function artistsOf(albums) { // who made them, the best known first; an album by several people stays with all of them
  const m = new Map();
  for (const a of albums) { if (!a.fa || a.fa === "various artists") continue; const x = m.get(a.fa); if (x) { x.n++; x.many += a.ratings; } else m.set(a.fa, { name: a.artist, f: a.fa, n: 1, many: a.ratings }); }
  return [...m.values()].sort((a, b) => b.many - a.many);
}

const once = (list, key) => [...new Map(list.map(x => [key(x), x])).values()]; // each thing once

const KEY = "en-searches", read = () => { try { const l = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(l) ? l.filter(x => typeof x === "string") : []; } catch { return []; } };
const write = l => { try { localStorage.setItem(KEY, JSON.stringify(l)); } catch {} };
const recent = {
  list: read, clear: () => write([]),
  add(q) { q = q.trim(); if (q.length > 1) write([q, ...read().filter(x => x.toLowerCase() !== q.toLowerCase())].slice(0, 8)); },
};
return { fits, best, albumsBy, artistsOf, near, alike, once, recent };
})();
