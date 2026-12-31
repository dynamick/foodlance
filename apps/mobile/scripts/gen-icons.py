#!/usr/bin/env python3
"""Generates the Foodlance app icons (iOS light/dark/tinted, Android adaptive, web).

Original artwork drawn from code; no third-party marks or assets.

Concept: a plate seen from above, with the recommended portion as a green wedge,
inside the corners of a camera viewfinder ("decide before the bite").

Usage: python3 scripts/gen-icons.py   (from apps/mobile; needs Pillow)
Drawn at 4x and downscaled for anti-aliasing. Colours from src/theme.ts.
"""
from pathlib import Path

from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "assets"
# The approved artwork: used as is for the main icon and the favicon.
MASTER = Path(__file__).resolve().parents[3] / "docs" / "icon-master.png"
SIZE = 1024
SS = 4  # supersampling factor

PRIMARY = (47, 143, 107, 255)  # #2F8F6B
GREEN = (59, 178, 115, 255)  # #3BB273
PLATE = (255, 255, 255, 255)
PLATE_INNER = (228, 240, 234, 255)  # #E4F0EA
DARK_BG = (31, 43, 38, 255)  # #1F2B26
WHITE = (255, 255, 255, 255)
CLEAR = (0, 0, 0, 0)

# Geometry on the 1024 canvas, before any scaling, measured on the approved artwork
# (docs/icon-master.png).
PLATE_R = 244.5
INNER_R = 205
FINDER_HALF = 332  # from the centre to the corner of the viewfinder square
FINDER_ARM = 130  # from the corner to the end of each arm
FINDER_CHAMFER = 26  # the corners are cut at 45 degrees
FINDER_STROKE = 23
WEDGE_FROM, WEDGE_TO = -90, 30  # degrees, clockwise from 3 o'clock; a third of the plate
# The portion sits inside the plate with a gap, so it reads as food, not as a clock.
WEDGE_R = 174


def draw_mark(img: Image.Image, scale: float, colors: dict) -> None:
    """Draws viewfinder, plate and portion wedge centred on the image."""
    d = ImageDraw.Draw(img)
    s = img.width / SIZE
    cx = cy = img.width / 2
    k = s * scale

    def circle(r: float, fill) -> None:
        d.ellipse([cx - r * k, cy - r * k, cx + r * k, cy + r * k], fill=fill)

    # Viewfinder corners: an L with a 45-degree chamfer and round ends.
    h, arm, cut, w = FINDER_HALF * k, FINDER_ARM * k, FINDER_CHAMFER * k, FINDER_STROKE * k
    for sx in (-1, 1):
        for sy in (-1, 1):
            x0, y0 = cx + sx * h, cy + sy * h
            path = [
                (x0, y0 - sy * arm),  # end of the vertical arm
                (x0, y0 - sy * cut),
                (x0 - sx * cut, y0),
                (x0 - sx * arm, y0),  # end of the horizontal arm
            ]
            d.line(path, fill=colors["finder"], width=round(w), joint="curve")
            for px, py in (path[0], path[-1]):
                d.ellipse([px - w / 2, py - w / 2, px + w / 2, py + w / 2], fill=colors["finder"])

    circle(PLATE_R, colors["plate"])
    circle(INNER_R, colors["inner"])
    r = WEDGE_R * k
    d.pieslice([cx - r, cy - r, cx + r, cy + r], WEDGE_FROM, WEDGE_TO, fill=colors["wedge"])


def render(size: int, bg, scale: float, colors: dict) -> Image.Image:
    big = Image.new("RGBA", (size * SS, size * SS), bg)
    draw_mark(big, scale, colors)
    return big.resize((size, size), Image.LANCZOS)


LIGHT = {"finder": WHITE, "plate": PLATE, "inner": PLATE_INNER, "wedge": GREEN}
DARK = {"finder": GREEN, "plate": GREEN, "inner": DARK_BG, "wedge": GREEN}
# Tinted (iOS) and monochrome (Android): luminance only; the inner plate is a hole.
MONO = {"finder": WHITE, "plate": WHITE, "inner": CLEAR, "wedge": WHITE}

# Android adaptive icons show only the central circle of the foreground (about 61%
# of its side): the mark is scaled so the viewfinder corners stay inside it.
ANDROID_SCALE = 0.68


def main() -> None:
    # iOS / default icon: the approved artwork, opaque, full bleed (the system rounds
    # the corners). The other variants are redrawn from the same geometry.
    master = Image.open(MASTER).convert("RGB").resize((SIZE, SIZE), Image.LANCZOS)
    master.save(OUT / "icon.png")
    # iOS 18 dark and tinted appearances: transparent background, the system adds its own.
    render(SIZE, CLEAR, 1.0, DARK).save(OUT / "icon-dark.png")
    render(SIZE, CLEAR, 1.0, MONO).convert("LA").save(OUT / "icon-tinted.png")

    # Android adaptive icon layers and the themed (monochrome) layer.
    render(SIZE, CLEAR, ANDROID_SCALE, LIGHT).save(OUT / "android-icon-foreground.png")
    Image.new("RGB", (SIZE, SIZE), PRIMARY[:3]).save(OUT / "android-icon-background.png")
    render(SIZE, CLEAR, ANDROID_SCALE, MONO).save(OUT / "android-icon-monochrome.png")

    # Web favicon.
    master.resize((48, 48), Image.LANCZOS).save(OUT / "favicon.png")


if __name__ == "__main__":
    main()
