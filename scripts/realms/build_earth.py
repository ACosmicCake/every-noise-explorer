"""Build the Earth and space realm into data/realms/earth/: Earth from work/realms/earth/ (fetch_earth.py), Space from
the hand-picked scripts/realms/space_picks.json (build_space.py):

    python scripts/realms/build_earth.py

Elements (Water, Air, Ice and snow, Fire and rock, Under water, Sky) hold phenomena (rain, thunder, glaciers...), each with
up to PER recordings. Every item says what kind of sound it is:
  recorded   a microphone or hydrophone where it happened
  converted  waves the ear can't hear made audible: seismic waves sped up, lightning's and the aurora's radio waves (VLF)
             heard through a receiver
Strict about fakes: no relaxation or sleep tracks, no hours-long loops, no "white noise", no music, no speech or
readings, no sound effects or simulations, and nothing whose title is mostly about animals or people. The Internet
Archive is only used for sources that are field recordings by what they say about themselves (radio aporee's sound map,
the National Park Service's sound library, Stephen McGreevy's natural radio, items tagged field recording).
Hand drops go under "earth" in scripts/realms/hand_picked.json ("drop": play ids).
No Freesound: there is no Freesound key yet (work/keys.json), so none of its recordings are here.
"""
import json, os, re, sys, urllib.parse
from collections import Counter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import realm_pack  # noqa: E402
from fetch_earth import EARTH  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
RAW = os.path.join(ROOT, "work", "realms", "earth")
PER = 6                 # recordings per phenomenon at most
PER_BY = 2              # from one recordist at most, per phenomenon
MIN_S, MAX_S = 4, 20 * 60
COLOURS = {"Water": "#3f8fc9", "Air": "#8aa9c2", "Ice and snow": "#9fd0dc", "Fire and rock": "#c9603f", "Under water": "#2f6f8f", "Sky": "#6f62c4"}
NOTES = {
    "Whistlers and natural radio": "Lightning sends out radio waves at the pitches we hear; a VLF receiver turns them straight into sound.",
    "Aurora": "Auroras are all but silent to the ear; these are their radio waves (VLF) heard through a receiver.",
    "Earthquakes": "Some are the ground heard by a microphone; converted ones are seismograph records sped up into hearing range.",
    "The deep ocean": "Hydrophones listening under water, far from ships.",
    "Singing ice": "Lake and sea ice ringing and booming as it cracks, cools and grows.",
}
PLAY = json.loads(open(os.path.join(ROOT, "data", "realms", "licenses.js"), encoding="utf-8").read().split("=", 1)[1].strip().rstrip(";"))["play"]

FAKE = re.compile(r"relax|sleep|asmr|\bhours?\b|\bhrs?\b|meditat|\bmusic|remix|compilation|narrat|white noise|brown noise|pink noise|"
                  r"simulat|\bsong|\bband\b|orchestra|podcast|speech|interview|episode|pronunciation|^LL-|audiobook|librivox|poem|"
                  r"chapter|\bsfx\b|sound ?effect|foley|synth|artificial|generated|\bgame\b|\bmix\b|\bdj\b|\balbum|\bep\b|lecture|"
                  r"\bnews\b|report|documentar|\bfilm|trailer|wind ?chime|turbine|windmill|wind farm|instrument|livestream|"
                  r"brainstorm|hail mary|radio show|\bshow\b|theme|loop|ambience for|study|yoga|healing|spa\b|lullab|binaural beat|"
                  r"brain ?waves|alpha waves|delta waves|theta waves|radio waves|microwave|shock ?waves?|soundtrack|\bost\b", re.I)
NOT_NATURE = re.compile(r"\bbirds?\b|\bowls?\b|ducks?|crows?|gulls?|frogs?|toads?|insects?|cicadas?|crickets?|\bseals?\b|whales?|dolphins?|dogs?|"
                        r"\bcows?\b|sheep|horses?|chickens?|roosters?|geese|\bpeople\b|children|kids|skater|skating|footsteps|\bsteps\b|walk|"
                        r"voices?|talk|crowd|traffic|\bcars?\b|trains?|tram|plane|aircraft|helicopter|ships?|boats?|engine|church|bells|"
                        r"market|hotel|kitchen|restaurant|bar\b|cafe|city|street|construction|siren|alarm|radio station|tv\b|"
                        r"\bmy\b|\bme\b|\bwe\b|\bour\b", re.I)
CONVERTED = re.compile(r"sonif|seismo|seismic|sped[ -]up|speeded|accelerat|time[ -]?compress|\bvlf\b|\belf\b|whistler|sferic|"
                       r"natural radio|auroral chorus|chorus|earthquake records|magnetosphere|infrasound|bloop|converted|audified|audification", re.I)
