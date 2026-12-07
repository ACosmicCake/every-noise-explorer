"""Fetch the Instruments realm's raw lists into work/realms/instruments/ (build_instruments.py turns them into data/realms/instruments/):

    python scripts/realms/fetch_instruments.py [phase ...]      phases: wikidata, countries, commons, wdcats, depicts, files, images, wiki, history
                                                                (all, in that order, when none is named)

  wikidata   every instrument Wikidata gives a Hornbostel-Sachs number (P1762): its name, other names, description, where it
             comes from (P495, else P17), when it was first made (P571), its photo (P18), its recordings (P51), its Commons
             category (P373) and its English Wikipedia article
  countries  each country of origin's place (P625), continent (P30) and what its people are called (P1549), for placing
             and for reading "a Japanese zither" in an article's first line
  commons    Wikimedia Commons' own tree of instrument sounds ("Sounds of musical instruments", three levels down): the audio
             files in each category
  wdcats     audio files in each instrument's own Commons category (P373) and its "Sounds of" ones, searched many at a time,
             each with all its categories
  depicts    audio files whose Commons description says they depict an instrument (P180), searched many at a time
  files      each audio file's license, author, length and description (Commons' file details)
  images     each photo's author, license and a 480-pixel thumbnail
  wiki       the opening paragraphs of each English Wikipedia article
  history    the article's History (or Origins) section, for the instruments that have sounds
Nothing is judged here; build_instruments.py picks what plays and what reads. Resumable: a phase skips what it already has.
User-Agent "site-check/1.0", about one request a second (slower when a site says too many).
"""
import json, os, re, sys, time, urllib.error, urllib.parse, urllib.request
from html import unescape

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, "work", "realms", "instruments")
LOG = os.path.join(ROOT, "work", "review", "fetch_instruments.log")
UA = "site-check/1.0"
COMMONS = "https://commons.wikimedia.org/w/api.php?format=json&formatversion=2&"
WIKI = "https://en.wikipedia.org/w/api.php?format=json&formatversion=2&"
SPARQL = "https://query.wikidata.org/sparql?"
AUDIO = re.compile(r"\.(ogg|oga|opus|mp3|wav|flac|webm)$", re.I)
os.makedirs(OUT, exist_ok=True); os.makedirs(os.path.dirname(LOG), exist_ok=True)


def log(*a):
    line = time.strftime("%Y-%m-%d %H:%M:%S ") + " ".join(str(x) for x in a)
    print(line, flush=True)
    with open(LOG, "a", encoding="utf-8") as f: f.write(line + "\n")


_last = [0.0]
pace = {"gap": 1.0, "ok": 0}
def get(url, tries=8, headers=None):
    wait = 5
    for n in range(tries):
        gap = time.time() - _last[0]
        if gap < pace["gap"]: time.sleep(pace["gap"] - gap)
        _last[0] = time.time()
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA, **(headers or {})}), timeout=180) as r: body = r.read()
            pace["ok"] += 1
            if pace["ok"] % 20 == 0: pace["gap"] = max(1.0, pace["gap"] * .9)
            return json.loads(body)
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
def wiki(**p): return get(WIKI + urllib.parse.urlencode(p))
def sparql(q): return get(SPARQL + urllib.parse.urlencode({"query": q, "format": "json"}), headers={"Accept": "application/sparql-results+json"})["results"]["bindings"]
def strip(html): return re.sub(r"\s+", " ", unescape(re.sub(r"<[^>]+>", " ", html or ""))).strip()
def qid(u): return u.rsplit("/", 1)[-1]
def val(r, k): return (r.get(k) or {}).get("value", "")
def file_of(u): return urllib.parse.unquote(u.rsplit("/", 1)[-1]).replace("_", " ")  # a Special:FilePath URL -> "Name.ogg"


