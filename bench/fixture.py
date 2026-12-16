"""Isolate network, sunlight and AC state in disposable GNOME run copies."""

import os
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
            const scene=GLib.getenv('SUMMIT_SCENE');
            if(scene==='search'){
                // Enter a fresh overview on both builds, then hide its previews
                // the same way GNOME does for search, without issuing a query.
                GLib.timeout_add(GLib.PRIORITY_DEFAULT,3900,()=>{
                    Main.overview.show();
                    return GLib.SOURCE_REMOVE;
                });
                GLib.timeout_add(GLib.PRIORITY_DEFAULT,4700,()=>{
                    if (!this._visible.has('face') || !this._mirrors.active)
                        throw Error('Expected visible workspace previews');
                    Main.overview._overview.controls._workspacesDisplay.setPrimaryWorkspaceVisible(false);
                    return GLib.SOURCE_REMOVE;
                });
            }
            const delay=scene==='covered'?8300:scene==='search'?6000:5100;
            GLib.timeout_add(GLib.PRIORITY_DEFAULT,delay,()=>{
                const value=this._motion ? this._interval : 0;
                GLib.file_set_contents(GLib.get_home_dir()+'/cadence',String(value));
                globalThis.summitSamples={frames:0,start:GLib.get_monotonic_time()};
                return GLib.SOURCE_REMOVE;
            });
        }
""" + s[i:]
layers = ext / "layers.js"
if layers.exists() and "animate(slow) {" in layers.read_text():
    layers.write_text(
        layers.read_text().replace(
            "animate(slow) {",
            """animate(slow) {
        if(globalThis.summitSamples) globalThis.summitSamples.frames++;
    """,
        )
    )
    s = s.replace(
        "disable() {",
        """disable() {
        const report=globalThis.summitSamples;
        if(report) {
            if (GLib.getenv('SUMMIT_SCENE')==='search' && (
                !Main.overview.visible || !this._mirrors.active ||
                this._views.some(v=>v.root.mapped) ||
                [...this._mirrors.clones.keys()].some(node=>node.mapped)))
                throw Error('Expected all desktop and workspace actors to remain hidden');
            const elapsed=GLib.get_monotonic_time()-report.start;
            const fps=report.frames*1000000/elapsed;
            GLib.file_set_contents(GLib.get_home_dir()+'/callbacks',fps.toFixed(3));
        }
    """,
    )
if os.getenv("SUMMIT_WIDGET_CASE"):
    s = s.replace(
        "disable() {",
        """disable() {
        const expected = GLib.getenv('SUMMIT_WIDGET_CASE');
        const {extra, options, state} = this._model;
        if (options.widget !== expected || !this._visible.has('extra') ||
            (expected === 'forecast' && state.outlook.length !== 5) ||
            (expected === 'conditions' && state.local?.uv !== 3.2) ||
            (expected === 'world' && options.homeZone !== 'America/New_York') ||
            (expected === 'hardware' && !extra.hardware?.free) ||
            (expected === 'network' && !extra.network?.history.length) ||
            (expected === 'battery' && !extra.battery))
            throw Error('Requested widget unavailable in this session: '+expected);
    """,
    )
path.write_text(s)

path = ext / "solar.js" if (ext / "solar.js").exists() else ext / "sky.js"
s = path.read_text()
i = re.search(r"function conditions\([^)]*\)\s*\{", s).end()
s = s[:i] + """
    const mode=globalThis.summitFixture || GLib.getenv('SUMMIT_SCENE') || 'day';
    city={name:'Jerusalem',lat:31.78,lon:35.22};
    now=GLib.DateTime.new_utc(2026,12,15,mode==='night'?21:10,0,0);
    const precip=['rain','snow','storm'].includes(mode);
    w={city,time:now.to_unix(),temperature_2m:17,weather_code:({rain:63,snow:73,storm:95})[mode]||0,
       wind_speed_10m:18,wind_direction_10m:270,cloud_cover:precip?90:12,
       apparent_temperature:15,relative_humidity_2m:54,uv_index:3.2,wind_gusts_10m:30,
       forecast:[1,2,3,4,5].map(j=>[now.to_unix()+j*3600,precip?70:0,17-j])};
""" + s[i:]
path.write_text(s if "import GLib" in s else "import GLib from 'gi://GLib';\n" + s)

# Keep the actual meter reads. Override only power inputs to the adaptive
# scheduler so the reference condition does not change if the charger moves.
power = ext / "power.js"
if power.is_file():
    s = power.read_text()
    i = re.search(r"function cadence\([^)]*\)\s*\{", s).end()
    if "function savesWhenIdle" in s:
        s = s.replace(
            "function savesWhenIdle(options, battery) {",
            "function savesWhenIdle(options, battery) { battery={};",
        )
    power.write_text(s[:i] + "\n    battery={}; saver=false;\n" + s[i:])
