import Cairo from 'cairo';
import GLib from 'gi://GLib';

export function read(path) {
  try {
    return new TextDecoder().decode(GLib.file_get_contents(path)[1]);
  } catch {
    return '';
  }
}

export class Meter {
  sample() {
    const ticks = read('/proc/stat').split('\n')[0].trim().split(/\s+/).slice(1, 9).map(Number);
    const total = ticks.reduce((a, b) => a + b, 0);
    const idle = ticks[3] + ticks[4];
    const cpu = total > this.total ? 100 * (1 - (idle - this.idle) / (total - this.total)) : null;
    this.total = total;
    this.idle = idle;
    const mem = read('/proc/meminfo');
    const ram =
      100 *
      (1 -
        Number(mem.match(/MemAvailable:\s+(\d+)/)?.[1]) /
          Number(mem.match(/MemTotal:\s+(\d+)/)?.[1]));
    let battery;
    for (let i = 0; i < 4; i++) {
      const path = '/sys/class/power_supply/BAT' + i;
      const capacity = read(path + '/capacity').trim();
      if (capacity) {
        battery = {
          value: Number(capacity),
          name: read(path + '/status').trim() === 'Charging' ? 'Charging' : 'Battery',
        };
        break;
      }
    }
    const uptime = Number(read('/proc/uptime').split(' ')[0]);
    return [
      { name: 'CPU', value: cpu },
      { name: 'Memory', value: ram },
      battery ?? {
        name: 'Uptime',
        text: Math.floor(uptime / 3600) + 'h ' + Math.floor((uptime % 3600) / 60) + 'm',
      },
    ];
  }
}

const ink = 0x162e33,
  red = 0xb03824,
  muted = 0x415755;
function color(c, v, a = 1) {
  c.setSourceRGBA((v >> 16) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255, a);
}
export function dashboard(c, now, meters, stats, weather = {}) {
  const dark = weather.night > 0.52;
  const ink = dark ? 0xfff3d8 : 0x162e33,
    red = dark ? 0xffb895 : 0xa42c18,
    muted = dark ? 0xe1efea : 0x324c4c;
  function text(x, y, s, size, col = ink, bold = true) {
    color(c, col);
    c.selectFontFace(
      'Lato',
      Cairo.FontSlant.NORMAL,
      bold ? Cairo.FontWeight.BOLD : Cairo.FontWeight.NORMAL,
    );
    c.setFontSize(size);
    c.moveTo(x, y);
    c.showText(String(s));
  }
  function rect(x, y, w, h, col) {
    color(c, col);
    c.rectangle(x, y, w, h);
    c.fill();
  }
  text(310, 585, now.format('%H:%M'), 301);
  text(1110, 581, now.format('%S'), 101, red);
  text(323, 692, now.format('%A, %e %B %Y').replace(/ +/g, ' '), 65, red);
  if (weather.label) text(326, 314, weather.label, 47, muted);
  meters.forEach((m, i) => {
    const x = 326 + i * 406;
    const pct = Number.isFinite(m.value) ? Math.max(0, Math.min(100, m.value)) : null;
    text(x, 842, m.name, 45, muted);
    text(x + 200, 842, m.text ?? (pct === null ? '—' : Math.round(pct) + '%'), 48);
    rect(x, 882, 345, 9, dark ? 0x637185 : 0xd3cdb8);
    if (pct !== null) rect(x, 882, 3.45 * pct, 9, ink);
  });
  const dates = Object.keys(stats.calendar).sort();
  const days = dates.filter((k) => Number(stats.calendar[k]) > 0).length;
  text(325, 1039, 'GitHub', 44);
  text(
    517,
    1039,
    stats.total + ' contributions   ·   ' + days + ' days   ·   ' + stats.repos + ' repos',
    43,
    muted,
    false,
  );
  const offset = new Date(dates[0] + 'T00:00:00Z').getUTCDay();
  const colors = dark
    ? [0x43536a, 0x697e8b, 0x91afac, 0xc3dfc5, 0xff9f7e]
    : [0xdbd5bf, 0xa7b3a3, 0x61817b, 0x2a504e, 0xc84429];
  dates.forEach((key, i) => {
    const n = i + offset;
    rect(
      326 + 22 * Math.floor(n / 7),
      1098 + 22 * (n % 7),
      16,
      16,
      colors[Number(stats.calendar[key])],
    );
  });
}

// Precompute fixed offsets. A 10-unit sample step is under 1/16 of
// the shortest sine period; only time-dependent terms change per frame.
const contours = Array.from({ length: 18 }, (_, row) => {
  const j = row - 4;
  const points = [];
  for (let x = -12; x <= 978; x += 10) {
    const y = j * 12 + 24 * Math.sin(x * 0.017 + j * 0.17) + 10 * Math.sin(x * 0.038 - j * 0.11);
    const offset = x * 0.019 + j * 0.37;
    points.push([
      x,
      y,
      5 * Math.cos(offset),
      5 * Math.sin(offset),
      56 * Math.exp(-(((x - 211) / 194) ** 2)),
    ]);
  }
  return points;
});

export function waves(c, t) {
  c.save();
  c.scale(4, 4);
  c.setLineWidth(1);
  const grad = new Cairo.LinearGradient(0, 0, 0, 90);
  grad.addColorStopRGBA(0, 0.28, 0.41, 0.36, 0.26);
  grad.addColorStopRGBA(1, 0.28, 0.41, 0.36, 0);
  c.setSource(grad);
  const sin = Math.sin(t),
    cos = Math.cos(t);
  for (const line of contours) {
    for (const [x, base, a, b, warp] of line) {
      let y = base + a * sin + b * cos;
      y += warp * Math.tanh((y - 178) / 57);
      c.lineTo(x + 9 * Math.sin(y * 0.019 + x * 0.011 + t), y);
    }
    c.stroke();
  }
  c.restore();
}
export function birds(c, t) {
  color(c, ink);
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
      c.lineTo(x + 19 * side, y - 11 - 6 * beat);
      c.lineTo(x + 43 * side, y - 12 - 18 * beat + side * 4);
      c.lineTo(x + 18 * side, y - 4 - 6 * beat);
      c.lineTo(x, y + 8);
      c.fill();
    }
  });
}
