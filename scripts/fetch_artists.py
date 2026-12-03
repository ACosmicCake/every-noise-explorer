"""Fetch what build_artists.py needs into WORKFOLDER. Anything already there is kept, and a stopped run carries on.

    python scripts/fetch_artists.py WORKFOLDER      (after build_extra.py)

Sources: Wikidata (artists, styles, places, jobs), Wikipedia (articles, category names), PetScan (category members) and
MusicBrainz (tags). All of them limit how fast they may be asked, so a full run takes several hours. Do not speed it up.
After the first run of build_artists.py, run this again: it then fetches the jobs of the artists that came up (need.json).
"""
import collections
import csv
import io
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

from build_artists import ROOT, extra

WORK = Path(sys.argv[1])
UA = {"User-Agent": "genre-explorer/1.0"}
GENRES = json.loads((ROOT / "data/genres.json").read_text(encoding="utf-8"))["genres"]


def load(name, default=None):
    path = WORK / name
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else default


def save(name, value):
    tmp = WORK / (name + ".tmp")
    tmp.write_text(json.dumps(value), encoding="utf-8")
    os.replace(tmp, WORK / name)


def cap(s):
    return s[:1].upper() + s[1:]


def ask(url, data=None, headers=UA, tries=9, wait=8):
    """One answer, waiting as long as the server asks to."""
    for k in range(tries):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, data=data, headers=headers), timeout=90).read().decode("utf-8")
        except OSError as e:
            told = getattr(e, "headers", None)
            if k == tries - 1 or isinstance(e, urllib.error.HTTPError) and e.code not in (429, 500, 502, 503, 504):
                raise
            time.sleep(max(wait, int((told and told.get("Retry-After")) or 0)))
            wait = min(wait * 2, 600)


def wikipedia(params, pause=6):
    while True:
        d = json.loads(ask("https://en.wikipedia.org/w/api.php", urllib.parse.urlencode({"format": "json", "formatversion": 2, "maxlag": 5, **params}).encode()))
        if "error" not in d:
            time.sleep(pause)
            return d
        time.sleep(10)


def sparql(query):
    for k in range(5):
        text = ask("https://query.wikidata.org/sparql", urllib.parse.urlencode({"query": query}).encode(), {**UA, "Accept": "text/csv"})
        if text.endswith("\n") and "SPARQL-QUERY" not in text:  # else a timeout on their side cut it off
            time.sleep(1)
            return [[c.replace("http://www.wikidata.org/entity/", "").replace("http://www.wikidata.org/prop/direct/", "") for c in r] for r in list(csv.reader(io.StringIO(text)))[1:]]
        time.sleep(8 * (k + 1))
    raise OSError("answer cut off")


