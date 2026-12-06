"""Fetch what the Languages and voices realm is built from, into work/realms/languages/. Resumable: every phase skips
what it already has, so run it again to carry on.

    python scripts/realms/fetch_languages.py [phase ...]    phases: glottolog speakers wikitongues lingualibre tatoeba ipa voices pron phrases sol ucla

Sources (each sound keeps its own license and credit; nothing is downloaded but the indexes):
  - Glottolog (CC BY 4.0): every language with its family and coordinates; one 2.5 MB file.
  - Wikidata, through QLever: how many speak each language (P1098), by ISO 639-3 code (P220).
  - Wikitongues: people speaking their language, one video each, with the language and license Wikitongues gives
    it. The video plays from Wikimedia Commons where Wikitongues put it there, otherwise as a YouTube embed.
  - Lingua Libre, on Wikimedia Commons: single words said by speakers of hundreds of languages.
  - Tatoeba: sentences read aloud; the audio license comes from Tatoeba's sentences_with_audio export (6 MB).
  - Sounds of Language (youtube.com/@soundsoflanguage8453): a speaker of each language reading a short text, from
    the channel's public uploads list (one page, no key); played in YouTube's own player.
  - The UCLA Phonetics Lab Archive (CC BY-NC 2.0): field recordings of over 300 languages, stories and word lists,
    from its language index and each language's page (the MP3s play from the archive itself).
  - Wikimedia Commons "<Language> pronunciation": words for big languages the sources above miss.
  - Wikimedia Commons: the recordings of the IPA chart, and voice techniques (throat singing, yodelling, kulning,
    whistled speech, beatboxing, lullabies, ululation, cantu a tenore, speech synthesis).
User-Agent "site-check/1.0", about one request a second.
"""
import bz2, csv, io, json, os, random, re, sys, tarfile, time, urllib.error, urllib.parse, urllib.request
from html import unescape

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, "work", "realms", "languages")
LOG = os.path.join(ROOT, "work", "review", "fetch_languages.log")
UA = "site-check/1.0"
COMMONS = "https://commons.wikimedia.org/w/api.php?format=json&formatversion=2&"
os.makedirs(OUT, exist_ok=True); os.makedirs(os.path.dirname(LOG), exist_ok=True)


def log(*a):
    line = time.strftime("%Y-%m-%d %H:%M:%S ") + " ".join(str(x) for x in a)
    print(line, flush=True)
    with open(LOG, "a", encoding="utf-8") as f: f.write(line + "\n")


_last = [0.0]
pace = {"gap": 1.0, "ok": 0}  # seconds between requests: up on a 429, slowly back down while answers come
def get(url, as_json=True, raw=False, tries=8, headers=None):
    wait = 5
    for n in range(tries):
        gap = time.time() - _last[0]
        if gap < pace["gap"]: time.sleep(pace["gap"] - gap)
        _last[0] = time.time()
        try:
            h = {"User-Agent": UA}; h.update(headers or {})
            with urllib.request.urlopen(urllib.request.Request(url, headers=h), timeout=120) as r: body = r.read()
            pace["ok"] += 1
            if pace["ok"] % 20 == 0: pace["gap"] = max(1.0, pace["gap"] * .9)
            if raw: return body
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


def file_info(titles):  # File: titles -> {title: {mime, dur, lic, by, url}}, 50 at a time
    out = {}
    for i in range(0, len(titles), 50):
        d = commons(action="query", titles="|".join(titles[i:i + 50]), prop="imageinfo", iiprop="extmetadata|mime|size",
                    iiextmetadatafilter="Artist|LicenseShortName|Restrictions|Credit")
        for p in (d or {}).get("query", {}).get("pages", []):
            ii = (p.get("imageinfo") or [{}])[0]; m = ii.get("extmetadata", {})
            if not ii: continue
            out[p["title"]] = {"mime": ii.get("mime", ""), "dur": round(ii.get("duration") or 0, 1), "size": ii.get("size", 0),
                               "lic": (m.get("LicenseShortName") or {}).get("value", ""), "by": strip((m.get("Artist") or {}).get("value", "")),
                               "restrict": (m.get("Restrictions") or {}).get("value", "")}
    return out


