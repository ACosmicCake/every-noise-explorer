"""Confirms on MusicBrainz which act Every Noise's own key-artist songs are by, when more than one act carries the name:
python scripts/check_own.py      (after build_songs.py, which lists them in work/review/own_shared.tsv)

Every Noise's own song is an exact Spotify track, but a name such as Pantera, Europe or Noah belongs to several acts, so
that alone doesn't say the genre's act is the one on the track. Such a song goes before the genre's example only when
MusicBrainz confirms it, with the same reasoning scripts/check_youtube.py uses for videos, made stricter:
  - kept: only one act by this name on MusicBrainz; or the song is found under the act Wikidata gives for this genre;
    or it is found under an act that fits the genre (country, family of styles, tags) better than every other act of
    that name;
  - moved back (after the genre's example): the song isn't on MusicBrainz, it is found under another act, or the acts
    of that name fit the genre equally well.
Answers go into work/own_check.json ("genre|artist": ["keep" or "back", why, acts the song is under]); build_songs.py
reads them. Resumable; MusicBrainz is asked at most once every 3 seconds, User-Agent "site-check/1.0".
"""
import json, sys, time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
from check_youtube import mb, lucene, song_of, local_ids, fit, n  # the same searches and the same idea of fit

WORK = ROOT / "work"
OUT = WORK / "own_check.json"


def rule(genre, artist, title, local, acts_cache):
    key = n(artist)
    if key not in acts_cache:
        r = mb("artist", query=f'artist:"{lucene(artist)}"', limit=50)
        if r is None:
            return None
        acts_cache[key] = [{k: a.get(k) for k in ("id", "name", "disambiguation", "area", "begin-area", "tags")}
                           for a in r.get("artists", []) if n(a.get("name")) == key]
    acts = {a["id"]: a for a in acts_cache[key]}
    mine = local[0].get((genre, key), set())
    if len(set(acts) | mine) <= 1:
        return ["keep", "only one act by this name", []]
    song = song_of(title)
    r = mb("recording", query=f'recording:"{lucene(song)}" AND artist:"{lucene(artist)}"', limit=50)
    if r is None:
        return None
    hits = set()
    for rec in r.get("recordings", []):
        if n(song) and (n(song) in n(rec.get("title")) or n(rec.get("title")) in n(song)):
            hits |= {c["artist"]["id"] for c in rec.get("artist-credit", []) if isinstance(c, dict) and c.get("artist") and n(c["artist"].get("name")) == key}
    about = lambda i: (acts.get(i) or {}).get("disambiguation") or ((acts.get(i) or {}).get("area") or {}).get("name") or i
    if not hits:
        return ["back", "song not found on MusicBrainz, so nothing confirms which act it is", []]
    ours = next(iter(mine)) if len(mine) == 1 and mine <= set(acts) else None
    if ours:
        return (["keep", f"song found under the genre's own {artist} ({about(ours)}), by Wikidata's id", sorted(hits)] if ours in hits
                else ["back", f"song found under another {artist} ({about(next(iter(hits)))})", sorted(hits)])
    best_hit = max((fit(acts[i], genre), i) for i in hits if i in acts) if hits & set(acts) else (0, None)
    rivals = [(fit(a, genre), i) for i, a in acts.items() if i not in hits]
    best_rival = max(rivals) if rivals else (-1, None)
    if best_hit[1] and best_hit[0] > best_rival[0]:
        return ["keep", f"song found under the {artist} who is {about(best_hit[1])}, the act of that name that fits {genre} best", sorted(hits)]
    return ["back", f"song found under the {artist} who is {about(next(iter(hits)))}, but another act of that name fits {genre} as well or better", sorted(hits)]


def main():
    todo = [l.rstrip("\n").split("\t") for l in (WORK / "review/own_shared.tsv").open(encoding="utf-8") if l.strip()]
    out = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {}
    acts_file = WORK / "mb_acts.json"
    acts_cache = json.loads(acts_file.read_text(encoding="utf-8")) if acts_file.exists() else {}
    local = local_ids()
    todo = [t for t in todo if f"{t[0]}|{t[1]}" not in out]
    print(f"{len(out)} checked, {len(todo)} to go", flush=True)
    for i, (genre, artist, title) in enumerate(todo, 1):
        v = rule(genre, artist, title, local, acts_cache)
        if v is None:
            continue
        out[f"{genre}|{artist}"] = v
        print(f"{genre} | {artist} | {title}: {v[0]}, {v[1]}", flush=True)
        if i % 10 == 0 or i == len(todo):
            for f, d in ((OUT, out), (acts_file, acts_cache)):
                f.with_suffix(".tmp").write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
                f.with_suffix(".tmp").replace(f)
    print(sum(v[0] == "keep" for v in out.values()), "kept,", sum(v[0] == "back" for v in out.values()), "moved back")


if __name__ == "__main__":
    main()
