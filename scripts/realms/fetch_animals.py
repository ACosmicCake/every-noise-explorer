"""Fetch the Animals realm's raw data into work/realms/animals/. Resumable: run it again and it carries on where it
stopped, never fetching the same thing twice.

    python scripts/realms/fetch_animals.py [phase ...]     phases: noaa facets xc inat names (default: all, in that order)

Sources (no keys needed):
  - xeno-canto, through GBIF's mirror of its datasets: per-recording license (dc:rights), recordist, type, length,
    grade (xap:Rating, 5 = A ... 1 = E) and the mp3 URL on xeno-canto.org. Only grade A and B are kept.
  - iNaturalist research-grade observations, through GBIF's mirror: per-sound license and file URL on
    static.inaturalist.org. Used for species xeno-canto has no grade A/B recording of.
  - NOAA Fisheries "Sounds in the Ocean" pages: public-domain clips of whales, seals, fish and invertebrates.
  - GBIF's backbone for the tree of life (class, order, family, species) and English names.

Politeness: User-Agent "site-check/1.0", one request a second at most, slower when GBIF answers 429 (too many
requests): the gap grows on each 429 and shrinks slowly while answers come. Species with few recordings are asked for
together, up to 40 in one request of up to 300 records, so the whole crawl takes about a thousand requests.
Nothing here downloads audio: sound always streams from its source.
"""
import html, json, os, re, sys, time, urllib.error, urllib.parse, urllib.request
from collections import Counter

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, "work", "realms", "animals")
LOG = os.path.join(ROOT, "work", "review", "fetch_animals.log")
UA = "site-check/1.0"
GBIF = "https://api.gbif.org/v1/"
XC_SETS = {  # GBIF dataset key: what it holds
    "b1047888-ae52-4179-9dd5-5448ea342a24": "birds",
    "ecce3417-d4fd-4fab-9009-09ad3f3f62b3": "orthoptera",
    "bcf8d1fc-6bf0-4f57-9076-7d9ae2828ec2": "anura",
    "6bd8ad26-218d-4657-8549-c30d69356664": "bats",
    "80f94317-a61f-477f-af06-037632ad6e3b": "land mammals",
}
INAT_SET = "50c9509d-22c7-4a22-a47d-8c48425ef4a7"
NOAA_PAGES = ["sounds-ocean-mammals", "sounds-ocean-fish-and-invertebrates"]
PER_SPECIES = 12  # records looked at per species and page

os.makedirs(OUT, exist_ok=True); os.makedirs(os.path.dirname(LOG), exist_ok=True)


def log(*a):
    line = time.strftime("%Y-%m-%d %H:%M:%S ") + " ".join(str(x) for x in a)
    print(line, flush=True)
    with open(LOG, "a", encoding="utf-8") as f: f.write(line + "\n")


_last = [0.0]
pace = {"gap": 1.0, "ok": 0}  # seconds between requests: up on a 429, slowly down again while answers come
def get(url, as_json=True, tries=8):
    wait = 5
    for n in range(tries):
        gap = time.time() - _last[0]
        if gap < pace["gap"]: time.sleep(pace["gap"] - gap)
        _last[0] = time.time()
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json" if as_json else "text/html"})
            with urllib.request.urlopen(req, timeout=90) as r:
                body = r.read()
            pace["ok"] += 1
            if pace["ok"] % 20 == 0: pace["gap"] = max(1.0, pace["gap"] * .9)
            return json.loads(body) if as_json else body.decode("utf-8", "replace")
        except urllib.error.HTTPError as e:
            if e.code in (404, 410): return None
            if e.code == 429: pace["gap"] = min(30.0, pace["gap"] * 1.5); pace["ok"] = 0
            log("HTTP", e.code, url[:140], "- waiting", wait, "s; gap now %.1f s" % pace["gap"])
        except Exception as e:  # network trouble: wait and try again
            log("error", type(e).__name__, e, url, "- waiting", wait, "s")
        time.sleep(wait); wait = min(wait * 2, 300)
    raise RuntimeError("gave up on " + url)


