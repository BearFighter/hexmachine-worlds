"""Blender-side mesh helpers: numpy <-> Mesh conversion, booleans, decimation, BVH queries."""
import math

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

import hexlib as H


def require_op(path):
    """Fail loudly if an operator is missing in this Blender build (e.g. 'export_scene.gltf')."""
    mod, name = path.split(".")
    ops_mod = getattr(bpy.ops, mod)
    if name not in dir(ops_mod):
        raise H.PipelineError("Blender operator bpy.ops.%s is missing in Blender %s" % (path, bpy.app.version_string))
    return getattr(ops_mod, name)


def mesh_from_numpy(name, v, f):
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(v))
    me.vertices.foreach_set("co", np.ascontiguousarray(v, dtype=np.float32).ravel())
    me.loops.add(f.size)
    me.loops.foreach_set("vertex_index", np.ascontiguousarray(f, dtype=np.int32).ravel())
    me.polygons.add(len(f))
    me.polygons.foreach_set("loop_start", np.arange(0, f.size, 3, dtype=np.int32))
    me.update(calc_edges=True)
    if me.validate(verbose=False):
        pass  # validate() returns True if it had to fix something; caller re-reads data anyway
    return me


def object_from_numpy(name, v, f, collection=None):
    me = mesh_from_numpy(name, v, f)
    ob = bpy.data.objects.new(name, me)
    (collection or bpy.context.scene.collection).objects.link(ob)
    return ob


def mesh_to_numpy(me):
    """Return (verts float64 [V,3], tris int64 [T,3]) of a mesh (triangulating n-gons)."""
    v = np.empty(len(me.vertices) * 3, dtype=np.float32)
    me.vertices.foreach_get("co", v)
    me.calc_loop_triangles()
    t = np.empty(len(me.loop_triangles) * 3, dtype=np.int32)
    me.loop_triangles.foreach_get("vertices", t)
    return v.reshape(-1, 3).astype(np.float64), t.reshape(-1, 3).astype(np.int64)


def set_mesh_verts(me, v):
    me.vertices.foreach_set("co", np.ascontiguousarray(v, dtype=np.float32).ravel())
    me.update()


def fill_holes_and_fix_normals(ob):
    """Fill open boundaries (left by dropping corrupt triangles), triangulate, make normals consistent."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    boundary = [e for e in bm.edges if e.is_boundary]
    n_boundary = len(boundary)
    filled = 0
    if boundary:
        res = bmesh.ops.holes_fill(bm, edges=boundary, sides=0)
        filled = len(res["faces"])
        if res["faces"]:
            bmesh.ops.triangulate(bm, faces=res["faces"])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    remaining = sum(1 for e in bm.edges if e.is_boundary)
    nonmanifold = sum(1 for e in bm.edges if not e.is_manifold and not e.is_boundary)
    bm.to_mesh(ob.data)
    bm.free()
    ob.data.update()
    return {"boundary_edges_before": n_boundary, "hole_faces_added": filled,
            "boundary_edges_after": remaining, "nonmanifold_edges": nonmanifold}


def hex_prism(name, circumradius, z0, z1):
    """Regular flat-top hexagonal prism (corners on +-X) as an object."""
    ang = [math.radians(60.0 * i) for i in range(6)]
    v = [(circumradius * math.cos(a), circumradius * math.sin(a), z0) for a in ang] + \
        [(circumradius * math.cos(a), circumradius * math.sin(a), z1) for a in ang]
    f = [(5, 4, 3, 2, 1, 0), (6, 7, 8, 9, 10, 11)] + [(i, (i + 1) % 6, 6 + (i + 1) % 6, 6 + i) for i in range(6)]
    me = bpy.data.meshes.new(name)
    me.from_pydata(v, [], f)
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def convex_prism(name, poly_xy, z0, z1):
    """Prism over a convex CCW polygon."""
    n = len(poly_xy)
    v = [(x, y, z0) for x, y in poly_xy] + [(x, y, z1) for x, y in poly_xy]
    f = [tuple(range(n - 1, -1, -1)), tuple(range(n, 2 * n))] + \
        [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    me = bpy.data.meshes.new(name)
    me.from_pydata(v, [], f)
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def apply_boolean(ob, operand, operation, solver="MANIFOLD"):
    """Apply a boolean modifier; operand may be an object or a collection."""
    mod = ob.modifiers.new("bool", "BOOLEAN")
    if solver not in [i.identifier for i in mod.bl_rna.properties["solver"].enum_items]:
        raise H.PipelineError("Boolean solver %s not available" % solver)
    mod.operation = operation
    mod.solver = solver
    if isinstance(operand, bpy.types.Collection):
        mod.operand_type = "COLLECTION"
        mod.collection = operand
    else:
        mod.object = operand
    apply_modifier(ob, mod)


def apply_modifier(ob, mod):
    dg = bpy.context.evaluated_depsgraph_get()
    ev = ob.evaluated_get(dg)
    me_new = bpy.data.meshes.new_from_object(ev, preserve_all_data_layers=True, depsgraph=dg)
    old = ob.data
    ob.modifiers.remove(mod)
    ob.data = me_new
    bpy.data.meshes.remove(old)


def decimate(ob, target_tris):
    me = ob.data
    me.calc_loop_triangles()
    n = len(me.loop_triangles)
    if n <= target_tris:
        return n
    mod = ob.modifiers.new("dec", "DECIMATE")
    mod.decimate_type = "COLLAPSE"
    mod.ratio = float(target_tris) / float(n)
    mod.use_collapse_triangulate = True
    apply_modifier(ob, mod)
    ob.data.calc_loop_triangles()
    return len(ob.data.loop_triangles)


def strip_walls_and_floor(ob, apothem, wall_tol, floor_tol):
    """Delete the hex side-wall faces and the floor, leaving the open terrain surface whose single
    boundary loop is the rim. Returns the number of boundary loops (1 expected)."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bm.normal_update()
    kill = []
    for fc in bm.faces:
        c = fc.calc_center_median()
        n = fc.normal
        d = max(c.x * en[0] + c.y * en[1] for en in H.EDGE_NORMALS) - apothem
        if (d > -wall_tol and abs(n.z) < 0.05) or (c.z < floor_tol and n.z < -0.99):
            kill.append(fc)
    bmesh.ops.delete(bm, geom=kill, context="FACES")
    loose = [vx for vx in bm.verts if not vx.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context="VERTS")
    loops = _boundary_loops(bm)
    bm.to_mesh(ob.data)
    bm.free()
    ob.data.update()
    return len(loops)


