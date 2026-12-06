"""Build the Earth realm into data/realms/earth/ from work/realms/earth/ (fetch_earth.py):

    python scripts/realms/build_earth.py

A world map of where each sound of the Earth was recorded: rain in a Slovenian courtyard, thunder over the Andes, waves on
a Cornish beach. Every dot is a place; its recordings say what they are, where, and in what conditions, as far as the
recording says: how heavy (light rain, a downpour), on what (a tin roof, a tent, leaves), the setting (forest, desert,
coast, a town), the time of day and season, and the height above the sea. Each phenomenon (rain, thunder, glaciers...)
is a family on the map: pick one and the rest fade. Recordings whose place isn't known are listed apart ("Place not
given"), off the map.

Every item says what kind of sound it is:
  recorded   a microphone or hydrophone where it happened
  converted  waves the ear can't hear made audible: seismic waves sped up, lightning's and the aurora's radio waves (VLF)
             heard through a receiver
Strict about fakes: no relaxation or sleep tracks, no hours-long loops, no "white noise", no music, no speech or
readings, no sound effects or simulations, nothing mostly about traffic, people or animals. The Internet Archive is only
used for field recordings (radio aporee's sound map, the National Park Service's sound library, Stephen McGreevy's
natural radio). Hand drops go under "earth" in scripts/realms/hand_picked.json ("drop": play ids).
No Freesound: there is no Freesound key yet (work/keys.json), so none of its recordings are here.
"""
import hashlib, json, os, re, sys, urllib.parse
from collections import Counter, defaultdict

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fetch_earth import EARTH, LOCAL  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
RAW = os.path.join(ROOT, "work", "realms", "earth")
OUT = os.path.join(ROOT, "data", "realms", "earth")
W, H = 1000, 500             # the map: longitude -180..180 across, latitude 85..-60 down (as Languages, and data/realms/land.js)
PER = 100                    # recordings of one phenomenon on the map at most
PER_BY = 4                   # from one recordist, per phenomenon
PER_PLACE = 3                # in one dot
UNPLACED = 4                 # recordings without a place, per phenomenon, listed apart
CHUNK = 60                   # nodes per items file
MIN_S, MAX_S = 4, 25 * 60
COLOURS = {  # one per phenomenon, in its element's hues
    "Rain": "#4a9be0", "Hail": "#9ec4e8", "Waterfalls": "#2fb3c4", "Rivers and streams": "#3fc29a", "Ocean waves": "#2f6fd0", "Dripping water": "#7fb0d8",
    "Wind": "#b8c4cf", "Thunder": "#e8c547", "Thunderstorms": "#d9a62f", "Storms": "#9a8fd0", "Tornadoes": "#8a7f99", "Hurricanes and typhoons": "#b06fd0",
    "Glaciers": "#bfe9f2", "Icebergs and calving": "#8fd8e8", "Singing ice": "#d8f2ff", "Avalanches": "#e0e0e0", "Snowstorms": "#f2f5f8",
    "Volcanoes": "#e0573f", "Lava": "#ff7a2f", "Earthquakes": "#b0805a", "Geysers and hot springs": "#e09a6f", "Landslides and rockfalls": "#a08f7a", "Wildfires": "#ff9a3f",
    "The deep ocean": "#2f4fa0", "Whistlers and natural radio": "#8f6fe0", "Aurora": "#5fe0a0",
}
NOTES = {
    "Whistlers and natural radio": "Lightning sends out radio waves at the pitches we hear; a VLF receiver turns them straight into sound.",
    "Aurora": "Auroras are all but silent to the ear; these are their radio waves (VLF) heard through a receiver.",
    "Earthquakes": "Some are the ground heard by a microphone; converted ones are seismograph records sped up into hearing range.",
    "The deep ocean": "Hydrophones listening under water.",
    "Singing ice": "Lake and sea ice ringing and booming as it cracks, cools and grows.",
}
PLAY = json.loads(open(os.path.join(ROOT, "data", "realms", "licenses.js"), encoding="utf-8").read().split("=", 1)[1].strip().rstrip(";"))["play"]

FAKE = re.compile(r"relax|sleep|asmr|\bhours?\b|\bhrs?\b|meditat|\bmusic|remix|compilation|narrat|white noise|brown noise|pink noise|"
                  r"simulat|\bsong|\bband\b|orchestra|podcast|speech|interview|episode|pronunciation|^LL-|audiobook|librivox|poem|"
                  r"chapter|sfx|sound ?effect|foley|synth|artificial|generated|\bgame\b|\bmix\b|\bdj\b|\balbum|\bep\b|lecture|"
                  r"\bnews\b|report|documentar|\bfilm|trailer|wind ?chime|turbine|windmill|wind farm|instrument|livestream|"
                  r"brainstorm|hail mary|radio show|\bshow\b|theme|loop|ambience for|study|yoga|healing|spa\b|lullab|binaural beat|"
                  r"brain ?waves|alpha waves|delta waves|theta waves|radio waves|microwave|shock ?waves?|soundtrack|\bost\b|"
                  r"performance|improvis|concert|festival|workshop|composition|\bpiece\b|soundwalk|sound walk|soundstage|room ?tone", re.I)
NOT_ABOUT = re.compile(r"\bpeople\b|children|kids|voices?|talk|chat|crowd|traffic|\bcars?\b|motorway|highway|trains?|tram|plane|aircraft|"
                       r"helicopter|engine|church|bells|market|hotel|kitchen|restaurant|\bbar\b|cafe|construction|siren|alarm|radio station|"
                       r"\btv\b|television|party|protest|demonstration|stadium|airport|station\b|metro|subway|bus\b|"
                       r"\bbirds?\b|birdsong|frogs?|toads?|insects?|cicadas?|crickets?|\bdogs?\b|cows?|sheep|roosters?|chickens?|\baves\b|v[öo]gel|"
                       r"foghorn|gospel|prayer|mosque|azan|adhan|sinos|glocken|cloches|campanas|\bno rain\b|\bfire\b|\bpipes?\b|geophone|walking|"
                       r"\bman\b|woman|el pobre|ambience and|\bsink\b|\btap\b|faucet|bathroom|shower|toilet|blood|foot ?steps|\bsteps\b|"
                       r"whales?|dolphins?|orcas?|seals?\b|\bboats?\b|motorboat|\bships?\b|ferry|kayak|canoe|swimm|\bpool\b|aquarium|explosion|tunnel|\bmall\b|fountain", re.I)