def q(path, **params):
    return GBIF + path + "?" + urllib.parse.urlencode(params, doseq=True)


def load_json(name, default):
    p = os.path.join(OUT, name)
    if not os.path.exists(p): return default
    with open(p, encoding="utf-8") as f: return json.load(f)


def save_json(name, data):
    p = os.path.join(OUT, name); tmp = p + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f: json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp, p)


def done_keys(name):
    p = os.path.join(OUT, name); seen = set()
    if os.path.exists(p):
        with open(p, encoding="utf-8") as f:
            for line in f:
                try: seen.add(json.loads(line)["k"])
                except Exception: pass  # a line cut short when the script was stopped: fetched again
    return seen


def append(name, row):
    with open(os.path.join(OUT, name), "a", encoding="utf-8") as f: f.write(json.dumps(row, ensure_ascii=False, separators=(",", ":")) + "\n")


# ---------- licenses: "CC BY-NC-SA 3.0" or a creativecommons.org URL -> "cc-by-nc-sa@3.0"
def lic(s):
    s = (s or "").strip()
    m = re.search(r"creativecommons\.org/(licenses|publicdomain)/([a-z-]+)/(\d\.\d)", s, re.I)
    if m:
        kind, code, ver = m.group(1).lower(), m.group(2).lower(), m.group(3)
        if kind == "publicdomain": return ("cc0" if code == "zero" else "pdm") + "@" + ver
        return "cc-" + code + "@" + ver
    m = re.match(r"CC\s*([A-Z-]+)\s*(\d\.\d)?", s, re.I)
    if m:
        code = m.group(1).lower()
        if code in ("0", "zero"): return "cc0@1.0"
        return "cc-" + code + ("@" + m.group(2) if m.group(2) else "")
    return ""


def taxo(r):
    return {"sp": r.get("speciesKey"), "species": r.get("species"), "class": r.get("class"), "ck": r.get("classKey"),
            "order": r.get("order"), "ok": r.get("orderKey"), "family": r.get("family"), "fk": r.get("familyKey"),
            "phylum": r.get("phylum")}


# ---------- NOAA: <h3>Common name</h3><h4><em>Scientific name</em></h4><p>note | <a href="...mp3">Play ...</a></p>
def phase_noaa():
    if os.path.exists(os.path.join(OUT, "noaa.json")): return log("noaa: already fetched")
    out = []
    for page in NOAA_PAGES:
        url = "https://www.fisheries.noaa.gov/national/science-data/" + page
        s = get(url, as_json=False)
        if not s: log("noaa: missing page", page); continue
        parts = re.split(r"<h3[^>]*>", s)[1:]
        for part in parts:
            name = html.unescape(re.sub(r"<[^>]+>", "", part.split("</h3>")[0])).strip()
            sci = re.search(r"<h4[^>]*>(.*?)</h4>", part, re.S)
            sci = html.unescape(re.sub(r"<[^>]+>", "", sci.group(1))).strip() if sci else ""
            body = part.split("</h3>", 1)[-1]
            body = re.split(r"<h[23][ >]", body)[0]
            for m in re.finditer(r'<p>(.*?)</p>', body, re.S):
                p = m.group(1)
                links = re.findall(r'href="([^"]+\.mp3)"[^>]*>(.*?)</a>', p, re.S)
                if not links: continue
                text = html.unescape(re.sub(r"<[^>]+>", "", p)).replace("\xa0", " ")
                notes = [t.strip() for t in text.split("|") if t.strip() and "profile" not in t.lower() and not t.strip().lower().startswith("play ")]
                for href, label in links:
                    href = urllib.parse.urljoin(url, href)
                    label = html.unescape(re.sub(r"<[^>]+>", "", label)).strip()
                    out.append({"page": page, "name": name, "sci": sci, "file": href, "label": label, "note": "; ".join(notes)})
        log("noaa:", page, "->", sum(1 for o in out if o["page"] == page), "clips")
    # where each species sits on the tree of life (scientific names the page misspells are fixed in scripts/realms/hand_picked.json)
    hp = os.path.join(ROOT, "scripts", "realms", "hand_picked.json")
    fix = json.load(open(hp, encoding="utf-8")).get("animals", {}).get("sci", {}) if os.path.exists(hp) else {}
    for o in out:
        if not o["sci"]: continue
        o["sci"] = fix.get(o["sci"], o["sci"])
        m = get(q("species/match", name=re.sub(r"\s+spp?\.?$", "", o["sci"]), kingdom="Animalia"))
        if m and m.get("matchType") != "NONE":
            o["tax"] = {"sp": m.get("speciesKey") or m.get("usageKey"), "species": m.get("species") or m.get("canonicalName"), "rank": m.get("rank"),
                        "class": m.get("class"), "ck": m.get("classKey"), "order": m.get("order"), "ok": m.get("orderKey"),
                        "family": m.get("family"), "fk": m.get("familyKey"), "phylum": m.get("phylum")}
    save_json("noaa.json", out); log("noaa: saved", len(out), "clips")