# ---------- Glottolog: the languages, their families and where they are spoken
def phase_glottolog():
    if have("languages.csv"): return log("glottolog: have it")
    body = get("https://raw.githubusercontent.com/glottolog/glottolog-cldf/master/cldf/languages.csv", raw=True)
    open(path("languages.csv"), "wb").write(body); log("glottolog:", len(body), "bytes")


# ---------- Wikidata: speakers per ISO code
def phase_speakers():
    if have("speakers.json"): return log("speakers: have them")
    sparql = "PREFIX wdt: <http://www.wikidata.org/prop/direct/> SELECT ?iso (MAX(?n) AS ?sp) WHERE { ?l wdt:P220 ?iso . ?l wdt:P1098 ?n } GROUP BY ?iso"
    d = get("https://qlever.cs.uni-freiburg.de/api/wikidata?" + urllib.parse.urlencode({"query": sparql}), headers={"Accept": "application/sparql-results+json"})
    out = {}
    for b in d["results"]["bindings"]:
        try: out[b["iso"]["value"]] = int(float(b["sp"]["value"]))
        except (KeyError, ValueError): pass
    save("speakers.json", out); log("speakers:", len(out), "languages")


# ---------- Wikitongues: its own records give the language and the license
def phase_wikitongues():
    if not have("wt_videos.json"):
        out = []
        for page in range(1, 60):
            d = get(f"https://wikitongues.org/wp-json/wp/v2/videos?per_page=100&page={page}&_fields=id,slug,link,acf")
            if not d: break
            out += d
        save("wt_videos.json", out); log("wikitongues:", len(out), "videos")
    if not have("wt_languages.json"):
        ids = sorted({l for v in load("wt_videos.json") for l in (v["acf"].get("featured_languages") or [])}); out = {}
        for i in range(0, len(ids), 100):
            for d in get("https://wikitongues.org/wp-json/wp/v2/languages?per_page=100&_fields=id,slug,title&include=" + ",".join(map(str, ids[i:i + 100]))) or []:
                out[str(d["id"])] = {"slug": d["slug"], "title": strip(d["title"]["rendered"])}
        save("wt_languages.json", out); log("wikitongues:", len(out), "languages")
    # the Commons copies: their file data (is it there, how long, the uploader's license)
    vids = load("wt_videos.json"); info = load("wt_commons.json", {})
    titles = []
    for v in vids:
        link = v["acf"].get("wikimedia_commons_link") or ""
        m = re.search(r"/wiki/(File:[^?#]+)", link)
        if m:
            t = urllib.parse.unquote(m.group(1)).replace("_", " ")
            if t not in info: titles.append(t)
    if titles:
        got = file_info(titles)
        for t in titles: info[t] = got.get(t)
        save("wt_commons.json", info)
    log("wikitongues: commons files", sum(1 for x in info.values() if x), "of", len(info))


# ---------- Lingua Libre: single words, a few speakers per language
def phase_lingualibre():
    cats = load("ll_cats.json")
    if cats is None:
        cats, cont = {}, {}
        while True:
            d = commons(action="query", list="allcategories", acprefix="Lingua Libre pronunciation-", acprop="size", aclimit=500, **cont)
            for c in d["query"]["allcategories"]:
                if c.get("files", 0) > 0: cats[c["category"]] = c["files"]
            if "continue" not in d: break
            cont = d["continue"]
        save("ll_cats.json", cats); log("lingualibre:", len(cats), "language categories")
    done = set()
    if have("ll.jsonl"): done = {json.loads(l)["cat"] for l in open(path("ll.jsonl"), encoding="utf-8")}
    todo = [c for c in sorted(cats) if c not in done]
    log("lingualibre:", len(done), "done,", len(todo), "to go")
    for i, cat in enumerate(todo):
        d = commons(action="query", list="categorymembers", cmtitle="Category:" + cat, cmtype="file", cmlimit=300, cmsort="timestamp", cmdir="desc")
        titles = [m["title"] for m in (d or {}).get("query", {}).get("categorymembers", [])]
        def word(t):
            m = re.match(r"File:LL-Q\d+ \([^)]*\)-(.+?)-(.+)\.\w+$", t)
            return (m.group(1), m.group(2)) if m else (None, None)
        cands = []
        for t in titles:
            spk, w = word(t)
            if not w or len(w) > 40: continue
            first = w[:1]
            cands.append((0 if first == first.lower() else 1, 0 if " " in w else 1, t, spk, w))  # common words (lower case) and short phrases first, not names
        random.Random(cat).shuffle(cands); cands.sort(key=lambda c: (c[0], c[1]))
        pick, speakers = [], set()
        for c in cands:
            if c[3] in speakers and len(speakers) < 3: continue
            pick.append(c); speakers.add(c[3])
            if len(pick) >= 6: break
        info = file_info([c[2] for c in pick]) if pick else {}
        rows = [{"t": c[2], "spk": c[3], "w": c[4], **(info.get(c[2]) or {})} for c in pick if info.get(c[2])]
        with open(path("ll.jsonl"), "a", encoding="utf-8", newline="") as f: f.write(json.dumps({"cat": cat, "n": len(titles), "rows": rows}, ensure_ascii=False) + "\n")
        if i % 25 == 0: log("lingualibre:", i, "/", len(todo))
    log("lingualibre: done")