# ---------- Wikidata
def phase_wikidata():
    if have("wikidata.json"): return
    rows = sparql("""
SELECT ?i ?iLabel ?iDescription ?hs ?audio ?img ?origin ?country ?inception ?article ?cat WHERE {
  ?i wdt:P1762 ?hs .
  OPTIONAL { ?i wdt:P51 ?audio }  OPTIONAL { ?i wdt:P18 ?img }
  OPTIONAL { ?i wdt:P495 ?origin } OPTIONAL { ?i wdt:P17 ?country }
  OPTIONAL { ?i wdt:P571 ?inception } OPTIONAL { ?i wdt:P373 ?cat }
  OPTIONAL { ?article schema:about ?i ; schema:isPartOf <https://en.wikipedia.org/> }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } }""")
    alias = sparql("""
SELECT ?i (GROUP_CONCAT(?a; separator="|") AS ?al) WHERE { ?i wdt:P1762 [] ; skos:altLabel ?a . FILTER(lang(?a) = "en") } GROUP BY ?i""")
    out = {}
    for r in rows:
        q = qid(val(r, "i")); o = out.setdefault(q, {"name": val(r, "iLabel"), "desc": val(r, "iDescription"), "hs": [], "audio": [], "img": [], "origin": [], "country": [],
                                                    "when": [], "wiki": "", "cat": "", "alias": []})
        for k, src in (("hs", "hs"), ("audio", "audio"), ("img", "img"), ("origin", "origin"), ("country", "country"), ("when", "inception")):
            v = val(r, src)
            if k in ("audio", "img"): v = file_of(v) if v else ""
            if k in ("origin", "country"): v = qid(v) if v else ""
            if v and v not in o[k]: o[k].append(v)
        if val(r, "article"): o["wiki"] = urllib.parse.unquote(val(r, "article").rsplit("/wiki/", 1)[-1]).replace("_", " ")
        if val(r, "cat"): o["cat"] = val(r, "cat")
    for r in alias:
        q = qid(val(r, "i"))
        if q in out: out[q]["alias"] = [a for a in val(r, "al").split("|") if a][:20]
    save("wikidata.json", out); log("wikidata:", len(out), "instruments")


def phase_countries():
    if have("countries.json"): return
    wd = load("wikidata.json", {})
    want = sorted({c for o in wd.values() for c in o["origin"] + o["country"]})
    out = {}
    for i in range(0, len(want), 150):
        vals = " ".join("wd:" + q for q in want[i:i + 150])
        for r in sparql("""
SELECT ?c ?cLabel ?coord ?contLabel ?dem WHERE { VALUES ?c { %s }
  OPTIONAL { ?c wdt:P625 ?coord } OPTIONAL { ?c wdt:P30 ?cont } OPTIONAL { ?c wdt:P1549 ?dem . FILTER(lang(?dem) = "en") }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } }""" % vals):
            q = qid(val(r, "c")); o = out.setdefault(q, {"name": val(r, "cLabel"), "ll": None, "cont": [], "dem": []})
            m = re.match(r"Point\(([-\d.]+) ([-\d.]+)\)", val(r, "coord"))
            if m and not o["ll"]: o["ll"] = [float(m.group(2)), float(m.group(1))]
            for k, src in (("cont", "contLabel"), ("dem", "dem")):
                if val(r, src) and val(r, src) not in o[k]: o[k].append(val(r, src))
    # every present-day country's people, for reading "a Japanese zither" where Wikidata gives no origin
    for r in sparql("""
SELECT ?c ?cLabel ?coord ?contLabel ?dem WHERE { ?c wdt:P31 wd:Q6256 ; wdt:P1549 ?dem . FILTER(lang(?dem) = "en")
  OPTIONAL { ?c wdt:P625 ?coord } OPTIONAL { ?c wdt:P30 ?cont }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } }"""):
        q = qid(val(r, "c")); o = out.setdefault(q, {"name": val(r, "cLabel"), "ll": None, "cont": [], "dem": [], "state": 1})
        o["state"] = 1
        m = re.match(r"Point\(([-\d.]+) ([-\d.]+)\)", val(r, "coord"))
        if m and not o["ll"]: o["ll"] = [float(m.group(2)), float(m.group(1))]
        for k, src in (("cont", "contLabel"), ("dem", "dem")):
            if val(r, src) and val(r, src) not in o[k]: o[k].append(val(r, src))
    save("countries.json", out); log("countries:", len(out))


