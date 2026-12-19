"""Build one game-ready hex tile (.glb) from a 3D-print STL. Runs inside Blender (background).

blender -b --factory-startup --python process_tile.py -- --stl IN.stl --code AP01 --out-glb OUT.glb
        --record REC.json --tmp-dir DIR [--vis-tris 40000 --vis-tris-tall 60000 --tall-mm 30
        --col-tris 2500 --ao-rays 24 --ao-dist-mm 6 --sharp-deg 45]

All geometry work happens in source millimetres (Z up). The result is scaled by 1/32.5 so the
hexagon has circumradius 1.0, and the glTF exporter converts Z-up to Y-up.
"""
import argparse
import json
import math
import os
import sys
import time
import traceback

import bpy
import numpy as np
from mathutils import Vector
from mathutils.kdtree import KDTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import hexlib as H  # noqa: E402
import meshops as M  # noqa: E402

SCALE = 1.0 / H.CIRCUMRADIUS_MM
LOG_T0 = time.time()


def log(msg):
    print("[%7.2fs] %s" % (time.time() - LOG_T0, msg), flush=True)


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--stl", required=True)
    p.add_argument("--code", required=True)
    p.add_argument("--out-glb", required=True)
    p.add_argument("--record", required=True)
    p.add_argument("--tmp-dir", required=True)
    p.add_argument("--vis-tris", type=int, default=40000)
    p.add_argument("--vis-tris-tall", type=int, default=60000)
    p.add_argument("--tall-mm", type=float, default=30.0)
    p.add_argument("--col-tris", type=int, default=2500)
    p.add_argument("--col-tris-complex", type=int, default=3000)
    p.add_argument("--complex-steep-mm2", type=float, default=800.0)
    p.add_argument("--ao-rays", type=int, default=24)
    p.add_argument("--ao-dist-mm", type=float, default=6.0)
    p.add_argument("--sharp-deg", type=float, default=45.0)
    p.add_argument("--fill-margin-mm", type=float, default=0.3)
    p.add_argument("--band-mm", type=float, default=4.0)
    p.add_argument("--overhang-from-mm", type=float, default=-1.0,
                   help="keep sculpt that overhangs the hex above this height (AL07 castle front); off when < 0")
    return p.parse_args(argv)


# ----------------------------------------------------------------------------------------------
# measurement helpers (source mm)

def hex_grid(step, inset):
    xs = np.arange(-H.CIRCUMRADIUS_MM, H.CIRCUMRADIUS_MM + 1e-9, step)
    ys = np.arange(-H.APOTHEM_MM, H.APOTHEM_MM + 1e-9, step)
    X, Y = np.meshgrid(xs, ys)
    P = np.stack([X.ravel(), Y.ravel()], axis=1)
    s = H.hex_signed_distance(P)
    return P[s < -inset], s[s < -inset]


def side_voids(bvh, zmax, recess_tol=0.05):
    """Horizontal rays from just outside each hex side plane inward. A sample below the local
    terrain top whose first hit is recessed behind the plane is a notch / slot / engraving."""
    out = []
    for e in range(6):
        n = H.EDGE_NORMALS[e]
        tdir = np.array([-n[1], n[0]])
        cells = 0
        max_recess = 0.0
        zmax_void = 0.0
        t_ranges = []
        for t in np.arange(-15.75, 15.76, 0.25):
            top_xy = n * (H.APOTHEM_MM - 0.3) + tdir * t
            loc, _, _, _ = bvh.ray_cast(Vector((top_xy[0], top_xy[1], zmax + 5.0)), Vector((0, 0, -1)))
            if loc is None:
                continue
            ztop = loc.z - 0.25
            z = 0.1
            while z < ztop:
                o = n * (H.APOTHEM_MM + 1.0) + tdir * t
                hit, _, _, dist = bvh.ray_cast(Vector((o[0], o[1], z)), Vector((-n[0], -n[1], 0.0)), 40.0)
                recess = (dist - 1.0) if hit is not None else 40.0
                if recess > recess_tol:
                    cells += 1
                    max_recess = max(max_recess, min(recess, 40.0))
                    zmax_void = max(zmax_void, z)
                    t_ranges.append(t)
                z += 0.25
        out.append({"edge": e, "void_area_mm2": round(cells * 0.0625, 2), "max_recess_mm": round(max_recess, 3),
                    "void_z_max_mm": round(zmax_void, 2),
                    "void_t_min_mm": round(min(t_ranges), 2) if t_ranges else None,
                    "void_t_max_mm": round(max(t_ranges), 2) if t_ranges else None})
    return out


