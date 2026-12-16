# Summit Live performance

## Version 5.1.1 and hidden workspace previews

GNOME keeps its preview actors alive while search hides them. In 5.1.0 the wallpaper kept updating behind that screen. In 5.1.1 Summit waits until the desktop or a preview becomes visible again. The [GNOME tests](tests/gnome.js) check that both timers stop, downloads pause, and motion and data resume when the previews return.

| Build | CPU | RSS (MiB) | PSS (MiB) | Animation calls/s |
|---|---:|---:|---:|---:|
| v5.1.0 | 2.13% | 246.5 | 139.3 | 9.90 |
| v5.1.1 | 0.96% | 247.6 | 140.6 | 0.00 |

Median CPU for the entire GNOME Shell process fell from **2.13% to 0.96% of one logical core** with all previews hidden. The three 5.1.1 sessions recorded zero wallpaper animation calls. GNOME continues to run. These figures describe that specific visibility change. They cannot predict the cost of running a search provider, GPU use or battery life.

The [test](bench/fixture.py) opens Activities and calls the same workspace visibility method GNOME uses for search. It checks the previews are visible before hiding them and verifies that they and the desktop remain hidden at the end. No search text or network requests are involved. The test alternates build order across three pairs of fresh 1080p, software-rendered GNOME 46 sessions on the same i5-1334U laptop. The laptop ran on battery. Each temporary extension used the same Adaptive schedule with simulated AC power and daytime inputs. Each session contributed six five-second CPU and memory samples. Compare these runs to each other, separately from the desktop tests below.

[Raw readings](bench/results/v5.1.1/samples.jsonl) · [5.1.1 extension digest](bench/results/v5.1.1/SHA256SUMS) · [Runner](bench/overview.py)

