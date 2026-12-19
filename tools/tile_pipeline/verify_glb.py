#!/usr/bin/env python3
"""Independent check of built tiles: re-reads every .glb with a tiny standard-library glTF parser
(no Blender) and checks it against the output contract and the manifest.

  python tools/tile_pipeline/verify_glb.py --manifest assets/tiles/hexton/tiles.json --set core
Exit code 1 if any tile fails.
"""
import argparse
import json
import math
import os
import struct
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
APOTHEM = math.sqrt(3.0) / 2.0
COMP = {5120: ("b", 1), 5121: ("B", 1), 5122: ("h", 2), 5123: ("H", 2), 5125: ("I", 4), 5126: ("f", 4)}
NCOMP = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}
NORM_DIV = {5121: 255.0, 5123: 65535.0, 5120: 127.0, 5122: 32767.0}
LIMITS = {"vis_min": 20000, "vis_max": 70000, "col_min": 1500, "col_max": 3000}


def read_glb(path):
    with open(path, "rb") as fh:
        data = fh.read()
    magic, version, length = struct.unpack_from("<4sII", data, 0)
    if magic != b"glTF" or version != 2 or length != len(data):
        raise ValueError("not a valid GLB v2 (magic %r, version %d, length %d/%d)" % (magic, version, length, len(data)))
    off = 12
    js, binc = None, None
    while off < len(data):
        clen, ctype = struct.unpack_from("<II", data, off)
        chunk = data[off + 8: off + 8 + clen]
        if ctype == 0x4E4F534A:
            js = json.loads(chunk.decode("utf-8"))
        elif ctype == 0x004E4942:
            binc = chunk
        off += 8 + clen
    return js, binc


def accessor(js, binc, idx):
    a = js["accessors"][idx]
    bv = js["bufferViews"][a["bufferView"]]
    fmt, size = COMP[a["componentType"]]
    n = NCOMP[a["type"]]
    stride = bv.get("byteStride", size * n)
    base = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
    out = []
    for i in range(a["count"]):
        vals = struct.unpack_from("<%d%s" % (n, fmt), binc, base + i * stride)
        if a.get("normalized"):
            vals = tuple(max(-1.0, x / NORM_DIV[a["componentType"]]) for x in vals)
        out.append(vals)
    return a, out


