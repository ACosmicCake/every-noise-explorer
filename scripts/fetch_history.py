"""Fetch what the history views need into WORKFOLDER; build_history.py turns it into data/history.js.

    python scripts/fetch_history.py WORKFOLDER      (after build_extra.py and build_artists.py)

  wp_box.json    the fact box ("Infobox music genre") of each genre's English Wikipedia article (CC BY-SA)
  wp_box_redir.json  the genres' own pages that redirect to another article (their box is that article's)
  wp_redir.json  where the pages those boxes link to redirect
  wd_tree.json   Wikidata (CC0): what each genre is a kind of, and what influenced it
  wd_geo.json    Wikidata: the country codes where each genre began
  wd_start.json  Wikidata: the year each key artist started (a band's founding, or the start of a career)
  wd_member.json Wikidata: the bands the key artists are members of
Anything already in the folder is not fetched again.
"""
import json
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WORK = Path(sys.argv[1])
UA = {"User-Agent": "genre-explorer/1.0 (small static fan site; one-off fetch)", "Accept-Encoding": "identity"}
WP = "https://en.wikipedia.org/w/api.php"
IS = "?g wdt:P31/wdt:P279* wd:Q188451 ."


def get(url, data=None, headers=None):
    for attempt in range(6):
        try:
            req = urllib.request.Request(url, data=data, headers={**UA, **(headers or {})})
            return json.loads(urllib.request.urlopen(req, timeout=180).read())
        except Exception as e:  # noqa: BLE001 - retry, waiting longer each time, then give up loudly
            if attempt == 5:
                raise
            wait = int(getattr(e, "headers", {}).get("Retry-After", 0) or 0) or 30 * (attempt + 1)
            print("  retry in", wait, "s:", e)
            time.sleep(wait)


def sparql(query):
    data = urllib.parse.urlencode({"query": query}).encode()
    out = get("https://query.wikidata.org/sparql", data, {"Accept": "application/sparql-results+json", "Content-Type": "application/x-www-form-urlencoded"})
    time.sleep(1)
    return [{k: v["value"].rsplit("/", 1)[-1] if v["type"] == "uri" else v["value"] for k, v in b.items()} for b in out["results"]["bindings"]]


def cached(name, make):
    path = WORK / name
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))
    value = make()
    path.write_text(json.dumps(value, ensure_ascii=False), encoding="utf-8")
    return value


def box_of(text):
    m = re.search(r"\{\{\s*infobox[ _]music[ _]genre", text, re.I)
    if not m:
        return None
    depth, i = 0, m.start()
    while i < len(text) - 1:
        two = text[i:i + 2]
        if two == "{{":
            depth += 1; i += 2; continue
        if two == "}}":
            depth -= 1; i += 2
            if depth == 0:
                return text[m.start():i]
            continue
        i += 1
    return None


def fields(box):
    out, depth, cur = [], 0, []
    body = re.sub(r"<!--.*?-->", "", box[2:-2], flags=re.S)
    for i, c in enumerate(body):
        if c in "{[":
            depth += 1
        elif c in "}]":
            depth -= 1
        if c == "|" and depth == 0:
            out.append("".join(cur)); cur = []
        else:
            cur.append(c)
    out.append("".join(cur))
    res = {}
    for f in out[1:]:
        if "=" in f:
            k, v = f.split("=", 1)
            if v.strip():
                res[k.strip().lower()] = v.strip()
    return res


def boxes(titles):
    part_file = WORK / "wp_box_part.json"  # so a stopped run carries on where it was
    out, done = json.loads(part_file.read_text(encoding="utf-8")) if part_file.exists() else ({}, [])
    todo = [t for t in titles if t not in set(done)]
    for n in range(0, len(todo), 10):
        part = todo[n:n + 10]
        r = get(WP + "?" + urllib.parse.urlencode({"action": "query", "format": "json", "formatversion": 2, "prop": "revisions", "rvprop": "content",
                                                     "rvslots": "main", "redirects": 1, "titles": "|".join(part)}))
        back = {}
        for x in r["query"].get("normalized", []) + r["query"].get("redirects", []):
            back[x["to"]] = back.get(x["from"], x["from"])
        for p in r["query"]["pages"]:
            if "revisions" not in p:
                continue
            b = box_of(p["revisions"][0]["slots"]["main"]["content"])
            if b:
                keep = {k: v for k, v in fields(b).items() if k in ("stylistic_origins", "cultural_origins", "instruments", "derivatives", "subgenres", "fusiongenres", "regional_scenes", "local_scenes")}
                out[back.get(p["title"], p["title"])] = keep
        done += part
        part_file.write_text(json.dumps([out, done], ensure_ascii=False), encoding="utf-8")
        if n % 100 == 0:
            print(f"  fact boxes {len(done)}/{len(titles)}")
        time.sleep(2)
    return out