# ---------- which species each dataset has, with how many recordings
def facets(dataset, extra=None):
    out, off = [], 0
    while True:
        d = get(q("occurrence/search", datasetKey=dataset, limit=0, facet="speciesKey", facetLimit=1000, facetOffset=off, **(extra or {})))
        c = d["facets"][0]["counts"] if d and d.get("facets") else []
        out += [[int(x["name"]), x["count"]] for x in c]
        if len(c) < 1000: return out
        off += 1000


def phase_facets():
    f = load_json("facets.json", {})
    for ds, what in XC_SETS.items():
        if ds in f: continue
        f[ds] = facets(ds); save_json("facets.json", f); log("facets:", what, len(f[ds]), "species")
    if INAT_SET not in f:
        f[INAT_SET] = facets(INAT_SET, {"mediaType": "Sound"}); save_json("facets.json", f); log("facets: iNaturalist", len(f[INAT_SET]), "species")


# ---------- species with few records are asked for together: one request, every record of up to 40 species
BATCH_MAX = 300
def batches(todo):  # todo: [(key, count)] -> lists of keys whose counts add up to at most BATCH_MAX
    out, cur, tot = [], [], 0
    for k, n in sorted(todo, key=lambda x: x[1]):
        if cur and (tot + n > BATCH_MAX or len(cur) >= 40): out.append(cur); cur, tot = [], 0
        cur.append(k); tot += n
    if cur: out.append(cur)
    return out


def batch_records(dataset, keys, extra=None):
    rows, off = [], 0
    while True:
        d = get(q("occurrence/search", datasetKey=dataset, speciesKey=keys, limit=BATCH_MAX, offset=off, **(extra or {})))
        res = (d or {}).get("results", []); rows += res; off += BATCH_MAX
        if not res or (d or {}).get("endOfRecords", True) or off >= 3000: return rows


