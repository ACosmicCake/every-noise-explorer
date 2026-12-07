"""Build the Animals realm from work/realms/animals/ (see fetch_animals.py) into data/realms/animals/:

    nodes.js       the tree of life: Animals > class > order > family > species, laid out as nested circles
    items/<n>.js   up to 3 recordings per species, a few hundred species per file, loaded when a species is opened

    python scripts/realms/build_animals.py

Hand fixes live in scripts/realms/hand_picked.json under "animals" (see the "_" note there). The license list is
data/realms/licenses.js. Runs on whatever the fetch has so far, so it can be re-run while the fetch carries on.
"""
import json, math, os, random, re, sys
from collections import Counter, defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
RAW = os.path.join(ROOT, "work", "realms", "animals")
# xeno-canto's GBIF datasets, name -> key (the same list as fetch_animals.py's XC_SETS)
XC_KEY = {v: k for k, v in re.findall(r'"([0-9a-f-]{36})": "([^"]+)"', open(os.path.join(ROOT, "scripts", "realms", "fetch_animals.py"), encoding="utf-8").read().split("XC_SETS = {", 1)[1].split("}", 1)[0])}
OUT = os.path.join(ROOT, "data", "realms", "animals")
PER_SPECIES = 3
CHUNK = 350  # species per items file
LEAF = 5.0   # radius of a species dot, in map units


def read_js_json(path):
    s = open(path, encoding="utf-8").read()
    return json.loads(s[s.index("=") + 1:].strip().rstrip(";"))


PLAY = read_js_json(os.path.join(ROOT, "data", "realms", "licenses.js"))["play"]
def allowed(code): return bool(code) and PLAY.get(code.split("@")[0]) is True


def jsonl(name):
    p = os.path.join(RAW, name)
    if not os.path.exists(p): return []
    out = []
    with open(p, encoding="utf-8") as f:
        for line in f:
            try: out.append(json.loads(line))
            except Exception: pass  # a line cut short by a stopped fetch
    return out


HAND = {}
hp = os.path.join(ROOT, "scripts", "realms", "hand_picked.json")
if os.path.exists(hp): HAND = json.load(open(hp, encoding="utf-8")).get("animals", {})
DROP = set(HAND.get("drop", []))           # play ids never to use, e.g. "xc:123456" (wrong species, noise, voices)
NAMES = {str(k): v for k, v in HAND.get("names", {}).items()}  # GBIF key -> English name
SCI = HAND.get("sci", {})                  # scientific name as a source misspelt it -> the right one

ANIMAL_PHYLA = {"Chordata", "Arthropoda", "Mollusca", "Cnidaria", "Ctenophora", "Annelida", "Echinodermata", "Nematoda"}
CLASSES = {  # GBIF class -> how the map names it, and its colour
    "Aves": ("Birds", "#3f8f5a"), "Insecta": ("Insects", "#c2862b"), "Amphibia": ("Amphibians", "#2f8f9a"),
    "Mammalia": ("Mammals", "#b0563a"), "Squamata": ("Lizards and snakes", "#7a8f2f"), "Testudines": ("Turtles", "#5f7f4a"),
    "Crocodylia": ("Crocodiles", "#4f6f3a"), "Actinopterygii": ("Ray-finned fish", "#2f6fb5"), "Arachnida": ("Spiders and kin", "#8a5a9a"),
    "Malacostraca": ("Crabs, shrimp and kin", "#c2582b"), "Elasmobranchii": ("Sharks and rays", "#3b4bb0"), "Gastropoda": ("Snails and slugs", "#9a7a5a"),
    "Bivalvia": ("Clams and mussels", "#8a7f6a"), "Cephalopoda": ("Octopuses and squid", "#a24f7a"), "Chilopoda": ("Centipedes", "#8a6a2a"),
    "Diplopoda": ("Millipedes", "#7a6a3a"), "Sarcopterygii": ("Lobe-finned fish", "#2f5f8a"), "Scyphozoa": ("Jellyfish", "#5a7fa2"),
    "Hydrozoa": ("Hydroids", "#5a8fa2"), "Collembola": ("Springtails", "#8a7a4a"), "Branchiopoda": ("Fairy shrimp and kin", "#b0704a"),
    "Polyplacophora": ("Chitons", "#8a6f5a"), "Tentaculata": ("Comb jellies", "#6a8fb0"), "Holocephali": ("Chimaeras", "#3b5bb0"),
}
TYPE_WORDS = ["song", "call", "alarm call", "flight call", "drumming", "duet", "begging call", "contact call", "subsong", "echolocation", "social call", "display", "wing", "advertisement call"]


