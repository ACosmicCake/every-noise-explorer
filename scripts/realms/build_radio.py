"""Build the Radio realm (data/realms/places/) from work/realms/radio/ (fetch_radio.py):

    python scripts/realms/build_radio.py

A world map of live radio stations from every country Radio Browser lists. Each dot is a station, where Radio Browser
places it; a station without a place of its own sits round the middle of its country's other stations. Stations are
grouped by what they play (news and talk, sport, religious, classical, jazz, rock, pop...), from their own tags, and each
carries filter tokens (kind, continent, country, language, genre tags) for the realm's filter panel.

What is kept: stations that answered Radio Browser's last check, stream over https (the page is https, so a plain http
stream would be blocked) and not as HLS (which <audio> can't play everywhere); most listened first, more for countries
with more stations. The streams play live from the stations themselves; nothing is copied.
"""
import hashlib, importlib.util, json, math, os, re
from collections import Counter, defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
RAW = os.path.join(ROOT, "work", "realms", "radio")
OUT = os.path.join(ROOT, "data", "realms", "places")
W, H = 1000, 500
CHUNK = 80

_sp = importlib.util.spec_from_file_location("build_earth", os.path.join(os.path.dirname(os.path.abspath(__file__)), "build_earth.py"))
earth = importlib.util.module_from_spec(_sp); _sp.loader.exec_module(earth)

# what a station plays, from its tags: the first group that matches, in this order
KINDS = [
    ("Sport", "#6fc06a", r"\bsports?\b|football|soccer|deportes|cricket|baseball|basketball"),
    ("News and talk", "#e0a43f", r"\bnews\b|talk|information|noticias|nachrichten|actualit|politic|public radio|npr|bbc|culture|kultur|educat|podcast|community|university|college|campus|student"),
    ("Religious", "#c9a0e0", r"christian|gospel|catholic|church|islam|quran|koran|bible|worship|religi|prayer|sermon|evangel|hindu|bhajan|buddh|sikh|gurbani|jewish|torah"),
    ("Classical", "#d8c08a", r"classical|klassik|cl[aá]sica|baroque|opera|symphon|orchestr|chamber music"),
    ("Jazz and blues", "#5fa3e0", r"\bjazz|blues|swing|bossa|lounge|smooth"),
    ("Rock and metal", "#e05a4a", r"\brock|metal|punk|grunge|alternative|indie|hard rock"),
    ("Electronic and dance", "#4ad0d0", r"electronic|dance|techno|house|trance|edm|drum and bass|dnb|ambient|chill|dubstep|electro"),
    ("Hip hop and R&B", "#e07ab8", r"hip ?hop|rap\b|r ?& ?b|rnb|urban|soul|funk|reggae|dancehall|afrobeat"),
    ("Latin", "#f0884a", r"latin|salsa|bachata|reggaeton|cumbia|merengue|tango|ranchera|banda|regional mexicano|tropical|vallenato"),
    ("Country and folk", "#b08a5a", r"country|folk|traditional|tradicional|volksmusik|bluegrass|celtic|world music|ethnic|folklore|schlager|chanson|sertanejo|forr[oó]|bollywood|k-?pop|j-?pop|arab|turkish|greek|persian"),
    ("Oldies", "#a0a0d0", r"oldies|\b[5-9]0s\b|retro|classic hits|nostalgi|golden|evergreen"),
    ("Pop and hits", "#f0d050", r"\bpop|hits|top ?40|chart|adult contemporary|\bac\b|mainstream|music|m[uú]sica|musik|variety|entertainment"),
]
OTHER = ("General or untagged", "#8a9aa8")  # no tag says what it plays: mostly a place or a language
GENRES = ["news", "talk", "sport", "religious", "classical", "jazz", "blues", "rock", "metal", "electronic", "dance", "hip hop", "reggae", "latin", "country",
          "folk", "traditional", "oldies", "pop", "hits", "community", "university", "public radio", "local", "ambient", "chill", "world music", "soul", "funk",
          "gospel", "christian", "kids", "comedy", "culture"]