# ---------- Lingua Libre again, for sentences: speakers there also record phrases and whole sentences, under the same
# language code. A language should be heard in a sentence, so its words are only a last resort. Up to 1,000 files of each
# category are listed (titles only, cheap) and the ones of three words or more kept, up to 4, from different speakers.
def phase_phrases():
    cats = load("ll_cats.json", {})
    done = set()
    if have("ll_phrases.jsonl"): done = {json.loads(l)["cat"] for l in open(path("ll_phrases.jsonl"), encoding="utf-8")}
    todo = [c for c in sorted(cats) if c not in done]
    log("phrases:", len(done), "done,", len(todo), "to go")
    for i, cat in enumerate(todo):
        titles, cont = [], {}
        for _ in range(2):
            d = commons(action="query", list="categorymembers", cmtitle="Category:" + cat, cmtype="file", cmlimit=500, **cont) or {}
            titles += [m["title"] for m in d.get("query", {}).get("categorymembers", [])]
            if "continue" not in d: break
            cont = d["continue"]
        cands = []
        for t in titles:
            m = re.match(r"File:LL-Q\d+ \([^)]*\)-(.+?)-(.+)\.\w+$", t)
            if not m: continue
            spk, w = m.group(1), m.group(2).strip()
            if len(w.split()) >= 3 and len(w) <= 160: cands.append((-min(len(w.split()), 12), t, spk, w))  # longer first: a sentence over a phrase
        random.Random(cat).shuffle(cands); cands.sort(key=lambda c: c[0])
        pick, speakers = [], set()
        for c in cands:
            if c[2] in speakers and len(cands) > 8: continue
            pick.append(c); speakers.add(c[2])
            if len(pick) >= 4: break
        info = file_info([c[1] for c in pick]) if pick else {}
        rows = [{"t": c[1], "spk": c[2], "w": c[3], **(info.get(c[1]) or {})} for c in pick if info.get(c[1])]
        with open(path("ll_phrases.jsonl"), "a", encoding="utf-8", newline="") as f: f.write(json.dumps({"cat": cat, "rows": rows}, ensure_ascii=False) + "\n")
        if i % 25 == 0: log("phrases:", i, "/", len(todo))
    log("phrases: done")


# ---------- Tatoeba: sentences read aloud, for the bigger languages
def phase_tatoeba():
    if not have("tatoeba_audio.tsv"):
        body = get("https://downloads.tatoeba.org/exports/sentences_with_audio.tar.bz2", raw=True)
        with tarfile.open(fileobj=io.BytesIO(body), mode="r:bz2") as t:
            m = next(x for x in t.getmembers() if x.name.endswith(".csv") or x.name.endswith(".tsv"))
            open(path("tatoeba_audio.tsv"), "wb").write(t.extractfile(m).read())
        log("tatoeba: export saved")
    speakers = load("speakers.json", {})
    done = set()
    if have("tatoeba.jsonl"): done = {json.loads(l)["iso"] for l in open(path("tatoeba.jsonl"), encoding="utf-8")}
    todo = [iso for iso, n in sorted(speakers.items(), key=lambda x: -x[1]) if n >= 1_000_000 and iso not in done]
    log("tatoeba:", len(done), "done,", len(todo), "to go")
    for iso in todo:
        d = get("https://api.tatoeba.org/unstable/sentences?" + urllib.parse.urlencode({"lang": iso, "has_audio": "yes", "sort": "random", "limit": 12}))
        rows = [{"id": s["id"], "text": s["text"], "owner": s.get("owner")} for s in (d or {}).get("data", [])]
        with open(path("tatoeba.jsonl"), "a", encoding="utf-8", newline="") as f:
            f.write(json.dumps({"iso": iso, "total": ((d or {}).get("paging") or {}).get("total", 0), "rows": rows}, ensure_ascii=False) + "\n")
    log("tatoeba: done")


