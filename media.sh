#!/usr/bin/env bash
# Rebuild the GitHub preview and demo using the same scene as Preferences.
set -euo pipefail
cd "$(dirname "$0")"
export LC_ALL=C
ffmpeg=${FFMPEG:-ffmpeg}
mkdir -p preview
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
OUT="$tmp" WIDTH=1440 HEIGHT=810 gjs -m demo.js --stills --tour
python3 - "$tmp" <<'PY'
from pathlib import Path
from PIL import Image
import sys
for frame in Path(sys.argv[1]).glob("*.png"):
    with Image.open(frame) as img:
        img.save(Path("preview") / (frame.stem + ".webp"), quality=93, method=6)
PY
# A complete 24-second contour cycle. Omit seconds so the loop has no clock jump.
WIDTH=1120 HEIGHT=630 FPS=10 DURATION=24 SCENES=1 CONFIG='{"seconds":false}' gjs -m demo.js |
    "$ffmpeg" -loglevel error -y -f image2pipe -framerate 10 -vcodec png -i - \
      -an -c:v libwebp_anim -quality 86 -loop 0 "$tmp/day.webp"
cp "$tmp/day.webp" preview/summit.webp
WIDTH=1920 HEIGHT=1080 FPS=20 DURATION=3 gjs -m demo.js --tour |
    "$ffmpeg" -loglevel error -y -f image2pipe -framerate 20 -vcodec png -i - \
      -pix_fmt yuv420p -c:v libx264 -crf 16 -threads 4 -movflags +faststart "$tmp/demo.mp4"
cp "$tmp/demo.mp4" Summit-weather.mp4