# ---------- Commons: categories, then their audio files
def members(cat):
    files, subs, cont = [], [], {}
    while True:
        d = commons(action="query", list="categorymembers", cmtitle=cat, cmtype="file|subcat", cmlimit=500, **cont)
        if not d: break
        for m in d.get("query", {}).get("categorymembers", []):
            if m["ns"] == 14: subs.append(m["title"])
            elif AUDIO.search(m["title"]): files.append(m["title"][5:])
        if "continue" not in d: break
        cont = d["continue"]
    return files, subs


SOUNDY_SUB = re.compile(r"\b(sounds?|audio|recordings?|music)\b", re.I)
SKIP_TREE = re.compile(r"music by instrument|classical music|a cappella|by composer|by performer|\bsongs?\b|orchestra|ensemble|"
                       r"multiphonics|synthesizer sound|by country", re.I)
def phase_commons():
    cats = load("cats.json", {})  # category -> {"files": [...], "subs": [...], "via": ...}
    # Commons' own tree of instrument sounds: three levels under the root, past whole-music categories
    queue = [("Category:Sounds of musical instruments", 0, "tree")]
    seen = set(cats)
    i = 0
    while i < len(queue):
        cat, depth, via = queue[i]; i += 1
        if cat in cats:
            c = cats[cat]
        else:
            files, subs = members(cat); c = cats[cat] = {"files": files, "subs": subs, "via": via}
            if len(cats) % 25 == 0: save("cats.json", cats); log("commons:", len(cats), "categories,", sum(len(v["files"]) for v in cats.values()), "audio files; queue", len(queue) - i)
        for s in c["subs"]:
            if s in seen or SKIP_TREE.search(s): continue
            if depth < 3:
                seen.add(s); queue.append((s, depth + 1, via))
    save("cats.json", cats); log("commons done:", len(cats), "categories,", sum(len(v["files"]) for v in cats.values()), "audio files")


def search_batches(terms, make, cap=280):  # Commons' search takes up to 300 characters: as many terms a query as fit
    batch = []
    for t in terms:
        if batch and len(make(batch + [t])) > cap: yield batch; batch = []
        batch.append(t)
    if batch: yield batch


def search_all(query):  # every audio file a search finds, with its categories
    out, cont = {}, {}
    while True:
        d = commons(action="query", generator="search", gsrnamespace=6, gsrlimit=50, gsrsearch=query, prop="categories", cllimit="max", clshow="!hidden", **cont)
        if not d: break
        for pg in d.get("query", {}).get("pages", []):
            if AUDIO.search(pg["title"]): out.setdefault(pg["title"][5:], set()).update(c["title"][9:] for c in pg.get("categories", []))
        if "continue" not in d: break
        cont = d["continue"]
    return out


def phase_wdcats():
    # audio files right in an instrument's own Commons category (P373), and in its "Sounds of" / "Audio files of" ones,
    # many categories a search; each file keeps all its categories, and build_instruments.py matches them to instruments
    got = load("wdcat_files.json", {})
    done = set(load("wdcat_done.json", []))
    wd = load("wikidata.json", {})
    names = set()
    for o in wd.values():
        if o["cat"]:
            c = o["cat"]; names.add(c)
            plural = c if c.endswith("s") else c + "s"
            names.update(["Sounds of " + plural, "Audio files of " + plural, "Sounds of " + c, "Audio files of " + c + " music"])
    todo = sorted(names - done)
    make = lambda b: "filemime:audio incategory:" + "|".join(x.replace(" ", "_") for x in b)
    log("wdcats:", len(todo), "categories to search")
    for n, b in enumerate(search_batches(todo, make)):
        for f, cs in search_all(make(b)).items(): got[f] = sorted(set(got.get(f, [])) | cs)
        done.update(b)
        if n % 10 == 0: save("wdcat_files.json", got); save("wdcat_done.json", sorted(done)); log("wdcats:", len(done), "of", len(names), "categories;", len(got), "files")
    save("wdcat_files.json", got); save("wdcat_done.json", sorted(done)); log("wdcats done:", len(got), "files")