# ---------- the IPA chart, from the recordings Wikipedia's chart uses
IPA = [  # symbol, name (the file is "<name>.ogg"), row, column
    ("p", "Voiceless bilabial plosive", "Plosive", "Bilabial"), ("b", "Voiced bilabial plosive", "Plosive", "Bilabial"),
    ("t", "Voiceless alveolar plosive", "Plosive", "Alveolar"), ("d", "Voiced alveolar plosive", "Plosive", "Alveolar"),
    ("ʈ", "Voiceless retroflex plosive", "Plosive", "Retroflex"), ("ɖ", "Voiced retroflex plosive", "Plosive", "Retroflex"),
    ("c", "Voiceless palatal plosive", "Plosive", "Palatal"), ("ɟ", "Voiced palatal plosive", "Plosive", "Palatal"),
    ("k", "Voiceless velar plosive", "Plosive", "Velar"), ("ɡ", "Voiced velar plosive", "Plosive", "Velar"),
    ("q", "Voiceless uvular plosive", "Plosive", "Uvular"), ("ɢ", "Voiced uvular plosive", "Plosive", "Uvular"),
    ("ʔ", "Glottal stop", "Plosive", "Glottal"),
    ("m", "Bilabial nasal", "Nasal", "Bilabial"), ("ɱ", "Labiodental nasal", "Nasal", "Labiodental"), ("n", "Alveolar nasal", "Nasal", "Alveolar"),
    ("ɳ", "Retroflex nasal", "Nasal", "Retroflex"), ("ɲ", "Palatal nasal", "Nasal", "Palatal"), ("ŋ", "Velar nasal", "Nasal", "Velar"), ("ɴ", "Uvular nasal", "Nasal", "Uvular"),
    ("ʙ", "Bilabial trill", "Trill", "Bilabial"), ("r", "Alveolar trill", "Trill", "Alveolar"), ("ʀ", "Uvular trill", "Trill", "Uvular"),
    ("ⱱ", "Labiodental flap", "Tap or flap", "Labiodental"), ("ɾ", "Alveolar tap", "Tap or flap", "Alveolar"), ("ɽ", "Retroflex flap", "Tap or flap", "Retroflex"),
    ("ɸ", "Voiceless bilabial fricative", "Fricative", "Bilabial"), ("β", "Voiced bilabial fricative", "Fricative", "Bilabial"),
    ("f", "Voiceless labiodental fricative", "Fricative", "Labiodental"), ("v", "Voiced labiodental fricative", "Fricative", "Labiodental"),
    ("θ", "Voiceless dental fricative", "Fricative", "Dental"), ("ð", "Voiced dental fricative", "Fricative", "Dental"),
    ("s", "Voiceless alveolar sibilant", "Fricative", "Alveolar"), ("z", "Voiced alveolar sibilant", "Fricative", "Alveolar"),
    ("ʃ", "Voiceless palato-alveolar sibilant", "Fricative", "Postalveolar"), ("ʒ", "Voiced palato-alveolar sibilant", "Fricative", "Postalveolar"),
    ("ʂ", "Voiceless retroflex sibilant", "Fricative", "Retroflex"), ("ʐ", "Voiced retroflex sibilant", "Fricative", "Retroflex"),
    ("ç", "Voiceless palatal fricative", "Fricative", "Palatal"), ("ʝ", "Voiced palatal fricative", "Fricative", "Palatal"),
    ("x", "Voiceless velar fricative", "Fricative", "Velar"), ("ɣ", "Voiced velar fricative", "Fricative", "Velar"),
    ("χ", "Voiceless uvular fricative", "Fricative", "Uvular"), ("ʁ", "Voiced uvular fricative", "Fricative", "Uvular"),
    ("ħ", "Voiceless pharyngeal fricative", "Fricative", "Pharyngeal"), ("ʕ", "Voiced pharyngeal fricative", "Fricative", "Pharyngeal"),
    ("h", "Voiceless glottal fricative", "Fricative", "Glottal"), ("ɦ", "Voiced glottal fricative", "Fricative", "Glottal"),
    ("ɬ", "Voiceless alveolar lateral fricative", "Lateral fricative", "Alveolar"), ("ɮ", "Voiced alveolar lateral fricative", "Lateral fricative", "Alveolar"),
    ("ʋ", "Labiodental approximant", "Approximant", "Labiodental"), ("ɹ", "Alveolar approximant", "Approximant", "Alveolar"),
    ("ɻ", "Retroflex approximant", "Approximant", "Retroflex"), ("j", "Palatal approximant", "Approximant", "Palatal"), ("ɰ", "Velar approximant", "Approximant", "Velar"),
    ("l", "Alveolar lateral approximant", "Lateral approximant", "Alveolar"), ("ɭ", "Retroflex lateral approximant", "Lateral approximant", "Retroflex"),
    ("ʎ", "Palatal lateral approximant", "Lateral approximant", "Palatal"), ("ʟ", "Velar lateral approximant", "Lateral approximant", "Velar"),
    ("ʘ", "Bilabial click", "Click", "Bilabial"), ("ǀ", "Dental click", "Click", "Dental"), ("ǃ", "Postalveolar click", "Click", "Postalveolar"),
    ("ǂ", "Palatoalveolar click", "Click", "Palatal"), ("ǁ", "Alveolar lateral click", "Click", "Alveolar"),
    ("ɓ", "Voiced bilabial implosive", "Implosive", "Bilabial"), ("ɗ", "Voiced alveolar implosive", "Implosive", "Alveolar"),
    ("ʄ", "Voiced palatal implosive", "Implosive", "Palatal"), ("ɠ", "Voiced velar implosive", "Implosive", "Velar"), ("ʛ", "Voiced uvular implosive", "Implosive", "Uvular"),
    ("pʼ", "Bilabial ejective plosive", "Ejective", "Bilabial"), ("tʼ", "Alveolar ejective plosive", "Ejective", "Alveolar"),
    ("kʼ", "Velar ejective plosive", "Ejective", "Velar"), ("sʼ", "Alveolar ejective fricative", "Ejective", "Alveolar"),
    ("i", "Close front unrounded vowel", "Close", "Front"), ("y", "Close front rounded vowel", "Close", "Front"),
    ("ɨ", "Close central unrounded vowel", "Close", "Central"), ("ʉ", "Close central rounded vowel", "Close", "Central"),
    ("ɯ", "Close back unrounded vowel", "Close", "Back"), ("u", "Close back rounded vowel", "Close", "Back"),
    ("ɪ", "Near-close near-front unrounded vowel", "Near-close", "Front"), ("ʏ", "Near-close near-front rounded vowel", "Near-close", "Front"),
    ("ʊ", "Near-close near-back rounded vowel", "Near-close", "Back"),
    ("e", "Close-mid front unrounded vowel", "Close-mid", "Front"), ("ø", "Close-mid front rounded vowel", "Close-mid", "Front"),
    ("ɘ", "Close-mid central unrounded vowel", "Close-mid", "Central"), ("ɵ", "Close-mid central rounded vowel", "Close-mid", "Central"),
    ("ɤ", "Close-mid back unrounded vowel", "Close-mid", "Back"), ("o", "Close-mid back rounded vowel", "Close-mid", "Back"),
    ("ə", "Mid central vowel", "Mid", "Central"),
    ("ɛ", "Open-mid front unrounded vowel", "Open-mid", "Front"), ("œ", "Open-mid front rounded vowel", "Open-mid", "Front"),
    ("ɜ", "Open-mid central unrounded vowel", "Open-mid", "Central"), ("ɞ", "Open-mid central rounded vowel", "Open-mid", "Central"),
    ("ʌ", "Open-mid back unrounded vowel", "Open-mid", "Back"), ("ɔ", "Open-mid back rounded vowel", "Open-mid", "Back"),
    ("æ", "Near-open front unrounded vowel", "Near-open", "Front"), ("ɐ", "Near-open central vowel", "Near-open", "Central"),
    ("a", "Open front unrounded vowel", "Open", "Front"), ("ɶ", "Open front rounded vowel", "Open", "Front"),
    ("ɑ", "Open back unrounded vowel", "Open", "Back"), ("ɒ", "Open back rounded vowel", "Open", "Back"),
]


