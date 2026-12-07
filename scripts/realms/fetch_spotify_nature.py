"""Fetch the tracks of hand-picked nature-recording albums on Spotify, for the Animals realm:

    python scripts/realms/fetch_spotify_nature.py

The albums are listed by hand in scripts/realms/hand_picked.json under "animals_spotify" (album id: what it is): recordists
whose work is worth hearing (Roger Payne's whales, Chris Watson, Jean C. Roché), not "nature sounds for sleep" channels.
Spotify's public embed page for each album (open.spotify.com/embed/album/<id>, no key, no account) gives each track's id,
title, credited artists (often the species itself: "Dr. Roger Payne, Humpback Whale"), length and 30-second preview.
Writes work/realms/animals/spotify.json; build_animals.py matches the tracks to species by name. Nothing is downloaded:
the page plays Spotify's own preview and links to the track. About one request a second, User-Agent site-check/1.0.
"""
import json, os, re, time, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, "work", "realms", "animals", "spotify.json")
HAND = json.load(open(os.path.join(ROOT, "scripts", "realms", "hand_picked.json"), encoding="utf-8")).get("animals_spotify", {})


def album(aid):
    req = urllib.request.Request("https://open.spotify.com/embed/album/" + aid, headers={"User-Agent": "site-check/1.0"})
    for n in range(5):
        try:
            html = urllib.request.urlopen(req, timeout=60).read().decode("utf-8", "replace"); break
        except Exception as e:
            print("  retry", e, flush=True); time.sleep(10 * (n + 1))
    else:
        return None
    m = re.search(r'<script id="__NEXT_DATA__" type="application/json">(.*?)</script>', html)
    e = json.loads(m.group(1))["props"]["pageProps"]["state"]["data"]["entity"] if m else {}
    return {"name": e.get("name", ""), "by": e.get("subtitle", ""), "tracks": [
        {"id": t["uri"].rsplit(":", 1)[-1], "title": t.get("title", ""), "artists": [a.strip() for a in re.split(r",\s*", (t.get("subtitle") or "").replace(" ", " "))],
         "ms": t.get("duration"), "preview": ((t.get("audioPreview") or {}).get("url") or "").rsplit("/", 1)[-1]} for t in e.get("trackList", [])]}


def main():
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    got = json.load(open(OUT, encoding="utf-8")) if os.path.exists(OUT) else {}
    for aid in HAND:
        if aid.startswith("_") or aid in got: continue
        a = album(aid)
        if a: got[aid] = a; print(aid, a["name"], len(a["tracks"]), "tracks", flush=True)
        json.dump(got, open(OUT, "w", encoding="utf-8"), ensure_ascii=False)
        time.sleep(1)
    print("albums:", len(got), "tracks:", sum(len(a["tracks"]) for a in got.values()))


if __name__ == "__main__":
    main()