NOT_ABOUT_FIRE = re.compile(NOT_ABOUT.pattern.replace(r"|\bfire\b", ""), re.I)
CONVERTED = re.compile(r"sonif|seismo|seismic|sped[ -]up|speeded|accelerat|time[ -]?compress|\bvlf\b|\belf\b|whistler|sferic|"
                       r"natural radio|auroral chorus|chorus|earthquake records|magnetosphere|infrasound|bloop|converted|audified|audification", re.I)
MUSIC_SPEECH = re.compile(r"isrc|\.mid\b|midi|symphon|sonata|[ée]tude|\bop\. ?\d|opus|piano|guitar|violin|choir|hymn|"
                          r"\bmarch\b|anthem|waltz|polka|\bintro\b|president|remarks|\baddress|emergency|warning|broadcast|ultrasound|"
                          r"essential tremor|parkinson|without sound|\bsine\b|magnetic|jupiter|saturn|solar|planet|plasma|cassini|voyager|"
                          r"\bnasa\b|sonic art|\bart\b|installation|\bremix|\bcover\b|\blive at\b|\bfeat\b|reading of|wikipedia|wikinews|"
                          r"spoken|north wind and the sun|\bbbc\b|\bradio \d|\bspace\b|conservatory|"
                          r"\(1[89]\d\d, |\(19[0-4]\d, |\(1[89]\d\d recording\)|\(19[0-4]\d recording\)|\barr\.|antti luode|beecham", re.I)  # old 78s ("(1923, Hall)"), arrangements, a composer's tracks
BINOMIAL = re.compile(r"^[A-Z][a-z]+ [a-z]{3,}( [a-z]{3,})? ?[-–(]")  # "Pachycephala pectoralis - ...": an animal recording
SOUNDY = re.compile(r"sound|audio|noise|recording|hear|listen|field|ambien|hydrophone", re.I)

# ---------- the conditions a recording was made in, from its own words (titles and notes are in many languages)
HEAVY = re.compile(r"torrential|downpour|pouring|heavy|cloudburst|monsoon|violent|intense|deluge|starkregen|wolkenbruch|platzregen|"
                   r"aguacero|chaparr[oó]n|tormenta fuerte|pluie battante|averse|ulewa|lijavec|strong", re.I)
LIGHT = re.compile(r"\blight\b|gentle|soft|drizzl|fine rain|sprinkl|nieselregen|leichte[rn]?|llovizna|garoa|bruine|crachin|m[žz]enje|\bweak\b|calm", re.I)
ON = [(r"tin roof|metal roof|corrugated|zinc|iron roof|sheet metal|blechdach", "on a metal roof"), (r"plasti\w* roof", "on a plastic roof"),
      (r"roof|dach\b|techo|telhado|toit|streha", "on a roof"), (r"\btent\b|\bzelt\b|carpa", "on a tent"), (r"umbrella|schirm|paraguas|parapluie|d[ée]žnik", "on an umbrella"),
      (r"window|fenster|ventana|janela|fen[eê]tre|okno", "on a window"), (r"skylight|glass roof|greenhouse|gew[äa]chshaus", "on glass"),
      (r"\bcar\b|\bauto\b", "on a car"), (r"leaves|\bleaf|canopy|foliage|bl[äa]tter|hojas|feuilles|listje", "on leaves"),
      (r"puddle|pf[üu]tze|charco|flaque", "in puddles"), (r"gutter|drain|downpipe|regenrinne|drainpipe|spout|canal[oó]n", "in a gutter"),
      (r"porch|veranda|terrace|balcon|balkon", "from a porch"), (r"under (a |the )?bridge|br[üu]cke|puente|\bpont\b", "under a bridge"),
      (r"awning|canvas|tarp|parasol", "on canvas"), (r"water(proof)? ?(jacket|coat)|\bhood\b", "on a raincoat")]
SETTING = [(r"rain ?forest|jungle|selva|regenwald|mata atl[aâ]ntica|amazon", "rainforest"), (r"forest|woods?\b|wald\b|bosque|floresta|for[eê]t|\bgozd|\blas\b|\bbush\b|taiga", "forest"),
           (r"desert|w[üu]ste|desierto|deserto|d[ée]sert|sahara|\bdunes?\b|outback", "desert"), (r"savann?a|steppe|prairie|grassland|pampa", "grassland"),
           (r"mountain|\balps?\b|alpine|\bberg|monta[ñn]a|summit|\bpeak\b|\bgipfel|gebirge|sierra|cordillera|\bhut\b|h[üu]tte", "mountains"),
           (r"beach|shore|coast|strand|playa|praia|plage|cliff|seaside|harbou?r|\bpier\b|\bport\b|hafen|\bbay\b", "coast"),
           (r"\bcity\b|urban|street|stadt|ciudad|downtown|\btown|village|\bdorf\b|pueblo|square|platz|courtyard|\bhof\b|backyard", "town"),
           (r"garden|garten|jard[ií]n|jardim|\bpark\b", "garden"), (r"field|meadow|wiese|campo|\bfarm|vineyard|orchard|\bfeld\b", "fields"),
           (r"\blake\b|\bsee\b|\blago\b|\blac\b|\bpond\b", "lake"), (r"\bcave|h[öo]hle|cueva|grott", "cave"), (r"island|insel|\bisla\b|ilha|\b[îi]le\b", "island"),
           (r"wetland|marsh|swamp|\bbog\b|\bmoor|sumpf|pantano|\bfen\b", "wetland"), (r"river ?bank|riverside|\bufer\b|orilla", "riverside"), (r"glacier|ice ?field|gletscher", "ice")]
MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]


def first(table, text):
    for pat, label in table:
        if re.search(pat, text, re.I): return label
    return ""


def cap(s): return s[:1].upper() + s[1:]


# ---------- the filters: each recording's facets as "group:value" tokens, the same words its conditions line uses
CONTINENTS = {
    "Africa": "Algeria|Angola|Benin|Botswana|Burkina Faso|Burundi|Cameroon|Central African Rep.|Chad|Congo|Côte d'Ivoire|Dem. Rep. Congo|Djibouti|Egypt|"
              "Eq. Guinea|Eritrea|Ethiopia|Gabon|Gambia|Ghana|Guinea|Guinea-Bissau|Kenya|Lesotho|Liberia|Libya|Madagascar|Malawi|Mali|Mauritania|Morocco|"
              "Mozambique|Namibia|Niger|Nigeria|Rwanda|S. Sudan|Senegal|Sierra Leone|Somalia|Somaliland|South Africa|Sudan|Tanzania|Togo|Tunisia|Uganda|"
              "W. Sahara|Zambia|Zimbabwe|eSwatini|Réunion|Mauritius|Cape Verde|Cabo Verde|Seychelles|Comoros",
    "Europe": "Albania|Austria|Belarus|Belgium|Bosnia and Herz.|Bulgaria|Croatia|Czechia|Denmark|Estonia|Finland|France|Germany|Greece|Hungary|Iceland|Ireland|"
              "Italy|Kosovo|Latvia|Lithuania|Luxembourg|Macedonia|Moldova|Montenegro|Netherlands|Norway|Poland|Portugal|Romania|Serbia|Slovakia|Slovenia|"
              "Spain|Sweden|Switzerland|Ukraine|United Kingdom|Russia|Malta|Andorra|Monaco|Liechtenstein|San Marino|Faroe Islands|Svalbard",
    "Asia": "Afghanistan|Armenia|Azerbaijan|Bangladesh|Bhutan|Brunei|Cambodia|China|Cyprus|N. Cyprus|Georgia|India|Indonesia|Iran|Iraq|Israel|Japan|Jordan|"
            "Kazakhstan|Kuwait|Kyrgyzstan|Laos|Lebanon|Malaysia|Mongolia|Myanmar|Nepal|North Korea|Oman|Pakistan|Palestine|Philippines|Qatar|Saudi Arabia|"
            "South Korea|Sri Lanka|Syria|Taiwan|Tajikistan|Thailand|Timor-Leste|Turkey|Turkmenistan|United Arab Emirates|Uzbekistan|Vietnam|Yemen|"
            "Singapore|Hong Kong|Bahrain|Maldives",
    "North America": "Bahamas|Belize|Canada|Costa Rica|Cuba|Dominican Rep.|El Salvador|Greenland|Guatemala|Haiti|Honduras|Jamaica|Mexico|Nicaragua|Panama|"
                     "Puerto Rico|Trinidad and Tobago|United States of America|Barbados|Martinique|Guadeloupe|Bermuda|Dominica|Grenada|Saint Lucia",
    "South America": "Argentina|Bolivia|Brazil|Chile|Colombia|Ecuador|Falkland Is.|Guyana|Paraguay|Peru|Suriname|Uruguay|Venezuela|French Guiana",
    "Oceania": "Australia|Fiji|New Caledonia|New Zealand|Papua New Guinea|Solomon Is.|Vanuatu|Niue|Samoa|Tonga|French Polynesia|Cook Islands|Kiribati|Guam|Palau",
    "Antarctica": "Antarctica|Fr. S. Antarctic Lands",
}
CONTINENT = {c: k for k, v in CONTINENTS.items() for c in v.split("|")}


def continent(country, lat, lon):
    if country in CONTINENT: return CONTINENT[country]
    if lat is None: return ""
    if lat < -60: return "Antarctica"
    if lon < -30: return "North America" if lat > 12 else "South America"
    if lon > 110 and lat < 0 or lon > 160 or lon < -150: return "Oceania"
    if lat < 36 and -20 < lon < 52: return "Africa"
    return "Europe" if lon < 40 and lat > 36 else "Asia"


def facets(text, lat=None, lon=None, date="", kind="recorded", country="", site=""):
    f = ["kind:" + kind]
    how = "heavy" if HEAVY.search(text) else "light" if LIGHT.search(text) else ""
    if how: f.append("how:" + how)
    on = first(ON, text)
    if on: f.append("on:" + on)
    st = first(SETTING, text)
    if st: f.append("set:" + st)
    if lat is not None:
        z = "tropics" if abs(lat) < 23.5 else "Arctic" if lat > 66.5 else "Antarctic" if lat < -66.5 else ""
        if z: f.append("zone:" + z)
        c = continent(country, lat, lon)
        if c: f.append("cont:" + c)
    m = re.match(r"(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?", date or "")
    if m:
        mo, hh = int(m.group(2)), m.group(4)
        if hh is not None:
            h = int(hh); f.append("time:" + ("night" if h >= 21 or h < 5 else "dawn" if h < 7 else "morning" if h < 11 else "midday" if h < 14 else "afternoon" if h < 18 else "evening"))
        if 1 <= mo <= 12 and lat is not None and abs(lat) >= 23.5:
            north = ["winter", "winter", "spring", "spring", "spring", "summer", "summer", "summer", "autumn", "autumn", "autumn", "winter"]
            f.append("season:" + (north[mo - 1] if lat > 0 else north[(mo + 5) % 12]))
    if site: f.append("src:" + site)
    return f


