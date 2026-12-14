#!/bin/bash
# Launch only a disposable GNOME session. Never modify the signed-in desktop.
set -eu
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
export HOME="$tmp" XDG_RUNTIME_DIR="$tmp/run" XDG_DATA_HOME="$tmp/data" XDG_CACHE_HOME="$tmp/cache" XDG_CONFIG_HOME="$tmp/config" GSETTINGS_BACKEND=keyfile LIBGL_ALWAYS_SOFTWARE=1
unset WAYLAND_DISPLAY DISPLAY DBUS_SESSION_BUS_ADDRESS
ext="$tmp/data/gnome-shell/extensions/summit@local"
mkdir -pm700 "$tmp/run" "$tmp/cache" "$ext"
cp -r "${1:-summit@local}/." "$ext/"
# Supply deterministic inputs in the test copy. Include all ordinary timers.
python3 bench/fixture.py "$ext"
dbus-run-session -- bash -ec '
gsettings set org.gnome.shell enabled-extensions "[\"summit@local\"]"
gnome-shell --headless --virtual-monitor 1920x1080 --wayland --no-x11 >"$HOME/test.log" 2>&1 &
pid=$!
trap "kill $pid || true" EXIT
sleep 7
gnome-extensions info summit@local | grep -q ACTIVE || { cat "$HOME/test.log" >&2; exit 1; }
python3 bench/measure.py "$pid"
gnome-extensions disable summit@local
sleep 1
gnome-extensions info summit@local | grep -q INACTIVE
if grep -E "JS ERROR|JS CRITICAL" "$HOME/test.log" >&2; then exit 1; fi
' 2>"$tmp/session.log" || { tail -25 "$tmp/session.log" >&2; tail -20 "$tmp/test.log" >&2; exit 1; }
