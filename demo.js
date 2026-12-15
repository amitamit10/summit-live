import Cairo from 'cairo';
import GLib from 'gi://GLib';
import { defaults, read } from './summit@local/scene.js';
import { loadArt } from './summit@local/sky.js';
import { draw, example, scenarios } from './summit@local/render.js';

const art = loadArt('summit@local');
const stats = JSON.parse(read('summit@local/stats.json'));
const still = ARGV.includes('--stills');
const tour = ARGV.includes('--tour');
const width = Number(GLib.getenv('WIDTH') || (still ? 1440 : 1280));
const height = Number(GLib.getenv('HEIGHT') || (still ? 810 : 720));
const custom = JSON.parse(GLib.getenv('CONFIG') || '{}');
const path = GLib.getenv('OUT') || 'preview';
const fps = Number(GLib.getenv('FPS') || 20);
const seconds = Number(GLib.getenv('DURATION') || 3);
let offset = 0;

// The film uses example data only. The last scene crosses midnight in Japan
// while the automatic widget keeps the earlier date and time back home.
const tourOrder = [0, 4, 5, 1, 2, 8, 6, 3, 7];
const tourOptions = {
  0: { widget: 'battery' },
  4: { widget: 'hardware' },
  5: { widget: 'network' },
  6: { layout: 'art' },
  7: { travel: 'network', homeZone: 'Asia/Jerusalem' },
  8: { widget: 'conditions', mirror: true },
};

function scene(index) {
  if (index === 8) {
    const sample = example(1);
    const now = GLib.DateTime.new(
      GLib.TimeZone.new_identifier('Asia/Tokyo'),
      2026,
      9,
      22,
      15,
      48,
      8,
    );
    const city = { name: 'Hakone', lat: 35.23, lon: 139.11 };
    return {
      ...sample,
      now,
      city,
      weather: {
        ...sample.weather,
        city,
        time: now.to_unix(),
        temperature_2m: 23,
        apparent_temperature: 24,
        weather_code: 1,
        cloud_cover: 22,
        relative_humidity_2m: 67,
        uv_index: 2.1,
        forecast: [],
      },
    };
  }
  if (index !== 7) return example(index);
  const sample = example(3);
  const now = GLib.DateTime.new(GLib.TimeZone.new_identifier('Asia/Tokyo'), 2026, 12, 16, 0, 21, 8);
  const city = { name: 'Kyoto', lat: 35.01, lon: 135.77 };
  return {
    ...sample,
    now,
    city,
    weather: { ...sample.weather, city, time: now.to_unix(), forecast: [] },
  };
}

const scenes =
  GLib.getenv('SCENES')?.split(',').map(Number) ??
  (tour ? tourOrder : still ? scenarios.map((_, i) => i) : [0, 1, 2, 5, 6, 3]);
for (const index of scenes) {
  const opts = { ...defaults, ...(tour ? tourOptions[index] : {}), ...custom };
  const { now, city, weather, meters, extra } = scene(index);
  for (let i = 0; i < (still ? 1 : fps * seconds); i++) {
    if (tour && i === 2 * fps) {
      meters[0].value = 12;
      const net = extra.network;
      net.down = 1670000;
      net.up = 492000;
      net.history = [...net.history.slice(1), [net.down, net.up]];
    }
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
    const name = index === 7 ? 'travel' : index === 8 ? 'conditions' : now.get_hour();
    surface.writeToPNG(still ? path + '/' + name + '.png' : '/dev/stdout');
    c.$dispose();
    surface.finish();
    if (!(i % 12)) imports.system.gc();
  }
  if (!still) offset += seconds;
}
