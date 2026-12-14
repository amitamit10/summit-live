# Summit Live

An animated ink landscape for **GNOME Shell 46**. Watch the sun slip behind the ridges, rain sweep across the lake and the first stars appear. The clock, weather and activity display update on your desktop.

[**Download the installer**](https://github.com/amitamit10/summit-live/releases/latest/download/Summit-Live.zip) · [Watch the demo](https://github.com/amitamit10/summit-live/releases/latest/download/Summit-weather.mp4) · [Get the 4K wallpapers](https://github.com/amitamit10/summit-live/releases/latest/download/Summit-4K.zip) · [See the benchmarks](BENCHMARKS.md)

![A flock crosses a red sun above misty forests and a lake. The dashboard shows a clock, system readings and a contribution calendar.](preview/summit.webp)

The previews use example weather and readings. The extension draws directly in GNOME Shell with GJS, Cairo and Pango. It needs no video player, browser, background daemon or sign-in.

## Install

Tested on Zorin OS 18.2 with GNOME Shell 46. You need the GNOME Extensions CLI and Python 3. Lato is optional. Other Shell versions are outside the tested support range.

1. Extract [Summit-Live.zip](https://github.com/amitamit10/summit-live/releases/latest/download/Summit-Live.zip) and open a terminal in that directory.
2. Run `bash install.sh` as your regular user. Use `bash install.sh --offline` for a fresh install with network access switched off.
3. If prompted, sign out and back in, then enable **Summit Live** in **Extensions**.

Open **Extensions → Summit Live → Settings** or run `gnome-extensions prefs summit@local`. The installer replaces any earlier copy of Summit Live for your user and keeps preferences. See the [installation guide](INSTALL.md) for upgrades and removal.

## Choose your view

| Sunrise | Daylight |
|---|---|
| ![Warm sunrise with layered trees](preview/6.webp) | ![Birds in daylight](preview/12.webp) |
| **Rain** | **Snow** |
| ![Wind-driven rain](preview/14.webp) | ![Snow over the lake](preview/11.webp) |
| **Twilight** | **Moonlight** |
| ![Fading sun and a crescent moon](preview/17.webp) | ![Moonlit ridges and stars](preview/22.webp) |

- **Scene** offers the full dashboard, a clock with weather or an uninterrupted landscape. Mirror the scene, hide the contour lines or extend it to every monitor. Tall displays place the dashboard above the mountains.
- **Dashboard** lets you choose the clock format, seconds, sunrise or sunset, system readings and a public GitHub account. Uptime replaces battery level on desktops without a detected battery.
- **Data** lets you search for a city, enter coordinates by hand, choose metric or imperial units and control network access. Weather and GitHub show when they last refreshed.
- **Preview** lets you try seven scenes including [fog](preview/9.webp). The save button writes a 3840 × 2160 PNG of the selected landscape without text. You can also [download all seven stills](https://github.com/amitamit10/summit-live/releases/latest/download/Summit-4K.zip) without installing the extension.

### Motion and power

| Setting | Day or precipitation | Clear night | Behavior |
|---|---:|---:|---|
| Adaptive | Up to 10 fps | Up to 2 fps | Switches to Eco speed on battery |
| Eco | Up to 5 fps | Up to 1 fps | Keeps the same flight path and speed with fewer frames |
| Smooth | Up to 20 fps | Up to 5 fps | Prioritizes motion even on battery |
| Still | Off | Off | Lighting, time and readings continue to update |

Adaptive and Eco stop motion in power saver or at 20% charge or less while discharging. GNOME's reduced-motion setting overrides all modes. When every display is covered, Summit stops both its animation and clock timers and pauses system sampling. It also skips covered portions of the dashboard. Coverage uses rectangular window bounds, so a transparent window can pause an area you can still see.

In the 1080p software-rendered tests, Adaptive used **40–63% less CPU** than v3 across the three animated scenes. With animation intervals matched to v3, the reduction was **32–46%**. These figures cover the whole GNOME Shell process. [See the CPU, memory and test details](BENCHMARKS.md).

## Data and privacy

The defaults are **Jerusalem** and **[amitamit10](https://github.com/amitamit10)**. Both are editable. The selected city determines lighting and weather. Clock, date and solar events use the desktop time zone, even when the selected city is elsewhere.

| Source | What happens |
|---|---|
| Sun and moon | Computed locally every minute. The sun follows approximate solar elevation. The moon shows an approximate lunar phase in an illustrative position. |
| CPU, memory and battery | Read locally from Linux procfs and sysfs. CPU and memory sample every two seconds while visible. Battery status is checked at most once every 15 seconds. |
| [Open-Meteo](https://open-meteo.com/) | Weather requests send city coordinates about every 20 minutes while visible. The forecast shows the highest precipitation probability in the next three hours when it reaches 40%. Reports older than 90 minutes are hidden. Searching sends the typed city only when you submit it. |
| GitHub | The public calendar and repository count refresh about every six hours when enabled in the full dashboard. No token is used. The last successful calendar stays available offline. The default account includes a bundled snapshot. |

Network requests run in short-lived Python helpers one at a time. Failed refreshes back off. Offline mode blocks requests and city searches. System readings stay on the machine. City and account caches use separate files named `summit-weather-*.json` and `summit-github-*.json` under `$XDG_CACHE_HOME` (usually `~/.cache`). These files contain the saved readings, including location for weather. They can be deleted with the extension disabled. Older v3 caches are named `summit-weather.json` and `summit-live.json`.

Weather data by [Open-Meteo](https://open-meteo.com/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). GitHub can change the public calendar markup. If parsing fails, Summit keeps the last valid snapshot.

## Build and test

The artwork ships in the repository. Building requires Bash, Python 3, GJS with Cairo, Pango and GIO, and `glib-compile-schemas`. From a checkout, run

```sh
./build.sh
```

This checks the renderer inputs, helper contracts and settings schema, then creates the installer, standalone extension archive, demo copy and SHA-256 checksums under `dist/`. To include the optional 4K artwork pack, run `./build.sh --art`. To install from source, run `bash install.sh`.

| Command | Purpose |
|---|---|
| `./tests/ui.sh` | Test preferences, cache recovery and 4K export in Xvfb with in-memory settings. Requires GTK 4 and libadwaita 1.5. |
| `./tests/ui.sh --network` | Also verify a real city search, both public feeds and separate caches in a fresh temporary home. |
| `./tests/gnome.sh` | Test the packaged installer, upgrade, two virtual displays, motion, coverage and reactivation in a disposable GNOME 46 session with fixed weather. |
| `python3 tests/release.py dist` | Verify all four packages after `./build.sh --art`. |
| `./bench/compare.sh` | Measure the v3 tag and the current build. See the [method and requirements](BENCHMARKS.md). |
| `python3 art.py` | Rebuild the layered forests, ridges and grain with Pillow and NumPy. |
| `./media.sh` | Rebuild the WebP previews and 1080p demo with Pillow and FFmpeg including libwebp and libx264. |

Summit uses GNOME Shell's internal background group. A future Shell upgrade may require code changes. Disable it with `gnome-extensions disable summit@local` to show the original wallpaper.
