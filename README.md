# Summit Live

An animated ink landscape for **GNOME Shell 46**. Pines overlap the clock and system meters, birds cross the sun and wind carries rain or snow across the lake. The sky follows the daylight where you are.

[**Download the installer**](https://github.com/amitamit10/summit-live/releases/latest/download/Summit-Live.zip) · [Watch the 27-second demo](https://github.com/amitamit10/summit-live/releases/latest/download/Summit-weather.mp4) · [Get the seven 4K wallpapers](https://github.com/amitamit10/summit-live/releases/latest/download/Summit-4K.zip) · [Read the benchmarks](BENCHMARKS.md)

![Animated daylight scene with the clock behind a forested ridge, a daylight arc and a GitHub contribution calendar](preview/summit.webp)

The previews use sample readings. The landscape follows you into the Activities overview and between workspaces, including the first overview after login. The unlock screen keeps GNOME’s own background. The desktop runs directly in GNOME Shell. It needs no video player, browser, dedicated background service, Rust installation or sign-in.

## Install

Tested on Zorin OS 18.2 with GNOME Shell 46. You need Python 3 and the GNOME Extensions CLI. Lato is optional.

1. Extract [Summit-Live.zip](https://github.com/amitamit10/summit-live/releases/latest/download/Summit-Live.zip). Open a terminal in the extracted folder.
2. Run **`bash install.sh`** as your regular user. For automatic city updates, choose **`bash install.sh --travel`** for IP-based estimates or **`bash install.sh --timezone`** to follow your desktop time zone. **`bash install.sh --offline`** blocks all requests.
3. If prompted, sign out and back in, then enable **Summit Live** in **Extensions**.

Open **Extensions → Summit Live → Settings** or run `gnome-extensions prefs summit@local`. Upgrades keep your preferences. See [installation and removal](INSTALL.md).

## Travel with two clocks

![A moonlit scene in Kyoto after midnight. The second clock shows the previous afternoon in Jerusalem](preview/travel.webp)

Choose **Data → Travel → Location source**. Both automatic options preserve your saved city and leave your system clock alone.

| Source | How Summit finds the city |
|---|---|
| **Saved city** · default | Search or enter coordinates. The scene follows the chosen city. The clock and event times use the desktop time zone. |
| **Time zone city** | When the desktop time zone changes, use its representative city from the local time zone database. Works offline. The city can be far from you. |
| **Network city (IP)** | Ask IPWHOIS to estimate a city and time zone using your public IP. Recheck after a network change, a long sleep and every three hours while visible. A VPN can change the result. |

In **Dashboard → Center widget**, choose **Automatic** and set **Second time zone** to your home city. When local and home time differ, the second clock shows the home date, time and offset, including daylight saving changes. When the clocks agree, Automatic shows a five-hour forecast during rain or snow, or if any of the next three hours has at least a 40% chance of precipitation. Otherwise it shows the daylight or moon arc.

## Check local conditions

![Late afternoon in Hakone with the scene mirrored. The center shows feels-like temperature, humidity and UV index.](preview/conditions.webp)

In **Dashboard → Center widget**, pick **Local conditions**. In daylight you’ll see the feels-like temperature, humidity and UV index. After sunset, wind gusts take the place of UV. All four values come from the same weather request. If the report is missing or expired, the daylight or moon arc returns. **Data → Use °F and mph** changes the units.

## Choose a view

| Sunrise · Battery power | Fog · Hardware |
|---|---|
| ![Battery charging and estimated time to full](preview/6.webp) | ![CPU temperature, disk space and uptime](preview/9.webp) |
| **Snow · Network traffic** | **Rain · Hourly forecast** |
| ![Download and upload graphs beneath the snowy slopes](preview/11.webp) | ![Hourly temperatures and rain chances](preview/14.webp) |
| **Twilight · Landscape only** | **Moonlight · Daylight and moon** |
| ![Evening light with no dashboard](preview/17.webp) | ![Time until sunrise and moon illumination](preview/22.webp) |

- **Scene** offers the full dashboard, a clock with weather or an uninterrupted landscape. The nearest pines pass in front of the meter bars while leaving the numbers clear. Switch off **Layered mountains** for the compact clock. Tall monitors move the clock above the mountains automatically. Mirror the artwork, toggle the moving contours or extend it to every monitor.
- **Dashboard** controls the clock format, seconds, next sunrise or sunset, local system readings and public GitHub calendar. Pick a fixed center widget, use Automatic or leave the center clear. The daylight arc uses the actual sunrise and sunset interval. During polar day or night it shows solar elevation instead.
- **Data** controls travel, city, units, weather and offline mode. The last successful updates appear beside the settings.
- **Preview** shows the current sky and seven example conditions. The save button exports a 3840 × 2160 PNG of the selected landscape without text. [Daylight still](preview/12.webp) · [Download all seven clean backgrounds](https://github.com/amitamit10/summit-live/releases/latest/download/Summit-4K.zip)

## Motion and power

| Mode | Birds or precipitation | Clear night | Behavior |
|---|---:|---:|---|
| Adaptive | Up to 10 fps | Up to 2 fps | Uses Eco speeds on battery |
| Eco | Up to 5 fps | Up to 1 fps | Keeps the same flight path and speed with fewer frames |
| Smooth | Up to 20 fps | Up to 5 fps | Prioritizes motion on both battery and AC |
| Still | Off | Off | Lighting, time and readings keep updating |

**Pause when idle** stops animation after two minutes of inactivity in Eco and when Adaptive is on battery. Moving the pointer or pressing a key resumes it. Both modes pause animation in power saver or at 20% charge or less while discharging. GNOME's reduced-motion setting takes priority.

Summit skips covered portions of the scene on each monitor. When no desktop or workspace preview is visible, it stops the motion and clock timers, takes no new system samples and starts no new downloads. This also works when GNOME search hides all the workspace previews. An existing request may finish. Coverage uses normal window rectangles, so a transparent window can pause an area you can still see.

The renderer moves two pre-painted layers of rain or snow with the wind. Six birds share an atlas of 32 wing poses generated in Rust. In 1080p software-rendered tests, the whole GNOME Shell process running 5.1.0 used **55% less CPU in rain and 61% less in snow** than v4 at the same animation speed. [See the CPU and memory results](BENCHMARKS.md), including the 5.1.1 preview tests and the native Rust and WebAssembly experiments.

## Data and privacy

The editable defaults are **Jerusalem** and **[amitamit10](https://github.com/amitamit10)**. System readings stay on the device. **Offline mode** blocks requests, including city searches. You can also disable each source separately.

| Source | What Summit uses |
|---|---|
| Sun and moon | Local calculations every minute. Sun height and lunar phase are approximate. The moon's position is illustrative. |
| CPU, RAM and battery | Local Linux counters. Visible system readings update every two seconds. Battery status is checked at most once every 15 seconds. Desktops without a detected battery show uptime. |
| Network traffic | Sample local byte counters every two seconds. The graph keeps a minute of readings in memory. |
| Hardware | Check CPU temperature or one-minute load, free root disk space and uptime every 30 seconds. If the main system readings already show uptime, display load or the number of CPU threads instead. |
| Battery power | Read UPower's aggregate rate, energy and time estimate every 30 seconds. The graph keeps up to 15 minutes in memory. Without a battery, show the daylight arc. |
| [IPWHOIS](https://ipwhois.io/) | Network city is opt-in. The HTTPS request asks for city, coordinates and time zone. Summit rounds coordinates to 0.1° before use. The refresh button requests a new check. An estimate older than 24 hours expires. Without a usable estimate, Summit uses the saved city and desktop time. |
| [Open-Meteo](https://open-meteo.com/) | When enabled, weather sends the selected coordinates about every 20 minutes while visible. One request supplies current and hourly conditions. Reports older than 90 minutes are hidden. City search sends the typed name when submitted. |
| GitHub | With contributions enabled on the full dashboard, public activity and repository count refresh about every six hours. No token is used. A bundled snapshot covers the default account at first launch. Summit accepts 365 to 371 consecutive days to match GitHub’s 53-week grid. The last valid calendar stays available if a request fails or the public markup changes. |

The optional traffic, hardware and battery widgets sample only while selected and visible. Short-lived Python helpers refresh feeds one at a time. Failed refreshes back off. When GNOME reports that the network is unavailable, Summit cancels pending downloads and suspends new requests. Network city checks again on reconnection. Automatic city and weather data use two private session files under `$XDG_RUNTIME_DIR`, `summit-travel-location.json` and `summit-travel-weather.json`. The current data replaces the previous location. Switching to Saved city clears these files in the running extension.

Manual city and GitHub caches use `summit-weather-*.json` and `summit-github-*.json` under `$XDG_CACHE_HOME` (usually `~/.cache`). They include the selected location or public activity. You can delete them with the extension disabled. Older v3 files were named `summit-weather.json` and `summit-live.json`.

Weather data by [Open-Meteo](https://open-meteo.com/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## Build and test

The artwork is included. A normal build needs Bash, Python 3, GJS with Cairo, Pango and GIO, time zone data and `glib-compile-schemas`. Run `./build.sh` to check the code and create the kit, standalone extension, demo copy and checksums in `dist/`. Use `./build.sh --art` to include the seven 4K PNGs. To install from a checkout, run `bash install.sh`.

| Command | Purpose |
|---|---|
| `./tests/ui.sh` | Test text legibility, preferences, simulated trips, cache recovery and 4K export in Xvfb. Requires GTK 4 and libadwaita 1.5. |
| `./tests/ui.sh --network` | Also test city search, live forecasts, GitHub and an IPWHOIS lookup of a fixed public reference address. |
| `./tests/gnome.sh dist/Summit-Live.zip` | Exercise installation, upgrades, two virtual displays, workspace previews, screen shield isolation, travel, widgets, motion, coverage and reactivation in a disposable GNOME 46 session. |
| `./tests/gnome.sh --stress dist/Summit-Live.zip` | Switch configurations 16 times, then observe 70 seconds of rain in Smooth mode on a virtual 4K monitor. |
| `python3 tests/release.py dist` | Verify all downloads after `./build.sh --art`. |
| `python3 tests/media.py` | Use Pillow and FFmpeg to check the animated WebP and all nine shots in the demo. |
| `python3 bench/release.py`, `python3 bench/overview.py` | Summarize the 5.1 desktop and 5.1.1 workspace preview measurements. |
| `python3 bench/v5.py`, `python3 bench/native/compare.py` and `python3 bench/widgets.py` | Summarize the recorded comparisons. [Method and reproduction](BENCHMARKS.md) |
| `python3 art.py` | Rebuild forests, foreground masks, ridges and grain with Pillow and NumPy. |
| `python3 artwork/build.py` | Rebuild the bird atlas with rustc and Pillow. |
| `./media.sh` | Render the preview images and 1080p demo using Pillow and FFmpeg with libwebp and libx264. |

Summit uses GNOME Shell’s internal background group and a temporary hook on its background manager for workspace previews. Disabling Summit removes the hook and the previews. Other Shell versions may require changes. Run `gnome-extensions disable summit@local` to show the original wallpaper.