def phase_depicts():
    # audio files whose own description on Commons says they depict the instrument (P180), many instruments a search
    got = load("depicts.json", {})  # file -> [Q...]
    done = set(load("depicts_done.json", []))
    wd = load("wikidata.json", {})
    todo = sorted(set(wd) - done)
    make = lambda b: "filemime:audio haswbstatement:" + "|".join("P180=" + q for q in b)
    log("depicts:", len(todo), "instruments to search")
    for n, b in enumerate(search_batches(todo, make)):
        found = search_all(make(b))
        if found:  # which of the batch each file depicts: from its own statements
            titles = list(found)
            for i in range(0, len(titles), 50):
                d = commons(action="query", titles="|".join("File:" + t for t in titles[i:i + 50]), prop="info")
                ids = {"M%d" % pg["pageid"]: pg["title"][5:] for pg in (d or {}).get("query", {}).get("pages", []) if pg.get("pageid")}
                if not ids: continue
                e = commons(action="wbgetentities", ids="|".join(ids), props="claims")
                for mid, ent in ((e or {}).get("entities") or {}).items():
                    qs = [((c.get("mainsnak") or {}).get("datavalue") or {}).get("value", {}).get("id") for c in (ent.get("statements") or ent.get("claims") or {}).get("P180", [])]
                    hit = sorted({q for q in qs if q in b})
                    if hit and mid in ids: got[ids[mid]] = sorted(set(got.get(ids[mid], [])) | set(hit))
        done.update(b)
        if n % 10 == 0: save("depicts.json", got); save("depicts_done.json", sorted(done)); log("depicts:", len(done), "of", len(wd), "instruments;", len(got), "files")
    save("depicts.json", got); save("depicts_done.json", sorted(done)); log("depicts done:", len(got), "files")


def phase_files():
    info = load("files.json", {})
    wd, cats = load("wikidata.json", {}), load("cats.json", {})
    want = sorted({f for o in wd.values() for f in o["audio"]} | {f for c in cats.values() for f in c["files"]} | set(load("wdcat_files.json", {})) | set(load("depicts.json", {})))
    todo = [f for f in want if f not in info]
    log("files:", len(want), "audio files,", len(todo), "to look up")
    for i in range(0, len(todo), 50):
        part = todo[i:i + 50]
        d = commons(action="query", titles="|".join("File:" + f for f in part), prop="imageinfo",
                    iiprop="extmetadata|mime|size", iiextmetadatafilter="Artist|LicenseShortName|Restrictions|ImageDescription|DateTimeOriginal")
        norm = {n["to"]: n["from"] for n in (d or {}).get("query", {}).get("normalized", [])}
        for p in (d or {}).get("query", {}).get("pages", []):
            t = norm.get(p["title"], p["title"])[5:]; ii = (p.get("imageinfo") or [{}])[0]; m = ii.get("extmetadata", {})
            info[t] = {"mime": ii.get("mime", ""), "dur": round(ii.get("duration") or 0, 1), "size": ii.get("size", 0), "missing": "missing" in p,
                       "lic": (m.get("LicenseShortName") or {}).get("value", ""), "by": strip((m.get("Artist") or {}).get("value", ""))[:120],
                       "restrict": (m.get("Restrictions") or {}).get("value", ""), "desc": strip((m.get("ImageDescription") or {}).get("value", ""))[:400],
                       "date": strip((m.get("DateTimeOriginal") or {}).get("value", ""))[:40]}
        for f in part: info.setdefault(f, {"missing": True})
        if i % 500 == 0: save("files.json", info); log("files:", i + len(part), "of", len(todo))
    save("files.json", info); log("files done:", len(info))


