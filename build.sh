#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
gjs -m checks.js
mkdir -p dist
python3 - <<'PY'
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
import json
p = Path("summit@local")
out = Path("dist")
bundle = out / "summit@local.shell-extension.zip"
def write(z,path):
    info=ZipInfo(path.name)
    info.external_attr=(0o100755 if path.name=="install.sh" else 0o100644)<<16
    z.writestr(info,path.read_bytes(),compress_type=ZIP_DEFLATED)
with ZipFile(bundle, "w") as z:
    for f in sorted(p.iterdir()):
        if f.suffix in (".png",".js",".json",".py"):
            if f.suffix==".json":json.loads(f.read_text())
            if f.suffix==".py":compile(f.read_text(),f.name,"exec")
            write(z,f)
with ZipFile(out/"Summit-Live.zip","w") as z:
    for f in [bundle,Path("install.sh"),Path("README.md"),Path("Summit-weather.mp4")]:
        write(z,f)
PY