ALIAS = {"russian federation": "russia", "united kingdom of great britain and northern ireland": "united kingdom", "republic of korea": "south korea",
         "democratic peoples republic of korea": "north korea", "iran islamic republic of": "iran", "viet nam": "vietnam", "czech republic": "czechia",
         "netherlands": "netherlands", "bolivia plurinational state of": "bolivia", "venezuela bolivarian republic of": "venezuela", "syrian arab republic": "syria",
         "lao peoples democratic republic": "laos", "republic of moldova": "moldova", "united republic of tanzania": "tanzania", "taiwan province of china": "taiwan",
         "democratic republic of the congo": "dem rep congo", "bosnia and herzegovina": "bosnia and herz", "dominican republic": "dominican rep",
         "north macedonia": "macedonia", "cote divoire": "côte divoire", "state of palestine": "palestine", "eswatini": "eswatini"}
SHORT = {"The United States Of America": "United States", "The United Kingdom Of Great Britain And Northern Ireland": "United Kingdom", "The Russian Federation": "Russia",
         "Republic Of Korea": "South Korea", "Iran (Islamic Republic Of)": "Iran", "Viet Nam": "Vietnam", "Taiwan, Province Of China": "Taiwan",
         "Bolivia (Plurinational State Of)": "Bolivia", "Venezuela (Bolivarian Republic Of)": "Venezuela", "Syrian Arab Republic": "Syria",
         "Lao People's Democratic Republic": "Laos", "The Republic Of Moldova": "Moldova", "United Republic Of Tanzania": "Tanzania",
         "The Democratic Republic Of The Congo": "DR Congo", "The Netherlands": "Netherlands", "The Philippines": "Philippines",
         "The United Arab Emirates": "United Arab Emirates", "The Dominican Republic": "Dominican Republic", "The Czech Republic": "Czech Republic"}


def norm(s): return re.sub(r"\s+", " ", re.sub(r"[^a-zà-ÿ ]", "", (s or "").lower().replace("&", "and").replace("-", " "))).strip().removeprefix("the ")
def nice_country(name): return SHORT.get(name) or re.sub(r"^The ", "", name or "").replace(" Of ", " of ").replace(" And ", " and ").replace(" The ", " the ")
def xy(lat, lon): return round((lon + 180) / 360 * W, 2), round((85 - max(-60, min(85, lat))) / 145 * H, 2)


def tidy_name(s):
    s = re.sub(r"\s+", " ", (s or "").replace("_", " ")).strip(" -|•*")
    return s[:70]