# ---------- xeno-canto: per species, the first records; grade A/B kept
def xc_row(r):
    snd = next((m for m in (r.get("extensions") or {}).get("http://rs.tdwg.org/ac/terms/Multimedia", []) if m.get("http://purl.org/dc/elements/1.1/type") == "Sound"), None)
    if not snd: return None
    url = snd.get("http://rs.tdwg.org/ac/terms/accessURI") or snd.get("http://purl.org/dc/terms/identifier") or ""
    m = re.match(r"https://xeno-canto\.org/sounds/uploaded/(.+)$", url)
    rating = snd.get("http://ns.adobe.com/xap/1.0/Rating")
    dur = re.match(r"(?:(\d+):)?(\d+)\s*s?", snd.get("http://purl.org/dc/terms/description") or "")
    secs = (int(dur.group(1) or 0) * 60 + int(dur.group(2))) if dur else None
    xc = re.sub(r"\D", "", r.get("catalogNumber") or "")
    if not (m and xc): return None
    row = {"xc": int(xc), "f": urllib.parse.unquote(m.group(1)), "g": int(rating) if rating and str(rating).isdigit() else 0,
           "lic": lic(snd.get("http://purl.org/dc/terms/rights")), "by": snd.get("http://purl.org/dc/elements/1.1/creator") or r.get("recordedBy") or "",
           "type": r.get("behavior") or "", "s": secs, "en": r.get("vernacularName") or "", "cc": r.get("countryCode") or "", "y": r.get("year"),
           "lat": round(r["decimalLatitude"], 2) if r.get("decimalLatitude") is not None else None,
           "lon": round(r["decimalLongitude"], 2) if r.get("decimalLongitude") is not None else None,
           "bg": "background" in (r.get("fieldNotes") or "").lower()}
    row.update(taxo(r)); return row


def phase_xc():
    f = load_json("facets.json", {}); done = done_keys("xc.jsonl")
    todo = [(ds, k, n) for ds in XC_SETS for k, n in f.get(ds, []) if k not in done]
    log("xc:", len(done), "species done,", len(todo), "to go")
    for ds in XC_SETS:  # the species with few recordings, many per request
        small = [(k, n) for d, k, n in todo if d == ds and n <= 150]
        bs = batches(small); log("xc:", XC_SETS[ds], len(small), "species in", len(bs), "requests")
        for i, keys in enumerate(bs):
            got = {k: [] for k in keys}
            for r in batch_records(ds, keys):
                x = xc_row(r)
                if x and x["sp"] in got: got[x["sp"]].append(x)
            n_of = dict(small)
            for k in keys: append("xc.jsonl", {"k": k, "ds": XC_SETS[ds], "n": n_of[k], "rows": [x for x in got[k] if x["g"] >= 4]})
            if i % 25 == 0: log("xc:", XC_SETS[ds], "batch", i, "/", len(bs))
    todo = [(ds, k, n) for ds, k, n in todo if n > 150]
    for i, (ds, k, n) in enumerate(todo):
        rows, off = [], 0
        while True:
            d = get(q("occurrence/search", datasetKey=ds, speciesKey=k, limit=PER_SPECIES, offset=off))
            res = (d or {}).get("results", [])
            rows += [x for x in (xc_row(r) for r in res) if x]
            good = [x for x in rows if x["g"] >= 4 and x["lic"]]
            off += PER_SPECIES
            if len(good) >= 3 or off >= n or off >= PER_SPECIES * 3 or not res: break
        append("xc.jsonl", {"k": k, "ds": XC_SETS[ds], "n": n, "rows": [x for x in rows if x["g"] >= 4]})
        if i % 200 == 0: log("xc:", i, "/", len(todo))
    log("xc: done")


# ---------- iNaturalist: per species that xeno-canto has no grade A/B recording of
def inat_row(r):
    for m in r.get("media") or []:
        if m.get("type") != "Sound": continue
        url = m.get("identifier") or ""
        sm = re.match(r"https://static\.inaturalist\.org/sounds/(.+)$", url)
        if not sm: continue
        sid = re.match(r"https://www\.inaturalist\.org/sounds/(\d+)", m.get("references") or "")
        row = {"obs": int(r.get("identifier") or r.get("catalogNumber") or 0) or None, "sid": int(sid.group(1)) if sid else None, "f": sm.group(1),
               "fmt": m.get("format") or "", "lic": lic(m.get("license")), "by": m.get("rightsHolder") or m.get("creator") or r.get("recordedBy") or "",
               "cc": r.get("countryCode") or "", "y": r.get("year"),
               "lat": round(r["decimalLatitude"], 2) if r.get("decimalLatitude") is not None else None,
               "lon": round(r["decimalLongitude"], 2) if r.get("decimalLongitude") is not None else None,
               "ref": r.get("references") or ""}
        row.update(taxo(r)); return row
    return None


