"""Finds the whole song on YouTube for every song that plays as an Apple preview: python scripts/fetch_full.py

Apple's previews are 30 seconds long, and its whole songs need Apple Music. So for each Apple song in the built song
lists (data/songs), this asks Apple's lookup for the song's length, searches YouTube for the artist and title, and keeps
a video only when all of these hold:
  - it comes from the artist's "Topic" channel or their own channel, or names the artist in its title and is on a
    label's channel ("... Records") or calls itself the official upload ("Official Audio", "audio oficial");
  - every word of the song's title is in the video's title;
  - it is not a live, cover, karaoke, remix, sped-up or other stand-in version, unless the song's own title says so;
  - its length is within 6 % (at least 8 seconds) of the length Apple gives, which rules out live takes, edits and
    other songs of the same name;
  - YouTube lets it play embedded.
Answers go into work/full.json ("am:<Apple id>": video id, or "" for none), and song lengths into work/apple_len.json,
so the run can stop and pick up again. build_songs.py adds each video to its row; the page plays it whole and falls
back to the preview if the video won't play.

  python scripts/fetch_full.py --spotify [N]
does the same for songs that are on Spotify, so that a listener without Spotify (or whose Spotify only gives previews)
hears the whole song from YouTube without a YouTube key or a search at play time. It takes the first N songs of each
genre's list (4 unless given; the ones that play first), most popular genres first. Spotify gives no song lengths
without an account, so for these only the artist's own "Topic" channel or their own channel counts (a label's or
someone else's upload, whose length can't be checked, is left out). Answers go into the same work/full.json, keyed by the Spotify id. Then run audit_full.py and build_songs.py."""
import json, re, sys, time, glob, urllib.parse, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
from fetch_youtube import search, embeddable, minutes, UA  # the same YouTube search, without a key

WORK = ROOT / "work"
OUT, LENS = WORK / "full.json", WORK / "apple_len.json"
n = lambda s: re.sub(r"[\W_]+", "", (s or "").casefold())
ws = lambda s: re.findall(r"\w+", (s or "").casefold())
STANDIN = re.compile(r"\blive\b|en vivo|ao vivo|concert|cover|karaoke|remix|\bmix\b|sped up|slowed|nightcore|8d|"
                     r"instrumental|acapella|a cappella|reaction|lesson|tutorial|full album|reverb|bass boost|"
                     r"\bedit\b|version|demo|rehearsal|session|piano|acoustic|extended|tribute|in the style of", re.I)


def save(path, data):
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    for _ in range(20):
        try:
            return tmp.replace(path)
        except PermissionError:
            time.sleep(1)


def apple_songs():
    """{Apple id: (artist, title)} for every row that plays an Apple preview."""
    out = {}
    for p in glob.glob(str(ROOT / "data/songs/*.js")):
        t = Path(p).read_text(encoding="utf-8")
        for rows in json.loads(t[t.index("]=") + 2:].rstrip().rstrip(";")).values():
            for r in rows:
                if r[0].startswith("a:") and r[1].startswith("am:"):
                    out[r[1][3:]] = (r[2], r[3])
    return out


def spotify_songs(per_genre=4):
    """{Spotify id: (artist, title)} for the first songs of every genre's list, most popular genres first."""
    order = {g["slug"]: g.get("rank", 10**6) for g in json.loads((ROOT / "data/genres.json").read_text(encoding="utf-8"))["genres"]} if (ROOT / "data/genres.json").exists() else {}
    lists = []
    for p in glob.glob(str(ROOT / "data/songs/*.js")):
        t = Path(p).read_text(encoding="utf-8")
        lists += json.loads(t[t.index("]=") + 2:].rstrip().rstrip(";")).items()
    lists.sort(key=lambda x: order.get(x[0], 10**6))
    out = {}
    for _, rows in lists:
        for r in [r for r in rows if re.fullmatch(r"[A-Za-z0-9]{22}", r[1] or "")][:per_genre]:
            out.setdefault(r[1], (r[2], r[3]))
    return out


def lengths(ids, lens):
    """Song lengths in seconds from Apple's lookup, 150 songs a request."""
    todo = [i for i in ids if i not in lens]
    for k in range(0, len(todo), 150):
        part = todo[k:k + 150]
        for tries in range(4):
            try:
                url = "https://itunes.apple.com/lookup?" + urllib.parse.urlencode({"id": ",".join(part), "entity": "song"})
                got = json.loads(urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30).read())["results"]
                break
            except Exception as e:
                print("  .. apple", e, flush=True)
                time.sleep(30 * (tries + 1))
        else:
            continue
        found = {str(x["trackId"]): round(x["trackTimeMillis"] / 1000) for x in got if x.get("trackId") and x.get("trackTimeMillis")}
        lens.update({i: found.get(i, 0) for i in part})
        save(LENS, lens)
        time.sleep(6)  # Apple's search allows about 20 requests a minute, and fetch_apple.py may be running too
    return lens


