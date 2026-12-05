"""Finds a YouTube video for each key artist that still has no song: python scripts/fetch_youtube.py

Reads data/songs (the built song lists) for key rows with no song, searches YouTube for the artist with the genre's
name, and keeps a video only from the artist's own channel: YouTube's "<artist> - Topic" channel or the act's own
official channel. Live versions, remixes, interviews and whole albums are passed over. Each answer, or the lack of
one, goes into work/youtube.json ("genre|artist": [video id, title] or []), so the run can stop and pick up again.
build_songs.py uses these only where Spotify, Apple and the hand-picked songs have nothing."""
import json, re, sys, time, glob, urllib.parse, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "work/youtube.json"
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) site-check/1.0", "Accept-Language": "en"}
SKIP = re.compile(r"\blive\b|en vivo|ao vivo|concert|remix|\bmix\b|\bedit\b|cover|karaoke|interview|full album|album stream|"
                  r"documentary|trailer|teaser|snippet|reaction|lesson|tutorial|playthrough|sped up|slowed|nightcore|8d audio|"
                  r"instrumental|acapella|a cappella|backing track|lyric video|\blyrics\b|behind the scenes|making of|"
                  r"podcast|episode|\bep\.? ?\d|session|rehearsal|unboxing|\bvlog\b|tribute|in the style of|speech|discurso|"
                  r"^\d{1,2} de \w+ de \d{4}$|^\d{4}[-./]\d{1,2}[-./]\d{1,2}", re.I)
n = lambda s: re.sub(r"[\W_]+", "", s.casefold())


def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=20).read().decode("utf-8", "replace")


def search(q):
    html = get("https://www.youtube.com/results?" + urllib.parse.urlencode({"search_query": q}))
    m = re.search(r"var ytInitialData = (\{.*?\});</script>", html)
    if not m:
        return None
    out = []

    def walk(o):
        if isinstance(o, dict):
            v = o.get("videoRenderer")
            if v and len(out) < 20:
                out.append((v["videoId"], "".join(r["text"] for r in v["title"]["runs"]),
                            "".join(r["text"] for r in v.get("ownerText", {}).get("runs", [])), (v.get("lengthText") or {}).get("simpleText", "")))
            for x in o.values():
                walk(x)
        elif isinstance(o, list):
            for x in o:
                walk(x)
    walk(json.loads(m.group(1)))
    return out


def embeddable(vid):
    try:
        get("https://www.youtube.com/oembed?" + urllib.parse.urlencode({"url": "https://www.youtube.com/watch?v=" + vid, "format": "json"}))
        return True
    except Exception:
        return False


def minutes(t):
    p = [int(x) for x in t.split(":")] if t and re.fullmatch(r"[\d:]+", t) else [0]
    return sum(v * 60 ** i for i, v in enumerate(reversed(p))) / 60


def title_of(t, artist, topic):
    """The song's name: a Topic upload is titled by the song alone; an official one as "Artist - Song (Official Video)"."""
    if topic:
        return t.strip()
    t = re.sub(r"\s*[(\[【][^)\]】]*(?:official|video|audio|hd|4k|mv|visuali[sz]er|remaster)[^)\]】]*[)\]】]", "", t, flags=re.I)
    t = re.sub(r"\s+[-–—|]\s+(?:official|video|audio|lyric|clip|hd\b|4k\b|mv\b|videoclip).*$", "", t, flags=re.I)
    parts = re.split(r"\s+[-–—|]\s+", t, maxsplit=1)
    if len(parts) == 2 and n(artist) in n(parts[0]):
        t = parts[1]
    return t.strip(" -–—|\"'") or t


def pick(artist, genre):
    found = search(f"{artist} {genre}")
    if found is None:
        return None
    a = n(artist)
    if not a:
        return []
    for vid, t, ch, ln in found:
        topic = ch.endswith(" - Topic") and n(ch[:-8]) == a
        own = topic or n(ch) in (a, a + "vevo", a + "official", "official" + a, a + "music", a + "band")
        if not own or SKIP.search(t) or not 1 <= minutes(ln) <= 15:
            continue
        if embeddable(vid):
            return [vid, title_of(t, artist, topic)]
    return []


def blanks():
    """(genre, artist) of key rows with no song, the artists Apple already looked for first."""
    G = {g["slug"]: g["genre"] for g in json.loads((ROOT / "data/genres.json").read_text(encoding="utf-8"))["genres"]}
    apple_file = ROOT / "work/apple.json"
    asked = set(json.loads(apple_file.read_text(encoding="utf-8"))) if apple_file.exists() else set()
    out = []
    for p in glob.glob(str(ROOT / "data/songs/*.js")):
        t = Path(p).read_text(encoding="utf-8")
        for slug, rows in json.loads(t[t.index("]=") + 2:].rstrip().rstrip(";")).items():
            out += [(G[slug], r[2]) for r in rows if len(r) > 4 and not r[1] and not r[3]]
    return sorted(set(out), key=lambda x: (x[1] not in asked, x[0], x[1]))


def main():
    cache = json.loads(CACHE.read_text(encoding="utf-8")) if CACHE.exists() else {}
    todo = [x for x in blanks() if f"{x[0]}|{x[1]}" not in cache]
    print(f"{len(cache)} already looked for, {len(todo)} to go", flush=True)
    fails = 0
    for i, (genre, artist) in enumerate(todo, 1):
        try:
            got = pick(artist, genre)
        except Exception as e:
            got = None
            print("!!", artist, e, flush=True)
        if got is None:  # YouTube answered with something other than results: wait, then go on
            fails += 1
            time.sleep(min(600, 30 * fails))
            continue
        fails = 0
        cache[f"{genre}|{artist}"] = got
        if i % 25 == 0 or i == len(todo):
            tmp = CACHE.with_suffix(".tmp")
            tmp.write_text(json.dumps(cache, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
            for _ in range(20):
                try:
                    tmp.replace(CACHE)
                    break
                except PermissionError:
                    time.sleep(1)
            print(f"{time.strftime('%H:%M')} {i}/{len(todo)}, {sum(1 for v in cache.values() if v)} found", flush=True)
        time.sleep(1)


if __name__ == "__main__":
    main()
