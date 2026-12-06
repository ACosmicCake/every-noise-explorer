"""Build the Languages and voices realm from work/realms/languages/ (see fetch_languages.py) into data/realms/languages/:

    nodes.js       a world map of the languages that have a recording, placed by Glottolog's coordinates and coloured by
                   family (every other known language is a faint dot behind them); below it the IPA chart, consonants
                   and vowels, and a row of voice techniques
    items/<n>.js   up to 4 recordings per language, loaded when a language is opened

    python scripts/realms/build_languages.py

Per language: a person speaking it (Wikitongues), a sentence read aloud (Tatoeba), then single words (Lingua Libre).
A language's identity comes from the source's own code (Wikitongues' and Tatoeba's ISO 639-3 codes, Lingua Libre's
category code), never from a title. Hand fixes: scripts/realms/hand_picked.json under "languages" ("drop": play ids).
"""
import colorsys, csv, hashlib, json, math, os, re, sys, urllib.parse
from collections import Counter, defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
RAW = os.path.join(ROOT, "work", "realms", "languages")
OUT = os.path.join(ROOT, "data", "realms", "languages")
CHUNK = 120     # languages per items file
W, H = 1000, 500  # the map: longitude -180..180 across, latitude 85..-60 down
MACRO = {"ara": "arb", "swa": "swh", "fas": "pes", "per": "pes", "uzb": "uzn", "pus": "pbu", "msa": "zsm", "zho": "cmn", "chi": "cmn",
         "est": "ekk", "lav": "lvs", "nep": "npi", "ori": "ory", "sqi": "als", "aze": "azj", "mon": "khk", "kur": "kmr", "grn": "gug",
         "que": "quy", "aym": "ayr", "kok": "gom", "raj": "mwr", "yid": "ydd", "orm": "gaz", "kau": "knc", "ful": "fuv", "kon": "kng",
         "zza": "diq", "lah": "pnb", "mlg": "plt", "hmn": "hnj", "iku": "ike", "ipk": "esk", "cre": "crk", "oji": "ojg", "nor": "nob",
         "srd": "sro", "bik": "bcl", "luy": "lus", "zap": "zab", "gon": "gno", "kpe": "xpe", "mwr": "mwr", "sw": "swh"}  # macrolanguage -> the language most speak


def read_js_json(path):
    s = open(path, encoding="utf-8").read()
    return json.loads(s[s.index("=") + 1:].strip().rstrip(";"))


PLAY = read_js_json(os.path.join(ROOT, "data", "realms", "licenses.js"))["play"]
def allowed(code): return bool(code) and PLAY.get(code.split("@")[0]) is True
HAND = {}
hp = os.path.join(ROOT, "scripts", "realms", "hand_picked.json")
if os.path.exists(hp): HAND = json.load(open(hp, encoding="utf-8")).get("languages", {})
DROP = set(HAND.get("drop", []))


def raw(name, default=None):
    p = os.path.join(RAW, name)
    return json.load(open(p, encoding="utf-8")) if os.path.exists(p) else default


def jsonl(name):
    p = os.path.join(RAW, name); out = []
    if os.path.exists(p):
        for line in open(p, encoding="utf-8"):
            try: out.append(json.loads(line))
            except Exception: pass
    return out


def lic(s):  # a license as Commons, Wikitongues or Tatoeba writes it -> "cc-by-sa@4.0"
    s = (s or "").strip(); low = s.lower()
    if not s: return ""
    if low in ("cc0", "cc0 1.0", "cc-0") or low.startswith("cc0"): return "cc0"
    if low.startswith("public domain") or low in ("pd", "pd-self", "pd-user") or low.startswith("pd-"): return "pd"
    m = re.match(r"cc[ -]?(by(?:[ -](?:nc|sa|nd))*)[ -]?([\d.]+)?", low)
    if m: return "cc-" + m.group(1).replace(" ", "-") + ("@" + m.group(2) if m.group(2) else "")
    return ""


def file_of(title): return title[5:] if title.startswith("File:") else title
def commons_page(title): return "https://commons.wikimedia.org/wiki/" + urllib.parse.quote(("File:" + file_of(title)).replace(" ", "_"))
def is_media(mime): return mime.startswith("audio/") or mime in ("video/webm", "video/ogg", "application/ogg")


