#!/usr/bin/env python3
"""Hexton tile pipeline runner (standard library only).

Turns 3D-print hex tile STLs into game-ready .glb tiles by running one headless Blender process
per tile (blender/process_tile.py), then writes the manifest, verifies every .glb
(verify_glb.py) and renders review contact sheets (blender/render_sheets.py).

Example (core set, from the project root):
  python tools/tile_pipeline/build_tiles.py --input "source_assets/hexton_hills/Hexton Hills" --set core

Exit code is non-zero if any tile fails to build or verify.
"""
import argparse
import concurrent.futures as cf
import fnmatch
import hashlib
import json
import os
import re
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
DEFAULT_BLENDER = r"C:\Program Files\Blender Foundation\Blender 5.2\blender.exe"
CATEGORIES = ("plains", "hills", "mountain", "woodland", "rivers", "roads", "village", "town", "fort", "legendary")
CODE_RE = re.compile(r"^([a-z]+)_([A-Z]{2}\d{2})_", re.IGNORECASE)


def rel(path):
    return os.path.relpath(os.path.abspath(path), PROJECT_ROOT).replace(os.sep, "/")


def parse_args():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--input", required=True, help="folder containing the tile STLs (read-only)")
    p.add_argument("--set", required=True, help="tile set name, e.g. core")
    p.add_argument("--pattern", default="*_FDM.stl", help="file glob inside --input (default *_FDM.stl)")
    p.add_argument("--out-dir", default=None, help="glb folder (default assets/tiles/hexton/<set>)")
    p.add_argument("--manifest", default=os.path.join(PROJECT_ROOT, "assets", "tiles", "hexton", "tiles.json"))
    p.add_argument("--work-dir", default=None, help="logs/records/temp (default tools/tile_pipeline/out/<set>)")
    p.add_argument("--vis-tris", type=int, default=40000)
    p.add_argument("--vis-tris-tall", type=int, default=60000, help="visual budget for tiles taller than --tall-mm")
    p.add_argument("--tall-mm", type=float, default=30.0)
    p.add_argument("--col-tris", type=int, default=2500)
    p.add_argument("--col-tris-complex", type=int, default=3000,
                   help="collision budget for tall tiles or tiles with many vertical faces")
    p.add_argument("--ao-rays", type=int, default=24)
    p.add_argument("--overhang", action="append", default=[], metavar="CODE=MM",
                   help="keep sculpt overhanging the hex above MM for tile CODE (e.g. AL07=4.0); repeatable")
    p.add_argument("--workers", type=int, default=4)
    p.add_argument("--only", default="", help="comma-separated tile codes to (re)build")
    p.add_argument("--force", action="store_true", help="rebuild even if up to date")
    p.add_argument("--blender", default=os.environ.get("BLENDER", DEFAULT_BLENDER))
    p.add_argument("--no-sheets", action="store_true", help="skip contact-sheet rendering")
    p.add_argument("--sheet-cols", type=int, default=9)
    p.add_argument("--sheet-max", type=int, default=72, help="tiles per contact sheet image")
    p.add_argument("--compare", default="AP01,AM01,AL01", help="codes for the source-vs-output image ('' to skip)")
    return p.parse_args()


def discover(args):
    tiles = []
    for name in sorted(os.listdir(args.input)):
        if not fnmatch.fnmatch(name, args.pattern):
            continue
        m = CODE_RE.match(name)
        if not m:
            print("WARNING: cannot parse category/code from %r, skipped" % name)
            continue
        cat, code = m.group(1).lower(), m.group(2).upper()
        if cat not in CATEGORIES:
            print("WARNING: unknown category %r in %r (kept)" % (cat, name))
        tiles.append({"code": code, "category": cat, "stl": os.path.join(args.input, name)})
    codes = [t["code"] for t in tiles]
    dup = sorted(set(c for c in codes if codes.count(c) > 1))
    if dup:
        raise SystemExit("duplicate tile codes in input: %s" % dup)
    return tiles


def overhang_for(args, code):
    for item in args.overhang:
        c, _, mm = item.partition("=")
        if c.strip().upper() == code:
            return float(mm)
    return None


def params_key(args, tile):
    st = os.stat(tile["stl"])
    blob = json.dumps({"vis": args.vis_tris, "vis_tall": args.vis_tris_tall, "tall": args.tall_mm,
                       "col": args.col_tris, "colc": args.col_tris_complex, "ao": args.ao_rays,
                       "src": [st.st_size, int(st.st_mtime)], "scripts": scripts_hash(),
                       "overhang": overhang_for(args, tile["code"])}, sort_keys=True)
    return hashlib.sha1(blob.encode()).hexdigest()[:16]


