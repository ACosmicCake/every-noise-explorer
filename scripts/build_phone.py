"""Copies the website's data and helpers into the Jelly Star app, so the app has everything the site has.

Writes android/app/src/main/assets/:
  data/genres.js, extra.js, history.js, artists.js, search.js, worldmap.js   the site's own files, as they are
  data/rym-index.js, data/rym/, data/rym-yt/          RYM's genres, and each one's albums in a file it reads when needed
  data/songs/<k>.js                                   the site's song files
  fonts/                                              the site's typeface
  lib/*.js                                            the site's helpers: the modes, Apple and Internet Archive
                                                      searches, and YouTube
The app's own page (index.html, app.css, app.js, sp.js) lives in assets/ and is not touched.
Run it again after the site's data changes:  python scripts/build_phone.py
"""
import os
import shutil

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, "android", "app", "src", "main", "assets")
DATA = ["genres.js", "extra.js", "history.js", "artists.js", "search.js", "worldmap.js"]
LIBS = ["weird-metrics.js", "underground.js", "world.js", "apple.js", "archive.js", "yt.js", "sync.js", "rym.js", "genre-links.js", "places.js", "find.js"]


def fresh(path):
    if os.path.isdir(path):
        shutil.rmtree(path)
    os.makedirs(path)


def main():
    data, songs, lib = os.path.join(ASSETS, "data"), os.path.join(ASSETS, "data", "songs"), os.path.join(ASSETS, "lib")
    fresh(data)
    fresh(lib)
    os.makedirs(songs)
    size = 0
    for name in DATA:
        shutil.copyfile(os.path.join(ROOT, "data", name), os.path.join(data, name))
        size += os.path.getsize(os.path.join(data, name))
    src = os.path.join(ROOT, "data", "songs")
    names = sorted(n for n in os.listdir(src) if n.endswith(".js"))
    for name in names:
        shutil.copyfile(os.path.join(src, name), os.path.join(songs, name))
        size += os.path.getsize(os.path.join(songs, name))
    for name in LIBS:
        shutil.copyfile(os.path.join(ROOT, name), os.path.join(lib, name))
    shutil.copyfile(os.path.join(ROOT, "rym.css"), os.path.join(ASSETS, "rym.css"))
    shutil.rmtree(os.path.join(ASSETS, "fonts"), ignore_errors=True)
    shutil.copytree(os.path.join(ROOT, "fonts"), os.path.join(ASSETS, "fonts"))
    rym = [n for n in ("rym-index.js", "rym-flag.js", "rym", "rym-yt") if os.path.exists(os.path.join(ROOT, "data", n))]
    for name in rym:  # rym-yt: where each song starts in RYM's YouTube albums
        put, to = os.path.join(ROOT, "data", name), os.path.join(data, name)
        shutil.copytree(put, to) if os.path.isdir(put) else shutil.copyfile(put, to)
    if "rym-index.js" in rym and "rym" in rym:
        print("RYM archive copied into the app (personal use only).")
    else:
        print("No local data/rym-index.js and data/rym/; the phone will do without RYM's genres.")
    print(f"{len(DATA)} data files, {len(names)} song files ({size / 1e6:.1f} MB) and {len(LIBS)} helpers copied into {ASSETS}")


if __name__ == "__main__":
    main()
