"""Build the Instruments realm from work/realms/instruments/ (see fetch_instruments.py) into data/realms/instruments/:

    nodes.js       Instruments > Hornbostel-Sachs family > group > instrument, laid out as nested circles
    items/<n>.js   each instrument's recordings, and under "@" + its id what the panel shows about it: its photo, where it
                   comes from, when it was first made, its Hornbostel-Sachs number and its history (from English Wikipedia)

    python scripts/realms/build_instruments.py

Only instruments with a recording that plays here are on the map. Recordings come from Wikimedia Commons first; then
up to 3 from Freesound (CC0, CC BY, CC BY-NC) whose title or tags name the instrument and say it is being played, and up to
2 YouTube videos whose title names it, from a museum's or the player's own channel first (YouTube's own player, never
downloaded). Also writes need_embed.json, the videos whose embedding fetch_instruments.py's "embeddable" phase checks;
a video plays here only once YouTube says it may be embedded. Hand fixes live in scripts/realms/hand_picked.json under
"instruments" (see the "_" note there). Also writes work/realms/instruments/need_history.json, the articles whose History
section fetch_instruments.py's "history" phase reads; run the build again after it.
"""
import json, math, os, re, sys, urllib.parse
from collections import Counter, defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_earth import lic, CONTINENT  # Commons' license names -> codes; country -> continent

RAW = os.path.join(ROOT, "work", "realms", "instruments")
OUT = os.path.join(ROOT, "data", "realms", "instruments")
PER = 8        # recordings of one instrument at most
CHUNK = 40     # instruments per items file (each carries its history text)
LEAF = 5.0
PLAY = json.loads(open(os.path.join(ROOT, "data", "realms", "licenses.js"), encoding="utf-8").read().split("=", 1)[1].strip().rstrip(";"))["play"]
def allowed(code): return bool(code) and PLAY.get(code.split("@")[0]) is True
HAND = json.load(open(os.path.join(ROOT, "scripts", "realms", "hand_picked.json"), encoding="utf-8")).get("instruments", {})
DROP = set(HAND.get("drop", []))       # "wm:File name.ogg": not this instrument, or not an instrument at all
DROP_RE = re.compile("|".join(HAND.get("drop_titles", [])) or "(?!)")  # file names never to use: a whole series that isn't the instrument
NOT_INSTRUMENT = set(HAND.get("not", []))
HAND_ORIGIN = {k.casefold(): [n for n in v.split("|") if n] for k, v in HAND.get("origin", {}).items()}
SHORT = {"People's Republic of China": "China", "Macedonia": "North Macedonia"}  # what a country is called on the page
NOT_NAMES = {n.casefold() for n in HAND.get("not_names", [])}  # the same, by English name  # Wikidata ids with a Hornbostel-Sachs number that aren't one instrument (a whole class)

FAMILIES = {"1": ("Idiophones", "#c2862b", "Sound from the body of the instrument itself: bells, gongs, xylophones, rattles, the mbira"),
            "2": ("Membranophones", "#b0563a", "Sound from a stretched skin or membrane: drums, and the kazoo"),
            "3": ("Chordophones", "#3f8f5a", "Sound from strings: zithers, lutes, harps, the violin and the piano"),
            "4": ("Aerophones", "#2f6fb5", "Sound from a column of air: flutes, reeds, horns and trumpets, the accordion"),
            "5": ("Electrophones", "#8a5a9a", "Sound made or shaped electrically: the theremin, the electric organ, synthesizers")}
