"""Fetch the Radio realm's stations into work/realms/radio/ (build_radio.py turns them into data/realms/places/):

    python scripts/realms/fetch_radio.py

From Radio Browser (https://www.radio-browser.info/), the open, community-kept list of internet radio stations: its list
of countries, then each country's stations that last answered its check, most listened first (up to PER_COUNTRY each).
Only the list is fetched; no stream is opened here. Resumable: a country already saved is skipped.
User-Agent "site-check/1.0", about one request a second.
"""
import json, os, time, urllib.error, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, "work", "realms", "radio")
LOG = os.path.join(ROOT, "work", "review", "fetch_radio.log")
UA = "site-check/1.0"
API = "https://de1.api.radio-browser.info/json/"
PER_COUNTRY = 80
FIELDS = ("stationuuid", "name", "url_resolved", "homepage", "favicon", "tags", "countrycode", "country", "state", "language", "codec", "bitrate",
          "geo_lat", "geo_long", "clickcount", "votes", "lastcheckok", "ssl_error", "hls")
os.makedirs(OUT, exist_ok=True); os.makedirs(os.path.dirname(LOG), exist_ok=True)


def log(*a):
    line = time.strftime("%Y-%m-%d %H:%M:%S ") + " ".join(str(x) for x in a)
    print(line, flush=True)
    with open(LOG, "a", encoding="utf-8") as f: f.write(line + "\n")


_last = [0.0]
def get(url, tries=6):
    wait = 5
    for _ in range(tries):
        gap = time.time() - _last[0]
        if gap < 1.0: time.sleep(1.0 - gap)
        _last[0] = time.time()
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=60) as r: return json.loads(r.read())
        except urllib.error.HTTPError as e:
            if e.code in (400, 404): return None
            log("HTTP", e.code, url[:120], "- waiting", wait, "s")
        except Exception as e:
            log("error", type(e).__name__, str(e)[:100], url[:120], "- waiting", wait, "s")
        time.sleep(wait); wait = min(wait * 2, 120)
    raise RuntimeError("gave up on " + url)


def main():
    path = os.path.join(OUT, "stations.json")
    got = json.load(open(path, encoding="utf-8")) if os.path.exists(path) else {}
    countries = get(API + "countries") or []
    json.dump(countries, open(os.path.join(OUT, "countries.json"), "w", encoding="utf-8"), ensure_ascii=False)
    log("radio:", len(countries), "countries,", sum(c["stationcount"] for c in countries), "stations listed")
    for i, c in enumerate(countries, 1):
        cc = c["iso_3166_1"]
        if not cc or cc in got: continue
        q = urllib.parse.urlencode({"hidebroken": "true", "order": "clickcount", "reverse": "true", "limit": PER_COUNTRY})
        rows = get(API + "stations/bycountrycodeexact/" + urllib.parse.quote(cc) + "?" + q) or []
        got[cc] = [{k: s.get(k) for k in FIELDS} for s in rows]
        if i % 20 == 0 or i == len(countries):
            json.dump(got, open(path, "w", encoding="utf-8"), ensure_ascii=False); log("radio:", i, "/", len(countries))
    json.dump(got, open(path, "w", encoding="utf-8"), ensure_ascii=False)
    log("radio: done,", sum(len(v) for v in got.values()), "stations kept")


if __name__ == "__main__":
    main()
