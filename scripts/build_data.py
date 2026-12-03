"""Parse the archived Every Noise at Once map into data/genres.js, .json and .csv.

    python scripts/build_data.py        (add -v to print tag coverage)

Source: data/raw/everynoise-2023-11-19.html, from
https://raw.githubusercontent.com/quint-t/Every-Noise-at-Once/HEAD/index.html
"""
import collections
import csv
import html
import json
import re
import sys
from pathlib import Path

import tags

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data/raw/everynoise-2023-11-19.html"

ITEM = re.compile(
    r'<div id=item\d+ preview_url="([^"]*)" class="genre[^"]*"[^>]*?'
    r'style="color: (#\w{6}); top: (\d+)px; left: (\d+)px; font-size: (\d+)%"[^>]*?'
    r'onclick="playx\(&quot;(\w*)&quot;, &quot;(.*?)&quot;, this\);" title="(.*?)">'
    r'.*?<a class=navlink href="https://everynoise\.com/engenremap-([^"]*)\.html"')


def main():
    text = RAW.read_text(encoding="utf-8")
    rows = ITEM.findall(text)
    expected = len(re.findall(r"<div id=item\d+", text))
    assert len(rows) == expected, f"parsed {len(rows)} of {expected} genres"
    max_top = max(int(r[2]) for r in rows)
    max_left = max(int(r[3]) for r in rows)
    n, out = len(rows), []
    for rank, (preview, color, top, left, size, track_id, name, title, slug) in enumerate(rows, 1):
        name, title = html.unescape(name), html.unescape(title)
        example = re.match(r'e\.g\. (.*?) "(.*)"$', title, re.S)
        assert example, title
        red, green, blue = (int(color[i:i + 2], 16) for i in (1, 3, 5))
        out.append({
            "genre": name, "slug": slug, "color": color, "rank": rank, "size": int(size),
            "electric": round(100 * (1 - int(top) / max_top), 1),  # 0 organic .. 100 electric
            "bouncy": round(100 * int(left) / max_left, 1),        # 0 dense .. 100 bouncy
            "energy": round(red / 2.55, 1),
            "dynamics": round(green / 2.55, 1),
            "instrumental": round(blue / 2.55, 1),
            "popularity": round(100 * (n - rank) / (n - 1), 1),
            "families": tags.families(name), "regions": tags.regions(name),
            "artist": example[1], "track": example[2], "track_id": track_id,
            "preview": preview.rsplit("/", 1)[-1],
        })
    data = ROOT / "data"
    js = json.dumps({"genres": out, "families": list(tags.FAMILIES), "regions": list(tags.REGIONS)},
                    ensure_ascii=False, separators=(",", ":"))
    (data / "genres.json").write_text(js, encoding="utf-8")
    (data / "genres.js").write_text("window.EVERY_NOISE=" + js + ";\n", encoding="utf-8")
    with open(data / "genres.csv", "w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, out[0].keys())
        w.writeheader()
        for o in out:
            w.writerow({**o, "families": "; ".join(o["families"]), "regions": "; ".join(o["regions"])})
    no_f = [o["genre"] for o in out if not o["families"]]
    no_r = [o["genre"] for o in out if not o["regions"]]
    print(f"{n} genres; {len(no_f)} without a family tag, {len(no_r)} without a region tag")
    if "-v" in sys.argv:
        for key in ("families", "regions"):
            print(collections.Counter(t for o in out for t in o[key]).most_common())
        words = collections.Counter(w for g in no_f for w in g.split())
        print("NO FAMILY words:", words.most_common(130))
        words = collections.Counter(w for g in no_r for w in g.split())
        print("NO REGION words:", " ".join(f"{w}:{c}" for w, c in words.most_common(330)))


main()
