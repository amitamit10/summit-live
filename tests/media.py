"""Check the public WebP loop and the nine scenes in the release film."""

import os
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageChops, ImageStat

ROOT = Path(__file__).resolve().parents[1]
GALLERY = ROOT / "preview"
FILM = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "Summit-weather.mp4"
STILLS = ("6", "9", "11", "12", "14", "conditions", "17", "22", "travel")


def changes(first, last, rect, threshold):
    diff = ImageChops.difference(first.crop(rect), last.crop(rect)).convert("L")
    return sum(diff.histogram()[threshold:])


def loop():
    with Image.open(GALLERY / "summit.webp") as frames:
        assert frames.n_frames == 240 and frames.info["loop"] == 0
        assert frames.size == (1120, 630)
        frames.seek(0)
        first = frames.convert("RGB")
        frames.seek(20)
        moving = frames.convert("RGB")
        assert (
            changes(first, moving, (568, 121, 863, 248), 28) > 80
        ), "Flock is stationary"
        assert (
            changes(first, moving, (0, 0, 1120, 83), 4) > 80
        ), "Contours are stationary"
        frames.seek(239)
        frames.load()
        assert frames.info["timestamp"] + frames.info["duration"] == 24000


def film():
    with tempfile.TemporaryDirectory() as folder:
        # Extract two frames per shot, plus the very last frame. Keeping the
        # video at its original resolution also checks for letterboxing errors.
        subprocess.run(
            [
                os.environ.get("FFMPEG", "ffmpeg"),
                "-loglevel",
                "error",
                "-threads",
                "3",
                "-i",
                FILM,
                "-an",
                "-vf",
                r"select=not(mod(n\,60))+eq(mod(n\,60)\,40)+eq(n\,539)",
                "-fps_mode",
                "passthrough",
                "-threads",
                "3",
                Path(folder) / "%02d.png",
            ],
            check=True,
        )
        samples = sorted(Path(folder).glob("*.png"))
        assert len(samples) == 2 * len(STILLS) + 1, "Expected 540 frames"
        for i, name in enumerate(STILLS):
            with (
                Image.open(GALLERY / (name + ".webp")) as still,
                Image.open(samples[2 * i]) as first,
                Image.open(samples[2 * i + 1]) as later,
            ):
                assert still.size == (1440, 810)
                assert first.size == later.size == (1920, 1080)
                # Changing wing positions, glints, antialiasing and 4:2:0
                # compression are expected. The larger composition must match.
                a, b = (
                    im.convert("RGB").resize((720, 405), Image.Resampling.LANCZOS)
                    for im in (still, first)
                )
                delta = ImageStat.Stat(ImageChops.difference(a, b)).mean
                assert max(delta) < 8, (name, delta)
                assert changes(first, later, (0, 0, 1920, 825), 6) > 150, (
                    "Static shot " + name
                )
                if name in ("14", "11"):
                    assert changes(first, later, (1080, 45, 1890, 815), 14) > 900, (
                        "No precipitation " + name
                    )


if __name__ == "__main__":
    loop()
    film()
    print(
        "Verified the 24-second animated loop, all nine video scenes and their gallery images."
    )