_SCRIPTS_HASH = None


def scripts_hash():
    global _SCRIPTS_HASH
    if _SCRIPTS_HASH is None:
        h = hashlib.sha1()
        bdir = os.path.join(HERE, "blender")
        for n in ("hexlib.py", "meshops.py", "process_tile.py"):
            with open(os.path.join(bdir, n), "rb") as fh:
                h.update(fh.read())
        _SCRIPTS_HASH = h.hexdigest()[:12]
    return _SCRIPTS_HASH


def build_one(args, tile, glb_dir, work):
    code = tile["code"]
    glb = os.path.join(glb_dir, code + ".glb")
    record = os.path.join(work, "records", code + ".json")
    logf = os.path.join(work, "logs", code + ".log")
    key = params_key(args, tile)
    if not args.force and os.path.exists(glb) and os.path.exists(record):
        try:
            with open(record) as fh:
                r = json.load(fh)
            if r.get("status") == "ok" and r.get("params_key") == key:
                return code, "skipped", 0.0
        except (OSError, ValueError):
            pass
    cmd = [args.blender, "-b", "--factory-startup", "--python", os.path.join(HERE, "blender", "process_tile.py"), "--",
           "--stl", tile["stl"], "--code", code, "--out-glb", glb, "--record", record,
           "--tmp-dir", os.path.join(work, "tmp"), "--vis-tris", str(args.vis_tris),
           "--vis-tris-tall", str(args.vis_tris_tall), "--tall-mm", str(args.tall_mm),
           "--col-tris", str(args.col_tris), "--col-tris-complex", str(args.col_tris_complex),
           "--ao-rays", str(args.ao_rays)]
    oh = overhang_for(args, code)
    if oh is not None:
        cmd += ["--overhang-from-mm", str(oh)]
    t0 = time.time()
    with open(logf, "w", encoding="utf-8", errors="replace") as lf:
        lf.write("CMD: %s\n" % subprocess.list2cmdline(cmd))
        lf.flush()
        rc = subprocess.run(cmd, stdout=lf, stderr=subprocess.STDOUT, cwd=work).returncode
    dt = time.time() - t0
    try:
        with open(record) as fh:
            r = json.load(fh)
    except (OSError, ValueError):
        r = {"code": code, "status": "failed", "error": "no record written (exit %d)" % rc}
    if rc != 0:
        r["status"] = "failed"
    r["params_key"] = key
    with open(record + ".tmp", "w") as fh:
        json.dump(r, fh, indent=1)
    os.replace(record + ".tmp", record)
    return code, r["status"], dt


def write_manifest(args, tiles, glb_dir, work):
    entries = []
    for t in tiles:
        rp = os.path.join(work, "records", t["code"] + ".json")
        if not os.path.exists(rp):
            continue
        with open(rp) as fh:
            r = json.load(fh)
        if r.get("status") != "ok":
            continue
        nb = r["notches_before_fill"]
        na = r["notches_after_fill"]
        entries.append({
            "code": t["code"], "set": args.set, "category": t["category"],
            "source": rel(t["stl"]), "glb": rel(os.path.join(glb_dir, t["code"] + ".glb")),
            "vis_tris": r["vis_tris"], "col_tris": r["col_tris"],
            "height_max": r["height_max"], "height_max_source_mm": r["height_max_mm"],
            "rim_height": r["rim_height"],
            "rim_height_mm": {k: r["rim_height_mm"][k] for k in ("min", "mean", "max")},
            "rim_height_mm_per_edge": [round(e["mean"], 3) for e in r["rim_height_mm"]["edges"]],
            "source_bbox_mm": r["source_bbox_mm"], "source_tris": r["source_tris"],
            "flags": r["flags"],
            "col_fit_mm": r["col_fit_vs_source"],
            "side_void_area_mm2": {"before_fill": round(sum(s["void_area_mm2"] for s in nb["sides"]), 2),
                                   "after_fill": round(sum(s["void_area_mm2"] for s in na["sides"]), 2)},
            "underside_void_area_mm2": {"before_fill": nb["underside"]["void_area_mm2"],
                                        "after_fill": na["underside"]["void_area_mm2"]},
        })
    existing = []
    if os.path.exists(args.manifest):
        with open(args.manifest) as fh:
            existing = [e for e in json.load(fh) if e.get("set") != args.set]
    allm = existing + entries
    allm.sort(key=lambda e: (e.get("set", ""), e["code"]))
    os.makedirs(os.path.dirname(args.manifest), exist_ok=True)
    tmp = os.path.join(work, "tiles.json.tmp")
    with open(tmp, "w") as fh:
        json.dump(allm, fh, indent=1)
    os.replace(tmp, args.manifest)
    return entries


