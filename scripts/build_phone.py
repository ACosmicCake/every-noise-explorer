"""Copies the website's data and helpers into the Jelly Star app, so the app has everything the site has (but the maps).

Writes android/app/src/main/assets/:
  data/genres.js, extra.js, history.js, artists.js   the site's own files, as they are
  data/songs/<k>.js                                   the site's song files
  lib/*.js                                            the site's helpers: the modes, Apple and Internet Archive
                                                      searches, and YouTube
The app's own page (index.html, app.css, app.js, sp.js) lives in assets/ and is not touched.
Run it again after the site's data changes:  python scripts/build_phone.py
"""
import os
import shutil

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, "android", "app", "src", "main", "assets")
DATA = ["genres.js", "extra.js", "history.js", "artists.js"]
LIBS = ["weird-metrics.js", "underground.js", "world.js", "apple.js", "archive.js", "yt.js", "sync.js", "rym.js", "genre-links.js"]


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
    pack = os.path.join(ROOT, "data", "rym.js")
    if os.path.exists(pack):
        shutil.copyfile(pack, os.path.join(data, "rym.js"))
        size += os.path.getsize(os.path.join(data, "rym.js"))
        flag = os.path.join(ROOT, "data", "rym-flag.js")
        if os.path.exists(flag):
            shutil.copyfile(flag, os.path.join(data, "rym-flag.js"))
        marks = os.path.join(ROOT, "data", "rym-yt")  # where each song starts in RYM's YouTube albums
        if os.path.isdir(marks):
            shutil.rmtree(os.path.join(data, "rym-yt"), ignore_errors=True)
            shutil.copytree(marks, os.path.join(data, "rym-yt"))
        print("RYM archive pack copied into the app (personal use only).")
    else:
        print("No local data/rym.js; RYM mode will show its install message on the phone.")
    print(f"{len(DATA)} data files, {len(names)} song files ({size / 1e6:.1f} MB) and {len(LIBS)} helpers copied into {ASSETS}")


if __name__ == "__main__":
    main()