def fill_uploaders(have_):  # a file whose page names no author: credit the person who first uploaded it
    for v in have_.values():
        if v.get("file") and not v.get("by") and "uploader" not in v:
            d = commons(action="query", titles=v["file"], prop="imageinfo", iiprop="user", iidir="newer", iilimit=1)
            pages = (d or {}).get("query", {}).get("pages", [])
            v["uploader"] = ((pages[0].get("imageinfo") or [{}])[0].get("user", "") if pages else "")
    save("ipa.json", have_)


def phase_ipa():
    have_ = load("ipa.json", {})
    todo = [x for x in IPA if x[1] not in have_]
    fill_uploaders(have_)
    if not todo: return log("ipa: have", len(have_))
    got = file_info(["File:%s.ogg" % x[1] for x in todo])
    for sym, name, row, col in todo:
        f = "File:%s.ogg" % name; info = got.get(f)
        if not info:  # not under the plain name: the first recording in its category, "Category:<name> (IPA x)"
            d = commons(action="query", list="categorymembers", cmtitle="Category:%s (IPA %s)" % (name, sym), cmtype="file", cmlimit=20)
            files = [m["title"] for m in (d or {}).get("query", {}).get("categorymembers", []) if re.search(r"\.(ogg|oga|wav|mp3|flac|opus)$", m["title"], re.I)]
            if files:
                f = files[0]; info = file_info([f]).get(f)
        have_[name] = {"sym": sym, "row": row, "col": col, "file": f if info else None, **(info or {})}
    save("ipa.json", have_)
    log("ipa:", sum(1 for x in have_.values() if x.get("file")), "of", len(have_), "cells have a recording")


