"""Import the game-icons.net set (https://github.com/game-icons/icons, CC BY 3.0 / CC0 per its license.txt).

Writes one clean single-path SVG per icon to public/game-icons/<author>/<name>.svg (icon only, no black
background square, filled with currentColor-free black so it works as a CSS mask) and an index for the picker.
Only the path data is copied, after checking it contains nothing but SVG path commands and numbers.

  py -I tools/icons/import_game_icons.py <unzipped icons-master folder>
"""
import json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, "public", "game-icons")
SAFE = re.compile(r"^[MmLlHhVvCcSsQqTtAaZz0-9eE.,+\- \n\t]*$")
SKIP = {"badges"}  # the repository's round badge set (256 px, circles), not part of the site's icon library


def main(src):
    credits = {}
    with open(os.path.join(src, "license.txt"), encoding="utf-8") as fh:
        license_text = fh.read()
    index = []
    for author in sorted(os.listdir(src)):
        d = os.path.join(src, author)
        if not os.path.isdir(d) or author.startswith(".") or author in SKIP:
            continue
        for f in sorted(os.listdir(d)):
            if not f.endswith(".svg") or not re.match(r"^[a-z0-9\-]+\.svg$", f):
                continue
            s = open(os.path.join(d, f), encoding="utf-8").read()
            vb = re.search(r'viewBox="0 0 (\d+) (\d+)"', s)
            paths = [m.group(1) for m in re.finditer(r'<path[^>]*\sd="([^"]*)"', s) if m.group(1) != "M0 0h512v512H0z"]
            if not vb or vb.group(1) != "512" or len(paths) != 1 or not SAFE.match(paths[0]):
                print("skip", author, f)
                continue
            os.makedirs(os.path.join(OUT, author), exist_ok=True)
            with open(os.path.join(OUT, author, f), "w", encoding="utf-8") as fh:
                fh.write('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><path d="%s"/></svg>' % " ".join(paths[0].split()))
            index.append([author + "/" + f[:-4]])
            credits[author] = credits.get(author, 0) + 1
    with open(os.path.join(OUT, "index.json"), "w", encoding="utf-8") as fh:
        json.dump([i[0] for i in index], fh, separators=(",", ":"))
    with open(os.path.join(OUT, "LICENSE.txt"), "w", encoding="utf-8") as fh:
        fh.write("Icons from https://game-icons.net (https://github.com/game-icons/icons).\n"
                 "Only the icon shapes are copied; colours and backgrounds are applied by HexMachine.\n\n" + license_text)
    print(len(index), "icons by", len(credits), "authors")


if __name__ == "__main__":
    main(sys.argv[1])