def fetch_artists(qids):
    out = WORK / "wd_artists.tsv"
    done_file = WORK / "wd_artists_done.json"
    done = set(json.loads(done_file.read_text())) if done_file.exists() else set()

    def run(qs):
        qs = [q for q in qs if q not in done]
        if not qs:
            return
        query = f"""SELECT ?g ?a ?l ?n ?mb ?sp ?t WHERE {{ VALUES ?g {{ {" ".join("wd:" + q for q in qs)} }}
          ?a wdt:P136 ?g ; wdt:P434 ?mb ; wikibase:sitelinks ?n ; rdfs:label ?l FILTER(LANG(?l)='en')
          OPTIONAL {{ ?a wdt:P1902 ?sp }} OPTIONAL {{ ?w schema:about ?a ; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?t }} }}"""
        req = urllib.request.Request("https://query.wikidata.org/sparql", data=urllib.parse.urlencode({"query": query}).encode(), headers={**UA, "Accept": "text/csv"})
        try:
            text = urllib.request.urlopen(req, timeout=75).read().decode("utf-8")
            rows = list(csv.reader(io.StringIO(text)))[1:]
            if not text.endswith("\n") or any(len(r) != 7 for r in rows):  # a timeout on their side cuts the answer off part-way
                raise OSError("answer cut off")
        except OSError:
            time.sleep(4)
            if len(qs) == 1:
                print("skipped", qs[0])
                done.add(qs[0])
            else:
                run(qs[:len(qs) // 2])
                run(qs[len(qs) // 2:])
            return
        with out.open("a", encoding="utf-8") as f:
            for r in rows:
                f.write("\t".join(c.replace("\t", " ").replace("http://www.wikidata.org/entity/", "") for c in r) + "\n")
        done.update(qs)
        done_file.write_text(json.dumps(sorted(done)))
        time.sleep(1)

    for i in range(0, len(qids), 30):
        run(qids[i:i + 30])


def fetch_links(titles):
    """Links in the body of each article, taken from its text (25 articles a request)."""
    part = WORK / "wp_part.json"
    state = json.loads(part.read_text(encoding="utf-8")) if part.exists() else {"next": 0, "links": {}}
    links = state["links"]
    for i in range(state["next"], len(titles), 25):
        params = {"action": "query", "format": "json", "formatversion": 2, "prop": "revisions", "rvprop": "content", "rvslots": "main", "redirects": 1,
                  "maxlag": 5, "titles": "|".join(t.replace("_", " ") for t in titles[i:i + 25])}
        more, wait = {}, 8
        while more is not None:
            req = urllib.request.Request("https://en.wikipedia.org/w/api.php?" + urllib.parse.urlencode({**params, **more}), headers=UA)
            try:
                d = json.load(urllib.request.urlopen(req, timeout=60))
            except urllib.error.HTTPError as e:
                if e.code not in (429, 503) or wait > 600:
                    raise
                wait = max(wait, int(e.headers.get("Retry-After") or 0))
                time.sleep(wait)
                wait *= 2
                continue
            if "query" not in d:
                time.sleep(10)
                continue
            for k in ("normalized", "redirects"):
                for x in d["query"].get(k, []):
                    links.setdefault("@" + x["from"], []).append(x["to"])
            for page in d["query"]["pages"]:
                for rev in page.get("revisions", []):
                    found = re.findall(r"\[\[([^\[\]|#:]+)", rev["slots"]["main"]["content"])
                    links[page["title"]] = sorted({(t[:1].upper() + t[1:]).replace("_", " ").strip() for t in found if t.strip()})
            more = d.get("continue")
            time.sleep(5)
        part.write_text(json.dumps({"next": i + 25, "links": links}), encoding="utf-8")
        print("articles", min(i + 25, len(titles)), "of", len(titles), flush=True)
    (WORK / "wp_links.json").write_text(json.dumps(links), encoding="utf-8")


def fetch_titles():
    """Which genre names, or names + " music", are Wikipedia articles, redirects included."""
    todo = [t for g in GENRES for t in (cap(g["genre"]), cap(g["genre"]) + " music") if not set(t) & set("[]|#<>{}")]
    st = load("titles2.json", {"next": 0, "hit": {}})
    for i in range(st["next"], len(todo), 50):
        d = wikipedia({"action": "query", "titles": "|".join(todo[i:i + 50]), "redirects": 1})["query"]
        alias = {x["from"]: x["to"] for k in ("normalized", "redirects") for x in d.get(k, [])}
        have = {p["title"] for p in d["pages"] if not p.get("missing") and not p.get("invalid")}
        for t in todo[i:i + 50]:
            u = t
            for _ in range(3):
                u = alias.get(u, u)
            if u in have:
                st["hit"][t] = u
        st["next"] = i + 50
        save("titles2.json", st)


def fetch_articles():
    """Links and categories of the articles found by title that fetch_links did not read."""
    got = load("arts.json", {})
    todo = sorted(set(load("titles2.json")["hit"].values()) - set(load("wp_links.json")) - set(got))
    for i in range(0, len(todo), 25):
        more = {}
        while more is not None:
            d = wikipedia({"action": "query", "prop": "revisions", "rvprop": "content", "rvslots": "main", "titles": "|".join(todo[i:i + 25]), **more})
            for p in d["query"]["pages"]:
                for r in p.get("revisions", []):
                    c = r["slots"]["main"]["content"]
                    got[p["title"]] = {"l": sorted({cap(t).replace("_", " ").strip() for t in re.findall(r"\[\[([^\[\]|#:]+)", c) if t.strip()}),
                                       "c": re.findall(r"\[\[Category:([^\]|]+)", c), "box": bool(re.search("infobox music genre", c, re.I))}
            more = d.get("continue")
        save("arts.json", got)


def fetch_categories():
    if load("cats.json"):
        return
    names = set()
    for term in ("musicians", "musical groups", "music groups", "singers", "rappers", "groups by genre", "ensembles", "composers", "DJs", "record producers", "bands",
                 "guitarists", "pianists", "saxophonists", "drummers", "trumpeters", "violinists", "instrumentalists", "choirs", "orchestras", "artists"):
        off = 0
        while off is not None:
            d = wikipedia({"action": "query", "list": "search", "srnamespace": 14, "srsearch": f'intitle:"{term}"' + (" music" if term in ("artists", "bands") else ""),
                           "srlimit": 500, "sroffset": off, "srprop": ""})
            names |= {x["title"] for x in d["query"]["search"]}
            off = d.get("continue", {}).get("sroffset")
    save("cats.json", sorted(names))


def plain(s):
    s = re.sub(r"[^\w&+]+", " ", s.lower()).strip()
    s = s.replace("hip hop", "hiphop").replace("rhythm and blues", "r&b").replace("drum and bass", "dnb").replace("heavy metal", "metal").replace("electronica", "electronic")
    s = re.sub(r"rap", "hiphop", re.sub(r"uk", "british", s))
    return re.sub(r"\s+(music|musical|vocal|genre)$", "", s)


TAIL = r"musicians|musical groups|music groups|groups|singers|rappers|ensembles|composers|DJs|record producers|bands|musical ensembles|guitarists|pianists|saxophonists|drummers|trumpeters|violinists|instrumentalists|artists|orchestras|choirs"


PLAYERS = {"pianists": "piano", "guitarists": "guitar", "saxophonists": "saxophone", "trumpeters": "trumpet", "drummers": "drums", "violinists": "violin"}
OTHER = {"freeimprovisation": ["Category:Free improvising musicians", "Category:Free improvisation ensembles"],
         "japanoise": ["Category:Japanese noise musicians", "Category:Japanese noise musical groups"]}


def cats():
    """{genre slug: its Wikipedia categories of people and groups}, matched by name"""
    by = collections.defaultdict(set)
    for c in load("cats.json"):
        m = re.fullmatch(rf"Category:(.+?) ({TAIL})", c)
        if not m or re.search("albums|songs|navigational|lists of|articles|templates|stubs|century|WikiProject", c, re.I):
            continue
        style, who = m.groups()
        names = [style, style + " " + who]
        if who in PLAYERS:
            names.append(style + " " + PLAYERS[who])
        if who == "rappers":
            names.append(style + " hip hop")
        if who == "composers":
            names.append(style + " classical")
        for x in names:
            by[plain(x)].add(c)
    out = {g["slug"]: sorted(by.get(plain(g["genre"]), set()) | set(OTHER.get(g["slug"], []))) for g in GENRES}
    return {k: v for k, v in out.items() if v}


def fetch_members():
    """Who is in each genre's Wikipedia categories, two levels down."""
    got = load("pets.json", {})
    for i, (slug, found) in enumerate(cats().items()):
        if slug in got:
            continue
        form = {"language": "en", "project": "wikipedia", "depth": 2, "categories": "\n".join(c.removeprefix("Category:") for c in found), "combination": "union",
                "ns[0]": 1, "format": "json", "output_compatability": "quick-intersection", "sparse": "on", "doit": 1}
        got[slug] = [x.replace("_", " ") for x in json.loads(ask("https://petscan.toolforge.org/", urllib.parse.urlencode(form).encode()))["pages"]]
        time.sleep(1)
        if i % 50 == 0:
            save("pets.json", got)
    save("pets.json", got)


def fetch_values(name, ids, props):
    """{item: {property: [values]}}"""
    got = load(name, {})
    todo = [x for x in ids if x not in got]
    for i in range(0, len(todo), 400):
        for x in todo[i:i + 400]:
            got[x] = {}
        for a, p, v in sparql(f'SELECT ?a ?p ?v WHERE {{ VALUES ?a {{ {" ".join("wd:" + x for x in todo[i:i + 400])} }} VALUES ?p {{ {" ".join("wdt:" + p for p in props)} }} ?a ?p ?v }}'):
            got[a].setdefault(p, []).append(v)
        save(name, got)


def fetch_place_names():
    if load("wd_placenames.json"):
        return
    places = load("wd_places.json")
    n = collections.Counter(v for x in places.values() for p, vs in x.items() if p != "P172" for v in vs if v.startswith("Q"))
    country = collections.Counter(v for x in places.values() for p in ("P27", "P495") for v in x.get(p, []) if v.startswith("Q"))
    up, lab, level = {}, {}, sorted(n)
    for k in range(0, len(level), 500):
        for a, label in sparql(f'SELECT ?a ?l WHERE {{ VALUES ?a {{ {" ".join("wd:" + x for x in level[k:k + 500])} }} ?a rdfs:label ?l FILTER(LANG(?l)="en") }}'):
            lab[a] = label
    for _ in range(4):  # what each place lies in, four levels up
        for k in range(0, len(level), 500):
            for x in level[k:k + 500]:
                up.setdefault(x, [])
            for a, u, label in sparql(f'SELECT ?a ?u ?l WHERE {{ VALUES ?a {{ {" ".join("wd:" + x for x in level[k:k + 500])} }} ?a wdt:P131 ?u . ?u rdfs:label ?l FILTER(LANG(?l)="en") }}'):
                up[a].append(u)
                lab[u] = label
        level = sorted({u for us in up.values() for u in us} - set(up))
    dem, ids = collections.defaultdict(set), list(country)
    for k in range(0, len(ids), 150):
        b = " ".join("wd:" + x for x in ids[k:k + 150])
        for a, d in sparql(f"SELECT ?a ?d WHERE {{ VALUES ?a {{ {b} }} ?a wdt:P1549 ?d }}") + sparql(f'SELECT ?a ?d WHERE {{ VALUES ?a {{ {b} }} ?a skos:altLabel ?d FILTER(LANG(?d)="en") }}'):
            dem[a].add(d)
    save("wd_placenames.json", {"up": up, "lab": lab, "dem": {k: sorted(v) for k, v in dem.items()}, "country": country, "n": n})


def fetch_tags():
    """Artists tagged with the genre on MusicBrainz, up to 300 each. Needs mbgenres.txt: https://musicbrainz.org/ws/2/genre/all?fmt=txt"""
    path = WORK / "mbgenres.txt"
    if not path.exists():
        return print("no mbgenres.txt, so no MusicBrainz tags")
    squash = lambda s: "".join(c for c in s.lower() if c.isalnum())
    mb = {squash(x): x.strip().lower() for x in path.read_text(encoding="utf-8").splitlines()}
    got = load("mb.json", {})
    for g in GENRES:
        name = mb.get(squash(g["genre"]))
        if not name or g["slug"] in got:
            continue
        rows = []
        for off in (0, 100, 200):
            d = json.loads(ask("https://musicbrainz.org/ws/2/artist?" + urllib.parse.urlencode({"query": f'tag:"{name}"', "fmt": "json", "limit": 100, "offset": off})))
            time.sleep(1.3)
            for x in d["artists"]:
                tags = {t["name"].lower(): t["count"] for t in x.get("tags", [])}
                if tags.get(name, 0) > 0:
                    rows.append([x["name"], tags[name], max(tags.values()), len(tags), x["id"]])
            if off + 100 >= d["count"]:
                break
        got[g["slug"]] = {"n": d["count"], "a": rows}
        save("mb.json", got)


def fetch_standards():
    if load("standards.json"):
        return
    pages = "pre-1920 |1920s |1930s |1940s |post-1950 ".split("|")
    d = wikipedia({"action": "query", "prop": "revisions", "rvprop": "content", "rvslots": "main", "redirects": 1, "titles": "|".join(f"List of {p}jazz standards" for p in pages)})
    text = "".join(p["revisions"][0]["slots"]["main"]["content"] for p in d["query"]["pages"])
    found = re.findall(r'"\[\[(?:[^\]|]+\|)?([^\]|]+)\]\]"', text) + re.findall(r'\* ?\'*"?\[\[(?:[^\]|]+\|)?([^\]|]+)\]\]', text)
    save("standards.json", sorted(set(found)))


def main():
    facts = extra()
    if not (WORK / "wd_artists.tsv").exists():
        fetch_artists(sorted({v["q"] for v in facts.values() if "q" in v}))
    if not (WORK / "wp_links.json").exists():
        fetch_links(sorted({v["w"] for v in facts.values() if "w" in v}))
    fetch_titles()
    fetch_articles()
    fetch_categories()
    fetch_members()
    with (WORK / "wd_artists.tsv").open(encoding="utf-8") as f:
        artists = sorted({line.split("\t")[1] for line in f})
    fetch_values("wd_places.json", artists, ("P27", "P495", "P740", "P19", "P172"))
    fetch_place_names()
    fetch_standards()
    fetch_tags()
    if load("need.json"):
        fetch_values("wd_jobs.json", load("need.json"), ("P31", "P106"))
        jobs = sorted({v for x in load("wd_jobs.json").values() for v in x.get("P106", [])})
        if not load("wd_jobnames.json"):
            names = {}
            for k in range(0, len(jobs), 400):
                names.update(sparql(f'SELECT ?a ?l WHERE {{ VALUES ?a {{ {" ".join("wd:" + x for x in jobs[k:k + 400] if x.startswith("Q"))} }} ?a rdfs:label ?l FILTER(LANG(?l)="en") }}'))
            save("wd_jobnames.json", names)


main()
