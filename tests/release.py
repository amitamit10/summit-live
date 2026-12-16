"""Verify the four release downloads, including the nested GNOME package."""

import hashlib
import json
import struct
import sys
from pathlib import Path
from zipfile import ZipFile

root = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("dist")
checks = dict(
    reversed(line.split("  ", 1))
    for line in (root / "SHA256SUMS").read_text().splitlines()
)
extension = "summit@local.shell-extension.zip"
archive = "Summit-4K.zip"
kit = "Summit-Live.zip"
demo = "Summit-weather.mp4"
assert set(checks) == {extension, archive, kit, demo}
for name, digest in checks.items():
    with (root / name).open("rb") as f:
        assert hashlib.file_digest(f, "sha256").hexdigest() == digest, name
with ZipFile(root / kit) as z:
    assert set(z.namelist()) == {extension, "install.sh", "INSTALL.md"}
    assert z.read(extension) == (root / extension).read_bytes()
    assert z.read("install.sh") == Path("install.sh").read_bytes()
    assert z.read("INSTALL.md") == Path("INSTALL.md").read_bytes()
    assert (z.getinfo("install.sh").external_attr >> 16) & 0o100

with ZipFile(root / extension) as z:
    base = Path("summit@local")
    names = z.namelist()
    assert len(names) == len(set(names))
    required = {
        "metadata.json",
        "prefs.js",
        "extension.js",
        "weather.py",
        "refresh.py",
        "ridges.png",
        "pass.png",
        "pines.png",
        "flight.png",
        "travel.js",
        "mirrors.js",
        "widgets.js",
        "telemetry.js",
        "grain.png",
        "schemas/gschemas.compiled",
        "schemas/org.gnome.shell.extensions.summit.gschema.xml",
    }
    assert required.issubset(names)
    metadata = json.loads(z.read("metadata.json"))
    assert metadata["version"] == 7 and metadata["version-name"] == "5.1.1"
    for name in names:
        assert not name.startswith(("/", ".")) and ".." not in name
        assert name.endswith((".js", ".json", ".py", ".xml", ".png", ".compiled"))
        if name.endswith(".compiled"):
            assert z.read(name)
        else:
            assert z.read(name) == (base / name).read_bytes(), name

with ZipFile(root / archive) as z:
    labels = ["Sunrise", "Fog", "Daylight", "Rain", "Snow", "Twilight", "Moonlight"]
    assert set(z.namelist()) == {f"Summit-{item}.png" for item in labels}
    for name in z.namelist():
        png = z.read(name)
        assert png[:8] == b"\x89PNG\r\n\x1a\n"
        assert struct.unpack(">II", png[16:24]) == (3840, 2160)
assert (root / demo).read_bytes() == Path(demo).read_bytes()
print("Verified SHA-256, package contents, source parity and seven 4K PNGs.")