LINK = re.compile(r"\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]")


def redirects(titles):
    out = {}
    for n in range(0, len(titles), 50):
        part = titles[n:n + 50]
        r = get(WP + "?" + urllib.parse.urlencode({"action": "query", "format": "json", "formatversion": 2, "redirects": 1, "titles": "|".join(part)}))
        step = {x["from"]: x["to"] for x in r["query"].get("normalized", []) + r["query"].get("redirects", [])}
        for t in part:
            u = t
            for _ in range(3):
                u = step.get(u, u)
            out[t] = u
        if n % 1000 == 0:
            print(f"  redirects {n + len(part)}/{len(titles)}")
        time.sleep(.3)
    return out


def main():
    s = (ROOT / "data/extra.js").read_text(encoding="utf-8")
    extra = json.loads(s[s.index("=") + 1:s.rindex(";")])
    titles = sorted({x["w"].replace("_", " ") for x in extra.values() if x.get("w")})
    box = cached("wp_box.json", lambda: boxes(titles))
    cached("wp_box_redir.json", lambda: {t: u for t, u in redirects(sorted(box)).items() if t != u})
    linked = sorted({m.group(1).strip().replace("_", " ") for b in box.values() for v in b.values() for m in LINK.finditer(v)})
    linked = [t[:1].upper() + t[1:] for t in linked if t and ":" not in t[:12]]
    cached("wp_redir.json", lambda: redirects(sorted(set(linked))))
    cached("wd_tree.json", lambda: {
        "parent": sparql(f"SELECT ?g ?o WHERE {{ {IS} ?g wdt:P279 ?o . }}"),
        "infl": sparql(f"SELECT ?g ?o WHERE {{ {IS} ?g wdt:P737 ?o . }}"),
    })
    cached("wd_geo.json", lambda: {
        "country": sparql(f"SELECT ?g ?iso WHERE {{ {IS} ?g wdt:P495 ?c . ?c wdt:P299 ?iso . }}"),
        "formed": sparql(f"SELECT ?g ?iso WHERE {{ {IS} ?g wdt:P740 ?l . ?l wdt:P17 ?c . ?c wdt:P299 ?iso . }}"),
    })
    # the key artists' Wikidata items, by name
    keys = json.loads((ROOT / "data/key_artists.json").read_text(encoding="utf-8"))
    want = {a.lower() for v in keys.values() for a in v}
    qs = set()
    for line in (WORK / "wd_artists.tsv").open(encoding="utf-8"):
        p = line.rstrip("\n").split("\t")
        if p[2].lower() in want:
            qs.add(p[1])
    qs = sorted(qs)

    def starts():
        out = {}
        for n in range(0, len(qs), 400):
            vals = " ".join("wd:" + q for q in qs[n:n + 400])
            for r in sparql(f"SELECT ?a ?p ?t WHERE {{ VALUES ?a {{ {vals} }} VALUES ?p {{ wdt:P571 wdt:P2031 }} ?a ?p ?t . }}"):
                y = re.match(r"(-?\d+)-", r["t"])
                if y and 0 < int(y[1]) <= 2026:
                    out[r["a"]] = min(out.get(r["a"], 9999), int(y[1]))
            print(f"  start years {n + 400}/{len(qs)}: {len(out)} found")
        return out
    start = cached("wd_start.json", starts)

    def members():
        out = []
        for n in range(0, len(qs), 400):
            vals = " ".join("wd:" + q for q in qs[n:n + 400])
            out += sparql(f"SELECT ?a ?b WHERE {{ VALUES ?a {{ {vals} }} ?a wdt:P463 ?b . }}")
        return out
    cached("wd_member.json", members)  # who is in which band, so build_artists.py lists the band and not also its members
    print(f"{len(box)} fact boxes, {len(linked)} linked pages, {len(start)} of {len(qs)} key artists dated")


main()