GROUPS = [  # Hornbostel-Sachs number prefix -> group name; the longest prefix wins
    ("11", "Struck idiophones"), ("111", "Clappers and concussion idiophones"), ("112", "Struck directly: bells, gongs, bars"), ("112.2", "Shaken and scraped: rattles and scrapers"),
    ("12", "Plucked idiophones: mbira, jaw harps"), ("13", "Friction idiophones"), ("14", "Blown idiophones"),
    ("21", "Struck drums"), ("22", "Plucked drums"), ("23", "Friction drums"), ("24", "Singing membranes: kazoos"),
    ("31", "Zithers"), ("32", "Composite chordophones"), ("321", "Lutes: fiddles, guitars and their kin"), ("322", "Harps"), ("323", "Harp lutes"),
    ("41", "Free aerophones: free reeds, bullroarers"), ("42", "Wind instruments"), ("421", "Flutes"), ("422", "Reed instruments"), ("423", "Brass: trumpets and horns"),
    ("51", "Electro-acoustic and amplified"), ("52", "Electromechanical"), ("53", "Electronic"), ("54", "Digital")]
def group_of(hs):
    best = ("", "")
    for p, name in GROUPS:
        if hs.startswith(p) and len(p) > len(best[0]): best = (p, name)
    return best
def hs_key(h): return (len(re.sub(r"\D", "", h)), h)  # the most specific number

PRONOUNCE = re.compile(r"^(LL-Q\d+|[A-Za-z]{2,3}(-[a-z]{2,4})?-[^ ]+\.(ogg|oga|mp3|wav|flac)$|.*\bpronunciation\b)", re.I)
NOT_SOUND = re.compile(r"\b(interview|intervju|lecture|speech|talk|podcast|news|radio show|spoken|narrat|wikipedia|audiobook|librivox)\b", re.I)
FS_PER, YT_PER = 3, 2
FS_BAD = re.compile(r"\b(zynaddsubfx|soundfont|vst|plugin|ringtone|notification|alarm|game|glitch|trailer|cinematic|ambien[ct]e?|atmosphere|drone|loop|loops|bpm|beat|beats|remix|dubstep|edm|trap|sfx|\w*sfx|effects?|sound ?effects?|foley|pet|cartoon|crowd|traffic|car|truck|train|siren|kids?|toy|ai|generated|reversed?|in reverse|backwards)\b", re.I)
FS_SYNTH = re.compile(r"\b(synth\w*|midi|sampled|virtual)\b", re.I)
FS_GOOD = re.compile(r"\b(instrument|instruments|musical|music|percussion|multisample|single note|notes?|played|playing|plays|melody|tune|solo|folk|traditional|improvisation|improvised|scale|chords?|strum\w*|pluck\w*|bow\w*|recording|vsco\w*)\b", re.I)
YT_SKIP = re.compile(r"\b(how to|lesson|tutorial|learn|diy|build|building|making|maker|review|unboxing|vs|versus|reaction|kids|cartoon|animation|cover|remix|beat|asmr|relax\w*|sleep|meditation|hours?|compilation|top \d+|shorts|ringtone|price|sale|for sale|buy|bought|ebay|does it work|ai|teaser|trailer|documentary|history|bigger than)\b|#shorts", re.I)
YT_TRUST = re.compile(r"museum|museo|mus[ée]e|collection|smithsonian|euchmi|university|universit|conservato|philharmon|orchestra|folkways|library|archive|cornell|horniman|metropolitan|\bmet\b|mim\b|instrument", re.I)
def fs_lic(u):
    m = re.search(r"/licenses/([a-z-]+)/(\d\.\d)", u or "")
    if "publicdomain/zero" in (u or ""): return "cc0"
    return "cc-%s@%s" % (m.group(1), m.group(2)) if m and m.group(1) in ("by", "by-nc") else ""
def mmss(t):
    p = [int(x) for x in t.split(":")] if t and re.fullmatch(r"[\d:]+", t) else [0]
    return sum(v * 60 ** i for i, v in enumerate(reversed(p)))

SHOWCASE = re.compile(r"\b(sound|sample|scale|note|tone|demo|example|tuning|chord|range|glissando|arpeggio|playing|played|solo|riff|melody)\b", re.I)


def load(name, default):
    p = os.path.join(RAW, name)
    return json.load(open(p, encoding="utf-8")) if os.path.exists(p) else default
