"""Write work/review/<realm>_listen.md: 30 random items to listen to, each with a link and what it should be, because
the scripts can't hear. Fix what turns out wrong in scripts/realms/hand_picked.json ("drop") and rebuild.

    python scripts/realms/listen.py animals [count] [seed]
"""
import os, random, sys, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from check import ROOT, load  # noqa: E402

WRONG = {"animals": "the wrong animal, people talking over it, mostly noise, or not the kind it claims",
         "languages": "another language than it says, a different word or sentence, a voice technique that isn't one, or mostly noise",
         "earth": "not the weather, place, body or object it names, people, animals or music louder than it, made up or a sound effect, or not the kind it says (recorded, converted from waves the ear can't hear, or data turned into notes)"}
KIND = {"recorded": "a recording", "converted": "a recording shifted into hearing range", "sonified": "data turned into sound", "recreated": "a recreation"}


def main():
    realm = sys.argv[1] if len(sys.argv) > 1 else sys.exit(__doc__)
    count = int(sys.argv[2]) if len(sys.argv) > 2 else 30
    seed = int(sys.argv[3]) if len(sys.argv) > 3 else int(time.strftime("%Y%m%d"))
    data, items, lic = load(realm)
    by = {n[0]: n for n in data["nodes"]}
    def trail(nid):
        out = []
        n = by.get(nid)
        while n and n[2]:
            out.insert(0, n[1] + (f" ({n[9]})" if len(n) > 9 and n[9] else "")); n = by.get(n[2])
        return " > ".join(out)
    pool = [(nid, it) for nid, rows in items.items() for it in rows if lic["play"].get(it[3].split("@")[0]) is True]
    pick = random.Random(seed).sample(pool, min(count, len(pool)))
    lines = [f"# Listen: {realm}", "", f"{len(pick)} random items of {len(pool):,} (seed {seed}). Open each link, listen, and note anything that is not what it says:",
             WRONG.get(realm, "something other than it says, mostly noise, or not the kind it claims") + ". Reply with the numbers that are wrong.", ""]
    for i, (nid, it) in enumerate(pick, 1):
        play, title, who, license_, credit, kind, x = it
        why = f" {x['why']}" if x.get("why") else ""
        place = f", recorded in {x['cc']}" if x.get("cc") else ""
        if x.get("note"): why += f" ({x['note']})"
        lines.append(f"{i}. **{title}** ({play}): should be {KIND.get(kind, kind)} of this, by {who or 'unknown'}{place}.{why}  ")
        lines.append(f"   {trail(nid)}  ")
        lines.append(f"   <{credit}>")
        lines.append("")
    out = os.path.join(ROOT, "work", "review", f"{realm}_listen.md")
    os.makedirs(os.path.dirname(out), exist_ok=True); open(out, "w", encoding="utf-8").write("\n".join(lines))
    print("wrote", out)


if __name__ == "__main__":
    main()
