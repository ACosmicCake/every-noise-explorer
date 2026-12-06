"""Split Every Noise's per-genre song lists into data/songs/0.js .. 63.js, which the page loads as needed.

    python scripts/build_songs.py WORKFOLDER path/to/genre_artists.json     (run after build_data.py and build_artists.py)

Source: data/raw/genre_artists.json of https://github.com/HoangTran0410/everynoise, which holds for each genre
the artists at the top of its Every Noise page as [weight, preview, track id, artist, track], strongest first.
data/key_artists.json then puts each genre's key artists first. One with no song in that list gets its song from another
genre's list, or a row without a song, which the page fills when it is played.
With WORKFOLDER/apple.json (from fetch_apple.py), a key artist with no song of their own here gets one of their songs on Apple,
as long as Apple files that act under a style that fits the genre (two acts can share a name). An act whose one Every Noise
song already stands for them in several genres gets another of their songs in the genres that borrowed it.
Karaoke, sped-up and other off-style versions are left out of genres that are not about them, and a live recording or a remix
gives way to the act's studio version (from another genre's list, else Apple) in genres that are not about those.
"Remastered" labels are taken off the titles shown. A YouTube video chosen by hand (hand_picked.json "youtube") stands for an act
in a genre where the right piece of theirs is on neither Spotify nor Apple; the page plays it through YouTube's player.
"""
import json
import re
import sys
import unicodedata
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_artists import WORK, extra, norm

OFFBEAT = re.compile(r"improv|free jazz|avant|experiment|noise|electroac|sound art|concrete")
SHARDS = 64  # app.js uses the same number
# Every Noise's own song for a key artist goes before the genre's example: "all", "checked" (only when it also passes
# own_ok's checks) or "none" (only hand picks and audited whole songs go first). Set with --own-first.
OWN_FIRST = next((a.split("=", 1)[1] for a in sys.argv if a.startswith("--own-first=")), "checked")
SOUND = ("electric", "bouncy", "energy", "dynamics", "instrumental")
# genres that were renamed between the two captures
OLD = {"musicapitiusa": "msicapitiusa", "gabber": "gabba", "pixel": "minecraft"}
ROOT = Path(__file__).resolve().parent.parent
APPLE_AUDIO = "https://audio-ssl.itunes.apple.com/itunes-assets/"  # app.js stores Apple previews as "a:" + the rest
# Apple's genre names that fit each family; the same table as APPLE_KIND in app.js
APPLE_KIND = {"Pop": "pop", "Rock": "rock|alternative|metal|blues", "Indie & Alternative": "alternative|indie|rock|pop|electronic", "Metal": "metal|rock",
              "Punk & Hardcore": "punk|rock|alternative|metal", "Hip hop & Rap": "hip.hop|rap", "Electronic & Dance": "electronic|dance|house|techno|trance|drum|dubstep",
              "Ambient & Experimental": "electronic|ambient|avant|new age|experimental|classical", "R&B, Soul & Funk": "r&b|soul|funk|disco", "Jazz": "jazz", "Blues": "blues",
              "Country & Americana": "country|americana|bluegrass|folk", "Folk & Singer-songwriter": "folk|singer|songwriter|country|world",
              "Classical & Orchestral": "classical|opera|soundtrack", "Latin & Caribbean": "latin|salsa|tropical|reggaeton|urbano|mexic|brazil|mpb|samba|sertanejo|forr|axé|bachata|merengue|cumbia",
              "Reggae & Dub": "reggae|dancehall|dub", "Afrobeat & African": "afro|african|world|highlife", "South Asian & Filmi": "bollywood|indian|tamil|telugu|punjabi|world|devotional",
              "Religious & Gospel": "christian|gospel|inspirational|devotional|religious", "Soundtrack, Stage & Spoken": "soundtrack|anime|vocal|spoken|comedy|musical", "Children's": "children"}