MUSIC_SPEECH = re.compile(r"isrc|\.mid\b|midi|antti luode|symphon|sonata|[ée]tude|\bop\. ?\d|opus|concert|piano|guitar|violin|choir|hymn|"
                          r"\bmarch\b|anthem|banner|waltz|polka|chopin|berlioz|beethoven|vivaldi|\bintro\b|president|remarks|\baddress|"
                          r"emergency|warning|broadcast|ultrasound|essential tremor|parkinson|without sound|"
                          r"\bsine\b|magnetic|jupiter|saturn|solar|planet|plasma|cassini|voyager|\bnasa\b|sonic art|\bart\b|installation|"
                          r"\bremix|\bcover\b|\blive at\b|\bfeat\b|\(.*\b(version|mix)\)|reading of|wikipedia|wikinews|spoken|north wind and the sun|\bbbc\b|\bradio \d|\bspace\b|conservatory|tunnel", re.I)
BINOMIAL = re.compile(r"^[A-Z][a-z]+ [a-z]{3,}( [a-z]{3,})? ?[-–(]")  # "Pachycephala pectoralis - ...": an animal recording
SOUNDY = re.compile(r"sound|audio|noise|recording|hear|listen|field|ambien|hydrophone", re.I)


def allowed(code): return bool(code) and PLAY.get(code.split("@")[0]) is True


def lic(s):  # Commons' short name -> "cc-by-sa@4.0"
    low = (s or "").strip().lower()
    if not low: return ""
    if low.startswith("cc0") or low in ("cc-0",): return "cc0"
    if low.startswith("public domain") or low in ("pd", "pd-self", "pd-user", "pd-usgov") or low.startswith("pd-"): return "pd"
    m = re.match(r"cc[ -]?(by(?:[ -](?:nc|sa|nd))*)[ -]?([\d.]+)?", low)
    return "cc-" + m.group(1).replace(" ", "-") + ("@" + m.group(2) if m.group(2) else "") if m else ""


def lic_url(u):  # a Creative Commons URL -> code
    u = (u or "").lower()
    if "publicdomain/zero" in u: return "cc0"
    if "publicdomain/mark" in u: return "pdm"
    if "licenses/publicdomain" in u: return "pd"
    m = re.search(r"licenses/(by(?:-(?:nc|sa|nd))*)/([\d.]+)", u)
    return "cc-" + m.group(1) + "@" + m.group(2) if m else ""


def secs(v):
    try:
        v = str(v or "")
        if ":" in v:
            p = [float(x) for x in v.split(":")]; return sum(x * 60 ** i for i, x in enumerate(reversed(p)))
        return float(v)
    except ValueError: return 0.0


def words_re(spec): return re.compile(r"\b(" + "|".join(re.escape(w) for w in spec["words"]) + r")\b", re.I)
def load(name, default): p = os.path.join(RAW, name); return json.load(open(p, encoding="utf-8")) if os.path.exists(p) else default
def tidy(s): s = re.sub(r"\s+", " ", (s or "")).strip(" -_.,"); return s[:1].upper() + s[1:]
def file_of(t): return t[5:] if t.startswith("File:") else t
def bare(fn): return re.sub(r"\.(ogg|oga|opus|mp3|wav|flac|webm|ogv|mp4|m4a)$", "", fn, flags=re.I).replace("_", " ")
OPEN = {"pd": 0, "pdm": 0, "cc0": 0, "cc-by": 1, "cc-by-sa": 1, "cc-by-nd": 2, "cc-by-nc": 2, "cc-by-nc-sa": 2, "cc-by-nc-nd": 3}


def place_title(t):  # radio aporee: "Street, Town, Country - What it is" -> ("What it is", "Town, Country")
    if " - " in t:
        place, what = t.split(" - ", 1)
        if what.lower().startswith(place.lower()[:12]): what = what[len(place):].strip(" -:") or what
        parts = [p.strip() for p in place.split(",") if p.strip() and not re.search(r"\d", p)]
        return tidy(what), ", ".join(parts[-2:])
    return tidy(t), ""


