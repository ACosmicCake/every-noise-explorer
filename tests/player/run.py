#!/usr/bin/env python3
"""Compiles the phone's player with a make-believe Android and runs Fuzz.java: python3 tests/player/run.py [runs]"""
import pathlib, shutil, subprocess, sys, tempfile

here = pathlib.Path(__file__).resolve().parent
player = here.parents[1] / "android/app/src/main/java/com/everynoise/jelly/PlayerService.java"
with tempfile.TemporaryDirectory() as tmp:
    src, out = pathlib.Path(tmp, "src"), pathlib.Path(tmp, "out")
    for part in (here / "android-stand-in.txt").read_text().split("@@")[1:]: # one file each: its path, then its code
        name, code = part.split("\n", 1)
        f = src / name
        f.parent.mkdir(parents=True, exist_ok=True)
        f.write_text("package " + ".".join(pathlib.PurePosixPath(name).parent.parts) + ";\n" + code)
    for f in (player, here / "Fuzz.java"): shutil.copy(f, src / "com/everynoise/jelly")
    subprocess.run(["javac", "-nowarn", "-d", str(out), *map(str, src.rglob("*.java"))], check=True)
    sys.exit(subprocess.run(["java", "-cp", str(out), "com.everynoise.jelly.Fuzz", sys.argv[1] if len(sys.argv) > 1 else "5000"]).returncode)
