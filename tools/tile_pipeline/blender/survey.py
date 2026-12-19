"""Geometry survey of source STLs (diagnostic, not part of the build).

blender -b --factory-startup --python survey.py -- <out_txt> <stl> [<stl> ...]
Prints per-tile topology, protrusions beyond the true hexagon, side-face cross-section maps
(just inside each hex edge plane) and underside maps, so tabs / notches / magnet holes can be seen.
"""
import math
import os
import sys

import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import hexlib as H  # noqa: E402


def inside(bvh, p):
    loc, nrm, idx, dist = bvh.find_nearest(Vector(p))
    if loc is None:
        return False
    return (Vector(p) - loc).dot(nrm) < 0.0


def top_z(bvh, x, y, zmax):
    loc, nrm, idx, dist = bvh.ray_cast(Vector((x, y, zmax + 5.0)), Vector((0, 0, -1)))
    return None if loc is None else loc.z


def survey(path, out):
    tris, info = H.read_stl(path)
    tris_c, ndrop, nbad = H.clean_triangles(tris)
    v, f, st = H.weld(tris_c)
    topo = H.edge_topology(f)
    w = out.write
    w("=" * 100 + "\n%s\n" % os.path.basename(path))
    w("tris %d dropped(corrupt) %d badverts %d weld %s topo %s\n" % (len(tris), ndrop, nbad, st, topo))
    lo, hi = v.min(0), v.max(0)
    w("bbox lo %s hi %s\n" % (np.round(lo, 3), np.round(hi, 3)))
    w("signed volume %.1f mm3\n" % H.signed_volume(v, f))
    s = H.hex_signed_distance(v[:, :2])
    ei = H.hex_edge_index(v[:, :2])
    for e in range(6):
        m = (ei == e) & (s > 0.01)
        if m.any():
            w("  edge %d (normal %3d deg): %6d verts outside hex, max out %.3f mm, z %.2f..%.2f\n" %
              (e, H.EDGE_ANGLES_DEG[e], m.sum(), s[m].max(), v[m, 2].min(), v[m, 2].max()))
    # upward-face area histogram by z (plinth detection)
    fn, fa = H.face_normals(v, f)
    up = fn[:, 2] > 0.999
    zc = v[f, 2].mean(1)
    hist = {}
    for z, a in zip(np.round(zc[up], 1), fa[up]):
        hist[z] = hist.get(z, 0.0) + a
    big = sorted(((a, z) for z, a in hist.items() if a > 20.0), reverse=True)[:8]
    w("  flat up-facing area by z (mm2): %s\n" % ", ".join("z=%.1f:%.0f" % (z, a) for a, z in big))
    down = fn[:, 2] < -0.999
    histd = {}
    for z, a in zip(np.round(zc[down], 1), fa[down]):
        histd[z] = histd.get(z, 0.0) + a
    bigd = sorted(((a, z) for z, a in histd.items() if a > 5.0), reverse=True)[:8]
    w("  flat down-facing area by z (mm2): %s\n" % ", ".join("z=%.1f:%.0f" % (z, a) for a, z in bigd))

    bvh = BVHTree.FromPolygons(v.tolist(), f.tolist(), all_triangles=True)
    zmax = hi[2]
    # side cross-section maps just inside each edge plane
    for e in range(6):
        a = math.radians(H.EDGE_ANGLES_DEG[e])
        n = np.array([math.cos(a), math.sin(a)])
        tdir = np.array([-n[1], n[0]])
        w("  edge %d side map (rows z top->bottom, cols along edge). #=solid .=void-below-terrain ' '=above terrain\n" % e)
        for depth in (0.05, 1.0):
            w("   depth %.2f mm inside plane:\n" % depth)
            zs = [0.25 + 0.5 * k for k in range(int(min(zmax, 14.0) / 0.5))][::-1]
            ts = np.linspace(-15.5, 15.5, 63)
            tops = []
            for t in ts:
                xy = n * (H.APOTHEM_MM - depth) + tdir * t
                tops.append(top_z(bvh, xy[0], xy[1], zmax))
            for z in zs:
                row = ""
                for t, tz in zip(ts, tops):
                    xy = n * (H.APOTHEM_MM - depth) + tdir * t
                    if tz is None or z > tz:
                        row += " "
                    else:
                        row += "#" if inside(bvh, (xy[0], xy[1], z)) else "."
                w("   z%5.2f |%s|\n" % (z, row))
    # underside maps
    for z in (0.1, 1.0, 2.5):
        w("  underside map at z=%.1f (#=solid .=void, outside hex blank)\n" % z)
        for y in np.linspace(30, -30, 31):
            row = ""
            for x in np.linspace(-33, 33, 67):
                if H.hex_signed_distance(np.array([[x, y]]))[0] > -0.3:
                    row += " "
                else:
                    row += "#" if inside(bvh, (x, y, z)) else "."
            w("   |%s|\n" % row)
    out.flush()


def main():
    argv = sys.argv[sys.argv.index("--") + 1:]
    with open(argv[0], "w") as out:
        for p in argv[1:]:
            survey(p, out)


main()
