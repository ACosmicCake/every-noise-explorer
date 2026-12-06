"""Fetch the Earth realm's raw lists into work/realms/earth/ (build_earth.py turns them into data/realms/earth/):

    python scripts/realms/fetch_earth.py [phase ...]      phases: commons, noaa, ia, field, places, coords, freesound (all when none is named)

Each phenomenon (rain, thunder, glaciers, volcanoes...) is looked up by its words in three places:
  commons  Wikimedia Commons: audio files with the word in their title, plus the categories that hold such sounds
  noaa     NOAA Fisheries' environmental clips, recorded under water (public domain)
  ia       the Internet Archive: audio items with the word in their title and a Creative Commons or public-domain license
  field    the Internet Archive again, only radio aporee's sound map and the National Park Service's sound libraries
  places   radio aporee again, wide: every recording of the phenomenon its map has (in many languages' words), with the
           place and time each was made; up to PLACES_PER of them, spread over as many countries as there are
  coords   where on Earth each Commons file was made, when its page says (its coordinates)
  freesound  Freesound's API (the key in work/keys.json, sent in a header, never written anywhere): sounds with the word,
           CC0, CC BY or CC BY-NC only, geotagged ones first; each keeps its place, date, tags and description
Nothing is judged here beyond what a source says about itself; build_earth.py filters (fakes, music, speech, animals)
and labels each recording recorded or converted. Resumable: a phase skips what it already has.
User-Agent "site-check/1.0", about one request a second (Commons slower, widening the gap when it says too many).
"""
import json, os, re, sys, time, urllib.error, urllib.parse, urllib.request
from html import unescape

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, "work", "realms", "earth")
LOG = os.path.join(ROOT, "work", "review", "fetch_earth.log")
UA = "site-check/1.0"
COMMONS = "https://commons.wikimedia.org/w/api.php?format=json&formatversion=2&"
os.makedirs(OUT, exist_ok=True); os.makedirs(os.path.dirname(LOG), exist_ok=True)

# element -> phenomenon -> words to look for (title words), and Commons categories that hold only such sounds
EARTH = {
    "Water": {
        "Rain": {"words": ["rain", "rainfall", "raindrops", "downpour"], "cats": ["Sounds of rain"]},
        "Hail": {"words": ["hail", "hailstorm"], "not": r"all hail|hail to|hail,|holy|purdue|queen|mary|chief|columbia|smiling"},
        "Waterfalls": {"words": ["waterfall", "cascade"], "cats": ["Audio files of waterfalls"]},
        "Rivers and streams": {"words": ["stream", "creek", "brook", "river", "rapids"], "cats": ["Sounds of rivers and streams"]},
        "Ocean waves": {"words": ["ocean waves", "sea waves", "surf", "breaking waves", "waves"]},
        "Dripping water": {"words": ["dripping", "drips", "water drops"]},
    },
    "Air": {
        "Wind": {"words": ["wind", "gale", "gust"]},
        "Thunder": {"words": ["thunder", "thunderclap"], "cats": ["Audio files of thunder"]},
        "Thunderstorms": {"words": ["thunderstorm", "lightning storm"]},
        "Storms": {"words": ["storm", "windstorm", "rainstorm"]},
        "Tornadoes": {"words": ["tornado"]},
        "Hurricanes and typhoons": {"words": ["hurricane", "typhoon", "cyclone"], "not": r"vent|geyser"},
    },
    "Ice and snow": {
        "Glaciers": {"words": ["glacier"]},
        "Icebergs and calving": {"words": ["iceberg", "calving"]},
        "Singing ice": {"words": ["singing ice", "ice singing", "lake ice", "frozen lake", "ice sheet", "sea ice", "ice cracking"]},
        "Avalanches": {"words": ["avalanche"]},
        "Snowstorms": {"words": ["snowstorm", "blizzard", "snowfall"]},
    },
    "Fire and rock": {
        "Volcanoes": {"words": ["volcano", "volcanic", "eruption"]},
        "Lava": {"words": ["lava"], "not": r"cave|tube|lamp"},
        "Earthquakes": {"words": ["earthquake", "quake", "seismic", "tremor"]},
        "Geysers and hot springs": {"words": ["geyser", "hot spring", "mud pot", "mudpot", "fumarole"]},
        "Landslides and rockfalls": {"words": ["landslide", "rockfall", "rock fall"]},
        "Wildfires": {"words": ["wildfire", "forest fire", "bushfire"], "not": r"ambience|silent spring|after the fire|burnt"},
    },
    "Under water": {
        "The deep ocean": {"words": ["underwater", "hydrophone"], "cats": ["Bloop"]},
    },
    "Sky": {
        "Whistlers and natural radio": {"words": ["whistler", "whistlers", "VLF", "sferics", "natural radio", "dawn chorus radio", "chorus radio"], "radio": r"whistler|tweek|sferic"},
        "Aurora": {"words": ["aurora borealis", "aurora australis", "northern lights", "auroral"], "radio": r"chorus|risers|hooks|discrete tone"},
    },
}
NOAA_PAGE = "https://www.fisheries.noaa.gov/national/science-data/sounds-ocean-environmental-and-anthropogenic"
NOAA_KEEP = {"Ice Calving": "Icebergs and calving", "Ice Singing": "Singing ice", "Earthquake": "Earthquakes", "Quiet Ocean": "The deep ocean",
             "Rain": "Rain", "Thunderstorm": "Thunderstorms"}  # the rest of that page is ships, sonar and pile driving