def phase_inat():
    f = load_json("facets.json", {}); done = done_keys("inat.jsonl")
    have = set()  # species xeno-canto already covers with a grade A/B recording under an allowed license
    p = os.path.join(OUT, "xc.jsonl")
    if os.path.exists(p):
        with open(p, encoding="utf-8") as fh:
            for line in fh:
                try: r = json.loads(line)
                except Exception: continue
                if any(x["lic"] for x in r["rows"]): have.add(r["k"])
    todo = [(k, n) for k, n in f.get(INAT_SET, []) if k not in have and k not in done]
    log("inat:", len(done), "species done,", len(have), "covered by xeno-canto,", len(todo), "to go")
    small = [(k, n) for k, n in todo if n <= 150]; bs = batches(small)
    log("inat:", len(small), "species in", len(bs), "requests")
    for i, keys in enumerate(bs):
        got = {k: [] for k in keys}
        for r in batch_records(INAT_SET, keys, {"mediaType": "Sound"}):
            x = inat_row(r)
            if x and x["sp"] in got and len(got[x["sp"]]) < PER_SPECIES * 2: got[x["sp"]].append(x)
        n_of = dict(small)
        for k in keys: append("inat.jsonl", {"k": k, "n": n_of[k], "rows": got[k]})
        if i % 25 == 0: log("inat: batch", i, "/", len(bs))
    todo = [(k, n) for k, n in todo if n > 150]
    for i, (k, n) in enumerate(todo):
        d = get(q("occurrence/search", datasetKey=INAT_SET, speciesKey=k, mediaType="Sound", limit=PER_SPECIES))
        rows = [x for x in (inat_row(r) for r in (d or {}).get("results", [])) if x]
        append("inat.jsonl", {"k": k, "n": n, "rows": rows})
        if i % 200 == 0: log("inat:", i, "/", len(todo))
    log("inat: done")


# ---------- English names from GBIF's checklists: the name most of them use
def english(key):
    d = get(q(f"species/{key}/vernacularNames", limit=200))
    names = [x["vernacularName"].strip() for x in (d or {}).get("results", []) if x.get("language") == "eng" and x.get("vernacularName")]
    if not names: return ""
    by = Counter(n.casefold() for n in names); top = by.most_common(1)[0][0]
    forms = Counter(n for n in names if n.casefold() == top)
    return max(forms, key=lambda n: (forms[n], sum(c.isupper() for c in n)))


def phase_names():
    done = done_keys("names.jsonl"); want = {}
    def take(row):
        for k in ("ok", "fk"):
            if row.get(k): want.setdefault(row[k], 1)
    for name in ("xc.jsonl", "inat.jsonl"):
        p = os.path.join(OUT, name)
        if not os.path.exists(p): continue
        with open(p, encoding="utf-8") as fh:
            for line in fh:
                try: r = json.loads(line)
                except Exception: continue
                for x in r["rows"]: take(x)
                if name == "inat.jsonl" and r["rows"]: want.setdefault(r["k"], 1)  # xeno-canto gives its own English names
                elif name == "xc.jsonl" and r["rows"] and not any(x.get("en") for x in r["rows"]): want.setdefault(r["k"], 1)
    for o in load_json("noaa.json", []):
        if o.get("tax"): take(o["tax"])
    todo = [k for k in want if k not in done]
    log("names:", len(done), "done,", len(todo), "to go")
    for i, k in enumerate(todo):
        append("names.jsonl", {"k": k, "en": english(k)})
        if i % 200 == 0: log("names:", i, "/", len(todo))
    log("names: done")


PHASES = {"noaa": phase_noaa, "facets": phase_facets, "xc": phase_xc, "inat": phase_inat, "names": phase_names}
if __name__ == "__main__":
    for ph in sys.argv[1:] or list(PHASES):
        if ph not in PHASES: sys.exit("unknown phase " + ph)
        PHASES[ph]()
