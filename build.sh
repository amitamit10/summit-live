#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p dist
glib-compile-schemas --strict summit@local/schemas
# The fixtures include literal AM/PM strings. Only the tests use this locale.
LC_ALL=C GSETTINGS_BACKEND=memory GSETTINGS_SCHEMA_DIR="$PWD/summit@local/schemas" gjs -m checks.js
python3 -m unittest discover -s tests
pack=''
if [ "${1:-}" = --art ]; then
    pack=$(mktemp -d)
    trap 'rm -rf -- "$pack"' EXIT
    WIDTH=3840 HEIGHT=2160 CONFIG='{"layout":"art"}' OUT="$pack" gjs -m demo.js --stills
fi
python3 - "$pack" <<'PY'
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
import json
import hashlib
import shutil
import sys

src = Path("summit@local")
out = Path("dist")
bundle = out / "summit@local.shell-extension.zip"
kit = out / "Summit-Live.zip"
video = out / "Summit-weather.mp4"


def write(z, path, root=None):
    info = ZipInfo(str(path.relative_to(root)) if root else path.name)
    info.external_attr = (0o100755 if path.name == "install.sh" else 0o100644) << 16
    z.writestr(info, path.read_bytes(), compress_type=ZIP_DEFLATED)


with ZipFile(bundle, "w") as z:
    for f in sorted(src.iterdir()):
        if f.suffix in (".png", ".js", ".json", ".py"):
            if f.suffix == ".json":
                json.loads(f.read_text())
            if f.suffix == ".py":
                compile(f.read_text(), f.name, "exec")
            write(z, f, src)
    for f in sorted((src / "schemas").glob("*.gschema.xml")):
        write(z, f, src)
    write(z, src / "schemas" / "gschemas.compiled", src)

shutil.copyfile("Summit-weather.mp4", video)
with ZipFile(kit, "w") as z:
    for f in (bundle, Path("install.sh"), Path("INSTALL.md")):
        write(z, f)

items = [kit, bundle, video]
if sys.argv[1]:
    images = Path(sys.argv[1])
    archive = out / "Summit-4K.zip"
    names = {6:"Sunrise", 9:"Fog", 11:"Snow", 12:"Daylight", 14:"Rain", 17:"Twilight", 22:"Moonlight"}
    with ZipFile(archive, "w") as z:
        for hour, label in names.items():
            image = images / f"Summit-{label}.png"
            (images / f"{hour}.png").rename(image)
            write(z, image)
    items.append(archive)

with (out / "SHA256SUMS").open("w") as f:
    for item in items:
        f.write(hashlib.sha256(item.read_bytes()).hexdigest() + "  " + item.name + "\n")
PY
