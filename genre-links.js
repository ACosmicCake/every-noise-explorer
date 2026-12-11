// Genre names inside a genre's About text become buttons that go to that genre. Used by every mode that has About text
// (Explore and the other Every Noise modes in app.js, RYM in rym.js), on the website and in the phone app.
//   const links = GenreLinks.make(() => genres, g => g.name);
//   el("p", {}, ...links(text, g => open(g), self))   // strings and buttons, self is left as text
// Matching ignores case, treats a hyphen like a space, takes the longest name that fits, needs whole words, and links each
// genre once per text. Genre names that are also everyday words ("scene", "dance", "language") are never linked.
window.GenreLinks = (() => {
  const SKIP = new Set(("accordion ai atmosphere autonomic bacardi banjo beat beats bounce bubbling comedy conga dance drama " +
    "focus football freestyle halftime halloween hymn hymns idol kora laika language lullabies marimba march mass " +
    "meditation mod nursery orchestra parody pastoral poetry prelude romance scene sermons sleep sonata sound " +
    "spiritual standards synthesizer theme tone tropical twist ultra via wave weightless western world writing " +
    "afrikaans esperanto liechtenstein mozambique navajo sami sindhi xhosa").split(" "));
  const DASH = "\\s\\-‐-―";
  const key = s => String(s || "").normalize("NFC").toLowerCase().replace(new RegExp(`[${DASH}]+`, "g"), " ").trim();
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  function make(list, nameOf) {
    // One pattern per first letter, tried only where a word starts: a single pattern of every genre's name, run over
    // the whole text, took most of a second on a phone for each genre opened
    let by = null, heads = null;
    const build = () => {
      by = new Map(); const groups = new Map();
      for (const g of list() || []) { const k = key(nameOf(g)); if (k.length > 1 && !SKIP.has(k) && !by.has(k)) by.set(k, g); }
      for (const k of by.keys()) { const c = String.fromCodePoint(k.codePointAt(0)); if (!groups.has(c)) groups.set(c, []); groups.get(c).push(k); }
      heads = new Map();
      for (const [c, ks] of groups) {
        const pats = ks.sort((a, b) => b.length - a.length).map(k => esc(k).replace(/ /g, `[${DASH}]+`));
        heads.set(c, new RegExp(`(?:${pats.join("|")})(?![\\p{L}\\p{N}])`, "iuy"));
      }
    };
    const STARTS = /(?<![\p{L}\p{N}])./gsu;
    return (text, go, self) => {
      text = String(text || "");
      if (!by) build();
      if (!heads.size) return [text];
      const out = [], seen = new Set();
      let at = 0, past = 0;
      for (const s of text.matchAll(STARTS)) {
        if (s.index < past) continue;
        const re = heads.get(s[0].toLowerCase()); if (!re) continue;
        re.lastIndex = s.index;
        const m = re.exec(text); if (!m) continue;
        past = s.index + m[0].length;
        const g = by.get(key(m[0]));
        if (!g || g === self || seen.has(g)) continue;
        seen.add(g);
        if (s.index > at) out.push(text.slice(at, s.index));
        const b = document.createElement("button");
        b.type = "button"; b.className = "gLink"; b.textContent = m[0]; b.title = "Go to " + nameOf(g);
        b.addEventListener("click", e => { e.stopPropagation(); go(g); });
        out.push(b);
        at = past;
      }
      if (at < text.length) out.push(text.slice(at));
      return out;
    };
  }
  return { make };
})();
