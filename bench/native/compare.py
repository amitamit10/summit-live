"""Compare a native Rust/Cairo renderer against the packaged v5 renderer.

The optional library and its GObject Introspection data are compiled inside a
temporary folder and used only by the isolated GNOME sessions. Never install
these experimental files into a signed-in Shell.
"""

import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from v5 import ROOT, DEFAULT, SAMPLES, ROUNDS, aggregate

SCENES = ("rain", "snow")
ENGINES = ("retained", "native")


def prepare(src, dest):
    shutil.copytree(src, dest)
    subprocess.run(
        [
            "rustc",
            "--edition=2021",
            "--crate-type=cdylib",
            "-O",
            "-Cpanic=abort",
            "-Cstrip=symbols",
            HERE / "field.rs",
            "-o",
            dest / "libsummitrain.so",
        ],
        check=True,
    )
    subprocess.run(
        [
            "g-ir-compiler",
            HERE / "SummitRain-1.0.gir",
            "-o",
            dest / "SummitRain-1.0.typelib",
        ],
        check=True,
    )
    source = dest / "layers.js"
    js = source.read_text()
    start = js.index("function weatherLayer(")
    end = js.index("// Retain static textures", start)
    js = js[:start] + js[end:]
    target = "retained('weatherFX', 1980, 0, rainWidth, rainHeight, weatherLayer);"
    assert js.count(target) == 1
    js = js.replace(
        target,
        """effect('weatherFX', 1980, 0, rainWidth, rainHeight, (c,s,t)=>{
        c.translate(1980,0);
        if (s.rain || s.snow)
          SummitRain.draw(c,t,0.008*Math.min(s.wind,65)*s.drift,s.snow,s.storm);
    },465);""",
    )
    source.write_text("""import GLib from 'gi://GLib';
import GIRepository from 'gi://GIRepository?version=2.0';
const folder=GLib.path_get_dirname(GLib.filename_from_uri(import.meta.url)[0]);
GIRepository.Repository.prepend_search_path(folder);
GIRepository.Repository.prepend_library_path(folder);
const SummitRain=imports.gi.SummitRain;
""" + js)


def run(out):
    out.mkdir(exist_ok=True, parents=True)
    with TemporaryDirectory() as temp:
        source = Path(temp)
        shutil.copytree(ROOT / "summit@local", source / "retained")
        prepare(source / "retained", source / "native")
        for trial in range(1, ROUNDS + 1):
            for scene in SCENES:
                order = (
                    ENGINES if (trial % 2 == 1) == (scene == "rain") else ENGINES[::-1]
                )
                for renderer in order:
                    print(
                        f"Trial {trial}  {scene:7}  {renderer:9} ", end="", flush=True
                    )
                    env = dict(
                        os.environ,
                        SUMMIT_SCENE=scene,
                        SUMMIT_PROFILE="v5",
                        SUMMIT_ROUND=str(trial),
                        SUMMIT_SAMPLES=str(SAMPLES),
                        SUMMIT_V5="yes",
                    )
                    result = subprocess.check_output(
                        ["bench/run.sh", source / renderer],
                        env=env,
                        cwd=ROOT,
                        text=True,
                    )
                    cpu, _, pss, fps = aggregate(
                        [json.loads(line) for line in result.splitlines()]
                    )
                    print(
                        f"{cpu:.2f}% CPU  {pss:.1f} MiB PSS  {fps:.2f} callbacks/s",
                        flush=True,
                    )
                    with (source / (renderer + ".jsonl")).open("a") as f:
                        f.write(result)
        for renderer in ENGINES:
            shutil.copyfile(source / (renderer + ".jsonl"), out / (renderer + ".jsonl"))


def report(out):
    from statistics import median

    data = {}
    for renderer in ENGINES:
        rows = [
            json.loads(line)
            for line in (out / (renderer + ".jsonl")).read_text().splitlines()
        ]
        assert len(rows) == len(SCENES) * SAMPLES * ROUNDS
        for scene in SCENES:
            groups = [
                aggregate([r for r in rows if r["trial"] == i and r["scene"] == scene])
                for i in range(1, ROUNDS + 1)
            ]
            data[scene, renderer] = list(map(median, zip(*groups)))
    print("| Scene | Renderer | CPU | RSS | PSS | Calls/s |")
    print("|---|---|---:|---:|---:|---:|")
    for (scene, name), (cpu, rss, pss, fps) in data.items():
        print(
            f"| {scene.title()} | {name} | {cpu:.2f}% | {rss:.1f} | {pss:.1f} | {fps:.2f} |"
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("folder", type=Path, nargs="?", default=DEFAULT / "native")
    parser.add_argument("--run", action="store_true")
    args = parser.parse_args()
    if args.run:
        run(args.folder.resolve())
    report(args.folder.resolve())