# versions made to stand in for a song, and the genres that are about them
COPY = re.compile(r"karaoke|in the style of|made (?:famous|popular) by|originally (?:performed|by)|backing track|lullaby version|ringtone|\binstrumental only\b|without (?:background )?vocals|performance track|accompaniment|\b(?:low|high|medium|original) key\b", re.I)
COPY_OK = re.compile(r"karaoke|ringtone|backing|cover|kids|children|lullab|workout|glee|erotica|product|beats|baby|kindie|barn|sleep|piano")
FAST = re.compile(r"\bsped[ -]?up\b|\bslowed\b|\bnightcore\b|\b8d audio\b", re.I)
FAST_OK = re.compile(r"phonk|slowed|sped|nightcore|lo-?fi|8d|weirdcore|hyperpop|funk|rap|hip hop|drill|club|meme|viral|trap|gym|witch|electronic|house|tiktok|sad")
SIDE = re.compile(r"\blive\b|\bdemo\b|remix|\bmix\)|\bedit\b|acoustic|version|instrumental|karaoke|interview|commentary|\bintro\b|\bskit\b|medley", re.I)
HOLIDAY = re.compile(r"christmas|xmas|rudolph|santa|jingle|sleigh|navidad|no[eë]l|weihnacht|reindeer|snowman|holiday", re.I)
POPULAR = re.compile(r"pop|rock|hip.hop|rap|r&b|soul|dance|electronic|alternative|funk|disco|blues", re.I)
LIVE = re.compile(r"(?:\s-\s|[(\[])[^)\]]*?\blive\b|\bunplugged\b", re.I)  # a label ("- Live", "(Live at ...)"), not "Love Don't Live"; English only: in much Brazilian and Mexican music the "ao vivo" / "en vivo" album is the known version
LIVE_OK = re.compile(r"live|jam|improv|concert|unplugged|bluegrass|comedy|spoken|freestyle|battle|batalla|worship|praise|gospel|ccm|christian|liturg", re.I)
REMIX = re.compile(r"\bremix|\brmx\b|\bclub mix\b|\bbootleg\b|\bvip mix\b|\bdub mix\b|\bextended mix\b", re.I)
REMIX_OK = re.compile(r"remix|club|dj|mix|edm|house|techno|trance|bass|dubstep|garage|moombah|electro|dance|rave|hardstyle|breaks|jungle|drum|funk|baile|phonk|reggaeton|mashup|trap|urban|latin|dembow|perreo|dancehall", re.I)
REMASTER = re.compile(r"\s*(?:[-\u2013]\s*(?:\d{4}\s+)?(?:digital(?:ly)?\s+)?(?:re-?master(?:ed|izado|izada|is[ée]e?)?|remasterizad[oa])(?:\s+(?:version|edition|\d{4}))*(?:\s*/\s*\d{4})?|[(\[](?:\d{4}\s+)?(?:digital(?:ly)?\s+)?(?:re-?master(?:ed|izado|izada|is[ée]e?)?|remasterizad[oa])(?:\s+(?:version|edition|\d{4}))*[)\]])\s*$", re.I)


def standin(title, g):
    """A live recording or a remix in a genre that is not about them."""
    return bool(LIVE.search(title) and not (LIVE_OK.search(g["genre"]) or {"Classical & Orchestral", "Jazz", "Religious & Gospel"} & set(g["families"]))
                or REMIX.search(title) and not ("Electronic & Dance" in g["families"] or REMIX_OK.search(g["genre"])))


def tidy(title):
    """Cruel Summer - 2019 Remaster -> Cruel Summer"""
    t = REMASTER.sub("", title).strip()
    return t or title


REUSED = 3  # a borrowed song that already stands for the act in this many genres is swapped for another of theirs


def anorm(s):
    """Apple.norm in apple.js"""
    s = "".join(c for c in unicodedata.normalize("NFKD", s.lower().replace("&", "and")) if not unicodedata.combining(c))
    return re.sub(r"^the(?=.{3})", "", re.sub(r"[\W_]+", "", s))


def apple_songs(artist, found, hint, kind, genre=""):
    """Apple.pick in apple.js: the songs of the act by this name whose songs fit the genre, one per album first;
    and whether that act fits the genre at all."""
    me = anorm(artist)
    solo = [x for x in found if anorm(x["artistName"] or "") == me]
    own = [x for x in solo if x["artistName"] == artist] or solo
    if not own:
        return [], True
    fit = lambda x: not kind or bool(kind.search(x.get("primaryGenreName") or ""))
    score = {}
    for x in own:
        score[x["artistId"]] = score.get(x["artistId"], 0) + 1 + 1000 * fit(x)
    sure = hint and next((x for x in own if anorm(x["trackName"] or "") == anorm(hint)), None)
    act = sure["artistId"] if sure else max(score, key=score.get)
    out, rest, albums, names = [], [], set(), set()
    for x in own:
        if x["artistId"] != act or x["trackName"] in names or COPY.search(x["trackName"] or "") or FAST.search(x["trackName"] or ""):
            continue
        names.add(x["trackName"])
        (rest if x["collectionId"] in albums else out).append(x)
        albums.add(x["collectionId"])
    if not HOLIDAY.search(genre):
        out, rest = [x for x in out if not HOLIDAY.search(x["trackName"] or "")], rest + [x for x in out if HOLIDAY.search(x["trackName"] or "")]
    songs = sorted(out, key=lambda x: bool(SIDE.search(x["trackName"] or ""))) + rest  # the act's own studio songs first
    # popular styles cross over (ABBA is "Pop" on Apple, and disco): only a clash with a style outside them counts as another act
    near = lambda x: fit(x) or bool(kind and POPULAR.search(kind.pattern) and POPULAR.search(x.get("primaryGenreName") or ""))
    return songs, sure is not None or any(near(x) for x in songs) or not songs