def underside_voids(bvh, step=0.5):
    P, _ = hex_grid(step, 0.3)
    cells = 0
    max_depth = 0.0
    for x, y in P:
        loc, _, _, _ = bvh.ray_cast(Vector((x, y, -1.0)), Vector((0, 0, 1)))
        if loc is None:
            continue
        if loc.z > 0.05:
            cells += 1
            max_depth = max(max_depth, loc.z)
    return {"void_area_mm2": round(cells * step * step, 2), "max_depth_mm": round(max_depth, 3)}


def rim_profile(bvh, zmax, inset=0.5, per_edge=64):
    edges = []
    allz = []
    for e in range(6):
        n = H.EDGE_NORMALS[e]
        tdir = np.array([-n[1], n[0]])
        half = H.CIRCUMRADIUS_MM / 2.0 - inset * 0.6
        zs = []
        for t in np.linspace(-half, half, per_edge):
            xy = n * (H.APOTHEM_MM - inset) + tdir * t
            loc, _, _, _ = bvh.ray_cast(Vector((xy[0], xy[1], zmax + 5.0)), Vector((0, 0, -1)))
            if loc is not None:
                zs.append(loc.z)
        zs = np.array(zs)
        allz.append(zs)
        edges.append({"edge": e, "min": float(zs.min()), "mean": float(zs.mean()), "max": float(zs.max())})
    a = np.concatenate(allz)
    return {"min": float(a.min()), "mean": float(a.mean()), "max": float(a.max()), "edges": edges}


# ----------------------------------------------------------------------------------------------
# shading channels

def vertex_normals(v, f):
    fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    vn = np.zeros_like(v)
    for k in range(3):
        for c in range(3):
            vn[:, c] += np.bincount(f[:, k], weights=fn[:, c], minlength=len(v))
    ln = np.linalg.norm(vn, axis=1)
    return vn / np.maximum(ln, 1e-30)[:, None]


def unique_edges(f):
    e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
    e.sort(axis=1)
    return np.unique(e, axis=0)


def convexity_signals(v, f, wall, iters=(6, 30)):
    """Signed offset of each vertex from Laplacian-smoothed versions of the surface, along the normal.
    Wall (hex side / underside) vertices are excluded so tile seams do not get highlight lines."""
    n = vertex_normals(v, f)
    e = unique_edges(f)
    keep = ~wall[e[:, 0]] & ~wall[e[:, 1]]
    e = e[keep]
    nv = len(v)
    deg = np.bincount(e[:, 0], minlength=nv) + np.bincount(e[:, 1], minlength=nv)
    ps = v.copy()
    out = []
    done = 0
    for target in iters:
        while done < target:
            acc = np.zeros_like(ps)
            for c in range(3):
                acc[:, c] = np.bincount(e[:, 0], weights=ps[e[:, 1], c], minlength=nv) + \
                    np.bincount(e[:, 1], weights=ps[e[:, 0], c], minlength=nv)
            has = deg > 0
            avg = ps.copy()
            avg[has] = acc[has] / deg[has, None]
            ps = 0.5 * ps + 0.5 * avg
            done += 1
        d = np.einsum("ij,ij->i", n, v - ps)
        d[wall] = 0.0
        out.append(d)
    return out


def fib_hemisphere(n):
    """Cosine-weighted hemisphere directions (z up), deterministic."""
    dirs = []
    golden = math.pi * (3.0 - math.sqrt(5.0))
    for i in range(n):
        u = (i + 0.5) / n
        r = math.sqrt(u)
        phi = i * golden
        dirs.append((r * math.cos(phi), r * math.sin(phi), math.sqrt(max(0.0, 1.0 - u))))
    return np.array(dirs)


RAY_BIAS_MM = 1.0