IA_SEARCH = "https://archive.org/search?query="
def more_for(name, row):  # "More like this at ...": where the same source keeps more recordings of this kind of sound
    spec = next(s for d in EARTH.values() for n, s in d.items() if n == name); word = spec["words"][0]
    play = row[0]
    if play.startswith("url:https://www.fisheries.noaa.gov"): return ["NOAA Fisheries", row[4]]
    if play.startswith("wm:"):
        if spec.get("cats"): return ["Wikimedia Commons", "https://commons.wikimedia.org/wiki/Category:" + urllib.parse.quote(spec["cats"][0].replace(" ", "_"))]
        return ["Wikimedia Commons", "https://commons.wikimedia.org/w/index.php?" + urllib.parse.urlencode({"search": 'intitle:"%s" filemime:audio' % word, "ns6": 1})]
    ident = play[3:].split("/")[0]
    if ident.startswith("aporee_"): return ["radio aporee", IA_SEARCH + urllib.parse.quote('identifier:aporee_* AND title:("%s")' % word)]
    if ident.startswith("nps-yell-sounds"): return ["Yellowstone's sound library", IA_SEARCH + urllib.parse.quote("identifier:nps-yell-sounds-*")]
    if "mcgreevy" in row[2].lower(): return ["Stephen McGreevy's natural radio", IA_SEARCH + urllib.parse.quote('creator:"McGreevy"')]
    return ["Internet Archive", IA_SEARCH + urllib.parse.quote('title:("%s") AND mediatype:audio' % word)]


