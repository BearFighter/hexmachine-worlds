#!/usr/bin/env python3
"""Write docs/tiles/hexton-tiles.md from data/hexton_tiles.json (guide names) and src/world/tile-catalog.json."""
import json
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
EDGE = {"River": "R", "Coast:a": "a", "Coast:b": "b", "Sea": "S", "Swamp": "W"}

HEAD = """# Hexton Hills tile catalogue

Every Hexton tile staged for the map. **Name** and **Category** are copied exactly from the Hexton Hills tile
guides on the drive (`HH Tile Guide CORE.pdf`, `HH Tile Guide EXPANSIONS.pdf`, `HH Tile Guide EPIC CITIES.pdf`).
Tiles that no guide lists have no printed name; their **Set** is the archive they came from.
**Edges** are measured from each mesh (edge 0 faces 30 degrees, counter-clockwise): L land, R river, a/b coast,
S sea, W swamp. **Mighty Empires role** follows `tools/tile_pipeline/build_catalog.py`, which cites the rule
for each.

Source data: `data/hexton_tiles.json` (names) and `src/world/tile-catalog.json` (roles). Regenerate this file
with `py tools/tile_pipeline/write_tile_doc.py` (build_catalog.py runs it).

| Code | Name (guide) | Category (guide) | Set | ME role | Edges |
|---|---|---|---|---|---|
"""


def main():
    with open(os.path.join(ROOT, "data", "hexton_tiles.json")) as fh:
        names = json.load(fh)
    with open(os.path.join(ROOT, "src", "world", "tile-catalog.json")) as fh:
        cat = json.load(fh)["tiles"]
    rows = []
    for code, n in names.items():
        t = cat.get(code)
        if t:
            role = t["pack"] or ""
            if t["special"]:
                role += " (%s)" % t["special"]
            if t["settlement"]:
                role = (role + " · " if role else "") + t["settlement"][0]
            if t.get("wall"):
                role = "city wall (citylayout.ts)"
            if t.get("cityPart"):
                role = "city %s (citylayout.ts)" % t["cityPart"]
            if role == "sea":
                role = "open sea (filler)"
            edges = "".join(EDGE.get(x, "L") for x in t["edges"])
        else:
            role, edges = "not laid", ""
        rows.append("| %s | %s | %s | %s | %s | %s |" % (
            code, n["guideName"] or "—", n["guideCategory"] or "—", n["set"], role, edges))
    out = os.path.join(ROOT, "docs", "tiles", "hexton-tiles.md")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "w", encoding="utf-8") as fh:
        fh.write(HEAD + "\n".join(rows) + "\n")
    print("wrote", out, len(rows), "tiles")


if __name__ == "__main__":
    main()
