"""Report the median session CPU and resident memory for a full comparison."""

import argparse
import json
from pathlib import Path
from statistics import median


def load(path, scenes=("day", "rain", "night", "covered")):
    rows = [json.loads(line) for line in path.read_text().splitlines()]
    assert len(rows) == len(scenes) * 12, f"Incomplete samples in {path}"
    result = {}
    for scene in scenes:
        trials = []
        for trial in (1, 2, 3):
            samples = [r for r in rows if r["scene"] == scene and r["trial"] == trial]
            assert [r["interval"] for r in samples] == [1, 2, 3, 4]
            cpu = (
                100
                * sum(r["cpu_seconds"] for r in samples)
                / sum(r["elapsed"] for r in samples)
            )
            rss, pss = (median(r[key] for r in samples) for key in ("rss", "pss"))
            trials.append((cpu, rss, pss))
        result[scene] = tuple(map(median, zip(*trials)))
    return result


def report(folder):
    v3, v4, eco = [load(folder / f"{name}.jsonl") for name in ("v3", "v4", "eco")]
    print("| Scene | v3 CPU | v4 CPU | v4 Eco CPU | v3 → v4 CPU change |")
    print("|---|---:|---:|---:|---:|")
    for scene in v3:
        a, b, c = (v[scene][0] for v in (v3, v4, eco))
        change = f"{100*(b/a-1):+.1f}%" if a >= 1 else "Near idle"
        print(f"| {scene.title()} | {a:.2f}% | {b:.2f}% | {c:.2f}% | {change} |")
    print()
    print("| Scene | v3 RSS | v4 RSS | Eco RSS | v3 PSS | v4 PSS | Eco PSS |")
    print("|---|---:|---:|---:|---:|---:|---:|")
    for scene in v3:
        cells = [profile[scene][k] for k in (1, 2) for profile in (v3, v4, eco)]
        print(f"| {scene.title()} | " + " | ".join(f"{x:.1f}" for x in cells) + " |")


def matched(folder):
    scenes = ("day", "rain", "night")
    a = load(folder / "matched-v3.jsonl", scenes)
    b = load(folder / "matched-v4.jsonl", scenes)
    print("| Scene | v3 CPU | v4 at v3 animation rates | CPU change |")
    print("|---|---:|---:|---:|")
    for scene in scenes:
        x, y = a[scene][0], b[scene][0]
        print(f"| {scene.title()} | {x:.2f}% | {y:.2f}% | {100*(y/x-1):+.1f}% |")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "folder", nargs="?", type=Path, default=Path(__file__).with_name("results")
    )
    parser.add_argument("--matched", action="store_true")
    args = parser.parse_args()
    if args.matched:
        matched(args.folder)
    else:
        report(args.folder)
