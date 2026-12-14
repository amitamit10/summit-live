# Summit Live performance on GNOME 46

The reference is the original v2 weather extension in the [baseline-v2 tag](https://github.com/amitamit10/summit-live/tree/baseline-v2). Both versions ran in separate disposable GNOME Shell sessions on the same Zorin OS 18.2 system with an Intel Core i5-1334U.

## Results

| Scene | CPU before | CPU after | CPU decrease | RSS before → after | PSS before → after |
|---|---:|---:|---:|---:|---:|
| Day | 27.77% | 6.39% | 77.0% | 230.1 → 226.1 | 180.0 → 175.7 |
| Rain | 29.36% | 11.18% | 61.9% | 230.7 → 227.1 | 180.3 → 176.9 |
| Night | 27.16% | 4.79% | 82.4% | 228.9 → 222.5 | 178.6 → 172.1 |
| Covered | 31.35% | 0.40% | 98.7% | 241.9 → 232.0 | 166.4 → 155.2 |

The CPU percentages refer to the **whole GNOME Shell process**, including the compositor, normalized to one logical core. Memory is in MiB. RSS counts shared pages in full. PSS allocates each shared page proportionally. The covered test includes a separate maximized GTK client. Only the shell is sampled, so compare memory within a row.

## Method

Each 1920 × 1080 virtual monitor used software GL. The fixture closed Overview, supplied repeatable daytime, rain and night conditions, and disabled external requests in a disposable copy. The covered run opened a maximized GTK window over the daytime scene. Sampling started seven seconds after launch, or ten seconds in the covered test. Each cell is the median of three consecutive five-second intervals in one session per version and scene. CPU uses user and system ticks in /proc/PID/stat. Memory uses /proc/PID/smaps_rollup at each interval end.

This is a short rendering benchmark, not a laptop battery test. It excludes startup, download costs, GPU power and the refresh helper processes. It does not isolate the extension from GNOME or measure a Rust implementation. Small memory differences are susceptible to session noise. The same timing and render settings may perform differently with hardware acceleration or multiple monitors.

[Before readings](bench/before.jsonl) · [After readings](bench/after.jsonl)

## Changes and tradeoffs

- The old 66 ms animation loop repainted the whole sky and weather region. Birds now have a narrow drawing area. Rain and snow use a separate scaled canvas. The contour renderer reuses fixed offsets and samples fewer points.
- Birds and precipitation target approximately 12 updates per second. Contours use about 3, and stars use 4. The animation phase follows elapsed time, so lowering redraw frequency preserves flight speed. Fast motion is less smooth than at 15 updates per second.
- The renderer crops transparent space above the mountain ridges and ships a 1920 × 720 texture. It scales on larger displays, with less fine grain detail than the original 2560-wide texture.
- The animation timer stops and system sampling pauses while covered. A one-second visibility check and infrequent data refresh timers remain.

## Repeat the comparison

Use a full Git clone with tags. Requires GNOME 46 with headless Wayland, GNOME Extensions CLI, Python 3 with GTK 4 bindings, GJS, D-Bus, Mesa software GL and Linux procfs. Run on an otherwise idle machine. The harness creates a temporary home and session bus for each measurement.

```sh
git fetch --tags
./bench/compare.sh
python3 bench/report.py
```

The comparison replaces the two local JSONL files. Run the reporting command alone to summarize the archived samples.