def site_of(play):
    return "Freesound" if "freesound.org" in play else "radio aporee" if play.startswith("ia:aporee_") else "Wikimedia Commons" if play.startswith("wm:") else \
           "NOAA" if "noaa.gov" in play else "Internet Archive" if play.startswith("ia:") else "other"


def conditions(text, lat=None, date="", elev=""):
    """'Heavy, on a metal roof · Rainforest, in the tropics · In the evening, July 2016 (summer) · 1,850 m up' from what the
    recording says, where it is and when it was made."""
    parts = []
    how = "Heavy" if HEAVY.search(text) else "Light" if LIGHT.search(text) else ""
    on = first(ON, text)
    if how or on: parts.append(cap(", ".join(x for x in (how, on) if x)))
    where = first(SETTING, text)
    zone = ""
    if lat is not None:
        zone = "in the tropics" if abs(lat) < 23.5 else "in the Arctic" if lat > 66.5 else "in the Antarctic" if lat < -66.5 else ""
    if where or zone: parts.append(cap(", ".join(x for x in (where, zone) if x)))
    m = re.match(r"(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?", date or "")
    if m:
        y, mo, hh = int(m.group(1)), int(m.group(2)), m.group(4)
        when = []
        if hh is not None:
            h = int(hh)
            when.append("at night" if h >= 21 or h < 5 else "at dawn" if h < 7 else "in the morning" if h < 11 else "around midday" if h < 14 else "in the afternoon" if h < 18 else "in the evening")
        if 1 <= mo <= 12 and 1950 < y < 2100:
            season = ""
            if lat is not None and abs(lat) >= 23.5:
                north = ["winter", "winter", "spring", "spring", "spring", "summer", "summer", "summer", "autumn", "autumn", "autumn", "winter"]
                season = north[mo - 1] if lat > 0 else north[(mo + 5) % 12]
            when.append(("%s %d" % (MONTHS[mo - 1], y)) + (" (%s)" % season if season else ""))
        if when: parts.append(cap(", ".join(when)))
    try:
        e = float(elev)
        if e >= 800: parts.append("{:,} m up".format(int(round(e, -1))))
    except (TypeError, ValueError): pass
    return " · ".join(parts)


# Freesound is full of sound design: anything its own tags call made, processed or an effect is left out
FS_MADE = re.compile(r"\b(foley|synth\w*|sound-?design|designed|sfx|sound-?effects?|game|games|processed|manipulated|cinematic|trailer|loops?|loopable|seamless|"
                     r"drone|ambient-?music|music|edm|generated|procedural|simulat\w*|fake|artificial|layered|reverse[d]?|whoosh|glitch|vst|plugin|ae|tts)\b", re.I)


def allowed(code): return bool(code) and PLAY.get(code.split("@")[0]) is True


def lic(s):  # Commons' short name -> "cc-by-sa@4.0"
    low = (s or "").strip().lower()
    if not low: return ""
    if low.startswith("cc0") or low in ("cc-0",): return "cc0"
    if low.startswith("public domain") or low in ("pd", "pd-self", "pd-user", "pd-usgov") or low.startswith("pd-"): return "pd"
    m = re.match(r"cc[ -]?(by(?:[ -](?:nc|sa|nd))*)[ -]?([\d.]+)?", low)
    return "cc-" + m.group(1).replace(" ", "-") + ("@" + m.group(2) if m.group(2) else "") if m else ""


def lic_url(u):  # a Creative Commons URL -> code
    u = (u or "").lower()
    if "publicdomain/zero" in u: return "cc0"
    if "publicdomain/mark" in u: return "pdm"
    if "licenses/publicdomain" in u: return "pd"
    m = re.search(r"licenses/(by(?:-(?:nc|sa|nd))*)/([\d.]+)", u)
    return "cc-" + m.group(1) + "@" + m.group(2) if m else ""


def secs(v):
    try:
        v = str(v or "")
        if ":" in v:
            p = [float(x) for x in v.split(":")]; return sum(x * 60 ** i for i, x in enumerate(reversed(p)))
        return float(v)
    except ValueError: return 0.0


def words_re(name, spec):
    ws = list(dict.fromkeys(spec["words"] + LOCAL.get(name, [])))
    return re.compile(r"(?<!\w)(" + "|".join(re.escape(w) for w in ws) + r")", re.I)
def load(name, default): p = os.path.join(RAW, name); return json.load(open(p, encoding="utf-8")) if os.path.exists(p) else default
def tidy(s): s = re.sub(r"\s+", " ", (s or "")).strip(" -_.,;:"); return s[:1].upper() + s[1:]
def file_of(t): return t[5:] if t.startswith("File:") else t
def bare(fn): return re.sub(r"\.(ogg|oga|opus|mp3|wav|flac|webm|ogv|mp4|m4a)$", "", fn, flags=re.I).replace("_", " ")
OPEN = {"pd": 0, "pdm": 0, "cc0": 0, "cc-by": 1, "cc-by-sa": 1, "cc-by-nd": 2, "cc-by-nc": 2, "cc-by-nc-sa": 2, "cc-by-nc-nd": 3}
IA_SEARCH = "https://archive.org/search?query="


