"""Give the v4 test copy v3's frame intervals without changing its renderer."""

from pathlib import Path
import sys

root = Path(sys.argv[1])
extension = root / "extension.js"
layers = root / "layers.js"
code = extension.read_text()
# In v3, birds and rain moved at 83 ms. Stars used 250 ms. The top lines
# updated every fourth fast frame or every second night frame.
call = "this._setInterval(interval);"
slow = "const slow = frame++ % stride === 0;"
assert code.count(call) == code.count(slow) == 1
code = code.replace(
    call, "this._setInterval(interval ? (model.state.night >= .6 ? 250 : 83) : 0);"
)
code = code.replace(slow, "const slow = ++frame % (interval === 83 ? 4 : 2) === 0;")
extension.write_text(code)
code = layers.read_text()
fast_effects = "this.repaint('birds', 'weatherFX');"
slow_effects = "this.repaint('stars', 'glints');"
assert code.count(fast_effects) == code.count(slow_effects) == 1
code = code.replace(fast_effects, "this.repaint('birds', 'weatherFX', 'stars');")
layers.write_text(code.replace(slow_effects, "this.repaint('glints');"))
