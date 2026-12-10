"""Adds what RYM mode read from live RYM to the shared pack, data/rym.js, so every copy has it.

- "added": genres filled in with the Fetch from RYM button (albums and a description where the pack had none);
- "live" (from "Update genres from RYM" runs): each genre's description where it had none, its history ("about"), its
  place in RYM's hierarchy ("parents", "children"), albums from its genre page where it had none, and its live chart,
  merged into the album list: the chart's order first (an album the pack had keeps its links and gets the live rank and
  rating, "updated"), new ones as source "chart-live", then the pack's other albums (ranked ones marked "stale").

The button keeps what it fetched on the device that fetched it (localStorage "en-rym-added") and in the sync gist.
To share it: in the website's RYM mode, Filters, press "Download them" (a file rym-added.json), then run

  python scripts/merge_rym_added.py rym-added.json

It also takes the sync gist's every-noise-favorites.json (its "rymAdded" list). Only genres the pack still has empty are
filled: albums go in where it has none, a description where it has none. Archived data is never replaced. Each filled
genre keeps "fetched" (the date) and "fetched_url", and its albums keep source "fetched", so the browser labels them
"From RYM". Then run scripts/build_phone.py to copy the pack into the app.
"""
import json
import os
import re
import sys
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PACK = os.path.join(ROOT, "data", "rym.js")
FLAG = os.path.join(ROOT, "data", "rym-flag.js")
KEEP = ("rank", "artist", "album", "year", "type", "rating", "ratings", "reviews", "art", "rym", "spotify", "youtube", "source", "fetched")


def read_added(path):
    with open(path, encoding="utf-8") as f:
        d = json.load(f)
    recs = d if isinstance(d, list) else d.get("added") or d.get("rymAdded") or []
    live = [] if isinstance(d, list) else d.get("live") or []
    return [r for r in recs if isinstance(r, dict) and r.get("slug")], [r for r in live if isinstance(r, dict) and r.get("slug")]


def fold(s):
    import unicodedata
    s = unicodedata.normalize("NFKD", str(s or "").lower())
    return re.sub(r"\s+", " ", "".join(c for c in s if not unicodedata.combining(c))).strip()


def rel_key(a):
    return re.sub(r"/+$", "", re.sub(r"^https?://(www\.)?", "", str(a.get("rym") or ""))).lower()


def merge_chart(base, chart):
    by_rel = {rel_key(a): a for a in base if rel_key(a)}
    by_name = {fold(a.get("artist")) + "|" + fold(a.get("album")): a for a in base}
    used, out = set(), []
    for x in chart["albums"]:
        m = by_rel.get(rel_key(x)) if rel_key(x) else None
        m = m or by_name.get(fold(x.get("artist")) + "|" + fold(x.get("album")))
        if m is not None and id(m) not in used:
            used.add(id(m))
            n = dict(m)
            n.update(rank=x.get("rank"), rating=x.get("rating") if x.get("rating") is not None else m.get("rating"),
                     ratings=x.get("ratings") if x.get("ratings") is not None else m.get("ratings"),
                     year=m.get("year") or x.get("year"), type=m.get("type") or x.get("type"),
                     spotify=m.get("spotify") or x.get("spotify"), youtube=m.get("youtube") or x.get("youtube"), updated=chart["at"])
            n.pop("stale", None)
            out.append(n)
        else:
            n = {k: x.get(k) for k in KEEP if k != "fetched"}
            n.update(source="chart-live", fetched=chart["at"])
            out.append(n)
    for a in base:
        if id(a) not in used:
            out.append(dict(a, stale=True) if a.get("rank") and a.get("source") not in ("chart-live", "fetched") else a)
    return out


