"""The Space half of the Earth and space realm, from scripts/realms/space_picks.json (picked by hand). build_earth.py
calls groups() and writes both halves into data/realms/earth/; running this file does the same:

    python scripts/realms/build_space.py

Groups (the Solar System, the Milky Way, other galaxies, the wider universe) hold bodies and kinds of object, each with
its recordings. Every item says what kind of sound it is: recorded (a microphone in Mars's air), converted (radio,
plasma or seismic waves shifted into hearing range) or sonified (images or numbers turned into notes).
Hand drops go under "space" in scripts/realms/hand_picked.json ("drop": play ids).
"""
import json, os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import realm_pack  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
GROUPS = [("The Solar System", "#c9774a"), ("The Milky Way", "#6f7fd6"), ("Other galaxies", "#9a62c4"), ("The wider universe", "#4f9ab0")]
ORDER = {"recorded": 0, "converted": 1, "sonified": 2}  # in a node, real sound first
LIC = {"pd": "pd", "embed": "embed"}


# "More like this at ...": the page where the same mission or team keeps more such sounds (each checked 2026-12-06)
def more_for(p):
    host = p["credit"].split("/")[2]
    if p["body"] == "Mars" and p["kind"] == "recorded": return ["NASA's Sounds of Mars", "https://science.nasa.gov/mission/mars-2020-perseverance/sounds-of-mars/"]
    if host == "chandra.si.edu": return ["Chandra: A Universe of Sound", "https://chandra.si.edu/sound/"]
    if host == "science.nasa.gov" and "hubble" in p["credit"]: return ["NASA's Hubble sonifications", "https://science.nasa.gov/mission/hubble/multimedia/sonifications/"]
    return None


def groups():
    """-> ([(group, colour, [(body, note, item rows)...])...], {kind: count})"""
    picks = json.load(open(os.path.join(ROOT, "scripts", "realms", "space_picks.json"), encoding="utf-8"))["items"]
    hp = os.path.join(ROOT, "scripts", "realms", "hand_picked.json")
    drop = set((json.load(open(hp, encoding="utf-8")).get("space") or {}).get("drop", [])) if os.path.exists(hp) else set()
    nodes = {g: {} for g, _ in GROUPS}
    seen, kinds = set(), {}
    for p in picks:
        if p["play"] in drop or p["play"] in seen: continue
        seen.add(p["play"]); kinds[p["kind"]] = kinds.get(p["kind"], 0) + 1
        extra = {"note": p["note"]} if p.get("note") else {}
        more = more_for(p)
        if more: extra["more"] = more
        nodes[p["group"]].setdefault(p["body"], []).append([p["play"], p["title"], p["by"], LIC[p["license"]], p["credit"], p["kind"], extra])
    out = []
    for g, col in GROUPS:
        ns = [(b, "", sorted(rows, key=lambda r: ORDER[r[5]])) for b, rows in sorted(nodes[g].items(), key=lambda kv: -len(kv[1]))]
        out.append((g, col, ns))
    return out, kinds


def main():
    import build_earth
    build_earth.main()


if __name__ == "__main__":
    main()