# ---------- which country a point is in: Natural Earth 1:110m (work/countries-110m.json)
class Countries:
    def __init__(self):
        topo = json.load(open(os.path.join(ROOT, "work", "countries-110m.json"), encoding="utf-8"))
        sx, sy = topo["transform"]["scale"]; tx, ty = topo["transform"]["translate"]; arcs = []
        for arc in topo["arcs"]:
            x = y = 0; pts = []
            for dx, dy in arc: x += dx; y += dy; pts.append((x * sx + tx, y * sy + ty))
            arcs.append(pts)
        self.shapes = []
        for g in topo["objects"]["countries"]["geometries"]:
            polys = g.get("arcs") or []
            if g["type"] == "Polygon": polys = [polys]
            rings = []
            for poly in polys:
                for ids in poly[:1]:
                    pts = []
                    for i in ids:
                        a = arcs[i] if i >= 0 else arcs[~i][::-1]; pts += a if not pts else a[1:]
                    flat = [pts[0]]  # a ring across the 180° line (Fiji, Russia's far east): unwrapped, and tested again a turn round
                    for lon, lat in pts[1:]:
                        while lon - flat[-1][0] > 180: lon -= 360
                        while lon - flat[-1][0] < -180: lon += 360
                        flat.append((lon, lat))
                    rings.append(flat)
                    if min(q[0] for q in flat) < -180: rings.append([(lon + 360, lat) for lon, lat in flat])
                    if max(q[0] for q in flat) > 180: rings.append([(lon - 360, lat) for lon, lat in flat])
            if rings:
                xs = [p[0] for r in rings for p in r]; ys = [p[1] for r in rings for p in r]
                self.shapes.append(((g.get("properties") or {}).get("name", ""), rings, (min(xs), min(ys), max(xs), max(ys))))
        self.names = {x[0].lower(): x[0] for x in self.shapes}

    def at(self, lat, lon):
        for name, rings, (x0, y0, x1, y1) in self.shapes:
            if not (x0 - .5 <= lon <= x1 + .5 and y0 - .5 <= lat <= y1 + .5): continue
            for r in rings:
                inside = False
                for (ax, ay), (bx, by) in zip(r, r[1:] + r[:1]):
                    if (ay > lat) != (by > lat) and lon < (bx - ax) * (lat - ay) / (by - ay + 1e-12) + ax: inside = not inside
                if inside: return name
        best = None  # a coast or a small island the coarse outline misses: the nearest country within about 100 km
        for name, rings, _ in self.shapes:
            for r in rings:
                for x, y in r[::2]:
                    d = (x - lon) ** 2 + (y - lat) ** 2
                    if d < 1 and (best is None or d < best[0]): best = (d, name)
        return best[1] if best else ""


ALIAS = {"usa": "United States of America", "united states": "United States of America", "uk": "United Kingdom", "great britain": "United Kingdom",
         "deutschland": "Germany", "österreich": "Austria", "schweiz": "Switzerland", "suisse": "Switzerland", "españa": "Spain", "méxico": "Mexico",
         "polska": "Poland", "česko": "Czechia", "czech republic": "Czechia", "hrvatska": "Croatia", "slovenija": "Slovenia", "lietuva": "Lithuania",
         "nederland": "Netherlands", "the netherlands": "Netherlands", "italia": "Italy", "brasil": "Brazil", "sverige": "Sweden", "norge": "Norway",
         "suomi": "Finland", "danmark": "Denmark", "ελλάδα": "Greece", "magyarország": "Hungary", "россия": "Russia", "日本": "Japan", "中国": "China",
         "türkiye": "Turkey", "україна": "Ukraine", "france métropolitaine": "France", "éire": "Ireland", "portugal": "Portugal", "belgië": "Belgium", "belgique": "Belgium"}


def place_name(raw, country, lat, lon, names):  # "Trate 7, 2213 Zgornja Velka, Slovenia" -> ("Zgornja Velka, Slovenia", "Slovenia")
    raw_parts = [x.strip() for x in (raw or "").split(",") if x.strip()]
    if len(raw_parts) >= 2:  # the source's own country: a country the coarse outline misses near a border (a Greek island off Turkey), or its name in another language
        last = raw_parts[-1].lower()
        own = ALIAS.get(last) or names.get(last)
        if own: country = own
        if own or last in ("european union",) or len(raw_parts) >= 3: raw_parts = raw_parts[:-1]
    parts, town = [], None
    for k, q in enumerate(raw_parts):
        coded = k > 0 and re.search(r"\d", q)  # "2213 Zgornja Velka": a postcode and the town
        q = re.sub(r"\S*\d\S*", " ", q)  # house numbers and postcodes
        q = re.sub(r"\?{2,}|\s+", " ", q).strip(" -/")
        if len(q) > 2 and not re.fullmatch(r"(unnamed road|unnamed|road|street|st\.?)", q, re.I) and (not country or q.lower() != country.lower()) and q.lower() not in ALIAS:
            parts.append(q)
            if coded and town is None: town = q
    parts = [x for k, x in enumerate(parts) if x not in parts[:k]]
    if town is None and len(parts) >= 3: town = parts[-2]  # street, town, region: the town
    if town: parts = [town]
    tail = {"United States of America": "United States", "Dem. Rep. Congo": "DR Congo", "Bosnia and Herz.": "Bosnia and Herzegovina", "Dominican Rep.": "Dominican Republic", "Czechia": "Czech Republic"}.get(country, country) or "%.1f° %s, %.1f° %s" % (  # no country under it on the coarse map: a small island or the sea
abs(lat), "S" if lat < 0 else "N", abs(lon), "W" if lon < 0 else "E")
    return (", ".join(parts[-1:] + [tail]) if parts else tail[:1].upper() + tail[1:]), country


def aporee_what(title):  # radio aporee: "Place, Town - what it is" -> "What it is"
    if " - " in title:
        a, b = title.split(" - ", 1)
        return tidy(b) if len(b) >= 3 else tidy(a)
    return tidy(title)


def xy(lat, lon): return round((lon + 180) / 360 * W, 2), round((85 - max(-60, min(85, lat))) / 145 * H, 2)