def ambient_occlusion(bvh, pts, nrm, skip, rays, dist, offset):
    hemi = fib_hemisphere(rays)
    ao = np.ones(len(pts))
    up = np.array([0.0, 0.0, 1.0])
    for i in range(len(pts)):
        if skip[i]:
            continue
        nz = nrm[i]
        a = up if abs(nz[2]) < 0.9 else np.array([1.0, 0.0, 0.0])
        tx = np.cross(a, nz)
        tx /= np.linalg.norm(tx)
        ty = np.cross(nz, tx)
        world = hemi[:, 0:1] * tx + hemi[:, 1:2] * ty + hemi[:, 2:3] * nz
        o = Vector(pts[i] + nz * offset)
        hits = 0
        for d in world:
            # Ray bias: ignore hits closer than RAY_BIAS_MM. Resin Hexton tiles are built from overlapping
            # bodies (yard floors, field beds as slabs a few tenths of a mm over the ground); a decimated
            # vertex under such a slab would otherwise see every ray blocked and bake black.
            dv = Vector(d)
            loc, _, _, _ = bvh.ray_cast(o + dv * RAY_BIAS_MM, dv, dist - RAY_BIAS_MM)
            if loc is not None:
                hits += 1
        ao[i] = 1.0 - hits / float(rays)
    return ao


def transfer_values(src_v, values, dst_v, dst_f):
    """Low-pass transfer: each destination vertex averages source values within a radius tied to
    its local edge length (Gaussian weights), so detail finer than the target mesh is not aliased."""
    kd = KDTree(len(src_v))
    for i, co in enumerate(src_v):
        kd.insert(co, i)
    kd.balance()
    e = unique_edges(dst_f)
    el = np.linalg.norm(dst_v[e[:, 0]] - dst_v[e[:, 1]], axis=1)
    nv = len(dst_v)
    s = np.bincount(e[:, 0], weights=el, minlength=nv) + np.bincount(e[:, 1], weights=el, minlength=nv)
    c = np.bincount(e[:, 0], minlength=nv) + np.bincount(e[:, 1], minlength=nv)
    radius = np.clip(0.5 * s / np.maximum(c, 1), 0.15, 1.2)
    out = np.zeros((nv, values.shape[1]))
    for i in range(nv):
        r = radius[i]
        found = kd.find_range(dst_v[i], r)
        if not found:
            co, idx, dist = kd.find(dst_v[i])
            out[i] = values[idx]
            continue
        idx = np.fromiter((x[1] for x in found), dtype=np.int64, count=len(found))
        dd = np.fromiter((x[2] for x in found), dtype=np.float64, count=len(found))
        w = np.exp(-2.0 * (dd / r) ** 2)
        out[i] = (values[idx] * w[:, None]).sum(0) / w.sum()
    return out


def steep_area(vx, fx):
    """Area of near-vertical faces (|nz| < 0.3) away from the hex sides and floor (cliffs, walls)."""
    fn, fa = H.face_normals(vx, fx)
    cen = vx[fx].mean(1)
    sc = H.hex_signed_distance(cen[:, :2])
    m = (np.abs(fn[:, 2]) < 0.3) & (sc < -0.3) & (cen[:, 2] > 0.3)
    return float(fa[m].sum())