# ---------- voice techniques, from Commons categories (a level of subcategories too)
VOICES = {
    "Throat singing": ["Throat singing", "Overtone singing", "Khoomei"], "Yodelling": ["Yodeling"], "Kulning": ["Kulning"],
    "Whistled speech": ["Whistled languages"], "Beatboxing": ["Beatboxing"], "Lullabies": ["Lullabies"], "Ululation": ["Ululation"],
    "Cantu a tenore": ["Cantu a tenore"], "Speech synthesis": ["Speech synthesis"],
}


def phase_voices():
    if have("voices.json"): return log("voices: have them")
    out = {}
    for label, cats in VOICES.items():
        files, seen = [], set()
        queue = [("Category:" + c, 0) for c in cats]
        while queue:
            cat, depth = queue.pop(0)
            if cat in seen: continue
            seen.add(cat)
            d = commons(action="query", list="categorymembers", cmtitle=cat, cmlimit=200, cmtype="file|subcat")
            for m in (d or {}).get("query", {}).get("categorymembers", []):
                if m["ns"] == 14 and depth < 1: queue.append((m["title"], depth + 1))
                elif m["ns"] == 6 and re.search(r"\.(ogg|oga|opus|wav|mp3|flac|webm|ogv)$", m["title"], re.I): files.append(m["title"])
        info = file_info(sorted(set(files)))
        out[label] = [{"t": t, **i} for t, i in info.items()]
        log("voices:", label, len(out[label]), "files")
    save("voices.json", out)


