"""Isolate network, sunlight and AC state in disposable GNOME run copies."""

import re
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
        if(GLib.getenv('SUMMIT_PROFILE')){
            const delay=GLib.getenv('SUMMIT_SCENE')==='covered'?8300:5100;
            GLib.timeout_add(GLib.PRIORITY_DEFAULT,delay,()=>{
                const value=this._motion ? this._interval : 0;
                GLib.file_set_contents(GLib.get_home_dir()+'/cadence',String(value));
                return GLib.SOURCE_REMOVE;
            });
        }
""" + s[i:]
path.write_text(s)

path = ext / "solar.js" if (ext / "solar.js").exists() else ext / "sky.js"
s = path.read_text()
i = re.search(r"function conditions\([^)]*\)\s*\{", s).end()
s = s[:i] + """
    const mode=GLib.getenv('SUMMIT_SCENE') || 'day';
    city={name:'Jerusalem',lat:31.78,lon:35.22};
    now=GLib.DateTime.new_utc(2026,12,15,mode==='night'?21:10,0,0);
    w={city,time:now.to_unix(),temperature_2m:17,weather_code:mode==='rain'?63:0,
       wind_speed_10m:18,wind_direction_10m:270,cloud_cover:mode==='rain'?90:12};
""" + s[i:]
path.write_text(s if "import GLib" in s else "import GLib from 'gi://GLib';\n" + s)

# Keep the actual meter reads. Override only power inputs to the adaptive
# scheduler so the reference condition does not change if the charger moves.
power = ext / "power.js"
if power.is_file():
    s = power.read_text()
    i = re.search(r"function cadence\([^)]*\)\s*\{", s).end()
    power.write_text(s[:i] + "\n    battery={}; saver=false;\n" + s[i:])