def main():
    args = parse_args()
    args.input = os.path.abspath(args.input)
    glb_dir = os.path.abspath(args.out_dir or os.path.join(PROJECT_ROOT, "assets", "tiles", "hexton", args.set))
    work = os.path.abspath(args.work_dir or os.path.join(HERE, "out", args.set))
    for d in (glb_dir, work, os.path.join(work, "logs"), os.path.join(work, "records"), os.path.join(work, "tmp")):
        os.makedirs(d, exist_ok=True)
    if not os.path.exists(args.blender):
        raise SystemExit("Blender not found: %s" % args.blender)
    tiles = discover(args)
    if args.only:
        want = set(c.strip().upper() for c in args.only.split(",") if c.strip())
        todo = [t for t in tiles if t["code"] in want]
    else:
        todo = tiles
    print("set %s: %d tiles found, %d selected, %d workers" % (args.set, len(tiles), len(todo), args.workers))
    t0 = time.time()
    results = {}
    with cf.ThreadPoolExecutor(max_workers=max(1, args.workers)) as ex:
        futs = {ex.submit(build_one, args, t, glb_dir, work): t for t in todo}
        for fu in cf.as_completed(futs):
            code, status, dt = fu.result()
            results[code] = status
            print("  %-5s %-8s %6.1fs" % (code, status, dt), flush=True)
    failed = sorted(c for c, s in results.items() if s not in ("ok", "skipped"))
    print("build: %d ok, %d skipped, %d failed in %.1fs" % (
        sum(1 for s in results.values() if s == "ok"), sum(1 for s in results.values() if s == "skipped"),
        len(failed), time.time() - t0))

    entries = write_manifest(args, tiles, glb_dir, work)
    print("manifest: %s (%d %s entries)" % (rel(args.manifest), len(entries), args.set))

    vrc = subprocess.run([sys.executable, os.path.join(HERE, "verify_glb.py"), "--manifest", args.manifest,
                          "--set", args.set, "--report", os.path.join(work, "verify_%s.json" % args.set)]).returncode

    if not args.no_sheets and entries:
        codes = [e["code"] for e in entries]
        chunks = [codes[i:i + args.sheet_max] for i in range(0, len(codes), args.sheet_max)]
        outdir = os.path.join(HERE, "out")
        for i, ch in enumerate(chunks):
            name = "contact_sheet_%s.png" % args.set if i == 0 else "contact_sheet_%s_%d.png" % (args.set, i + 1)
            subprocess.run([args.blender, "-b", "--factory-startup", "--python",
                            os.path.join(HERE, "blender", "render_sheets.py"), "--", "sheet", "--glb-dir", glb_dir,
                            "--out", os.path.join(outdir, name), "--codes", ",".join(ch),
                            "--cols", str(args.sheet_cols)],
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=False)
            print("sheet: %s" % rel(os.path.join(outdir, name)))
        cmp_codes = [c for c in args.compare.split(",") if c and c in codes]
        if cmp_codes:
            bycode = {t["code"]: t for t in tiles}
            cmd = [args.blender, "-b", "--factory-startup", "--python",
                   os.path.join(HERE, "blender", "render_sheets.py"), "--", "compare",
                   "--out", os.path.join(outdir, "compare_%s.png" % args.set), "--cell", "560"]
            for c in cmp_codes:
                cmd += ["--pair", "%s=%s=%s" % (c, bycode[c]["stl"], os.path.join(glb_dir, c + ".glb"))]
            subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=False)
            print("compare: %s" % rel(os.path.join(outdir, "compare_%s.png" % args.set)))

    if failed:
        print("FAILED tiles: %s (see %s)" % (", ".join(failed), rel(os.path.join(work, "logs"))))
    if vrc != 0:
        print("verification FAILED (see %s)" % rel(os.path.join(work, "verify_%s.json" % args.set)))
    sys.exit(1 if (failed or vrc != 0) else 0)


if __name__ == "__main__":
    main()