def phase_images():
    info = load("images.json", {})
    wd = load("wikidata.json", {})
    todo = sorted({o["img"][0] for o in wd.values() if o["img"]} - set(info))
    log("images:", len(todo), "to look up")
    for i in range(0, len(todo), 50):
        part = todo[i:i + 50]
        d = commons(action="query", titles="|".join("File:" + f for f in part), prop="imageinfo", iiprop="extmetadata|url|mime", iiurlwidth=480,
                    iiextmetadatafilter="Artist|LicenseShortName|Restrictions|Credit")
        norm = {n["to"]: n["from"] for n in (d or {}).get("query", {}).get("normalized", [])}
        for p in (d or {}).get("query", {}).get("pages", []):
            t = norm.get(p["title"], p["title"])[5:]; ii = (p.get("imageinfo") or [{}])[0]; m = ii.get("extmetadata", {})
            info[t] = {"thumb": ii.get("thumburl", ""), "w": ii.get("thumbwidth", 0), "h": ii.get("thumbheight", 0), "mime": ii.get("mime", ""),
                       "lic": (m.get("LicenseShortName") or {}).get("value", ""), "by": strip((m.get("Artist") or {}).get("value", ""))[:120],
                       "restrict": (m.get("Restrictions") or {}).get("value", "")}
        for f in part: info.setdefault(f, {})
        save("images.json", info)
    log("images done:", len(info))


def phase_wiki():
    info = load("wiki.json", {})
    wd = load("wikidata.json", {})
    todo = sorted({o["wiki"] for o in wd.values() if o["wiki"]} - set(info))
    log("wiki:", len(todo), "articles to read")
    for i in range(0, len(todo), 20):  # the intro of 20 articles a request is the most the API gives
        part = todo[i:i + 20]
        d = wiki(action="query", titles="|".join(part), prop="extracts", exintro=1, explaintext=1, exlimit=20, redirects=1)
        q = (d or {}).get("query", {}); back = {}
        for n in q.get("normalized", []) + q.get("redirects", []): back[n["to"]] = back.get(n["from"], n["from"])
        for p in q.get("pages", []):
            info[back.get(p["title"], p["title"])] = {"title": p["title"], "text": p.get("extract", "")}
        for t in part: info.setdefault(t, {"title": t, "text": ""})
        if i % 200 == 0: save("wiki.json", info); log("wiki:", i + len(part), "of", len(todo))
    save("wiki.json", info); log("wiki done:", len(info))


HIST = re.compile(r"^(history|origins?|origin and history|history and origins?|early history|etymology and history|development)$", re.I)
def phase_history():
    # the History section of the articles of instruments with sounds (build_instruments.py writes need_history.json)
    want = load("need_history.json", [])
    info = load("history.json", {})
    todo = [t for t in want if t not in info]
    log("history:", len(todo), "articles to read")
    for n, t in enumerate(todo):
        d = wiki(action="query", titles=t, prop="extracts", explaintext=1, exsectionformat="wiki", redirects=1)
        pages = (d or {}).get("query", {}).get("pages", [])
        text = pages[0].get("extract", "") if pages else ""
        parts = re.split(r"\n(={2,})\s*(.+?)\s*\1\n", "\n" + text)
        found = ""
        for k in range(1, len(parts) - 2, 3):
            if len(parts[k]) == 2 and HIST.match(parts[k + 1]):
                # the section's own text and its subsections', up to the next top-level heading
                body = [parts[k + 2]]
                for j in range(k + 3, len(parts) - 2, 3):
                    if len(parts[j]) == 2: break
                    body.append(parts[j + 2])
                found = re.sub(r"\n{2,}", "\n", "\n".join(b.strip() for b in body if b.strip()))
                break
        info[t] = found[:4000]
        if n % 25 == 0: save("history.json", info); log("history:", n + 1, "of", len(todo))
    save("history.json", info); log("history done:", len(info), "with a section:", sum(1 for v in info.values() if v))


def searched():
    """The instruments worth a keyword search: those with an English Wikipedia article (the rest are mostly local names
    or museum entries that a search can't tell apart), by their English name."""
    wd = load("wikidata.json", {})
    return sorted((q, o["name"]) for q, o in wd.items() if o["wiki"] and o["name"] and not re.fullmatch(r"Q\d+", o["name"]))