def colour(i, key):  # the biggest families get spread-out hues; the rest a hue from their name
    if i < 24: h = (i * 0.618034) % 1
    else: h = int(hashlib.md5(key.encode()).hexdigest()[:6], 16) / 0xFFFFFF
    r, g, b = colorsys.hls_to_rgb(h, .55, .55)
    return "#%02x%02x%02x" % (round(r * 255), round(g * 255), round(b * 255))


def main():
    glotto = list(csv.DictReader(open(os.path.join(RAW, "languages.csv"), encoding="utf-8")))
    by_id = {r["ID"]: r for r in glotto}
    signed = lambda r: r["Family_ID"] == "sign1238" or r["ID"] == "sign1238" or "sign language" in r["Name"].lower()
    langs = {r["ID"]: r for r in glotto if r["Level"] == "language" and not signed(r)}  # no sign languages: this realm is the sound of speech
    by_iso = {r["ISO639P3code"]: r["ID"] for r in langs.values() if r["ISO639P3code"]}
    def gid(code):  # an ISO code (or a macrolanguage's) -> a Glottolog language id
        code = (code or "").strip().lower()
        return by_iso.get(code) or by_iso.get(MACRO.get(code, ""))
    speakers = raw("speakers.json", {})
    items = defaultdict(list)  # glottolog id -> [item rows]
    src = Counter()

    # Wikitongues: a person speaking, the license Wikitongues gives the video
    wt_lang = raw("wt_languages.json", {}); wt_commons = raw("wt_commons.json", {})
    def text(x): return (x.get("url") or "") if isinstance(x, dict) else str(x or "")  # some fields are links: {"url": ...}
    for v in raw("wt_videos.json", []):
        a = {k: text(x) if k != "featured_languages" else x for k, x in v["acf"].items()}
        if a.get("public_status") != "Public": continue
        own = a.get("video_license") == "Protected Copyright"  # in copyright: plays only as Wikitongues' own YouTube upload, in YouTube's player
        code = "embed" if own else lic({"Public Domain": "pd"}.get(a.get("video_license"), a.get("video_license")))
        if not allowed(code): continue
        play, extra = None, {}
        m = re.search(r"/wiki/(File:[^?#]+)", a.get("wikimedia_commons_link") or "")
        if m and not own:
            t = urllib.parse.unquote(m.group(1)).replace("_", " "); info = wt_commons.get(t)
            if info and is_media(info.get("mime", "")) and not info.get("restrict"):
                play = "wm:" + file_of(t); code = lic(info.get("lic")) or code
        if not play:
            yt = a.get("youtube_id") or ""
            if not yt:
                m = re.search(r"(?:youtu\.be/|v=)([\w-]{11})", a.get("youtube_link") or "")
                yt = m.group(1) if m else ""
            if yt: play = "yt:" + yt
        if not play or play in DROP or not allowed(code): continue
        title = re.sub(r"\s+", " ", a.get("video_custom_title") or a.get("video_title") or v["slug"]).strip()
        for lid in a.get("featured_languages") or []:
            g = gid((wt_lang.get(str(lid)) or {}).get("slug"))
            if g and not any(it[0] == play for it in items[g]):
                items[g].append([play, title, "Wikitongues", code, v["link"], "recorded", {"src": "wt"}]); src["wikitongues"] += 1

    # Tatoeba: sentences read aloud
    audio = {}
    tsv = os.path.join(RAW, "tatoeba_audio.tsv")
    if os.path.exists(tsv):
        for row in csv.reader(open(tsv, encoding="utf-8"), delimiter="\t"):
            if len(row) >= 4: audio.setdefault(row[0], row)  # sentence id, audio id, username, license, attribution url
    for r in jsonl("tatoeba.jsonl"):
        g = gid(r["iso"]); n = 0
        if not g: continue
        for s in r["rows"]:
            a = audio.get(str(s["id"]))
            if not a: continue
            code = lic(a[3])
            play = "url:https://tatoeba.org/audio/download/" + a[1]
            if not allowed(code) or play in DROP or len(s["text"]) > 90: continue
            items[g].append([play, "“%s”" % s["text"], a[2], code, "https://tatoeba.org/sentences/show/%s" % s["id"], "recorded", {"src": "tatoeba"}])
            src["tatoeba"] += 1; n += 1
            if n >= 1: break

    # Sounds of Language: a speaker reading a short text, in YouTube's own player (the channel's videos, embedded, never downloaded)
    for v in raw("sol_videos.json", []):
        g = gid(v.get("iso"))
        if g: items[g].append(["yt:" + v["id"], "A speaker reading (%s)" % v["title"], "Sounds of Language", "embed", "https://www.youtube.com/watch?v=" + v["id"], "recorded", {"src": "sol"}])

    # The UCLA Phonetics Lab Archive (CC BY-NC 2.0): stories and conversations first; a word list only where there is nothing longer
    KINDS_UCLA = {"story": "A story", "conversation": "A conversation", "passage": "A passage read aloud", "word-list": "A word list"}
    OLD_ISO = {"hrv": "hbs", "srp": "hbs", "nob": "nor", "nno": "nor", "ajp": "apc", "est": "ekk", "nep": "npi"}  # the archive's codes for what Glottolog counts as one language
    for r in jsonl("ucla.jsonl"):
        g = gid(OLD_ISO.get(r["iso"], r["iso"]))
        if not g: continue
        for x in r["rows"]:
            f = x["mp3"].rsplit("/", 1)[-1]
            m = re.search(r"_(story|conversation|passage|word-list)_(\d{4})?", f)
            if not m: continue  # vowels, ear training, songs: not speech
            c = x["cells"] + [""] * 4
            words = re.match(r"(\d+)\s*-\s*(\d+)$", c[2]) if m.group(1) == "word-list" else None
            title = KINDS_UCLA[m.group(1)] + (", %d words" % (int(words.group(2)) - int(words.group(1)) + 1) if words else "") + (" (%s)" % m.group(2) if m.group(2) else "")
            note = c[3] if not c[3].lower().startswith("speaker origin unknown; dialect unspecified") else ""
            # the site's own MP3 links give Git LFS pointers, not audio; GitHub serves the file itself from the site's repository
            audio = x["mp3"].replace("https://archive.phonetics.ucla.edu/", "https://media.githubusercontent.com/media/ucla-humanities/uclaphoneticsarchive.github.io/main/")
            if "url:" + audio in DROP: continue  # checked and gone (hand_picked.json)
            items[g].append(["url:" + audio, title, "UCLA Phonetics Lab Archive", "cc-by-nc@2.0", "https://archive.phonetics.ucla.edu/" + r["page"], "recorded",
                             {"src": "uclaw" if m.group(1) == "word-list" else "ucla", **({"note": note} if note else {})}])

    # Lingua Libre's phrases and sentences (three words or more), read by its speakers
    UNKIND = re.compile(r"\b(fag+(ot)?s?|nigg(er|a)s?|retard(ed|s)?|cunts?|sluts?|whores?|rap(e|ist|ed)|porn\w*|sex\w*|fuck\w*|shit\w*|dicks?|cocks?|puss(y|ies)|bitch\w*|kikes?|spics?|chinks?|trann(y|ies)|dykes?|wank\w*|twats?|bastards?|nazis?|penis\w*|vagina\w*|anus|anal|orgasm\w*|masturbat\w*|erotic\w*|nude\w*|naked)\b", re.I)
    for r in jsonl("ll_phrases.jsonl"):
        g = gid(r["cat"].rsplit("-", 1)[-1])
        if not g: continue
        for x in r["rows"]:
            code = lic(x.get("lic")); play = "wm:" + file_of(x["t"])
            if not allowed(code) or play in DROP or not is_media(x.get("mime", "")) or x.get("restrict") or UNKIND.search(x["w"]): continue
            if x.get("dur") and not (1 <= x["dur"] <= 30): continue
            items[g].append([play, "“%s”" % re.sub(r"\s*\(Q\d+\)$", "", x["w"]), x["spk"] or x.get("by", ""), code, commons_page(x["t"]), "recorded", {"src": "llp"}])

    # Lingua Libre: single words, different speakers
    for r in jsonl("ll.jsonl"):
        g = gid(r["cat"].rsplit("-", 1)[-1]); n = 0
        if not g: continue
        for x in r["rows"]:
            code = lic(x.get("lic")); play = "wm:" + file_of(x["t"])
            if not allowed(code) or play in DROP or not is_media(x.get("mime", "")) or x.get("restrict"): continue
            items[g].append([play, "“%s”" % re.sub(r"\s*\(Q\d+\)$", "", x["w"]), x["spk"] or x.get("by", ""), code, commons_page(x["t"]), "recorded", {"src": "ll"}])
            src["lingualibre"] += 1; n += 1
            if n >= 2: break

    # Commons "<Language> pronunciation": words, for big languages the sources above miss
    for r in jsonl("pron.jsonl"):
        g = gid(r["iso"]); n = 0
        if not g or any(it[6]["src"] in ("wt", "ll") for it in items[g]): continue
        for x in r["rows"]:
            code = lic(x.get("lic")); play = "wm:" + file_of(x["t"])
            if not allowed(code) or play in DROP or not is_media(x.get("mime", "")) or x.get("restrict"): continue
            if x.get("dur") and not (0.3 <= x["dur"] <= 60): continue
            w = re.sub(r"\.\w+$", "", file_of(x["t"]))
            w = re.sub(r"^LL-Q\d+ \([^)]*\)-[^-]+-", "", w)
            w = re.sub(r"^[A-Za-z]{2,3}(?:-[A-Za-z]{2,4})?[-_ ]", "", w).replace("_", " ").strip()  # "mr-शब्द" -> "शब्द"
            if not w or len(w) > 50: continue
            items[g].append([play, "“%s”" % w, x.get("by") or "", code, commons_page(x["t"]), "recorded", {"src": "pron"}])
            src["commons words"] += 1; n += 1
            if n >= 2: break

    for g in list(items):
        rows = items[g]; rows.sort(key=lambda it: {"wt": 0, "sol": 1, "ucla": 2, "tatoeba": 3, "llp": 4, "ll": 5, "uclaw": 6, "pron": 7}[it[6]["src"]])
        if any(it[6]["src"] in ("wt", "sol", "ucla", "tatoeba", "llp") for it in rows):  # a sentence or more: single words only when there is nothing else
            rows = [it for it in rows if it[6]["src"] not in ("ll", "uclaw", "pron")]
        keep, seen_src = [], Counter()
        for it in rows:  # up to 4: one or two people speaking, a sentence or two, else words
            if seen_src[it[6]["src"]] >= (2 if it[6]["src"] not in ("tatoeba", "uclaw") else 1): continue
            keep.append(it); seen_src[it[6]["src"]] += 1
            if len(keep) >= 4: break
        items[g] = keep
    for g in [g for g, rows in items.items() if not rows]: del items[g]  # looked up but nothing found: a faint dot, not a node
    kind = {"wt": "wikitongues", "sol": "sounds of language", "ucla": "ucla stories", "uclaw": "ucla word lists", "tatoeba": "tatoeba", "llp": "lingualibre sentences", "ll": "lingualibre words", "pron": "commons words"}
    for k in kind.values(): src[k] = 0  # the report counts what is kept, not every candidate
    for rows in items.values():
        for it in rows: src[kind[it[6]["src"]]] += 1

    # ---------- the map
    def xy(r):
        lon, lat = float(r["Longitude"]), float(r["Latitude"])
        return round((lon + 180) / 360 * W, 1), round((85 - max(-60, min(85, lat))) / 145 * H, 1)
    def top(r):  # the top family, or the language itself when it is an isolate or unclassified
        return r["Family_ID"] or None
    fam_of = {g: top(langs[g]) for g in items if g in langs and langs[g]["Latitude"]}
    fam_size = Counter(f or "_iso" for f in fam_of.values())
    fam_rank = {f: i for i, (f, _) in enumerate(fam_size.most_common())}
    nodes = [["l", "Languages and voices", "", W / 2, 0, "#7a6fb0", 0, -1, "", "", 0]]
    chunks = defaultdict(dict); ci, inc, total = 0, 0, 0
    def put(nid, rows):
        nonlocal ci, inc, total
        if inc >= CHUNK: ci += 1; inc = 0
        chunks[ci][nid] = [it[:6] + [{k: v for k, v in it[6].items() if k != "src"}] for it in rows]; inc += 1; total += len(rows)
        return ci
    members = defaultdict(list)
    for g, f in fam_of.items(): members[f or "_iso"].append(g)
    for f, gs in sorted(members.items(), key=lambda x: -len(x[1])):
        pts = [xy(langs[g]) for g in gs]
        cx_, cy_ = sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)
        name = by_id[f]["Name"] if f != "_iso" and f in by_id else "Isolates and unclassified"
        fid = "f" + (f if f != "_iso" else "iso"); col = colour(fam_rank[f], f)
        nodes.append([fid, name, "l", round(cx_, 1), round(cy_, 1), col, 0, -1, "", "family" if f != "_iso" else "isolates", 0])
        for g in sorted(gs, key=lambda g: -speakers.get(langs[g]["ISO639P3code"], 0)):
            r = langs[g]; x, y = xy(r); sp = speakers.get(r["ISO639P3code"], 0)
            c = put("L" + g, items[g])
            nodes.append(["L" + g, r["Name"], fid, x, y, "", len(items[g]), c, "", r["ISO639P3code"] or g, max(1, round(math.log10(sp + 10), 2))])

    # ---------- the IPA chart, under the map
    ipa = raw("ipa.json", {})
    COLS = ["Bilabial", "Labiodental", "Dental", "Alveolar", "Postalveolar", "Retroflex", "Palatal", "Velar", "Uvular", "Pharyngeal", "Glottal"]
    ROWS = ["Plosive", "Nasal", "Trill", "Tap or flap", "Fricative", "Lateral fricative", "Approximant", "Lateral approximant", "Click", "Implosive", "Ejective"]
    VCOLS = {"Front": 0, "Central": 1, "Back": 2}
    VROWS = ["Close", "Near-close", "Close-mid", "Mid", "Open-mid", "Near-open", "Open"]
    nodes.append(["ipa", "Sounds of speech (IPA)", "l", 500, 532, "#c06a8a", 0, -1, "", "", -1])
    nodes.append(["ipac", "Consonants", "ipa", 330, 562, "#c06a8a", 0, -1, "", "", -1])
    nodes.append(["ipav", "Vowels", "ipa", 800, 562, "#d08a5a", 0, -1, "", "", -1])
    for name, x in sorted(ipa.items(), key=lambda kv: (kv[1]["row"], kv[1]["col"])):
        if not x.get("file"): continue
        code = lic(x.get("lic"))
        if not allowed(code) or ("wm:" + file_of(x["file"])) in DROP: continue
        voiced = name.lower().startswith("voiced")
        if x["col"] in VCOLS:
            rounded = " rounded" in name and "unrounded" not in name; vr = VROWS.index(x["row"])
            px = 700 + VCOLS[x["col"]] * 95 + vr * 9 + (16 if rounded else 0); py = 575 + vr * 26; parent = "ipav"
        else:
            px = 70 + COLS.index(x["col"]) * 50 + (16 if voiced else 0); py = 575 + ROWS.index(x["row"]) * 17; parent = "ipac"
        rows = [["wm:" + file_of(x["file"]), "[%s] %s" % (x["sym"], name), x.get("by") or re.sub(r"~\w+$", "", x.get("uploader") or ""), code, commons_page(x["file"]), "recorded", {"src": "ipa"}]]
        c = put("i" + hashlib.md5(name.encode()).hexdigest()[:8], rows)
        nodes.append([list(chunks[c])[-1], x["sym"], parent, round(px, 1), round(py, 1), "", 1, c, "", name, -1])
        src["ipa"] += 1

    # ---------- voice techniques, a row under the chart
    voices = raw("voices.json", {})
    nodes.append(["voice", "Voices", "l", 500, 540, "#5a9ab0", 0, -1, "", "", 0])
    JUNK = re.compile(r"\bremix\b|compilation|reaction|asmr|tutorial", re.I)
    for i, (label, files) in enumerate(voices.items()):
        rows = []
        for f in sorted(files, key=lambda f: (not f.get("mime", "").startswith("audio/"), -(f.get("dur") or 0) if 5 <= (f.get("dur") or 0) <= 300 else 1e9)):
            code = lic(f.get("lic")); play = "wm:" + file_of(f["t"])
            if not allowed(code) or play in DROP or not is_media(f.get("mime", "")) or f.get("restrict") or JUNK.search(f["t"]): continue
            if f.get("dur") and not (3 <= f["dur"] <= 900): continue
            title = re.sub(r"\.\w+$", "", file_of(f["t"])).replace("_", " ")
            rows.append([play, title, f.get("by") or "", code, commons_page(f["t"]), "recorded", {"src": "voice"}])
            if len(rows) >= 6: break
        if not rows: continue
        vid = "v" + re.sub(r"\W", "", label.lower())
        c = put(vid, rows)
        nodes.append([vid, label, "voice", round(110 + i * 98, 1), 560, "", len(rows), c, "", "", .7])
        src["voices"] += len(rows)

    # every other known language: a faint dot, so the map shows where nothing has been found yet
    bg = []
    with_items = {n[0][1:] for n in nodes if n[0].startswith("L")}
    for g, r in langs.items():
        if g in with_items or not r["Latitude"]: continue
        x, y = xy(r); bg += [round(x), round(y)]

    os.makedirs(os.path.join(OUT, "items"), exist_ok=True)
    for f in os.listdir(os.path.join(OUT, "items")): os.remove(os.path.join(OUT, "items", f))
    js = lambda v: json.dumps(v, ensure_ascii=False, separators=(",", ":"))
    with open(os.path.join(OUT, "nodes.js"), "w", encoding="utf-8", newline="\n") as f:
        f.write("// Languages and voices: built by scripts/realms/build_languages.py. node: [id, name, parent, x, y, colour, items, chunk, note, ISO code or IPA name, label weight]\n")
        f.write('(window.EN_REALM_DATA = window.EN_REALM_DATA || {})["languages"] = {"title":"Languages and voices","geo":%s,"nodes":[\n' % js({"w": W, "h": H, "bg": bg}))
        f.write(",\n".join(js(n) for n in nodes)); f.write("\n]};\n")
    for i, rows in chunks.items():
        with open(os.path.join(OUT, "items", "%d.js" % i), "w", encoding="utf-8", newline="\n") as f:
            f.write("// item: [play, title, by, license, credit url, kind, extra]\n")
            f.write('(window.EN_REALM_ITEMS = window.EN_REALM_ITEMS || {})["languages/%d"] = {\n' % i)
            f.write(",\n".join(js(k) + ":" + js(v) for k, v in rows.items())); f.write("\n};\n")

    # coverage, against the goal
    n_lang = sum(1 for n in nodes if n[0].startswith("L"))
    speech = {n[0][1:] for n in nodes if n[0].startswith("L") and any(it[6].get("src") in ("wt", "sol", "ucla", "tatoeba", "llp") for it in items[n[0][1:]])}
    big = [g for g, r in langs.items() if speakers.get(r["ISO639P3code"], 0) >= 1_000_000]
    big_have = sum(1 for g in big if g in with_items)
    size = sum(os.path.getsize(os.path.join(OUT, "items", f)) for f in os.listdir(os.path.join(OUT, "items")))
    print("languages", n_lang, "(with a person speaking or a sentence: %d; only words: %d)" % (len(speech), n_lang - len(speech)), "families", len(members), "items", total, dict(src))
    print("languages with 1 million speakers or more: %d of %d have a recording" % (big_have, len(big)))
    print("nodes.js", os.path.getsize(os.path.join(OUT, "nodes.js")), "bytes; items", size, "bytes in", len(chunks), "files")
    missing = sorted(((speakers.get(langs[g]["ISO639P3code"], 0), langs[g]["Name"], langs[g]["ISO639P3code"]) for g in big if g not in with_items), reverse=True)
    with open(os.path.join(ROOT, "work", "review", "languages_missing.md"), "w", encoding="utf-8", newline="\n") as f:
        f.write("# Languages with 1 million speakers or more and no recording yet\n\n" + "\n".join("- %s (%s): %s speakers" % (n, c, f"{s:,}") for s, n, c in missing) + "\n")


if __name__ == "__main__":
    main()
