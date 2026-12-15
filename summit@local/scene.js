import Cairo from 'cairo';
import { type, bar, symbol } from './ink.js';
import { dashboard, nightInk } from './widgets.js';
import { glow, paint, palette, mix, landscape, paper } from './sky.js';

export { read } from './telemetry.js';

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

export function githubStrip(c, stats, s, p = palette(s), width = 1240) {
  symbol(c, 29, 39, 'github', p.ink, 1.08);
  type(c, 74, 55, 'GitHub', 47, 800, p.ink);
  if (!stats) {
    type(c, 275, 55, 'Public activity unavailable', 43, 500, p.muted);
    return;
  }
  const dates = Object.keys(stats.calendar).sort();
  const active = dates.filter((key) => +stats.calendar[key] > 0).length;
  const label =
    stats.total + ' contributions' + '  ·  ' + active + ' days  ·  ' + stats.repos + ' repos';
  type(c, width - 8, 55, label, 42, 500, p.muted, width - 296, true);
  const offset = new Date(dates[0] + 'T00:00:00Z').getUTCDay();
  const colors = p.dark
    ? [0x42556b, 0x72899e, 0x90b4b3, 0xbfe0c9, 0xffaa81]
    : [mix(p.ink, p.sky, 0.83), 0x96b2a3, 0x578579, 0x255254, 0xc84c2e];
  const step = (width - 14) / Math.ceil((dates.length + offset) / 7);
  for (let i = 0; i < dates.length; i++) {
    const n = i + offset;
    const x = 7 + step * Math.floor(n / 7);
    const y = 103 + (n % 7) * 22;
    const tile = width < 1240 ? 15 : 17;
    bar(c, Math.round(x), y, tile, tile, colors[+stats.calendar[dates[i]]]);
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
  pauseIdle: true,
  contours: true,
  imperial: false,
  githubUser: 'amitamit10',
  mirror: false,
  depth: true,
  widget: 'auto',
  travel: 'manual',
  homeZone: 'Asia/Jerusalem',
};

// One layout description for Shell, the native preview and the film. Each
// part owns a small texture with an independent repaint schedule.
export function panels(box, options) {
  if (options.layout === 'art') return [];
  const list = [];
  const { width, height, scale, px, py, depth, sy, sx } = box;
  const add = (part, x, y, w, h, zoom = scale) => list.push({ part, x, y, w, h, scale: zoom });
  const full = options.layout === 'full';
  const extra = full && options.widget !== 'off';
  if (depth) {
    const size = Math.min(sx, sy * 1.13);
    const left = options.mirror ? width - width * 0.078 - 1470 * size : width * 0.078;
    // Keep the overlap below the base of the numerals on squarer screens.
    const base = 1004 * sy + 50 * Math.min(size, sy);
    if (options.weather || options.travel !== 'manual')
      add('weather', left, base - 679 * size, 1240, 90, size * 1.08);
    add('face', left, base - 528 * size, 1470, 548, size);
    if (options.seconds) add('seconds', left + 1314 * size, base - 180 * size, 156, 115, size);
    if (full) {
      const zoom = Math.min(width / 3660, sy);
      const top = height - 461 * sy;
      const margin = width * 0.078;
      const start = (x, w) => (options.mirror ? width - x - w * zoom : x);
      if (options.meters) add('meters', start(margin, 856), top, 856, 257, zoom);
      const center = (width - 830 * zoom) / 2 + (options.mirror ? 1 : -1) * 102 * zoom;
      if (extra) add('extra', center, top, 830, 265, zoom);
      if (options.github)
        add('github', start(width - margin - 1060 * zoom, 1060), top, 1060, 265, zoom);
    }
  } else {
    const at = (part, x, y, w, h) => add(part, px + x * scale, py + y * scale, w, h);
    if (options.weather || options.travel !== 'manual') at('weather', 0, 0, 1240, 90);
    at('face', 0, 105, 1240, 388);
    if (options.seconds) at('seconds', 850, 265, 156, 115);
    let next = 565;
    if (full && options.meters) {
      at('meters', 0, next, 1240, 118);
      next += 190;
    }
    if (full && options.github) at('github', 0, next, 1240, 268);
    if (extra) {
      const zoom = Math.min(width / 1130, sy * (box.portrait ? 1.24 : 1), scale * 1.15);
      add('extra', (width - 830 * zoom) / 2, height - 461 * sy, 830, 265, zoom);
    }
  }
  return list;
}

// Use the actual alpha of each pine and valley to let the minute digits pass
// behind the trees without duplicating the scene in another full-screen actor.
function depthClock(c, panel, box, model) {
  const { now, state, art, options } = model;
  const p = palette(state);
  const date = now.format('%A, %e %B %Y').replace(/ +/g, ' ');
  type(c, 7, 70, date, 68, 700, p.ink, 877);
  if (options.solar) {
    symbol(c, 944, 49, state.event?.rising ? 'rise' : 'set', p.accent, 1.02);
    type(c, 990, 68, state.eventLabel, 47, 700, p.accent, 394);
  }
  if (options.twelve) type(c, 1318, 230, now.get_hour() >= 12 ? 'PM' : 'AM', 61, 800, p.accent);
  c.save();
  type(c, -8, 528, now.format(options.twelve ? '%I:%M' : '%H:%M'), 507, 900, p.ink, 1300);
  c.save();
  c.setOperator(Cairo.Operator.DEST_OUT);
  c.scale(1 / panel.scale, 1 / panel.scale);
  c.translate(-panel.x, -panel.y);
  artTransform(c, box, options);
  c.translate(0, 720);
  c.scale(2, 2);
  c.maskSurface(art.terrain(true), 0, 0);
  c.restore();
  c.restore();
}

// Anchor a grove to the meter strip. The landscape receives the trees once,
// then each meter update needs only a narrow band of the same mask.
function pines(c, art) {
  c.translate(-172, 0);
  c.scale(2, 2);
  c.maskSurface(art.pines, 0, 0);
}

// The Shell, preview, exports and film all use the same stacking order.
export function backdrop(c, box, strips, { options, state, art }) {
  c.save();
  artTransform(c, box, options);
  landscape(c, state, art, box.sy / box.sx, box.portrait, options.depth, box.footer);
  c.restore();
  const panel = box.depth && strips.find((part) => part.part === 'meters');
  if (panel) {
    c.save();
    c.translate(panel.x, panel.y);
    c.scale(panel.scale, panel.scale);
    glow(c, 415, 190, 619, 0x83ada0, 0.11);
    paint(c, mix(0x05171a, 0x04101d, state.night));
    pines(c, art);
    c.restore();
  }
  paper(c, art);
}

export function strip(c, panel, box, model) {
  const { now, meters, feeds, state: s, options } = model;
  const { part } = panel;
  c.scale(panel.scale, panel.scale);
  if (part === 'weather') return weatherLine(c, s, options);
  if (part === 'face')
    return box.depth ? depthClock(c, panel, box, model) : clockFace(c, now, s, options);
  if (part === 'seconds') return seconds(c, now, s);
  if (part === 'extra') return dashboard(c, model);
  if (part === 'meters') {
    if (box.depth) {
      dashboard(c, model, 'meters');
      c.save();
      c.rectangle(0, 219, panel.w, 9);
      c.clip();
      c.setOperator(Cairo.Operator.DEST_OUT);
      c.setSourceRGBA(0, 0, 0, 1);
      pines(c, model.art);
      c.restore();
      return;
    }
    return systemStrip(c, meters, s);
  }
  if (part === 'github') {
    if (box.depth) {
      return githubStrip(c, feeds.github, s, nightInk, 1060);
    }
    return githubStrip(c, feeds.github, s);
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

// All layers share one drawing transform, from narrow displays to 21:9.
export function composition(w, h, options = defaults) {
  const portrait = w / h < 1.14;
  const depth = !portrait && options.depth;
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
    depth,
    footer:
      options.layout === 'full' &&
      (options.widget !== 'off' || (depth && (options.github || options.meters))),
    scale: panelScale,
    px: panelX,
    py: portrait ? h * 0.077 : h * 0.119,
  };
}

export function artTransform(c, layout, options) {
  c.translate(options.mirror ? layout.width : 0, layout.artY);
  c.scale((options.mirror ? -1 : 1) * layout.sx, layout.sy);
}
