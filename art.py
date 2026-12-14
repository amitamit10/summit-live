import math, random, numpy as np
from PIL import Image, ImageDraw

W, H = 3840, 2160
sky = "#f4e9d3"
ink = "#162e33"
red = "#b03824"
im = Image.new("RGB", (W, H), sky)
d = ImageDraw.Draw(im)
random.seed(125)
r = random.randint
rng = np.random.default_rng(4)


def tree(x, y, h, c):
    d.line((x, y, x, y - h), c, max(1, h // 32))
    for i in range(4, 17):
        k = h * i / 16
        for sign in (-1, 1):
            z = sign * k * random.uniform(0.10, 0.24)
            d.polygon(
                [(x, y - h + k * 0.62), (x + z, y - h + k), (x, y - h + k * 0.94)], c
            )


def ridge(points, c, rough, trees=0):
    xs = np.arange(W)
    ys = np.interp(xs, *zip(*points))
    for segments in [32, 64, 128, 256, 512, 1024, 2048, 3840]:
        ys += np.interp(
            xs,
            np.linspace(0, W, segments),
            rng.normal(0, rough * (32 / segments) ** 0.53, segments),
        )
    d.polygon([(0, H), *zip(xs.tolist(), ys.astype(int).tolist()), (W, H)], c)
    if trees:
        for x in range(W):
            if r(0, max(4, trees // 8)) == 0:
                h = r(trees // 4, trees)
                tree(x, ys[x] + h * 0.16, h, c)


sx, sy, R = 2770, 818, 553
d.ellipse((sx - R, sy - R, sx + R, sy + R), "#d6472e")
for i in range(36):
    y = sy + r(110, 410)
    x = sx + r(-800, 420)
    d.polygon([(x, y), (x + r(90, 620), y), (x + 24, y + r(1, 10))], sky)
ridge(
    [
        (0, 1500),
        (430, 1390),
        (970, 1460),
        (1660, 1290),
        (2080, 1060),
        (2330, 1100),
        (2590, 893),
        (2750, 1025),
        (2910, 1000),
        (3200, 1160),
        (3840, 735),
    ],
    "#b9b7a6",
    22,
)
ridge(
    [
        (0, 1460),
        (520, 1590),
        (1050, 1420),
        (1520, 1460),
        (1870, 1250),
        (2120, 1280),
        (2600, 1080),
        (3020, 1290),
        (3420, 1020),
        (3840, 985),
    ],
    "#87918a",
    20,
    21,
)
ridge(
    [
        (0, 1530),
        (520, 1620),
        (1120, 1550),
        (1950, 1410),
        (2360, 1310),
        (2900, 1440),
        (3440, 1200),
        (3840, 970),
    ],
    "#506665",
    20,
    55,
)
ridge(
    [
        (0, 1480),
        (550, 1690),
        (1270, 1770),
        (2090, 1630),
        (2810, 1440),
        (3120, 1500),
        (3840, 1210),
    ],
    "#2e494d",
    22,
    100,
)
ridge(
    [(0, 1740), (550, 1830), (1260, 2020), (1970, 1900), (2960, 1650), (3840, 1420)],
    "#132c32",
    19,
    180,
)
ridge(
    [(0, 1850), (450, 1970), (1400, 2260), (2380, 2020), (3370, 1870), (3840, 1740)],
    "#0b2127",
    16,
    290,
)


# Keep only the visible mountain strip, with transparency above the ridges.
pixels = np.array(im)
alpha = np.where((pixels[:, :, 0] == 244) | (pixels[:, :, 0] == 214), 0, 255).astype(
    "uint8"
)
for i in range(0, H, 120):
    patch = pixels[i : i + 120]
    patch[:] = np.clip(
        patch.astype("int16") + rng.normal(0, 7, (*patch.shape[:2], 1)).astype("int16"),
        0,
        255,
    )
art = Image.fromarray(pixels)
art.putalpha(Image.fromarray(alpha))
art.crop((0, 720, W, H)).resize((1920, 720), Image.Resampling.LANCZOS).save(
    "summit@local/ridges.png"
)
