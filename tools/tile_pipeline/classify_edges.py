#!/usr/bin/env python3
"""Turn measured edge profiles (edge_profile.py --all --json data/edge_profiles.json) into Mighty Empires
edge terrains (rulebook p6: Mountain, Hill, Plain, Forest, River, Coast, Sea, Swamp) for every Hexton tile.

Water is measured: Hexton ground meets the hex edge at ~1.4-2.0 mm above the cut plane; river channels
drop to ~0.4 mm, sea surfaces sit at ~0.5-0.9 mm, marsh water at ~0.37 mm (calibrated on AP01, AV02,
AV03, AC03, AC09, AO01, AG01). Land edges carry the tile family's terrain, because every Hexton tile
meets its neighbours at ground level (mountains and hills do not reach the edge).

  py tools/tile_pipeline/classify_edges.py   ->  data/tile_edges.json + a printed summary
"""
import json
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
WATER_MM = 1.15
SEA_FRAC = 0.85
COAST_FRAC = 0.25
RIVER_BED_MM = 0.55

LAND = {"AM": "Mountain", "AH": "Hill", "AW": "Forest", "AP": "Plain", "AA": "Plain", "AR": "Plain",
        "AQ": "Plain", "AV": "Plain", "AB": "Plain", "AC": "Plain", "AO": "Plain", "AS": "Plain",
        "AF": "Plain", "EM": "Plain", "EW": "Plain", "EB": "Plain", "EV": "Plain", "ED": "Plain", "AI": "Plain", "AG": "Swamp"}
LAND_BY_CODE = {"AL04": "Mountain"}


def runs(mask):
    out, start = [], None
    for i, m in enumerate(list(mask) + [False]):
        if m and start is None:
            start = i
        elif not m and start is not None:
            out.append((start, i))
            start = None
    return out


def classify(code, edges):
    land = LAND_BY_CODE.get(code, LAND.get(code[:2], "Plain"))
    result = []
    for prof in edges:
        n = len(prof)
        water = [v < WATER_MM for v in prof]
        frac = sum(water) / n
        rs = runs(water)
        if code[:2] == "AG":
            result.append("Swamp")
        elif frac >= SEA_FRAC:
            result.append("Sea")
        elif frac >= COAST_FRAC and any(e - s >= 0.2 * n for s, e in rs if s == 0 or e == n):
            # which end of the edge is sea: "a" = the edge's start, walking counter-clockwise round the
            # tile; a neighbour walks the shared edge the other way, so its "b" meets our "a".
            first = sum(water[:n // 3])
            last = sum(water[-(n // 3):])
            result.append("Coast:a" if first >= last else "Coast:b")
        elif any(2 <= e - s <= 0.4 * n and s > 0 and e < n and min(prof[s:e]) < RIVER_BED_MM
                 and 0.3 * n <= (s + e) / 2 <= 0.7 * n for s, e in rs):
            # Hexton rivers leave a tile at the middle of an edge so neighbours join; a bend that only
            # grazes the edge off-centre is not an exit.
            # river beds bottom out at 0.38-0.45 mm; carved roads only reach 0.64-1.11 mm (AR01, AR04, AS01)
            result.append("River")
        else:
            result.append(land)
    return result


def main():
    with open(os.path.join(ROOT, "data", "edge_profiles.json")) as fh:
        prof = json.load(fh)
    out = {}
    for code in sorted(prof):
        out[code] = {"edges": classify(code, prof[code]["edges"]),
                     "height_p50_mm": round(prof[code]["interior"]["p50"], 2),
                     "height_max_mm": round(prof[code]["interior"]["max"], 2)}
    with open(os.path.join(ROOT, "data", "tile_edges.json"), "w") as fh:
        json.dump(out, fh, indent=1)
    short = {"Mountain": "M", "Hill": "H", "Plain": "p", "Forest": "F", "River": "R", "Coast": "C", "Sea": "S",
             "Swamp": "W", "Coast:a": "c", "Coast:b": "C"}
    line = []
    for code, v in out.items():
        line.append("%s %s" % (code, "".join(short[e] for e in v["edges"])))
    for i in range(0, len(line), 8):
        print("   ".join(line[i:i + 8]))


if __name__ == "__main__":
    main()
