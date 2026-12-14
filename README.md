# Summit Live

A living landscape for **GNOME Shell 46**. The sun moves with local daylight, the mountains change color at dusk, and wind changes the angle of the rain. The clock, CPU, memory and battery readings come from your desktop.

[Download the installer kit](https://github.com/amitamit10/summit-live/releases/latest/download/Summit-Live.zip) · [Watch the demo](https://github.com/amitamit10/summit-live/releases/latest/download/Summit-weather.mp4) · [Performance measurements](BENCHMARKS.md)

| Sunrise | Midday |
|---|---|
| ![Warm sunrise](preview/6.png) | ![Daylight and flying birds](preview/12.png) |
| **Rain** | **Night** |
| ![Wind and rain](preview/14.png) | ![Moonlight and stars](preview/22.png) |

The previews use simulated weather and sample readings. The wallpaper renders directly in GNOME Shell. There is no video player or always-running helper process.

## Install or update

Designed for Zorin OS 18 with GNOME Shell 46, Python 3, and the Lato font. It runs on the primary monitor. Other GNOME versions have not been tested.

1. Extract the installer kit and open a terminal in the extracted directory.
2. Run `bash install.sh`. This installs the extension for your user and replaces an earlier copy of Summit Live if present.
3. If prompted, sign out and back in, then enable **Summit Live** in Extensions.

The original wallpaper stays in place underneath. Run `gnome-extensions disable summit@local` to reveal it or `gnome-extensions uninstall summit@local` to uninstall. The two JSON caches can be deleted separately.

## Data and controls

- The clock follows the system time zone. Local system meters sample once a second while visible. Uptime replaces the battery on desktops without one.
- Jerusalem is the default city. To use another city, set the name, latitude and longitude in `~/.local/share/gnome-shell/extensions/summit@local/city.json`, then toggle the extension. Back up custom settings before updating. The sun uses a local approximation of solar elevation, updated every minute. The moon is decorative.
- On enable and every 20 minutes the weather helper sends the city coordinates to [Open-Meteo](https://open-meteo.com/). Reports older than 90 minutes are hidden. Weather data courtesy of Open-Meteo under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- The GitHub section follows [amitamit10](https://github.com/amitamit10). On enable and every six hours it reads the public contribution calendar and public repository count. No login or GitHub token is needed. It keeps the last successful snapshot when offline.
- The helpers cache data in `~/.cache/summit-weather.json` and `~/.cache/summit-live.json`. Neither sends local system readings. The development scripts and video are excluded from the installed extension.
- Turn off GNOME animations to stop motion. The extension also suspends animation and meter sampling when locked or covered by a focused maximized or fullscreen window on the primary monitor. Transparency and partial coverage are not detected.

## Build and test

Run `./build.sh` from the repository root with GJS, Python 3 and Cairo installed. It runs the solar and weather checks and writes both zip files to `dist/`. To install directly from this checkout, use `bash install.sh`.

The ridge artwork is bundled. To regenerate it, run `python3 art.py` with Pillow and NumPy. Recreate the previews with the following commands.

```sh
TZ=Asia/Jerusalem gjs -m demo.js --stills
TZ=Asia/Jerusalem gjs -m demo.js | ffmpeg -y -f image2pipe -framerate 16 -vcodec png -i - -pix_fmt yuv420p -c:v libx264 -crf 17 -movflags +faststart Summit-weather.mp4
```

The extension uses GNOME Shell's internal background group. A future Shell upgrade may require changes. See [the benchmark notes](BENCHMARKS.md) for the isolated test procedure and limits.