def merge_live(g, r):
    """One genre's run record into the pack's genre; True if anything changed."""
    changed = False
    p, c = r.get("page") or {}, r.get("chart") or {}
    if p and not p.get("missing"):
        if not g.get("desc") and p.get("desc"):
            g["desc"] = p["desc"]; changed = True
        for k in ("about", "parents", "children"):
            if p.get(k):
                g[k] = p[k]; changed = True
        if not g.get("albums") and p.get("albums"):
            rows = [x for x in (clean_album(a, p["at"]) for a in p["albums"]) if x]
            if rows:
                g["albums"] = rows; g.pop("note", None); g["reason"] = "fetched"; changed = True
                g["fetched"], g["fetched_url"] = p["at"], p.get("url") or g.get("rym")
        elif p.get("albums") and not c.get("albums"):  # no chart on RYM: the genre page's releases are added
            def key(a):
                return re.sub(r"^https?://(www\.)?", "", str(a.get("rym") or "")).rstrip("/").lower()
            have = {key(a) for a in g.get("albums") or [] if key(a)}
            names = {(str(a.get("artist") or "").lower(), str(a.get("album") or "").lower()) for a in g.get("albums") or []}
            for a in p["albums"]:
                x = clean_album(a, p["at"])
                if x and not (key(x) and key(x) in have) and (str(x.get("artist") or "").lower(), str(x.get("album") or "").lower()) not in names:
                    g["albums"].append(x); have.add(key(x)); changed = True
        if changed:
            g["page_at"] = p["at"]
    if c.get("albums"):
        base = [a for a in g.get("albums") or [] if a.get("source") != "chart-live"]
        for a in base:
            a.pop("stale", None); a.pop("updated", None)
        g["albums"] = merge_chart(base, c)
        g["chart_at"] = c["at"]
        changed = True
    if changed:
        g["count"] = len(g.get("albums") or [])
    return changed


def clean_album(a, at):
    a = {k: a.get(k) for k in KEEP}
    a["source"], a["fetched"] = "fetched", a.get("fetched") or at
    if not (a.get("album") and str(a.get("rym") or "").startswith("https://rateyourmusic.com/release/")):
        return None
    return a


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    recs, live = read_added(sys.argv[1])
    with open(PACK, encoding="utf-8", newline="") as f:  # as it is, line ending included
        s = f.read()
    head, body = s[:s.index("{")], s[s.index("{"):s.rindex("}") + 1]
    pack = json.loads(body)
    by = {g["slug"]: g for g in pack["genres"]}
    albums = descs = 0
    for r in recs:
        g = by.get(r["slug"])
        if not g:
            print("not in the pack:", r["slug"])
            continue
        at = str(r.get("at") or time.strftime("%Y-%m-%d"))
        changed = False
        if not g.get("albums"):
            rows = [x for x in (clean_album(a, at) for a in r.get("albums") or []) if x]
            if rows:
                g["albums"], g["count"] = rows, len(rows)
                g.pop("note", None)
                g["reason"] = "fetched"
                albums += 1
                changed = True
        if not g.get("desc") and r.get("desc"):
            g["desc"] = re.sub(r"\s+", " ", str(r["desc"])).strip()
            descs += 1
            changed = True
        if changed:
            g["fetched"], g["fetched_url"] = at, r.get("url") or g.get("rym")
            print("filled:", g["name"])
    # Before helper 1.8, a genre RYM didn't know by its address got RYM's overall chart saved as its own: the same albums
    # under many genres. Those charts are left out (the run reads them again).
    def sig(r):
        c = r.get("chart") or {}
        al = c.get("albums") or []
        return "|".join(str(x.get("rym") or x.get("album")) for x in al[:5]) if len(al) >= 10 else ""
    seen = {}
    for r in live:
        k = sig(r)
        if k:
            seen[k] = seen.get(k, 0) + 1
    for r in live:
        if seen.get(sig(r), 0) >= 3:
            print("overall chart left out:", r["slug"])
            r.pop("chart", None)
    lives = 0
    for r in live:
        g = by.get(r["slug"])
        if g and merge_live(g, r):
            lives += 1
    if not albums and not descs and not lives:
        print("Nothing to add: those genres already have albums and descriptions in the pack.")
        return
    pack["generated"] = time.strftime("%Y-%m-%d")
    with open(PACK, "w", encoding="utf-8", newline="\n") as f:
        f.write(head + json.dumps(pack, ensure_ascii=False, separators=(",", ":")) + (";\r\n" if s.endswith("\r\n") else ";\n"))
    if os.path.exists(FLAG):  # a new date, so browsers load the new pack instead of their cached one
        with open(FLAG, encoding="utf-8") as f:
            flag = f.read()
        flag = re.sub(r'RYM_DATE = "\d+"', 'RYM_DATE = "' + time.strftime("%Y%m%d%H%M%S") + '"', flag)
        with open(FLAG, "w", encoding="utf-8", newline="\n") as f:
            f.write(flag)
    print(f"{albums} genres got albums and {descs} a description from Fetch from RYM; {lives} genres updated by runs. Run scripts/build_phone.py for the app.")


if __name__ == "__main__":
    main()
