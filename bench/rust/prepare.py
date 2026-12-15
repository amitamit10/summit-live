"""Build a temporary copy of v5 with Rust handling rain and snow at runtime."""

import shutil
import subprocess
import sys
from pathlib import Path

src, dest = map(Path, sys.argv[1:])
here = Path(__file__).parent
shutil.copytree(src, dest)
subprocess.run(
    [
        "rustc",
        "--target",
        "wasm32-unknown-unknown",
        "--edition=2021",
        "-Copt-level=3",
        "-Cpanic=abort",
        "-Cstrip=symbols",
        "-Clink-arg=-zstack-size=32768",
        "--crate-type=cdylib",
        here / "field.rs",
        "-o",
        dest / "field.wasm",
    ],
    check=True,
)
shutil.copyfile(here / "renderer.js", dest / "renderer.js")
motion = dest / "motion.js"
text = motion.read_text()
assert text.count("const drops =") == 1
motion.write_text(text.replace("const drops =", "export const drops ="))
layers = dest / "layers.js"
text = layers.read_text()
start = text.index("function weatherLayer(")
end = text.index("// Retain static textures", start)
layers.write_text(
    "import {weatherLayer} from './renderer.js';\n" + text[:start] + text[end:]
)