def _boundary_loops(bm):
    bedges = [e for e in bm.edges if e.is_boundary]
    nxt = {}
    for e in bedges:
        a, b = e.verts
        nxt.setdefault(a.index, []).append(b.index)
        nxt.setdefault(b.index, []).append(a.index)
    seen = set()
    loops = []
    for start in nxt:
        if start in seen:
            continue
        loop = [start]
        seen.add(start)
        prev, cur = None, start
        while True:
            cands = [x for x in nxt[cur] if x != prev and (x not in seen or (x == start and len(loop) > 2))]
            if not cands:
                break
            x = cands[0]
            if x == start:
                break
            loop.append(x)
            seen.add(x)
            prev, cur = cur, x
        loops.append(loop)
    return loops


def rebuild_walls(ob, apothem):
    """Close an open terrain surface (single rim loop) with exact hex side walls and a flat floor.
    Every rim vertex is projected onto its nearest hex side plane; the rim vertex nearest each hex
    corner is moved onto the corner. Returns stats dict."""
    circ = apothem * 2.0 / math.sqrt(3.0)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bm.verts.ensure_lookup_table()
    loops = _boundary_loops(bm)
    if len(loops) != 1:
        bm.free()
        raise H.PipelineError("expected one rim loop, found %d" % len(loops))
    loop = loops[0]
    P = np.array([bm.verts[i].co[:] for i in loop])
    D = P[:, :2] @ H.EDGE_NORMALS.T - apothem
    max_off = float(np.abs(D.max(axis=1)).max())
    # corners
    corners = np.array([[circ * math.cos(math.radians(60 * k)), circ * math.sin(math.radians(60 * k))] for k in range(6)])
    corner_idx = []
    corner_move = 0.0
    for k in range(6):
        dd = np.linalg.norm(P[:, :2] - corners[k], axis=1)
        j = int(np.argmin(dd))
        corner_move = max(corner_move, float(dd[j]))
        corner_idx.append(j)
    if len(set(corner_idx)) != 6:
        bm.free()
        raise H.PipelineError("rim loop does not reach all six corners distinctly")
    # order corners along the loop and check they appear as 0..5 cyclically (either direction)
    pos = [corner_idx[k] for k in range(6)]
    order = sorted(range(6), key=lambda k: pos[k])
    rot = order[order.index(0):] + order[:order.index(0)]
    if rot not in ([0, 1, 2, 3, 4, 5], [0, 5, 4, 3, 2, 1]):
        bm.free()
        raise H.PipelineError("rim loop visits hex corners out of order: %s" % rot)
    n = len(loop)
    paths = []
    for k in range(6):
        a, b = pos[k], pos[(k + 1) % 6]
        # rim path from corner k to corner k+1 along the loop, in whichever direction avoids other corners
        fwd = [(a + i) % n for i in range((b - a) % n + 1)]
        bwd = [(a - i) % n for i in range((a - b) % n + 1)]
        others = set(pos) - {a, b}
        paths.append(fwd if not (set(fwd) & others) else bwd)
    for k in range(6):
        en = H.EDGE_NORMALS[k]  # side between corner k and k+1 has outward normal at 60k+30 deg
        for j in paths[k][1:-1]:
            vx = bm.verts[loop[j]]
            d = vx.co.x * en[0] + vx.co.y * en[1] - apothem
            vx.co.x -= d * en[0]
            vx.co.y -= d * en[1]
        vx = bm.verts[loop[paths[k][0]]]
        vx.co.x, vx.co.y = corners[k]
    bottom = [bm.verts.new((corners[k][0], corners[k][1], 0.0)) for k in range(6)]
    walls = 0
    for k in range(6):
        rim = [bm.verts[loop[i]] for i in paths[k]]
        face_verts = [bottom[k], bottom[(k + 1) % 6]] + rim[::-1]
        try:
            bm.faces.new(face_verts)
            walls += 1
        except ValueError:
            bm.free()
            raise H.PipelineError("could not create wall face for side %d" % k)
    bm.faces.new(bottom[::-1])
    newf = [fc for fc in bm.faces if len(fc.verts) > 3]
    bmesh.ops.triangulate(bm, faces=newf, quad_method="BEAUTY", ngon_method="BEAUTY")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bad = sum(1 for e in bm.edges if not e.is_manifold)
    bm.to_mesh(ob.data)
    bm.free()
    ob.data.update()
    return {"rim_verts": n, "rim_max_plane_offset_before": round(max_off, 5),
            "corner_snap_max": round(corner_move, 5), "nonmanifold_edges": bad}


