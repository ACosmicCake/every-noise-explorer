"""Fetch Every Noise's own page for each genre that genre_artists.json has no list for, and keep its artists in the same form.

    python scripts/fetch_genre_pages.py WORKFOLDER path/to/genre_artists.json

The capture genre_artists.json comes from misses about 380 genres (most of them added to Every Noise late). Each genre's
page, everynoise.com/engenremap-<slug>.html, still lists its artists, each with an example song: the Spotify track id,
its 30-second preview and the title, and the size the name is drawn at, which is the weight genre_artists.json keeps.
Writes WORKFOLDER/genre_artists_more.json as {slug: [[weight, preview, track id, artist, track], ...]}, strongest first;
build_songs.py reads it beside genre_artists.json. A stopped run carries on: a genre already there is not fetched again.
About one request a second, with the User-Agent site-check/1.0 and nothing else about whoever runs it.
"""
import html
import json
import re
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ITEM = re.compile(r'<div id=item\d+ preview_url="([^"]*)"[^>]*?font-size: (\d+)%[^>]*?onclick="playx\(&quot;([0-9A-Za-z]{22})&quot;, &quot;(.*?)&quot;, this\);" title="e\.g\. (.*?)">')


def get(url):
    for n in range(6):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "site-check/1.0"}), timeout=60) as r:
                return r.read().decode("utf-8", "replace")
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            print("  retry", e.code, flush=True)
        except Exception as e:
            print("  retry", e, flush=True)
        time.sleep(10 * (n + 1))
    return None


def rows(page):
    out = []
    for preview, size, track_id, artist, title in ITEM.findall(page):
        artist = html.unescape(html.unescape(artist))
        title = html.unescape(title)  # "Artist &quot;Track&quot;" -> Artist "Track"
        if title.startswith(artist + ' "') and title.endswith('"'):
            title = title[len(artist) + 2:-1]
        out.append([int(size), preview.rsplit("/", 1)[-1] if preview else "", track_id, artist, title])
    return sorted(out, key=lambda r: -r[0])


def main():
    work, lists = Path(sys.argv[1]), json.loads(Path(sys.argv[2]).read_text(encoding="utf-8"))
    s = (ROOT / "data" / "genres.js").read_text(encoding="utf-8")
    genres = json.loads(s[s.index("=") + 1:].strip().rstrip(";"))["genres"]
    out_path = work / "genre_artists_more.json"
    more = json.loads(out_path.read_text(encoding="utf-8")) if out_path.exists() else {}
    todo = [g["slug"] for g in genres if g["slug"] not in lists and g["slug"] not in more]
    print(len(todo), "genre pages to fetch", flush=True)
    for i, slug in enumerate(todo):
        page = get(f"https://everynoise.com/engenremap-{slug}.html")
        more[slug] = rows(page) if page else []
        if i % 20 == 19 or i == len(todo) - 1:
            out_path.write_text(json.dumps(more, ensure_ascii=False), encoding="utf-8")
            print(f"{i + 1}/{len(todo)}  {slug}: {len(more[slug])} artists", flush=True)
        time.sleep(1)
    out_path.write_text(json.dumps(more, ensure_ascii=False), encoding="utf-8")
    print("done:", sum(1 for v in more.values() if v), "genres with artists,", sum(1 for v in more.values() if not v), "with none")


if __name__ == "__main__":
    main()
