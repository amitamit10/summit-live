"""Measure the sealed v5 extension archive with each active center widget."""

import argparse
import json
import os
from pathlib import Path
from statistics import median
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from v5 import ROOT, DEFAULT, ROUNDS, SAMPLES, aggregate

WIDGETS = ("auto", "network", "world", "hardware", "forecast", "battery")


def run(folder, archive):
    folder.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory() as scratch:
        ext = Path(scratch) / "summit@local"
        with ZipFile(archive) as package:
            package.extractall(ext)
        results = []
        for n in range(ROUNDS):
            # Every setting gets one turn early, one in the middle and one late.
            order = WIDGETS[2 * n :] + WIDGETS[: 2 * n]
            for widget in order:
                print(f"Trial {n+1} {widget:10}", end="", flush=True)
                env = dict(
                    os.environ,
                    SUMMIT_SCENE="day",
                    SUMMIT_PROFILE="v5",
                    SUMMIT_ROUND=str(n + 1),
                    SUMMIT_SAMPLES=str(SAMPLES),
                    SUMMIT_V5="yes",
                    SUMMIT_WIDGET_CASE=widget,
                )
                raw = subprocess.check_output(
                    ["bench/run.sh", ext], env=env, cwd=ROOT, text=True
                )
                rows = [json.loads(line) for line in raw.splitlines()]
                cpu, _, pss, rate = aggregate(rows)
                print(
                    f" {cpu:.2f}% CPU  {pss:.1f} MiB PSS  {rate:.2f} callbacks/s",
                    flush=True,
                )
                results.extend(dict(row, widget=widget) for row in rows)
        (folder / "widgets.jsonl").write_text(
            "".join(json.dumps(row) + "\n" for row in results)
        )


def load(folder):
    rows = [
        json.loads(line) for line in (folder / "widgets.jsonl").read_text().splitlines()
    ]
    assert len(rows) == len(WIDGETS) * ROUNDS * SAMPLES
    result = {}
    for widget in WIDGETS:
        trials = [
            aggregate(
                [r for r in rows if r["trial"] == trial and r["widget"] == widget]
            )
            for trial in range(1, ROUNDS + 1)
        ]
        cpus = [trial[0] for trial in trials]
        result[widget] = [*map(median, zip(*trials)), min(cpus), max(cpus)]
    return result


def report(folder):
    print("| Widget | Median CPU | CPU range | RSS | PSS | Calls/s |")
    print("|---|---:|---:|---:|---:|---:|")
    for widget, (cpu, rss, pss, rate, low, high) in load(folder).items():
        print(
            f"| {widget.title()} | {cpu:.2f}% | {low:.2f}–{high:.2f}% |"
            f" {rss:.1f} | {pss:.1f} | {rate:.2f} |"
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("folder", type=Path, nargs="?", default=DEFAULT)
    parser.add_argument("--run", action="store_true")
    parser.add_argument(
        "--archive",
        type=Path,
        default=ROOT / "dist" / "summit@local.shell-extension.zip",
    )
    args = parser.parse_args()
    if args.run:
        run(args.folder.resolve(), args.archive.resolve())
    report(args.folder.resolve())