def tidy_type(t):
    t = re.sub(r'"[^"]*"|\([^)]*\)', "", (t or "").lower()).strip()
    parts = [p.strip(" ,;") for p in re.split(r"[,;]", t) if p.strip(" ,;")]
    for w in TYPE_WORDS:
        if any(p == w for p in parts): return w
    return parts[0] if parts and len(parts[0]) <= 24 else ""


def xc_file(f):  # xeno-canto keeps an mp3 beside every WAV or FLAC upload; it streams far lighter
    return re.sub(r"\.(wav|flac|aiff?|m4a|ogg)$", ".mp3", f, flags=re.I)


def pick_xc(rows):
    ok = [r for r in rows if r["g"] >= 4 and allowed(r["lic"]) and ("xc:%d" % r["xc"]) not in DROP and (r["s"] is None or 5 <= r["s"] <= 600)]
    def score(r):
        t = tidy_type(r["type"]); s = r["s"] or 30
        return (r["g"], t == "song", not r["bg"], 10 <= s <= 120, r["f"].lower().endswith(".mp3"), r["y"] or 0)
    ok.sort(key=score, reverse=True)
    out, types = [], set()
    for r in ok:  # different kinds of sound first: a song, a call...
        t = tidy_type(r["type"])
        if t in types: continue
        out.append(r); types.add(t)
        if len(out) == PER_SPECIES: return out
    for r in ok:
        if r not in out: out.append(r)
        if len(out) == PER_SPECIES: break
    return out


def pick_inat(rows):
    ok = [r for r in rows if allowed(r["lic"]) and r.get("sid") and ("inat:%d" % r["sid"]) not in DROP]
    ok.sort(key=lambda r: ("wav" not in r["fmt"] and not r["f"].split("?")[0].lower().endswith(".wav"), r["y"] or 0), reverse=True)
    out, by = [], set()
    for r in ok:  # different recordists first
        if r["by"] in by: continue
        out.append(r); by.add(r["by"])
        if len(out) == PER_SPECIES: return out
    for r in ok:
        if r not in out: out.append(r)
        if len(out) == PER_SPECIES: break
    return out


def cap(s): return s[:1].upper() + s[1:] if s else s


