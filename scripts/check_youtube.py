"""Checks that each video fetch_youtube.py found is by the right act, not another of the same name:
python scripts/check_youtube.py

fetch_youtube.py keeps a video when its channel carries exactly the artist's name, which can't tell two acts with one
name apart (the Belgian band Goose and the American one). For every artist with a video, this asks MusicBrainz which
acts carry that name. With only one, the video stays. With several, it works out which one the genre means: the
MusicBrainz id Wikidata gives for the key artist (work/wd_artists.tsv, work/mb.json) if there is one for that genre. Then it looks the
video's song up on MusicBrainz:
  - not found, or found under the genre's act: kept;
  - found under another act of that name: dropped. Without an id, "another act" means one that fits the genre worse
    (by country, family of styles and tags) than some other act of that name.
Names that more than one act is likely to carry (several MusicBrainz ids known here, or several Wikidata items with a
MusicBrainz id) are checked first, then the videos the built song lists use; MusicBrainz allows about one search every
few seconds. Answers go into work/youtube_check.json ("genre|artist": ["keep" or "drop", why, acts the song is under]); the run can stop and pick up again.
build_songs.py leaves out the dropped videos, and work/review/youtube_dropped.tsv lists them for a look by hand."""
import json, re, sys, time, collections, urllib.parse, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
from tags import regions, families  # countries and families of styles named in a text

WORK = ROOT / "work"
OUT = WORK / "youtube_check.json"
UA = {"User-Agent": "site-check/1.0", "Accept": "application/json"}
n = lambda s: re.sub(r"[\W_]+", "", (s or "").casefold())
words = lambda s: set(re.findall(r"\w{3,}", (s or "").casefold()))
last = [0.0]


def mb(path, **q):
    """One MusicBrainz search, at most one a second; None when it keeps failing."""
    for tries in range(6):
        time.sleep(max(0, last[0] + 3 - time.time()))
        last[0] = time.time()
        try:
            url = f"https://musicbrainz.org/ws/2/{path}?" + urllib.parse.urlencode({**q, "fmt": "json"})
            return json.loads(urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30).read())
        except Exception as e:
            print("  ..", path, e, flush=True)
            time.sleep(10 * (tries + 1))
    return None


def lucene(s):
    return re.sub(r'([+\-&|!(){}\[\]^"~*?:\\/])', r"\\\1", s)


def song_of(title):
    """The bare song name: no featured artists, versions or "Artist - " in front."""
    t = re.sub(r"\s*[(\[][^)\]]*[)\]]", "", title)
    t = re.split(r"\s+[-–—|/]\s+", t)[0] if re.search(r"\s[-–—|]\s", t) else t
    return re.sub(r"\s+(?:feat|ft|prod)\.?\s.*$", "", t, flags=re.I).strip() or title


def local_ids():
    """MusicBrainz ids of key artists: {(genre, name): ids} where the genre is known, and {name: ids} for any genre.
    From Wikidata's artists of each genre and the MusicBrainz genre tags."""
    from build_artists import extra
    by_q = collections.defaultdict(set)
    name = {g["slug"]: g["genre"] for g in json.loads((ROOT / "data/genres.json").read_text(encoding="utf-8"))["genres"]}
    for slug, f in extra().items():
        if f.get("q") and slug in name:
            by_q[f["q"]].add(name[slug])
    here, anywhere = collections.defaultdict(set), collections.defaultdict(set)
    for line in (WORK / "wd_artists.tsv").open(encoding="utf-8"):
        f = line.rstrip("\n").split("\t")
        if len(f) > 4 and f[4]:
            anywhere[n(f[2])].add(f[4])
            for genre in by_q.get(f[0], ()):
                here[(genre, n(f[2]))].add(f[4])
    for genre, v in json.loads((WORK / "mb.json").read_text(encoding="utf-8")).items():
        for a in v.get("a", []):
            if len(a) > 4 and a[4]:
                anywhere[n(a[0])].add(a[4])
                here[(genre, n(a[0]))].add(a[4])
    return here, anywhere


def fit(act, genre):
    """How well a MusicBrainz act fits the genre: its country named in the genre (3), a family of styles both share (2),
    and each word of the genre's name in its tags or description (1)."""
    s, places = 0, set(regions(genre))
    area = " ".join(x for x in [(act.get("area") or {}).get("name"), (act.get("begin-area") or {}).get("name")] if x)
    about = " ".join([t["name"] for t in act.get("tags") or []] + [act.get("disambiguation") or ""]).casefold()
    if places and (area and (any(p.casefold() in area.casefold() for p in places) or set(regions(area.casefold())) & places) or set(regions(about)) & places):
        s += 3
    if set(families(genre)) & set(families(about)):
        s += 2
    return s + len(words(genre) & words(about))


def verdict(genre, artist, title, local, acts_cache):
    """["keep" or "drop", why, the acts the song was found under]; None when MusicBrainz couldn't be asked."""
    key = n(artist)
    if key not in acts_cache:
        r = mb("artist", query=f'artist:"{lucene(artist)}"', limit=50)
        if r is None:
            return None
        acts_cache[key] = [{k: a.get(k) for k in ("id", "name", "disambiguation", "area", "begin-area", "tags")}
                           for a in r.get("artists", []) if n(a.get("name")) == key]
    acts = {a["id"]: a for a in acts_cache[key]}
    here, anywhere = local
    if len(set(acts) | here.get((genre, key), set())) <= 1:
        return ["keep", "only one act by this name", []]
    song = song_of(title)
    r = mb("recording", query=f'recording:"{lucene(song)}" AND artist:"{lucene(artist)}"', limit=50)
    if r is None:
        return None
    hits = set()
    for rec in r.get("recordings", []):
        if n(song) and (n(song) in n(rec.get("title")) or n(rec.get("title")) in n(song)):
            hits |= {c["artist"]["id"] for c in rec.get("artist-credit", []) if isinstance(c, dict) and c.get("artist") and n(c["artist"].get("name")) == key}
    return decide(genre, artist, acts, here.get((genre, key), set()), hits)