def main():
    hp = os.path.join(ROOT, "scripts", "realms", "hand_picked.json")
    drop = set((json.load(open(hp, encoding="utf-8")).get("earth") or {}).get("drop", [])) if os.path.exists(hp) else set()
    commons, noaa, ia, ia_files = load("commons.json", {}), load("noaa.json", []), load("ia.json", {}), load("ia_files.json", {})
    out, why = {}, Counter()

    def add(name, row, score):
        if row[0] in drop: why["hand drop"] += 1; return
        row[6].setdefault("more", more_for(name, row))
        out.setdefault(name, []).append((score, row))

    for el, name, spec in [(e, n, s) for e, d in EARTH.items() for n, s in d.items()]:
        wre = words_re(spec)
        for x in noaa:
            if x["phenomenon"] == name:
                note = "Hydrophone" + (", amplified" if "amplified" in x["file"] else "") + "; NOAA and partners' passive acoustic monitoring"
                add(name, ["url:" + x["file"], x["title"] + " (under water)", "NOAA Fisheries", "pd", x["page"], "recorded", {"note": note}], -2)
        for r in commons.get(name, []):
            fn = file_of(r["t"]); title = bare(fn); text = title + " " + r.get("desc", "")
            code = lic(r.get("lic"))
            if not allowed(code): why["license"] += 1; continue
            if r.get("restrict"): why["restricted"] += 1; continue
            if not (MIN_S <= (r.get("dur") or 0) <= MAX_S): why["length"] += 1; continue
            if FAKE.search(title) or FAKE.search(r.get("desc", "")[:200]): why["fake or not nature"] += 1; continue
            if NOT_NATURE.search(title) or BINOMIAL.search(title): why["animals or people"] += 1; continue
            if MUSIC_SPEECH.search(title) or MUSIC_SPEECH.search(r.get("desc", "")[:160]) or "midi" in r["mime"]: why["music, speech or space"] += 1; continue
            if r["mime"].startswith("video/") and not (r.get("via", "").startswith("cat:") or SOUNDY.search(title) or re.search(r"\brecord|field|microphone|sound of|ambien", r.get("desc", ""), re.I)):
                why["not said to be a recording"] += 1; continue
            if not wre.search(title) and not r.get("via", "").startswith("cat:"): why["word not in title"] += 1; continue
            if spec.get("not") and re.search(spec["not"], title, re.I): why["not this phenomenon"] += 1; continue
            if r["mime"].startswith("video/") and not (r.get("via", "").startswith("cat:") or SOUNDY.search(title)): why["video not about the sound"] += 1; continue
            kind = "converted" if CONVERTED.search(text) else "recorded"
            by = tidy(re.sub(r"\(talk\)|\bUser:", "", r.get("by") or "")) or "Wikimedia Commons contributor"
            add(name, ["wm:" + fn, tidy(title), by[:80], code, "https://commons.wikimedia.org/wiki/" + urllib.parse.quote(("File:" + fn).replace(" ", "_")), kind, {}],
                OPEN.get(code.split("@")[0], 3) - (1 if r.get("via", "").startswith("cat:") else 0))
        for it in ia.get(name, []):
            ident, title = it["identifier"], it.get("title") or ""
            subj = " ".join(it["subject"] if isinstance(it.get("subject"), list) else [it.get("subject") or ""]).lower()
            creator = it.get("creator") if isinstance(it.get("creator"), str) else " ".join(it.get("creator") or [])
            trusted = ident.startswith(("aporee_", "nps-")) or "mcgreevy" in creator.lower() or re.search(r"field recording|natural sounds|phonography|soundscape ecology|\bvlf\b", subj)
            if not trusted: why["Archive: not a field recording"] += 1; continue
            if re.search(r"music|podcast|librivox|audiobook|ambient|electronic|experimental|drone|relax|meditation|sleep|noise music", subj) and not ident.startswith(("aporee_", "nps-")):
                why["Archive: music or speech"] += 1; continue
            code = lic_url(it.get("licenseurl"))
            if not allowed(code): why["license"] += 1; continue
            files = ia_files.get(ident) or []
            if not files: why["Archive: no file"] += 1; continue
            album = len(files) > 1 and not ident.startswith("aporee_")
            mcg = "mcgreevy" in creator.lower()
            for f in files if album else files[:1]:
                ftitle = f.get("title") or bare(f["name"])
                t = ftitle if album else title
                if album and not (wre.search(t) or (mcg and spec.get("radio") and re.search(spec["radio"], t, re.I))): continue  # an album: only the tracks named for it
                if not (wre.search(t + " " + (title if album else "")) or (mcg and album)): why["word not in title"] += 1; continue
                if FAKE.search(t): why["fake or not nature"] += 1; continue
                if NOT_NATURE.search(t) or BINOMIAL.search(t) or MUSIC_SPEECH.search(t): why["animals or people"] += 1; continue
                if not (MIN_S <= secs(f.get("len")) <= MAX_S): why["length"] += 1; continue
                shown, place = place_title(t) if ident.startswith("aporee_") else (tidy(re.sub(r"^(track\s*)?\d+[\s._-]*", "", re.sub(r"-\d{6,}$", "", t), flags=re.I)), "")
                if ident.startswith("aporee_") and not wre.search(shown): why["word only in the place name"] += 1; continue
                if spec.get("not") and re.search(spec["not"], shown, re.I): why["not this phenomenon"] += 1; continue
                kind = "converted" if CONVERTED.search(t + " " + title + " " + subj) else "recorded"
                note = place
                if "mcgreevy" in creator.lower(): note = "Natural radio (VLF) recorded by Stephen P. McGreevy" + ("; from " + tidy(title) if album else "")
                elif ident.startswith("nps-"): note = "Yellowstone National Park sound library"
                by = tidy(re.sub(r"@\S*", "", creator)) or "Internet Archive uploader"
                add(name, ["ia:" + ident + "/" + f["name"], shown, by[:80], code, "https://archive.org/details/" + ident, kind, {"note": note} if note else {}],
                    OPEN.get(code.split("@")[0], 3) + (0 if ident.startswith("nps-") else 1))

    # keep the best PER of each phenomenon: open licenses and sound categories first, no more than PER_BY per recordist,
    # and if there are converted ones, at most half
    groups, kinds, per_kind, used = [], Counter(), Counter(), set()
    for el, d in EARTH.items():
        nodes = []
        for name in d:
            rows, seen, by_n, keep = sorted(out.get(name, []), key=lambda s: s[0]), set(), Counter(), []
            for _, row in rows:
                key = re.sub(r"\W", "", row[1].lower())[:30]
                if row[0] in seen or row[0] in used or key in seen or by_n[row[2]] >= PER_BY: continue
                if row[5] == "converted" and sum(r[5] == "converted" for r in keep) >= PER // 2 and name not in ("Whistlers and natural radio", "Aurora"): continue
                seen.update((row[0], key)); used.add(row[0]); by_n[row[2]] += 1; keep.append(row)
                if len(keep) >= PER: break
            keep.sort(key=lambda r: r[5] != "recorded")
            for r in keep: kinds[r[5]] += 1
            per_kind[len(keep)] += 1
            print("  %-28s %d  %s" % (name, len(keep), " | ".join(r[1][:28] for r in keep)))
            nodes.append((name, NOTES.get(name, ""), keep))
        groups.append((el, COLOURS[el], nodes))
    import build_space
    space, space_kinds = build_space.groups()
    n_nodes, n_items = realm_pack.write(ROOT, "earth", "Earth and space", "#2f8f9a", [("Earth", "#2f8f9a", groups), ("Space", "#3b4bb0", space)])
    print("earth:", sum(len([n for n in g[2] if n[2]]) for g in groups), "kinds of sound,", sum(kinds.values()), "items", dict(kinds))
    print("space:", sum(len(g[2]) for g in space), "bodies and kinds of object,", sum(space_kinds.values()), "items", space_kinds)
    print("earth and space:", n_nodes, "nodes,", n_items, "items")
    print("left out:", dict(why.most_common()))
    print("phenomena by number kept:", dict(sorted(per_kind.items())))


if __name__ == "__main__":
    main()