def mark_sharp_edges(me, v, f, sharp_deg):
    fn, _ = H.face_normals(v, f)
    e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
    fid = np.tile(np.arange(len(f)), 3)
    e.sort(axis=1)
    key = e[:, 0] * len(v) + e[:, 1]
    order = np.argsort(key, kind="stable")
    key_s = key[order]
    fid_s = fid[order]
    uniq, start, counts = np.unique(key_s, return_index=True, return_counts=True)
    sharp_keys = []
    two = counts == 2
    a = fid_s[start[two]]
    b = fid_s[start[two] + 1]
    cosang = np.einsum("ij,ij->i", fn[a], fn[b])
    sharp_keys.append(uniq[two][cosang < math.cos(math.radians(sharp_deg))])
    sharp_keys.append(uniq[counts != 2])  # boundary / non-manifold edges
    sharp_keys = np.concatenate(sharp_keys)
    me_e = np.empty(len(me.edges) * 2, dtype=np.int32)
    me.edges.foreach_get("vertices", me_e)
    me_e = me_e.reshape(-1, 2).astype(np.int64)
    me_e.sort(axis=1)
    me_key = me_e[:, 0] * len(v) + me_e[:, 1]
    is_sharp = np.isin(me_key, sharp_keys)
    me.shade_smooth()
    attr = me.attributes.get("sharp_edge") or me.attributes.new("sharp_edge", "BOOLEAN", "EDGE")
    attr.data.foreach_set("value", is_sharp)
    # Hex side walls and the underside are planes: shade them flat so long wall triangles do not pick
    # up tilted normals from tiny rim slivers (shows as streaks across the wall).
    cen = v[f].mean(axis=1)
    sc = H.hex_signed_distance(cen[:, :2])
    flat = ((sc > -0.01) & (np.abs(fn[:, 2]) < 0.2)) | ((cen[:, 2] < 0.01) & (fn[:, 2] < -0.9))
    # mesh polygons are the same triangles as f (decimate output is triangulated)
    if len(me.polygons) == len(f):
        fa_ = me.attributes.get("sharp_face") or me.attributes.new("sharp_face", "BOOLEAN", "FACE")
        fa_.data.foreach_set("value", flat)
    me.update()
    return int(is_sharp.sum())


# ----------------------------------------------------------------------------------------------

