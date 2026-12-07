"""Check a built realm before it is published: does every item still play, is its license on the list, is its title
junk, does every map node play something or say why not.

    python scripts/realms/check.py animals                 a random sample of 300 items, plus every structural check
    python scripts/realms/check.py animals --sample 2000
    python scripts/realms/check.py animals --all           every item (slow: one request a second)

How an item is tested:
  - a file (xeno-canto, iNaturalist, Commons, Internet Archive, plain URL): a ranged GET of its first bytes must answer
    200 or 206 with an audio type;
  - YouTube and SoundCloud: their oEmbed answers 200;
  - Bandcamp: the embed page answers 200;
  - radio: audio arrives within 5 seconds;
  - Macaulay: its embed sits behind a bot check, so it is listed as not checkable.

Results are remembered in work/realms/check_<realm>.json for 14 days (--fresh ignores them), and the report goes to
work/review/check_<realm>.md. Exits with 1 when anything is dead or wrong. User-Agent "site-check/1.0", one request a
second.
"""
import json, os, random, re, sys, time, urllib.error, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
UA = "site-check/1.0"
JUNK = re.compile(r"relax|sleep|asmr|\b\d+\s*(hours?|hrs?)\b|meditat|compilation|reaction|remix|\bcover\b|white noise|lullaby|study music|calming", re.I)
AUDIO_TYPES = ("audio/", "application/octet-stream", "video/mp4", "video/webm", "video/ogg", "application/ogg")  # a video file plays its sound in <audio>


def loose_json(s):
    s = "\n".join(l for l in s.splitlines() if not l.lstrip().startswith("//"))  # header comments may hold an "="
    s = s[re.search(r"=\s*(?=[\[{])", s).end():].strip().rstrip(";")  # the value after "... = ", not "window.X = window.X || {}"
    try: return json.loads(s)
    except json.JSONDecodeError:  # hand-written files: bare keys and trailing commas
        s = re.sub(r'([{,]\s*)([A-Za-z_]\w*)\s*:', r'\1"\2":', s)
        s = re.sub(r",(\s*[}\]])", r"\1", s)
        return json.loads(s)


def load(realm):
    base = os.path.join(ROOT, "data", "realms", realm)
    data = loose_json(open(os.path.join(base, "nodes.js"), encoding="utf-8").read())
    items = {}
    d = os.path.join(base, "items")
    for f in sorted(os.listdir(d)) if os.path.isdir(d) else []:
        if f.endswith(".js"): items.update(loose_json(open(os.path.join(d, f), encoding="utf-8").read()))
    lic = loose_json(open(os.path.join(ROOT, "data", "realms", "licenses.js"), encoding="utf-8").read())
    return data, items, lic


def enc_path(p): return "/".join(urllib.parse.quote(x) for x in p.split("/"))


def test_url(play, x):  # (how, url) the same way realms.js builds them
    kind, _, rest = play.partition(":")
    if kind == "xc": return "file", "https://xeno-canto.org/sounds/uploaded/" + enc_path(x["f"]) if x.get("f") else f"https://xeno-canto.org/{rest}/download"
    if kind == "inat": return "file", "https://static.inaturalist.org/sounds/" + x["f"]
    if kind == "wm": return "file", "https://commons.wikimedia.org/wiki/Special:FilePath/" + urllib.parse.quote(rest)
    if kind == "ia": return "file", "https://archive.org/download/" + enc_path(rest)
    if kind == "url": return "file", rest
    if kind == "radio": return "radio", x.get("u", "")
    if kind == "yt": return "oembed", "https://www.youtube.com/oembed?format=json&url=" + urllib.parse.quote("https://www.youtube.com/watch?v=" + rest.split("@")[0])
    if kind == "sc": return "oembed", "https://soundcloud.com/oembed?format=json&url=" + urllib.parse.quote(rest)
    if kind == "bc": return "page", f"https://bandcamp.com/EmbeddedPlayer/track={rest}/"
    if kind == "ml": return "skip", ""
    return "unknown", ""


_last, GAP = [0.0], [1.0]  # GAP: seconds between requests, widened when a server says too many (429)
def request(url, rng=None, timeout=20):
    gap = time.time() - _last[0]
    if gap < GAP[0]: time.sleep(GAP[0] - gap)
    _last[0] = time.time()
    h = {"User-Agent": UA}
    if rng: h["Range"] = rng
    return urllib.request.urlopen(urllib.request.Request(url, headers=h), timeout=timeout)


def check_one(how, url):  # a 429 or 503 is the server asking to slow down, not a dead item: wait, widen the gap, ask again
    for wait in (10, 30, 90):
        got = _check_one(how, url)
        if got not in ("HTTP 429", "HTTP 503"): return got
        GAP[0] = min(8.0, GAP[0] * 2); time.sleep(wait)
    return got


