"""Put every Hexton STL on one reference before build_tiles.py.

Centres the hex on the bottom face of its base (x, y = 0) and shifts it down so the CUT plane, a
height above the underside where the base and its print interface (tabs, slots) have ended, sits at
z = 0. build_tiles.py intersects every tile with a hex prism from z = 0 up, which removes everything
below the cut, so all tiles share the same ground reference whatever base they were printed with.
FDM core tiles: cut 4.0 mm, --keep-xy. Resin exports (Epic Cities): their ground meets the hex edge 0.8 mm higher
(rim 6.4 vs 5.6 mm), so cut 4.8 mm. --snap 0.01 welds resin exports, whose triangle corners carry
float noise.

python tools/tile_pipeline/normalize_stl.py --cut 4.0 [--snap 0.01] --out-dir DIR <in.stl> ...
"""
import argparse
import os
import sys

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "blender"))
import hexlib as H  # noqa: E402



def write_stl(path, tris):
    n = len(tris)
    rec = np.zeros(n, dtype=[("n", "<f4", 3), ("v", "<f4", (3, 3)), ("a", "<u2")])
    e1, e2 = tris[:, 1] - tris[:, 0], tris[:, 2] - tris[:, 0]
    nrm = np.cross(e1, e2)
    nrm /= np.maximum(np.linalg.norm(nrm, axis=1, keepdims=True), 1e-20)
    rec["n"], rec["v"] = nrm, tris
    with open(path, "wb") as fh:
        fh.write(b"normalised by normalize_stl.py".ljust(80, b" "))
        fh.write(np.uint32(n).tobytes())
        fh.write(rec.tobytes())


ap = argparse.ArgumentParser()
ap.add_argument("--cut", type=float, required=True)
ap.add_argument("--snap", type=float, default=0.0)
ap.add_argument("--out-dir", required=True)
ap.add_argument("--keep-xy", action="store_true", help="FDM core: already centred; their tabs would skew the base footprint")
ap.add_argument("stls", nargs="+")
args = ap.parse_args()
os.makedirs(args.out_dir, exist_ok=True)
for path in args.stls:
    tris, _ = H.read_stl(path)
    tris, _, _ = H.clean_triangles(tris)
    flat = tris.reshape(-1, 3)
    zmin = float(np.percentile(flat[:, 2], 0.05))  # robust: a few corrupt vertex copies can sit far below
    base = flat[flat[:, 2] < zmin + 0.3]
    centre = np.zeros(3) if args.keep_xy else (base.min(0) + base.max(0)) * 0.5
    flat = flat - np.array([centre[0], centre[1], zmin + args.cut])
    if args.snap > 0:
        flat = np.round(flat / args.snap) * args.snap
    out = flat.reshape(-1, 3, 3)
    write_stl(os.path.join(args.out_dir, os.path.basename(path)), out)
    span = flat.max(0) - flat.min(0)
    print("%s: %d tris, base centre moved by (%.2f, %.2f), z shift %.2f; span %s" % (os.path.basename(path), len(out), centre[0], centre[1], zmin + args.cut, span.round(2)))
