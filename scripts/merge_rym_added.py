"""Adds genres filled in with RYM mode's "Fetch from RYM" button to the shared pack, data/rym.js, so every copy has them.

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
    return [r for r in recs if isinstance(r, dict) and r.get("slug")]


def clean_album(a, at):
    a = {k: a.get(k) for k in KEEP}
    a["source"], a["fetched"] = "fetched", a.get("fetched") or at
    if not (a.get("album") and str(a.get("rym") or "").startswith("https://rateyourmusic.com/release/")):
        return None
    return a


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    recs = read_added(sys.argv[1])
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
    if not albums and not descs:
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
    print(f"{albums} genres got albums and {descs} a description. Run scripts/build_phone.py for the app.")


if __name__ == "__main__":
    main()
