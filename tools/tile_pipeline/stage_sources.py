#!/usr/bin/env python3
"""Stage Hexton Hills STLs for build_tiles.py, using the cut settings documented in the
Chronokings pipeline (docs: Chronokings - Devastation/docs/research/hexton_tiles.md, "UPDATE 2"):

  FDM core tiles (loose files in "Hexton Hills/Hexton Hills"):  normalize_stl --cut 4.0 --keep-xy
  Resin tabless exports (expansion sets):                         normalize_stl --cut 4.8 --snap 0.01

Resin files are renamed to <category>_<CODE>_FDM.stl so build_tiles.py's default pattern and code
parser accept them (Chronokings did the same for its epic set).

  py tools/tile_pipeline/stage_sources.py
"""
import os
import re
import shutil
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
CORE_DIR = r"F:\~ Bit Death Labs\Hexton Hills\Hexton Hills"
RAW_DIR = os.path.join(ROOT, "source_assets", "hexton_raw")
OUT = os.path.join(ROOT, "source_assets", "hexton_cut")

PREFIX_CATEGORY = {
    "AA": "agriculture", "AB": "crossing", "AC": "coast", "AF": "fort", "AG": "marsh",
    "AI": "camp", "AL": "legendary", "AO": "ocean", "AQ": "mine", "AR": "roads",
    "AS": "village", "AV": "rivers", "EM": "town", "EW": "wall", "EB": "canal", "EV": "canal", "ED": "docks",
}


def run(args, files):
    for i in range(0, len(files), 12):
        cmd = [sys.executable, os.path.join(HERE, "normalize_stl.py")] + args + files[i:i + 12]
        subprocess.run(cmd, check=True)


def main():
    os.makedirs(OUT, exist_ok=True)
    core = [os.path.join(CORE_DIR, n) for n in sorted(os.listdir(CORE_DIR)) if n.lower().endswith("_fdm.stl")]
    run(["--cut", "4.0", "--keep-xy", "--out-dir", OUT], core)

    tmp = tempfile.mkdtemp(prefix="hx_stage_")
    renamed = []
    for n in sorted(os.listdir(RAW_DIR)):
        m = re.match(r"^([A-Z]{2})(\d{2})_RESIN_TABLESS_UNSUPPORTED\.stl$", n, re.I)
        if not m:
            print("skip", n)
            continue
        code = (m.group(1) + m.group(2)).upper()
        cat = PREFIX_CATEGORY.get(code[:2], "misc")
        dst = os.path.join(tmp, "%s_%s_FDM.stl" % (cat, code))
        try:
            os.link(os.path.join(RAW_DIR, n), dst)
        except OSError:
            shutil.copyfile(os.path.join(RAW_DIR, n), dst)
        renamed.append(dst)
    run(["--cut", "4.8", "--snap", "0.01", "--out-dir", OUT], renamed)
    shutil.rmtree(tmp, ignore_errors=True)
    print("staged %d core + %d resin tiles in %s" % (len(core), len(renamed), OUT))


if __name__ == "__main__":
    main()
