"""Build the ink landscape and a tile of washi grain. No downloads or runtime dependencies."""

import math
import random
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent / "summit@local"
W, H = 3840, 2160
LAKE = 1460
rng = np.random.default_rng(593)
random.seed(593)
r, u = random.randint, random.uniform
canvas = Image.new("RGBA", (W, H))
pen = ImageDraw.Draw(canvas)
xs = np.arange(W)


def outline(points, roughness=18, texture=0.60):
    y = np.interp(xs, *zip(*points))
    for n in (24, 51, 97, 191, 377, 711, 1493, 2881):
        y += np.interp(
            xs, np.linspace(0, W, n), rng.normal(0, roughness * (24 / n) ** texture, n)
        )
    return y.astype(int)


def fir(draw, x, y, h, color, lean=0):
    """A tapered fir made of asymmetric, broken boughs."""
    stem = max(1, int(h / 44))
    draw.line((x, y, x + lean, y - h), fill=color, width=stem)
    for side in (-1, 1):
        k = 0.055
        while k < 0.97:
            radius = side * max(1, (0.022 + 0.16 * k) * h * u(0.66, 1.2))
            ax = x + lean * (1 - k)
            ay = y - h * (1 - k)
            run = h * (0.035 + 0.068 * k) * u(0.5, 1.3)
            draw.polygon(
                [
                    (ax, ay - run),
                    (ax + radius * 0.5, ay - run * 0.16),
                    (ax + radius, ay),
                    (ax + radius * 0.67, ay + run * 0.08),
                    (ax + radius * 0.40, ay + run * 0.48),
                    (ax - side * stem, ay + run * 0.30),
                ],
                fill=color,
            )
            if h > 64:
                for _ in range(4):
                    t = u(0.33, 1)
                    top = ay + run * (t - 0.83) * 0.5
                    draw.line(
                        (
                            ax + radius * t * 0.82,
                            top - 1,
                            ax + radius * t,
                            top + run * u(0.02, 0.48),
                        ),
                        fill=color,
                        width=stem,
                    )
            k += u(0.025, 0.084)


def forest(positions, tint, size, density):
    for x, y in enumerate(positions):
        if y < H + size and random.random() < density:
            height = int(size * u(0.36, 1.25) * (1 + math.sin(x * 0.039) * 0.16))
            fir(pen, x, y + height * 0.17, height, tint, round(height * u(-0.04, 0.04)))


def ridge(points, tint, rough, trees=0, density=0.16):
    positions = outline(points, rough)
    pen.polygon([(0, H), *zip(xs.tolist(), positions.tolist()), (W, H)], fill=tint)
    if trees:
        forest(positions, tint, trees, density)
    return positions


def haze(y, depth, color, max_alpha):
    """Mist is clipped to the already painted ink, including gaps between trees."""
    a = np.clip((np.arange(H) - y + depth) / depth, 0, 1) ** 1.35
    fade = Image.new("RGBA", canvas.size, color)
    mask = Image.fromarray((a[:, None] * max_alpha).astype("uint8")).resize(canvas.size)
    fade.putalpha(mask)
    alpha = canvas.getchannel("A")
    canvas.alpha_composite(fade)
    canvas.putalpha(alpha)


