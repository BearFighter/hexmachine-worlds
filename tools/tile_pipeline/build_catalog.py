#!/usr/bin/env python3
"""Write public/tiles/catalog.json: every Hexton tile the map uses, with its Mighty Empires role.

Mighty Empires (1990) p4-12 defines four packs (Lowland, River Valley, Coastal, Highland), edge terrains
(p6) and special tiles (lake, swamp, forked, river endings, capital tiles). The physical game's tiles are
replaced here by Hexton Hills tiles; edges come from classify_edges.py (measured from the meshes).

Every tile's name and category come from data/hexton_tiles.json, transcribed from the Hexton Hills tile
guides (HH Tile Guide CORE / EXPANSIONS / EPIC CITIES) and, for tiles no guide lists, the set archive each
came from. See docs/tiles/hexton-tiles.md.

Mighty Empires role, by guide category or set (ADAPTATION marks a choice; see docs/rules/ADAPTATIONS.md):
  Highland (p4-5: hills and mountains)       Mountains; AL04 Volcano  [ADAPTATION: a volcano is a mountain]
  Lowland  (p4: plains, forests, low hills)   Plains, Woodlands, Hills
  River Valley / Coastal (p5), by measured edges:
                                              Rivers, River Expansion Set 01, River Crossings, Coastal Set 1/2,
                                              Coastal Settlements AC16
     forked (p10 rule 5)                      three or more river edges, no coast
     lake / spring (p10 rule 6)               exactly one river edge  [ADAPTATION A2: also river sources]
     river ending (p5, p7)                    river edge(s) plus coast/sea edges
     coastal (p5)                             coast/sea edges, no river
  Swamp (p11 rule 7)                          Marshes Set 01
  Open sea (p6: "Sea - None")                 AO01 Ocean 01 only; drawn beyond the coast, not a campaign hex
  Settlements, by ME p13's own definitions:
     village  "villages, farms and small market towns"  guide Settlements (Village, Town), Agriculture,
                                              the unnamed AS tiles of Coastal Settlements and Woodland Roads
     fortress "a great castle or fortress"    Forts (AF01, AF02) and AF03 (Coastal Settlements)
     city     "a city with outlying villages"           Epic Cities Middle Class Districts EM01-EM12
  City walls (Damon 2026-12-20: walls run like coastlines, in the land hexes next to a city's full hexes):
                                              Epic Cities Wall Set 01 EW01-EW12 and the water gates EW13-EW14,
                                              see WALLS below
  City parts (Fleets and Foundries only):     Epic Cities Canals EB01-05, EV01-10 (a district on a river) and
                                              Docks ED01-15 (the city's shore), by measured edges
  Mine sites (PROPOSALS.md P3; FLEETS-AND-FOUNDRIES.md F5, Damon 2026-12-20): Mines, placed after laying
                                              like the legendary sites
  Not laid (no Mighty Empires role):          Roads, Camps, other Legendaries, ocean feature tiles
                                              (Islands, Shipwrecks, Monstrous Fish, Skull Island, Whirlpool,
                                              Sunken Temple, Pirate Temple)
"""
import json
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
GLB_DIR = os.path.join(ROOT, "assets", "tiles", "hexton", "world")

# Epic Cities Wall Set 01 (HH Tile Guide EPIC CITIES.pdf): each wall runs between the midpoints of two edges,
# city on one side. Measured on the meshes (edge i faces 30+60i deg; checked against the guide's A-F pairs):
# the city side holds `len` whole edges, counter-clockwise from edge `start`; the wall crosses edges start-1
# and start+len. len 0: the city is only the corner between those two edges.
WALLS = {
    "EW01": (2, 1), "EW02": (2, 1),  # Gatehouse 1, 2 (guide: A-C)
    "EW03": (2, 0),                  # Wall AB
    "EW04": (1, 1), "EW05": (1, 1),  # Wall AC, AC Alt
    "EW06": (3, 2), "EW07": (0, 2),  # Wall AD, AD Alt
    "EW08": (0, 3), "EW09": (0, 3),  # Wall AE, AE Alt
    "EW10": (4, 4), "EW12": (4, 4),  # Wall AF, Wall EF
    "EW11": (0, 0),                  # Wall BC
    # Epic Cities Canals Set 01 (no guide): walls with a water gate, a river straight through the wall from
    # the city side's middle edge to the edge opposite it
    "EW13": (0, 1),                  # river on city edge 0 and outer edge 3
    "EW14": (2, 3),                  # river on city edge 3 and outer edge 0
}
STREET_MM = 3.0  # ground in a street meets the edge at ~1.9 mm; houses and walls stand well above 3 mm

TERRAIN_EDGES = {"Rivers", "River Crossings", "Coastal Set 1", "Coastal Set 2"}
TERRAIN_SETS = {"River Expansion Set 01"}


