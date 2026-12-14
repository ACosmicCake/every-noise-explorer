"""Checks again each whole song fetch_full.py found, by asking YouTube who uploaded it: python scripts/audit_full.py

Videos found before a rule was made stricter can be by a fan, a TV station or a school band. For every video in
work/full.json this asks YouTube's oEmbed (no key) for the video's title and channel, and keeps it only when the
channel passes fetch_full.whose() and the title still has no stand-in words (live, cover, ...) the song's own title
lacks. Answers go into work/full_audit.json (video id: [channel, title]), so each video is asked about once, and the
videos that fail into work/full_drop.json, which build_songs.py leaves out. A video that is gone is dropped too."""
import json, re, sys, time, urllib.error, urllib.parse, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
from fetch_full import apple_songs, spotify_songs, whose, ws, STANDIN, UA, save, OUT

AUDIT, DROP = ROOT / "work/full_audit.json", ROOT / "work/full_drop.json"


def oembed(vid):
    """[channel, title], [] when the video is gone or can't be embedded, None when YouTube didn't answer."""
    url = "https://www.youtube.com/oembed?" + urllib.parse.urlencode({"url": "https://www.youtube.com/watch?v=" + vid, "format": "json"})
    for tries in range(3):
        try:
            d = json.loads(urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=20).read())
            return [d.get("author_name") or "", d.get("title") or ""]
        except urllib.error.HTTPError as e:
            if e.code in (400, 401, 403, 404):
                return []
            time.sleep(10 * (tries + 1))
        except Exception:
            time.sleep(10 * (tries + 1))
    return None


def main():
    songs = {f"am:{i}": v for i, v in apple_songs().items()}
    songs.update(spotify_songs(10**6))  # Spotify songs are keyed by their bare id (fetch_full.py --spotify)
    full = json.loads(OUT.read_text(encoding="utf-8"))
    seen = json.loads(AUDIT.read_text(encoding="utf-8")) if AUDIT.exists() else {}
    live = set()  # the videos the built song lists already play go first
    for f in (ROOT / "data/songs").glob("*.js"):
        live |= set(re.findall(r'"([\w-]{11})"\]', f.read_text(encoding="utf-8")))
    todo = sorted({v for v in full.values() if v and v not in seen}, key=lambda v: v not in live)
    print(f"{len(seen)} asked before, {len(todo)} to ask", flush=True)
    for k, vid in enumerate(todo, 1):
        got = oembed(vid)
        if got is None:
            continue
        seen[vid] = got
        if k % 50 == 0 or k == len(todo):
            save(AUDIT, seen)
            print(f"{time.strftime('%H:%M')} {k}/{len(todo)}", flush=True)
        time.sleep(0.5)
    save(AUDIT, seen)
    drop = {}
    for key, vid in full.items():
        if not vid or vid not in seen or key not in songs:
            continue
        artist, title = songs[key]
        info = seen[vid]
        if not info:
            drop[vid] = "gone or not embeddable"
            continue
        ch, t = info
        m = STANDIN.search(t)
        if not whose(artist, t, ch):
            drop[vid] = f"{artist} - {title}: uploaded by {ch!r}, not the artist's channel or an official upload"
        elif m and not set(ws(m.group(0))) <= set(ws(title)):
            drop[vid] = f"{artist} - {title}: video title says {m.group(0)!r}"
    save(DROP, drop)
    print(f"{len(drop)} dropped of {sum(1 for v in full.values() if v)}", flush=True)
    for v, why in list(drop.items())[:40]:
        print(f"  {v}  {why}")


if __name__ == "__main__":
    main()
