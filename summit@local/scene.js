import Cairo from 'cairo';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import PangoCairo from 'gi://PangoCairo';
import { paint, palette, mix } from './sky.js';

export function read(path) {
  try {
    return new TextDecoder().decode(GLib.file_get_contents(path)[1]);
  } catch {
    return '';
  }
}

// Resolve text through Pango for locale-specific dates, numerals and fallback fonts.
function type(c, x, y, value, size, weight, color, maxWidth = Infinity, right = false) {
  const layout = PangoCairo.create_layout(c);
  layout.get_context().set_round_glyph_positions(false);
  const font = new Pango.FontDescription();
  font.set_family('Lato, Cantarell, Sans');
  font.set_weight(weight);
  font.set_absolute_size(size * Pango.SCALE);
  layout.set_font_description(font);
  layout.set_single_paragraph_mode(true);
  layout.set_text(String(value), -1);
  let width = layout.get_size()[0] / Pango.SCALE;
  if (width > maxWidth) {
    font.set_absolute_size(size * Math.max(0.78, (0.98 * maxWidth) / width) * Pango.SCALE);
    layout.set_font_description(font);
    layout.set_width(maxWidth * Pango.SCALE);
    layout.set_ellipsize(Pango.EllipsizeMode.END);
    width = layout.get_size()[0] / Pango.SCALE;
  }
  paint(c, color);
  c.moveTo(x - (right ? width : 0), y - layout.get_baseline() / Pango.SCALE);
  PangoCairo.show_layout(c, layout);
  return width;
}

function bar(c, x, y, w, h, col, opacity = 1) {
  if (w <= 0) return;
  paint(c, col, opacity);
  c.rectangle(x, y, w, h);
  c.fill();
}

function symbol(c, x, y, name, color, size = 1) {
  c.save();
  c.newPath();
  c.translate(x, y);
  c.scale(size, size);
  paint(c, color);
  c.setLineWidth(4);
  c.setLineCap(Cairo.LineCap.ROUND);
  c.setLineJoin(Cairo.LineJoin.ROUND);
  const line = (...p) => {
    c.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
    c.stroke();
  };
  if (name === 'rise' || name === 'set') {
    c.arc(0, 4, 14, Math.PI, 2 * Math.PI);
    c.stroke();
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI) / 4;
      line(Math.cos(a) * 20, 4 - Math.sin(a) * 20, Math.cos(a) * 25, 4 - Math.sin(a) * 25);
    }
    line(-26, 11, 26, 11);
    line(-12, 19, 12, 19);
  } else if (name === 'weather') {
    c.arc(0, -5, 16, 0, 2 * Math.PI);
    c.stroke();
    c.arc(0, -5, 4, 0, 2 * Math.PI);
    c.fill();
    line(-12, 7, 0, 23, 12, 7);
  } else if (name === 'github') {
    for (const [a, b] of [
      [-12, -13],
      [-12, 15],
      [13, -11],
    ]) {
      c.arc(a, b, 5, 0, Math.PI * 2);
      c.stroke();
    }
    line(-12, -8, -12, 10);
    line(13, -6, 13, 0, 7, 6, 0, 6);
  } else if (name === 'charge') {
    c.moveTo(2, -21);
    c.lineTo(-13, 2);
    c.lineTo(-2, 2);
    c.lineTo(-6, 18);
    c.lineTo(12, -5);
    c.lineTo(1, -5);
    c.closePath();
    c.fill();
  }
  c.restore();
}

// Independent strips allow one small repaint per second for the ticking digits.
export function weatherLine(c, s, options) {
  const p = palette(s);
  symbol(c, 28, 42, 'weather', p.accent, 1.04);
  let x = 71;
  x += type(c, x, 58, s.city, 49, 800, p.ink, 390);
  if (!s.label) return;
  x += 24;
  bar(c, x, 20, 3, 43, p.track);
  x += 27;
  x += type(c, x, 58, s.temperature, 50, 800, p.ink);
  x += 25;
  const rain = s.rainSoon && !s.rain && !s.snow ? 'Rain ' + s.rainSoon + '% in 3h' : s.speed;
  type(c, x, 58, s.description + '  ·  ' + rain, 45, 500, p.muted, 1223 - x);
}