def role(code, info):
    """(pack, settlement) from the tile's guide category or set; pack 'edges' means: decide by edges."""
    cat, set_ = info["guideCategory"], info["set"]
    if cat == "Mountains" or code == "AL04":
        return "highland", None
    if cat in ("Plains", "Woodlands", "Hills"):
        return "lowland", None
    if set_ == "Marshes Set 01":
        return "swamp", None
    if code == "AO01":
        return "sea", None
    if cat in TERRAIN_EDGES and not code.startswith("AO") or set_ in TERRAIN_SETS or code == "AC16":
        return "edges", None
    if cat in ("Settlements", "Agriculture") or (code.startswith("AS") and cat is None):
        return None, "village"
    if cat == "Forts" or code == "AF03":
        return None, "fortress"
    if set_ == "Epic Cities Middle Class Districts Set 01":
        return None, "city"
    if set_ == "Epic Cities Wall Set 01" or code in WALLS:
        return "wall", None
    # Epic Cities Canals (EB bridges, EV canals) and Docks (ED): parts of a walled city, drawn by
    # src/world/citylayout.ts in the Fleets and Foundries campaign only; never picked as a settlement tile
    if set_ == "Epic Cities Canals Set 01":
        return "canal", None
    if set_ == "Epic Cities Docks Set 01":
        return "docks", None
    if cat == "Mines":
        # PROPOSALS.md P3 and FLEETS-AND-FOUNDRIES.md F5: mine sites placed after laying, a mine is built there
        return "mine", None
    if cat == "Legendaries":
        # PROPOSALS.md P1 (approved by Damon 2026-12-19): legendary sites placed after laying
        return "legendary", None
    return None, None


def main():
    with open(os.path.join(ROOT, "data", "tile_edges.json")) as fh:
        edges = json.load(fh)
    with open(os.path.join(ROOT, "data", "hexton_tiles.json")) as fh:
        names = json.load(fh)
    with open(os.path.join(ROOT, "data", "edge_profiles.json")) as fh:
        profiles = json.load(fh)
    tiles = {}
    for code, info in sorted(edges.items()):
        e = info["edges"]
        meta = names[code]
        rivers = sum(x == "River" for x in e)
        coast = sum(x.startswith("Coast") or x == "Sea" for x in e)
        kind, settlement = role(code, meta)
        pack, special = None, None
        if kind in ("highland", "lowland"):
            pack = kind
        elif kind == "swamp":
            pack, special = "riverValley", "swamp"
        elif kind == "sea":
            pack = "sea"
        elif kind == "edges":
            if all(x == "Sea" for x in e):
                pack = "sea-feature"
            elif rivers and coast:
                pack, special = ("coastal" if code.startswith("AC") else "riverValley"), "riverEnd"
            elif rivers >= 3:
                pack, special = "riverValley", "fork"
            elif rivers == 1:
                pack, special = "riverValley", "lake"
            elif rivers == 2:
                pack = "riverValley"
            elif coast:
                pack = "coastal"
        if pack == "sea-feature" or (pack is None and settlement is None and kind not in ("legendary", "mine", "wall", "canal", "docks")):
            continue
        glb = os.path.join(GLB_DIR, code + ".glb")
        tiles[code] = {
            "code": code, "name": meta["guideName"] or "%s %s" % (meta["set"], code),
            "set": meta["set"], "category": meta["guideCategory"],
            "pack": pack, "special": special, "settlement": [settlement] if settlement else [],
            "edges": e, "heightMaxMm": info["height_max_mm"], "built": os.path.exists(glb),
            "legendary": kind == "legendary",
            "mine": kind == "mine",
            # city and wall tiles: per edge, 20 points counter-clockwise, "." street or open ground, "#" a
            # building or wall, so district tiles are turned to meet their neighbours' streets
            "streets": [
                "".join("." if (a + b) / 2 <= STREET_MM else "#" for a, b in zip(pr[0::2], pr[1::2]))
                for pr in profiles[code]["edges"]
            ] if settlement == "city" or kind in ("wall", "canal", "docks") else None,
            "cityPart": kind if kind in ("canal", "docks") else None,
            "wall": {"start": WALLS[code][0], "len": WALLS[code][1]} if kind == "wall" else None,
            # coast edges only: ground height (mm) at 20 points along the edge, counter-clockwise, so two
            # coastlines join only where their cliffs, beaches and waterlines line up (mapgen coastFits)
            "coastProfile": [
                [round((a + b) / 2, 2) for a, b in zip(pr[0::2], pr[1::2])] if k.startswith("Coast") else None
                for k, pr in zip(e, profiles[code]["edges"])
            ],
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
    import sys
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import write_tile_doc
    write_tile_doc.main()


if __name__ == "__main__":
    main()
