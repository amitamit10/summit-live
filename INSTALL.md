# Summit Live for GNOME Shell 46

Tested on Zorin OS 18.2. Run the installer as your regular desktop user. It
requires GNOME Shell 46, the GNOME Extensions CLI and Python 3. The Lato font
is optional. GNOME can substitute an installed sans-serif font.

## Install or upgrade

Extract the installer kit. Open a terminal in the extracted folder and run

```sh
bash install.sh
```

For a fresh install with all network access off from the first launch, use

```sh
bash install.sh --offline
```

The installer replaces an earlier copy of Summit Live for your account.
Upgrades keep saved preferences. If you edited the city file in v3, the
installer imports the location unless a newer choice is already saved.
An older version already running may continue until you sign out.

If prompted, sign out and back in. Open **Extensions** and enable **Summit Live**.
Your original wallpaper stays underneath.

## Make it yours

Open **Extensions → Summit Live → Settings**, or run

```sh
gnome-extensions prefs summit@local
```

- **Scene** lets you change layout, motion, position, contours and displays.
  The preview menu shows example conditions without changing the live weather.
  The save button exports a 4K landscape without the dashboard.
- **Dashboard** controls the clock, sunrise or sunset, system readings and
  GitHub username. Apply the username with the check mark.
- **Data** lets you choose your city, change units or switch off all requests.
  Weather and GitHub show their last update times.
  You can enter a name, latitude and longitude without a city search.

The city defaults to Jerusalem and the calendar to amitamit10. When enabled,
weather requests send city coordinates to Open-Meteo. A city search sends
the typed query. GitHub requests use only a public username. System readings
stay on your device. The extension keeps separate private cache files for
each location and account. No login, personal token or GPS access is required.

Weather data by [Open-Meteo](https://open-meteo.com/) under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## Disable or remove

```sh
gnome-extensions disable summit@local
gnome-extensions uninstall summit@local
```

Saved preferences and caches can remain after uninstall. See the
[project page](https://github.com/amitamit10/summit-live) for cache locations,
performance measurements, optional artwork and source code.
