"""Split Every Noise's per-genre song lists into data/songs/0.js .. 63.js, which the page loads as needed.

    python scripts/build_songs.py WORKFOLDER path/to/genre_artists.json     (run after build_data.py and build_artists.py)

Source: data/raw/genre_artists.json of https://github.com/HoangTran0410/everynoise, which holds for each genre
the artists at the top of its Every Noise page as [weight, preview, track id, artist, track], strongest first.
data/key_artists.json then puts each genre's key artists first. One with no song in that list gets its song from another
genre's list, or a row without a song, which the page fills when it is played.
"""
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_artists import WORK, extra, norm

OFFBEAT = re.compile(r"improv|free jazz|avant|experiment|noise|electroac|sound art|concrete")
SHARDS = 64  # app.js uses the same number
SOUND = ("electric", "bouncy", "energy", "dynamics", "instrumental")
# genres that were renamed between the two captures
OLD = {"musicapitiusa": "msicapitiusa", "gabber": "gabba", "pixel": "minecraft"}
ROOT = Path(__file__).resolve().parent.parent


def valid(preview, track_id):
    return re.fullmatch(r"[0-9a-f]{40}", preview) and re.fullmatch(r"[A-Za-z0-9]{22}", track_id)


def main():
    genres = json.loads((ROOT / "data/genres.json").read_text(encoding="utf-8"))["genres"]
    lists = json.loads(Path(sys.argv[2]).read_text(encoding="utf-8"))
    key_file = ROOT / "data/key_artists.json"
    keys = json.loads(key_file.read_text(encoding="utf-8")) if key_file.exists() else {}
    shards = [{} for _ in range(SHARDS)]
    covered = songs = blank = 0
    facts = extra()
    # in music that is improvised or experimental, a jazz standard shows an artist's other side, so use another song
    std_file = WORK / "standards.json"
    standards = {norm(t) for t in json.loads(std_file.read_text(encoding="utf-8")) + ["Moonlight in Vermont"]} if std_file.exists() else set()
    plain = lambda t: norm(re.sub(r"\s+-\s+.*$|\s*[(\[].*$", "", t))
    by_artist = {}  # artist -> [(genre, weight, row)] over all genres
    for slug, rows in lists.items():
        for weight, preview, track_id, artist, track in rows:
            if valid(preview, track_id):
                by_artist.setdefault(norm(artist), []).append((slug, weight, [preview, track_id, artist, track]))

    by_slug = {g["slug"]: g for g in genres}
    sd = {d: (sum((g[d] - sum(h[d] for h in genres) / len(genres)) ** 2 for g in genres) / len(genres)) ** .5 for d in SOUND}

    def alike(g, slug):
        """Could a song from that genre be by the same act? Two acts can share even a long name (The Impossibles: Thai pop, Austin rock)."""
        o = by_slug.get(slug)
        if not o:
            return False
        far = sum(((g[d] - o[d]) / sd[d]) ** 2 for d in SOUND) ** .5
        return far <= 2 or bool(set(g["families"]) & set(o["families"]))

    def elsewhere(g, name, related, skip=False):
        """The artist's heaviest song in a related genre; in any genre that sounds alike only for names too long to be shared by chance."""
        hits = [h for h in by_artist.get(norm(name), []) if not (skip and plain(h[2][3]) in standards)]
        near = [h for h in hits if h[0] in related] or ([h for h in hits if alike(g, h[0])] if len(norm(name)) >= 9 else [])
        return max(near, key=lambda h: h[1])[2] if near else None
    index = {}  # lower-case artist -> [name, genres they are key in, other genres], for data/artists.js
    for i, g in enumerate(genres):
        seen, rows = set(), []
        for _, preview, track_id, artist, track in lists.get(g["slug"]) or lists.get(OLD.get(g["slug"]), []):
            if valid(preview, track_id) and track_id not in seen:
                seen.add(track_id)
                rows.append([preview, track_id, artist, track])
        if g["slug"] in keys:
            related = {genres[n]["slug"] for n in facts.get(g["slug"], {}).get("s", [])}
            mine, first = {norm(r[2]): r for r in rows}, []
            for name in keys[g["slug"]]:
                k = norm(name)
                offbeat = bool(OFFBEAT.search(g["genre"]))
                row = mine.get(k)
                if not row or offbeat and plain(row[3]) in standards:
                    row = elsewhere(g, name, related, offbeat) or ["", "", name, ""]
                if not row[1] or row[1] not in {r[1] for r in first}:
                    first.append([*row, 1])
                    blank += not row[1]
            used = {r[1] for r in first}
            rows = first + [r for r in rows if r[1] not in used]
        for at, r in enumerate(rows):
            name = re.sub(r"\s+", " ", r[2]).strip()
            entry = index.setdefault(name.lower(), [name, [], []])
            if name and not any(i == n for _, n in entry[1] + entry[2]):
                entry[1 if len(r) > 4 else 2].append((at, i))  # the genres where they come highest go first
        if rows:
            shards[i % SHARDS][g["slug"]] = rows
            covered += 1
            songs += len(rows)
    out = ROOT / "data/songs"
    out.mkdir(exist_ok=True)
    for k, shard in enumerate(shards):
        js = json.dumps(shard, ensure_ascii=False, separators=(",", ":"))
        (out / f"{k}.js").write_text(f"(window.EN_SONGS=window.EN_SONGS||{{}})[{k}]={js};\n", encoding="utf-8")
    digits = "0123456789abcdefghijklmnopqrstuvwxyz"
    ids = lambda a: ",".join(b36(i) for _, i in sorted(a))
    b36 = lambda n: (b36(n // 36) if n >= 36 else "") + digits[n % 36]
    lines = ["\t".join([name, ids(a), ids(b)]) for name, a, b in index.values() if name]
    (ROOT / "data/artists.js").write_text("window.EN_ARTISTS=" + json.dumps("\n".join(lines), ensure_ascii=False) + ";\n", encoding="utf-8")
    print(f"{len(lines)} artists")
    print(f"{songs} songs in {covered} of {len(genres)} genres; {blank} key artists still without a song")


main()
