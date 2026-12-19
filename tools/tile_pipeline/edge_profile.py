#!/usr/bin/env python3
"""Measure the terrain along each of a Hexton tile's six edges, for Mighty Empires edge matching.

Reads the normalized STLs (source_assets/hexton_cut, source mm, Z up, cut plane at z = 0), rasterizes
them top-down (highest surface per cell, the same method as Chronokings tools/hexton_blueprints/
heightmap.py) and samples a band just inside each hex edge.

Edge numbering follows hexlib.EDGE_ANGLES_DEG: edge i has its outward normal at 30 + 60 i degrees
(source X/Y plane; 90 deg = +Y). The GLB exporter maps source +Y to glTF -Z.

  py tools/tile_pipeline/edge_profile.py AP01 AV02 ...      # print profiles
  py tools/tile_pipeline/edge_profile.py --all --json OUT    # write per-tile edge stats
"""
import argparse
import glob
import json
import math
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "blender"))
import hexlib as H  # noqa: E402

ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
CUT = os.path.join(ROOT, "source_assets", "hexton_cut")
PX = 0.25        # mm per raster cell
BAND = (0.6, 2.6)  # mm inside the edge
SAMPLES = 40     # points along each edge (corners excluded)


def raster(tris, px=PX):
    r = H.CIRCUMRADIUS_MM + 1.0
    n = int(math.ceil(2 * r / px))
    hm = np.full(n * n, -1.0)
    a, b, c = tris[:, 0], tris[:, 1], tris[:, 2]
    e = np.max(np.stack([np.linalg.norm((b - a)[:, :2], axis=1), np.linalg.norm((c - a)[:, :2], axis=1),
                         np.linalg.norm((c - b)[:, :2], axis=1)]), axis=0)
    k_all = np.clip(np.ceil(e / (px * 0.7)).astype(int), 1, 200)
    for k in np.unique(k_all):
        sel = k_all == k
        u, v = np.meshgrid(np.arange(k + 1), np.arange(k + 1))
        m = (u + v) <= k
        u, v = u[m] / k, v[m] / k
        A, B, C = a[sel], b[sel], c[sel]
        P = A[:, None, :] + (B - A)[:, None, :] * u[None, :, None] + (C - A)[:, None, :] * v[None, :, None]
        P = P.reshape(-1, 3)
        ix = ((P[:, 0] + r) / px).astype(int)
        iy = ((P[:, 1] + r) / px).astype(int)
        ok = (ix >= 0) & (ix < n) & (iy >= 0) & (iy < n)
        np.maximum.at(hm, iy[ok] * n + ix[ok], P[ok, 2])
    return hm.reshape(n, n), r


def sample(hm, r, x, y, px=PX):
    ix = ((x + r) / px).astype(int)
    iy = ((y + r) / px).astype(int)
    return hm[np.clip(iy, 0, hm.shape[0] - 1), np.clip(ix, 0, hm.shape[1] - 1)]


def edge_profiles(hm, r):
    out = []
    for i, ang in enumerate(H.EDGE_ANGLES_DEG):
        nx, ny = math.cos(math.radians(ang)), math.sin(math.radians(ang))
        tx, ty = -ny, nx
        half = H.CIRCUMRADIUS_MM / 2.0
        t = np.linspace(-half * 0.85, half * 0.85, SAMPLES)
        rows = []
        for d in np.linspace(BAND[0], BAND[1], 5):
            dist = H.APOTHEM_MM - d
            rows.append(sample(hm, r, nx * dist + tx * t, ny * dist + ty * t))
        out.append(np.median(np.stack(rows), axis=0))
    return out


def tile_path(code):
    hits = glob.glob(os.path.join(CUT, "*_%s_FDM.stl" % code))
    if not hits:
        raise SystemExit("no cut STL for %s" % code)
    return hits[0]


def analyse(code):
    tris, _ = H.read_stl(tile_path(code))
    hm, r = raster(tris)
    profs = edge_profiles(hm, r)
    # interior ground reference: 20th percentile of heights inside 0.8 R
    yy, xx = np.mgrid[0:hm.shape[0], 0:hm.shape[1]]
    x = xx * PX - r
    y = yy * PX - r
    inside = (np.hypot(x, y) < 0.8 * H.APOTHEM_MM) & (hm > -0.5)
    return profs, {"p10": float(np.percentile(hm[inside], 10)), "p50": float(np.percentile(hm[inside], 50)),
                   "max": float(hm[inside].max())}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("codes", nargs="*")
    ap.add_argument("--all", action="store_true")
    ap.add_argument("--json")
    args = ap.parse_args()
    codes = args.codes
    if args.all:
        codes = sorted(os.path.basename(p).split("_")[1] for p in glob.glob(os.path.join(CUT, "*_FDM.stl")))
    result = {}
    for code in codes:
        profs, inner = analyse(code)
        result[code] = {"interior": inner, "edges": [[round(float(v), 2) for v in p] for p in profs]}
        if not args.json:
            print("%s interior p10 %.2f p50 %.2f max %.2f" % (code, inner["p10"], inner["p50"], inner["max"]))
            for i, p in enumerate(profs):
                print("  e%d %3d deg min %5.2f p25 %5.2f med %5.2f max %5.2f | %s" % (
                    i, H.EDGE_ANGLES_DEG[i], p.min(), np.percentile(p, 25), np.median(p), p.max(),
                    " ".join("%.1f" % v for v in p[::3])))
        else:
            print(code, flush=True)
    if args.json:
        with open(args.json, "w") as fh:
            json.dump(result, fh)


if __name__ == "__main__":
    main()
