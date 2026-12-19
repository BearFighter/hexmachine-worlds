"""Numerical edge-matching check on built .glb tiles (Blender background).

blender -b --factory-startup --python edge_check.py -- --glb-dir DIR --out REPORT.json
        [--pair AP01:AP02:1 ...]  (tile A, tile B, edge index of A that B is placed against)

For every tile and every side (vis and col meshes): horizontal rays from just outside the side plane
measure how far the mesh surface is from the exact hexagon side, below the local rim (dents = gaps).
For each pair: tile B is placed as the neighbour across edge i of A (offset sqrt(3) along the edge
normal) and we measure the horizontal gap/overlap between the two side walls and the rim height step.
Edges are numbered by outward normal angle in Blender (Z-up) space: 0=30deg ... 5=330deg; glTF/Godot
space is the same with Blender +Y = glTF -Z.
"""
import argparse
import json
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import hexlib as H  # noqa: E402
import meshops as M  # noqa: E402

AP = math.sqrt(3.0) / 2.0
MM = H.CIRCUMRADIUS_MM


def load(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    M.require_op("import_scene.gltf")(filepath=path)
    out = {}
    for ob in bpy.data.objects:
        if ob.type == "MESH":
            v, f = M.mesh_to_numpy(ob.data)
            mw = np.array(ob.matrix_world)
            v = v @ mw[:3, :3].T + mw[:3, 3]
            out["vis" if ob.name.endswith("_vis") else "col"] = (v, f)
    return out


def bvh(v, f, offset=(0.0, 0.0)):
    v = v.copy()
    v[:, 0] += offset[0]
    v[:, 1] += offset[1]
    return BVHTree.FromPolygons(v.tolist(), f.tolist(), all_triangles=True), float(v[:, 2].max())


def top(b, x, y, zmax):
    loc = b.ray_cast(Vector((x, y, zmax + 1.0)), Vector((0, 0, -1)))[0]
    return None if loc is None else loc.z


def wall_dev(b, zmax, e, ts):
    """Distance of the surface behind the side plane (0 = on the plane, >0 = dent), sampled below rim."""
    n = H.EDGE_NORMALS[e]
    td = np.array([-n[1], n[0]])
    devs = []
    for t in ts:
        p = n * (AP - 0.002) + td * t
        r = top(b, p[0], p[1], zmax)
        if r is None:
            continue
        z = 0.004
        while z < r - 0.006:
            o = n * (AP + 0.05) + td * t
            loc, _, _, d = b.ray_cast(Vector((o[0], o[1], z)), Vector((-n[0], -n[1], 0)), 1.0)
            devs.append(1.0 if loc is None else d - 0.05)
            z += 0.01
    return np.array(devs)


def main():
    argv = sys.argv[sys.argv.index("--") + 1:]
    p = argparse.ArgumentParser()
    p.add_argument("--glb-dir", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--pair", action="append", default=[])
    a = p.parse_args(argv)
    ts = np.linspace(-0.47, 0.47, 48)
    report = {"walls": {}, "pairs": []}
    codes = sorted(os.path.splitext(x)[0] for x in os.listdir(a.glb_dir) if x.endswith(".glb"))
    worst = {"vis": 0.0, "col": 0.0}
    for code in codes:
        meshes = load(os.path.join(a.glb_dir, code + ".glb"))
        r = {}
        for kind, (v, f) in meshes.items():
            b, zmax = bvh(v, f)
            per = []
            for e in range(6):
                d = wall_dev(b, zmax, e, ts)
                per.append({"max_dent_mm": round(float(d.max()) * MM, 4), "max_bulge_mm": round(float(-d.min()) * MM, 4),
                            "frac_dented_over_0.05mm": round(float((d * MM > 0.05).mean()), 5)})
            r[kind] = per
            worst[kind] = max(worst[kind], max(x["max_dent_mm"] for x in per))
        report["walls"][code] = r
        print("walls", code, {k: max(x["max_dent_mm"] for x in r[k]) for k in r}, flush=True)
    report["worst_wall_dent_mm"] = worst

    tsp = np.linspace(-0.48, 0.48, 97)
    for spec in a.pair:
        ca, cb, e = spec.split(":")
        e = int(e)
        A = load(os.path.join(a.glb_dir, ca + ".glb"))
        B = load(os.path.join(a.glb_dir, cb + ".glb"))
        n = H.EDGE_NORMALS[e]
        td = np.array([-n[1], n[0]])
        off = n * 2.0 * AP
        res = {"a": ca, "b": cb, "edge_of_a": e}
        for kind in ("vis", "col"):
            ba, za = bvh(*A[kind])
            bb, zb = bvh(*B[kind], offset=off)
            zm = max(za, zb)
            gaps, steps, holes = [], [], 0
            for t in tsp:
                pa = n * (AP - 0.002) + td * t
                pb = n * (AP + 0.002) + td * t
                ra, rb = top(ba, pa[0], pa[1], zm), top(bb, pb[0], pb[1], zm)
                if ra is None or rb is None:
                    holes += 1
                    continue
                steps.append(ra - rb)
                z = 0.004
                while z < min(ra, rb) - 0.006:
                    oa = n * (AP + 0.05) + td * t
                    ob = n * (AP - 0.05) + td * t
                    la, _, _, da = ba.ray_cast(Vector((oa[0], oa[1], z)), Vector((-n[0], -n[1], 0)), 1.0)
                    lb, _, _, db = bb.ray_cast(Vector((ob[0], ob[1], z)), Vector((n[0], n[1], 0)), 1.0)
                    if la is None or lb is None:
                        holes += 1
                    else:
                        sa = 0.05 - da  # A's surface position along n (0 = plane)
                        sb = db - 0.05  # B's surface position along n
                        gaps.append(sb - sa)
                    z += 0.01
            g = np.array(gaps) * MM
            s = np.array(steps) * MM
            res[kind] = {"samples": int(len(g)), "missing_hits": holes,
                         "gap_mm_max": round(float(g.max()), 4), "overlap_mm_max": round(float(max(0.0, -g.min())), 4),
                         "gap_mm_mean": round(float(g.mean()), 5),
                         "frac_gap_over_0.05mm": round(float((g > 0.05).mean()), 5),
                         "rim_step_mm_mean_abs": round(float(np.abs(s).mean()), 3),
                         "rim_step_mm_max_abs": round(float(np.abs(s).max()), 3)}
        report["pairs"].append(res)
        print("pair", res, flush=True)
    with open(a.out, "w") as fh:
        json.dump(report, fh, indent=1)
    sys.stdout.flush()
    os._exit(0)


main()
