"""Build data/realms/land.js: the land, as one SVG path, for the realms drawn as a world map (Languages, Earth).

Same projection as their nodes: x = (longitude + 180) / 360 * 1000, y = (85 - latitude) / 145 * 500, so latitude 85 is
the top and -60 the bottom (Antarctica's coast is cut there). From Natural Earth's 1:110m land (world-atlas
TopoJSON, public domain), in work/countries-110m.json. Loaded only when such a realm opens.

    python scripts/realms/build_land.py
"""
import json, os

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
W, H = 1000, 500


def xy(lon, lat): return (lon + 180) / 360 * W, (85 - max(-62, min(86, lat))) / 145 * H


def main():
    topo = json.load(open(os.path.join(ROOT, "work", "countries-110m.json"), encoding="utf-8"))
    sx, sy = topo["transform"]["scale"]; tx, ty = topo["transform"]["translate"]
    arcs = []
    for arc in topo["arcs"]:
        x = y = 0; pts = []
        for dx, dy in arc:
            x += dx; y += dy; pts.append((x * sx + tx, y * sy + ty))
        arcs.append(pts)
    obj = topo["objects"]["land"]
    parts = []
    for g in obj["geometries"]:
        polys = g.get("arcs") or []
        if g["type"] == "Polygon": polys = [polys]
        for poly in polys:
            for ring_ids in poly[:1]:  # the outer ring; lakes don't show at this size
                pts = []
                for i in ring_ids:
                    a = arcs[i] if i >= 0 else arcs[~i][::-1]
                    pts += a if not pts else a[1:]
                if max(lat for _, lat in pts) < -55: continue  # Antarctica: below the map's edge
                # a ring across the 180° line runs past it once unwrapped: draw it again a map-width to the left
                flat = [pts[0]]
                for lon, lat in pts[1:]:
                    while lon - flat[-1][0] > 180: lon -= 360
                    while lon - flat[-1][0] < -180: lon += 360
                    flat.append((lon, lat))
                for shift in (0, -360, 360):
                    xs = [lon + shift for lon, _ in flat]
                    if max(xs) < -180 or min(xs) > 180: continue
                    q = [xy(lon + shift, lat) for lon, lat in flat]
                    out, last = [], None
                    for x, y in q:
                        p = (round(x, 1), round(y, 1))
                        if p != last: out.append(p); last = p
                    if len(out) < 3: continue
                    parts.append("M" + "L".join("%g,%g" % p for p in out) + "Z")
    d = "".join(parts)
    with open(os.path.join(ROOT, "data", "realms", "land.js"), "w", encoding="utf-8", newline="\n") as f:
        f.write("// The land for the world-map realms: built by scripts/realms/build_land.py from Natural Earth 1:110m (public domain)\n")
        f.write("window.EN_REALM_LAND=%s;\n" % json.dumps({"w": W, "h": H, "d": d}))
    print("land.js", len(d) // 1024, "KB,", len(parts), "rings")


if __name__ == "__main__":
    main()