def main():
    names = {str(r["k"]): r["en"] for r in jsonl("names.jsonl") if r.get("en")}
    names.update(NAMES)
    species = {}  # GBIF species key -> {tax, en, items}
    def node_for(tax, en=""):
        k = str(tax["sp"])
        if k not in species: species[k] = {"tax": tax, "en": en, "items": []}
        elif en and not species[k]["en"]: species[k]["en"] = en
        return species[k]

    def ll(x):  # where the recording was made, to a tenth of a degree (about 10 km): the pin on the species' map
        return [round(x["lat"], 1), round(x["lon"], 1)] if isinstance(x.get("lat"), (int, float)) and isinstance(x.get("lon"), (int, float)) else None
    # xeno-canto first: graded, typed, and with the recordist's own English name
    xc_ds = {}  # species key -> the GBIF dataset of its xeno-canto recordings, when only lower-graded ones exist
    xc_en = {}  # species key -> xeno-canto's English name, for the "more like this" link even when none of its recordings is used
    for r in jsonl("xc.jsonl"):
        en_all = Counter(x["en"] for x in r["rows"] if x.get("en")).most_common(1)
        if en_all: xc_en[str(r["k"])] = en_all[0][0]
        elif r.get("n"): xc_ds[str(r["k"])] = XC_KEY.get(r["ds"], "")  # on xeno-canto, but no recording good enough to keep
        pick = pick_xc(r["rows"])
        if not pick: continue
        en = Counter(x["en"] for x in r["rows"] if x.get("en")).most_common(1)
        s = node_for(pick[0], en[0][0] if en else "")
        for x in pick:
            s["items"].append(["xc:%d" % x["xc"], None, x["by"], x["lic"], "https://xeno-canto.org/%d" % x["xc"], "recorded",
                               {"f": xc_file(x["f"]), "t": tidy_type(x["type"]), "cc": x["cc"] or None, "q": "EDCBA"[x["g"] - 1] if 1 <= x["g"] <= 5 else None, "ll": ll(x)}])  # q: xeno-canto's quality grade
    # iNaturalist for species xeno-canto has no grade A/B recording of
    for r in jsonl("inat.jsonl"):
        if str(r["k"]) in species and species[str(r["k"])]["items"]: continue
        if r["rows"] and r["rows"][0].get("phylum") not in ANIMAL_PHYLA: continue  # a sound filed under a plant, fungus or lichen is the place, not the thing
        pick = pick_inat(r["rows"])
        if not pick: continue
        s = node_for(pick[0])
        for x in pick:
            s["items"].append(["inat:%d" % x["sid"], None, x["by"], x["lic"], x["ref"] or "https://www.inaturalist.org/sounds/%d" % x["sid"], "recorded",
                               {"f": x["f"], "cc": x["cc"] or None, "ll": ll(x)}])
    # NOAA's whales, seals and fish: public domain, some sped up or slowed down
    noaa = json.load(open(os.path.join(RAW, "noaa.json"), encoding="utf-8")) if os.path.exists(os.path.join(RAW, "noaa.json")) else []
    for o in noaa:
        t = o.get("tax")
        if not t or not t.get("sp") or ("url:" + o["file"]) in DROP: continue
        s = node_for(t)
        name = re.sub(r"\s+\d+$", "", o["name"].replace("�", "’")).strip()
        if not s["en"]: s["en"] = name
        sp = re.search(r"played at ([\d.]+)x normal speed", o["note"], re.I)
        why = ""
        if sp:
            f = float(sp.group(1))
            why = (f"Sped up {sp.group(1)} times: it is too low for people to hear." if f > 1 else f"Slowed down to {sp.group(1)} times its speed: it is too high for people to hear.")
        s["items"].append(["url:" + o["file"], None, "NOAA Fisheries", "pd", "https://www.fisheries.noaa.gov/national/science-data/" + o["page"],
                           "converted" if sp else "recorded", {"why": why} if why else {}])

    # Spotify: tracks from hand-picked albums by recordists (fetch_spotify_nature.py), each put under the species its credits
    # or title name ("Dr. Roger Payne, Humpback Whale"; "Southern Right Whale"), or the one the album is about ("Songs of the
    # Humpback Whale"). Only species already here; Spotify's 30-second preview plays, and the row links to the track.
    spot = json.load(open(os.path.join(RAW, "spotify.json"), encoding="utf-8")) if os.path.exists(os.path.join(RAW, "spotify.json")) else {}
    # the names these recordists use, for the species' English names here (Payne's right whales are the southern ones he
    # recorded off Patagonia; Watson's "Mozambique Nightjar" is the square-tailed nightjar)
    SP_ALIAS = {"right whale": "southern right whale", "right whales": "southern right whale", "capercallie": "western capercaillie",
                "hippopotomi": "common hippopotamus", "knot": "red knot", "starling": "common starling", "lemon rumped tinkerbird": "yellow rumped tinkerbird",
                "corncake": "corn crake", "mozambique nightjar": "square tailed nightjar", "kittiwakes": "black legged kittiwake",
                "woodpigeon": "common wood pigeon", "deathwatch beetles": "death watch beetle"}
    def fold(t):
        t = " " + re.sub(r"[^a-z0-9]+", " ", (t or "").lower()).strip() + " "
        for k, v in SP_ALIAS.items():
            if " southern right" not in t: t = t.replace(" %s " % k, " %s " % v)
        return t
    by_en = {}
    for k, sp in species.items():
        en = sp["en"] or names.get(k, "")
        if sp["items"] and en and len(en) > 4: by_en.setdefault(fold(en).strip(), k)
    def find(text):
        t = fold(text); best = None
        for en, k in by_en.items():
            for form in (en, en + "s", en + "es"):
                if " " + form + " " in t and (not best or len(en) > len(best[0])): best = (en, k)
        return best[1] if best else None
    n_spot = 0
    for aid, a in spot.items():
        whole = find(a["name"])
        for t in a["tracks"]:
            if not t["preview"]: continue
            k = find(" / ".join(t["artists"][1:]) + " / " + t["title"]) or whole
            if not k: continue
            by = t["artists"][0] if t["artists"] else a["by"]
            species[k]["items"].append(["sp:" + t["id"], t["title"], by, "preview", "https://open.spotify.com/track/" + t["id"], "recorded",
                                        {"p": t["preview"], "album": a["name"], "d": round(t["ms"] / 1000) if t.get("ms") else None}])
            n_spot += 1
    print("Spotify tracks placed:", n_spot)

    # the tree: class > order > family > species
    tree = defaultdict(lambda: defaultdict(lambda: defaultdict(list)))
    for k, s in species.items():
        if not s["items"]: continue
        t = s["tax"]
        cname = t.get("class") or ("Actinopterygii" if t.get("phylum") == "Chordata" else None)  # GBIF's backbone now leaves ray-finned fish without a class
        order = (t["order"], t.get("ok")) if t.get("order") else (cname, t.get("ck"))  # and lizards, snakes, turtles and crocodiles are classes with no order
        if not (cname and t.get("family")): continue
        tree[cname][order][(t["family"], t.get("fk"))].append(k)

    def sp_name(k):
        s = species[k]; sci = SCI.get(s["tax"]["species"], s["tax"]["species"]) or ""
        en = s["en"] or names.get(k, "")
        return (cap(en) if en else sci), (sci if en else "")
    def grp_name(sci, key):
        en = names.get(str(key), "") if key else ""
        if en and en.casefold() != sci.casefold(): return cap(en), sci
        return sci, ""

    # layout: species on a sunflower spiral in their family's circle; families, orders and classes packed in circles
    def sunflower(n):
        gold = math.pi * (3 - math.sqrt(5)); pts = []
        for i in range(n):
            r = LEAF * 2.3 * math.sqrt(i + .5); a = i * gold
            pts.append((r * math.cos(a), r * math.sin(a)))
        R = max(math.hypot(x, y) for x, y in pts) + LEAF * 1.6 if pts else LEAF
        return pts, R
    def pack(radii, gap):
        # each circle, biggest first, at the first free spot on a spiral out from the middle
        order = sorted(range(len(radii)), key=lambda i: -radii[i]); placed = []; pos = [None] * len(radii)
        for i in order:
            r = radii[i]
            if not placed: pos[i] = (0.0, 0.0); placed.append((0.0, 0.0, r)); continue
            a, step = 0.0, max(1.0, r * .15)
            while True:
                d = step * a / (2 * math.pi) * 2.2
                x, y = d * math.cos(a), d * math.sin(a)
                if all((x - px) ** 2 + (y - py) ** 2 >= (r + pr + gap) ** 2 for px, py, pr in placed): break
                a += max(.02, min(.5, step / max(d, 1)))
            pos[i] = (x, y); placed.append((x, y, r))
        cx = sum(p[0] for p in pos) / len(pos); cy = sum(p[1] for p in pos) / len(pos)
        pos = [(x - cx, y - cy) for x, y in pos]
        R = max(math.hypot(x, y) + r for (x, y), r in zip(pos, radii))
        return pos, R

    nodes, chunks = [], defaultdict(dict)
    groups = []  # (class, [orders...]) with layouts, built inside out
    def hsl(h, s, l):
        import colorsys
        r, g, b = colorsys.hls_to_rgb(h % 1, l, s); return "#%02x%02x%02x" % (round(r * 255), round(g * 255), round(b * 255))
    def hue(c):
        c = c.lstrip("#"); import colorsys
        h, l, s = colorsys.rgb_to_hls(*(int(c[i:i + 2], 16) / 255 for i in (0, 2, 4))); return h, s, l

    cls_layouts = []
    for cname in sorted(tree, key=lambda c: -sum(len(v) for o in tree[c].values() for v in o.values())):
        orders = tree[cname]; ord_layouts = []
        for okey in sorted(orders, key=lambda o: -sum(len(v) for v in orders[o].values())):
            fams = orders[okey]; fam_layouts = []
            for fkey in sorted(fams, key=lambda f: -len(fams[f])):
                sp = sorted(fams[fkey], key=lambda k: sp_name(k)[1] or sp_name(k)[0])
                pts, R = sunflower(len(sp)); fam_layouts.append((fkey, sp, pts, R))
            pos, R = pack([f[3] for f in fam_layouts], LEAF * 2)
            ord_layouts.append((okey, fam_layouts, pos, R))
        pos, R = pack([o[3] for o in ord_layouts], LEAF * 5)
        cls_layouts.append((cname, ord_layouts, pos, R))
    cpos, RR = pack([c[3] for c in cls_layouts], LEAF * 14)

    scale = 1000 / (2 * RR)  # the whole tree fits a 1000-unit square
    q = lambda v: round(v * scale + 500, 1)
    nodes.append(["a", "Animals", "", 500, 500, "#3f8f5a", 0, -1, "", "", round(RR * scale, 1)])
    chunk_i, in_chunk, total_items, total_species = 0, 0, 0, 0
    for (cname, ord_layouts, opos, cR), (cx_, cy_) in zip(cls_layouts, cpos):
        label, col = CLASSES.get(cname, (cname, "#8a7f99"))
        cid = "c" + re.sub(r"\W", "", cname.lower())
        nodes.append([cid, label, "a", q(cx_), q(cy_), col, 0, -1, "", cname if label != cname else "", round(cR * scale, 1)])
        h, s, l = hue(col)
        for oi, ((okey, fam_layouts, fpos, oR), (ox, oy)) in enumerate(zip(ord_layouts, opos)):
            (oname, ok) = okey; olabel, oalt = grp_name(oname, ok)
            ocol = hsl(h + ((oi % 7) - 3) * .025, s, min(.62, max(.32, l + ((oi % 3) - 1) * .06)))
            oid = "o%s" % (ok or re.sub(r"\W", "", oname.lower()))
            OX, OY = cx_ + ox, cy_ + oy
            nodes.append([oid, olabel, cid, q(OX), q(OY), ocol, 0, -1, "", oalt, round(oR * scale, 1)])
            for (fkey, sp, pts, fR), (fx, fy) in zip(fam_layouts, fpos):
                (fname, fk) = fkey; flabel, falt = grp_name(fname, fk)
                fid = "f%s" % (fk or re.sub(r"\W", "", fname.lower()))
                FX, FY = OX + fx, OY + fy
                nodes.append([fid, flabel, oid, q(FX), q(FY), ocol, 0, -1, "", falt, round(fR * scale, 1)])
                for k, (px, py) in zip(sp, pts):
                    name, alt = sp_name(k); items = species[k]["items"]
                    if in_chunk >= CHUNK: chunk_i += 1; in_chunk = 0
                    sid = "s" + k
                    for it in items:
                        if it[1] is None: it[1] = name + (": " + it[6]["t"] if it[6].get("t") else "")
                    rows = []
                    for it in items:
                        x = {kk: v for kk, v in it[6].items() if v not in (None, "") and kk != "t"}
                        rows.append(it[:6] + [x])
                    # xeno-canto's name for the species, on the first item, when the page can't take it from the node: the species
                    # is on xeno-canto but none of these is from there, or xeno-canto calls it something else
                    xq = xc_en.get(k)
                    if xq and (not any(r[0].startswith("xc:") for r in rows) or xq != name): rows[0][6]["xq"] = xq
                    elif not xq and xc_ds.get(k): rows[0][6]["xg"] = xc_ds[k]
                    chunks[chunk_i][sid] = rows; in_chunk += 1
                    nodes.append([sid, name, fid, q(FX + px), q(FY + py), "", len(rows), chunk_i, "", alt])  # "": its family's colour
                    total_items += len(rows); total_species += 1

    os.makedirs(os.path.join(OUT, "items"), exist_ok=True)
    for f in os.listdir(os.path.join(OUT, "items")): os.remove(os.path.join(OUT, "items", f))
    js = lambda v: json.dumps(v, ensure_ascii=False, separators=(",", ":"))
    with open(os.path.join(OUT, "nodes.js"), "w", encoding="utf-8", newline="\n") as f:
        f.write("// Animals: built by scripts/realms/build_animals.py. node: [id, name, parent, x, y, colour, items, chunk, note, scientific name, circle radius]\n")
        f.write('(window.EN_REALM_DATA = window.EN_REALM_DATA || {})["animals"] = {"title":"Animals","pack":%s,"nodes":[\n' % js({"leaf": round(LEAF * scale, 2)}))
        f.write(",\n".join(js(n) for n in nodes)); f.write("\n]};\n")
    for i, rows in chunks.items():
        with open(os.path.join(OUT, "items", "%d.js" % i), "w", encoding="utf-8", newline="\n") as f:
            f.write("// item: [play, title, by, license, credit url, kind, extra]\n")
            f.write('(window.EN_REALM_ITEMS = window.EN_REALM_ITEMS || {})["animals/%d"] = {\n' % i)
            f.write(",\n".join(js(k) + ":" + js(v) for k, v in rows.items())); f.write("\n};\n")
    by_class = Counter(); fams = set()
    for n in nodes:
        if n[0].startswith("s"): by_class[n[2]] += 0
    size = sum(os.path.getsize(os.path.join(OUT, "items", f)) for f in os.listdir(os.path.join(OUT, "items")))
    counts = defaultdict(int)
    parent = {n[0]: n[2] for n in nodes}
    for n in nodes:
        if n[0].startswith("s"): counts[parent[parent[parent[n[0]]]]] += 1
    print("species", total_species, "items", total_items, "families", sum(1 for n in nodes if n[0].startswith("f")), "chunks", len(chunks))
    print("by class:", ", ".join(f"{c}: {v}" for c, v in sorted(counts.items(), key=lambda x: -x[1])))
    print("nodes.js", os.path.getsize(os.path.join(OUT, "nodes.js")), "bytes; items", size, "bytes")


if __name__ == "__main__":
    main()
