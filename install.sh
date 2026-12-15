#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "$0")"
if [ "$#" -gt 1 ] || { [ "$#" = 1 ] && [ "$1" != --offline ] && [ "$1" != --travel ] && [ "$1" != --timezone ]; }; then
    echo 'Usage: bash install.sh [--offline | --travel | --timezone]' >&2
    exit 2
fi
if ! gnome-shell --version | grep -q ' 46\.'; then
    echo 'Summit Live requires GNOME Shell 46.' >&2
    exit 1
fi
if [ ! -x /usr/bin/python3 ] || ! command -v gnome-extensions >/dev/null; then
    echo 'Install Python 3 and the GNOME Extensions CLI first.' >&2
    exit 1
fi
if [ ! -f ./summit@local.shell-extension.zip ]; then
    ./build.sh
    cd dist
fi

ext="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/summit@local"
update=no
city=""
if [ -d "$ext" ]; then
    update=yes
    # Earlier releases kept the chosen location in the extension directory.
    city=$(cat "$ext/city.json" 2>/dev/null || true)
    gnome-extensions install --force ./summit@local.shell-extension.zip
else
    gnome-extensions install ./summit@local.shell-extension.zip
fi

export GSETTINGS_SCHEMA_DIR="$ext/schemas"
if [ "${1:-}" = --offline ]; then
    gsettings set org.gnome.shell.extensions.summit offline true
    echo 'Offline mode is on. You can change this in Preferences.'
elif [ "${1:-}" = --timezone ]; then
    gsettings set org.gnome.shell.extensions.summit location-mode timezone
    echo 'Time zone city selected. Summit follows the desktop time zone without an IP lookup.'
elif [ "${1:-}" = --travel ]; then
    gsettings set org.gnome.shell.extensions.summit location-mode network
    echo 'Network city selected. IPWHOIS estimates your city from your public IP address.'
    if [ "$(gsettings get org.gnome.shell.extensions.summit offline)" = true ]; then
        echo 'Offline mode is still on. Turn it off in Data to allow city lookups.'
    fi
fi
if [ -n "${city:-}" ]; then
    /usr/bin/python3 - "$city" <<'PY' || echo 'Select your city in Preferences.'
import json, sys
from gi.repository import Gio, GLib

try:
    old = json.loads(sys.argv[1])
    name, lat, lon = old["name"].strip(), float(old["lat"]), float(old["lon"])
    if 0 < len(name) <= 80 and abs(lat) <= 90 and abs(lon) <= 180:
        prefs = Gio.Settings.new("org.gnome.shell.extensions.summit")
        if prefs.get_user_value("city") is None:
            prefs.set_value("city", GLib.Variant("(sdd)", (name, lat, lon)))
            Gio.Settings.sync()
except (ValueError, KeyError, TypeError, AttributeError):
    print("Select your city in Preferences.")
PY
fi

if [ "$update" = yes ]; then
    echo 'Update staged. Sign out and back in, then enable Summit Live in Extensions.'
elif gnome-extensions info summit@local >/dev/null 2>&1; then
    gnome-extensions enable summit@local
    gnome-extensions info summit@local
else
    echo 'Installed. Sign out and back in, then enable Summit Live in Extensions.'
fi
echo 'Open settings with gnome-extensions prefs summit@local'
