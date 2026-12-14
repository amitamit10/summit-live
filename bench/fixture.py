import sys
from pathlib import Path

ext = Path(sys.argv[1])
for file in ["weather.py", "refresh.py"]:
    (ext / file).write_text("raise SystemExit(1)\n")
path = ext / "extension.js"
s = path.read_text()
i = s.index("enable() {") + len("enable() {")
s = s[:i] + """
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, 3200, () => {
            Main.overview.hide();
            return GLib.SOURCE_REMOVE;
        });
""" + s[i:]
path.write_text(s)
path = ext / "sky.js"
s = path.read_text()
i = s.index("{", s.index("function conditions(")) + 1
s = s[:i] + """
    const mode=GLib.getenv('SUMMIT_SCENE') || 'day';
    now=GLib.DateTime.new_utc(2026,12,15,mode==='night'?21:10,0,0);
    w={city,time:now.to_unix(),temperature_2m:17,weather_code:mode==='rain'?63:0,
       wind_speed_10m:18,wind_direction_10m:270,cloud_cover:mode==='rain'?90:12};
""" + s[i:]
path.write_text("import GLib from 'gi://GLib';\n" + s)
