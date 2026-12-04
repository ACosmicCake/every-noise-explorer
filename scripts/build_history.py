"""Build data/history.js (family trees, start dates, places of origin, key artists' start years) and data/worldmap.js.

    python scripts/build_history.py WORKFOLDER      (after fetch_history.py)

Sources, all fetched by fetch_history.py except the map:
  Wikipedia's fact boxes (CC BY-SA): grew out of, led to, its own styles, fusions, and when and where it began
  Wikidata (CC0): what each genre is a kind of, what influenced it, the country where it began, and when key artists started
  countries-110m.json from the world-atlas package (ISC licence; Natural Earth, public domain), put in WORKFOLDER by hand:
  https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-110m.json
"""
import collections
import json
import math
import re
import sys
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WORK = Path(sys.argv[1])
J = lambda name: json.loads((WORK / name).read_text(encoding="utf-8"))
MOST = 12  # names per relation


def norm(s):
    s = "".join(c for c in unicodedata.normalize("NFKD", s.lower()) if not unicodedata.combining(c))
    s = re.sub(r"\s*\((music|genre|music genre|dance|style)\)$|\s+music$", "", s.strip())
    return re.sub(r"[^\w&]+", "", s)


def clean(text):
    """wiki text -> plain text"""
    t = re.sub(r"<ref[^>]*/>|<ref[^>]*>.*?</ref>|<!--.*?-->", "", text, flags=re.S)
    t = re.sub(r"<br\s*/?>", ", ", t)
    t = re.sub(r"\{\{\s*(?:snd|spaced ndash|spaced en dash|ndash|en dash|snds)\s*\}\}", " – ", t, flags=re.I)
    for _ in range(3):  # templates that wrap words keep them; others go
        t = re.sub(r"\{\{\s*(?:nowrap|nobr|lang\|[^|{}]*|small|flatlist|hlist|plainlist|ubl|unbulleted list)\s*\|([^{}]*)\}\}", lambda m: m.group(1).replace("|", ", "), t, flags=re.I)
        t = re.sub(r"\{\{[^{}]*\}\}", "", t)
    t = re.sub(r"\[\[(?:[^\]|]*\|)?([^\]]*)\]\]", r"\1", t)
    t = re.sub(r"<[^>]+>|'''?|\[https?://[^\]]*\]", "", t)
    t = re.sub(r"^\s*[*#]\s*", "", t, flags=re.M)
    t = re.sub(r"\s*\n\s*", ", ", t.strip())
    t = re.sub(r"\s+", " ", t)
    t = re.sub(r"\s+,", ",", re.sub(r"(,\s*)+", ", ", t)).strip(" ,;")
    return t


LINK = re.compile(r"\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]*))?\]\]")


def links(text):
    t = re.sub(r"<ref[^>]*/>|<ref[^>]*>.*?</ref>|<!--.*?-->", "", text, flags=re.S)
    out = []
    for m in LINK.finditer(t):
        title = m.group(1).strip().replace("_", " ")
        if title and ":" not in title[:12]:
            out.append((title[:1].upper() + title[1:], (m.group(2) or m.group(1)).strip()))
    return out


WORDS = {"early": 2, "mid": 5, "middle": 5, "late": 8}


def year_of(text):
    """The first time a text names, as a year to place it on a timeline: 'Late 1940s' -> 1948. None if there isn't one."""
    t = text.lower().replace("–", "-")
    m = re.search(r"\b(early|mid|middle|late)?[\s-]*(\d{1,2})(?:st|nd|rd|th)[\s-]+century\b", t)
    d = re.search(r"\b(early|mid|middle|late)?[\s-]*(1[0-9]|20)(\d)0s\b", t)
    y = re.search(r"\b(1[0-9]\d\d|20[0-2]\d)\b", t)
    found = []
    if m:
        c = int(m.group(2)); found.append((m.start(), (c - 1) * 100 + {"early": 15, "mid": 50, "middle": 50, "late": 80}.get(m.group(1), 50)))
    if d:
        found.append((d.start(), int(d.group(2) + d.group(3) + "0") + WORDS.get(d.group(1), 3)))
    if y and not (d and d.start() <= y.start() < d.end()):
        found.append((y.start(), int(y.group(1))))
    return min(found)[1] if found else None


def project(lon, lat):
    """Natural Earth projection"""
    l, p = math.radians(lon), math.radians(lat)
    p2 = p * p; p4 = p2 * p2
    x = l * (0.8707 - 0.131979 * p2 + p4 * (-0.013791 + p4 * (0.003971 * p2 - 0.001529 * p4)))
    y = p * (1.007226 + p2 * (0.015085 + p4 * (-0.044475 + 0.028874 * p2 - 0.005916 * p4)))
    return x, y