def main():
    hp = os.path.join(ROOT, "scripts", "realms", "hand_picked.json")
    drop = set((json.load(open(hp, encoding="utf-8")).get("earth") or {}).get("drop", [])) if os.path.exists(hp) else set()
    commons, noaa, ia, ia_files = load("commons.json", {}), load("noaa.json", []), load("ia.json", {}), load("ia_files.json", {})
    places, coords, freesound = load("places.json", {}), load("coords.json", {}), load("freesound.json", {})
    world = Countries()
    out, why = defaultdict(list), Counter()  # phenomenon -> [candidate]

    def add(name, c):
        if c["row"][0] in drop: why["hand drop"] += 1; return
        out[name].append(c)

    for el, name, spec in [(e, n, s) for e, d in EARTH.items() for n, s in d.items()]:
        wre = words_re(name, spec)
        na = NOT_ABOUT_FIRE if name == "Wildfires" else NOT_ABOUT  # "fire" alone is off-topic everywhere but under wildfires
        for x in noaa:  # under water; NOAA doesn't say where
            if x["phenomenon"] == name:
                note = "Hydrophone" + (", amplified" if "amplified" in x["file"] else "") + "; NOAA and partners' passive acoustic monitoring"
                add(name, {"row": ["url:" + x["file"], x["title"] + " (under water)", "NOAA Fisheries", "pd", x["page"], "recorded", {"note": note, "more": ["NOAA Fisheries", x["page"]]}], "score": -2})
        for r in commons.get(name, []):
            fn = file_of(r["t"]); title = bare(fn); desc = r.get("desc", "")
            code = lic(r.get("lic"))
            if not allowed(code): why["license"] += 1; continue
            if r.get("restrict"): why["restricted"] += 1; continue
            if not (MIN_S <= (r.get("dur") or 0) <= MAX_S): why["length"] += 1; continue
            if FAKE.search(title) or FAKE.search(desc[:200]): why["fake or not nature"] += 1; continue
            if na.search(title) or BINOMIAL.search(title): why["about something else"] += 1; continue
            if MUSIC_SPEECH.search(title) or MUSIC_SPEECH.search(desc[:160]) or "midi" in r["mime"]: why["music, speech or space"] += 1; continue
            if r["mime"].startswith("video/") and not (r.get("via", "").startswith("cat:") or SOUNDY.search(title)): why["video not about the sound"] += 1; continue
            if not wre.search(title) and not r.get("via", "").startswith("cat:"): why["word not in title"] += 1; continue
            if spec.get("not") and re.search(spec["not"], title, re.I): why["not this phenomenon"] += 1; continue
            kind = "converted" if CONVERTED.search(title + " " + desc) else "recorded"
            by = tidy(re.sub(r"\(talk\)|\bUser:", "", r.get("by") or "")) or "Wikimedia Commons contributor"
            ll = coords.get(r["t"])
            cats = spec.get("cats")
            more = ["Wikimedia Commons", "https://commons.wikimedia.org/wiki/Category:" + urllib.parse.quote(cats[0].replace(" ", "_"))] if cats else \
                   ["Wikimedia Commons", "https://commons.wikimedia.org/w/index.php?" + urllib.parse.urlencode({"search": 'intitle:"%s" filemime:audio' % spec["words"][0], "ns6": 1})]
            row = ["wm:" + fn, tidy(title), by[:80], code, "https://commons.wikimedia.org/wiki/" + urllib.parse.quote(("File:" + fn).replace(" ", "_")), kind, {"more": more}]
            add(name, {"row": row, "ll": (ll["lat"], ll["lon"]) if ll else None, "text": title + " " + desc, "score": OPEN.get(code.split("@")[0], 3)})
        for it in places.get(name, []):  # radio aporee, with its place and time
            ident = it["identifier"]
            files = ia_files.get(ident)
            if not files: why["aporee: file not looked up"] += 1; continue
            code = lic_url(it.get("licenseurl"))
            if not allowed(code): why["license"] += 1; continue
            f = files[0]
            if not (MIN_S <= secs(f.get("len")) <= MAX_S): why["length"] += 1; continue
            what = aporee_what(it["title"])
            text = it["title"] + " " + (it.get("description") or "")
            if FAKE.search(it["title"]) or MUSIC_SPEECH.search(it["title"]): why["fake, music or speech"] += 1; continue
            m = wre.search(what)
            if not m: why["word only in the place name"] += 1; continue
            if na.search(what): why["about something else"] += 1; continue  # "traffic and rain": not only the rain
            if spec.get("not") and re.search(spec["not"], what, re.I): why["not this phenomenon"] += 1; continue
            creator = it.get("creator") if isinstance(it.get("creator"), str) else " ".join(it.get("creator") or [])
            kind = "converted" if CONVERTED.search(text) else "recorded"
            row = ["ia:" + ident + "/" + f["name"], what, (tidy(re.sub(r"@\S*", "", creator or "")) or "radio aporee recordist")[:80], code, "https://archive.org/details/" + ident, kind,
                   {"more": ["radio aporee", IA_SEARCH + urllib.parse.quote('identifier:aporee_* AND title:("%s")' % spec["words"][0])]}]
            add(name, {"row": row, "ll": (it["lat"], it["lon"]), "place": it["name"], "date": it.get("date", ""), "elev": it.get("elev", ""), "text": text,
                       "score": OPEN.get(code.split("@")[0], 3) - (1 if it.get("description") else 0)})
        for it in ia.get(name, []):  # the earlier field items: Yellowstone's library and McGreevy's natural radio (radio aporee comes from places)
            ident, title = it["identifier"], it.get("title") or ""
            if ident.startswith("aporee_"): continue
            creator = it.get("creator") if isinstance(it.get("creator"), str) else " ".join(it.get("creator") or [])
            subj = " ".join(it["subject"] if isinstance(it.get("subject"), list) else [it.get("subject") or ""]).lower()
            mcg = "mcgreevy" in creator.lower()
            if not (ident.startswith("nps-") or mcg or re.search(r"field recording|natural sounds|phonography|soundscape ecology|\bvlf\b", subj)): why["Archive: not a field recording"] += 1; continue
            code = lic_url(it.get("licenseurl"))
            if not allowed(code): why["license"] += 1; continue
            files = ia_files.get(ident) or []
            album = len(files) > 1
            for f in files if album else files[:1]:
                t = (f.get("title") or bare(f["name"])) if album else title
                if album and not (wre.search(t) or (mcg and spec.get("radio") and re.search(spec["radio"], t, re.I))): continue
                if not album and not wre.search(t): why["word not in title"] += 1; continue
                if FAKE.search(t) or na.search(t) or BINOMIAL.search(t) or MUSIC_SPEECH.search(t): why["about something else"] += 1; continue
                if not (MIN_S <= secs(f.get("len")) <= MAX_S): why["length"] += 1; continue
                shown = tidy(re.sub(r"^(track\s*)?\d+[\s._-]*", "", re.sub(r"-\d{6,}$", "", t), flags=re.I))
                if spec.get("not") and re.search(spec["not"], shown, re.I): why["not this phenomenon"] += 1; continue
                kind = "converted" if CONVERTED.search(t + " " + title + " " + subj) else "recorded"
                x, c = {}, {"text": t + " " + title, "score": OPEN.get(code.split("@")[0], 3) + 1}
                if mcg:
                    x = {"note": "Natural radio (VLF) recorded by Stephen P. McGreevy" + ("; from " + tidy(title) if album else ""), "more": ["Stephen McGreevy's natural radio", IA_SEARCH + urllib.parse.quote('creator:"McGreevy"')]}
                elif ident.startswith("nps-yell"):
                    c.update(ll=(44.6, -110.5), place="Yellowstone National Park, United States")
                    x = {"more": ["Yellowstone's sound library", IA_SEARCH + urllib.parse.quote("identifier:nps-yell-sounds-*")]}
                else: x = {"more": ["Internet Archive", IA_SEARCH + urllib.parse.quote('title:("%s") AND mediatype:audio' % spec["words"][0])]}
                by = tidy(re.sub(r"@\S*", "", creator)) or "Internet Archive uploader"
                c["row"] = ["ia:" + ident + "/" + f["name"], shown, by[:80], code, "https://archive.org/details/" + ident, kind, x]
                add(name, c)
        for it in freesound.get(name, []):  # Freesound: recorded by its members, many with the place they pinned
            code = lic_url(it.get("license"))
            if not allowed(code): why["license"] += 1; continue
            if not it.get("mp3"): why["Freesound: no preview"] += 1; continue
            if not (MIN_S <= (it.get("duration") or 0) <= MAX_S): why["length"] += 1; continue
            title = tidy(bare(it.get("name") or "")); desc = re.sub(r"<[^>]+>", " ", it.get("description") or "")
            tags = " ".join(it.get("tags") or []).lower()
            if FAKE.search(title) or FAKE.search(desc[:200]) or FS_MADE.search(tags) or FS_MADE.search(title): why["fake, made or effect"] += 1; continue
            if na.search(title) or BINOMIAL.search(title): why["about something else"] += 1; continue
            if MUSIC_SPEECH.search(title) or MUSIC_SPEECH.search(desc[:160]): why["music, speech or space"] += 1; continue
            if not wre.search(title): why["word not in title"] += 1; continue
            if name == "The deep ocean" and not re.search(r"ocean|\bsea\b|marine|reef|\bbay\b|offshore|deep", title + " " + tags, re.I): why["Freesound: under water, not the sea"] += 1; continue
            if spec.get("not") and re.search(spec["not"], title, re.I): why["not this phenomenon"] += 1; continue
            kind = "converted" if CONVERTED.search(title + " " + desc[:300]) else "recorded"
            ll = None
            try:
                if it.get("geotag"): a, b = (float(v) for v in it["geotag"].split()[:2]); ll = (a, b) if (a, b) != (0.0, 0.0) else None
            except ValueError: pass
            row = ["url:" + it["mp3"], title, (it.get("username") or "Freesound member")[:80], code, it.get("url") or "https://freesound.org/s/%s/" % it["id"], kind,
                   {"more": ["Freesound", "https://freesound.org/search/?" + urllib.parse.urlencode({"q": spec["words"][0]})]}]
            add(name, {"row": row, "ll": ll, "text": title + " " + desc[:400] + " " + tags, "score": OPEN.get(code.split("@")[0], 3) + (0 if ll else 1)})

    # ---------- pick, per phenomenon: as many countries as there are, open licenses first, a few per recordist
    nodes = [["e", "Earth", "", W / 2, 0, "#2f8f9a", 0, -1, "", "", 0]]
    chunks, state = defaultdict(dict), {"ci": 0, "inc": 0, "total": 0}
    def put(nid, rows):
        if state["inc"] >= CHUNK: state["ci"] += 1; state["inc"] = 0
        chunks[state["ci"]][nid] = rows; state["inc"] += 1; state["total"] += len(rows)
        return state["ci"]
    used, kinds, countries, report, unplaced_nodes = set(), Counter(), Counter(), [], []
    for el, d in EARTH.items():
        for pi, name in enumerate(d):
            cands = sorted(out.get(name, []), key=lambda c: c["score"])
            placed, loose, by_n, keys = [], [], Counter(), set()
            for c in cands:
                row = c["row"]
                key = re.sub(r"\W", "", row[1].lower())[:24] + row[2]
                if row[0] in used or key in keys: continue
                keys.add(key)
                if c.get("ll"):
                    lat, lon = c["ll"]; country = world.at(lat, lon) or (c.get("place", "").rsplit(",", 1)[-1].strip())
                    c["country"] = country
                    c["placename"], c["country"] = place_name(c.get("place", ""), country, lat, lon, world.names)
                    placed.append(c)
                else: loose.append(c)
            lanes = defaultdict(list)
            for c in placed: lanes[c["country"] or "?"].append(c)
            order = sorted(lanes.values(), key=lambda l: (l[0]["score"], -len(l)))
            keep = []
            while len(keep) < PER and any(order):  # round-robin over countries
                for lane in order:
                    while lane:
                        c = lane.pop(0)
                        if by_n[c["row"][2]] >= PER_BY: continue
                        keep.append(c); by_n[c["row"][2]] += 1; break
                    if len(keep) >= PER: break
            by_place = defaultdict(list)
            for c in keep:
                lat, lon = c["ll"]
                by_place[(c["placename"], round(lat, 1), round(lon, 1))].append(c)
            fid = "f" + re.sub(r"\W", "", name.lower())
            fam_pts, fam_nodes = [], []
            for (pname, _, _), cs in by_place.items():
                cs = cs[:PER_PLACE]; lat, lon = cs[0]["ll"]
                rows = []
                for c in cs:
                    row = c["row"]; used.add(row[0])
                    cond = conditions(c.get("text", ""), c["ll"][0], c.get("date", ""), c.get("elev", ""))
                    row[6] = dict(row[6]); row[6]["where"] = pname
                    if cond: row[6]["note"] = cond + ((" · " + row[6]["note"]) if row[6].get("note") else "")
                    row[6]["ll"] = [round(c["ll"][0], 2), round(c["ll"][1], 2)]
                    row[6]["f"] = facets(c.get("text", ""), c["ll"][0], c["ll"][1], c.get("date", ""), row[5], c.get("country", ""), site_of(row[0]))
                    rows.append(row); kinds[row[5]] += 1
                countries[cs[0]["country"]] += 1
                x, y = xy(lat, lon)
                jx = (pi % 3 - 1) * .35; jy = (pi // 3 % 3 - 1) * .35  # phenomena recorded at the same spot sit side by side
                nid = "p" + hashlib.md5((name + pname + str(round(lat, 3)) + str(round(lon, 3))).encode()).hexdigest()[:10]
                fam_nodes.append(([nid, pname, fid, round(x + jx, 2), round(y + jy, 2), "", len(rows), 0, "", name, 1, " ".join(sorted({t.replace(" ", "_") for r in rows for t in r[6]["f"]}))], rows))
                fam_pts.append((x, y))
            loose_keep = []
            for c in loose:
                if len(loose_keep) >= UNPLACED: break
                if by_n[c["row"][2]] >= PER_BY: continue
                by_n[c["row"][2]] += 1; used.add(c["row"][0])
                row = c["row"]; row[6] = dict(row[6]); cond = conditions(c.get("text", ""))
                if cond: row[6]["note"] = cond + ((" · " + row[6]["note"]) if row[6].get("note") else "")
                row[6]["f"] = facets(c.get("text", ""), kind=row[5], site=site_of(row[0]))
                loose_keep.append(row); kinds[row[5]] += 1
            if fam_nodes:
                cx_ = sum(p[0] for p in fam_pts) / len(fam_pts); cy_ = sum(p[1] for p in fam_pts) / len(fam_pts)
                nodes.append([fid, name, "e", round(cx_, 1), round(cy_, 1), COLOURS[name], 0, -1, NOTES.get(name, ""), "family", 0])
                for n, rows in fam_nodes:
                    n[7] = put(n[0], rows); nodes.append(n)
            if loose_keep: unplaced_nodes.append(([fid + "x", name, "unplaced", 0, 0, COLOURS[name], len(loose_keep), 0, NOTES.get(name, ""), "", -1, " ".join(sorted({t.replace(" ", "_") for r in loose_keep for t in r[6]["f"]}))], loose_keep))
            report.append("  %-28s %3d on the map in %2d countries, %d without a place" % (name, sum(n[6] for n, _ in fam_nodes), len({c["country"] for c in keep}), len(loose_keep)))
    if unplaced_nodes:
        nodes.append(["unplaced", "Place not given", "e", 0, 0, "#7a8a99", 0, -1, "Recordings whose source doesn't say where they were made.", "", -1])
        for n, rows in unplaced_nodes:
            n[7] = put(n[0], rows); nodes.append(n)

    os.makedirs(os.path.join(OUT, "items"), exist_ok=True)
    for f in os.listdir(os.path.join(OUT, "items")): os.remove(os.path.join(OUT, "items", f))
    js = lambda v: json.dumps(v, ensure_ascii=False, separators=(",", ":"))
    with open(os.path.join(OUT, "nodes.js"), "w", encoding="utf-8", newline="\n") as f:
        f.write("// Earth: built by scripts/realms/build_earth.py. node: [id, name, parent, x, y, colour, items, chunk, note, phenomenon, label weight (-1: off the map), filter tokens of its recordings]\n")
        f.write('(window.EN_REALM_DATA = window.EN_REALM_DATA || {})["earth"] = {"title":"Earth","geo":%s,"nodes":[\n' % js({"w": W, "h": H, "bg": []}))
        f.write(",\n".join(js(n) for n in nodes)); f.write("\n]};\n")
    for i, rows in chunks.items():
        with open(os.path.join(OUT, "items", "%d.js" % i), "w", encoding="utf-8", newline="\n") as f:
            f.write("// item: [play, title, by, license, credit url, kind, extra]\n")
            f.write('(window.EN_REALM_ITEMS = window.EN_REALM_ITEMS || {})["earth/%d"] = {\n' % i)
            f.write(",\n".join(js(k) + ":" + js(v) for k, v in rows.items())); f.write("\n};\n")
    print("\n".join(report))
    places_n = sum(1 for n in nodes if n[0].startswith("p"))
    print("earth: %d places in %d countries, %d recordings %s" % (places_n, len([c for c in countries if c]), state["total"], dict(kinds)))
    print("left out:", dict(why.most_common()))
    size = sum(os.path.getsize(os.path.join(OUT, "items", f)) for f in os.listdir(os.path.join(OUT, "items")))
    print("nodes.js", os.path.getsize(os.path.join(OUT, "nodes.js")), "bytes; items", size, "bytes in", len(chunks), "files")


if __name__ == "__main__":
    main()
