"""Static, Latin-subset instances of the two OFL variable fonts.

  .cache/art/venv/bin/python tools/gen/fonts.py SRC_DIR   (needs fonttools)
SRC_DIR holds bric.ttf, bric-OFL.txt, fig.ttf, fig-OFL.txt from github.com/google/fonts/ofl.
"""
import json, os, shutil, sys
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools import subset

src = sys.argv[1]
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../assets/fonts")
NAMES = {400: "Regular", 500: "Medium", 600: "SemiBold", 700: "Bold", 800: "ExtraBold"}
uni = [*range(0x20, 0x7F), *range(0xA0, 0x180), 0x2BC, 0x2C6, 0x2DA, 0x2DC, *range(0x2010, 0x2016),
       *range(0x2018, 0x201F), 0x2020, 0x2022, 0x2026, 0x2030, 0x2032, 0x2033, 0x2039, 0x203A, 0x2044,
       0x20AC, 0x2122, 0x2190, 0x2191, 0x2192, 0x2193, 0x2212, 0x00D7]
index = []
for face, key, family, weights, axes in [
    ("sans", "fig", "Figtree", [400, 500, 600, 700], {}),
    ("display", "bric", "Bricolage Grotesque", [500, 700, 800], {"opsz": 48, "wdth": 100}),
]:
    stem = family.replace(" ", "")
    for w in weights:
        f = instantiateVariableFont(TTFont(f"{src}/{key}.ttf"), {"wght": w, **axes}, inplace=True)
        o = subset.Options()
        o.layout_features = ["kern", "mark", "mkmk", "ccmp", "locl", "tnum", "pnum", "lnum", "liga", "case", "rvrn"]
        o.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14, 16, 17]
        o.hinting = False
        s = subset.Subsetter(o)
        s.populate(unicodes=uni)
        s.subset(f)
        style = NAMES[w]
        n = f["name"]
        ribbi = style in ("Regular", "Bold")
        for i, v in {1: family if ribbi else f"{family} {style}", 2: style if ribbi else "Regular",
                     3: f"{stem}-{style}-subset", 4: f"{family} {style}", 6: f"{stem}-{style}",
                     16: family, 17: style}.items():
            n.setName(v, i, 3, 1, 0x409)
        f["OS/2"].usWeightClass = w
        bold = w == 700
        f["OS/2"].fsSelection = (f["OS/2"].fsSelection & ~0x61) | (0x20 if bold else 0x40)
        f["head"].macStyle = 1 if bold else 0
        name = f"{stem}-{style}.ttf"
        f.save(f"{out}/{name}")
        index.append({"face": face, "weight": w, "path": f"fonts/{name}", "family": family})
    shutil.copy(f"{src}/{key}-OFL.txt", f"{out}/{stem}-OFL.txt")
json.dump(index, open(f"{out}/fonts.json", "w"), indent=2)
