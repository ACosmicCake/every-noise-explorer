"""Shared by build_earth.py and build_space.py: a realm of sections (Earth, Space) of groups (Water, Air... the Solar
System, the Milky Way...), each holding nodes that hold the items to play, laid out as nested circles like Animals, and written to
data/realms/<realm>/nodes.js and items/<n>.js.
"""
import json, math, os, re

LEAF = 1.0      # a node's dot; the page scales it
SPREAD = 4.2    # room between the dots in a group, for their names
CHUNK = 40      # nodes per items file


def sunflower(n):
    gold = math.pi * (3 - math.sqrt(5)); pts = []
    for i in range(n):
        r = LEAF * SPREAD * math.sqrt(i + .5); a = i * gold
        pts.append((r * math.cos(a), r * math.sin(a)))
    R = max(math.hypot(x, y) for x, y in pts) + LEAF * SPREAD * .9 if pts else LEAF * 3
    return pts, R


def pack(radii, gap):  # each circle, biggest first, at the first free spot on a spiral out from the middle
    order = sorted(range(len(radii)), key=lambda i: -radii[i]); placed = []; pos = [None] * len(radii)
    for i in order:
        r = radii[i]
        if not placed: pos[i] = (0.0, 0.0); placed.append((0.0, 0.0, r)); continue
        a, step = 0.0, max(.5, r * .15)
        while True:
            d = step * a / (2 * math.pi) * 2.2
            x, y = d * math.cos(a), d * math.sin(a)
            if all((x - px) ** 2 + (y - py) ** 2 >= (r + pr + gap) ** 2 for px, py, pr in placed): break
            a += max(.02, min(.5, step / max(d, 1)))
        pos[i] = (x, y); placed.append((x, y, r))
    cx = sum(p[0] for p in pos) / len(pos); cy = sum(p[1] for p in pos) / len(pos)
    pos = [(x - cx, y - cy) for x, y in pos]
    return pos, max(math.hypot(x, y) + r for (x, y), r in zip(pos, radii))


def slug(s): return re.sub(r"\W", "", s.lower())


def write(root, realm, title, colour, sections):
    """sections: [(section name, colour, [(group name, colour, [(node name, note, [item rows])...])...])...]; a section
    named "" adds no level. An item row is [play, title, by, license code, credit url, kind, extra dict].
    Returns (nodes, items) counted."""
    out = os.path.join(root, "data", "realms", realm)
    secs = []
    for sname, scol, groups in sections:
        lay = []
        for gname, gcol, nodes in groups:
            nodes = [n for n in nodes if n[2]]
            if not nodes: continue
            pts, R = sunflower(len(nodes)); lay.append((gname, gcol, nodes, pts, R))
        if not lay: continue
        gpos, SR = pack([g[4] for g in lay], LEAF * SPREAD * 1.2)
        secs.append((sname, scol, lay, gpos, SR))
    spos, RR = pack([x[4] for x in secs], LEAF * SPREAD * 3) if len(secs) > 1 else ([(0.0, 0.0)], secs[0][4])
    scale = 1000 / (2 * RR); q = lambda v: round(v * scale + 500, 1)
    rows_out = [["r", title, "", 500, 500, colour, 0, -1, "", "", round(RR * scale, 1)]]
    chunks, ci, inc, n_items, n_groups = {}, 0, 0, 0, 0
    for (sname, scol, lay, gpos, SR), (sx, sy) in zip(secs, spos):
        parent = "r"
        if sname:
            parent = "s" + slug(sname); n_groups += 1
            rows_out.append([parent, sname, "r", q(sx), q(sy), scol, 0, -1, "", "", round(SR * scale, 1)])
        for (gname, gcol, nodes, pts, R), (gx, gy) in zip(lay, gpos):
            gx, gy = gx + sx, gy + sy
            gid = "g" + slug(gname); n_groups += 1
            rows_out.append([gid, gname, parent, q(gx), q(gy), gcol, 0, -1, "", "", round(R * scale, 1)])
            for (name, note, items), (px, py) in zip(nodes, pts):
                if inc >= CHUNK: ci += 1; inc = 0
                nid = "n" + slug(gname)[:6] + slug(name)
                chunks.setdefault(ci, {})[nid] = items; inc += 1; n_items += len(items)
                rows_out.append([nid, name, gid, q(gx + px), q(gy + py), "", len(items), ci, note, ""])
    os.makedirs(os.path.join(out, "items"), exist_ok=True)
    for f in os.listdir(os.path.join(out, "items")): os.remove(os.path.join(out, "items", f))
    js = lambda v: json.dumps(v, ensure_ascii=False, separators=(",", ":"))
    with open(os.path.join(out, "nodes.js"), "w", encoding="utf-8", newline="\n") as f:
        f.write("// %s: built by scripts/realms/build_%s.py. node: [id, name, parent, x, y, colour, items, chunk, note, alt, circle radius]\n" % (title, realm))
        f.write('(window.EN_REALM_DATA = window.EN_REALM_DATA || {})["%s"] = {"title":%s,"pack":%s,"nodes":[\n' % (realm, js(title), js({"leaf": round(LEAF * scale, 2)})))
        f.write(",\n".join(js(n) for n in rows_out)); f.write("\n]};\n")
    for i, c in chunks.items():
        with open(os.path.join(out, "items", "%d.js" % i), "w", encoding="utf-8", newline="\n") as f:
            f.write("// item: [play, title, by, license, credit url, kind, extra]\n")
            f.write('(window.EN_REALM_ITEMS = window.EN_REALM_ITEMS || {})["%s/%d"] = {\n' % (realm, i))
            f.write(",\n".join("%s:%s" % (js(k), js(v)) for k, v in c.items())); f.write("\n};\n")
    return len(rows_out) - 1 - n_groups, n_items
