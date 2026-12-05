"""Ask Apple's public search for the songs of the key artists that the Every Noise data has no song for, or only a song
borrowed from another genre, and of the acts whose song in a genre is a live recording or a remix that the genre is not
about; keep the answers in WORKFOLDER/apple.json for build_songs.py.

    python scripts/fetch_apple.py WORKFOLDER path/to/genre_artists.json     (run after build_songs.py; it can be stopped and run again)

Only the artist's name is sent, as the page itself does. Apple allows about 20 searches a minute, so the whole list takes
hours: genres with nothing or almost nothing to play go first, then live recordings and remixes among the key artists'
songs, then the rest by popularity; the answers are saved as they come, so a build can use them at any point.
"""
import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_songs import standin

ROOT = Path(__file__).resolve().parent.parent
WORK = Path(sys.argv[1])
CACHE = WORK / "apple.json"
KEEP = ("artistId", "artistName", "trackId", "trackName", "previewUrl", "primaryGenreName", "collectionId", "collectionName")


def wanted():
    """Key artists, in genre order, whose row has no song or a song that is not from that genre's own Every Noise list."""
    genres = json.loads((ROOT / "data/genres.json").read_text(encoding="utf-8"))["genres"]
    own = {}
    for slug, rows in json.loads(Path(sys.argv[2]).read_text(encoding="utf-8")).items():
        for r in rows:
            own.setdefault(r[2], set()).add(slug)
    shards = {}
    for f in (ROOT / "data/songs").glob("*.js"):
        t = f.read_text(encoding="utf-8")
        shards.update(json.loads(t[t.index("=", t.index("]")) + 1:].rstrip().rstrip(";")))
    gaps, live = {}, {}  # genre -> key artists with no song of the genre's own; genre -> (key?, artist) behind a live recording or remix
    for g in genres:
        for r in shards.get(g["slug"], []):
            if len(r) > 4 and r[4] and (not r[1] or g["slug"] not in own.get(r[1], ())):
                gaps.setdefault(g["slug"], []).append(r[2])
            elif r[1] and standin(r[3], g):
                live.setdefault(g["slug"], []).append((len(r) > 4, r[2]))
    playable = {g["slug"]: sum(1 for r in shards.get(g["slug"], []) if r[0]) for g in genres}
    sparse = sorted((g for g in genres if playable[g["slug"]] < 5), key=lambda g: playable[g["slug"]])
    order = [a for g in sparse for a in gaps.get(g["slug"], [])]
    order += [a for g in genres for k, a in live.get(g["slug"], []) if k]
    order += [a for g in genres for a in gaps.get(g["slug"], [])]
    order += [a for g in genres for k, a in live.get(g["slug"], []) if not k]
    return list(dict.fromkeys(order))


def ask(artist):
    q = urllib.parse.urlencode({"term": artist, "entity": "song", "attribute": "artistTerm", "limit": "200"})
    req = urllib.request.Request("https://itunes.apple.com/search?" + q, headers={"User-Agent": "site-check/1.0"})
    with urllib.request.urlopen(req, timeout=30) as r:
        found = json.loads(r.read().decode("utf-8")).get("results", [])
    return [{k: x.get(k) for k in KEEP} for x in found if x.get("previewUrl")]


def main():
    cache = json.loads(CACHE.read_text(encoding="utf-8")) if CACHE.exists() else {}
    todo = [a for a in wanted() if a not in cache]
    print(f"{len(cache)} artists already asked, {len(todo)} to go", flush=True)
    wait, done = 3.5, 0
    for artist in todo:
        for tries in range(6):
            try:
                cache[artist] = ask(artist)
                break
            except urllib.error.HTTPError as e:
                if e.code not in (403, 429, 500, 502, 503):
                    cache[artist] = []
                    break
                print(f"{time.strftime('%H:%M')} Apple said {e.code}: resting", flush=True)
                time.sleep(60 * (tries + 1))  # asked too often: rest, then go on more slowly
                wait = min(wait + .5, 6)
            except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
                print(f"{time.strftime('%H:%M')} no answer ({e}): waiting", flush=True)
                time.sleep(30)
        done += 1
        if done % 25 == 0 or done == len(todo):
            tmp = CACHE.with_suffix(".tmp")
            tmp.write_text(json.dumps(cache, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
            for _ in range(20):  # on Windows the file can't be swapped while a build is reading it: try again shortly
                try:
                    tmp.replace(CACHE)
                    break
                except PermissionError:
                    time.sleep(3)
            print(f"{time.strftime('%H:%M')} {done}/{len(todo)}", flush=True)
        time.sleep(wait)


if __name__ == "__main__":
    main()
