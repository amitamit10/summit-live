"""Compare the v5.1 extension zip with v4 and the original v5 dashboard.

Each release uses the same isolated compositor fixture. Run only one instance
at a time, on an otherwise quiet machine. No online services are contacted.
"""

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

from v5 import ROOT, SCENES, ROUNDS, SAMPLES, aggregate

DEFAULT = ROOT / "bench" / "results" / "v5.1"


def cases(scene):
    # Compare the extra artwork and the new optional widget separately.
    if scene == "day":
        return ("v4", "v5.0", "v5.1", "conditions")
    return ("v4", "v5.1")


def run(folder, archive):
    folder.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory() as scratch:
        sources = {}
        for profile in ("v4", "v5.0"):
            tag = "v4.0.0" if profile == "v4" else "v5.0.0"
            data = subprocess.check_output(
                ["git", "archive", "--format=zip", tag, "summit@local"], cwd=ROOT
            )
            with ZipFile(io.BytesIO(data)) as z:
                z.extractall(Path(scratch) / profile)
            sources[profile] = Path(scratch) / profile / "summit@local"
        package = archive.read_bytes()
        with ZipFile(io.BytesIO(package)) as z:
            sources["conditions"] = sources["v5.1"] = Path(scratch) / "current"
            z.extractall(sources["v5.1"])
        digest = hashlib.sha256(package).hexdigest()
        print("Extension SHA-256", digest, flush=True)
        # A suspended laptop or an interrupted run must not require repeating
        # earlier sessions or mixing results from different fixtures.
        inputs = hashlib.sha256(package)
        for name in (
            "release.py",
            "fixture.py",
            "measure.py",
            "run.sh",
            "cover.py",
            "v5.py",
        ):
            inputs.update((ROOT / "bench" / name).read_bytes())
        for tag in ("v4.0.0", "v5.0.0"):
            inputs.update(
                subprocess.check_output(
                    ["git", "rev-parse", tag + "^{commit}"], cwd=ROOT
                )
            )
        checkpoint = folder / (".measure-" + inputs.hexdigest()[:16])
        checkpoint.mkdir(exist_ok=True)
        if (folder / "samples.jsonl").exists():
            raise SystemExit("Use a fresh folder to protect completed measurements.")
        with (checkpoint / "all").open("w") as out:
            for trial in range(1, ROUNDS + 1):
                for index, scene in enumerate(SCENES):
                    labels = cases(scene)
                    k = (trial - 1 + index) % len(labels)
                    for profile in labels[k:] + labels[:k]:
                        env = dict(
                            os.environ,
                            SUMMIT_SCENE=scene,
                            SUMMIT_PROFILE="v4" if profile == "v4" else "v5",
                            SUMMIT_ROUND=str(trial),
                            SUMMIT_SAMPLES=str(SAMPLES),
                            SUMMIT_V5="yes",
                            SUMMIT_WIDGET_CASE=(
                                "conditions" if profile == "conditions" else ""
                            ),
                        )
                        saved = checkpoint / f"{trial}-{scene}-{profile}.jsonl"
                        if saved.exists():
                            raw = saved.read_text()
                        else:
                            raw = subprocess.check_output(
                                ["bench/run.sh", sources[profile]],
                                env=env,
                                cwd=ROOT,
                                text=True,
                            )
                        rows = [json.loads(line) for line in raw.splitlines()]
                        cpu, _, pss, rate = aggregate(rows)
                        if not saved.exists():
                            temp = checkpoint / "latest"
                            temp.write_text(raw)
                            temp.replace(saved)
                        for row in rows:
                            print(json.dumps(dict(row, profile=profile)), file=out)
                        out.flush()
                        print(
                            f"{trial} {scene:8} {profile:10} {cpu:.2f}% CPU  {pss:.1f} MiB PSS  {rate:.2f}/s",
                            flush=True,
                        )
        (checkpoint / "all").rename(folder / "samples.jsonl")
        for saved in checkpoint.glob("*.jsonl"):
            saved.unlink()
        checkpoint.rmdir()
        (folder / "SHA256SUMS").write_text(digest + "  " + archive.name + "\n")


def load(folder):
    rows = [
        json.loads(line) for line in (folder / "samples.jsonl").read_text().splitlines()
    ]
    assert len(rows) == sum(len(cases(s)) for s in SCENES) * ROUNDS * SAMPLES
    results = {}
    for scene in SCENES:
        results[scene] = {}
        for profile in cases(scene):
            values = [
                aggregate(
                    [
                        r
                        for r in rows
                        if r["scene"] == scene
                        and r["profile"] == profile
                        and r["trial"] == trial
                    ]
                )
                for trial in range(1, ROUNDS + 1)
            ]
            results[scene][profile] = list(map(median, zip(*values)))
    return results


def report(folder):
    for scene, cases_ in load(folder).items():
        for name, (cpu, rss, pss, rate) in cases_.items():
            print(
                f"| {scene.title()} | {name} | {cpu:.2f}% | {rss:.1f} | {pss:.1f} | {rate:.2f} |"
            )
        print(
            "CPU change",
            (
                f"{100*(cases_['v5.1'][0]/cases_['v4'][0]-1):+.1f}%"
                if scene != "covered"
                else "Near idle"
            ),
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
