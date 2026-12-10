"""Serves this folder to this computer only (127.0.0.1:8765), as Start Every Noise.bat does, plus one extra address:

  /rym-fetch?slug=<genre>   loads https://rateyourmusic.com/genre/<genre>/ once and hands its HTML to the page

A web page can't read another site, so RYM mode's "Fetch from RYM" button (rym.js) asks this server to load the page
for it, as one visit from this computer. It is one genre per press, never more than one visit every 30 seconds, and
nothing is stored here: the page keeps what it reads in the browser.

RYM doesn't offer an API and often answers automated visits with a check (Cloudflare) instead of the page. Then this
answers { status, blocked: true } and the page says so; nothing is retried.

Run:  python -I scripts/serve.py   (from the project folder; Start Every Noise.bat does this)
"""
import gzip
import http.server
import json
import os
import re
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import zlib

PORT = 8765
GAP = 30  # seconds between two visits to RYM
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SLUG = re.compile(r"^[\w][\w-]{0,99}$", re.UNICODE)
HEADERS = {  # a browser's usual request, so the page comes back as a person would see it
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
    "Accept-Encoding": "gzip, deflate",
}
lock = threading.Lock()
last = [0.0]


def visit(slug):
    """One visit to the genre's page -> (http status, answer dict)."""
    if not lock.acquire(blocking=False):
        return 429, {"error": "Already fetching a genre. One at a time."}
    try:
        wait = last[0] + GAP - time.time()
        if wait > 0:
            return 429, {"error": f"Wait {int(wait) + 1} seconds: one genre every {GAP} seconds."}
        last[0] = time.time()
        url = "https://rateyourmusic.com/genre/" + urllib.parse.quote(slug) + "/"
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=HEADERS), timeout=30) as r:
                status, body, enc = r.status, r.read(), r.headers.get("Content-Encoding", "")
        except urllib.error.HTTPError as e:
            status, body, enc = e.code, e.read(), e.headers.get("Content-Encoding", "")
        except Exception as e:  # no network, a timeout
            return 200, {"error": f"Couldn't reach RYM: {e}"}
        if enc == "gzip" or body[:2] == b"\x1f\x8b":
            body = gzip.decompress(body)
        elif enc == "deflate":
            body = zlib.decompress(body)
        html = body.decode("utf-8", "replace")
        if status in (403, 429, 503) or re.search(r"<title>\s*(Just a moment|Attention Required)", html, re.I):
            return 200, {"status": status, "blocked": True}
        if status != 200:
            return 200, {"status": status}
        return 200, {"status": status, "url": url, "html": html}
    finally:
        lock.release()


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=ROOT, **k)

    def do_GET(self):
        u = urllib.parse.urlsplit(self.path)
        if u.path != "/rym-fetch":
            return super().do_GET()
        slug = (urllib.parse.parse_qs(u.query).get("slug") or [""])[0]
        code, out = visit(slug) if SLUG.match(slug) else (400, {"error": "Not a RYM genre."})
        data = json.dumps(out).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


def main():
    try:
        server = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    except OSError:
        print(f"Port {PORT} is already in use. If Every Noise is already running, just use that tab.")
        sys.exit(1)
    print(f"Serving Every Noise at http://127.0.0.1:{PORT}/ (this computer only). Close this window to stop.")
    server.serve_forever()


if __name__ == "__main__":
    main()
