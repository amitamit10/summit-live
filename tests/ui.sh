#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
temp=$(mktemp -d)
cleanup(){ if ! mountpoint -q "$temp/run/doc"; then rm -rf -- "$temp"; fi; }
trap cleanup EXIT
export SUMMIT_TEST_ROOT="$temp" HOME="$temp" XDG_RUNTIME_DIR="$temp/run" XDG_CACHE_HOME="$temp/cache" XDG_CONFIG_HOME="$temp/config" GSETTINGS_BACKEND=memory
export GSETTINGS_SCHEMA_DIR="$PWD/summit@local/schemas" GSK_RENDERER=cairo
mkdir -pm700 "$XDG_RUNTIME_DIR" "$XDG_CACHE_HOME" "$XDG_CONFIG_HOME"
glib-compile-schemas --strict "$GSETTINGS_SCHEMA_DIR"
gjs -m tests/cache.js
LC_ALL=C gjs -m tests/depth.js
LC_ALL=C gjs -m tests/timezones.js
gjs -m tests/travel.js
xvfb-run -a dbus-run-session -- gjs -m tests/preferences.js --export "$@"
if [ "${1:-}" = --network ]; then
    gjs -m tests/feeds.js --network
    python3 tests/location.py --network
fi