def log(*a):
    line = time.strftime("%Y-%m-%d %H:%M:%S ") + " ".join(str(x) for x in a)
    print(line, flush=True)
    with open(LOG, "a", encoding="utf-8") as f: f.write(line + "\n")


_last = [0.0]
pace = {"gap": 1.0, "ok": 0}  # seconds between requests: up on a 429, slowly back down while answers come
def get(url, as_json=True, tries=8, headers=None):
    wait = 5
    for n in range(tries):
        gap = time.time() - _last[0]
        if gap < pace["gap"]: time.sleep(pace["gap"] - gap)
        _last[0] = time.time()
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA, **(headers or {})}), timeout=120) as r: body = r.read()
            pace["ok"] += 1
            if pace["ok"] % 20 == 0: pace["gap"] = max(1.0, pace["gap"] * .9)
            return json.loads(body) if as_json else body.decode("utf-8", "replace")
        except urllib.error.HTTPError as e:
            if e.code in (400, 404, 410): return None
            if e.code == 429:
                pace["gap"] = min(30.0, pace["gap"] * 1.5); pace["ok"] = 0
                try: wait = max(wait, int(e.headers.get("Retry-After") or 0))
                except ValueError: pass
            log("HTTP", e.code, url[:140], "- waiting", wait, "s; gap now %.1f s" % pace["gap"])
        except Exception as e:
            log("error", type(e).__name__, str(e)[:100], url[:140], "- waiting", wait, "s")
        time.sleep(wait); wait = min(wait * 2, 300)
    raise RuntimeError("gave up on " + url)


def path(name): return os.path.join(OUT, name)
def have(name): return os.path.exists(path(name))
def save(name, data): json.dump(data, open(path(name), "w", encoding="utf-8", newline=""), ensure_ascii=False)
def load(name, default=None): return json.load(open(path(name), encoding="utf-8")) if have(name) else default
def commons(**p): return get(COMMONS + urllib.parse.urlencode(p))
def strip(html): return re.sub(r"\s+", " ", unescape(re.sub(r"<[^>]+>", " ", html or ""))).strip()
def phenomena(): return [(el, name, spec) for el, d in EARTH.items() for name, spec in d.items()]

INFO = dict(prop="imageinfo", iiprop="extmetadata|mime|size", iiextmetadatafilter="Artist|LicenseShortName|Restrictions|ImageDescription")
def rows_of(d):
    out = []
    for p in (d or {}).get("query", {}).get("pages", []):
        ii = (p.get("imageinfo") or [{}])[0]; m = ii.get("extmetadata", {})
        if not ii or not re.match(r"(audio/|video/|application/ogg)", ii.get("mime", "")): continue
        out.append({"t": p["title"], "mime": ii.get("mime", ""), "dur": round(ii.get("duration") or 0, 1), "size": ii.get("size", 0),
                    "lic": (m.get("LicenseShortName") or {}).get("value", ""), "by": strip((m.get("Artist") or {}).get("value", "")),
                    "restrict": (m.get("Restrictions") or {}).get("value", ""), "desc": strip((m.get("ImageDescription") or {}).get("value", ""))[:400]})
    return out


