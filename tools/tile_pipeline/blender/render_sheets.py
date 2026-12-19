"""Review renders for built tiles (Workbench, background mode).

Contact sheet:
  blender -b --factory-startup --python render_sheets.py -- sheet --glb-dir DIR --out PNG
          [--codes AP01,AP02 ...] [--cols 9] [--cell 360] [--title TEXT]
Source vs output comparison:
  blender -b --factory-startup --python render_sheets.py -- compare --out PNG
          --pair AP01=path/to/plains_AP01_FDM.stl=path/to/AP01.glb [--pair ...] [--cell 640]

Each cell is rendered separately with an identical camera and composed with numpy; labels are
rendered Blender text objects. Vertex colours are previewed as a neutral tint * R (occlusion)
modulated by G (convexity), so both channels are visible.
"""
import argparse
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import hexlib as H  # noqa: E402
import meshops as M  # noqa: E402

TINT = np.array([0.80, 0.74, 0.62])


def parse():
    argv = sys.argv[sys.argv.index("--") + 1:]
    p = argparse.ArgumentParser()
    sub = p.add_subparsers(dest="mode", required=True)
    a = sub.add_parser("sheet")
    a.add_argument("--glb-dir", required=True)
    a.add_argument("--out", required=True)
    a.add_argument("--codes", default="")
    a.add_argument("--cols", type=int, default=9)
    a.add_argument("--cell", type=int, default=360)
    b = sub.add_parser("compare")
    b.add_argument("--out", required=True)
    b.add_argument("--pair", action="append", required=True)
    b.add_argument("--cell", type=int, default=640)
    return p.parse_args(argv)


def setup_scene(w, h):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.render.resolution_x = w
    sc.render.resolution_y = h
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = True
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGBA"
    sc.display_settings.display_device = "sRGB"
    sc.view_settings.view_transform = "Standard"
    sh = sc.display.shading
    sh.light = "STUDIO"
    sh.color_type = "VERTEX"
    sh.show_shadows = True
    sh.shadow_intensity = 0.55
    sh.show_cavity = False
    sh.show_specular_highlight = False
    sh.background_type = "VIEWPORT"
    sh.background_color = (0.11, 0.12, 0.14)
    sc.display.light_direction = (0.45, -0.35, 0.82)
    sc.world = bpy.data.worlds.new("w") if sc.world is None else sc.world
    sc.world.color = (0.015, 0.017, 0.022)
    return sc


def add_camera(sc, ortho, target=(0.0, 0.0, 0.35), azim_deg=-35.0, elev_deg=38.0, dist=6.0, scale=2.6, lens=50):
    cam_d = bpy.data.cameras.new("cam")
    cam = bpy.data.objects.new("cam", cam_d)
    sc.collection.objects.link(cam)
    az, el = math.radians(azim_deg), math.radians(elev_deg)
    d = Vector((math.cos(el) * math.sin(az), -math.cos(el) * math.cos(az), math.sin(el)))
    cam.location = Vector(target) + d * dist
    cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
    if ortho:
        cam_d.type = "ORTHO"
        cam_d.ortho_scale = scale
    else:
        cam_d.lens = lens
    cam_d.clip_end = 100.0
    sc.camera = cam
    return cam


def add_label(sc, cam, text, size=0.16, pos=(-0.47, -0.43)):
    cu = bpy.data.curves.new("label", "FONT")
    cu.body = text
    cu.size = size
    ob = bpy.data.objects.new("label", cu)
    sc.collection.objects.link(ob)
    ob.parent = cam
    # place in camera space near the lower-left corner of the frame
    cd = cam.data
    if cd.type == "ORTHO":
        s = cd.ortho_scale
        ob.location = (pos[0] * s, pos[1] * s * sc.render.resolution_y / sc.render.resolution_x * 1.0 + 0.0, -1.0)
        ob.scale = (s / 2.6, s / 2.6, 1.0)
    else:
        ob.location = (pos[0] * 1.0, pos[1] * 1.0, -2.2)
    return ob


def preview_colors(me):
    """Add a 'Preview' colour attribute derived from Col (R occlusion, G convexity) and make it active."""
    col = me.color_attributes.get("Col")
    if col is None:
        col = me.color_attributes[0] if len(me.color_attributes) else None
    if col is None:
        return False
    n = len(col.data)
    c = np.empty(n * 4, dtype=np.float32)
    col.data.foreach_get("color", c)
    c = c.reshape(-1, 4)
    r, g = c[:, 0], c[:, 1]
    shade = r * np.clip(0.70 + 1.2 * (g - 0.5), 0.0, 1.5)
    out = np.ones((n, 4), dtype=np.float32)
    out[:, :3] = np.clip(TINT[None, :] * shade[:, None], 0.0, 1.0)
    pv = me.color_attributes.new("Preview", "FLOAT_COLOR", col.domain)
    pv.data.foreach_set("color", out.ravel())
    me.color_attributes.active_color = pv
    return True


def flat_colors(me, rgb=(0.78, 0.78, 0.78)):
    pv = me.color_attributes.new("Flat", "FLOAT_COLOR", "POINT")
    arr = np.tile(np.array(list(rgb) + [1.0], dtype=np.float32), len(me.vertices))
    pv.data.foreach_set("color", arr)
    me.color_attributes.active_color = pv


def label_white(ob):
    # Text objects have no colour attribute; convert to mesh and give them a white attribute.
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    mo = bpy.data.objects.new("label_mesh", me)
    bpy.context.scene.collection.objects.link(mo)
    mo.parent = ob.parent
    mo.matrix_parent_inverse = ob.matrix_parent_inverse
    mo.location, mo.rotation_euler, mo.scale = ob.location, ob.rotation_euler, ob.scale
    flat_colors(me, (1.0, 1.0, 1.0))
    bpy.data.objects.remove(ob)
    return mo