def world_map():
    topo = J("countries-110m.json")
    sx, sy = topo["transform"]["scale"]; tx, ty = topo["transform"]["translate"]
    arcs = []
    for arc in topo["arcs"]:
        x = y = 0; pts = []
        for dx, dy in arc:
            x += dx; y += dy; pts.append((x * sx + tx, y * sy + ty))
        arcs.append(pts)
    W = 1000; k = W / (2 * project(180, 0)[0]); top = project(0, 84)[1]
    H = round((top - project(0, -58)[1]) * k)

    def clip(pts, keep):
        """Cut a ring along the line lon = 180 and keep one side of it, closing it along that line."""
        out = []
        for p, q in zip(pts, pts[1:] + pts[:1]):
            if keep(p) != keep(q):
                t = (180 - p[0]) / (q[0] - p[0])
                out.append((180, p[1] + t * (q[1] - p[1])))
            if keep(q):
                out.append(q)
        return out

    def ring(ids):
        pts = []
        for i in ids:
            a = arcs[i] if i >= 0 else arcs[~i][::-1]
            pts += a if not pts else a[1:]
        # world-atlas joins outlines across the 180° line (Russia's far east, Fiji). Unwrapped, such a ring runs past 180;
        # drawn as it is, it would streak across the whole map. Draw the part past 180 at the map's left edge instead.
        flat = [pts[0]]
        for lon, lat in pts[1:]:
            lon += 360 * round((flat[-1][0] - lon) / 360)
            flat.append((lon, lat))
        if max(p[0] for p in flat) > 180 or min(p[0] for p in flat) < -180:
            if min(p[0] for p in flat) < -180:
                flat = [(lon + 360, lat) for lon, lat in flat]
            east = clip(flat, lambda p: p[0] <= 180)
            west = [(lon - 360, lat) for lon, lat in clip(flat, lambda p: p[0] >= 180)]
            return draw(east) + draw(west)
        return draw(pts)

    def draw(pts):
        out, last = [], None
        for lon, lat in pts:
            x, y = project(lon, max(-58, lat))
            p = (round((x * k + W / 2), 1), round((top - y) * k, 1))
            if p != last:
                out.append(p); last = p
        return "M" + "L".join(f"{a:g},{b:g}" for a, b in out) + "Z" if len(out) > 2 else ""
    countries = {}
    for g in topo["objects"]["countries"]["geometries"]:
        if g.get("id") in (None, "010"):  # Antarctica
            continue
        polys = g["arcs"] if g["type"] == "MultiPolygon" else [g["arcs"]]
        d = "".join(ring(r) for poly in polys for r in poly)
        if d:
            countries[g["id"]] = [g["properties"]["name"], d]
    return {"w": W, "h": H, "c": countries}


