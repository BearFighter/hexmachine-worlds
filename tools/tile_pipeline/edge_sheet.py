#!/usr/bin/env python3
"""Top-down review sheet: each tile's height raster (water below 1.15 mm in blue) with its classified
Mighty Empires edge terrain written on each edge, to check classify_edges.py by eye.

  py tools/tile_pipeline/edge_sheet.py OUT.png CODE [CODE ...]
"""
import json
import math
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, "blender"))
import edge_profile as EP  # noqa: E402
import hexlib as H  # noqa: E402

ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
CELL = 300


def tile_image(code, edges):
    tris, _ = H.read_stl(EP.tile_path(code))
    hm, r = EP.raster(tris, px=0.3)
    h = np.flipud(hm)  # image rows go down; source +Y is up
    land = np.clip((h - 1.0) / 12.0, 0, 1)
    rgb = np.zeros(h.shape + (3,))
    rgb[..., 0] = 90 + 150 * land
    rgb[..., 1] = 110 + 120 * land
    rgb[..., 2] = 70 + 120 * land
    water = (h < 1.15) & (h > -0.5)
    rgb[water] = [40, 90, 200]
    rgb[h <= -0.5] = [25, 25, 30]
    img = Image.fromarray(rgb.astype(np.uint8)).resize((CELL, CELL))
    d = ImageDraw.Draw(img)
    s = CELL / (2 * r)
    for i, ang in enumerate(H.EDGE_ANGLES_DEG):
        dist = H.APOTHEM_MM * 0.78
        x = CELL / 2 + math.cos(math.radians(ang)) * dist * s
        y = CELL / 2 - math.sin(math.radians(ang)) * dist * s
        txt = "%d%s" % (i, edges[i][:2])
        d.rectangle([x - 18, y - 9, x + 18, y + 9], fill=(0, 0, 0))
        d.text((x - 15, y - 7), txt, fill=(255, 230, 80))
    d.text((6, 4), code, fill=(255, 255, 255))
    return img


def main():
    out, codes = sys.argv[1], sys.argv[2:]
    with open(os.path.join(ROOT, "data", "tile_edges.json")) as fh:
        cat = json.load(fh)
    cols = 6
    rows = (len(codes) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * CELL, rows * CELL), (15, 15, 18))
    for k, code in enumerate(codes):
        sheet.paste(tile_image(code, cat[code]["edges"]), ((k % cols) * CELL, (k // cols) * CELL))
    sheet.save(out)
    print(out)


if __name__ == "__main__":
    main()