def import_glb(path):
    before = set(bpy.data.objects)
    op = M.require_op("import_scene.gltf")
    op(filepath=path)
    return [o for o in bpy.data.objects if o not in before]


def render_to_array(sc, path):
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(path)
    w, h = img.size
    px = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    bpy.data.images.remove(img)
    px = px.reshape(h, w, 4)  # bottom row first
    a = px[..., 3:4]
    bg = np.array([0.10, 0.11, 0.13], dtype=np.float32)
    out = np.ones_like(px)
    out[..., :3] = px[..., :3] * a + bg * (1.0 - a)
    return out


def save_array(arr, path):
    h, w, _ = arr.shape
    img = bpy.data.images.new("sheet", w, h, alpha=False)
    img.pixels.foreach_set(arr.astype(np.float32).ravel())
    img.filepath_raw = path
    img.file_format = "PNG"
    tmp = path + ".tmp.png"
    img.filepath_raw = tmp
    img.save()
    os.replace(tmp, path)


def clear_objects(keep=()):
    for o in list(bpy.data.objects):
        if o not in keep:
            bpy.data.objects.remove(o)
    for m in list(bpy.data.meshes):
        if m.users == 0:
            bpy.data.meshes.remove(m)


def sheet(args):
    codes = [c for c in args.codes.split(",") if c] or sorted(
        os.path.splitext(f)[0] for f in os.listdir(args.glb_dir) if f.lower().endswith(".glb"))
    cell = args.cell
    cols = args.cols
    rows = int(math.ceil(len(codes) / float(cols)))
    ch = int(cell * 0.85)
    tmpdir = os.path.join(os.path.dirname(os.path.abspath(args.out)), "render_tmp")
    os.makedirs(tmpdir, exist_ok=True)
    big = np.zeros((rows * ch, cols * cell, 4), dtype=np.float32)
    big[..., :3] = 0.08
    big[..., 3] = 1.0
    for i, code in enumerate(codes):
        sc = setup_scene(cell, ch)
        cam = add_camera(sc, ortho=True, target=(0, 0, 0.45), scale=2.9)
        objs = import_glb(os.path.join(args.glb_dir, code + ".glb"))
        vis = [o for o in objs if o.name.endswith("_vis")]
        for o in objs:
            if o.type == "MESH" and not o.name.endswith("_vis"):
                o.hide_render = True
        ok = bool(vis) and preview_colors(vis[0].data)
        label = code if ok else code + " (NO COLOR_0)"
        lab = add_label(sc, cam, label)
        label_white(lab)
        arr = render_to_array(sc, os.path.join(tmpdir, "cell.png"))
        r, c = divmod(i, cols)
        y0 = (rows - 1 - r) * ch
        big[y0:y0 + ch, c * cell:(c + 1) * cell] = arr
        print("rendered", code, flush=True)
    save_array(big, args.out)
    print("wrote", args.out)


def load_source_canonical(stl):
    tris, _ = H.read_stl(stl)
    tris, _, _ = H.clean_triangles(tris)
    v, f, _ = H.weld(tris)
    return v / H.CIRCUMRADIUS_MM, f


def compare(args):
    cell = args.cell
    pairs = [p.split("=") for p in args.pair]
    tmpdir = os.path.join(os.path.dirname(os.path.abspath(args.out)), "render_tmp")
    os.makedirs(tmpdir, exist_ok=True)
    ch = int(cell * 0.8)
    big = np.zeros((len(pairs) * ch, 4 * cell, 4), dtype=np.float32)
    big[..., 3] = 1.0
    for r, (code, stl, glb) in enumerate(pairs):
        for c in range(4):
            sc = setup_scene(cell, ch)
            cam = add_camera(sc, ortho=False, target=(0.1, 0.0, 0.3), azim_deg=-30, elev_deg=30, dist=3.3, lens=50)
            if c == 0:
                v, f = load_source_canonical(stl)
                ob = M.object_from_numpy("src", v, f)
                ob.data.shade_flat()
                flat_colors(ob.data)
                txt = "%s source STL (%d tris)" % (code, len(f))
            else:
                objs = import_glb(glb)
                want = "_col" if c == 3 else "_vis"
                vis = [o for o in objs if o.name.endswith(want)][0]
                for o in objs:
                    if o.type == "MESH" and o is not vis:
                        o.hide_render = True
                vis.data.calc_loop_triangles()
                n = len(vis.data.loop_triangles)
                if c == 1:
                    flat_colors(vis.data)
                    txt = "%s output _vis geometry (%d tris)" % (code, n)
                elif c == 2:
                    preview_colors(vis.data)
                    txt = "%s output _vis + COLOR_0 preview" % code
                else:
                    vis.data.shade_flat()
                    flat_colors(vis.data, (0.55, 0.75, 0.95))
                    txt = "%s output _col (%d tris)" % (code, n)
            lab = add_label(sc, cam, txt, size=0.05, pos=(-0.68, -0.40))
            label_white(lab)
            arr = render_to_array(sc, os.path.join(tmpdir, "cmp.png"))
            y0 = (len(pairs) - 1 - r) * ch
            big[y0:y0 + ch, c * cell:(c + 1) * cell] = arr
            print("rendered", code, c, flush=True)
    save_array(big, args.out)
    print("wrote", args.out)


def main():
    args = parse()
    if args.mode == "sheet":
        sheet(args)
    else:
        compare(args)
    sys.stdout.flush()
    os._exit(0)


main()
