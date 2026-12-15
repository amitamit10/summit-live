"""Measure v4, v5 and an experimental Rust renderer in isolated GNOME sessions."""

import argparse
import hashlib
import io
import json
import os
from pathlib import Path
from statistics import median
import subprocess
import tarfile
import tempfile
import shutil

ROOT = Path(__file__).resolve().parents[1]
DEFAULT = ROOT / "bench" / "results" / "v5"
SCENES = ("day", "rain", "snow", "night", "covered")
ROUNDS = 3
SAMPLES = 6


def profiles(scene):
    return (
        ("v4", "v5", "eco", "rust")
        if scene in ("rain", "snow")
        else ("v4", "v5", "eco")
    )


def run(out):
    out.mkdir(exist_ok=True, parents=True)
    with tempfile.TemporaryDirectory() as scratch:
        base = Path(scratch)
        data = subprocess.check_output(
            ["git", "archive", "v4.0.0", "summit@local"], cwd=ROOT
        )
        with tarfile.open(fileobj=io.BytesIO(data)) as archive:
            archive.extractall(base, filter="data")
        old = base / "summit@local"
        new = base / "v5"
        rust = base / "rust"
        shutil.copytree(ROOT / "summit@local", new)
        subprocess.run(
            ["python3", "bench/rust/prepare.py", new, rust], check=True, cwd=ROOT
        )
        sources = dict(v4=old, v5=new, eco=new, rust=rust)
        # Keep completed trials across an interrupted run, provided all the
        # sources and test inputs are still identical.
        digest = hashlib.sha256()
        for folder in (old, rust, ROOT / "bench"):
            for item in sorted(folder.rglob("*")):
                if item.is_file() and item.suffix in {
                    ".js",
                    ".rs",
                    ".py",
                    ".sh",
                    ".json",
                    ".png",
                    ".xml",
                    ".wasm",
                }:
                    digest.update(item.read_bytes())
        checkpoint = out / (".trials-" + digest.hexdigest()[:16])
        checkpoint.mkdir(exist_ok=True)
        for trial in range(1, ROUNDS + 1):
            for scene in SCENES:
                versions = profiles(scene)
                offset = (trial - 1) % len(versions)
                for version in versions[offset:] + versions[:offset]:
                    print(f"Trial {trial}  {scene:8}  {version:5} ", end="", flush=True)
                    env = dict(
                        os.environ,
                        SUMMIT_SCENE=scene,
                        SUMMIT_PROFILE=version,
                        SUMMIT_ROUND=str(trial),
                        SUMMIT_SAMPLES=str(SAMPLES),
                        SUMMIT_V5="yes",
                    )
                    saved = checkpoint / f"{version}-{scene}-{trial}.jsonl"
                    if saved.exists():
                        result = saved.read_text()
                    else:
                        result = subprocess.check_output(
                            ["bench/run.sh", sources[version]],
                            text=True,
                            env=env,
                            cwd=ROOT,
                        )
                    samples = [json.loads(line) for line in result.splitlines()]
                    cpu, rss, pss, fps = aggregate(samples)
                    saved.write_text(result)
                    print(
                        f"{cpu:.2f}% CPU  {pss:.1f} MiB PSS  {fps:.2f} callbacks/s",
                        flush=True,
                    )
                    with (base / (version + ".jsonl")).open("a") as f:
                        f.write(result)
        load(base)
        for version in sources:
            shutil.copyfile(base / (version + ".jsonl"), out / (version + ".jsonl"))
        for item in checkpoint.glob("*.jsonl"):
            item.unlink()
        checkpoint.rmdir()


def aggregate(rows):
    assert [row["interval"] for row in rows] == list(range(1, SAMPLES + 1))
    assert len({row["session_fps"] for row in rows}) == 1
    cpu = 100 * sum(r["cpu_seconds"] for r in rows) / sum(r["elapsed"] for r in rows)
    return (
        cpu,
        median(r["rss"] for r in rows),
        median(r["pss"] for r in rows),
        rows[0]["session_fps"],
    )


def load(folder):
    values = {scene: {} for scene in SCENES}
    for version in ("v4", "v5", "eco", "rust"):
        items = [
            json.loads(line)
            for line in (folder / (version + ".jsonl")).read_text().splitlines()
        ]
        scenes = [s for s in SCENES if version in profiles(s)]
        assert len(items) == len(scenes) * ROUNDS * SAMPLES
        for scene in scenes:
            trials = []
            for i in range(1, ROUNDS + 1):
                trials.append(
                    aggregate(
                        [r for r in items if r["scene"] == scene and r["trial"] == i]
                    )
                )
            values[scene][version] = list(map(median, zip(*trials)))
    return values


def report(folder):
    results = load(folder)
    print("| Scene | v4 CPU | v5 CPU | v5 Eco CPU | v5 Rust trial CPU | v4 to v5 |")
    print("|---|---:|---:|---:|---:|---:|")
    for scene, versions in results.items():
        old, new, eco = [versions[v][0] for v in ("v4", "v5", "eco")]
        rust = f"{versions['rust'][0]:.2f}%" if "rust" in versions else "—"
        delta = f"{100*(new/old-1):+.1f}%" if scene != "covered" else "Near idle"
        print(
            f"| {scene.title()} | {old:.2f}% | {new:.2f}% | {eco:.2f}% | {rust} | {delta} |"
        )
    for metric, label in [(1, "RSS"), (2, "PSS"), (3, "callbacks/s")]:
        print(f"\n| Scene | v4 {label} | v5 {label} | Eco {label} | Rust {label} |")
        print("|---|---:|---:|---:|---:|")
        for scene, versions in results.items():
            cells = [
                f"{versions[v][metric]:.2f}" if v in versions else "—"
                for v in ("v4", "v5", "eco", "rust")
            ]
            print(f"| {scene.title()} | " + " | ".join(cells) + " |")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("folder", type=Path, nargs="?", default=DEFAULT)
    parser.add_argument(
        "--run",
        action="store_true",
        help="Benchmark and write a new set of measurements",
    )
    args = parser.parse_args()
    if args.run:
        run(args.folder.resolve())
    report(args.folder.resolve())