# ---------- Commons: title search per word, and the categories
def phase_commons():
    got = load("commons.json", {})
    for el, name, spec in phenomena():
        if name in got: continue
        files, seen = [], set()
        for w in spec["words"]:
            for mime in ("audio", "video"):  # a video's sound plays in the page too; build_earth.py keeps only ones about the sound
                d = commons(action="query", generator="search", gsrnamespace=6, gsrlimit=50, gsrsearch='intitle:"%s" filemime:%s' % (w, mime), **INFO)
                for r in rows_of(d):
                    if r["t"] not in seen: seen.add(r["t"]); r["via"] = "search:" + w; files.append(r)
        for c in spec.get("cats", []):
            queue, done = ["Category:" + c], set()
            while queue:  # the category and one level of subcategories (by country and so on)
                cat = queue.pop(0); done.add(cat)
                d = commons(action="query", generator="categorymembers", gcmtitle=cat, gcmtype="file", gcmlimit=200, **INFO)
                for r in rows_of(d):
                    if r["t"] not in seen: seen.add(r["t"]); r["via"] = "cat:" + cat[9:]; files.append(r)
                if cat == "Category:" + c:
                    s = commons(action="query", list="categorymembers", cmtitle=cat, cmtype="subcat", cmlimit=50)
                    queue += [m["title"] for m in (s or {}).get("query", {}).get("categorymembers", []) if m["title"] not in done]
        got[name] = files; save("commons.json", got)
        log("commons:", name, len(files), "files")


# ---------- NOAA Fisheries: environmental sounds recorded under water
def phase_noaa():
    if have("noaa.json"): return log("noaa: have it")
    s = get(NOAA_PAGE, as_json=False) or ""
    out = []
    for m in re.finditer(r'https://www\.fisheries\.noaa\.gov/s3/[^"]+\.mp3', s):
        heads = [strip(h) for h in re.findall(r"<h[2-4][^>]*>(.*?)</h[2-4]>", s[max(0, m.start() - 1500):m.start()], re.S)]
        title = heads[-1] if heads else ""
        if title in NOAA_KEEP and not any(o["file"] == m.group(0) for o in out):
            out.append({"title": title, "phenomenon": NOAA_KEEP[title], "file": m.group(0), "page": NOAA_PAGE})
    save("noaa.json", out); log("noaa:", len(out), "clips")


# ---------- Internet Archive: audio items with the word in their title and a CC or public-domain license
def phase_ia():
    got = load("ia.json", {})
    for el, name, spec in phenomena():
        if name in got: continue
        q = " OR ".join('title:("%s")' % w for w in spec["words"])
        d = get("https://archive.org/advancedsearch.php?" + urllib.parse.urlencode(
            {"q": "(%s) AND mediatype:audio AND licenseurl:*" % q, "fl[]": ["identifier", "title", "creator", "licenseurl", "description", "subject"],
             "sort[]": "downloads desc", "rows": 40, "output": "json"}, doseq=True))
        items = []
        for doc in (d or {}).get("response", {}).get("docs", []):
            lic = doc.get("licenseurl") or ""
            if not re.search(r"creativecommons\.org|publicdomain", lic): continue
            items.append({k: doc.get(k) for k in ("identifier", "title", "creator", "licenseurl", "subject")} | {"description": strip(str(doc.get("description") or ""))[:400]})
        got[name] = items; save("ia.json", got)
        log("ia:", name, len(items), "items")
    ia_files(got)


# ---------- the Internet Archive again, only field recordings: radio aporee's sound map and the National Park Service.
# The search above sorts by downloads, so music crowds these out.
def phase_field():
    got = load("ia.json", {}); done = set(load("ia_field_done.json", []))
    for el, name, spec in phenomena():
        if name in done: continue
        q = " OR ".join('title:("%s")' % w for w in spec["words"])
        d = get("https://archive.org/advancedsearch.php?" + urllib.parse.urlencode(
            {"q": "(%s) AND (identifier:aporee_* OR identifier:nps-*) AND licenseurl:*" % q, "fl[]": ["identifier", "title", "creator", "licenseurl", "description", "subject"],
             "sort[]": "downloads desc", "rows": 60, "output": "json"}, doseq=True))
        have = {it["identifier"] for it in got.get(name, [])}; n = 0
        for doc in (d or {}).get("response", {}).get("docs", []):
            if doc["identifier"] in have or not re.search(r"creativecommons\.org|publicdomain", doc.get("licenseurl") or ""): continue
            got.setdefault(name, []).append({k: doc.get(k) for k in ("identifier", "title", "creator", "licenseurl", "subject")} | {"description": strip(str(doc.get("description") or ""))[:400]}); n += 1
        done.add(name); save("ia.json", got); save("ia_field_done.json", sorted(done))
        log("field:", name, n, "more items")
    ia_files(got)


