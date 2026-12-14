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
  const { mx, my } = lightsAt(s, aspect);

  if (s.night <= 0.6 || s.clouds >= 0.8) return;
  for (let i = 0; i < 30; i++) {
    const [y, x, r, a, b] = drops[i];
    if (Math.hypot((1980 + x * 1820 - mx) / aspect, y * 795 - my) < 214) continue;
    paint(
      c,
      0xfaf7df,
      (0.42 + 0.39 * (a * Math.sin(2 * t) + b * Math.cos(2 * t))) * (1 - s.clouds),
    );
    c.arc(x * 1820, y * 795, r, 0, Math.PI * 2);
    c.fill();
  }
}

export function precipitation(c, s, t) {
  if (!s.rain && !s.snow) return;
  paint(c, 0xfcfdff, s.snow ? 0.9 : 0.62);
  c.setLineWidth(3);
  const drift = 0.009 * Math.min(s.wind, 65) * s.drift;
  const skew = s.drift * Math.min(26, s.wind * 0.55);
  const sin = 32 * Math.sin(t * 2),
    cos = 32 * Math.cos(t * 2);
  const travel = (t / (2 * Math.PI)) * (s.snow ? 1 : 6);
  const count = s.storm ? 310 : 188;
  for (let i = 0; i < count; i++) {
    const [v, u, r, a, b] = drops[i];
    const y = ((v + travel) % 1) * 1680;
    const x = (u * 1860 + y * drift + 1860 + a * sin + b * cos) % 1860;
    if (s.snow) {
      c.newSubPath();
      c.arc(x, y, r * 2, 0, Math.PI * 2);
    } else {
      c.moveTo(x, y);
      c.lineTo(x + skew, y + 42);
    }
  }
  if (s.snow) c.fill();
  else c.stroke();
}