def decide(genre, artist, acts, mine, hits):
    """The ruling, from the acts of that name, the key artist's own id for this genre (if Wikidata gives exactly one)
    and the acts the song was found under."""
    ours = next(iter(mine)) if len(mine) == 1 and mine <= set(acts) else None  # an id MusicBrainz has since merged away is no help
    about = lambda i: (acts.get(i) or {}).get("disambiguation") or ((acts.get(i) or {}).get("area") or {}).get("name") or i
    if not hits:
        return ["keep", "song not on MusicBrainz, so nothing says it is another act's", []]
    if ours:
        return (["keep", "song found under the genre's act (by id)", sorted(hits)] if ours in hits else
                ["drop", f"song is by another {artist}: {about(next(iter(hits)))}", sorted(hits)])
    best_hit = max(fit(acts[i], genre) for i in hits if i in acts) if hits & set(acts) else 0
    rivals = [(fit(a, genre), i) for i, a in acts.items() if i not in hits]
    best_rival = max(rivals) if rivals else (0, None)
    if best_rival[0] > best_hit:
        return ["drop", f"song is by the {artist} who is {about(next(iter(hits)))}; the genre fits the one who is {about(best_rival[1])} better", sorted(hits)]
    return ["keep", "song found under an act that fits the genre as well as any of that name", sorted(hits)]


def wikidata_shared(names):
    """The names (normalised) that two or more Wikidata items with a MusicBrainz artist id carry, 150 names a query."""
    cache_file = WORK / "wd_shared_names.json"
    cache = json.loads(cache_file.read_text(encoding="utf-8")) if cache_file.exists() else {}
    todo = sorted(x for x in names if x not in cache and '"' not in x)
    for i in range(0, len(todo), 150):
        part = todo[i:i + 150]
        q = ("SELECT ?name (COUNT(DISTINCT ?item) AS ?c) WHERE { VALUES ?name { " + " ".join(json.dumps(x, ensure_ascii=False) + "@en" for x in part)
             + " } ?item rdfs:label ?name; wdt:P434 ?mb } GROUP BY ?name")
        try:
            url = "https://query.wikidata.org/sparql?" + urllib.parse.urlencode({"query": q, "format": "json"})
            got = {b["name"]["value"]: int(b["c"]["value"]) for b in json.loads(urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=90).read())["results"]["bindings"]}
        except Exception as e:
            print("  .. wikidata", e, flush=True)
            continue
        cache.update({x: got.get(x, 0) for x in part})
        time.sleep(2)
    cache_file.write_text(json.dumps(cache, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return {n(x) for x, c in cache.items() if c > 1}


def main():
    picks = {k: v for k, v in json.loads((WORK / "youtube.json").read_text(encoding="utf-8")).items() if v}
    out = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {}
    acts_file = WORK / "mb_acts.json"
    acts_cache = json.loads(acts_file.read_text(encoding="utf-8")) if acts_file.exists() else {}
    local = local_ids()
    used = set()  # the videos the built song lists play go first
    for f in (ROOT / "data/songs").glob("*.js"):
        s = f.read_text(encoding="utf-8")
        used |= set(re.findall(r'"yt:([\w-]{11})"', s))
    for k, v in out.items():  # rule again on what was found before, in case the rules changed
        genre, artist = k.split("|", 1)
        if v[2] and n(artist) in acts_cache:
            out[k] = decide(genre, artist, {a["id"]: a for a in acts_cache[n(artist)]}, local[0].get((genre, n(artist)), set()), set(v[2]))
    todo = [k for k in picks if k not in out]
    shared = wikidata_shared({k.split("|", 1)[1] for k in todo}) | {a for a, ids in local[1].items() if len(ids) > 1}
    # names that are likely shared go first (several MusicBrainz ids known here, or several acts on Wikidata), then the videos in use
    todo.sort(key=lambda k: (n(k.split("|", 1)[1]) not in shared, picks[k][0] not in used))
    print(f"{sum(n(k.split('|', 1)[1]) in shared for k in todo)} of them by a name more than one act carries", flush=True)
    print(f"{len(out)} checked, {len(todo)} to go", flush=True)
    for i, k in enumerate(todo, 1):
        genre, artist = k.split("|", 1)
        v = verdict(genre, artist, picks[k][1], local, acts_cache)
        if v is None:
            continue
        out[k] = v
        if i % 10 == 0 or i == len(todo):
            for f, d in ((OUT, out), (acts_file, acts_cache)):
                f.with_suffix(".tmp").write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
                f.with_suffix(".tmp").replace(f)
            c = collections.Counter(x[0] for x in out.values())
            print(f"{time.strftime('%H:%M')} {i}/{len(todo)}: {c['keep']} kept, {c['drop']} dropped", flush=True)
    rows = [f"{k}\t{picks[k][1]}\thttps://youtu.be/{picks[k][0]}\t{v[1]}" for k, v in sorted(out.items()) if v[0] == "drop" and k in picks]
    (WORK / "review/youtube_dropped.tsv").write_text("genre|artist\tsong\tvideo\twhy\n" + "\n".join(rows) + "\n", encoding="utf-8")
    print(f"{len(rows)} dropped, listed in work/review/youtube_dropped.tsv")


if __name__ == "__main__":
    main()
