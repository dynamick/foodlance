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
SIZE = 1024
SS = 4  # supersampling factor

PRIMARY = (47, 143, 107, 255)  # #2F8F6B
GREEN = (59, 178, 115, 255)  # #3BB273
PLATE = (255, 255, 255, 255)
PLATE_INNER = (228, 240, 234, 255)  # #E4F0EA
DARK_BG = (31, 43, 38, 255)  # #1F2B26
WHITE = (255, 255, 255, 255)
CLEAR = (0, 0, 0, 0)

# Geometry on the 1024 canvas, before any scaling.
PLATE_R = 205
INNER_R = 155
FINDER_HALF = 290  # half side of the viewfinder square
FINDER_ARM = 105
FINDER_STROKE = 34
WEDGE_FROM, WEDGE_TO = -90, 30  # degrees, clockwise from 3 o'clock; a third of the plate
# The portion sits inside the plate with a gap, so it reads as food, not as a clock.
WEDGE_R = 122


def draw_mark(img: Image.Image, scale: float, colors: dict) -> None:
    """Draws viewfinder, plate and portion wedge centred on the image."""
    d = ImageDraw.Draw(img)
    s = img.width / SIZE
    cx = cy = img.width / 2
    k = s * scale

    def circle(r: float, fill) -> None:
        d.ellipse([cx - r * k, cy - r * k, cx + r * k, cy + r * k], fill=fill)

    # Viewfinder corners: two rounded bars per corner.
    h, arm, w = FINDER_HALF * k, FINDER_ARM * k, FINDER_STROKE * k
    for sx in (-1, 1):
        for sy in (-1, 1):
            x0, y0 = cx + sx * h, cy + sy * h
            bars = [
                (x0, y0, x0 - sx * arm, y0),  # horizontal arm
                (x0, y0, x0, y0 - sy * arm),  # vertical arm
            ]
            for xa, ya, xb, yb in bars:
                d.line([(xa, ya), (xb, yb)], fill=colors["finder"], width=round(w))
                for px, py in ((xa, ya), (xb, yb)):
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
ANDROID_SCALE = 0.7


def main() -> None:
    # iOS / default icon: opaque, full bleed (the system rounds the corners).
    render(SIZE, PRIMARY, 1.0, LIGHT).convert("RGB").save(OUT / "icon.png")
    # iOS 18 dark and tinted appearances: transparent background, the system adds its own.
    render(SIZE, CLEAR, 1.0, DARK).save(OUT / "icon-dark.png")
    render(SIZE, CLEAR, 1.0, MONO).convert("LA").save(OUT / "icon-tinted.png")

    # Android adaptive icon layers and the themed (monochrome) layer.
    render(SIZE, CLEAR, ANDROID_SCALE, LIGHT).save(OUT / "android-icon-foreground.png")
    Image.new("RGB", (SIZE, SIZE), PRIMARY[:3]).save(OUT / "android-icon-background.png")
    render(SIZE, CLEAR, ANDROID_SCALE, MONO).save(OUT / "android-icon-monochrome.png")

    # Web favicon.
    render(48, PRIMARY, 1.0, LIGHT).convert("RGB").save(OUT / "favicon.png")


if __name__ == "__main__":
    main()