ridge(
    [
        (0, 1104),
        (191, 1220),
        (720, 1421),
        (1220, 1460),
        (1640, 1290),
        (1880, 1120),
        (2000, 1180),
        (2340, 940),
        (2490, 1030),
        (2740, 885),
        (2975, 1070),
        (3160, 1000),
        (3380, 1130),
        (3690, 810),
        (3840, 775),
    ],
    "#95a59d",
    24,
)
haze(1320, 420, "#f6dfb9", 230)
ridge(
    [
        (0, 1290),
        (390, 1420),
        (1050, 1510),
        (1680, 1360),
        (2150, 1110),
        (2290, 1245),
        (2640, 1090),
        (2870, 1150),
        (3000, 1260),
        (3470, 1000),
        (3690, 1050),
        (3840, 883),
    ],
    "#637f7a",
    16,
    14,
    0.3,
)
haze(1440, 345, "#fbedcf", 195)
ridge(
    [
        (0, 1320),
        (460, 1590),
        (1465, 1500),
        (1790, 1390),
        (1960, 1190),
        (2200, 1250),
        (2520, 1380),
        (2850, 1240),
        (3030, 1295),
        (3260, 1170),
        (3840, 1010),
    ],
    "#466963",
    13,
    24,
    0.24,
)
haze(1475, 245, "#efe4c6", 155)
ridge(
    [
        (0, 1470),
        (1000, 1690),
        (1600, 1300),
        (1930, 1340),
        (2250, 1490),
        (2650, 1430),
        (2830, 1520),
        (3220, 1310),
        (3490, 1290),
        (3840, 1160),
    ],
    "#2b504d",
    10,
    38,
    0.27,
)
haze(1500, 200, "#cccfaf", 112)
# A continuous horizon lets the renderer light the water from behind the print.
pen.rectangle((0, LAKE, W, H), fill=(0, 0, 0, 0))
for left, right, top, depth in [
    (0, 2330, 1515, 108),
    (3020, 3840, 1510, 152),
    (0, 2070, 1570, 160),
    (3180, 3840, 1600, 160),
]:
    t = np.linspace(0, 1, right - left)
    z = top - depth * ((1 - t) if left < 2400 else t) ** 0.82
    y = (z + np.interp(t, np.linspace(0, 1, 26), rng.normal(0, 4, 26))).astype(int)
    pen.polygon(
        [(left, top), *zip(range(left, right), y.tolist()), (right, top)], "#244747"
    )
    for i in range(len(y)):
        if r(0, 3) == 0:
            fir(
                pen,
                left + i,
                y[i] + 4,
                r(9, max(10, int((top - y[i]) * 0.32))),
                "#244747",
            )
    for _ in range(140):
        x = r(left, right - 20)
        y0 = top + r(1, 23)
        pen.line((x, y0, x + r(2, 62), y0), fill="#506c65", width=1)
ridge(
    [
        (0, 1530),
        (370, 1480),
        (1030, 1760),
        (1530, 1640),
        (1870, 1710),
        (2280, 1640),
        (2600, 1780),
        (3270, 1670),
        (3510, 1460),
        (3840, 1345),
    ],
    "#1b4042",
    16,
    72,
    0.22,
)
haze(1840, 250, "#708d7c", 72)
ridge(
    [
        (0, 1490),
        (470, 1640),
        (950, 1810),
        (1390, 1840),
        (1880, 1980),
        (2210, 1820),
        (2520, 1890),
        (2990, 1790),
        (3500, 1630),
        (3840, 1450),
    ],
    "#153137",
    16,
    125,
    0.14,
)
ridge(
    [
        (0, 1870),
        (540, 1970),
        (1090, 2010),
        (1660, 2220),
        (2370, 2020),
        (2800, 1990),
        (3350, 1890),
        (3840, 1700),
    ],
    "#0b2229",
    14,
    188,
    0.07,
)
edge = ridge(
    [
        (0, 1990),
        (250, 2050),
        (790, 2260),
        (2380, 2340),
        (2810, 2180),
        (3380, 2130),
        (3750, 1920),
        (3840, 1880),
    ],
    "#081b20",
    10,
    246,
    0.05,
)
for x, height in [
    (22, 532),
    (130, 410),
    (250, 520),
    (365, 351),
    (480, 257),
    (3500, 380),
    (3640, 520),
    (3780, 530),
]:
    fir(pen, x, edge[x] + 50, height, "#081b20", r(-13, 13))

