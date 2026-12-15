import GLib from 'gi://GLib';
import { waves, artTransform, panels, strip, composition, backdrop } from './scene.js';
import { conditions } from './sky.js';
import { birds, glints, stars, precipitation } from './motion.js';

export function draw(
  c,
  width,
  height,
  art,
  now,
  city,
  weather,
  options,
  meters,
  stats,
  t,
  extra,
  place,
) {
  const state = conditions(now, city, weather, options),
    box = composition(width, height, options);
  const model = { art, now, state, meters, options, extra, feeds: { github: stats, place } };
  const strips = panels(box, options);
  c.save();
  backdrop(c, box, strips, model);
  c.save();
  artTransform(c, box, options);
  if (state.night < 0.6 && !state.storm) birds(c, t, art.flight);
  glints(c, state, t, box.sy / box.sx);
  c.translate(1980, 0);
  stars(c, state, t, box.sy / box.sx);
  precipitation(c, state, t);
  c.restore();
  if (options.contours) {
    c.save();
    c.scale(width / 3840, Math.min(width / 2700, height / 2160));
    c.translate(18 * Math.sin(t / 2), 6 * Math.cos(t / 2));
    waves(c, state.night >= 0.47);
    c.restore();
  }
  for (const panel of strips) {
    const { x, y, w, h, scale } = panel;
    c.save();
    c.translate(x, y);
    c.rectangle(0, 0, w * scale, h * scale);
    c.clip();
    // On the desktop each strip already has its own transparent drawing area.
    const mask = box.depth && (panel.part === 'face' || panel.part === 'meters');
    if (mask) c.pushGroup();
    strip(c, panel, box, model);
    if (mask) {
      c.popGroupToSource();
      c.paint();
    }
    c.restore();
  }
  c.restore();
}

// A fixed place and time keep the lighting examples reproducible in any time
// zone. No preview needs to make a request, even during a cold start.
export const scenarios = [
  ['Sunrise', 6, 39, 1, 15, 9],
  ['Daylight', 12, 15, 0, 6, 19],
  ['Rain', 14, 32, 63, 96, 12],
  ['Moonlight', 22, 10, 0, 0, 6],
  ['Fog', 9, 14, 45, 88, 11],
  ['Snow', 11, 24, 73, 96, 0],
  ['Twilight', 17, 2, 2, 30, 13],
];

export function example(index) {
  const [, h, min, code, cloud, temp] = scenarios[index];
  const city = { name: 'Jerusalem', lat: 31.78, lon: 35.22 };
  const now = GLib.DateTime.new(
    GLib.TimeZone.new_identifier('Asia/Jerusalem'),
    2026,
    12,
    15,
    h,
    min,
    26,
  );
  const weather = {
    city,
    time: now.to_unix(),
    weather_code: code,
    cloud_cover: cloud,
    temperature_2m: temp,
    apparent_temperature: temp - 2,
    relative_humidity_2m: [73, 58, 92, 71, 98, 88, 64][index],
    uv_index: [0.2, 3.4, 0.6, 0, 1, 2, 0][index],
    wind_gusts_10m: code === 63 ? 44 : 16,
    wind_speed_10m: code === 63 ? 22 : 7,
    wind_direction_10m: 240,
    forecast: [0, 1, 2, 3, 4].map((i) => [
      (Math.floor(now.to_unix() / 3600) + i + 1) * 3600,
      code === 63 ? [90, 80, 60, 25, 15][i] : [0, 5, 10, 5, 0][i],
      temp + [1, 2, 0, -1, -3][i],
    ]),
  };
  const meters = [
    { name: 'CPU', value: 8 },
    { name: 'Memory', value: 64 },
    { name: 'Charging', value: 78 },
  ];
  const extra = {
    network: {
      down: 2410000,
      up: 310000,
      history: Array.from({ length: 30 }, (_, i) => [
        Math.abs(Math.sin(i * 0.44)) * 1540000 + ((450000 * i) % 800000),
        220000 + Math.cos(i * 0.7) * 120000,
      ]),
    },
    hardware: { temperature: 52, free: 147 * 1024 ** 3, uptime: 31900, load: 1.03 },
    battery: {
      label: 'Charge rate',
      charging: true,
      level: 78,
      seconds: 1740,
      watts: 18.4,
      energy: 29.5,
      history: [
        9, 12, 18, 17, 21, 21, 19, 16, 21, 20, 14, 18, 19, 17, 18, 22, 21, 16, 20, 17, 15, 14, 17,
        11, 13, 16, 21, 21, 18, 18.4,
      ],
    },
  };
  return { now, city, weather, meters, extra };
}
