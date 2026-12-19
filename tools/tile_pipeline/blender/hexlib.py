"""Shared geometry helpers for the Hexton tile pipeline (runs inside Blender's Python).

Only numpy, mathutils, bmesh and bpy are used (all bundled with Blender).
Source units are millimetres, Z up, tile centred on the origin, underside at z = 0.
"""
import math
import os
import struct

import numpy as np

# Hexagon definition (source space, mm). Flat-top hexagon, corners on +-X.
CIRCUMRADIUS_MM = 32.5
APOTHEM_MM = CIRCUMRADIUS_MM * math.sqrt(3.0) / 2.0  # 28.1458...
# Outward edge normals for a hexagon with corners at 0, 60, 120 ... degrees.
EDGE_ANGLES_DEG = (30.0, 90.0, 150.0, 210.0, 270.0, 330.0)
EDGE_NORMALS = np.array([[math.cos(math.radians(a)), math.sin(math.radians(a))] for a in EDGE_ANGLES_DEG])
CORNERS_MM = np.array([[CIRCUMRADIUS_MM * math.cos(math.radians(60.0 * i)),
                        CIRCUMRADIUS_MM * math.sin(math.radians(60.0 * i))] for i in range(6)])

MAX_ABS_COORD_MM = 1000.0  # anything beyond 1 m is corrupt for a 65 mm tile


class PipelineError(RuntimeError):
    pass


def read_stl(path):
    """Read a binary (or ASCII) STL. Returns (tri_verts float64 [N,3,3], header_info dict)."""
    size = os.path.getsize(path)
    with open(path, "rb") as fh:
        head = fh.read(84)
        if len(head) < 84:
            raise PipelineError("STL too short: %s" % path)
        count = struct.unpack("<I", head[80:84])[0]
        if 84 + 50 * count == size:
            dt = np.dtype([("n", "<f4", 3), ("v", "<f4", (3, 3)), ("attr", "<u2")])
            data = np.fromfile(fh, dtype=dt, count=count)
            return data["v"].astype(np.float64), {"format": "binary", "declared_tris": int(count)}
    # ASCII fallback
    with open(path, "r", errors="replace") as fh:
        txt = fh.read()
    if not txt.lstrip().lower().startswith("solid"):
        raise PipelineError("Unrecognised STL (size does not match binary count, not ASCII): %s" % path)
    vals = []
    for line in txt.splitlines():
        line = line.strip()
        if line.startswith("vertex"):
            parts = line.split()
            vals.append([float(parts[1]), float(parts[2]), float(parts[3])])
    arr = np.array(vals, dtype=np.float64)
    if len(arr) % 3:
        raise PipelineError("ASCII STL vertex count not a multiple of 3: %s" % path)
    return arr.reshape(-1, 3, 3), {"format": "ascii", "declared_tris": len(arr) // 3}


def clean_triangles(tris):
    """Drop triangles with non-finite or absurd coordinates. Returns (tris, n_dropped, n_bad_values)."""
    finite = np.isfinite(tris).all(axis=(1, 2))
    with np.errstate(invalid="ignore"):
        sane = (np.abs(np.where(np.isfinite(tris), tris, 0.0)) < MAX_ABS_COORD_MM).all(axis=(1, 2))
    keep = finite & sane
    flat = tris.reshape(-1, 3)
    with np.errstate(invalid="ignore"):
        bad_vals = int((~np.isfinite(flat).all(axis=1) | (np.abs(np.nan_to_num(flat, nan=1e30, posinf=1e30, neginf=1e30)) >= MAX_ABS_COORD_MM).any(axis=1)).sum())
    return tris[keep], int((~keep).sum()), bad_vals


def weld(tris):
    """Weld bit-identical vertices; drop degenerate and duplicate triangles.
    Returns (verts [V,3] float64, faces [F,3] int64, stats dict)."""
    flat = tris.reshape(-1, 3).astype(np.float32)  # STL data is float32: exact match welding
    uniq, inv = np.unique(flat, axis=0, return_inverse=True)
    faces = inv.reshape(-1, 3).astype(np.int64)
    n0 = len(faces)
    nondegen = (faces[:, 0] != faces[:, 1]) & (faces[:, 1] != faces[:, 2]) & (faces[:, 0] != faces[:, 2])
    faces = faces[nondegen]
    # duplicate faces (same vertex set)
    key = np.sort(faces, axis=1)
    _, first = np.unique(key, axis=0, return_index=True)
    first.sort()
    n_dup = len(faces) - len(first)
    faces = faces[first]
    # zero area
    v = uniq.astype(np.float64)
    cr = np.cross(v[faces[:, 1]] - v[faces[:, 0]], v[faces[:, 2]] - v[faces[:, 0]])
    area2 = np.linalg.norm(cr, axis=1)
    nz = area2 > 1e-12
    faces = faces[nz]
    # Corrupted stored vertex copies: every STL triangle stores its own copy of each corner, so a copy
    # whose coordinates were damaged (but stayed in a plausible range) welds with nothing and is used
    # by a single triangle. In a closed mesh every real vertex is used by >= 3 triangles.
    refs = np.bincount(faces.ravel(), minlength=len(v))
    lonely = refs < 3
    bad_tri = lonely[faces].any(axis=1)
    n_lonely_tris = int(bad_tri.sum())
    lonely_samples = v[np.unique(faces[bad_tri][lonely[faces[bad_tri]]])][:20].round(3).tolist() if n_lonely_tris else []
    faces = faces[~bad_tri]
    # drop unreferenced verts
    used = np.zeros(len(v), bool)
    used[faces.ravel()] = True
    remap = np.cumsum(used) - 1
    v = v[used]
    faces = remap[faces]
    stats = {"degenerate_removed": int((~nondegen).sum()), "duplicate_faces_removed": int(n_dup),
             "zero_area_removed": int((~nz).sum()),
             "lonely_vertex_tris_removed": n_lonely_tris, "lonely_vertex_samples": lonely_samples}
    return v, faces, stats


def edge_topology(faces):
    """Return counts of boundary edges and non-manifold edges."""
    e = np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]])
    e.sort(axis=1)
    _, cnt = np.unique(e, axis=0, return_counts=True)
    return {"edges": int(len(cnt)), "boundary_edges": int((cnt == 1).sum()), "nonmanifold_edges": int((cnt > 2).sum())}


def hex_signed_distance(xy):
    """Signed distance-like value (max over edge planes) from the hexagon boundary, mm. >0 outside."""
    return (xy @ EDGE_NORMALS.T).max(axis=1) - APOTHEM_MM


def hex_edge_index(xy):
    return np.argmax(xy @ EDGE_NORMALS.T, axis=1)


def face_normals(v, f):
    n = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    a = np.linalg.norm(n, axis=1)
    return n / np.maximum(a, 1e-30)[:, None], a * 0.5


def signed_volume(v, f):
    return float(np.einsum("ij,ij->i", v[f[:, 0]], np.cross(v[f[:, 1]], v[f[:, 2]])).sum() / 6.0)
