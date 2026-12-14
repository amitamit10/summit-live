#!/bin/bash
# Launch only a disposable GNOME session. Never modify the signed-in desktop.
set -eu
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
cleanup() { sleep 1; if ! mountpoint -q "$tmp/run/doc"; then rm -rf -- "$tmp"; fi; }
trap cleanup EXIT
export HOME="$tmp" XDG_RUNTIME_DIR="$tmp/run" XDG_DATA_HOME="$tmp/data" XDG_CACHE_HOME="$tmp/cache" XDG_CONFIG_HOME="$tmp/config" GSETTINGS_BACKEND=keyfile LIBGL_ALWAYS_SOFTWARE=1
unset WAYLAND_DISPLAY DISPLAY DBUS_SESSION_BUS_ADDRESS
ext="$tmp/data/gnome-shell/extensions/summit@local"
mkdir -pm700 "$tmp/run" "$tmp/cache" "$ext"
cp -r "${1:-summit@local}/." "$ext/"
# Supply deterministic inputs in the test copy. Include all ordinary timers.
if [ -d "$ext/schemas" ]; then glib-compile-schemas --strict "$ext/schemas"; fi
python3 bench/fixture.py "$ext"
if [ "${SUMMIT_PROFILE:-}" = matched ]; then
    python3 bench/match_rate.py "$ext"
elif [ "${SUMMIT_PROFILE:-}" = eco ]; then
    GSETTINGS_SCHEMA_DIR="$ext/schemas" gsettings set org.gnome.shell.extensions.summit motion eco
fi
LC_ALL=C dbus-run-session -- bash -ec '
gsettings set org.gnome.shell enabled-extensions "[\"summit@local\"]"
gnome-shell --headless --virtual-monitor 1920x1080 --wayland --no-x11 >"$HOME/test.log" 2>&1 &
pid=$!
trap "kill $pid || true" EXIT
sleep 6
if [ "${SUMMIT_SCENE:-day}" = covered ]; then
    WAYLAND_DISPLAY=wayland-0 GDK_BACKEND=wayland /usr/bin/python3 bench/cover.py &
    cover=$!
    sleep 3
    kill -0 "$cover"
fi
sleep 1
gnome-extensions info summit@local | grep -q "State: ACTIVE" || { cat "$HOME/test.log" >&2; exit 1; }
if [ -n "${SUMMIT_PROFILE:-}" ]; then
    case "$SUMMIT_SCENE/$SUMMIT_PROFILE" in
        covered/*) expected=0 ;;
        night/v3|night/matched) expected=250 ;;
        night/v4) expected=500 ;;
        night/eco) expected=1000 ;;
        */v3|*/matched) expected=83 ;;
        */v4) expected=100 ;;
        */eco) expected=200 ;;
    esac
    test "$(cat "$HOME/cadence")" = "$expected" || {
        echo "Incorrect cadence for $SUMMIT_SCENE/$SUMMIT_PROFILE" >&2; exit 1;
    }
fi
python3 bench/measure.py "$pid" >"$HOME/result"
gnome-extensions disable summit@local
sleep 1
gnome-extensions info summit@local | grep -q INACTIVE
if grep -E "JS ERROR|Gjs-CRITICAL|JS CRITICAL" "$HOME/test.log" >&2; then exit 1; fi
' >/dev/null 2>"$tmp/session.log" || { tail -25 "$tmp/session.log" >&2; tail -20 "$tmp/test.log" >&2; exit 1; }
cat "$tmp/result"
