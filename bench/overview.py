"""Measure GNOME Shell with the workspace previews hidden by search."""

import argparse
import hashlib
import io
import json
import os
from pathlib import Path
from statistics import median
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from v5 import ROOT, ROUNDS, SAMPLES, aggregate

DEFAULT = ROOT / "bench" / "results" / "v5.1.1"
VERSIONS = ("v5.1.0", "v5.1.1")


def run(folder):
    folder.mkdir(exist_ok=True, parents=True)
    if (folder / "samples.jsonl").exists():
        raise SystemExit("Use an empty directory to protect completed results.")
    archive = ROOT / "dist" / "summit@local.shell-extension.zip"
    package = archive.read_bytes()
    baseline = subprocess.check_output(
        ["git", "archive", "--format=zip", VERSIONS[0], "summit@local"], cwd=ROOT
    )
    with TemporaryDirectory() as tmp:
        before = Path(tmp) / "summit@local"
        after = Path(tmp) / "release"
        with ZipFile(io.BytesIO(baseline)) as z:
            z.extractall(tmp)
        with ZipFile(io.BytesIO(package)) as z:
            z.extractall(after)
        rows = []
        for trial in range(1, ROUNDS + 1):
            for version in VERSIONS if trial % 2 else VERSIONS[::-1]:
                old = version == VERSIONS[0]
                env = dict(
                    os.environ,
                    SUMMIT_SCENE="search",
                    SUMMIT_PROFILE="v5" if old else "paused",
                    SUMMIT_ROUND=str(trial),
                    SUMMIT_SAMPLES=str(SAMPLES),
                    SUMMIT_V5="yes",
                    SUMMIT_WIDGET_CASE="",
                )
                output = subprocess.check_output(
                    ["bench/run.sh", before if old else after],
                    cwd=ROOT,
                    env=env,
                    text=True,
                )
                samples = [
                    dict(json.loads(line), version=version)
                    for line in output.splitlines()
                ]
                cpu, _, _, rate = aggregate(samples)
                print(f"{trial} {version} {cpu:.2f}% CPU {rate:.2f} calls/s", flush=True)
                rows.extend(samples)
    (folder / "samples.jsonl").write_text("".join(json.dumps(r) + "\n" for r in rows))
    (folder / "SHA256SUMS").write_text(
        hashlib.sha256(package).hexdigest() + "  " + archive.name + "\n"
    )


def report(folder):
    rows = [
        json.loads(line) for line in (folder / "samples.jsonl").read_text().splitlines()
    ]
    assert len(rows) == len(VERSIONS) * ROUNDS * SAMPLES
    assert all(r["scene"] == "search" for r in rows)
    for version in VERSIONS:
        groups = [
            aggregate([r for r in rows if r["version"] == version and r["trial"] == i])
            for i in range(1, ROUNDS + 1)
        ]
        assert all(
            (rate == 0 if version == VERSIONS[1] else 8.5 <= rate <= 10.6)
            for _, _, _, rate in groups
        )
        cpu, rss, pss, fps = map(median, zip(*groups))
        print(f"| {version} | {cpu:.2f}% | {rss:.1f} | {pss:.1f} | {fps:.2f} |")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("folder", type=Path, nargs="?", default=DEFAULT)
    parser.add_argument("--run", action="store_true")
    args = parser.parse_args()
    if args.run:
        run(args.folder.resolve())
    report(args.folder.resolve())