def _check_one(how, url):
    try:
        if how == "file":
            with request(url, "bytes=0-1023") as r:
                t = r.headers.get("Content-Type", ""); r.read(1024)
                if r.status not in (200, 206): return f"HTTP {r.status}"
                return "" if t.startswith(AUDIO_TYPES) else f"not audio ({t})"
        if how in ("oembed", "page"):
            with request(url) as r: return "" if r.status == 200 else f"HTTP {r.status}"
        if how == "radio":
            start, got = time.time(), 0
            with request(url, timeout=8) as r:
                t = r.headers.get("Content-Type", "")
                if "mpegurl" in t.lower(): return "HLS playlist (desktop browsers can't play it without a library)"
                while time.time() - start < 5 and got < 16000:
                    b = r.read(4096)
                    if not b: break
                    got += len(b)
            return "" if got >= 16000 else f"only {got} bytes in 5 s"
        return "can't test this kind"
    except urllib.error.HTTPError as e:
        return f"HTTP {e.code}"
    except Exception as e:
        return f"{type(e).__name__}: {e}"[:120]


def main():
    args = sys.argv[1:]
    if not args: sys.exit(__doc__)
    realm = args[0]; sample = 300
    if "--sample" in args: sample = int(args[args.index("--sample") + 1])
    if "--all" in args: sample = 0
    data, items, lic = load(realm)
    play_ok = lic["play"]
    nodes = data["nodes"]; by = {n[0]: n for n in nodes}
    kids = {}
    for n in nodes: kids.setdefault(n[2], []).append(n[0])
    problems = {"dead": [], "license": [], "junk": [], "empty": [], "missing": [], "skipped": []}

    # structure: every node plays something, or says why not; every listed item is there
    total = {}
    def tot(i):
        if i in total: return total[i]
        n = by[i]; t = len(items.get(i, [])) + sum(tot(k) for k in kids.get(i, []))
        total[i] = t; return t
    for n in nodes:
        if n[6] and len(items.get(n[0], [])) != n[6]: problems["missing"].append(f"{n[0]} {n[1]}: the map says {n[6]} items, the files have {len(items.get(n[0], []))}")
        if not tot(n[0]) and not n[8]: problems["empty"].append(f"{n[0]} {n[1]}")
    every = [(nid, it) for nid, rows in items.items() if not nid.startswith("@") for it in rows]  # "@" + id: what the panel shows about a node, not items
    for nid, it in every:
        play, title, byline, license_, credit, kind, x = it
        code = license_.split("@")[0]
        if code not in lic["names"]: problems["license"].append(f"{play} ({title}): unknown license '{license_}'")
        if JUNK.search(title or ""): problems["junk"].append(f"{play}: {title}")
        if not credit: problems["license"].append(f"{play} ({title}): no source link for the credit")
        if play_ok.get(code) is True and not byline and code not in ("pd", "pdm", "cc0", "embed"): problems["license"].append(f"{play} ({title}): no one credited")

    # does it still play
    cache_p = os.path.join(ROOT, "work", "realms", f"check_{realm}.json")
    cache = {} if "--fresh" in args or not os.path.exists(cache_p) else json.load(open(cache_p, encoding="utf-8"))
    playable = [(nid, it) for nid, it in every if play_ok.get(it[3].split("@")[0]) is True]
    todo = playable if not sample else random.sample(playable, min(sample, len(playable)))
    now = time.time(); tested = 0
    for i, (nid, it) in enumerate(todo):
        how, url = test_url(it[0], it[6])
        if how == "skip": problems["skipped"].append(f"{it[0]} ({it[1]}): behind a bot check, test it in the browser"); continue
        c = cache.get(it[0])
        if c and now - c["t"] < 14 * 86400: err = c["err"]
        else:
            err = check_one(how, url); cache[it[0]] = {"t": now, "err": err}; tested += 1
            if tested % 25 == 0:
                json.dump(cache, open(cache_p, "w", encoding="utf-8")); print(f"  {i + 1}/{len(todo)} tested", flush=True)
        if err: problems["dead"].append(f"{it[0]} ({it[1]}, node {nid}): {err} - {url}")
    os.makedirs(os.path.dirname(cache_p), exist_ok=True); json.dump(cache, open(cache_p, "w", encoding="utf-8"))

    lines = [f"# Check: {realm}", "", f"{time.strftime('%Y-%m-%d %H:%M')}. {len(nodes):,} nodes, {len(every):,} items, {len(playable):,} playable here; "
             f"{len(todo):,} tested for playing ({'all' if not sample else 'a random sample'}).", ""]
    names = {"dead": "Dead or not audio", "license": "License or credit", "junk": "Junk titles", "empty": "Empty nodes that don't say why",
             "missing": "Map and item files disagree", "skipped": "Not checkable by script"}
    for k, label in names.items():
        lines += [f"## {label}: {len(problems[k])}", ""] + [f"- {p}" for p in problems[k][:300]] + ([f"- ... and {len(problems[k]) - 300} more"] if len(problems[k]) > 300 else []) + [""]
    rep = os.path.join(ROOT, "work", "review", f"check_{realm}.md")
    os.makedirs(os.path.dirname(rep), exist_ok=True); open(rep, "w", encoding="utf-8").write("\n".join(lines))
    bad = sum(len(problems[k]) for k in ("dead", "license", "junk", "empty", "missing"))
    print(f"{realm}: {len(every):,} items; dead {len(problems['dead'])}, license {len(problems['license'])}, junk {len(problems['junk'])}, "
          f"empty nodes {len(problems['empty'])}, mismatches {len(problems['missing'])}, not checkable {len(problems['skipped'])}. Report: {rep}")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
