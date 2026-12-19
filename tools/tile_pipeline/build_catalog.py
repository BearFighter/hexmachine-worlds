#!/usr/bin/env python3
"""Write public/tiles/catalog.json: every Hexton tile the map uses, with its Mighty Empires role.

Mighty Empires (1990) p4-12 defines four packs (Lowland, River Valley, Coastal, Highland), edge terrains
(p6) and special tiles (lake, swamp, forked, river endings, capital tiles). The physical game's tiles are
replaced here by Hexton Hills tiles; edges come from classify_edges.py (measured from the meshes).

Assignment (each line cites the rule it follows; ADAPTATION marks where Hexton differs from the
1990 tiles and a choice had to be made - see docs/rules/ADAPTATIONS.md):
  Highland (p4-5: hills and mountains)        AM01-AM10 mountains, AL04 volcano
  Lowland  (p4: plains, forests, low hills)    AP plains, AW woodlands, AH hills
  River Valley (p5: river edge to edge)        AV / AB tiles whose river edges are all inland
     forked (p10 rule 5)                       three or more river edges, no coast
     lake / spring (p10 rule 6)                exactly one river edge  [ADAPTATION A2: also river sources]
     swamp (p11 rule 7)                        AG marsh tiles (one swamp tile in the pack, AG variants)
     river ending (p5, p7)                     river edge(s) plus coast/sea edges (AV15-AV32, AC01, AC04, AC08)
  Coastal (p5)                                 coast/sea edges, no river (AC, AV33-AV37)
  Sea (p6: "Sea - None", no pack)              all edges sea: AO, AV38 - used only to fill open water
  Settlements (p13 Tile Type chart)            tiles shown where a Village / Fortress / City / capital stands
"""
import json
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
GLB_DIR = os.path.join(ROOT, "assets", "tiles", "hexton", "world")

SETTLEMENT = {
    # ME p13: Village = farms, villages and small market towns; Fortress; City (+ capital, the realm's heart).
    "village": ["AS01", "AS02", "AA01", "AA02", "AA03", "AA04", "AA05", "AS06", "AS07", "AS08",
                "AV10", "AV11", "AV12", "AV13", "AB01", "AB02", "AB03", "AB04", "AB05", "AB06", "AB08"],
    "fortress": ["AF01", "AF02", "AF03"],
    "city": ["AS03", "AS04", "AS09", "AS10", "AS11", "EM01", "EM02", "EM03", "EM04", "EM05", "EM06",
             "EM07", "EM08", "EM09", "EM10", "EM11", "EM12", "AV14"],
}
NAMES = {"AM": "Mountains", "AH": "Hills", "AP": "Plains", "AW": "Woodlands", "AV": "River", "AB": "River crossing",
         "AG": "Marsh", "AC": "Coast", "AO": "Open sea", "AS": "Settlement", "AF": "Fort", "EM": "City district",
         "AA": "Farmland", "AL": "Legendary"}
WATER = {"River", "Sea", "Swamp"}


def main():
    with open(os.path.join(ROOT, "data", "tile_edges.json")) as fh:
        edges = json.load(fh)
    tiles = {}
    for code, info in sorted(edges.items()):
        e = info["edges"]
        rivers = sum(x == "River" for x in e)
        coast = sum(x.startswith("Coast") or x == "Sea" for x in e)
        p = code[:2]
        pack, special = None, None
        if p == "AM" or code == "AL04":
            pack = "highland"
        elif p in ("AP", "AW", "AH"):
            pack = "lowland"
        elif p == "AG":
            pack, special = "riverValley", "swamp"
        elif p in ("AV", "AB", "AC") and all(x == "Sea" for x in e):
            pack = "sea"
        elif p == "AO":
            pack = "sea"
        elif p in ("AV", "AB", "AC") and rivers and coast:
            pack, special = ("coastal" if p == "AC" else "riverValley"), "riverEnd"
        elif p in ("AV", "AB") and rivers >= 3:
            pack, special = "riverValley", "fork"
        elif p in ("AV", "AB") and rivers == 1:
            pack, special = "riverValley", "lake"
        elif p in ("AV", "AB") and rivers == 2:
            pack = "riverValley"
        elif p in ("AC", "AV") and coast:
            pack = "coastal"
        roles = [k for k, v in SETTLEMENT.items() if code in v]
        glb = os.path.join(GLB_DIR, code + ".glb")
        if pack is None and not roles:
            continue
        tiles[code] = {
            "code": code, "name": "%s %s" % (NAMES.get(p, p), code[2:]), "pack": pack, "special": special,
            "settlement": roles, "edges": e, "heightMaxMm": info["height_max_mm"],
            "built": os.path.exists(glb),
        }
    out = os.path.join(ROOT, "src", "world", "tile-catalog.json")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "w") as fh:
        json.dump({"version": 1, "edgeOrder": "edge i faces 30+60i degrees, counter-clockwise, x right, -z up",
                   "tiles": tiles}, fh, indent=1)
    from collections import Counter
    c = Counter((t["pack"], t["special"]) for t in tiles.values())
    for k, v in sorted(c.items(), key=lambda kv: str(kv[0])):
        print(k, v)
    print("settlement roles:", Counter(r for t in tiles.values() for r in t["settlement"]))
    print("tiles:", len(tiles), "built:", sum(t["built"] for t in tiles.values()))


if __name__ == "__main__":
    main()
