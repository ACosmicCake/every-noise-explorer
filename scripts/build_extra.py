"""Add facts about genres from other datasets: data/extra.js.

    python scripts/build_extra.py WORKFOLDER     (run after build_data.py)

WORKFOLDER must hold all_genres.csv, Every Noise's own related and opposite genres as captured in 2020:
  https://github.com/sofielange98/every-noise-network-analysis  (Data/all_genres.csv)
Wikidata (CC0) is fetched into the same folder if it isn't there yet.
"""
import ast
import collections
import csv
import json
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WORK = Path(sys.argv[1])
IS = "?g wdt:P31/wdt:P279* wd:Q188451 ."  # an instance of music genre, or of a kind of it
QUERIES = {
    "label": f"SELECT ?g ?v ?d WHERE {{ {IS} ?g rdfs:label ?v FILTER(LANG(?v)='en') OPTIONAL {{ ?g schema:description ?d FILTER(LANG(?d)='en') }} }}",
    "alt": f"SELECT ?g ?v WHERE {{ {IS} ?g skos:altLabel ?v FILTER(LANG(?v)='en') }}",
    "year": f"SELECT ?g ?v ?p WHERE {{ {IS} ?g p:P571/psv:P571 [ wikibase:timeValue ?v ; wikibase:timePrecision ?p ] }}",
    "origin": f"SELECT ?g ?v WHERE {{ {IS} ?g wdt:P495 ?o . ?o rdfs:label ?v FILTER(LANG(?v)='en') }}",
    "parent": f"SELECT ?g ?v WHERE {{ {IS} ?g wdt:P279 ?o . ?o rdfs:label ?v FILTER(LANG(?v)='en') }}",
    "wiki": f"SELECT ?g ?v WHERE {{ {IS} ?v schema:about ?g ; schema:isPartOf <https://en.wikipedia.org/> }}",
}


# Genres whose name is a Wikidata alias of another style: Every Noise's "belgian hardcore" is punk bands, not Belgian hardcore
# techno; its "carnaval" is Dutch carnival songs, not Bolivian carnaval cruceño. Checked against their Every Noise artists.
NOT_ALIAS = {"abstract", "belgian hardcore", "belgian techno", "canti alpini", "carnaval", "dark trap", "indonesian hardcore",
             "norwegian techno", "reggaeton flow", "techno rave"}


def rows(name):
    path = WORK / f"wd_{name}.json"
    if not path.exists():
        url = "https://query.wikidata.org/sparql?" + urllib.parse.urlencode({"query": QUERIES[name]})
        req = urllib.request.Request(url, headers={"Accept": "application/sparql-results+json", "User-Agent": "genre-explorer/1.0"})
        path.write_bytes(urllib.request.urlopen(req, timeout=120).read())
        time.sleep(2)
    data = json.loads(path.read_text(encoding="utf-8"))["results"]["bindings"]
    return [{k: v["value"] for k, v in b.items()} for b in data]


def norm(s):
    return re.sub(r"[^\w&]+", "", re.sub(r" music$", "", s.lower().strip()))


def when(value, precision):
    m = re.match(r"(-?\d+)-", value)
    year = int(m[1]) if m else 0
    if year <= 0 or year > 2026:
        return None
    return {9: str(year), 10: str(year), 11: str(year), 8: f"the {year // 10 * 10}s"}.get(int(precision))


def wikidata(genres):
    by_name = collections.defaultdict(list)
    for g in genres:
        by_name[norm(g["genre"])].append(g["slug"])
    label, text, find = {}, {}, {"label": collections.defaultdict(set), "alt": collections.defaultdict(set)}
    for r in rows("label"):
        label[r["g"]], text[r["g"]] = r["v"], r.get("d", "")
        find["label"][norm(r["v"])].add(r["g"])
    for r in rows("alt"):
        find["alt"][norm(r["v"])].add(r["g"])
    years = {}
    for r in rows("year"):
        w = when(r["v"], r["p"])
        if w and (r["g"] not in years or w < years[r["g"]]):
            years[r["g"]] = w
    many = {n: collections.defaultdict(list) for n in ("origin", "parent", "wiki")}
    for n in many:
        for r in rows(n):
            if r["v"] not in many[n][r["g"]]:
                many[n][r["g"]].append(r["v"])
    out = {}
    for key, slugs in by_name.items():
        if key in {norm(x) for x in NOT_ALIAS}:
            continue
        items = find["label"].get(key) or find["alt"].get(key) or set()
        if len(items) != 1:  # unknown, or the name means several things
            continue
        (item,) = items
        desc = text[item]
        if re.fullmatch(r"(sub)?(musical |music )?(genre|style)( of music)?", desc.lower()):
            desc = ""
        fact = {"n": label[item] if norm(label[item]) != key else "", "d": desc, "y": years.get(item, ""), "o": many["origin"][item][:3],
                "p": [p for p in many["parent"][item] if p not in ("music genre", "musical style", "music")][:4],
                "w": urllib.parse.unquote(many["wiki"][item][0].rsplit("/wiki/", 1)[1]) if many["wiki"][item] else "",
                "q": item.rsplit("/", 1)[1]}
        if any(fact[k] for k in "dyopw"):
            for slug in slugs:
                out[slug] = {k: v for k, v in fact.items() if v}
    return out


def related(genres):
    csv.field_size_limit(10**9)
    index = {g["slug"]: i for i, g in enumerate(genres)}
    out = {}

    def top(slug, names, weights, n):
        pairs = {a: int(w) for a, w in zip(ast.literal_eval(names), ast.literal_eval(weights)) if a != slug and a in index}
        return [index[a] for a in sorted(pairs, key=pairs.get, reverse=True)[:n]]

    with open(WORK / "all_genres.csv", encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f):
            slug = r["GENRE"]
            if slug in index:
                s, x = top(slug, r["SIM_GENRES"], r["SIM_WEIGHTS"], 8), top(slug, r["OPP_GENRES"], r["OPP_WEIGHTS"], 5)
                if s or x:
                    out[slug] = {"s": s, "x": x}
    return out


def main():
    genres = json.loads((ROOT / "data/genres.json").read_text(encoding="utf-8"))["genres"]
    wd, rel = wikidata(genres), related(genres)
    extra = {slug: {**wd.get(slug, {}), **rel.get(slug, {})} for slug in [g["slug"] for g in genres] if slug in wd or slug in rel}
    js = json.dumps(extra, ensure_ascii=False, separators=(",", ":"))
    (ROOT / "data/extra.js").write_text(f"window.EN_EXTRA={js};\n", encoding="utf-8")
    print(f"{len(wd)} genres with Wikidata facts ({sum('y' in v for v in wd.values())} dated, {sum('w' in v for v in wd.values())} with a Wikipedia page), {len(rel)} with related genres; {len(js) // 1024} KB")


main()