export function clockFace(c, now, s, options) {
  const p = palette(s);
  const hours = now.format(options.twelve ? '%I:%M' : '%H:%M');
  type(c, -6, 248, hours, 316, 800, p.ink, 857);
  if (options.twelve) type(c, 858, 92, now.get_hour() >= 12 ? 'PM' : 'AM', 45, 800, p.accent);
  type(c, 6, 357, now.format('%A, %e %B %Y').replace(/ +/g, ' '), 63, 700, p.ink, 815);
  if (options.solar) {
    symbol(c, 881, 331, s.event?.rising ? 'rise' : 'set', p.accent, 0.93);
    type(c, 921, 349, s.eventLabel, 43, 700, p.accent, 315);
  }
}

export function seconds(c, now, s) {
  type(c, 0, 89, now.format('%S'), 104, 700, palette(s).accent);
}

export function systemStrip(c, meters, s) {
  const p = palette(s);
  meters.forEach((meter, i) => {
    const x = 7 + i * 423;
    const pct = Number.isFinite(meter.value) ? Math.max(0, Math.min(100, meter.value)) : null;
    const col = meter.low ? p.accent : p.ink;
    type(c, x, 53, meter.name, 44, 600, p.muted, 202);
    type(
      c,
      x + 365,
      53,
      meter.text ?? (pct === null ? '—' : Math.round(pct) + '%'),
      48,
      800,
      col,
      162,
      true,
    );
    if (pct !== null) {
      bar(c, x, 90, 365, 9, p.track);
      bar(c, x, 90, 3.65 * pct, 9, col);
    } else bar(c, x, 91, 365, 3, p.track);
  });
}

export function githubStrip(c, stats, s) {
  const p = palette(s);
  symbol(c, 29, 39, 'github', p.ink, 1.08);
  type(c, 74, 55, 'GitHub', 47, 800, p.ink);
  if (!stats) {
    type(c, 260, 55, 'Public activity unavailable', 43, 500, p.muted);
    return;
  }
  const dates = Object.keys(stats.calendar).sort();
  const active = dates.filter((key) => +stats.calendar[key] > 0).length;
  const label =
    stats.total + ' contributions  ·  ' + active + ' days  ·  ' + stats.repos + ' repos';
  type(c, 270, 55, label, 42, 500, p.muted, 969);
  const offset = new Date(dates[0] + 'T00:00:00Z').getUTCDay();
  const colors = p.dark
    ? [0x42556b, 0x72899e, 0x90b4b3, 0xbfe0c9, 0xffaa81]
    : [mix(p.ink, p.sky, 0.83), 0x96b2a3, 0x578579, 0x255254, 0xc84c2e];
  const step = 1220 / Math.ceil((dates.length + offset) / 7);
  for (let i = 0; i < dates.length; i++) {
    const n = i + offset;
    const x = 7 + step * Math.floor(n / 7);
    const y = 99 + (n % 7) * 23;
    bar(c, Math.round(x), y, 17, 17, colors[+stats.calendar[dates[i]]]);
  }
}

export const defaults = {
  layout: 'full',
  weather: true,
  github: true,
  solar: true,
  seconds: true,
  meters: true,
  twelve: false,
  mode: 'auto',
  contours: true,
  imperial: false,
  githubUser: 'amitamit10',
  mirror: false,
};