def fold(s): return re.sub(r"[^a-z0-9]+", " ", (s or "").lower()).strip()
def sing(w):
    w = fold(w)
    for a, b in (("ies", "y"), ("ches", "ch"), ("shes", "sh"), ("xes", "x"), ("sses", "ss"), ("s", "")):
        if w.endswith(a) and len(w) > len(a) + 2: return w[:-len(a)] + b
    return w
def cat_key(c):  # "Category:Audio files of violin music" -> "violin"
    c = re.sub(r"^Category:", "", c)
    c = re.sub(r"^(sounds? of( the)?|audio files of( the)?|audio recordings of|recordings of|music for)\s+", "", c, flags=re.I)
    c = re.sub(r"\s+(music|sounds?|recordings?|audio files|samples)$", "", c, flags=re.I)
    return sing(c)
def bare(fn): return re.sub(r"\.(ogg|oga|opus|mp3|wav|flac|webm)$", "", fn, flags=re.I).replace("_", " ").strip()
def tidy(s): s = re.sub(r"\s+", " ", s or "").strip(" -_.,;:"); return s[:1].upper() + s[1:]
def cap(s): return s[:1].upper() + s[1:] if s else s


def when_of(vals):  # Wikidata's inception values -> "1700s", "around 2500 BC"
    best = None
    for v in vals:
        m = re.match(r"(-?)(\d{1,4})", v.lstrip("+"))
        if not m: continue
        y = int(m.group(2)) * (-1 if m.group(1) else 1)
        if best is None or y < best: best = y
    return best
def when_text(y):
    if y is None: return ""
    return f"{-y:,} BC" if y < 0 else str(y)
def era(y):
    if y is None: return ""
    if y < 0: return "Before the common era"
    if y < 1500: return "Before 1500"
    if y < 1800: return "1500 to 1799"
    if y < 1900: return "1800s"
    if y < 2000: return "1900s"
    return "2000s"


def cut(text, n):  # whole sentences up to about n characters
    text = re.sub(r"\s*\n\s*", "\n", re.sub(r"[ \t\r\f\v]+", " ", text or "")).strip()  # paragraphs kept, one newline each
    if len(text) <= n: return text
    s = text[:n]; i = max(s.rfind(". "), s.rfind("! "), s.rfind("? "), s.rfind(".\n"))
    return s[:i + 1] if i > n * .4 else s.rsplit(" ", 1)[0] + "…"