def build(args):
    rec = {"code": args.code, "flags": [], "params": {k: getattr(args, k) for k in (
        "vis_tris", "vis_tris_tall", "tall_mm", "col_tris", "col_tris_complex", "complex_steep_mm2", "ao_rays", "ao_dist_mm", "sharp_deg",
        "fill_margin_mm", "band_mm")}}
    flags = rec["flags"]
    timings = {}
    t = time.time()

    raw, info = H.read_stl(args.stl)
    rec["source_tris"] = int(len(raw))
    tris, n_drop, n_bad = H.clean_triangles(raw)
    if n_drop:
        flags.append("corrupt_vertices_removed")
        log("dropped %d triangles touching %d corrupt vertex values" % (n_drop, n_bad))
    rec["corrupt"] = {"triangles_dropped": n_drop, "bad_vertex_values": n_bad}
    v, f, wst = H.weld(tris)
    if wst["lonely_vertex_tris_removed"]:
        flags.append("unwelded_vertex_triangles_removed")
        log("dropped %d triangles with unwelded (corrupt-copy) vertices, e.g. %s" % (
            wst["lonely_vertex_tris_removed"], wst["lonely_vertex_samples"][:4]))
    topo = H.edge_topology(f)
    rec["weld"] = dict(wst, verts=int(len(v)), tris=int(len(f)))
    rec["source_topology"] = topo
    lo, hi = v.min(0), v.max(0)
    rec["source_bbox_mm"] = {"min": [round(float(x), 4) for x in lo], "max": [round(float(x), 4) for x in hi]}
    log("loaded %s: %d tris -> %d welded verts, %d tris, topo %s, bbox %s..%s" % (
        os.path.basename(args.stl), len(raw), len(v), len(f), topo, np.round(lo, 3), np.round(hi, 3)))
    if abs(lo[2]) > 0.05:
        flags.append("underside_not_at_z0")
    timings["load"] = time.time() - t

    # ---- scene setup
    bpy.ops.wm.read_factory_settings(use_empty=True)
    t = time.time()
    src = M.object_from_numpy("src", v, f)
    fix = M.fill_holes_and_fix_normals(src)
    rec["repair"] = fix
    if fix["hole_faces_added"]:
        flags.append("holes_filled")
    if fix["boundary_edges_after"] or fix["nonmanifold_edges"]:
        flags.append("source_not_closed")
    v, f = M.mesh_to_numpy(src.data)
    vol = H.signed_volume(v, f)
    if vol < 0:
        import bmesh
        bm = bmesh.new()
        bm.from_mesh(src.data)
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
        bm.to_mesh(src.data)
        bm.free()
        v, f = M.mesh_to_numpy(src.data)
        vol = H.signed_volume(v, f)
        flags.append("normals_flipped")
    rec["source_volume_mm3"] = round(vol, 1)
    log("repair %s, volume %.1f mm3" % (fix, vol))

    # ---- connector survey on the source
    s = H.hex_signed_distance(v[:, :2])
    ei = H.hex_edge_index(v[:, :2])
    tabs = []
    for e in range(6):
        m = (ei == e) & (s > 0.01)
        if m.any():
            tabs.append({"edge": e, "verts": int(m.sum()), "protrusion_mm": round(float(s[m].max()), 3),
                         "z_mm": [round(float(v[m, 2].min()), 2), round(float(v[m, 2].max()), 2)]})
    rec["tabs"] = tabs
    wall = np.abs(s) < 0.02
    rec["source_wall_plane_dev_mm"] = round(float(np.abs(s[np.abs(s) < 0.2]).max()), 5) if (np.abs(s) < 0.2).any() else None
    if tabs:
        flags.append("tabs_trimmed")
    bvh_src = M.bvh_from_numpy(v, f)
    zmax_src = float(v[:, 2].max())

    # ground heights (top of lowest solid segment per column) to size the fillers safely
    P, Ps = hex_grid(0.5, 0.1)
    ground = np.full(len(P), np.nan)
    for i, (x, y) in enumerate(P):
        g = M.ground_height(M.column_hits(bvh_src, x, y, zmax_src + 5.0))
        if g is not None:
            ground[i] = g
    if np.isnan(ground).any():
        flags.append("columns_without_ground")
    margin = args.fill_margin_mm
    # Columns closer than 1.2 mm to a side plane are ignored: shallow lettering engraved into the side
    # walls (< 1 mm deep) would otherwise look like a low "ground" and stop the edge fill.
    deep = Ps < -1.2
    gi = int(np.nanargmin(np.where(deep, ground, np.inf)))
    h_core = float(ground[gi]) - margin
    bands = []
    eidx = H.hex_edge_index(P)
    for e in range(6):
        m = (eidx == e) & (Ps > -args.band_mm) & deep
        bands.append(float(np.nanmin(ground[m])) - margin)
    rec["fill_heights_mm"] = {"core": round(h_core, 3), "edge_bands": [round(b, 3) for b in bands],
                              "lowest_ground_at_mm": [round(float(P[gi, 0]), 2), round(float(P[gi, 1]), 2)]}
    log("ground min %.3f at %s; core fill %.3f, band fills %s" % (ground[gi], P[gi], h_core, np.round(bands, 3)))
    timings["survey"] = time.time() - t

    # ---- trim only (to measure notches / holes the trim leaves), then fill + trim
    t = time.time()
    top = zmax_src + 2.0
    keep_mm = args.overhang_from_mm if args.overhang_from_mm > 0.0 else None
    if args.overhang_from_mm > 0.0:
        # Trim to the hex only below the overhang height, so the ground still meets the neighbours on the
        # hex edge; above it keep everything (a wider prism), so an overhanging building is not sliced flat.
        zo = args.overhang_from_mm
        prism = M.hex_prism("hexprism", H.CIRCUMRADIUS_MM, 0.0, zo + 0.01)
        upper = M.hex_prism("hexprism_upper", H.CIRCUMRADIUS_MM * 2.0, zo, top)
        M.apply_boolean(prism, upper, "UNION")
        bpy.data.objects.remove(upper)
        flags.append("overhang_kept")
        rec["overhang_from_mm"] = zo
    else:
        prism = M.hex_prism("hexprism", H.CIRCUMRADIUS_MM, 0.0, top)
    trim_only = src.copy()
    trim_only.data = src.data.copy()
    bpy.context.scene.collection.objects.link(trim_only)
    M.apply_boolean(trim_only, prism, "INTERSECT")
    v0, f0 = M.mesh_to_numpy(trim_only.data)
    bvh0 = M.bvh_from_numpy(v0, f0)
    rec["notches_before_fill"] = {"sides": side_voids(bvh0, zmax_src), "underside": underside_voids(bvh0)}
    bpy.data.objects.remove(trim_only)

    fill_coll = bpy.data.collections.new("fillers")
    bpy.context.scene.collection.children.link(fill_coll)
    big = H.CIRCUMRADIUS_MM + 1.0
    if h_core > 0.05:
        core = M.hex_prism("fill_core", big, -0.5, h_core)
        bpy.context.scene.collection.objects.unlink(core)
        fill_coll.objects.link(core)
    for e in range(6):
        hb = bands[e]
        if hb <= max(h_core, 0.05) + 0.01:
            continue
        n = H.EDGE_NORMALS[e]
        tdir = np.array([-n[1], n[0]])
        half = H.CIRCUMRADIUS_MM / 2.0 + 1.5
        outer = n * (H.APOTHEM_MM + 1.0)
        inner = n * (H.APOTHEM_MM - args.band_mm)
        poly = [inner - tdir * (half - 2.5), outer - tdir * (half + 1.0), outer + tdir * (half + 1.0), inner + tdir * (half - 2.5)]
        ob = M.convex_prism("fill_band%d" % e, [(p[0], p[1]) for p in poly], -0.5, hb)
        bpy.context.scene.collection.objects.unlink(ob)
        fill_coll.objects.link(ob)
    if len(fill_coll.objects):
        M.apply_boolean(src, fill_coll, "UNION")
    M.apply_boolean(src, prism, "INTERSECT")
    bpy.data.objects.remove(prism)
    for ob in list(fill_coll.objects):
        bpy.data.objects.remove(ob)
    vt, ft = M.mesh_to_numpy(src.data)
    # snap tiny numerical drift onto the exact hexagon / floor
    M.snap_to_hex_scaled(vt, 1e-3, H.APOTHEM_MM, keep_mm)
    vt[vt[:, 2] < 1e-3, 2] = 0.0
    M.set_mesh_verts(src.data, vt)
    topo_t = H.edge_topology(ft)
    rec["trimmed"] = {"verts": int(len(vt)), "tris": int(len(ft)), "topology": topo_t,
                      "volume_mm3": round(H.signed_volume(vt, ft), 1)}
    if topo_t["boundary_edges"] or topo_t["nonmanifold_edges"]:
        flags.append("trimmed_mesh_not_closed")
    bvh_t = M.bvh_from_numpy(vt, ft)
    zmax = float(vt[:, 2].max())
    sides_after = side_voids(bvh_t, zmax)
    under_after = underside_voids(bvh_t)
    rec["notches_after_fill"] = {"sides": sides_after, "underside": under_after}
    if any(sv["void_area_mm2"] > 0 for sv in sides_after):
        flags.append("side_voids_remaining")
    if under_after["void_area_mm2"] > 0:
        flags.append("underside_voids_remaining")
    log("trimmed: %d tris, topo %s; residual side voids %s mm2, underside %s mm2" % (
        len(ft), topo_t, [sv["void_area_mm2"] for sv in sides_after], under_after["void_area_mm2"]))

    rim = rim_profile(bvh_t, zmax)
    rec["rim_height_mm"] = {k: round(rim[k], 3) for k in ("min", "mean", "max")}
    rec["rim_height_mm"]["edges"] = [{k: (round(x[k], 3) if k != "edge" else x[k]) for k in x} for x in rim["edges"]]
    rec["rim_height"] = {k: round(rim[k] * SCALE, 5) for k in ("min", "mean", "max")}
    rec["height_max_mm"] = round(zmax, 3)  # full-resolution trimmed sculpt
    timings["trim"] = time.time() - t

    # ---- shading signals on the full-resolution trimmed sculpt
    t = time.time()
    s_t = H.hex_signed_distance(vt[:, :2])
    wall_t = (s_t > -0.02) | (vt[:, 2] < 0.02)
    d_fine, d_coarse = convexity_signals(vt, ft, wall_t)
    el = np.linalg.norm(vt[ft[:, 0]] - vt[ft[:, 1]], axis=1)
    R1, R2 = 0.04, 0.20  # mm; fixed across tiles so shading is consistent between tiles
    conv = 0.6 * np.tanh(d_fine / R1) + 0.4 * np.tanh(d_coarse / R2)
    cav = 1.0 - 0.45 * np.clip(-np.tanh(d_fine / R1), 0.0, 1.0) - 0.25 * np.clip(-np.tanh(d_coarse / R2), 0.0, 1.0)
    rec["shading_stats"] = {
        "src_edge_len_mm_median": round(float(np.median(el)), 4),
        "d_fine_mm_p01_p50_p99": [round(float(x), 4) for x in np.percentile(d_fine[~wall_t], [1, 50, 99])],
        "d_coarse_mm_p01_p50_p99": [round(float(x), 4) for x in np.percentile(d_coarse[~wall_t], [1, 50, 99])],
    }
    log("shading signals: %s" % rec["shading_stats"])
    timings["signals"] = time.time() - t

    # ---- visual mesh
    t = time.time()
    vis_target = args.vis_tris_tall if zmax > args.tall_mm else args.vis_tris
    vis = src.copy()
    vis.data = src.data.copy()
    bpy.context.scene.collection.objects.link(vis)
    M.decimate(vis, vis_target)
    vv, fv = M.mesh_to_numpy(vis.data)
    moved = M.snap_to_hex_scaled(vv, 0.02, H.APOTHEM_MM, keep_mm)
    vv[vv[:, 2] < 0.02, 2] = 0.0
    M.set_mesh_verts(vis.data, vv)
    M.cleanup_degenerate(vis, 1e-4)
    vv, fv = M.mesh_to_numpy(vis.data)
    rec["vis_target"] = vis_target
    rec["vis_tris"] = int(len(fv))
    log("vis decimated to %d tris (target %d), %d boundary verts snapped" % (len(fv), vis_target, moved))
    timings["vis_decimate"] = time.time() - t

    t = time.time()
    nv = vertex_normals(vv, fv)
    s_v = H.hex_signed_distance(vv[:, :2])
    skip = (s_v > -0.02) & (np.abs(nv[:, 2]) < 0.5) | (nv[:, 2] < -0.5)
    ao = ambient_occlusion(bvh_t, vv, nv, skip, args.ao_rays, args.ao_dist_mm, 0.2)
    timings["ao"] = time.time() - t
    t = time.time()
    tv = transfer_values(vt, np.stack([conv, cav], axis=1), vv, fv)
    timings["transfer"] = time.time() - t
    R = np.clip(ao * tv[:, 1], 0.0, 1.0)
    G = np.clip(0.5 + 0.5 * tv[:, 0], 0.0, 1.0)
    col = np.stack([R, G, np.ones_like(R), np.ones_like(R)], axis=1).astype(np.float32)
    me = vis.data
    ca = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
    ca.data.foreach_set("color", col.ravel())
    me.color_attributes.active_color = ca
    me.color_attributes.render_color_index = me.color_attributes.find("Col")
    rec["color_stats"] = {"R_p05_p50_p95": [round(float(x), 3) for x in np.percentile(R, [5, 50, 95])],
                          "G_p05_p50_p95": [round(float(x), 3) for x in np.percentile(G, [5, 50, 95])]}
    n_sharp = mark_sharp_edges(me, vv, fv, args.sharp_deg)
    rec["vis_sharp_edges"] = n_sharp
    log("colours %s, %d sharp edges" % (rec["color_stats"], n_sharp))

    # ---- collision mesh (decimated from full resolution)
    t = time.time()
    colo = src.copy()
    colo.data = src.data.copy()
    bpy.context.scene.collection.objects.link(colo)
    steep_src = steep_area(vt, ft)
    col_target = args.col_tris_complex if (steep_src > args.complex_steep_mm2 or zmax > args.tall_mm) else args.col_tris
    rec["col_target"] = col_target
    M.decimate(colo, col_target)
    vc, fc = M.mesh_to_numpy(colo.data)
    M.snap_to_hex_scaled(vc, 0.05, H.APOTHEM_MM, keep_mm)
    vc[vc[:, 2] < 0.05, 2] = 0.0
    M.set_mesh_verts(colo.data, vc)
    M.cleanup_degenerate(colo, 1e-4)
    vc, fc = M.mesh_to_numpy(colo.data)
    colo.data.shade_flat()
    rec["col_tris"] = int(len(fc))
    rec["col_topology"] = H.edge_topology(fc)
    timings["col_decimate"] = time.time() - t
    log("col decimated to %d tris, topo %s" % (len(fc), rec["col_topology"]))

    # collision fit: height of top surface (first hit from above) col vs vis vs full-res
    bvh_v = M.bvh_from_numpy(vv, fv)
    bvh_c = M.bvh_from_numpy(vc, fc)
    Pg, _ = hex_grid(1.0, 0.6)
    dz_col, dz_vis = [], []
    for x, y in Pg:
        o = Vector((x, y, zmax + 5.0))
        a = bvh_t.ray_cast(o, Vector((0, 0, -1)))[0]
        b = bvh_v.ray_cast(o, Vector((0, 0, -1)))[0]
        c = bvh_c.ray_cast(o, Vector((0, 0, -1)))[0]
        if a is not None and c is not None:
            dz_col.append(c.z - a.z)
        if a is not None and b is not None:
            dz_vis.append(b.z - a.z)
    dz_col = np.array(dz_col)
    dz_vis = np.array(dz_vis)

    def fitstats(dz):
        return {"mean_abs_mm": round(float(np.abs(dz).mean()), 4), "p95_abs_mm": round(float(np.percentile(np.abs(dz), 95)), 4),
                "max_float_mm": round(float(dz.max()), 4), "max_sink_mm": round(float(-dz.min()), 4)}
    rec["col_fit_vs_source"] = fitstats(dz_col)
    rec["vis_fit_vs_source"] = fitstats(dz_vis)

    rec["steep_area_mm2"] = {"source": round(steep_src, 1), "vis": round(steep_area(vv, fv), 1),
                             "col": round(steep_area(vc, fc), 1)}
    log("fit col %s vis %s steep %s" % (rec["col_fit_vs_source"], rec["vis_fit_vs_source"], rec["steep_area_mm2"]))

    # ---- to canonical units, name, export
    t = time.time()
    for ob, name in ((vis, args.code + "_vis"), (colo, args.code + "_col")):
        vx, _ = M.mesh_to_numpy(ob.data)
        vx *= SCALE
        M.snap_to_hex_scaled(vx, 1e-6, H.APOTHEM_MM * SCALE, keep_mm * SCALE if keep_mm is not None else None)
        vx[vx[:, 2] < 1e-6, 2] = 0.0
        M.set_mesh_verts(ob.data, vx)
        if ob is vis:
            rec["height_max"] = round(float(vx[:, 2].astype(np.float32).max()), 6)  # of the exported visual mesh
        ob.name = name
        ob.data.name = name
    for ob in list(bpy.context.scene.objects):
        ob.select_set(ob in (vis, colo))
    bpy.context.view_layer.objects.active = vis
    export = M.require_op("export_scene.gltf")
    os.makedirs(args.tmp_dir, exist_ok=True)
    tmp = os.path.join(args.tmp_dir, args.code + ".glb")
    if os.path.exists(tmp):
        os.remove(tmp)
    res = export(filepath=tmp, export_format="GLB", use_selection=True, export_yup=True, export_apply=False,
                 export_normals=True, export_texcoords=False, export_tangents=False, export_materials="NONE",
                 export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_attributes=False,
                 export_extras=False, export_animations=False, export_skins=False, export_morph=False,
                 export_cameras=False, export_lights=False)
    if "FINISHED" not in res or not os.path.exists(tmp):
        raise H.PipelineError("glTF export failed: %s" % (res,))
    os.makedirs(os.path.dirname(os.path.abspath(args.out_glb)), exist_ok=True)
    os.replace(tmp, args.out_glb)
    timings["export"] = time.time() - t
    rec["glb_bytes"] = os.path.getsize(args.out_glb)
    rec["timings_s"] = {k: round(x, 2) for k, x in timings.items()}
    rec["blender"] = bpy.app.version_string
    log("exported %s (%d bytes)" % (args.out_glb, rec["glb_bytes"]))
    return rec


def main():
    args = parse_args()
    try:
        rec = build(args)
        rec["status"] = "ok"
    except Exception:
        traceback.print_exc()
        rec = {"code": args.code, "status": "failed", "error": traceback.format_exc()}
    rec["elapsed_s"] = round(time.time() - LOG_T0, 2)
    os.makedirs(os.path.dirname(os.path.abspath(args.record)), exist_ok=True)
    tmp = args.record + ".tmp"
    with open(tmp, "w") as fh:
        json.dump(rec, fh, indent=1)
    os.replace(tmp, args.record)
    log("status %s" % rec["status"])
    sys.stdout.flush()
    os._exit(0 if rec["status"] == "ok" else 3)


main()
