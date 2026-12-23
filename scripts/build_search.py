"""Builds data/search.js, the small index the one search box reads: every RYM album and every sound (a species, a
language, a recording's place, a station, an instrument), so that searching doesn't need their full archives.
Run it again whenever data/rym.js or a data/realms/<realm>/nodes.js changes:   python3 scripts/build_search.py

window.EN_SEARCH = { rym: [genre lines], albums: [album lines], sounds: { realm: [node lines] } }, fields split by tabs:
  rym     slug, name, albums that play, albums, near (Every Noise's genre it was placed by hand next to)
  albums  title, artist, year, plays here (1 or empty), ratings on RYM, then genre:rank pairs split by commas (genre: its place in rym, base 36)
  sounds  id, name, other name, what it is (its top group), sounds in it, country, and for a station the languages it speaks
places: [name, x, y] of every country with a radio station, on data/worldmap.js's map. A place's page is made of these"""
import json, math, re, statistics, unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"


# One name a country, as the page shows it (app.js, PLACE_NAMES): the archives each have their own for some
COUNTRY = {
    "Bolivarian Republic of Venezuela": "Venezuela", "Cabo Verde": "Cape Verde", "Coted Ivoire": "Ivory Coast", "Curacao": "Curaçao", "Czech Republic": "Czechia",
    "Democratic Peoples Republic of Korea": "North Korea", "Republic of Korea": "South Korea", "Dutch Part Sint Maarten": "Sint Maarten",
    "Falkland Islands Malvinas": "Falkland Islands", "Guinea Bissau": "Guinea-Bissau", "Holy See": "Vatican City", "Islamic Republic of Iran": "Iran",
    "Lao Peoples Democratic Republic": "Laos", "Macao": "Macau", "Republic of North Macedonia": "North Macedonia", "Reunion": "Réunion",
    "State of Palestine": "Palestine", "Taiwan, Republic of China": "Taiwan", "Taiwan 962": "Taiwan", "花東海岸公路": "Taiwan", "Türkiye": "Turkey",
    "Føroyar": "Faroe Islands", "Ελλάς": "Greece", "Scotland": "United Kingdom", "Wales": "United Kingdom", "England": "United Kingdom",
    "Kingdom of the Netherlands": "Netherlands", "Ascension and Tristan Da Cunha Saint Helena": "Saint Helena", "South India": "India", "Maharashtra": "India",
}
NOT_PLACES = {"Alpine states", "Ancient Egypt", "Ancient Greece", "Basque Country", "Béarn", "Central Asia", "Constantinople", "Kievan Rus'", "Korea",
              "North Africa", "Ryukyu Kingdom", "South Asia", "Sápmi", "Tuva", "West Africa", "Antarctica", "United States Minor Outlying Islands"}


def b36(n):
    s = ""
    while True:
        n, r = divmod(n, 36)
        s = "0123456789abcdefghijklmnopqrstuvwxyz"[r] + s
        if not n:
            return s


def clean(s):
    return re.sub(r"\s+", " ", str(s or "")).strip()


def fold(s):  # as rym.js folds a favourite's key
    s = unicodedata.normalize("NFKD", clean(s).lower())
    return "".join(c for c in s if not unicodedata.category(c).startswith("M"))


def plays(a):
    sp, yt, dz = a.get("spotify") or {}, a.get("youtube") or {}, a.get("deezer") or {}
    return bool(sp.get("id") and a.get("spotify_playable") is not False or yt.get("id") or yt.get("list") or dz.get("id"))


def rym():
    text = (DATA / "rym.js").read_text(encoding="utf-8")
    pack = json.loads(text[text.index("{"):text.rindex("}") + 1])
    genres, albums = [], {}
    for i, g in enumerate(pack["genres"]):
        genres.append("\t".join([g["slug"], clean(g["name"]), str(sum(plays(a) for a in g["albums"])), str(len(g["albums"])), clean(g.get("near"))]))
        for n, a in enumerate(g["albums"]):
            if not a.get("album"):
                continue
            artist = re.sub(r"\s*[&/,+]\s*$", "", a.get("artist") or "")  # as rym.js reads it
            row = albums.setdefault((fold(artist), fold(a["album"])), {"t": clean(a["album"]), "a": clean(artist), "y": "", "p": False, "r": 0, "g": []})
            row["y"] = row["y"] or str(a.get("year") or "")
            row["p"] = row["p"] or plays(a)
            row["r"] = max(row["r"], int(a.get("ratings") or 0))
            row["g"].append((i, a.get("rank") or n + 1, plays(a)))
    lines = []
    for r in sorted(albums.values(), key=lambda r: (-r["r"], r["t"])):
        r["g"].sort(key=lambda x: (not x[2], x[1]))  # first where it plays, at its best place
        lines.append("\t".join([r["t"], r["a"], r["y"], "1" if r["p"] else "", str(r["r"] or ""), ",".join(f"{b36(i)}:{k}" for i, k, _ in r["g"])]))
    return genres, lines