// Coordinates in a common type grid. At 1080p the digits are 158 logical pixels.
export function strips(options) {
  if (options.layout === 'art') return [];
  const result = [];
  if (options.weather) result.push(['weather', 0, 0, 1240, 90]);
  result.push(['face', 0, 105, 1240, 388]);
  if (options.seconds) result.push(['seconds', 850, 265, 156, 115]);
  let next = 565;
  if (options.layout === 'full' && options.meters) {
    result.push(['meters', 0, next, 1240, 118]);
    next += 190;
  }
  if (options.layout === 'full' && options.github) result.push(['github', 0, next, 1240, 268]);
  return result;
}
export function strip(c, part, now, meters, stats, s, options) {
  switch (part) {
    case 'weather':
      return weatherLine(c, s, options);
    case 'face':
      return clockFace(c, now, s, options);
    case 'seconds':
      return seconds(c, now, s);
    case 'meters':
      return systemStrip(c, meters, s);
    case 'github':
      return githubStrip(c, stats, s);
  }
}

export function waves(c, dark = false) {
  c.save();
  c.scale(4, 4);
  c.setLineWidth(0.96);
  const grad = new Cairo.LinearGradient(0, 0, 0, 84);
  grad.addColorStopRGBA(0, ...(dark ? [0.6, 0.75, 0.81, 0.22] : [0.28, 0.41, 0.36, 0.3]));
  grad.addColorStopRGBA(1, 0.28, 0.41, 0.36, 0);
  c.setSource(grad);
  for (let j = -4; j < 13; j++) {
    for (let x = -45; x <= 1005; x += 5) {
      let y =
        j * 12 +
        24 * Math.sin(x * 0.017 + j * 0.17) +
        10 * Math.sin(x * 0.038 - j * 0.11) +
        5 * Math.sin(x * 0.019 + j * 0.37);
      y += 56 * Math.exp(-(((x - 211) / 194) ** 2)) * Math.tanh((y - 178) / 57);
      c.lineTo(x + 9 * Math.sin(y * 0.019 + x * 0.011), y);
    }
    c.stroke();
  }
  c.restore();
}

export function birds(c, t) {
  paint(c, 0x112932);
  [
    [-225, 25],
    [-142, -39],
    [-55, -8],
    [44, 68],
    [133, -13],
    [220, -44],
  ].forEach(([dx, dy], i) => {
    const beat = Math.sin(8 * t + i * 1.67 + 0.62 * Math.sin(2 * t + i));
    const x = 2450 + dx + 147 * Math.sin(t) + 8 * Math.sin(t + i);
    const y = 613 + dy - 45 * Math.cos(t) + 8 * Math.sin(t + i * 0.5);
    for (const side of [-1, 1]) {
      c.moveTo(x, y + 1);
      c.curveTo(
        x + side * 11,
        y - 9 - beat * 5,
        x + side * 22,
        y - 16 - beat * 10,
        x + 43 * side,
        y - 12 - 18 * beat + side * 4,
      );
      c.curveTo(x + side * 25, y - 7 - 12 * beat, x + side * 18, y - 9 - beat * 6, x, y + 8);
      c.closePath();
      c.fill();
    }
  });
}

// All layers share one drawing transform, from narrow displays to 21:9.
export function composition(w, h, options = defaults) {
  const portrait = w / h < 1.14;
  const panelScale = portrait ? Math.min(w / 1600, h / 2940) : Math.min(w / 3550, h / 2160);
  const extent = portrait ? Math.min(h * 0.57, w * 0.91) : h;
  const artY = h - extent;
  const panelX = portrait
    ? (w - 1240 * panelScale) / 2
    : options.mirror
      ? w - 0.078 * w - 1240 * panelScale
      : 0.078 * w;
  return {
    width: w,
    height: h,
    sx: w / 3840,
    sy: extent / 2160,
    artY,
    portrait,
    scale: panelScale,
    px: panelX,
    py: portrait ? h * 0.077 : h * 0.119,
  };
}

export function artTransform(c, layout, options) {
  c.translate(options.mirror ? layout.width : 0, layout.artY);
  c.scale((options.mirror ? -1 : 1) * layout.sx, layout.sy);
}