# ---------- Commons "<Language> pronunciation": words for the big languages the sources above miss
def phase_pron():
    speakers = load("speakers.json", {})
    covered = {(v or {}).get("slug") for v in load("wt_languages.json", {}).values()}
    covered |= {c.rsplit("-", 1)[-1] for c in load("ll_cats.json", {})}
    names = load("names.json")
    if names is None:  # the English name of each language, by ISO code
        sparql = ("PREFIX wdt: <http://www.wikidata.org/prop/direct/> PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#> "
                  "SELECT ?iso (SAMPLE(?n) AS ?name) WHERE { ?l wdt:P220 ?iso . ?l rdfs:label ?n . FILTER(LANG(?n) = \"en\") } GROUP BY ?iso")
        d = get("https://qlever.cs.uni-freiburg.de/api/wikidata?" + urllib.parse.urlencode({"query": sparql}), headers={"Accept": "application/sparql-results+json"})
        names = {b["iso"]["value"]: b["name"]["value"] for b in d["results"]["bindings"] if "name" in b}
        save("names.json", names); log("pron:", len(names), "language names")
    done = set()
    if have("pron.jsonl"): done = {json.loads(l)["iso"] for l in open(path("pron.jsonl"), encoding="utf-8")}
    todo = [iso for iso, n in sorted(speakers.items(), key=lambda x: -x[1]) if n >= 1_000_000 and iso not in covered and iso not in done and iso in names]
    log("pron:", len(done), "done,", len(todo), "to go")
    for i, iso in enumerate(todo):
        name = re.sub(r"\s+language$", "", names[iso], flags=re.I).strip()
        name = name[:1].upper() + name[1:]
        rows, cat = [], None
        for c in ("%s pronunciation" % name, "Audio files in %s" % name):
            d = commons(action="query", generator="categorymembers", gcmtitle="Category:" + c, gcmtype="file", gcmlimit=60,
                        prop="imageinfo", iiprop="extmetadata|mime|size", iiextmetadatafilter="Artist|LicenseShortName|Restrictions")
            for p in sorted((d or {}).get("query", {}).get("pages", []), key=lambda p: p["title"]):
                ii = (p.get("imageinfo") or [{}])[0]; m = ii.get("extmetadata", {})
                if not ii or not re.search(r"\.(ogg|oga|opus|wav|mp3|flac)$", p["title"], re.I): continue
                rows.append({"t": p["title"], "mime": ii.get("mime", ""), "dur": round(ii.get("duration") or 0, 1),
                             "lic": (m.get("LicenseShortName") or {}).get("value", ""), "by": strip((m.get("Artist") or {}).get("value", "")),
                             "restrict": (m.get("Restrictions") or {}).get("value", "")})
            if rows: cat = c; break
        random.Random(iso).shuffle(rows)
        with open(path("pron.jsonl"), "a", encoding="utf-8", newline="") as f:
            f.write(json.dumps({"iso": iso, "cat": cat, "rows": rows[:8]}, ensure_ascii=False) + "\n")
        if i % 25 == 0: log("pron:", i, "/", len(todo))
    log("pron: done")


# Sounds of Language's videos are titled with the language's name as Ethnologue writes it; the ISO 639-3 code, by hand
SOL_ISO = {"Nisenan": "nsz", "Estonian": "ekk", "Arabic, Egyptian Spoken": "arz", "Chinese, Mandarin (Taichung dialect)": "cmn",
    "Arabic, Chadian Spoken": "shu", "Xhosa": "xho", "Welsh": "cym", "Uspanteko": "usp", "Urdu": "urd", "Tok Pisin": "tpi", "Telugu": "tel",
    "Tamil": "tam", "Tamazight, Central Atlas": "tzm", "!Xóõ": "nmn", "Swedish": "swe", "Siona": "snn", "Sindhi": "snd", "Gaelic, Scottish": "gla",
    "Serbian": "hbs", "Sakapulteko": "quv", "Russian": "rus", "Romanian": "ron", "Ratahan": "rth", "Occitan (Provençal dialect)": "oci",
    "Piratapuyo": "pir", "Pashto": "pbu", "Norwegian, Bokmål": "nor", "Nivaclé": "cag", "Pidgin, Nigerian": "pcm",
    "Eastern Maroon Creole (Aukan dialect)": "djk", "Mufian": "aoj", "Mixtec, Yoloxóchitl": "xty", "Mingrelian (Zugdidi-Samurzakano dialect)": "xmf",
    "Arabic, Mesopotamian Spoken": "acm", "Makasar": "mak", "Mafea": "mkv", "Macedonian": "mkd", "Korean (Seoul dialect)": "kor",
    "Kiowa Apache": "apk", "Karakalpak": "kaa", "Kannada (Mangalore dialect)": "kan", "Kirike": "okr", "Kagulu": "kki",
    "Kabardian (Beslenei dialect)": "kbd", "Igbo": "ibo", "Icelandic": "isl", "Hungarian": "hun", "Hindi": "hin", "Hebrew": "heb", "Hausa": "hau",
    "Hadza": "hts", "Gusilay": "gsl", "Gros Ventre": "ats", "Gikuyu": "kik", "Georgian": "kat", "Ganda": "lug", "Irish (Northern)": "gle",
    "Ga": "gaa", "French": "fra", "Finnish": "fin", "Efik": "efi", "Dhao": "nfa", "Defaka": "afn", "Dari, Zoroastrian": "gbz", "Dahalo": "dal",
    "Croatian": "hbs", "Cicipu": "awc", "Chickasaw": "cic", "Chechen": "che", "Chatino, Zenzontepec": "czn", "Cacua": "cbv", "amarakeri": "amr",
    "Caac": "msq", "Basque": "eus", "Aguaruna": "agr", "Ashéninka Perené": "prq", "Armenian": "hye", "Amharic": "amh", "Amahuaca": "amc",
    "Algonquin": "alq", "Afar": "aar", "Akan (Asante Twi dialect)": "aka", "Ainu (Saru dialect)": "ain", "Agta, Casiguran Dumagat": "dgc",
    "Achumawi": "acv", "Abkhaz": "abk"}