def main():
    wd, countries, cats, files = load("wikidata.json", {}), load("countries.json", {}), load("cats.json", {}), load("files.json", {})
    images, wiki, hist = load("images.json", {}), load("wiki.json", {}), load("history.json", {})
    if not wd: sys.exit("run fetch_instruments.py first")
    for q in NOT_INSTRUMENT: wd.pop(q, None)
    for q in [q for q, o in wd.items() if re.match(r"^Q\d+$", o["name"]) or o["name"].casefold() in NOT_NAMES]: wd.pop(q)  # no English name, or a whole class

    # names -> instrument, for the Commons categories that aren't any instrument's own
    # in tiers: its Commons category, its Wikipedia title, its name, its other names. "Flute" is another name of 99
    # instruments but the Wikipedia title of one: the first tier that has the name decides, and among several in one tier
    # (not other names, which must be unique) the one with an article, then the oldest Wikidata item, the general one
    tiers = [defaultdict(set) for _ in range(4)]
    for q, o in wd.items():
        for t, ns in enumerate(([o["cat"]], [o["wiki"]], [o["name"]], o["alias"])):
            for n in ns:
                if n and not re.match(r"^Q\d+$", n): tiers[t][sing(n)].add(q)
    _who = {}
    def who(k):
        if k in _who: return _who[k]
        r = None
        for t, d in enumerate(tiers):
            qs = d.get(k)
            if not qs: continue
            if len(qs) == 1 or t < 3: r = sorted(qs, key=lambda q: (not wd[q]["wiki"], int(q[1:])))[0]
            break
        _who[k] = r; return r
    # demonyms -> a present-day country, for "a Japanese zither" when Wikidata gives no origin
    dem = {}
    for c, o in countries.items():
        if o.get("state"):
            for d in o["dem"]:
                if len(d) > 3 and d[0].isupper(): dem.setdefault(d, c)
    for d, name in HAND.get("demonyms", {}).items():
        c = next((k for k, o in countries.items() if o["name"] == name and o.get("state")), None)
        if c: dem[d] = c
    STATE = {o["name"]: c for c, o in countries.items() if o.get("state") and len(o["name"]) > 3}
    STATES = re.compile(r"\b(?:from|in|of)\s+(?:the\s+)?(?:[\w'-]+\s+){0,3}?(" + "|".join(sorted(map(re.escape, STATE), key=len, reverse=True)) + r")\b") if STATE else None
    DEM = re.compile(r"(?<![A-Za-z-])(?<!Latin )(?<!African )(" + "|".join(sorted(map(re.escape, dem), key=len, reverse=True)) + r")(?![A-Za-z-])") if dem else None

    # each audio file -> the instruments it is a recording of
    rec = defaultdict(dict)  # q -> file -> how it was found
    for q, o in wd.items():
        for f in o["audio"]: rec[q][f] = "wd"
    # an instrument's name in a file's title, for files in categories that name no one instrument ("Sounds of percussion
    # instruments"): the longest name found, if only one instrument has it
    title_names = sorted(((k, who(k)) for k in {k for d in tiers for k in d} if len(k) >= 4 and who(k)), key=lambda x: -len(x[0]))
    def by_title(f):
        t = " " + " ".join(sing(w) for w in fold(bare(f)).split()) + " "
        for k, q in title_names:
            if " " + k + " " in t: return q
        return None
    unmatched = 0
    for cat, c in cats.items():
        if not c["files"]: continue
        q = who(cat_key(cat))
        if not q:
            for f in c["files"]:
                q = by_title(f)
                if q: rec[q].setdefault(f, "title")
                else: unmatched += 1
            continue
        for f in c["files"]: rec[q].setdefault(f, "cat")
    # files whose Commons description says what they depict, and files found by their categories
    for f, qs in load("depicts.json", {}).items():
        for q in qs:
            if q in wd: rec[q].setdefault(f, "dep")
    own = defaultdict(set)
    for q, o in wd.items():
        if o["cat"]: own[o["cat"]].add(q)
    for f, cs in load("wdcat_files.json", {}).items():
        qs = set()
        for c in cs:
            m = own.get(c, set())
            if len(m) == 1: qs |= m
            elif who(cat_key(c)): qs.add(who(cat_key(c)))
        for q in qs: rec[q].setdefault(f, "cat")

    def usable(f):
        i = files.get(f) or {}
        if i.get("missing") or not re.match(r"(audio/|application/ogg)", i.get("mime", "")) or "midi" in i.get("mime", ""): return None
        code = lic(i.get("lic", ""))
        if not allowed(code) or i.get("restrict"): return None
        if PRONOUNCE.match(f) or NOT_SOUND.search(f + " " + i.get("desc", "")[:200]) or "wm:" + f in DROP or DROP_RE.search(f): return None
        if i.get("dur") and i["dur"] < 1.0: return None
        return code, i

    chosen = {}
    for q, fs in rec.items():
        rows = []
        name_words = {sing(w) for w in [wd[q]["name"]] + wd[q]["alias"] if w}
        for f, via in fs.items():
            u = usable(f)
            if not u: continue
            code, i = u
            t = fold(bare(f))
            score = (0 if via in ("wd", "dep") else 1, 0 if SHOWCASE.search(t) or any(n and n in t for n in name_words) else 1,
                     0 if 3 <= (i.get("dur") or 30) <= 240 else 1, i.get("dur") or 999)
            rows.append((score, f, code, i))
        rows.sort(key=lambda r: r[0])
        # one recordist shouldn't fill an instrument
        out, per_by = [], Counter()
        for score, f, code, i in rows:
            by = i.get("by", "")
            if per_by[by] >= 4: continue
            per_by[by] += 1; out.append((f, code, i))
            if len(out) >= PER: break
        if out: chosen[q] = out
    # a file found under two instruments goes to the one that names it, else to the more specific category's
    owner = defaultdict(list)
    for q, l in chosen.items():
        for f, _, _ in l: owner[f].append(q)
    for f, qs in owner.items():
        if len(qs) < 2: continue
        t = fold(bare(f)); keep = [q for q in qs if sing(wd[q]["name"]) in t] or [q for q in qs if rec[q].get(f) in ("wd", "dep")] or qs[:1]
        for q in qs:
            if q not in keep[:1]: chosen[q] = [r for r in chosen[q] if r[0] != f]
    chosen = {q: l for q, l in chosen.items() if l}

    # Freesound and YouTube: found by the instrument's name, so the name has to be in the title (or a Freesound tag), and
    # a sound found under two names goes to the longest name it has ("tin whistle" over "whistle")
    fsr, ytr, emb = load("freesound.json", {}), load("youtube.json", {}), load("embeddable.json", {})
    def has(text, name): return " %s " % fold(name) in " %s " % fold(text)
    cand = defaultdict(list)  # sound -> [(name length, q, row)]
    for q, l in fsr.items():
        if q not in wd: continue
        name, elec = wd[q]["name"], sorted(wd[q]["hs"], key=hs_key)[-1][:1] == "5"
        for x in l:
            code, text = fs_lic(x.get("license")), (x.get("name") or "") + " " + " ".join(t.replace("-", " ") for t in x.get("tags") or [])
            if not allowed(code) or not x.get("mp3") or not has(text, name) or len(fold(name)) < 4: continue  # "se", "ko": too short to search for
            if elec and not has(x.get("name") or "", name): continue  # electronic: the sound's own title has to name it, not just a tag
            if "guitar" in fold(text) and "guitar" not in fold(name): continue  # "guitar flageolets": harmonics, not the flute
            words = text + " " + (x.get("description") or "")[:300]
            if FS_BAD.search(words) or (FS_SYNTH.search(words) and not elec) or not FS_GOOD.search(words): continue
            if "url:" + x["mp3"] in DROP: continue
            title = tidy(re.sub(r"\.(wav|mp3|ogg|flac|aiff?|m4a)$", "", x.get("name") or "", flags=re.I)) or cap(name)
            note = cut(re.sub(r"<[^>]+>", " ", x.get("description") or ""), 160)
            ex = {"d": round(x["duration"], 1)} if x.get("duration") else {}
            if note and fold(note) != fold(title): ex["note"] = note
            cand["fs" + str(x["id"])].append((len(name), q, ["url:" + x["mp3"], title, (x.get("username") or "Freesound member")[:70], code, x.get("url") or "https://freesound.org/s/%s/" % x["id"], "recorded", ex]))
    need_embed = set()
    for q, l in ytr.items():
        if q not in wd: continue
        name = wd[q]["name"]
        if len(fold(name)) < 4: continue
        ok = [v for v in l if has(v[1], name) and not YT_SKIP.search(v[1]) and 15 <= mmss(v[3]) <= 600]
        ok.sort(key=lambda v: 0 if YT_TRUST.search(v[2]) else 1)
        for vid, t, ch, ln in ok[:YT_PER + 1]:
            need_embed.add(vid)
            if emb.get(vid) is not True or "yt:" + vid in DROP: continue
            cand["yt" + vid].append((len(name), q, ["yt:" + vid, tidy(t), ch[:70] or "YouTube", "embed", "https://www.youtube.com/watch?v=" + vid, "recorded", {}]))
    more = defaultdict(list)
    for k, l in cand.items():
        _, q, row = max(l, key=lambda c: c[0])
        more[q].append(row)
    for q in list(more):
        fs = [r for r in more[q] if r[0].startswith("url:")]
        per_by, keep = Counter(), []
        for r in fs:
            if per_by[r[2]] >= 2: continue
            per_by[r[2]] += 1; keep.append(r)
        more[q] = keep[:FS_PER] + [r for r in more[q] if r[0].startswith("yt:")][:YT_PER]
    for q in more:
        if more[q]: chosen.setdefault(q, [])

    # where each comes from
    by_name = {}
    for c, x in countries.items(): by_name.setdefault(x["name"], c)
    def origin(q, o):
        if o["name"].casefold() in HAND_ORIGIN:  # a hand fix: where it is from, or "" for nowhere in particular
            return [by_name[n] for n in HAND_ORIGIN[o["name"].casefold()] if n in by_name], "hand"
        cs = [c for c in o["origin"] if c in countries] or [c for c in o["country"] if c in countries]
        how = "wd" if cs else ""
        if not cs and DEM:
            w = wiki.get(o["wiki"], {}).get("text", "") if o["wiki"] else ""
            # what the first sentence says, without its brackets (pronunciations, "Spanish: bongó"): "a Japanese zither",
            # "a box-lyre from Ethiopia", "developed in Spain"; not where a word comes from ("the Spanish word for")
            first = re.sub(r"\([^()]*\)", " ", re.split(r"(?<=[.!?])\s+(?=[A-Z])", w)[0] if w else o["desc"])
            hits = [(m.start(), dem[m.group(1)]) for m in DEM.finditer(first) if not re.match(r"\s*(word|name|term|language|pronunciation)\b|:", first[m.end():])]
            hits += [(m.start(), STATE[m.group(1)]) for m in STATES.finditer(first)] if STATES else []
            if hits: cs, how = [min(hits)[1]], "text"
        return cs[:3], how

    # the tree
    tree = defaultdict(lambda: defaultdict(list))
    info = {}
    for q in chosen:
        o = wd[q]; hs = sorted(o["hs"], key=hs_key)[-1]
        fam = hs[:1]
        if fam not in FAMILIES: continue
        gp, gname = group_of(hs)
        tree[fam][gname or fam].append(q)
        cs, how = origin(q, o)
        y = when_of(o["when"])
        info[q] = {"hs": hs, "fam": fam, "grp": gname or FAMILIES[fam][0], "cs": cs, "how": how, "y": y}
    names = Counter(cap(wd[q]["name"]) for q in info)

    def sunflower(n):
        gold = math.pi * (3 - math.sqrt(5)); pts = [(LEAF * 2.6 * math.sqrt(i + .5) * math.cos(i * gold), LEAF * 2.6 * math.sqrt(i + .5) * math.sin(i * gold)) for i in range(n)]
        return pts, (max(math.hypot(x, y) for x, y in pts) + LEAF * 1.8 if pts else LEAF)
    def pack(radii, gap):
        order = sorted(range(len(radii)), key=lambda i: -radii[i]); placed = []; pos = [None] * len(radii)
        for i in order:
            r = radii[i]
            if not placed: pos[i] = (0.0, 0.0); placed.append((0.0, 0.0, r)); continue
            a, step = 0.0, max(1.0, r * .15)
            while True:
                d = step * a / (2 * math.pi) * 2.2; x, y = d * math.cos(a), d * math.sin(a)
                if all((x - px) ** 2 + (y - py) ** 2 >= (r + pr + gap) ** 2 for px, py, pr in placed): break
                a += max(.02, min(.5, step / max(d, 1)))
            pos[i] = (x, y); placed.append((x, y, r))
        cx = sum(p[0] for p in pos) / len(pos); cy = sum(p[1] for p in pos) / len(pos)
        pos = [(x - cx, y - cy) for x, y in pos]
        return pos, max(math.hypot(x, y) + r for (x, y), r in zip(pos, radii))

    fam_layouts = []
    for fam in sorted(tree):
        grps = []
        for gp in sorted(tree[fam], key=lambda g: -len(tree[fam][g])):
            qs = sorted(tree[fam][gp], key=lambda q: fold(wd[q]["name"]))
            pts, R = sunflower(len(qs)); grps.append((gp, qs, pts, R))
        pos, R = pack([g[3] for g in grps], LEAF * 3)
        fam_layouts.append((fam, grps, pos, R))
    fpos, RR = pack([f[3] for f in fam_layouts], LEAF * 10)
    scale = 1000 / (2 * RR); s_ = lambda v: round(v * scale + 500, 1)

    nodes = [["i", "Instruments", "", 500, 500, "#b5862f", 0, -1, "", "", round(RR * scale, 1)]]
    chunks = defaultdict(dict); ci, inch = 0, 0; total = 0; need_hist = []
    for (fam, grps, gpos, fR), (fx, fy) in zip(fam_layouts, fpos):
        fname, col, fnote = FAMILIES[fam]
        fid = "h" + fam
        nodes.append([fid, fname, "i", s_(fx), s_(fy), col, 0, -1, fnote, "family", round(fR * scale, 1)])
        for (gp, qs, pts, gR), (gx, gy) in zip(grps, gpos):
            single = gp == fam  # instruments only numbered by their family: straight in the family's circle
            gname = fname if single else gp
            gid = "g" + re.sub(r"\W", "", gname.lower())[:24]
            first = min((p for p, n in GROUPS if n == gname), key=len, default="")
            if not single: nodes.append([gid, gname, fid, s_(fx + gx), s_(fy + gy), col, 0, -1, "Hornbostel-Sachs " + first + (" and the numbers under it" if first else ""), "", round(gR * scale, 1)])
            for q, (px, py) in zip(qs, pts):
                o, a = wd[q], info[q]
                name = cap(o["name"])
                if names[name] > 1 and o["desc"]: name = "%s (%s)" % (name, o["desc"][:40])
                if inch >= CHUNK: ci += 1; inch = 0
                cnames = [countries[c]["name"] for c in a["cs"]]
                conts = sorted({CONTINENT.get(n) or (countries[c]["cont"][0] if countries[c]["cont"] else "") for c, n in zip(a["cs"], cnames)} - {""})
                cnames = [SHORT.get(n, n) for n in cnames]
                f = ["fam:" + fname, "grp:" + a["grp"]] + ["cont:" + x for x in conts] + ["country:" + x for x in cnames] + (["era:" + era(a["y"])] if a["y"] is not None else [])
                rows = []
                for fn, code, i in chosen[q]:
                    title = tidy(bare(fn))
                    desc = cut(i.get("desc", ""), 160)
                    x = {}
                    if desc and fold(desc) != fold(title): x["note"] = desc
                    if i.get("dur"): x["d"] = i["dur"]
                    rows.append(["wm:" + fn, title, cut(i.get("by", ""), 70) or "Unknown", code, "https://commons.wikimedia.org/wiki/File:" + urllib.parse.quote(fn.replace(" ", "_")), "recorded", x])
                rows += more.get(q, [])
                ab = {"q": q, "hs": a["hs"], "fam": fname, "grp": a["grp"]}
                if o["desc"]: ab["desc"] = o["desc"]
                if cnames: ab["from"] = cnames; ab["how"] = a["how"]
                if a["y"] is not None: ab["when"] = when_text(a["y"])
                img = o["img"][0] if o["img"] else ""
                im = images.get(img) or {}
                if im.get("thumb"):
                    ab["img"] = {"u": im["thumb"], "w": im.get("w"), "h": im.get("h"), "by": cut(im.get("by", ""), 80) or "Unknown", "lic": lic(im.get("lic", "")) or im.get("lic", ""), "f": img}
                w = wiki.get(o["wiki"], {}) if o["wiki"] else {}
                if w.get("text"):
                    ab["text"] = cut(w["text"], 900); ab["wiki"] = w.get("title") or o["wiki"]
                    need_hist.append(o["wiki"])
                    h = hist.get(o["wiki"], "")
                    if h: ab["hist"] = cut(h, 1400)
                chunks[ci]["@" + q] = ab
                chunks[ci][q] = rows; inch += 1; total += len(rows)
                nodes.append([q, name, fid if single else gid, s_(fx + gx + px), s_(fy + gy + py), "", len(rows), ci, "", ", ".join(cnames), 0,
                              " ".join(t.replace(" ", "_") for t in f)])

    os.makedirs(os.path.join(OUT, "items"), exist_ok=True)
    for fn in os.listdir(os.path.join(OUT, "items")): os.remove(os.path.join(OUT, "items", fn))
    js = lambda v: json.dumps(v, ensure_ascii=False, separators=(",", ":"))
    with open(os.path.join(OUT, "nodes.js"), "w", encoding="utf-8", newline="\n") as f:
        f.write("// Instruments: built by scripts/realms/build_instruments.py. node: [id, name, parent, x, y, colour, items, chunk, note, where it comes from, circle radius, filter tokens]\n")
        f.write('(window.EN_REALM_DATA = window.EN_REALM_DATA || {})["instruments"] = {"title":"Instruments","pack":%s,"nodes":[\n' % js({"leaf": round(LEAF * scale, 2)}))
        f.write(",\n".join(js(n) for n in nodes)); f.write("\n]};\n")
    for i, rows in chunks.items():
        with open(os.path.join(OUT, "items", "%d.js" % i), "w", encoding="utf-8", newline="\n") as f:
            f.write("// item: [play, title, by, license, credit url, kind, extra]; \"@\" + id: what the panel shows about the instrument\n")
            f.write('(window.EN_REALM_ITEMS = window.EN_REALM_ITEMS || {})["instruments/%d"] = {\n' % i)
            f.write(",\n".join(js(k) + ":" + js(v) for k, v in rows.items())); f.write("\n};\n")
    json.dump(sorted(set(need_hist)), open(os.path.join(RAW, "need_history.json"), "w", encoding="utf-8"), ensure_ascii=False)
    json.dump(sorted(need_embed), open(os.path.join(RAW, "need_embed.json"), "w", encoding="utf-8"))
    src = Counter(r[0].split(":")[0] for c in chunks.values() for k, l in c.items() if k[0] != "@" for r in l)
    print("by source:", dict(src), "| instruments:", sum(1 for c in chunks.values() for k in c if k[0] == "@"), "| videos to check:", len(need_embed) - sum(1 for v in need_embed if v in emb))

    n_inst = len(info); fams = Counter(FAMILIES[a["fam"]][0] for a in info.values())
    print("instruments", n_inst, "recordings", total, "chunks", len(chunks), "; files in unmatched categories", unmatched)
    print("by family:", ", ".join(f"{k}: {v}" for k, v in fams.most_common()))
    print("with a photo", sum(1 for k, v in chunks.items() for kk, vv in v.items() if kk[0] == "@" and "img" in vv),
          "with an origin", sum(1 for a in info.values() if a["cs"]), "(from the article text", sum(1 for a in info.values() if a["how"] == "text"), ")",
          "with a date", sum(1 for a in info.values() if a["y"] is not None), "with a history section", sum(1 for k, v in chunks.items() for kk, vv in v.items() if kk[0] == "@" and "hist" in vv))
    size = sum(os.path.getsize(os.path.join(OUT, "items", f)) for f in os.listdir(os.path.join(OUT, "items")))
    print("nodes.js", os.path.getsize(os.path.join(OUT, "nodes.js")), "bytes; items", size, "bytes")


if __name__ == "__main__":
    main()
