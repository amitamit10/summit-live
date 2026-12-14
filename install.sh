#!/usr/bin/env bash
set -eu
cd -- "$(dirname -- "$0")"
if ! gnome-shell --version | grep -q ' 46\.'; then
    echo 'Summit Live requires GNOME Shell 46.'
    exit 1
fi
if [ ! -f ./summit@local.shell-extension.zip ]; then
    ./build.sh
    cd dist
fi
if [ -d "${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/summit@local" ]; then
    gnome-extensions install --force ./summit@local.shell-extension.zip
    echo 'Update staged. Sign out and back in, then enable Summit Live in Extensions.'
    exit 0
fi
gnome-extensions install ./summit@local.shell-extension.zip
if gnome-extensions info summit@local >/dev/null 2>&1; then
    gnome-extensions enable summit@local
    gnome-extensions info summit@local
else
    echo 'Installed. Sign out and back in, then enable Summit Live in Extensions.'
fi