def phase_sol():  # Sounds of Language: the channel's uploads list, one public page (its first 100 videos), no key
    page = get("https://www.youtube.com/playlist?list=UUCGrc45uiblHAthlvZlFmSA", as_json=False, headers={"Accept-Language": "en"})
    m = re.search(r"var ytInitialData = (\{.*?\});</script>", page or "")
    if not m: log("sol: no video list on the page"); return
    out = []
    def walk(o):
        if isinstance(o, dict):
            if "lockupViewModel" in o:
                l = o["lockupViewModel"]; t = l.get("metadata", {}).get("lockupMetadataViewModel", {}).get("title", {}).get("content")
                if l.get("contentType") == "LOCKUP_CONTENT_TYPE_VIDEO" and t: out.append({"id": l["contentId"], "title": t, "iso": SOL_ISO.get(t, "")})
            for v in o.values(): walk(v)
        elif isinstance(o, list):
            for v in o: walk(v)
    walk(json.loads(m.group(1)))
    json.dump(out, open(path("sol_videos.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    log("sol:", len(out), "videos;", sum(1 for x in out if x["iso"]), "with a language; unknown:", [x["title"] for x in out if not x["iso"]])


UCLA = "https://archive.phonetics.ucla.edu/"


def phase_ucla():  # the UCLA Phonetics Lab Archive: its index of languages, then each language's table of recordings
    out_p = path("ucla.jsonl"); done = {json.loads(l)["page"] for l in open(out_p, encoding="utf-8")} if os.path.exists(out_p) else set()
    idx = get(UCLA + "Language%20Indices/index_available.htm", as_json=False) or ""
    langs = re.findall(r'href="\.\./(Language/[^"]+\.html?)"[^>]*>([^<]+)</a>.*?show_language\.asp\?code=(\w+)', idx, re.S)
    log("ucla:", len(langs), "languages in the index;", len(done), "done before")
    for i, (page, name, code) in enumerate(langs, 1):
        if page in done: continue
        html = get(UCLA + page, as_json=False) or ""
        rows = []
        for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", html, re.S | re.I):
            mp3 = re.search(r'href="([^"]+\.mp3)"', tr, re.I)
            if not mp3: continue
            cells = [re.sub(r"\s+", " ", unescape(re.sub(r"<[^>]+>", " ", c))).strip() for c in re.findall(r"<td[^>]*>(.*?)</td>", tr, re.S | re.I)]
            rows.append({"mp3": urllib.parse.urljoin(UCLA + page, mp3.group(1)), "cells": cells})
        with open(out_p, "a", encoding="utf-8", newline="") as f:
            f.write(json.dumps({"page": page, "name": unescape(name).strip(), "iso": code.lower(), "rows": rows}, ensure_ascii=False) + "\n")
        if i % 25 == 0: log("ucla:", i, "/", len(langs))
    log("ucla: done")


PHASES = {"glottolog": phase_glottolog, "speakers": phase_speakers, "wikitongues": phase_wikitongues, "lingualibre": phase_lingualibre,
          "tatoeba": phase_tatoeba, "ipa": phase_ipa, "voices": phase_voices, "pron": phase_pron,
          "phrases": phase_phrases, "sol": phase_sol, "ucla": phase_ucla}

if __name__ == "__main__":
    for p in sys.argv[1:] or list(PHASES):
        if p not in PHASES: sys.exit(__doc__)
        PHASES[p]()