def check_tile(entry):
    errs, info = [], {}
    code = entry["code"]
    path = os.path.join(PROJECT_ROOT, entry["glb"])
    if not os.path.exists(path):
        return ["missing file %s" % entry["glb"]], info
    js, binc = read_glb(path)
    nodes = [n for n in js.get("nodes", []) if "mesh" in n]
    names = sorted(n.get("name") for n in nodes)
    if names != sorted([code + "_col", code + "_vis"]):
        errs.append("mesh nodes are %s, expected %s_vis and %s_col" % (names, code, code))
    for n in nodes:
        for k, ident in (("translation", [0, 0, 0]), ("rotation", [0, 0, 0, 1]), ("scale", [1, 1, 1])):
            if k in n and any(abs(a - b) > 1e-9 for a, b in zip(n[k], ident)):
                errs.append("node %s has non-identity %s %s" % (n.get("name"), k, n[k]))
        if "matrix" in n:
            errs.append("node %s has a matrix" % n.get("name"))
        mesh = js["meshes"][n["mesh"]]
        if mesh.get("name") != n.get("name"):
            errs.append("mesh name %r != node name %r" % (mesh.get("name"), n.get("name")))
        kind = "vis" if n.get("name", "").endswith("_vis") else "col"
        tris = 0
        xs = [math.inf, -math.inf]
        ys = [math.inf, -math.inf]
        zs = [math.inf, -math.inf]
        hexmax = -math.inf
        has_color = False
        for prim in mesh["primitives"]:
            if prim.get("mode", 4) != 4:
                errs.append("%s: primitive mode %s is not triangles" % (kind, prim.get("mode")))
            at = prim["attributes"]
            _, pos = accessor(js, binc, at["POSITION"])
            for attr, ai in at.items():
                a, vals = accessor(js, binc, ai)
                if a["componentType"] == 5126:
                    if any(not math.isfinite(x) for v in vals for x in v):
                        errs.append("%s: non-finite values in %s" % (kind, attr))
            for x, y, z in pos:
                xs[0], xs[1] = min(xs[0], x), max(xs[1], x)
                ys[0], ys[1] = min(ys[0], y), max(ys[1], y)
                zs[0], zs[1] = min(zs[0], z), max(zs[1], z)
                for k in range(6):
                    ang = math.radians(30 + 60 * k)
                    # glTF XZ plane; hexagon corners on +-X (Blender +Y maps to glTF -Z, hexagon is symmetric)
                    d = x * math.cos(ang) + z * math.sin(ang) - APOTHEM
                    if d > hexmax:
                        hexmax = d
            if "indices" in prim:
                _, idx = accessor(js, binc, prim["indices"])
                flat = [i[0] for i in idx]
                if flat and (max(flat) >= len(pos) or min(flat) < 0):
                    errs.append("%s: index out of range" % kind)
                tris += len(flat) // 3
            else:
                tris += len(pos) // 3
            if "COLOR_0" in at:
                has_color = True
                a, cols = accessor(js, binc, at["COLOR_0"])
                if a["type"] != "VEC4":
                    errs.append("%s: COLOR_0 is %s, expected VEC4" % (kind, a["type"]))
                else:
                    tol = 1.0 / 255.0
                    if any(c < -1e-6 or c > 1 + 1e-6 for v in cols for c in v):
                        errs.append("%s: COLOR_0 outside [0,1]" % kind)
                    if any(abs(v[2] - 1.0) > tol or abs(v[3] - 1.0) > tol for v in cols):
                        errs.append("%s: COLOR_0 B/A not 1.0" % kind)
                    rr = [v[0] for v in cols]
                    gg = [v[1] for v in cols]
                    info[kind + "_R_range"] = [round(min(rr), 3), round(max(rr), 3)]
                    info[kind + "_G_range"] = [round(min(gg), 3), round(max(gg), 3)]
        info[kind + "_tris"] = tris
        info[kind + "_bbox"] = [[round(xs[0], 6), round(ys[0], 6), round(zs[0], 6)], [round(xs[1], 6), round(ys[1], 6), round(zs[1], 6)]]
        info[kind + "_hex_excess"] = hexmax
        if kind == "vis" and not has_color:
            errs.append("vis: COLOR_0 missing")
        lo, hi = LIMITS[kind + "_min"], LIMITS[kind + "_max"]
        if not lo <= tris <= hi:
            errs.append("%s: %d triangles outside [%d, %d]" % (kind, tris, lo, hi))
        if tris != entry.get(kind + "_tris"):
            errs.append("%s: %d triangles but manifest says %s" % (kind, tris, entry.get(kind + "_tris")))
        tol = 2e-4
        if abs(xs[0] + 1) > tol or abs(xs[1] - 1) > tol:
            errs.append("%s: X range %s not [-1, 1]" % (kind, xs))
        if abs(zs[0] + APOTHEM) > tol or abs(zs[1] - APOTHEM) > tol:
            errs.append("%s: Z range %s not [-0.866, 0.866]" % (kind, zs))
        if abs(ys[0]) > 1e-5:
            errs.append("%s: underside at y=%g, not 0" % (kind, ys[0]))
        if hexmax > 1e-5:
            errs.append("%s: vertices up to %g outside the hexagon" % (kind, hexmax))
        if kind == "vis" and abs(ys[1] - entry["height_max"]) > 2e-3:
            errs.append("vis: top y=%g but manifest height_max=%g" % (ys[1], entry["height_max"]))
    return errs, info


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--manifest", default=os.path.join(PROJECT_ROOT, "assets", "tiles", "hexton", "tiles.json"))
    p.add_argument("--set", default=None)
    p.add_argument("--report", default=None)
    a = p.parse_args()
    with open(a.manifest) as fh:
        man = json.load(fh)
    required = ("code", "set", "category", "source", "glb", "vis_tris", "col_tris", "height_max",
                "source_bbox_mm", "source_tris", "flags")
    bad = 0
    report = []
    for e in man:
        if a.set and e.get("set") != a.set:
            continue
        missing = [k for k in required if k not in e]
        try:
            errs, info = check_tile(e)
        except Exception as ex:  # noqa: BLE001
            errs, info = ["exception: %r" % ex], {}
        errs = (["manifest missing keys %s" % missing] if missing else []) + errs
        if not os.path.exists(os.path.join(PROJECT_ROOT, e.get("source", ""))):
            errs.append("source path does not exist: %s" % e.get("source"))
        if "\\" in e.get("glb", ""):
            errs.append("glb path uses backslashes")
        report.append({"code": e["code"], "ok": not errs, "errors": errs, "info": info})
        if errs:
            bad += 1
            print("FAIL %s: %s" % (e["code"], "; ".join(errs)))
    n = len(report)
    print("verify: %d/%d tiles pass" % (n - bad, n))
    if report:
        vt = [r["info"].get("vis_tris", 0) for r in report]
        ct = [r["info"].get("col_tris", 0) for r in report]
        print("  vis tris %d..%d, col tris %d..%d, max hex excess %.2e" % (
            min(vt), max(vt), min(ct), max(ct),
            max(max(r["info"].get("vis_hex_excess", 0), r["info"].get("col_hex_excess", 0)) for r in report)))
    if a.report:
        with open(a.report, "w") as fh:
            json.dump(report, fh, indent=1)
    sys.exit(1 if bad or n == 0 else 0)


if __name__ == "__main__":
    main()
