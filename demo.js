import Cairo from 'cairo';
import GLib from 'gi://GLib';
import { defaults, read } from './summit@local/scene.js';
import { loadArt } from './summit@local/sky.js';
import { draw, example, scenarios } from './summit@local/render.js';

const art = loadArt('summit@local');
const stats = JSON.parse(read('summit@local/stats.json'));
const still = ARGV.includes('--stills');
const width = Number(GLib.getenv('WIDTH') || (still ? 1440 : 1280));
const height = Number(GLib.getenv('HEIGHT') || (still ? 810 : 720));
const opts = { ...defaults, ...JSON.parse(GLib.getenv('CONFIG') || '{}') };
const path = GLib.getenv('OUT') || 'preview';
const fps = Number(GLib.getenv('FPS') || 20);
const seconds = Number(GLib.getenv('DURATION') || 3);
let offset = 0;

const scenes =
  GLib.getenv('SCENES')?.split(',').map(Number) ??
  (still ? scenarios.map((_, i) => i) : [0, 1, 2, 5, 6, 3]);
for (const index of scenes) {
  const { now, city, weather, meters, extra } = example(index);
  for (let i = 0; i < (still ? 1 : fps * seconds); i++) {
    const surface = new Cairo.ImageSurface(Cairo.Format.RGB24, width, height);
    const c = new Cairo.Context(surface);
    draw(
      c,
      width,
      height,
      art,
      now.add_seconds(Math.floor(i / fps)),
      city,
      opts.weather ? weather : null,
      opts,
      meters,
      stats,
      (Math.PI * (i / fps + offset + 1)) / 6,
      extra,
    );
    surface.writeToPNG(still ? path + '/' + now.get_hour() + '.png' : '/dev/stdout');
    c.$dispose();
    surface.finish();
    if (!(i % 12)) imports.system.gc();
  }
  if (!still) offset += seconds;
}
