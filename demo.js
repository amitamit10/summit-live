import Cairo from 'cairo';
import GLib from 'gi://GLib';
import { waves, birds } from './summit@local/scene.js';
import { precipitation } from './summit@local/sky.js';
import { dashboard, read } from './summit@local/scene.js';
import { conditions, landscape } from './summit@local/sky.js';
const art = Cairo.ImageSurface.createFromPNG('summit@local/ridges.png');
const stats = JSON.parse(read('summit@local/stats.json')),
  city = JSON.parse(read('summit@local/city.json'));
const meters = [
  { name: 'CPU', value: 8 },
  { name: 'Memory', value: 76 },
  { name: 'Charging', value: 28 },
];
const scenes = [
  [6, 54, 1, 15, 9],
  [12, 15, 0, 3, 19],
  [14, 32, 63, 96, 12],
  [22, 10, 0, 0, 6],
];
for (const [h, min, code, cover, temp] of scenes) {
  const now = GLib.DateTime.new_local(2026, 12, 15, h, min, 0);
  const s = conditions(now, city, {
    city,
    time: now.to_unix(),
    weather_code: code,
    cloud_cover: cover,
    temperature_2m: temp,
    wind_speed_10m: code === 63 ? 22 : 4,
  });
  const base = new Cairo.ImageSurface(Cairo.Format.RGB24, 960, 540);
  const bg = new Cairo.Context(base);
  bg.scale(0.25, 0.25);
  landscape(bg, s, art);
  bg.$dispose();
  for (let i = 0; i < (ARGV.includes('--stills') ? 1 : 48); i++) {
    const surf = new Cairo.ImageSurface(Cairo.Format.RGB24, 960, 540);
    const c = new Cairo.Context(surf);
    c.setSourceSurface(base, 0, 0);
    c.paint();
    c.scale(0.25, 0.25);
    const t = (i * Math.PI) / 96;
    waves(c, t);
    if (s.night < 0.6 && !s.storm) birds(c, t);
    c.save();
    c.translate(1980, 0);
    precipitation(c, s, t);
    c.restore();
    dashboard(c, now.add_seconds(Math.floor(i / 16)), meters, stats, s);
    if (ARGV.includes('--stills')) surf.writeToPNG('preview/' + h + '.png');
    else surf.writeToPNG('/dev/stdout');
    c.$dispose();
    surf.finish();
    if (!(i % 16)) imports.system.gc();
  }
  base.finish();
}