def main():
    stations = json.load(open(os.path.join(RAW, "stations.json"), encoding="utf-8"))
    counts = {c["iso_3166_1"]: c["stationcount"] for c in json.load(open(os.path.join(RAW, "countries.json"), encoding="utf-8"))}
    world = earth.Countries()
    by_norm = {norm(n): (n, rings) for n, rings, _ in world.shapes}
    why = Counter()

    def anchor_of(cc, rows, rb_name):  # the middle of the country's stations that have a place, else of its outline
        pts = [(float(s["geo_lat"]), float(s["geo_long"])) for s in rows if s.get("geo_lat") not in (None, 0, 0.0) and s.get("geo_long") not in (None, 0, 0.0)]
        if pts:
            lats = sorted(p[0] for p in pts); lons = sorted(p[1] for p in pts)
            return lats[len(lats) // 2], lons[len(lons) // 2]
        k = norm(rb_name); k = ALIAS.get(k, k)
        hit = by_norm.get(k)
        if hit:
            ring = max(hit[1], key=len); return sum(p[1] for p in ring) / len(ring), sum(p[0] for p in ring) / len(ring)
        return None

    kept = []
    for cc, rows in stations.items():
        want = max(3, min(30, round(2.2 * math.log2(counts.get(cc, 1) + 1))))
        good, names = [], set()
        for s in rows:
            u = (s.get("url_resolved") or "").strip()
            if s.get("lastcheckok") != 1: why["failed its last check"] += 1; continue
            if not u.startswith("https://"): why["not https"] += 1; continue
            if s.get("hls") or ".m3u8" in u.lower(): why["HLS stream"] += 1; continue
            if s.get("ssl_error"): why["certificate error"] += 1; continue
            name = tidy_name(s.get("name"))
            if len(name) < 2 or re.match(r"https?://|www\.", name, re.I) or re.search(r"\btest\b", name, re.I): why["no real name"] += 1; continue
            key = re.sub(r"\W", "", name.lower())
            if key in names: why["same name twice"] += 1; continue
            names.add(key); good.append((s, name))
            if len(good) >= want: break
        if not good: continue
        rb_name = good[0][0].get("country") or cc
        anc = anchor_of(cc, rows, rb_name)
        for i, (s, name) in enumerate(good):
            lat, lon = s.get("geo_lat"), s.get("geo_long")
            own = lat not in (None, 0, 0.0) and lon not in (None, 0, 0.0)
            kept.append({"s": s, "name": name, "cc": cc, "rb_country": rb_name, "ll": (float(lat), float(lon)) if own else None, "anchor": anc, "own": own})

    # where each sits: its own place, else round its country's middle (a small spiral so they don't hide each other)
    spiral = Counter()
    for k in kept:
        if k["ll"]: continue
        if not k["anchor"]: continue
        n = spiral[k["cc"]]; spiral[k["cc"]] += 1
        a = n * 2.4; r = .35 * math.sqrt(n + 1)
        k["ll"] = (k["anchor"][0] + r * math.sin(a), k["anchor"][1] + r * math.cos(a))
    seen_at = Counter()
    for k in kept:  # stations Radio Browser puts at the very same point: nudged apart
        if not k["ll"]: continue
        key = (round(k["ll"][0], 2), round(k["ll"][1], 2)); n = seen_at[key]; seen_at[key] += 1
        if n: a = n * 2.4; k["ll"] = (k["ll"][0] + .12 * math.sqrt(n) * math.sin(a), k["ll"][1] + .12 * math.sqrt(n) * math.cos(a))

    nodes = [["e", "Radio", "", W / 2, 0, "#2f6fb5", 0, -1, "", "", 0]]
    chunks, state = defaultdict(dict), {"ci": 0, "inc": 0, "total": 0}
    def put(nid, rows):
        if state["inc"] >= CHUNK: state["ci"] += 1; state["inc"] = 0
        chunks[state["ci"]][nid] = rows; state["inc"] += 1; state["total"] += len(rows)
        return state["ci"]
    fams = defaultdict(list); unplaced = defaultdict(list); countries = Counter()
    for k in kept:
        s = k["s"]; tags = (s.get("tags") or "").lower()
        fam, colour = next(((n, c) for n, c, pat in KINDS if re.search(pat, tags + " " + k["name"].lower())), OTHER)
        country = (world.at(*k["anchor"]) if k["anchor"] else "") or ""
        shown_country = nice_country(k["rb_country"])
        state_ = tidy_name(s.get("state") or "")
        where = ", ".join(x for x in (state_ if state_.lower() != shown_country.lower() else "", shown_country) if x)
        langs = [x.strip() for x in re.split(r"[,;/]", s.get("language") or "") if x.strip()][:2]
        tag_list = [t.strip() for t in re.split(r"[,;]", tags) if t.strip()]
        f = ["country:" + shown_country] + ["lang:" + l[:1].upper() + l[1:] for l in langs]
        f += ["genre:" + g for g in GENRES if any(re.search(r"\b" + re.escape(g) + r"\b", t) for t in tag_list)]
        if k["ll"]:
            c = earth.continent(country, k["ll"][0], k["ll"][1])
            if c: f.append("cont:" + c)
        f.append("place:" + ("own" if k["own"] else "country"))
        note = " · ".join(x for x in (", ".join(tag_list[:6]), ", ".join(langs), ("%s %d kbps" % ((s.get("codec") or "").upper(), s["bitrate"]) if s.get("bitrate") else (s.get("codec") or "").upper()),
                                      "" if k["own"] else "placed in its country, not at its own address") if x)
        credit = (s.get("homepage") or "").strip()
        if not credit.startswith(("http://", "https://")): credit = "https://www.radio-browser.info/history/" + s["stationuuid"]
        row = ["radio:" + s["stationuuid"], k["name"], "", "embed", credit, "live", {"u": s["url_resolved"].strip(), "where": where, "note": note, "f": f}]
        weight = round(1 + math.log10((s.get("clickcount") or 0) + 1), 2)
        if k["ll"]:
            x, y = xy(*k["ll"])
            fams[fam].append(([("r" + s["stationuuid"].replace("-", "")[:12]), k["name"], "f" + re.sub(r"\W", "", fam.lower()), x, y, "", 1, 0, "", fam, weight, " ".join(t.replace(" ", "_") for t in f)], [row], colour))
            countries[shown_country] += 1
        else: unplaced[fam].append(row)
    order = [n for n, _, _ in KINDS] + [OTHER[0]]
    colours = dict([(n, c) for n, c, _ in KINDS] + [OTHER])
    report = []
    for fam in order:
        items = fams.get(fam, [])
        if not items: continue
        fid = "f" + re.sub(r"\W", "", fam.lower())
        items.sort(key=lambda t: (t[0][9], -t[0][10]))
        cx_ = sum(t[0][3] for t in items) / len(items); cy_ = sum(t[0][4] for t in items) / len(items)
        nodes.append([fid, fam, "e", round(cx_, 1), round(cy_, 1), colours[fam], 0, -1, "", "family", 0])
        for n, rows, _ in sorted(items, key=lambda t: t[1][0][6]["where"].rsplit(", ", 1)[-1]):  # one country after another in its list
            n[7] = put(n[0], rows); nodes.append(n)
        report.append("  %-22s %4d stations" % (fam, len(items)))
    if any(unplaced.values()):
        nodes.append(["unplaced", "Place not given", "e", 0, 0, "#7a8a99", 0, -1, "Stations whose country isn't on the map.", "", -1])
        for fam in order:
            rows = unplaced.get(fam)
            if rows:
                fid = "f" + re.sub(r"\W", "", fam.lower()) + "x"
                nodes.append([fid, fam, "unplaced", 0, 0, colours[fam], len(rows), put(fid, rows), "", "", -1, " ".join(sorted({t.replace(" ", "_") for r in rows for t in r[6]["f"]}))])

    os.makedirs(os.path.join(OUT, "items"), exist_ok=True)
    for fn in os.listdir(os.path.join(OUT, "items")): os.remove(os.path.join(OUT, "items", fn))
    js = lambda v: json.dumps(v, ensure_ascii=False, separators=(",", ":"))
    with open(os.path.join(OUT, "nodes.js"), "w", encoding="utf-8", newline="\n") as fh:
        fh.write("// Radio: built by scripts/realms/build_radio.py from Radio Browser. node: [id, name, parent, x, y, colour, items, chunk, note, kind of station, label weight (-1: off the map), filter tokens]\n")
        fh.write('(window.EN_REALM_DATA = window.EN_REALM_DATA || {})["places"] = {"title":"Radio","geo":%s,"nodes":[\n' % js({"w": W, "h": H, "bg": []}))
        fh.write(",\n".join(js(n) for n in nodes)); fh.write("\n]};\n")
    for i, rows in chunks.items():
        with open(os.path.join(OUT, "items", "%d.js" % i), "w", encoding="utf-8", newline="\n") as fh:
            fh.write("// item: [play, title, by, license, credit url, kind, extra]\n")
            fh.write('(window.EN_REALM_ITEMS = window.EN_REALM_ITEMS || {})["places/%d"] = {\n' % i)
            fh.write(",\n".join(js(k) + ":" + js(v) for k, v in rows.items())); fh.write("\n};\n")
    print("\n".join(report))
    print("radio: %d stations on the map in %d countries, %d without a place" % (sum(len(v) for v in fams.values()), len(countries), sum(len(v) for v in unplaced.values())))
    print("left out:", dict(why.most_common()))
    size = sum(os.path.getsize(os.path.join(OUT, "items", fn)) for fn in os.listdir(os.path.join(OUT, "items")))
    print("nodes.js", os.path.getsize(os.path.join(OUT, "nodes.js")), "bytes; items", size, "bytes in", len(chunks), "files")


if __name__ == "__main__":
    main()
