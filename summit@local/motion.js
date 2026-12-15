import { paint, lightsAt } from './sky.js';

function rand(i) {
  const a = Math.sin(i * 137.34 + 3.75) * 76543.3;
  return a - Math.floor(a);
}
function points(length) {
  return Array.from({ length }, (_, i) => [
    rand(i + 12),
    rand(i + 48),
    rand(i) * 2 + 2.2,
    Math.cos(i),
    Math.sin(i),
  ]);
}
const drops = points(310);

// Short broken glints beneath the sun or moon, confined to open water.
export function glints(c, s, t, aspect) {
  if (s.clouds >= 0.8) return;
  const { reflection } = lightsAt(s, aspect);
  const strength = (1 - s.clouds) * (1 - 0.55 * s.night);
  for (let i = 0; i < 32; i++) {
    const [u, v, r, a, b] = drops[i];
    const y = 1464 + v * 160;
    const x = reflection + (u - 0.5) * 215 + 10 * Math.sin(t * 2 + a * 3);
    if (x < 2360 || x > 3120 || (y < 1522 && x > 2980)) continue;
    const ripple = 0.5 + 0.5 * Math.cos(3 * t + 6 * b);
    const width = (8 + r * 11) * (0.5 + ripple);
    paint(c, s.night > 0.5 ? 0xdeedff : 0xfff7cc, strength * (0.1 + ripple * 0.6));
    c.rectangle(x - width / 2, y, width, 2 + ripple * 2);
    c.fill();
  }
}

export function stars(c, s, t, aspect) {
  const draw = (i, x, y, r, alpha) => {
    paint(c, 0xfaf7df, alpha);
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  };
  eachStar(s, t, aspect, draw);
}
export function eachStar(s, t, aspect, draw) {
  const { mx, my } = lightsAt(s, aspect);

  if (s.night <= 0.6 || s.clouds >= 0.8) return;
  const sin = Math.sin(2 * t),
    cos = Math.cos(2 * t);
  for (let i = 0; i < 30; i++) {
    const [y, x, r, a, b] = drops[i];
    const hidden = Math.hypot((1980 + x * 1820 - mx) / aspect, y * 795 - my) < 214;
    draw(
      i,
      x * 1820,
      y * 795,
      r,
      hidden ? 0 : (0.42 + 0.39 * (a * sin + b * cos)) * (1 - s.clouds),
    );
  }
}

// The tiny atlas contains 32 antialiased poses. The flight path and movement
// of each wing are continuous through the end of the 12-second loop.
export const wings = { width: 96, height: 64, count: 32, columns: 8 };
const flock = [
  [-225, 25],
  [-142, -39],
  [-55, -8],
  [44, 68],
  [133, -13],
  [220, -44],
];
export function flight(t, place) {
  t %= 2 * Math.PI;
  const cx = 2450 + 147 * Math.sin(t);
  const cy = 613 - 45 * Math.cos(t);
  for (let i = 0; i < flock.length; i++) {
    const [dx, dy] = flock[i];
    const beat = Math.sin(8 * t + i * 1.67 + 0.62 * Math.sin(2 * t + i));
    const pose = Math.round(((beat + 1) * (wings.count - 1)) / 2);
    place(i, pose, cx + dx + 8 * Math.sin(t + i) - 48, cy + dy + 8 * Math.sin(t + i * 0.5) - 40);
  }
}

export function birds(c, t, atlas) {
  const { width, height, columns } = wings;
  flight(t, (_, pose, x, y) => {
    c.save();
    c.rectangle(x, y, width, height);
    c.clip();
    c.setSourceSurface(
      atlas,
      x - (pose % columns) * width,
      y - Math.floor(pose / columns) * height,
    );
    c.paint();
    c.restore();
  });
}

// Two continuous sheets travel at different speeds. A sheet contains two
// periods in the vertical direction and exactly enough horizontal overhang
// for the wind. At wraparound the same streak enters at the same position.
export const rainWidth = 1860,
  rainHeight = 1680;
export function rainSheets(s) {
  if (!s.snow && !s.rain) return [];
  const count = s.storm ? 310 : 188;
  const split = Math.floor(count * 0.55);
  return [0, 1].map((depth) => {
    const drift = 0.008 * Math.min(s.wind, 65) * s.drift * (depth ? 1 : 0.78);
    const sway = s.snow ? (depth ? 48 : 30) : depth ? 12 : 6;
    const dx = drift * rainHeight;
    const sheet = {
      depth,
      drift,
      sway,
      left: -Math.max(0, dx) - sway - 4,
      width: rainWidth + Math.ceil(Math.abs(dx)) + 2 * sway + 8,
      snow: s.snow,
      cycles: s.snow ? depth + 1 : 4 + depth * 2,
      start: depth ? split : 0,
      end: depth ? count : split,
    };
    return sheet;
  });
}
export function sheetPosition(sheet, t) {
  const travel = (t / (Math.PI * 2)) * sheet.cycles;
  const y = (travel - Math.floor(travel)) * rainHeight;
  return [
    sheet.left + y * sheet.drift + sheet.sway * Math.sin(t * 2 + sheet.depth * 3.2),
    y - rainHeight,
  ];
}
export function paintSheet(c, sheet) {
  const { snow, depth, drift, left, width, start, end } = sheet;
  const length = depth ? 48 : 34;
  const slant = length * drift;
  paint(c, 0xfcfdff, (snow ? 0.91 : 0.68) * (depth ? 1 : 0.7));
  c.setLineWidth(depth ? 3.7 : 2.6);
  for (let i = start; i < end; i++) {
    const [v, u, r] = drops[i];
    for (let tile = -1; tile <= 2; tile++) {
      const y = (v + tile) * rainHeight;
      if (y < -length || y > rainHeight * 2 + 12) continue;
      const origin = u * rainWidth + (y - rainHeight) * drift - left;
      const first = origin - Math.floor((origin + length) / rainWidth) * rainWidth;
      for (let x = first; x < width + length; x += rainWidth) {
        if (snow) {
          c.newSubPath();
          c.arc(x, y, r * (depth ? 2.35 : 1.6), 0, Math.PI * 2);
        } else {
          c.moveTo(x, y);
          c.lineTo(x + slant, y + length);
        }
      }
    }
  }
  if (snow) c.fill();
  else c.stroke();
}

export function precipitation(c, s, t) {
  for (const sheet of rainSheets(s)) {
    c.save();
    c.rectangle(0, 0, rainWidth, rainHeight);
    c.clip();
    c.translate(...sheetPosition(sheet, t));
    paintSheet(c, sheet);
    c.restore();
  }
}