def pick(artist, title, secs):
    """The video id of the whole song, "" when nothing fits, None when YouTube didn't answer. A second search adds
    "topic", which brings up the album version on the artist's Topic channel when the official video is an edit."""
    for q in (f"{artist} {title}", f"{artist} {title} topic"):
        found = search(q)
        if found is None:
            return None
        got = choose(found, artist, title, secs)
        if got:
            return got
    return ""


def whose(artist, t, ch):
    """"topic" or "own" when the video is on the artist's Topic or own channel, "label" when it names the artist and is on
    a label's channel or calls itself the official upload, else "" (a fan, a TV station, a school band)."""
    a = n(artist)
    core = n(re.sub(r"^(the|los|las|la|le|les|die|el|il|i|de|het)\s+", "", artist, flags=re.I)) or a  # "Kjarkas Official" for Los Kjarkas
    cn = n(ch)
    if ch.endswith(" - Topic") and n(ch[:-8]) == a:
        return "topic"
    if any(cn in (x, x + "vevo", x + "official", "official" + x, x + "music", x + "band") or (x and cn.startswith(x) and len(cn) - len(x) <= 8) for x in {a, core}):
        return "own"
    named = a in n(t) or core in n(t)
    if named and (re.search(r"records|recordings|label|vevo|official|officiel|oficial", ch, re.I)  # a label's channel, or an upload that says it is the official one
                  or re.search(r"official|oficial|officiel|offiziell|ufficiale|公式", t, re.I)):
        return "label"
    return ""


def choose(found, artist, title, secs):
    words = [w for w in ws(re.sub(r"\s*[(\[].*?[)\]]", "", title)) if len(w) > 1] or ws(title)
    allowed = set(ws(title))
    best = []
    for vid, t, ch, ln in found:
        who = whose(artist, t, ch)
        if not who or not all(w in ws(t) for w in words):
            continue
        topic, own = who == "topic", who in ("topic", "own")
        m = STANDIN.search(t)
        if m and not set(ws(m.group(0))) <= allowed:
            continue
        s = minutes(ln) * 60
        if not s or (secs and abs(s - secs) > max(8, secs * 0.06)) or (not secs and not own) or s > 20 * 60:
            continue
        best.append((0 if topic else 1 if own else 2, abs(s - secs) if secs else 0, vid))
    return next((vid for _, _, vid in sorted(best) if embeddable(vid)), "")


def main_spotify(per_genre):
    songs = spotify_songs(per_genre)
    out = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {}
    todo = [i for i in songs if i not in out]
    print(f"{len(songs)} Spotify songs (the first {per_genre} of each genre), {len(songs) - len(todo)} looked for, {len(todo)} to go", flush=True)
    fails = 0
    for k, i in enumerate(todo, 1):
        artist, title = songs[i]
        try:
            got = pick(artist, title, 0)
        except Exception as e:
            print("!!", artist, title, e, flush=True)
            got = None
        if got is None:
            fails += 1
            time.sleep(min(600, 30 * fails))
            continue
        fails = 0
        out[i] = got
        if k % 25 == 0 or k == len(todo):
            save(OUT, out)
            print(f"{time.strftime('%H:%M')} {k}/{len(todo)}, {sum(1 for v in out.values() if v)} found", flush=True)
        time.sleep(1)
    save(OUT, out)


def main():
    if "--spotify" in sys.argv:
        rest = sys.argv[sys.argv.index("--spotify") + 1:]
        return main_spotify(int(rest[0]) if rest and rest[0].isdigit() else 4)
    songs = apple_songs()
    out = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {}
    lens = lengths(list(songs), json.loads(LENS.read_text(encoding="utf-8")) if LENS.exists() else {})
    todo = [i for i in songs if f"am:{i}" not in out]
    print(f"{len(songs)} Apple songs, {len(out)} looked for, {len(todo)} to go; {sum(1 for i in songs if lens.get(i))} with a length", flush=True)
    fails = 0
    for k, i in enumerate(todo, 1):
        artist, title = songs[i]
        try:
            got = pick(artist, title, lens.get(i, 0))
        except Exception as e:
            print("!!", artist, title, e, flush=True)
            got = None
        if got is None:
            fails += 1
            time.sleep(min(600, 30 * fails))
            continue
        fails = 0
        out[f"am:{i}"] = got
        if k % 25 == 0 or k == len(todo):
            save(OUT, out)
            print(f"{time.strftime('%H:%M')} {k}/{len(todo)}, {sum(1 for v in out.values() if v)} found", flush=True)
        time.sleep(1)


if __name__ == "__main__":
    main()