# A seamless low-contrast texture is tiled by Cairo. Keep the large silhouette
# free from random pixels so it compresses well even on high-resolution screens.
art = canvas.crop((0, 720, W, H)).resize((1920, 720), Image.Resampling.LANCZOS)
art.save(ROOT / "ridges.png", optimize=True)
tile = rng.normal(0, 1, (192, 192))
grain = np.zeros((192, 192, 4), dtype="uint8")
grain[:, :, :3] = np.where(tile[:, :, None] > 0, 255, 0)
grain[:, :, 3] = np.clip(abs(tile) * 6, 0, 18).astype("uint8")
Image.fromarray(grain).save(ROOT / "grain.png", optimize=True)

# A separate, transparent mountain pass lets the clock sit between two ridges.
# Its treeline crosses the bottoms of the digits. The same alpha channel masks
# the live clock, so the artwork never needs repainting for a minute tick.
rng = np.random.default_rng(925)
random.seed(925)
canvas = Image.new("RGBA", (W, H))
pen = ImageDraw.Draw(canvas)
ridge(
    [
        (0, 776),
        (190, 946),
        (318, 1028),
        (470, 1045),
        (681, 1120),
        (836, 1050),
        (986, 1004),
        (1100, 1084),
        (1220, 1073),
        (1390, 1029),
        (1460, 1039),
        (1620, 1130),
        (1870, 1225),
        (2060, 1385),
    ],
    "#99aba1",
    12,
    12,
    0.18,
)
haze(1300, 305, "#f3dfc0", 242)
ridge(
    [
        (0, 845),
        (120, 971),
        (246, 992),
        (419, 1050),
        (590, 1105),
        (740, 1208),
        (874, 1219),
        (985, 1140),
        (1120, 1190),
        (1300, 1125),
        (1435, 1074),
        (1510, 1057),
        (1740, 1192),
        (2060, 1320),
    ],
    "#6f8982",
    11,
    24,
    0.25,
)
haze(1388, 318, "#efe0c0", 234)
ridge(
    [
        (0, 990),
        (155, 1040),
        (295, 1072),
        (470, 1061),
        (660, 1140),
        (850, 1300),
        (1160, 1340),
        (1400, 1286),
        (1580, 1240),
        (1800, 1340),
    ],
    "#54756f",
    12,
    44,
    0.27,
)
haze(1430, 305, "#e9dbb8", 236)
# The right edge and foot meet terrain that is already fully opaque.
pass_art = canvas.crop((0, 680, 2016, 1460)).resize(
    (1008, 390), Image.Resampling.LANCZOS
)
pass_art.save(ROOT / "pass.png", optimize=True)

# A small foreground print in meter coordinates. The outer trees can climb
# up the sides. Only short tips are allowed between the values and their bars.
random.seed(890)
canvas = Image.new("RGBA", (1200, 540))
pen = ImageDraw.Draw(canvas)
for x, top in [
    (-111, 112),
    (-66, 40),
    (-15, 173),
    (48, 270),
    (98, 245),
    (178, 276),
    (217, 205),
    (257, 180),
    (292, 233),
    (326, 254),
    (412, 260),
    (499, 217),
    (548, 192),
    (579, 243),
    (646, 241),
    (688, 263),
    (749, 231),
    (802, 197),
    (848, 176),
    (907, 77),
    (968, 144),
]:
    fir(pen, x + 172, 541, 541 - top, "#ffffff", r(-9, 9))
for x in range(8, 1200, 7):
    fir(pen, x, 548, r(138, 261), "#ffffff", r(-6, 6))
# Fade into the existing forest on the sides and at the roots.
alpha = np.array(canvas.getchannel("A"), dtype=float)
alpha *= np.interp(np.arange(1200), [0, 110, 1080, 1199], [0, 1, 1, 0])
alpha *= np.interp(np.arange(540), [365, 539], [1, 0])[:, None]
mask = Image.fromarray(alpha.astype("uint8")).resize(
    (600, 270), Image.Resampling.LANCZOS
)
pines = Image.new("LA", mask.size, (0, 0))
pines.putalpha(mask)
pines.save(ROOT / "pines.png", optimize=True)
