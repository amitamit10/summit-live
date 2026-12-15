// Compare the alpha of real and transparent artwork in the same Cairo strips.
// This tests what the user can read, independent of the landscape colors.
import Cairo from 'cairo';
import Gdk from 'gi://Gdk?version=4.0';
import GLib from 'gi://GLib';
import { defaults, composition, panels, strip } from '../summit@local/scene.js';
import { loadArt, conditions } from '../summit@local/sky.js';
import { example } from '../summit@local/render.js';

const art = loadArt('summit@local');
const transparent = new Cairo.ImageSurface(Cairo.Format.A8, 1, 1);
const blank = { terrain: () => transparent, pines: transparent };
const sample = example(1);
const state = conditions(sample.now, sample.city, sample.weather);
const widths = [
  [1280, 720],
  [1920, 1080],
  [1280, 1024],
  [1260, 1080],
  [2560, 1080],
  [3840, 1080],
  [3840, 2160],
];

function alpha(panel, box, options, now, art) {
  const w = Math.ceil(panel.w * panel.scale),
    h = Math.ceil(panel.h * panel.scale);
  const surface = new Cairo.ImageSurface(Cairo.Format.ARGB32, w, h);
  const c = new Cairo.Context(surface);
  try {
    strip(c, panel, box, { art, options, now, state, meters: sample.meters });
    const data = Gdk.pixbuf_get_from_surface(surface, 0, 0, w, h).get_pixels();
    const start = Math.floor(panel.scale * (panel.part === 'meters' ? 205 : 143)) * w * 4;
    let ink = 0;
    for (let i = start + 3; i < data.length; i += 4) ink += data[i];
    return { ink, text: panel.part === 'meters' ? data.slice(0, start) : null };
  } finally {
    c.$dispose();
    surface.finish();
  }
}

const clocks = [],
  tracks = [];
for (const mirror of [false, true]) {
  for (const [w, h] of widths) {
    const options = { ...defaults, mirror };
    const box = composition(w, h, options);
    const parts = panels(box, options);
    const meter = parts.find((p) => p.part === 'meters');
    const face = parts.find((p) => p.part === 'face');
    const plain = alpha(meter, box, options, sample.now, blank);
    const masked = alpha(meter, box, options, sample.now, art);
    if (!plain.text.some((x) => x) || !plain.text.every((x, i) => masked.text[i] === x))
      throw Error('Foreground obscures meter text at ' + w + '×' + h);
    tracks.push(masked.ink / plain.ink);
    for (const hour of [0, 1, 2, 7, 8, 11, 12, 17, 20, 23]) {
      const now = GLib.DateTime.new_utc(2026, 12, 15, hour, (11 * hour) % 60, 0);
      clocks.push(
        alpha(face, box, options, now, art).ink / alpha(face, box, options, now, blank).ink,
      );
    }
  }
}
for (const [set, name, minimum, maximum] of [
  [tracks, 'meter tracks', 0.82, 0.995],
  [clocks, 'clocks', 0.8, 1],
]) {
  const percent = (n) => (100 * n).toFixed(1) + '%';
  print(
    set.length,
    name,
    'retain',
    percent(Math.min(...set)),
    'to',
    percent(Math.max(...set)),
    'of the original ink.',
  );
  if (set.some((n) => !Number.isFinite(n) || n < minimum || n > maximum))
    throw Error('Unexpected overlap on ' + name);
}
print('Meter labels and values match pixel for pixel across all layouts.');
