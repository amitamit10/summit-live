# Summit Live for GNOME Shell 46

Tested on Zorin OS 18.2. You need GNOME Shell 46, the GNOME Extensions CLI,
Python 3 and the usual GNOME schema and time zone data. Lato is optional.

## Install or upgrade

Extract `Summit-Live.zip`. Open a terminal in the extracted folder and choose
**one** of these commands. Run it as your regular desktop user.

| Command | Behavior |
|---|---|
| `bash install.sh` | Keep your existing settings. A new installation uses Jerusalem for weather and amitamit10 for GitHub. |
| `bash install.sh --travel` | Select **Network city (IP)**. IPWHOIS estimates your city and time zone from your public IP. An existing offline preference stays on. |
| `bash install.sh --timezone` | Select **Time zone city**. Follow the desktop time zone without an IP lookup. An existing offline preference stays on. |
| `bash install.sh --offline` | Block all requests, including city searches, before first launch. |

If prompted, sign out and back in. Open **Extensions** and enable **Summit
Live**. The installer replaces the extension for your account and preserves
saved preferences. A running older copy may continue until you sign out.
If you customized the city file in v3, the installer imports that choice
unless you already saved a newer city. Your original wallpaper stays underneath.
The scene also appears in GNOME’s workspace previews. The unlock screen keeps
its own background.

## Set up travel

Open **Extensions → Summit Live → Settings** or run
`gnome-extensions prefs summit@local`.

1. In **Data → Travel → Location source**, select **Network city (IP)** to
   follow the local clock, sun and weather. Check that **Offline mode** is
   off. On reconnect, Summit checks again when the wallpaper is visible.
   The refresh button requests another estimate.
2. In **Dashboard → Center widget**, choose **Automatic** and select your
   home city under **Second time zone**. The second clock appears when your
   home time differs from local time. **World clock** keeps it visible at home.
3. For an alternative without an IP lookup, select **Time zone city**. It
   uses the representative city of your desktop time zone, even offline.
   For a specific city, search or enter coordinates. This switches back to
   **Saved city**.

A VPN or mobile provider can put the IP estimate in another city. Neither
automatic mode changes your saved city or the computer's time zone. Network
estimates expire after 24 hours. Without a usable estimate, Summit falls
back to the saved city and desktop clock.

## Choose what appears

- **Scene** controls layout, layered mountains, mirroring, contour lines,
  monitors and motion. Choose **Eco** for lower frame rates or **Still**
  for a live clock without animation. The preview menu shows examples.
  Its save button exports a 4K PNG of the selected landscape without text.
- **Dashboard** controls the clock, sun events, center widget, system readings
  and GitHub activity. Apply a public username with the check mark.
  Choose **Local conditions** to see feels-like temperature, humidity
  and the UV index. At night, the third reading changes to wind gusts.
  This uses the same request as Live weather.
- **Data** controls location, weather, units and offline mode. Switch off
  **Live weather** to keep solar lighting without sending coordinates.

## Data and privacy

[IPWHOIS](https://ipwhois.io/) receives a lookup only in Network city mode.
Summit rounds its estimate to 0.1° before using it. Live weather sends the
selected coordinates to [Open-Meteo](https://open-meteo.com/). A city search
sends the submitted query. The GitHub calendar uses a public username.
System readings stay on your device. No sign-in, token or GPS access is required.

Automatic location uses private session files for the current place and
weather. Saved city reports and GitHub accounts have separate caches. See the
[project page](https://github.com/amitamit10/summit-live#data-and-privacy)
for cache paths and refresh intervals. Weather data by
[Open-Meteo](https://open-meteo.com/) under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## Disable or remove

To reveal the original desktop, run `gnome-extensions disable summit@local`.
To remove Summit, follow with `gnome-extensions uninstall summit@local`.
Preferences and caches can remain after removal.
