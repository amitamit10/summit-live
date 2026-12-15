#!/usr/bin/env bash
# Install, exercise and remove a copy in a new home, bus and headless Shell.
set -euo pipefail
cd "$(dirname "$0")/.."
export SUMMIT_STRESS=no
if [ "${1:-}" = --stress ]; then
    export SUMMIT_STRESS=yes
    shift
fi
if [ $# = 0 ]; then ./build.sh; fi
kit="${1:-dist/Summit-Live.zip}"
tmp=$(mktemp -d)
cleanup(){
    if ! mountpoint -q "$tmp/run/doc"; then rm -rf -- "$tmp"; fi
}
trap cleanup EXIT
export HOME="$tmp" XDG_RUNTIME_DIR="$tmp/run" XDG_DATA_HOME="$tmp/data" XDG_CACHE_HOME="$tmp/cache" XDG_CONFIG_HOME="$tmp/config"
export GSETTINGS_BACKEND=keyfile LIBGL_ALWAYS_SOFTWARE=1 LC_ALL=C
unset WAYLAND_DISPLAY DISPLAY DBUS_SESSION_BUS_ADDRESS
mkdir -pm700 "$tmp/run" "$tmp/cache" "$tmp/config" "$tmp/data" "$tmp/kit"
export SUMMIT_TEST_COVER="$PWD/bench/cover.py"
unzip -q "$kit" -d "$tmp/kit"
dbus-run-session -- bash -ec '
ext="$XDG_DATA_HOME/gnome-shell/extensions/summit@local"
bash "$HOME/kit/install.sh" --offline
test -f "$ext/schemas/gschemas.compiled"
export GSETTINGS_SCHEMA_DIR="$ext/schemas"
sch=org.gnome.shell.extensions.summit
gsettings get $sch offline | grep -q true
gsettings get $sch location-mode | grep -q manual
echo "{\"name\":\"Kyoto\",\"lat\":35.01,\"lon\":135.76}" > "$ext/city.json"
bash "$HOME/kit/install.sh"
gsettings get $sch city | grep Kyoto
echo "{\"name\":\"Osaka\",\"lat\":34.7,\"lon\":135.50}" > "$ext/city.json"
bash "$HOME/kit/install.sh"
gsettings get $sch city | grep Kyoto
bash "$HOME/kit/install.sh" --travel
gsettings get $sch location-mode | grep -q network
gsettings get $sch offline | grep -q true
bash "$HOME/kit/install.sh" --timezone
gsettings get $sch location-mode | grep -q timezone
gsettings get $sch offline | grep -q true
gsettings reset $sch location-mode
if bash "$HOME/kit/install.sh" --offline --travel; then exit 1; fi
if bash "$HOME/kit/install.sh" --timezone --travel; then exit 1; fi
if bash "$HOME/kit/install.sh" --unknown; then exit 1; fi
gsettings get $sch city | grep Kyoto
unset GSETTINGS_SCHEMA_DIR
# Inject fixed weather and test assertions only in the isolated copy.
python3 bench/fixture.py "$ext"
if [ "$SUMMIT_STRESS" = yes ]; then
    export SUMMIT_SCENE=rain
    cp tests/stress.js "$ext/gnome.js"
    monitors=(--virtual-monitor 3840x2160)
    attempts=480
else
    # Exercise the real idle and wake notifications with a short threshold in the test copy.
    sed -i "s/120000/1400/g" "$ext/power.js"
    cp tests/gnome.js "$ext/gnome.js"
    monitors=(--virtual-monitor 1920x1080 --virtual-monitor 1080x1920)
    attempts=160
fi
cp tests/city_fixture.py "$ext/weather.py"
sed -i "1iimport {run} from \"./gnome.js\";" "$ext/extension.js"
sed -i "/^  enable() {/a\    run(this);" "$ext/extension.js"
# Confirm the real GNOME settings host makes it through UI construction.
sed -i "1iimport GLib from \"gi://GLib\";" "$ext/prefs.js"
sed -i "/preferences(window, this.getSettings(), this.path);/a\    GLib.file_set_contents(GLib.get_home_dir()+\"/prefs-opened\", \"ready\");" "$ext/prefs.js"
gsettings set org.gnome.shell enabled-extensions "[\"summit@local\"]"
export WAYLAND_DISPLAY=wayland-0 GDK_BACKEND=wayland
gnome-shell --headless "${monitors[@]}" --wayland --no-x11 >"$HOME/test.log" 2>&1 &
pid=$!
trap "kill $pid || true" EXIT
for round in $(seq 1 "$attempts"); do
    if [ -f "$HOME/suite" ]; then break; fi
    kill -0 "$pid"
    sleep .25
done
grep -q passed "$HOME/suite"
gnome-extensions info summit@local | grep -q "State: ACTIVE"
gnome-extensions prefs summit@local
for round in $(seq 1 24); do
    if [ -f "$HOME/prefs-opened" ]; then break; fi
    sleep .25
done
grep -q ready "$HOME/prefs-opened"
gnome-extensions disable summit@local
sleep .5
gnome-extensions info summit@local | grep -q "State: INACTIVE"
gnome-extensions enable summit@local
sleep 1
gnome-extensions info summit@local | grep -q "State: ACTIVE"
gnome-extensions disable summit@local
sleep 1
gnome-extensions info summit@local | grep -q "State: INACTIVE"
if grep -E "JS ERROR|Gjs-CRITICAL|JS CRITICAL" "$HOME/test.log"; then exit 2; fi
' >"$tmp/client.log" 2>&1 || {
    tail -20 "$tmp/client.log" >&2
    tail -45 "$tmp/test.log" >&2 || true
    exit 1
}
grep -E 'Summit check passed|Summit stress' "$tmp/test.log"
if grep -E "JS ERROR|Gjs-CRITICAL|JS CRITICAL" "$tmp/client.log"; then exit 2; fi
echo 'Isolated install, upgrade, display tests, preferences and lifecycle passed.'
