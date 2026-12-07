"""Build the three self-hosted fonts in app/fonts/ from their open-licence sources.

    python scripts/build-fonts.py

Needs Python 3 with fonttools and brotli (`pip install fonttools brotli`).
Only run it to change a font; the built files are committed, so `next build`
never fetches anything.

Why this exists: the deck used `next/font/google`, which downloads the font
files from Google on every build. When fonts.gstatic.com was slow to answer a
CI runner, the build failed with "Module not found: Can't resolve
'@vercel/turbopack-next/internal/font/google/font'" (main, after #71, #76 and
#86). Keeping the files in the repo makes the build work offline.

Each output is what Google served before, rebuilt from the same source file
(google/fonts, the repo Google Fonts is built from):

- The same axis pins. Google's css2 API drops every axis but weight and pins
  the rest; these values were found by matching Google's served outlines and
  glyph-substitution rules (Inter opsz 14; Fraunces opsz 14, SOFT 0, WONK 1).
- The same OpenType features Google kept (Inter keeps `tnum`, which the deck's
  tabular numbers depend on).
- Google's "latin" and "latin-ext" character ranges in one file, since
  next/font/local can't give separate files their own unicode-range. That
  covers names like "Łukasz" or "Ānanda"; scripts outside it (Cyrillic,
  Greek, Vietnamese) fall back to the system font.
"""

import sys
import urllib.request
from io import BytesIO
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "app" / "fonts"
SRC = "https://raw.githubusercontent.com/google/fonts/main/ofl"

# Google Fonts' "latin" + "latin-ext" unicode-range blocks, as its css2 API
# serves them.
RANGES = (
    "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, "
    "U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD, "
    "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+1D00-1DBF, U+1E00-1E9F, "
    "U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF"
)

FONTS = [
    {
        "out": "inter.woff2",
        "src": "inter/Inter%5Bopsz,wght%5D.ttf",
        "licence": "inter/OFL.txt",
        "pin": {"opsz": 14},
        "features": ["calt", "ccmp", "dnom", "frac", "kern", "locl", "mark", "mkmk", "numr", "pnum", "tnum"],
    },
    {
        "out": "fraunces.woff2",
        "src": "fraunces/Fraunces%5BSOFT,WONK,opsz,wght%5D.ttf",
        "licence": "fraunces/OFL.txt",
        "pin": {"opsz": 14, "SOFT": 0, "WONK": 1},
        "features": ["kern", "liga", "rvrn"],
    },
    {
        "out": "pinyon-script.woff2",
        "src": "pinyonscript/PinyonScript-Regular.ttf",
        "licence": "pinyonscript/OFL.txt",
        "pin": None,
        "features": ["calt", "ccmp", "frac", "kern", "liga", "lnum", "locl", "mark", "mkmk"],
    },
]


def unicodes(spec: str) -> list[int]:
    out: list[int] = []
    for part in spec.split(","):
        part = part.strip().removeprefix("U+")
        lo, _, hi = part.partition("-")
        out.extend(range(int(lo, 16), int(hi or lo, 16) + 1))
    return out


def fetch(path: str) -> bytes:
    with urllib.request.urlopen(f"{SRC}/{path}", timeout=60) as r:
        return r.read()


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    wanted = unicodes(RANGES)
    for f in FONTS:
        font = TTFont(BytesIO(fetch(f["src"])))
        if f["pin"]:
            font = instancer.instantiateVariableFont(font, f["pin"])
            # Re-read the instance: subsetting it straight away trips over
            # gvar entries the instancer left half-loaded.
            buf = BytesIO()
            font.save(buf)
            font = TTFont(BytesIO(buf.getvalue()))
        opts = subset.Options()
        opts.flavor = "woff2"
        opts.layout_features = f["features"]
        opts.name_IDs = ["*"]
        opts.notdef_outline = True
        sub = subset.Subsetter(opts)
        sub.populate(unicodes=wanted)
        sub.subset(font)
        font.flavor = "woff2"
        target = OUT / f["out"]
        font.save(target)
        lic = OUT / f["out"].replace(".woff2", ".OFL.txt")
        lic.write_bytes(fetch(f["licence"]))
        print(f"{target.relative_to(ROOT)}: {target.stat().st_size // 1024} KB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