def main():
    genres = json.loads((ROOT / "data/genres.json").read_text(encoding="utf-8"))["genres"]
    s = (ROOT / "data/extra.js").read_text(encoding="utf-8")
    extra = json.loads(s[s.index("=") + 1:s.rindex(";")])
    keys = json.loads((ROOT / "data/key_artists.json").read_text(encoding="utf-8"))
    index = {g["slug"]: i for i, g in enumerate(genres)}
    by_name = {}
    for i, g in enumerate(genres):
        by_name.setdefault(norm(g["genre"]), i)
    by_title = collections.defaultdict(list)
    by_q = collections.defaultdict(list)
    for slug, x in extra.items():
        if x.get("w"):
            by_title[x["w"].replace("_", " ")].append(index[slug])
        if x.get("q"):
            by_q[x["q"]].append(index[slug])
    redir = J("wp_redir.json")

    def best(ids, name=""):
        """the genre that takes a page's name, or the most listened-to of those sharing it"""
        if not ids:
            return None
        same = [i for i in ids if norm(genres[i]["genre"]) == norm(name)]
        return min(same or ids, key=lambda i: genres[i]["rank"])

    def words(t):
        t = "".join(c for c in unicodedata.normalize("NFKD", t.lower()) if not unicodedata.combining(c))
        return set(re.findall(r"\w+", re.sub(r"\(.*?\)", "", t))) - {"music", "genre", "the", "and"}

    def find(title):
        t = redir.get(title, title)
        if t != title and not words(title) <= words(t):  # a redirect to a broader page, as "Christian reggaeton" -> "Reggaeton"
            t = title
        ids = [i for i in by_title.get(t, []) if not words(t) < words(genres[i]["genre"])]  # not a narrower style that borrowed the page
        return best(ids, t) if ids else by_name.get(norm(t), by_name.get(norm(title)))
    box = J("wp_box.json")
    # a page that redirects to a broader article came back with that article's box, which is not this genre's
    for title, to in J("wp_box_redir.json").items():
        if title in box and words(title) != words(to):
            del box[title]
    rel = collections.defaultdict(lambda: collections.defaultdict(list))  # genre -> relation -> [genre index or plain name]

    def kind_ok(child, parent):
        """a style is a kind of something better known, or of a name inside its own; fact boxes often list loose relatives as subgenres"""
        return genres[parent]["rank"] < genres[child]["rank"] or norm(genres[parent]["genre"]) in norm(genres[child]["genre"])

    def put(i, kind, v):
        if isinstance(v, int) and kind in "pk" and not (kind_ok(i, v) if kind == "p" else kind_ok(v, i)):
            return
        if v is not None and v != i and v not in rel[i][kind]:
            rel[i][kind].append(v)
    began = {}
    for title, f in box.items():
        here = by_title.get(title, [])
        if not here:
            continue
        for i in here:
            for field, kind in (("stylistic_origins", "f"), ("derivatives", "l"), ("subgenres", "k"), ("fusiongenres", "u")):
                for t, label in links(f.get(field, "")):
                    j = find(t)
                    put(i, kind, j if j is not None else clean(label)[:40] or None)
                    if j is not None and kind == "f":
                        put(j, "l", i)
                    if j is not None and kind == "l":
                        put(j, "f", i)
                    if j is not None and kind == "k":
                        put(j, "p", i)
            if f.get("cultural_origins"):
                began[i] = clean(f["cultural_origins"])[:160]
    tree = J("wd_tree.json")
    for r in tree["parent"]:
        if r["o"] in by_q:
            j = best(by_q[r["o"]])
            for i in by_q.get(r["g"], []):
                put(i, "p", j); put(j, "k", i)
    for r in tree["infl"]:
        for i in by_q.get(r["g"], []):
            if r["o"] in by_q:
                j = best(by_q[r["o"]]); put(i, "f", j); put(j, "l", i)
    geo = J("wd_geo.json")
    iso = collections.defaultdict(set)
    for r in geo["country"] + geo["formed"]:
        for i in by_q.get(r["g"], []):
            iso[i].add(str(int(r["iso"])).zfill(3) if r["iso"].isdigit() else r["iso"])
    # key artists' start years: pick the Wikidata item of that name tied to the genre, or the only one of that name
    start = J("wd_start.json")
    items = collections.defaultdict(lambda: collections.defaultdict(set))  # name -> artist item -> genre items
    for line in (WORK / "wd_artists.tsv").open(encoding="utf-8"):
        p = line.rstrip("\n").split("\t")
        if p[1] in start:
            items[p[2].lower()][p[1]].add(p[0])
    out = {}
    n_dated = n_tree = n_place = n_years = 0
    for i, g in enumerate(genres):
        x = extra.get(g["slug"], {}); e = {}
        r = rel.get(i, {})
        for kind in "pfluk":
            v = [j for j in r.get(kind, []) if isinstance(j, int)]
            v.sort(key=lambda j: genres[j]["rank"])
            text = [t for t in r.get(kind, []) if isinstance(t, str) and norm(t) and norm(t) not in {norm(genres[j]["genre"]) for j in v}]
            if v or text:
                e[kind] = (v + text)[:MOST]
        for kind, over in (("f", "p"), ("l", "k"), ("l", "u")):  # each name once: the closer tie wins
            if kind in e and over in e:
                e[kind] = [v for v in e[kind] if v not in e[over]]
                if not e[kind]:
                    del e[kind]
        if e:
            n_tree += 1
        y = None
        if x.get("y", "").isdigit():
            y = int(x["y"])
        if i in began:
            e["c"] = began[i]
            y = y or year_of(began[i])
        if y is None and x.get("y"):
            y = year_of(x["y"])
        if y:
            e["y"] = y; n_dated += 1
        if iso.get(i):
            e["o"] = sorted(iso[i]); n_place += 1
        mine = {x["q"]} if x.get("q") else set()
        near = mine | {extra.get(genres[j]["slug"], {}).get("q") for j in x.get("s", [])}
        years = []
        for name in keys.get(g["slug"], []):
            cand = items.get(name.lower(), {})
            tied = [a for a, gs in cand.items() if gs & near]
            pick = tied[0] if len(tied) == 1 else (next(iter(cand)) if len(cand) == 1 and not tied else None)
            if pick and not (y and start[pick] < y - 40):  # long before the genre began: most likely someone else of that name
                years.append([name, start[pick]])
        if len(years) >= 3:  # enough to put the artist list in the order they started
            e["h"] = years; n_years += 1
        if e:
            out[g["slug"]] = e
    js = json.dumps(out, ensure_ascii=False, separators=(",", ":"))
    (ROOT / "data/history.js").write_text(f"window.EN_HISTORY={js};\n", encoding="utf-8")
    m = json.dumps(world_map(), separators=(",", ":"))
    (ROOT / "data/worldmap.js").write_text(f"window.EN_WORLDMAP={m};\n", encoding="utf-8")
    print(f"{n_tree} genres in a family tree, {n_dated} dated, {n_place} placed, {n_years} with dated key artists; history {len(js) // 1024} KB, map {len(m) // 1024} KB")


main()