def ia_files(got):  # files of the items: the first mp3 (or ogg), its length
    files = load("ia_files.json", {})
    todo = [it["identifier"] for items in got.values() for it in items if it["identifier"] not in files]
    log("ia files:", len(files), "done,", len(todo), "to go")
    for i, ident in enumerate(todo):
        md = get("https://archive.org/metadata/" + urllib.parse.quote(ident)) or {}
        fs = [f for f in md.get("files", []) if re.search(r"\.(mp3|ogg)$", f.get("name", ""), re.I)]
        fs.sort(key=lambda f: (not f["name"].lower().endswith(".mp3"), f.get("source") != "original"))
        files[ident] = [{"name": f["name"], "len": f.get("length"), "title": f.get("title", "")} for f in fs[:12]]
        if i % 25 == 0: save("ia_files.json", files); log("ia files:", i, "/", len(todo))
    save("ia_files.json", files); log("ia: done")


# ---------- radio aporee, wide. Its titles are in the recordist's language, so each phenomenon is looked up in several.
LOCAL = {
    "Rain": ["lluvia", "chuva", "pluie", "regen", "pioggia", "deszcz", "dešť", "yağmur", "hujan", "regn", "sade", "дождь", "esső", "monsoon"],
    "Hail": ["hagel", "granizo", "grêle", "grandine", "grad"],
    "Waterfalls": ["wasserfall", "cascada", "cachoeira", "cascata", "wodospad", "foss", "chute d'eau"],
    "Rivers and streams": ["bach", "fluss", "río", "rivière", "ruisseau", "rzeka", "potok", "torrent", "arroyo", "riacho"],
    "Ocean waves": ["wellen", "olas", "ondas", "vagues", "brandung", "onde", "surf", "waves"],
    "Wind": ["viento", "vent", "vento", "wiatr", "ветер", "windy"],
    "Thunder": ["donner", "trueno", "tonnerre", "trovão", "tuono", "grzmot"],
    "Thunderstorms": ["gewitter", "tormenta eléctrica", "orage", "temporale", "burza", "trovoada"],
    "Storms": ["sturm", "tempête", "tormenta", "tempesta", "bouřka", "orkan"],
    "Glaciers": ["gletscher", "glaciar", "ghiacciaio", "jökull", "glacier"],
    "Snowstorms": ["schneefall", "schneesturm", "nevada", "neige", "snowing", "snow falling"],
    "Volcanoes": ["vulkan", "volcán", "vulcão", "vulcano", "crater"],
    "Geysers and hot springs": ["geysir", "fumarole", "mud pot", "hot spring", "thermal spring", "solfatara"],
    "Singing ice": ["eis", "hielo", "frozen lake", "lake ice", "ice cracking", "thin ice"],
}
PLACES_PER = 90  # recordings of one phenomenon to look up files for, spread over countries


def coverage(s):  # "datum=WGS84; latitude=46.7; longitude=15.7; elevation=285; name=Trate 7, Slovenia; date=2015-06-20 15:29:00 Europe/Ljubljana;"
    d = dict(re.findall(r"(\w+)=([^;]*)", s or ""))
    try: lat, lon = float(d["latitude"]), float(d["longitude"])
    except (KeyError, ValueError): return None
    return {"lat": round(lat, 4), "lon": round(lon, 4), "name": d.get("name", "").strip(), "date": d.get("date", "").strip(), "elev": d.get("elevation", "").strip()}


