import Cairo from 'cairo';
import { clamp } from './solar.js';
export { conditions } from './solar.js';

const pi = Math.PI,
  tau = 2 * pi;
export function mix(a, b, f) {
  return [16, 8, 0].reduce(
    (n, k) => n * 256 + Math.round(((a >> k) & 255) * (1 - f) + ((b >> k) & 255) * f),
    0,
  );
}
function rgb(n) {
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
export function paint(c, v, a = 1) {
  c.setSourceRGBA(...rgb(v), a);
}
function circle(c, x, y, r) {
  c.arc(x, y, r, 0, tau);
  c.fill();
}
function rand(i) {
  const a = Math.sin(i * 137.34 + 3.75) * 76543.3;
  return a - Math.floor(a);
}
// Sample soft radial light once on a small grid. Scaling the smooth texture
// avoids evaluating a radial gradient across a million pixels in Shell.
const lights = new Map();
export function glow(c, x, y, r, col, alpha) {
  if (alpha < 0.003) return;
  const size = 160;
  let texture = lights.get(col);
  if (!texture) {
    texture = new Cairo.ImageSurface(Cairo.Format.ARGB32, size, size);
    const ctx = new Cairo.Context(texture);
    const half = size / 2;
    const light = new Cairo.RadialGradient(half, half, 0, half, half, half);
    light.addColorStopRGBA(0, ...rgb(col), 1);
    light.addColorStopRGBA(1, ...rgb(col), 0);
    ctx.setSource(light);
    ctx.paint();
    ctx.$dispose();
    lights.set(col, texture);
  }
  c.save();
  c.translate(x - r, y - r);
  c.scale((2 * r) / size, (2 * r) / size);
  c.rectangle(0, 0, size, size);
  c.clip();
  c.setSourceSurface(texture, 0, 0);
  c.paintWithAlpha(alpha);
  c.restore();
}

export function palette(s) {
  const { night: n, dusk: d, clouds: k } = s;
  const dark = n >= 0.47;
  return {
    dark,
    ink: dark ? 0xfff1dc : 0x122e32,
    muted: dark ? 0xc3d7d3 : 0x345155,
    accent: dark ? 0xffb294 : 0x9c3625,
    track: dark ? 0x486074 : 0xc2bfa8,
    sky: mix(mix(mix(0xf8eedb, 0xf9cec1, d), 0xa0bcc1, k * 0.74), 0x0e1e33, n),
    horizon: mix(mix(mix(0xf8e7c9, 0xff9960, d), 0xd1d9cd, k * 0.69), 0x53647a, n),
    lake: mix(mix(0xa4b9af, 0xef9d6c, d), 0x2c475a, n),
    sun: mix(0xd94b31, 0xf65e2a, d),
  };
}

function moon(c, s, x, y, r) {
  // Trace the limb and projected terminator. The moon is a visual
  // counterpart to the sun; its position is intentionally illustrative.
  const { phase, night: n, clouds: k } = s;
  const alpha = n * (1 - 0.48 * k);
  const amount = (1 - Math.cos(phase * tau)) * 0.5;
  const dir = (phase < 0.5 ? 1 : -1) * (s.south ? -1 : 1);
  glow(c, x, y, r * 3.3, 0xffdfa0, alpha * (0.08 + 0.23 * amount));
  paint(c, 0xbcc9dc, 0.13 * alpha);
  circle(c, x, y, r);
  c.save();
  c.translate(x, y);
  c.scale(dir, 1);
  for (let i = 0; i <= 96; i++) {
    let a = (i / 96 - 0.5) * pi;
    c.lineTo(r * Math.cos(a), r * Math.sin(a));
  }
  for (let i = 96; i >= 0; i--) {
    let a = (i / 96 - 0.5) * pi;
    c.lineTo(Math.cos(tau * phase) * r * Math.cos(a), r * Math.sin(a));
  }
  c.closePath();
  c.clip();
  paint(c, 0xffefcd, alpha);
  c.paint();
  for (let i = 1; i < 30; i++) {
    paint(c, 0xbe924d, 0.065 * alpha);
    circle(c, r * 0.69 * Math.sin(i * 8), r * 0.66 * Math.cos(3 * i), r * (0.02 + rand(i) * 0.2));
  }
  c.restore();
}

function clouds(c, s, pal) {
  // Layered banks of hand-cut, tapered horizontal strokes.
  for (let i = 0; i < 4 + Math.round(14 * s.clouds); i++) {
    const x = 1900 + rand(i + 121) * 1850;
    const y = 300 + rand(i + 75) * 720;
    const w = 180 + rand(20 + i) * 460;
    const base = pal.dark ? 0x60708c : mix(0xfff7de, 0x718699, s.clouds * 0.44);
    const a = (0.29 + s.clouds * 0.3) * (0.45 + rand(i)) * (1 - s.night * 0.55);
    for (let j = 0; j < 5; j++) {
      const off = rand(813 + i * 5 + j);
      const left = Math.max(1660, x - w * (0.21 + off * 0.7));
      const right = x + w * (0.55 + rand(j + 56 + i));
      const cy = y + j * 13;
      paint(c, base, a * (1 - j * 0.12));
      c.moveTo(left, cy);
      c.curveTo(left + w * 0.13, cy - 6, x - 15, cy - 18 * off, right, cy - 3);
      c.lineTo(left + w * 0.32, cy + 4);
      c.closePath();
      c.fill();
    }
  }
}

function lake(c, s, pal, lightX) {
  const lake = new Cairo.LinearGradient(0, 1450, 0, 1770);
  lake.addColorStopRGB(0, ...rgb(mix(pal.lake, pal.horizon, 0.7)));
  lake.addColorStopRGB(1, ...rgb(mix(pal.lake, 0x0e3b43, 0.42)));
  c.setSource(lake);
  c.rectangle(0, 1454, 3840, 710);
  c.fill();
  const tint = pal.dark ? 0xbad6eb : 0xffdc9d;
  const strength = (1 - s.clouds * 0.75) * (1 - s.night * 0.56);
  for (let i = 0; i < 560; i++) {
    const x = rand(i) * 3840,
      y = 1460 + rand(i + 7) * 340;
    paint(c, i % 2 ? pal.horizon : 0x1f494b, rand(i + 19) * 0.5);
    c.rectangle(x, y, 8 + rand(i + 2) * 144, 1 + (i % 4));
    c.fill();
  }
  for (let j = 0; j < 86; j++) {
    const width = 14 + rand(j + 5) * (196 - j * 1.6);
    const x = lightX - width / 2 + (rand(j) - 0.5) * (64 + j * 0.6);
    paint(c, tint, strength * (0.3 + rand(j + 40) * 0.68));
    c.rectangle(x, 1460 + j * 3, width, 1 + (j % 3));
    c.fill();
  }
}

export function loadArt(path) {
  return {
    path,
    get flight() {
      if (!this._flight) this._flight = Cairo.ImageSurface.createFromPNG(path + '/flight.png');
      return this._flight;
    },
    get pines() {
      if (!this._pines) {
        const src = Cairo.ImageSurface.createFromPNG(path + '/pines.png');
        // Only the silhouette matters. An 8-bit mask needs 158 KiB.
        this._pines = new Cairo.ImageSurface(Cairo.Format.A8, src.getWidth(), src.getHeight());
        const c = new Cairo.Context(this._pines);
        try {
          c.setSourceSurface(src, 0, 0);
          c.paint();
        } finally {
          c.$dispose();
          src.finish();
        }
      }
      return this._pines;
    },
    // Bind the extra pass into the existing ridge surface once. Its alpha
    // doubles as the digit mask, without a second permanent copy of the pines.
    terrain(layered) {
      if (this._ridges && this._layered === layered) return this._ridges;
      this._ridges?.finish();
      this._ridges = Cairo.ImageSurface.createFromPNG(path + '/ridges.png');
      this._layered = layered;
      if (layered) {
        const pass = Cairo.ImageSurface.createFromPNG(path + '/pass.png');
        const c = new Cairo.Context(this._ridges);
        try {
          c.setOperator(Cairo.Operator.DEST_OVER);
          c.setSourceSurface(pass, 0, -20);
          c.paint();
        } finally {
          c.$dispose();
          pass.finish();
        }
      }
      return this._ridges;
    },
    grain: Cairo.ImageSurface.createFromPNG(path + '/grain.png'),
  };
}

export function lightsAt(s, aspect) {
  const x = Math.min(2770 + 345 * s.east, 3670 - 505 * aspect);
  const mx = 2830 - 250 * s.east,
    my = 530 + 310 * (1 - s.night);
  return { x, mx, my, reflection: s.night > 0.5 ? mx : x };
}

export function landscape(c, s, art, aspect = 1, portrait = false, depth = false, footer = false) {
  const pal = palette(s);
  const { night: n, dusk: d, clouds: k } = s;
  const gradient = new Cairo.LinearGradient(0, 0, 0, 1460);
  gradient.addColorStopRGB(0, ...rgb(pal.sky));
  gradient.addColorStopRGB(1, ...rgb(pal.horizon));
  c.setSource(gradient);
  c.paint();
  const { x, mx, my, reflection } = lightsAt(s, aspect);
  const size = Math.min(1, 1.22 / aspect);
  const y = 1170 - 513 * Math.sqrt(s.height) + Math.max(0, -s.elevation) * 44;
  if (n < 1) {
    c.save();
    c.translate(x, y);
    c.scale(aspect * size, size);
    c.translate(-x, -y);
    glow(c, x, y, 1220, 0xff9d4d, (0.13 + 0.38 * d) * (1 - k * 0.9));
    paint(c, pal.sun, (1 - n) * (1 - 0.68 * k));
    circle(c, x, y, 486);
    for (let i = 1; i < 26; i++) {
      const dy = 65 + rand(i + 21) * 295;
      const start = x - 405 + rand(i + 15) * 550;
      paint(c, pal.horizon, (1 - n) * 0.81);
      c.moveTo(start, y + dy);
      c.lineTo(start + rand(i + 10) * 430, y + dy - 5);
      c.lineTo(start + 70, y + dy + rand(i) * 6);
      c.fill();
    }
    c.restore();
  }
  if (n > 0) {
    for (let i = 0; i < 375; i++) {
      const sx = rand(i + 36) * 3840,
        sy = rand(i + 78) * 1280;
      if (sx < 1720 || Math.hypot((sx - mx) / aspect, sy - my) < 213) continue;
      paint(c, 0xfff3d3, n * (1 - k) * (0.33 + rand(i + 3) * 0.65));
      circle(c, sx, sy, rand(i + 10) * 2.6 + 1.3);
    }
    c.save();
    c.translate(mx, my);
    c.scale(aspect, 1);
    c.translate(-mx, -my);
    moon(c, s, mx, my, 205);
    c.restore();
  }
  clouds(c, s, pal);
  // The clock always sits on quiet sky, including dusk and storm scenes.
  const shade = portrait
    ? new Cairo.LinearGradient(0, -800, 0, 700)
    : new Cairo.LinearGradient(0, 0, 2520, 0);
  const tint = pal.dark ? 0x0e2238 : 0xffedd0;
  const a = Math.min(0.88, 0.05 + 0.72 * Math.sin(n * pi) + 0.15 * k + 0.08 * d);
  shade.addColorStopRGBA(0, ...rgb(tint), a);
  shade.addColorStopRGBA(portrait ? 0.44 : 0.48, ...rgb(tint), a * 0.98);
  shade.addColorStopRGBA(0.78, ...rgb(tint), a * 0.35);
  shade.addColorStopRGBA(1, ...rgb(tint), 0);
  c.setSource(shade);
  c.paint();

  lake(c, s, pal, reflection);
  function ridge(surface, top) {
    c.save();
    c.translate(0, top);
    c.scale(2, 2);
    c.rectangle(0, 0, surface.getWidth(), surface.getHeight());
    c.clip();
    c.setSourceSurface(surface, 0, 0);
    c.paint();
    if (n > 0 || k > 0) {
      paint(c, 0x081733, 0.62 * n + 0.08 * k);
      c.maskSurface(surface, 0, 0);
    }
    c.restore();
  }
  ridge(art.terrain(depth), 720);
  if (s.fog || k > 0.5) {
    const fog = new Cairo.LinearGradient(0, 650, 0, 1900);
    for (const [pos, alpha] of [
      [0, 0],
      [0.4, s.fog ? 0.66 : k * 0.22],
      [1, 0],
    ])
      fog.addColorStopRGBA(pos, ...rgb(pal.horizon), alpha);
    c.setSource(fog);
    c.paint();
  }
  if (footer) {
    const vignette = new Cairo.LinearGradient(0, 1490, 0, 2160);
    vignette.addColorStopRGBA(0, 0.02, 0.08, 0.11, 0);
    vignette.addColorStopRGBA(0.32, 0.02, 0.08, 0.11, 0.48);
    vignette.addColorStopRGBA(1, 0.02, 0.08, 0.11, 0.32);
    c.setSource(vignette);
    c.paint();
  }
}

export function paper(c, art) {
  c.save();
  c.identityMatrix();
  const pattern = new Cairo.SurfacePattern(art.grain);
  pattern.setExtend(Cairo.Extend.REPEAT);
  pattern.setFilter(Cairo.Filter.NEAREST);
  c.setSource(pattern);
  c.paint();
  c.restore();
}