Run the first command to read the measurements. For a fresh comparison, use the 5.1.1 checkout, the 5.1.0 tag, the [test dependencies](#reproduce) and an empty output folder.

```sh
python3 bench/overview.py
./build.sh
python3 bench/overview.py --run /tmp/summit-5.1.1
```

## Version 5.1.0 on the desktop

We packaged the [5.1 source](https://github.com/amitamit10/summit-live/tree/68ab7b66e5a3a6251780516ecde859f7a89aa210) as the [5.1 download](https://github.com/amitamit10/summit-live/releases/download/v5.1.0/summit%40local.shell-extension.zip). That package and [v4](https://github.com/amitamit10/summit-live/tree/v4.0.0) ran at matching animation rates. The measurements include the entire GNOME Shell process with its compositor. **100% CPU means one fully occupied logical core.** Proportional set size (PSS) is in MiB and divides each shared memory page between processes using it. Calls per second count animation callbacks. They can differ from presented frames.

| Scene | v4 CPU | 5.1 CPU | CPU change | v4 PSS | 5.1 PSS | v4 calls/s | 5.1 calls/s |
|---|---:|---:|---:|---:|---:|---:|---:|
| Day | 3.06% | 2.56% | -16.3% | 182.4 | 182.3 | 9.93 | 9.91 |
| Rain | 5.49% | 2.46% | -55.1% | 184.7 | 185.5 | 9.92 | 9.90 |
| Snow | 5.73% | 2.23% | -61.0% | 184.4 | 184.8 | 9.93 | 9.90 |
| Night | 1.73% | 1.40% | -19.2% | 182.6 | 182.0 | 1.99 | 1.99 |
| Covered | 0.50% | 0.40% | Near idle | 164.9 | 167.4 | 0.00 | 0.00 |

The largest absolute difference in median PSS was 2.5 MiB. A separate maximized GTK application covers the wallpaper during the last test. Every covered session recorded zero wallpaper animation callbacks. GNOME itself continues to run.

### Cost of the extra layers and weather readings

The same daytime test also measured the [v5.0 dashboard](https://github.com/amitamit10/summit-live/tree/v5.0.0) and 5.1 with **Local conditions** selected. Local conditions draws the feels-like temperature, humidity and UV from the same weather report. The two other daylight tests show the sun arc. Each row summarizes three separate sessions. The range shows how much the CPU result varied between launches.

| Daytime view | Median CPU | CPU range | RSS (MiB) | PSS (MiB) | Calls/s |
|---|---:|---:|---:|---:|---:|
| 5.0 daylight | 2.60% | 2.56–2.60% | 244.4 | 184.4 | 9.92 |
| 5.1 daylight | 2.56% | 2.43–2.56% | 243.5 | 182.3 | 9.91 |
| 5.1 local conditions | 2.53% | 2.46–2.56% | 242.6 | 184.4 | 9.93 |

The pines are part of the cached landscape. A shared 600 × 270, 8-bit alpha mask occupies about 158 KiB when the system meters are enabled on a wide screen. Each meter update applies this mask only along the thin horizontal tracks. [The rendering test](tests/depth.js) compares 14 normal and mirrored layouts, from 1280 × 720 to 4K. With and without the trees, the label and value pixels matched exactly. The tracks retained about 95% of their original ink.

### 5.1 at 4K

After 16 layout and motion changes, a 3840 × 2160 headless GNOME session ran Smooth rain for 70 seconds. The compositor moved the rain layers 1,382 times. The sheets never needed repainting, the landscape redrew once and the seconds display updated 70 times. During this window, whole-Shell resident memory ranged from 251.3 to 252.5 MiB. This short run checks redraw behavior. It cannot establish long-term memory use.

[Ten-second samples](bench/results/v5.1/stress.jsonl) · Reproduce with `./tests/gnome.sh --stress dist/Summit-Live.zip`.

### How to reproduce the 5.1 measurements

[Raw readings](bench/results/v5.1/samples.jsonl) · [Package digest](bench/results/v5.1/SHA256SUMS) · [Comparison script](bench/release.py)

All 36 sessions ran on the same Intel Core i5-1334U laptop with GNOME 46, software OpenGL and a single 1920 × 1080 virtual display. The [fixture](bench/fixture.py) selects Adaptive on AC, fixes the solar and weather inputs and disables live downloads in each temporary copy. The readings include animation, clocks and local system meters. The laptop was connected to AC power during this set. See the [original method](#method) for startup, timing and memory accounting. The tests exclude startup, preferences and live network requests. They do not measure GPU use or battery life.

The test rotates the order of the builds. Each cell uses the median of three fresh sessions. Each session consists of six five-second samples, for a total of 216 samples. The CPU percentage is computed from total process CPU time divided by total elapsed time per session. The comparisons below used earlier builds and separate sessions. Compare results within each experiment.

With the [test dependencies](#reproduce) and git tags available, run the following from the 5.1 checkout. The first command reads the published samples. The final command runs new measurements in an empty directory and can resume an interrupted test with unchanged inputs.

```sh
python3 bench/release.py
./build.sh
python3 bench/release.py --run /tmp/summit-5.1
```

## Version 5.0 and Rust experiments

These tests compare the [v4.0.0 release](https://github.com/amitamit10/summit-live/tree/v4.0.0) and v5 on the same Intel Core i5-1334U laptop with Zorin OS 18.2, GNOME Shell 46.0 and GJS 1.80.2. All 81 benchmark sessions used an isolated Wayland compositor, software OpenGL and one 1920 × 1080 virtual display.

**100% CPU means one logical core fully occupied.** The readings cover the entire GNOME Shell process, including the compositor. Lower is better. They exclude the preferences process, live network fetches and startup. This test cannot predict GPU load or battery life.

### CPU at the same animation speed

| Scene | v4 CPU | v5 CPU | v5 Eco CPU | Rust/Wasm CPU | v4 to v5 |
|---|---:|---:|---:|---:|---:|
| Day | 4.06% | 3.26% | 2.73% | — | -19.6% |
| Rain | 6.82% | 3.29% | 2.36% | 4.72% | -51.7% |
| Snow | 7.19% | 3.03% | 2.26% | 4.82% | -57.9% |
| Night | 2.56% | 1.86% | 1.66% | — | -27.2% |
| Covered | 0.67% | 0.63% | 0.83% | — | Near idle |

In Adaptive, the reduction was 19.6% in daylight, 51.7% in rain, 57.9% in snow and 27.2% on a clear night. The covered scene is close to idle. There, every profile recorded zero animation callbacks. The compositor still runs, so a relative change on that small baseline would be misleading.

Adaptive uses the same target animation intervals in v4 and v5. Eco reduces the update frequency. The Rust column above is an experimental WebAssembly implementation of precipitation in a copy of v5.

#### Actual animation callbacks per second

| Scene | v4 callbacks/s | v5 callbacks/s | Eco callbacks/s | Rust/Wasm callbacks/s |
|---|---:|---:|---:|---:|
| Day | 9.92 | 9.94 | 4.97 | — |
| Rain | 9.91 | 9.91 | 4.97 | 9.90 |
| Snow | 9.91 | 9.90 | 4.97 | 9.91 |
| Night | 2.00 | 1.97 | 1.01 | — |
| Covered | 0.00 | 0.00 | 0.00 | — |

Each value comes from counting animation callbacks in Shell. A callback can update several actors. The compositor can display fewer frames. Clear nights have a lower rate by design.

### Memory

RSS counts all resident pages of the Shell process. PSS divides shared pages proportionally among the processes using them. Both tables use MiB. Compare versions within each row. A separate maximized GTK application runs in the covered scene, changing shared memory accounting.

| Scene | v4 PSS | v5 PSS | Eco PSS | Rust/Wasm PSS |
|---|---:|---:|---:|---:|
| Day | 185.94 | 187.60 | 186.91 | — |
| Rain | 187.56 | 188.57 | 187.91 | 190.74 |
| Snow | 188.45 | 187.25 | 188.49 | 191.68 |
| Night | 186.03 | 186.21 | 186.94 | — |
| Covered | 167.56 | 170.78 | 171.07 | — |

| Scene | v4 RSS | v5 RSS | Eco RSS | Rust/Wasm RSS |
|---|---:|---:|---:|---:|
| Day | 239.97 | 243.70 | 242.71 | — |
| Rain | 242.50 | 244.93 | 243.55 | 246.00 |
| Snow | 244.03 | 242.69 | 244.17 | 247.49 |
| Night | 241.84 | 241.97 | 243.08 | — |
| Covered | 249.46 | 253.58 | 253.49 | — |

Across the five scenes, the largest absolute change in median PSS from v4 to v5 Adaptive was 3.2 MiB. Small differences can come from library sharing and ordinary desktop activity.

### The two Rust experiments

The expensive operation in v4 was repeatedly painting the rain or snow into a surface. V5 draws two seamless sheets when the weather or wind changes. Clutter moves them independently, including a gentle sway. A minute tick that leaves the wind unchanged reuses both textures.

- [Rust compiled to WebAssembly](bench/rust/field.rs) rasterizes each frame in a preallocated 465 × 420 pixel buffer. The benchmark reuses one Wasm instance and [uploads the pixels](bench/rust/renderer.js) to a Cogl texture. It approximates line coverage and flake edges.
- [Native Rust with Cairo](bench/native/field.rs) draws the two sets of drops directly into a borrowed Cairo context. One GObject Introspection call enters the temporary native library per animation step. It uses the same particle counts, speeds, wind, parallax and target size. The native comparison repeats the v5 baseline in an independent set of sessions.

| Scene | Renderer | CPU | RSS | PSS | Calls/s |
|---|---|---:|---:|---:|---:|
| Rain | v5 cached layers | 3.00% | 245.4 | 189.4 | 9.91 |
| Snow | v5 cached layers | 3.06% | 244.0 | 187.8 | 9.90 |
| Rain | Native Rust | 6.15% | 244.4 | 188.4 | 9.91 |
| Snow | Native Rust | 6.09% | 245.2 | 188.9 | 9.90 |

The cached layers used less CPU than both per-frame Rust implementations in rain and snow. These comparisons test three different ways of drawing precipitation. They cannot isolate language speed or predict every possible native renderer. In particular, the two Rust experiments regenerate pixels every frame. The installed extension moves cached textures and loads neither a native module nor a Wasm runtime.

Rust does have a role in the shipped artwork. [The flight generator](artwork/flight.rs) draws 32 wing poses ahead of time. Six birds share the small [atlas](summit@local/flight.png) across monitors. A single texture also supplies the twinkling stars. There is no compiler dependency at installation.

### Optional widgets

| Widget | Median CPU | CPU range | RSS | PSS | Calls/s |
|---|---:|---:|---:|---:|---:|
| Automatic (daylight) | 3.20% | 3.09–3.59% | 244.4 | 188.3 | 9.90 |
| Network | 3.36% | 3.26–3.39% | 244.4 | 188.2 | 9.92 |
| World clock | 3.26% | 2.96–3.69% | 245.6 | 189.5 | 9.92 |
| Hardware | 3.03% | 3.00–3.63% | 244.8 | 188.6 | 9.92 |
| Forecast | 3.19% | 3.16–3.59% | 244.9 | 188.7 | 9.93 |
| Battery | 2.99% | 2.99–3.69% | 243.6 | 187.6 | 9.91 |

These daytime tests use the packaged extension and select one center widget at a time. Automatic shows daylight. The live widgets use local traffic counters, hardware data and UPower. The forecast uses a fixed weather report. The world clock converts the running desktop clock to New York time. RSS and PSS are in MiB. Differences between rows include run-to-run variation. A 30-second window covers only one additional scheduled hardware or battery update.

### Where updates stop

- The scenery normally refreshes once a minute. Weather and location changes can trigger updates too. The same forest silhouette masks the clock, avoiding a second full-screen copy. The background texture uses a long edge of up to about 1,920 physical pixels. Text renders at display resolution. Exports use a 3840 × 2160 canvas with scaled terrain.
- An animation pulse also drives the dashboard. Seconds, weather, system readings and GitHub activity have separate drawing areas. Reading a counter only repaints the system strip when its displayed value changes.
- When windows cover a section of the wallpaper, the corresponding actors stop receiving animation calls. When all screens are covered, both timers stop, along with sampling and new feed requests. GNOME window and display events wake the wallpaper.
- In Eco, or in Adaptive on battery, Mutter's idle monitor can stop animation after two minutes without activity. The clock and visible data continue to update.

#### 4K stress test

A separate [integration test](tests/stress.js) cycled through four combinations of layout, widget, mirror and motion four times. Over the following 70 seconds of rain in Smooth mode, the 3840 × 2160 virtual desktop recorded 1,384 bird animation calls and 1,385 precipitation updates. Neither rain sheet repainted. The landscape and clock face each redrew once and the seconds changed 70 times. Resident memory at the ten-second checkpoints ranged from 249.9 to 251.3 MiB. This short run checks rendering behavior and does not establish long-term memory use.

[Stress observations](bench/results/v5/stress.jsonl) · Reproduce with `./tests/gnome.sh --stress dist/Summit-Live.zip`.

### Method

1. Create a temporary home, private session bus, isolated settings and headless GNOME Shell. Close Overview. Enable only the test copy. [The fixture](bench/fixture.py) fixes the solar and weather inputs, stubs network helpers, and presents AC power with power saver off to the scheduler. The laptop itself was on battery. System readings, clock updates and coverage detection remain active.
2. Wait seven seconds after launching Shell, or ten seconds for the covered case. Verify the configured interval. Record animation callback counts from a separate warm-up marker to extension disable. The [runner](bench/run.sh) checks that animation runs near the expected rate and that a covered session has no callbacks.
3. Collect six consecutive five-second intervals. [The sampler](bench/measure.py) reads user and kernel CPU ticks from `/proc/PID/stat`, measures elapsed monotonic time and records RSS and PSS from `/proc/PID/smaps_rollup` at each interval end.
4. Rotate the main profile order across three trials. The main comparison uses 51 fresh sessions. The native pairs alternate their order over 12 additional sessions. The six widget choices rotate over 18 sessions. Together the runs contain **486 measured intervals across 81 sessions**, about 40.5 minutes of measurements excluding startup.
5. Each session contributes total CPU seconds divided by total elapsed seconds, median RSS and PSS, and one callback rate. Tables show the median of three sessions per cell. Relative differences use unrounded values.

The main comparison used a snapshot of [the v5 rendering code](https://github.com/amitamit10/summit-live/tree/d623e6a4089b14973b78a37f6e69612a22ebb26e) before the optional battery widget and extra desktop hardware readout were added. The selected Automatic widget and its drawing path stayed the same. The [native and 4K tests](https://github.com/amitamit10/summit-live/tree/ea2d91ecce1b6feba94421b91ff51f84c68068c1) include those widgets. The widget measurements use [the final extension archive](https://github.com/amitamit10/summit-live/releases/download/v5.0.0/summit%40local.shell-extension.zip) with the fixes for 12-hour forecasts in fractional time zones and the preferences preview. Each comparison has its own baseline. Tests use normal process scheduling and include variation from other activity on the machine.

[Raw v4](bench/results/v5/v4.jsonl) · [v5 Adaptive](bench/results/v5/v5.jsonl) · [v5 Eco](bench/results/v5/eco.jsonl) · [Rust/Wasm](bench/results/v5/rust.jsonl) · [Native baseline](bench/results/v5/native/retained.jsonl) · [Native Rust](bench/results/v5/native/native.jsonl) · [Widgets](bench/results/v5/widgets.jsonl)

### Reproduce

With a full clone, Python 3.12 and Git tags, these commands summarize the published samples without starting a desktop.

```sh
python3 bench/v5.py
python3 bench/native/compare.py
python3 bench/widgets.py
```

Use the v5.0.0 checkout for these earlier experiments. For fresh measurements, use GNOME 46 with headless Wayland, Mesa software GL, D-Bus, GTK 4 Python bindings, GJS, the GNOME Extensions CLI and GLib schema tools. The widget benchmark expects a present UPower laptop battery, hardware readings and a network adapter. Rust experiments require rustc with the WebAssembly target. The native one also needs Cairo development libraries and `g-ir-compiler`. No benchmark code belongs in your signed-in Shell.

```sh
git fetch --tags
rustup target add wasm32-unknown-unknown
./build.sh
python3 bench/v5.py --run /tmp/summit-v5
python3 bench/native/compare.py --run /tmp/summit-v5/native
python3 bench/widgets.py --run /tmp/summit-v5
```

For the original 5.0 main test, run the v5 script from commit `d623e6a408`. Use a new output directory to keep the published data intact. The main comparison can resume completed sessions from a checkpoint if source files and inputs stay the same. The optional native library, typelib and Wasm module live only in the temporary benchmark copies.

[Earlier v3 and v4 comparisons](https://github.com/amitamit10/summit-live/blob/v4.0.0/BENCHMARKS.md) · [Earlier v2 measurements](bench/history/README.md)