def cleanup_degenerate(ob, dist):
    """Collapse zero-length edges / zero-area faces (e.g. rim slivers created by snapping)."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.dissolve_degenerate(bm, dist=dist, edges=bm.edges[:])
    ngons = [fc for fc in bm.faces if len(fc.verts) > 3]
    if ngons:
        bmesh.ops.triangulate(bm, faces=ngons)
    loose = [vx for vx in bm.verts if not vx.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context="VERTS")
    bm.to_mesh(ob.data)
    bm.free()
    ob.data.update()


def bvh_from_numpy(v, f):
    return BVHTree.FromPolygons(v.tolist(), f.tolist(), all_triangles=True)


def column_hits(bvh, x, y, ztop, max_hits=64):
    """All hits of a downward ray at (x, y): list of (z, normal_z), top first."""
    hits = []
    origin = Vector((x, y, ztop))
    down = Vector((0.0, 0.0, -1.0))
    for _ in range(max_hits):
        loc, nrm, idx, dist = bvh.ray_cast(origin, down)
        if loc is None:
            break
        hits.append((loc.z, nrm.z))
        origin = Vector((x, y, loc.z - 1e-4))
    return hits


def ground_height(hits):
    """Top of the lowest solid segment along a column (ignores overhangs, slots and holes)."""
    ground = None
    for z, nz in hits:  # top -> bottom; entering solid when the face points up
        if nz > 0.0:
            ground = z
    return ground


def snap_to_hex_scaled(v, tol, apothem, keep_above=None):
    """Vertices within tol of one side plane are projected onto it; vertices within tol of two
    adjacent planes are moved onto the corner line. Returns number of vertices moved.
    Vertices outside the hex are projected too, unless keep_above is set: then those more than tol
    outside and at or above that height are left where they are (a sculpt overhanging its hex)."""
    circ = apothem * 2.0 / math.sqrt(3.0)
    D = v[:, :2] @ H.EDGE_NORMALS.T - apothem  # [V, 6]
    near = D > -tol
    if keep_above is not None:
        near &= ~((D.max(axis=1) > tol) & (v[:, 2] >= keep_above))[:, None]
    cnt = near.sum(axis=1)
    order = np.argsort(-D, axis=1)
    i0 = order[:, 0]
    i1 = order[:, 1]
    one = cnt == 1
    if one.any():
        d = D[one, i0[one]]
        nrm = H.EDGE_NORMALS[i0[one]]
        v[one, 0] -= d * nrm[:, 0]
        v[one, 1] -= d * nrm[:, 1]
    two = cnt >= 2
    if two.any():
        a, b = i0[two], i1[two]
        adjacent = ((a - b) % 6 == 1) | ((b - a) % 6 == 1)
        k = np.where((b - a) % 6 == 1, b, a)  # corner between edge i and i+1 is corner i+1
        corners = np.stack([circ * np.cos(np.radians(60.0 * k)), circ * np.sin(np.radians(60.0 * k))], axis=1)
        idx = np.nonzero(two)[0]
        adj_idx = idx[adjacent]
        v[adj_idx, 0] = corners[adjacent, 0]
        v[adj_idx, 1] = corners[adjacent, 1]
        non = idx[~adjacent]
        if len(non):
            d = D[non, i0[non]]
            nrm = H.EDGE_NORMALS[i0[non]]
            v[non, 0] -= d * nrm[:, 0]
            v[non, 1] -= d * nrm[:, 1]
    return int(one.sum() + two.sum())