def apple_row(x):
    url = x["previewUrl"]
    return ["a:" + url[len(APPLE_AUDIO):] if url.startswith(APPLE_AUDIO) else url, f"am:{x['trackId']}", x["artistName"], x["trackName"]]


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
            if valid(preview, track_id) and not COPY.search(track):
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

    def kind(g):
        k = "|".join(APPLE_KIND[f] for f in g["families"] if f in APPLE_KIND)
        return re.compile(k, re.I) if k else None

    def elsewhere(g, name, related, skip=False):
        """The artist's heaviest song in a related genre; in any genre that sounds alike only for names too long to be shared by chance."""
        hits = [h for h in by_artist.get(norm(name), []) if not (skip and plain(h[2][3]) in standards)]
        near = [h for h in hits if h[0] in related] or ([h for h in hits if alike(g, h[0])] if len(norm(name)) >= 9 else [])
        return max(near, key=lambda h: h[1])[2] if near else None
    apple_file = WORK / "apple.json"
    apple = json.loads(apple_file.read_text(encoding="utf-8")) if apple_file.exists() else {}
    unfit, from_apple, swapped, studio_en, studio_apple = [], 0, 0, 0, 0  # unfit: key artists Apple knows only as an act of another style, for a look by hand
    uses = {}  # Spotify track id -> how many genres it stands in for its act
    for rows in lists.values():
        for r in rows:
            uses[r[2]] = uses.get(r[2], 0) + 1
    heard = {}  # artist -> the song titles already standing for them, so each genre gets the next
    hand = json.loads((ROOT / "scripts/hand_picked.json").read_text(encoding="utf-8"))
    picked = hand.get("song", {})  # artist, or "genre|artist" -> the song that best stands for them there
    not_same = {tuple(p) for p in hand.get("not the same act", [])}
    on_youtube, by_video = hand.get("youtube", {}), 0
    yt_file = WORK / "youtube.json"  # scripts/fetch_youtube.py: a video from their own channel, for key artists with no song anywhere
    yt_auto, by_auto = (json.loads(yt_file.read_text(encoding="utf-8")) if yt_file.exists() else {}), 0
    full_file = WORK / "full.json"  # scripts/fetch_full.py: the whole song on YouTube for songs that play an Apple preview
    full, by_full = (json.loads(full_file.read_text(encoding="utf-8")) if full_file.exists() else {}), 0
    full_drop = WORK / "full_drop.json"  # scripts/audit_full.py: videos not from the artist's channel or an official upload
    if full_drop.exists():
        gone = json.loads(full_drop.read_text(encoding="utf-8"))
        full = {k: v for k, v in full.items() if v not in gone}
    full_seen = WORK / "full_audit.json"  # and only videos the audit has looked at: fetch_full.py keeps finding more
    if full_seen.exists():
        seen = json.loads(full_seen.read_text(encoding="utf-8"))
        full = {k: v for k, v in full.items() if not v or v in seen}
    yt_check = WORK / "youtube_check.json"  # scripts/check_youtube.py: videos by another act of the same name are left out
    if yt_check.exists():
        dropped = {k for k, v in json.loads(yt_check.read_text(encoding="utf-8")).items() if v[0] == "drop"}
        yt_auto = {k: v for k, v in yt_auto.items() if k not in dropped}

    how = {}  # id(key row) -> where its song came from: own, else, apple, hand, auto, blank
    audit = json.loads(full_seen.read_text(encoding="utf-8")) if full_seen.exists() else {}
    checks = json.loads(yt_check.read_text(encoding="utf-8")) if yt_check.exists() else {}
    acts_file, wd_file = WORK / "mb_acts.json", WORK / "wd_shared_names.json"
    sq = lambda x: re.sub(r"[\W_]+", "", (x or "").casefold())
    shared = {sq(a) for a, c in (json.loads(wd_file.read_text(encoding="utf-8")) if wd_file.exists() else {}).items() if c > 1}
    shared |= {sq(a) for a, v in (json.loads(acts_file.read_text(encoding="utf-8")) if acts_file.exists() else {}).items() if len(v) > 1}
    words = lambda x: re.findall(r"\w+", (x or "").casefold())
    STANDIN = re.compile(r"\blive\b|en vivo|ao vivo|cover|karaoke|remix|tribute", re.I)
    first_checked, first_by = [], {}

    def whole_ok(g, r):
        """An Apple song counts as sure as a Spotify id when its whole song passed every check: the artist's own or
        Topic channel, every title word, no stand-in words, and for a name more than one act carries, kept by the
        MusicBrainz check for this genre."""
        v = full.get(r[1]); a = audit.get(v) if v else None
        if not a: return False
        channel, title = a
        if not (sq(channel) == sq(r[2]) or channel.casefold() == (r[2] + " - Topic").casefold()): return False
        want = [w for w in words(re.sub(r"\s*[(\[].*?[)\]]", "", r[3])) if len(w) > 1] or words(r[3])
        if not all(w in words(title) for w in want): return False
        if STANDIN.search(title) and not STANDIN.search(r[3]): return False
        if sq(r[2]) in shared and (checks.get(f"{g['genre']}|{r[2]}") or ["?"])[0] != "keep": return False
        return True

    own_file = WORK / "own_check.json"  # scripts/check_own.py: MusicBrainz confirms which act of a shared name a genre means
    own_check = json.loads(own_file.read_text(encoding="utf-8")) if own_file.exists() else {}
    own_shared = set()
    VERSION = re.compile(r"(?:\s-\s|[(\[]).*\b(live|en vivo|ao vivo|remix|(?<!mono )(?<!stereo )(?<!single )(?<!album )(?<!radio )mix|cover|karaoke|tribute|(?<!original )(?<!album )(?<!single )(?<!mono )(?<!stereo )version|versión|acoustic|acústico|instrumental|demo)\b", re.I)

    def own_ok(g, r):
        """Every Noise's own song for a key artist goes first only when it also passes checks of its own: the studio
        song, not a live, remixed, covered or other version, and for a name more than one act carries, kept by the
        MusicBrainz check for this genre."""
        if VERSION.search(r[3]) and not VERSION.search(" - " + g["genre"]): return False  # a "live" or "remix" genre keeps its own
        if sq(r[2]) in shared:
            own_shared.add((g["genre"], r[2], r[3]))
            if (own_check.get(f"{g['genre']}|{r[2]}") or checks.get(f"{g['genre']}|{r[2]}") or ["?"])[0] != "keep": return False
        return True

    def checked(g, r):
        o = how.get(id(r))
        return o == "hand" or (o == "own" and (OWN_FIRST == "all" or OWN_FIRST == "checked" and own_ok(g, r))) or (o == "apple" and whole_ok(g, r))

    def why(g, r):
        o = how.get(id(r))
        if o == "own": return "Every Noise's own song for this key artist in this genre" + ("; the studio song, and the name is this act's alone or MusicBrainz kept it" if OWN_FIRST == "checked" else "")
        if o == "hand": return "chosen by hand"
        v = full.get(r[1]); return f"Apple song; whole song from {audit[v][0]!r}, title and length match"

    def longer(rows, k):
        """The genre's own row for an act Spotify names at more length: Banda MS -> Banda MS de Sergio Lizárraga"""
        if len(k) < 5:
            return None
        return next((r for r in rows if norm(r[2]) != k and norm(r[2]).startswith(k) and (k, norm(r[2])) not in not_same), None)

    def chosen(name, title, rows):
        t, k = plain(title), norm(name)
        hits = [r for r in rows if norm(r[2]) == k] + [h[2] for h in sorted(by_artist.get(k, []), key=lambda h: -h[1])]
        return next((r for r in hits if plain(r[3]) == t), None) or next((r for r in hits if plain(r[3]).startswith(t)), None)
    index = {}  # lower-case artist -> [name, genres they are key in, other genres], for data/artists.js
    for i, g in enumerate(genres):
        seen, rows = set(), []
        for _, preview, track_id, artist, track in lists.get(g["slug"]) or lists.get(OLD.get(g["slug"]), []):
            if valid(preview, track_id) and track_id not in seen:
                seen.add(track_id)
                if COPY.search(track) and not COPY_OK.search(g["genre"]) or FAST.search(track) and not FAST_OK.search(g["genre"]):
                    continue
                rows.append([preview, track_id, artist, track])
        names = {norm(r[2]): r[2] for r in rows}
        for r in rows:  # "Los Rayos de Oaxaca Oficial" is Los Rayos de Oaxaca
            base = re.sub(r"(?:oficial|official|oficiales)$", "", norm(r[2]))
            if base != norm(r[2]) and base in names:
                r[2] = names[base]
        if g["slug"] in keys:
            related = {genres[n]["slug"] for n in facts.get(g["slug"], {}).get("s", [])}
            mine, first = {norm(r[2]): r for r in rows}, []
            for name in keys[g["slug"]]:
                k = norm(name)
                offbeat = bool(OFFBEAT.search(g["genre"]))
                row = mine.get(k) or longer(rows, k)
                src = "own"  # the genre's own Every Noise song by this act
                if not row or offbeat and plain(row[3]) in standards:
                    row = elsewhere(g, name, related, offbeat)
                    src = "else"  # borrowed by name from another genre's list
                    found = apple.get(name)
                    if found is not None and (not row or uses.get(row[1], 0) >= REUSED):
                        songs_, fits = apple_songs(name, found, row[3] if row else "", kind(g), g["genre"])
                        if not fits and name not in hand["add"].get(g["genre"], []):  # an act put here by hand is the right one
                            unfit.append(f"{g['genre']}\t{name}\t{', '.join(sorted({x['primaryGenreName'] or '' for x in songs_}))}")
                        else:
                            used = heard.get(k, set()) | ({plain(row[3])} if row else set())
                            pick = next((x for x in songs_ if plain(x["trackName"]) not in used), songs_[0] if songs_ and not row else None)
                            if pick:
                                swapped += bool(row)
                                from_apple += not row
                                row = apple_row(pick); src = "apple"
                    if not row: row, src = ["", "", name, ""], "blank"
                want = picked.get(f"{g['genre']}|{name}") or picked.get(name)
                if want:  # the song chosen by hand: from the Every Noise data if it is there, else on Apple, else a title for the page to look for
                    hit = chosen(name, want, rows)
                    if not hit and apple.get(name):
                        songs_, fits = apple_songs(name, apple[name], want, kind(g), g["genre"])
                        x = next((x for x in songs_ if plain(x["trackName"]) == plain(want)), None) or next((x for x in songs_ if plain(x["trackName"]).startswith(plain(want))), None)
                        hit = apple_row(x) if x else None
                    row = hit or ["", "", name, want]; src = "hand"
                if row[3]:
                    heard.setdefault(k, set()).add(plain(row[3]))
                if not row[1] or row[1] not in {r[1] for r in first}:
                    first.append([*row, 1]); how[id(first[-1])] = src
                    blank += not row[1]
            used = {r[1] for r in first}
            rows = first + [r for r in rows if r[1] not in used]
        ids = {r[1] for r in rows}
        for r in rows:  # a live recording or a remix gives way to the studio version, unless chosen by hand
            if not r[1] or not standin(r[3], g) or picked.get(f"{g['genre']}|{r[2]}") or picked.get(r[2]):
                continue
            base = plain(r[3])
            alt = next((h[2] for h in sorted(by_artist.get(norm(r[2]), []), key=lambda h: -h[1])
                        if h[2][1] not in ids and plain(h[2][3]) == base and not standin(h[2][3], g) and not FAST.search(h[2][3])), None)
            if not alt:  # another studio song of theirs, from a related genre (or one that sounds alike, for names too long to be shared by chance)
                near = {genres[n]["slug"] for n in facts.get(g["slug"], {}).get("s", [])}
                alt = next((h[2] for h in sorted(by_artist.get(norm(r[2]), []), key=lambda h: -h[1])
                            if h[2][1] not in ids and not standin(h[2][3], g) and not SIDE.search(h[2][3]) and not FAST.search(h[2][3])
                            and (h[0] in near or len(norm(r[2])) >= 9 and alike(g, h[0]))), None)
            if alt:
                studio_en += 1
            elif apple.get(r[2]):
                songs_, fits = apple_songs(r[2], apple[r[2]], base, kind(g), g["genre"])
                clean = [x for x in songs_ if not standin(x["trackName"] or "", g) and not SIDE.search(x["trackName"] or "") and f"am:{x['trackId']}" not in ids]
                x = fits and (next((x for x in clean if plain(x["trackName"]) == base), None) or (clean[0] if clean else None))
                alt = apple_row(x) if x else None
                studio_apple += bool(alt)
            if alt:
                ids.discard(r[1]); r[0], r[1], r[3] = alt[0], alt[1], alt[3]; ids.add(r[1])
                if id(r) in how: how[id(r)] = "apple" if alt[1].startswith("am:") else "else"
        for r in rows:  # a YouTube video chosen by hand, where the right piece isn't on Spotify or Apple ("genre|artist": [video id, title])
            v = on_youtube.get(f"{g['genre']}|{r[2]}")
            if v:
                r[0], r[1], r[3] = "", "yt:" + v[0], v[1]
                by_video += 1; how[id(r)] = "hand"
            elif len(r) > 4 and not r[1] and not r[3] and yt_auto.get(f"{g['genre']}|{r[2]}") and anorm(r[2]) != anorm(g.get("artist") or ""):  # the genre's own example song is theirs already
                v = yt_auto[f"{g['genre']}|{r[2]}"]
                r[0], r[1], r[3] = "", "yt:" + v[0], v[1]
                by_auto += 1; how[id(r)] = "auto"
        for r in rows:
            r[3] = tidy(r[3])
        if any(len(r) > 4 for r in rows):  # a key artist's song goes ahead of Every Noise's own only when it is as sure as they are
            ok = [r for r in rows if len(r) > 4 and checked(g, r)]
            for r in ok: r[4] = 2  # the page plays these before the genre's example song
            later = [r for r in rows if len(r) > 4 and not checked(g, r)]
            rows = ok + [r for r in rows if len(r) <= 4] + later
            if ok and ok[0] is rows[0]:
                first_checked.append((g["genre"], rows[0][2], rows[0][3], why(g, rows[0])))
            first_by[g["slug"]] = (rows[0][2], rows[0][3]) if rows else None
        for at, r in enumerate(rows):
            name = re.sub(r"\s+", " ", r[2]).strip()
            entry = index.setdefault(name.lower(), [name, [], []])
            if name and not any(i == n for _, n in entry[1] + entry[2]):
                entry[1 if len(r) > 4 else 2].append((at, i))  # the genres where they come highest go first
        for r in rows:  # after the artist index, which tells key rows by their length
            if r[0].startswith("a:") and full.get(r[1]):
                r[4:] = [r[4] if len(r) > 4 else 0, full[r[1]]]  # [preview, id, artist, song, key, whole song on YouTube]
                by_full += 1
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
    print(f"from Apple: {from_apple} songs for key artists with none, {swapped} in place of a song borrowed by {REUSED}+ genres")
    print(f"{by_video} songs are YouTube videos chosen by hand, {by_auto} from the artist's own YouTube channel (no song anywhere else)")
    print(f"{by_full} Apple previews also have the whole song on YouTube")
    print(f"live recordings and remixes swapped for the studio version: {studio_en} from Every Noise's lists, {studio_apple} from Apple")
    (WORK / "apple_unfit.tsv").write_text("genre\tartist\tApple's styles for the act by that name\n" + "\n".join(unfit) + "\n", encoding="utf-8")
    print(f"{len(unfit)} key artists whom Apple knows only under another style: {WORK / 'apple_unfit.tsv'}")
    print(f"{len(first_checked)} genres start with a checked key-artist song; the rest start with Every Noise's own")
    import random
    lines = ["genre\tartist\tsong\twhy it goes first"] + ["\t".join(x) for x in first_checked]
    (WORK / "review" / "own_shared.tsv").write_text("".join("\t".join(x) + "\n" for x in sorted(own_shared)), encoding="utf-8")  # for scripts/check_own.py
    (WORK / "review" / "key_first.tsv").write_text("\n".join(lines) + "\n", encoding="utf-8")
    json.dump(first_by, open(WORK / "review" / "first_song.json", "w", encoding="utf-8"), ensure_ascii=False)
    for x in random.Random(6).sample(first_checked, min(10, len(first_checked))): print("  e.g.", " | ".join(x))


if __name__ == "__main__":
    main()
