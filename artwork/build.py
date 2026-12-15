"""Regenerate the portable flight atlas with rustc and Pillow."""

from io import BytesIO
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory

from PIL import Image

root = Path(__file__).resolve().parents[1]
source = root / "artwork" / "flight.rs"

with TemporaryDirectory() as tmp:
    compiler = Path(tmp) / "flight"
    run(["rustc", "--test", source, "-o", compiler], check=True)
    run([compiler], check=True)
    run(["rustc", "-O", source, "-o", compiler], check=True)
    data = run([compiler], check=True, capture_output=True).stdout
    alpha = Image.open(BytesIO(data))
    sheet = Image.new("RGBA", alpha.size, "#112932")
    sheet.putalpha(alpha)
    sheet.save(root / "summit@local" / "flight.png", optimize=True)