def sounds(realm):
    text = (DATA / "realms" / realm / "nodes.js").read_text(encoding="utf-8")
    nodes = json.loads(text[text.index("= {", text.index('["' + realm)) + 2:text.rindex("}") + 1])["nodes"]
    by = {n[0]: n for n in nodes}
    total = {n[0]: n[6] for n in nodes}
    for n in reversed(nodes):  # parents come before their children
        if n[2] in total:
            total[n[2]] += total[n[0]]
    out = []
    for n in nodes:
        if not total[n[0]] or not n[2]:
            continue
        top = n
        while top[2] and by[top[2]][2]:
            top = by[top[2]]
        tags = dict(t.split(":", 1) for t in reversed((n[11] if len(n) > 11 else "").split()) if ":" in t)
        country = tags.get("country", "").replace("_", " ")
        if realm == "earth" and not country and ", " in n[1]:
            country = n[1].rsplit(", ", 1)[1]
        country = COUNTRY.get(country, country)
        if country in NOT_PLACES or "°" in country:
            country = ""
        row = [n[0], clean(n[1]), "" if n[9] == "family" else clean(n[9]), clean(top[1]) if top is not n else "", str(total[n[0]]), country]
        if realm == "places":
            said = [t[5:].replace("_", " ") for t in (n[11] if len(n) > 11 else "").split() if t.startswith("lang:")]
            row.append(",".join(x for x in said if x in spoken))
        out.append("\t".join(row))
        if realm == "places" and country and (n[3] or n[4]):
            at.setdefault(country, []).append((n[3], n[4]))
    return out


at = {}  # country -> where its stations are on the radio map (scripts/realms/build_radio.py, xy)
spoken = set()  # the languages the Languages realm has, by name


def project(lon, lat):
    """Natural Earth projection, as in scripts/build_history.py"""
    l, p = math.radians(lon), math.radians(lat)
    p2 = p * p; p4 = p2 * p2
    x = l * (0.8707 - 0.131979 * p2 + p4 * (-0.013791 + p4 * (0.003971 * p2 - 0.001529 * p4)))
    y = p * (1.007226 + p2 * (0.015085 + p4 * (-0.044475 + 0.028874 * p2 - 0.005916 * p4)))
    return x, y


# longitude and latitude of islands whose stations have no place, or a wrong one
ISLANDS = {"American Samoa": (-170.7, -14.3), "Bonaire": (-68.3, 12.2), "Cook Islands": (-159.8, -21.2), "Curaçao": (-69.0, 12.2), "Macau": (113.5, 22.2),
           "Saint Vincent and the Grenadines": (-61.2, 13.2), "US Virgin Islands": (-64.9, 18.3)}


def on_map(lon, lat):  # on data/worldmap.js's map, drawn in the Natural Earth projection (scripts/build_history.py)
    k = 1000 / (2 * project(180, 0)[0])
    px, py = project(lon, lat)
    return round(px * k + 500, 1), round((project(0, 84)[1] - py) * k, 1)


def places():
    spots = {c: (statistics.median(x for x, _ in l) / 1000 * 360 - 180, 85 - statistics.median(y for _, y in l) / 500 * 145) for c, l in at.items()}
    return [[c, *on_map(*ll)] for c, ll in sorted({**spots, **ISLANDS}.items())]


if __name__ == "__main__":
    genres, albums = rym()
    data = {"rym": genres, "albums": albums, "sounds": {}}
    for r in ["animals", "languages", "earth", "places", "instruments"]:
        data["sounds"][r] = sounds(r)
        if r == "languages":
            spoken.update(x.split("\t")[1] for x in data["sounds"][r])
    data["places"] = places()
    out = DATA / "search.js"
    out.write_text("// Built by scripts/build_search.py\nwindow.EN_SEARCH = " + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8")
    print(f"{len(genres)} RYM genres, {len(albums)} albums, " + ", ".join(f"{len(v)} {k}" for k, v in data["sounds"].items()) + f", {out.stat().st_size / 1e6:.1f} MB")
