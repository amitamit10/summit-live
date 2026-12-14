# Summit Live performance on GNOME 46

The main comparison ran the [v3.0.0 release](https://github.com/amitamit10/summit-live/tree/v3.0.0) and v4 in 36 disposable desktop sessions on the same Intel Core i5-1334U laptop with Zorin OS 18.2, GNOME Shell 46.0 and GJS 1.80.2. The v4 columns show **Adaptive on AC power** and the optional **Eco** mode.

## CPU

A reading of 100% is one fully occupied logical core. The measurements include the **whole GNOME Shell process** and its software compositor. Lower is better.

| Scene | v3 CPU | v4 CPU | v4 Eco CPU | v3 → v4 CPU change |
|---|---:|---:|---:|---:|
| Day | 5.84% | 2.95% | 2.05% | -49.6% |
| Rain | 9.09% | 5.44% | 3.30% | -40.1% |
| Night | 4.04% | 1.50% | 1.20% | -63.0% |
| Covered | 0.45% | 0.40% | 0.25% | Near idle |

When a maximized window covers the work area, both versions are close to the idle cost of the desktop. A percentage change on such a small baseline is unreliable. In a separate lifecycle test, v4 removed both of its update timers, took no new meter samples while covered and resumed when the test window closed.

## Memory

All numbers are in MiB for the same GNOME Shell process. RSS counts all resident pages. PSS divides shared memory proportionally among the processes using it. The covered scene has a separate maximized GTK client, so compare versions within each row.

| Scene | v3 RSS | v4 RSS | Eco RSS | v3 PSS | v4 PSS | Eco PSS |
|---|---:|---:|---:|---:|---:|---:|
| Day | 237.3 | 237.1 | 236.5 | 184.1 | 183.5 | 182.7 |
| Rain | 236.9 | 239.5 | 238.0 | 183.4 | 185.8 | 184.4 |
| Night | 237.3 | 236.4 | 237.1 | 184.1 | 182.7 | 183.4 |
| Covered | 244.4 | 246.6 | 246.4 | 164.8 | 166.1 | 165.9 |

Adaptive PSS was within 2.5 MiB of v3 in every scene. The largest increase was in rain. Small memory differences can reflect other processes sharing libraries during the test.

## Rendering changes

- The landscape usually changes once a minute. A weather update can also change it. Small cached textures supply the glow around the sun and moon.
- Clock digits, seconds, weather, activity and meters have separate drawing areas. A seconds tick repaints just two digits. A system sample repaints the meter strip only if a displayed value changes.
- The contour lines move as a cached texture. Birds, glints, stars and precipitation redraw within separate bounds. A shared animation timer uses elapsed time for motion on every display.
- On a clear day or in rain, v3 schedules frames every 83 ms. V4 uses 100 ms in Adaptive and 200 ms in Eco. At night without precipitation, the intervals are 250, 500 and 1,000 ms respectively. Lower rates reduce smoothness. Smooth mode can use 50 ms for fast effects and was outside this comparison.
- Each monitor suspends work on parts covered by normal windows, including side-by-side tiles. When the last monitor is covered, display and window signals wake the extension when needed. A request already in flight may finish.
- The desktop renderer limits the long edge of its static landscape texture to about 1,920 physical pixels, then scales it. Text uses display resolution. The exported PNGs are 3840 × 2160 with a scaled ridge texture.

These measurements include both the changes to the drawing code and the lower default frame rates. They do not establish the effect of either change alone. The renderer stays in GJS and Cairo. No Rust variant was benchmarked.

## How much comes from slower animations?

A separate comparison held the **animation intervals** constant. The v4 test copy used v3's 83 ms bird and rain timers and 250 ms star timer. Contours updated every fourth fast frame or every second night frame on both builds. All other behavior stayed specific to each version, including v4's reflections, newer artwork and two-second meter sampling.

| Scene | v3 CPU | v4 at v3 animation rates | CPU change |
|---|---:|---:|---:|
| Day | 5.79% | 3.25% | -44.0% |
| Rain | 8.94% | 6.09% | -31.8% |
| Night | 4.24% | 2.30% | -45.9% |

These 18 additional sessions used fresh v3 measurements and the same timing and aggregation as the main comparison. The order alternated by round. The temporary [rate override](bench/match_rate.py) is absent from the shipped extension. The compositor can present fewer frames than the scheduled rate.

[Matched v3 samples](bench/results/matched-v3.jsonl) · [Matched v4 samples](bench/results/matched-v4.jsonl)

## Test procedure

1. Start a fresh headless Wayland GNOME session with a temporary home, isolated session bus, keyfile settings and software GL. Use one 1920 × 1080 virtual monitor. Close Overview and enable only the test copy of Summit.
2. Inject repeatable Jerusalem daylight, rain or night conditions and stub out network helpers. Keep the system meter reads and normal clock. Hold the v4 power inputs at AC with power saver off. For the covered case, open a maximized GTK window over the daytime scene.
3. Check the actual animation timer interval, including a stopped timer for the covered case. Start sampling seven seconds after launch, or ten seconds for the covered scene.
4. Record four consecutive five-second intervals. CPU comes from user and system ticks in `/proc/PID/stat` divided by measured elapsed time. Memory comes from `/proc/PID/smaps_rollup` at each interval end.
5. Repeat each scene with all three profiles in rotating order. Each profile goes first, second and third once per scene. The 36 main sessions produce 144 intervals, about 12 minutes of samples. For each session use total CPU seconds divided by total elapsed seconds, plus median RSS and PSS. The tables report the median of three sessions per cell. Relative changes use unrounded values.

[Raw v3 data](bench/results/v3.jsonl) · [Raw v4 Adaptive data](bench/results/v4.jsonl) · [Raw v4 Eco data](bench/results/eco.jsonl) · [Earlier v2 comparison](bench/history/README.md)

The test excludes startup, real downloads, the separate preferences process, hardware-accelerated GPU work and battery drain. Results can differ on your desktop, especially at different scale factors or with multiple monitors.

## Reproduce

Use a full clone with tags, GNOME 46 with headless Wayland, Mesa software GL, GJS, D-Bus, the GNOME Extensions CLI, GLib schema tools and Python 3 with GTK 4 bindings. Run on an otherwise idle system. The following commands write fresh measurements to a separate directory.

```sh
git fetch --tags
./bench/compare.sh /tmp/summit-results
python3 bench/report.py /tmp/summit-results
./bench/matched.sh /tmp/summit-results
python3 bench/report.py --matched /tmp/summit-results
```

To summarize the published readings without launching GNOME, run `python3 bench/report.py` or `python3 bench/report.py --matched`. With no output directory specified, each benchmark script replaces its own JSONL files in `bench/results/` after a successful run.