def phase_places():
    got = load("places.json", {})
    for el, name, spec in phenomena():
        if name in got: continue
        words = list(dict.fromkeys(spec["words"] + LOCAL.get(name, [])))
        q = " OR ".join('title:("%s")' % w for w in words)
        docs = []
        for page in range(1, 5):
            d = get("https://archive.org/advancedsearch.php?" + urllib.parse.urlencode(
                {"q": "(%s) AND identifier:aporee_* AND licenseurl:*" % q, "fl[]": ["identifier", "title", "creator", "licenseurl", "description", "coverage", "date"],
                 "rows": 500, "page": page, "output": "json"}, doseq=True))
            got_docs = (d or {}).get("response", {}).get("docs", [])
            docs += got_docs
            if len(got_docs) < 500: break
        out = []
        for doc in docs:
            if not re.search(r"creativecommons\.org|publicdomain", doc.get("licenseurl") or ""): continue
            c = coverage(doc.get("coverage") if isinstance(doc.get("coverage"), str) else " ".join(doc.get("coverage") or []))
            if not c: continue
            if spec.get("not") and re.search(spec["not"], doc.get("title", ""), re.I): continue
            out.append({"identifier": doc["identifier"], "title": doc.get("title", ""), "creator": doc.get("creator"), "licenseurl": doc.get("licenseurl"),
                        "description": strip(str(doc.get("description") or ""))[:400]} | c)
        got[name] = out; save("places.json", got)
        log("places:", name, len(docs), "found,", len(out), "with a place")
    # the files of a spread of them: round-robin over countries, the most recorded country first
    pick = []
    for name, rows in got.items():
        by = {}
        for r in rows: by.setdefault(r["name"].rsplit(",", 1)[-1].strip() or "?", []).append(r)
        lanes = sorted(by.values(), key=len, reverse=True); n = 0
        while n < PLACES_PER and any(lanes):
            for lane in lanes:
                if lane and n < PLACES_PER: pick.append(lane.pop(0)["identifier"]); n += 1
    ia_files({"places": [{"identifier": i} for i in dict.fromkeys(pick)]})


# ---------- where each Commons file was made, when its page has coordinates
def phase_coords():
    got = load("commons.json", {}); have_ = load("coords.json", {})
    titles = sorted({r["t"] for rows in got.values() for r in rows} - set(have_))
    log("coords:", len(titles), "files to look up")
    for i in range(0, len(titles), 50):
        d = commons(action="query", prop="coordinates", colimit="max", titles="|".join(titles[i:i + 50])) or {}
        for p in d.get("query", {}).get("pages", []):
            c = (p.get("coordinates") or [None])[0]
            have_[p["title"]] = {"lat": round(c["lat"], 4), "lon": round(c["lon"], 4)} if c else None
        if i % 500 == 0: save("coords.json", have_); log("coords:", i, "/", len(titles))
    save("coords.json", have_); log("coords: done,", sum(1 for v in have_.values() if v), "with coordinates")


FS_FIELDS = "id,name,username,license,duration,geotag,previews,tags,description,url,created"
FS_LIC = 'license:("Attribution" OR "Creative Commons 0" OR "Attribution NonCommercial")'


def phase_freesound():
    keys = json.loads(open(os.path.join(ROOT, "work", "keys.json"), encoding="utf-8").read(), strict=False)
    head = {"Authorization": "Token " + re.sub(r"\s", "", keys["freesound"])}
    got = load("freesound.json", {})
    for el, name, spec in phenomena():
        if name in got: continue
        rows, seen = [], set()
        for w in spec["words"][:4]:
            for geo, size in (("is_geotagged:1", 100), ("is_geotagged:0", 40)):
                q = urllib.parse.urlencode({"query": '"%s"' % w if " " in w else w, "filter": "%s duration:[4 TO 1500] %s" % (geo, FS_LIC),
                                            "fields": FS_FIELDS, "page_size": size, "sort": "score"})
                r = get("https://freesound.org/apiv2/search/text/?" + q, headers=head) or {}
                for x in r.get("results", []):
                    if x["id"] in seen: continue
                    seen.add(x["id"])
                    rows.append({k: x.get(k) for k in ("id", "name", "username", "license", "duration", "geotag", "tags", "url", "created")}
                                | {"description": (x.get("description") or "")[:600], "mp3": (x.get("previews") or {}).get("preview-hq-mp3", "")})
        got[name] = rows; save("freesound.json", got)
        log("freesound:", name, len(rows), "sounds,", sum(1 for x in rows if x.get("geotag")), "with a place")
    log("freesound: done")


PHASES = {"commons": phase_commons, "noaa": phase_noaa, "ia": phase_ia, "field": phase_field, "places": phase_places, "coords": phase_coords, "freesound": phase_freesound}

if __name__ == "__main__":
    for p in sys.argv[1:] or list(PHASES):
        PHASES[p]()