FS_FIELDS = "id,name,username,license,duration,previews,tags,description,url"
FS_LIC = 'license:("Attribution" OR "Creative Commons 0" OR "Attribution NonCommercial")'
def phase_freesound():
    # Freesound's API (the key in work/keys.json, sent in a header, never written anywhere): the best-scored sounds whose
    # text has the instrument's name, under a license that may be played here. build_instruments.py picks among them.
    keys = json.loads(open(os.path.join(ROOT, "work", "keys.json"), encoding="utf-8").read(), strict=False)
    head = {"Authorization": "Token " + re.sub(r"\s", "", keys["freesound"])}
    got = load("freesound.json", {})
    todo = [(q, n) for q, n in searched() if q not in got]
    log("freesound:", len(todo), "instruments to search")
    for i, (q, name) in enumerate(todo):
        p = urllib.parse.urlencode({"query": '"%s"' % name if " " in name else name, "filter": "duration:[2 TO 600] " + FS_LIC,
                                    "fields": FS_FIELDS, "page_size": 15, "sort": "score"})
        r = get("https://freesound.org/apiv2/search/text/?" + p, headers=head) or {}
        got[q] = [{k: x.get(k) for k in ("id", "name", "username", "license", "duration", "tags", "url")}
                  | {"description": (x.get("description") or "")[:500], "mp3": (x.get("previews") or {}).get("preview-hq-mp3", "")} for x in r.get("results", [])]
        if i % 25 == 0 or i == len(todo) - 1: save("freesound.json", got); log("freesound:", i + 1, "of", len(todo), name, len(got[q]))
    save("freesound.json", got); log("freesound done:", sum(1 for v in got.values() if v), "of", len(got), "with sounds")


def phase_youtube():
    # YouTube's search page for "<name> instrument sound": the first 20 videos with their channel and length, as
    # scripts/fetch_youtube.py reads them. No key. build_instruments.py picks among them; nothing is downloaded, ever.
    sys.path.insert(0, os.path.join(ROOT, "scripts"))
    import fetch_youtube as fy
    got = load("youtube.json", {})
    todo = [(q, n) for q, n in searched() if q not in got]
    log("youtube:", len(todo), "instruments to search")
    for i, (q, name) in enumerate(todo):
        for n in range(5):
            try:
                found = fy.search(f"{name} instrument sound"); break
            except Exception as e:
                log("youtube error", str(e)[:80], "- waiting"); time.sleep(20 * (n + 1)); found = None
        got[q] = [list(v) for v in found or []]
        if i % 25 == 0 or i == len(todo) - 1: save("youtube.json", got); log("youtube:", i + 1, "of", len(todo), name, len(got[q]))
        time.sleep(1.2)
    save("youtube.json", got); log("youtube done:", len(got))


def phase_embeddable():
    # whether YouTube lets each video build_instruments.py would pick play in another page (its oEmbed answers)
    sys.path.insert(0, os.path.join(ROOT, "scripts"))
    import fetch_youtube as fy
    want, got = load("need_embed.json", []), load("embeddable.json", {})
    todo = [v for v in want if v not in got]
    log("embeddable:", len(todo), "videos to ask about")
    for i, v in enumerate(todo):
        got[v] = fy.embeddable(v)
        if i % 50 == 0 or i == len(todo) - 1: save("embeddable.json", got)
        time.sleep(1)
    save("embeddable.json", got); log("embeddable done:", sum(got.values()), "of", len(got))


PHASES = {"wikidata": phase_wikidata, "countries": phase_countries, "commons": phase_commons, "wdcats": phase_wdcats, "depicts": phase_depicts, "files": phase_files,
          "images": phase_images, "wiki": phase_wiki, "history": phase_history, "freesound": phase_freesound, "youtube": phase_youtube, "embeddable": phase_embeddable}
if __name__ == "__main__":
    for p in sys.argv[1:] or list(PHASES):
        log("phase", p); PHASES[p]()
