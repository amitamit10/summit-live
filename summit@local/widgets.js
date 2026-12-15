import Cairo from 'cairo';
import GLib from 'gi://GLib';
import { paint } from './sky.js';
import { daylight, degrees, formatTime } from './solar.js';
import { type, bar, symbol } from './ink.js';

// The foot of the forest stays dark, even at noon.
export const nightInk = {
  dark: true,
  ink: 0xfff4dc,
  muted: 0xc5dbd5,
  accent: 0xffab80,
  track: 0x496268,
};
const { ink, muted, accent, track } = nightInk;

function system(c, meters) {
  meters.forEach((m, i) => {
    const x = 6 + i * 289;
    const value = Number.isFinite(m.value) ? Math.max(0, Math.min(100, m.value)) : null;
    type(c, x, 54, m.name, 43, 600, muted, 254);
    type(
      c,
      x,
      166,
      m.text ?? (value === null ? '—' : Math.round(value) + '%'),
      80,
      800,
      m.low ? accent : ink,
      257,
    );
    bar(c, x, 220, 241, 7, track);
    if (value !== null) bar(c, x, 220, 2.41 * value, 7, i === 2 ? accent : muted);
  });
}

function disc(c, x, y, radius, color, opacity = 1) {
  paint(c, color, opacity);
  c.arc(x, y, radius, 0, Math.PI * 2);
  c.fill();
}

function arc(c, { state: s, now, options }) {
  const span = daylight(now, s);
  if (!span) {
    type(c, 5, 62, s.eventLabel, 50, 800, ink, 820);
    type(c, 5, 174, 'Sun elevation  ' + Math.round(s.elevation) + '°', 58, 600, muted);
    return;
  }
  const { night, progress, minutes, start, end } = span;
  const color = night ? 0xbadaff : accent;
  if (night) {
    c.save();
    c.pushGroup();
    disc(c, 31, 39, 23, color);
    c.setOperator(Cairo.Operator.CLEAR);
    disc(c, 41, 31, 21, color);
    c.popGroupToSource();
    c.setOperator(Cairo.Operator.OVER);
    c.paint();
    c.restore();
  } else symbol(c, 30, 38, 'rise', accent, 1);
  const title = night ? 'Night' : 'Daylight';
  type(c, 77, 55, title, 47, 800, ink);
  const remaining =
    (minutes >= 60 ? Math.floor(minutes / 60) + 'h ' : '') + (minutes % 60) + 'm left';
  type(c, 820, 55, remaining, 42, 600, muted, 370, true);
  // The lamp shows the fraction of this actual sunrise-to-sunset interval,
  // including variable day length and time-zone transitions.
  const y = (t) => 176 - 73 * 4 * t * (1 - t);
  const x = (t) => 12 + 804 * t;
  c.setLineWidth(5);
  c.setLineCap(Cairo.LineCap.ROUND);
  for (const [to, tint] of [
    [1, track],
    [progress, color],
  ]) {
    paint(c, tint);
    c.moveTo(x(0), y(0));
    for (let i = 1; i <= 48; i++) c.lineTo(x((to * i) / 48), y((to * i) / 48));
    c.stroke();
  }
  disc(c, x(progress), y(progress), 27, color, 0.2);
  disc(c, x(progress), y(progress), 13, color);
  type(c, 6, 244, formatTime(start, options.twelve), 42, 600, muted);
  type(c, 822, 244, formatTime(end, options.twelve), 42, 600, muted, 306, true);
  const mid = night
    ? Math.round(50 * (1 - Math.cos(2 * Math.PI * s.phase))) + '% lit'
    : 'Sun ' + Math.round(s.elevation) + '°';
  type(c, 414, 229, mid, 39, 600, color, 205, 'center');
}

function forecast(c, hours) {
  hours.forEach(({ label, degrees, chance }, i) => {
    const x = 6 + i * 170;
    type(c, x, 52, label, 43, 600, muted, 154);
    type(c, x, 150, degrees, 79, 800, ink, 156);
    const color = chance >= 40 ? 0xbadaff : muted;
    paint(c, color);
    c.moveTo(x + 13, 195);
    c.curveTo(x + 16, 203, x + 26, 213, x + 26, 222);
    c.arc(x + 13, 222, 13, 0, Math.PI);
    c.curveTo(x, 213, x + 10, 203, x + 13, 195);
    c.fill();
    type(c, x + 39, 233, chance + '%', 39, 600, color, 116);
  });
}

function localWeather(c, data) {
  const cells = [
    ['feel', 'Feels like', data.feel, accent],
    ['humidity', 'Humidity', data.humidity, 0x9ed8dd],
    data.uv === null
      ? ['gust', 'Gusts', data.gust, 0x9de0c8]
      : ['uv', 'UV index', data.uv, data.uv >= 6 ? accent : 0xffdb97],
  ];
  cells.forEach(([icon, name, value, color], i) => {
    const x = 6 + i * 282;
    symbol(c, x + 21, 39, icon, color, 0.88);
    type(c, x + 56, 55, name, 42, 600, muted, 207);
    type(c, x, 163, value, 73, 800, ink, 257);
  });
}

export function rate(n) {
  if (!Number.isFinite(n)) return '—';
  const power = Math.max(0, Math.min(3, Math.floor(Math.log10(Math.max(1, n)) / 3)));
  const amount = n / 1000 ** power;
  return amount.toFixed(power && amount < 10 ? 1 : 0) + [' B/s', ' kB/s', ' MB/s', ' GB/s'][power];
}

function network(c, net) {
  const readings = net?.history ?? [];
  const max = Math.max(1024, ...readings.flat());
  for (const [i, name, color] of [
    [0, 'Download', 0x9de0c8],
    [1, 'Upload', accent],
  ]) {
    const x = 6 + i * 440;
    type(c, x, 51, name, 43, 600, muted);
    type(c, x, 139, rate(i ? net?.up : net?.down), 65, 800, ink, 374);
    bar(c, x, 238, 368, 3, track);
    paint(c, color);
    c.setLineWidth(5);
    c.setLineJoin(Cairo.LineJoin.ROUND);
    for (let j = 0; j < readings.length; j++) {
      const t = 30 - readings.length + j;
      c.lineTo(x + (368 * t) / 29, 237 - (66 * readings[j][i]) / max);
    }
    c.stroke();
  }
}

function hardware(c, data, imperial, hasUptime) {
  const { temperature, free, uptime, load } = data ?? {};
  const thermal = Number.isFinite(temperature);
  const rows = [
    [
      thermal ? 'CPU temp' : 'Load · 1m',
      thermal ? degrees(temperature, imperial) + (imperial ? 'F' : 'C') : load?.toFixed(2),
    ],
    [
      'Disk free',
      Number.isFinite(free)
        ? (free / 1024 ** 3).toFixed(free < 10 * 1024 ** 3 ? 1 : 0) + ' GiB'
        : null,
    ],
    hasUptime
      ? thermal
        ? ['Load · 1m', load?.toFixed(2)]
        : ['CPU threads', String(GLib.get_num_processors())]
      : [
          'Uptime',
          Number.isFinite(uptime)
            ? uptime >= 86400
              ? Math.floor(uptime / 86400) + 'd ' + Math.floor((uptime % 86400) / 3600) + 'h'
              : Math.floor(uptime / 3600) + 'h ' + Math.floor((uptime % 3600) / 60) + 'm'
            : null,
        ],
  ];
  rows.forEach(([name, text], i) => {
    type(c, 6 + i * 282, 55, name, 42, 600, muted, 260);
    type(c, 6 + i * 282, 163, text ?? '—', 65, 800, ink, 257);
  });
}

export function worldTime(now, zone) {
  if (!zone) return null;
  const clock = GLib.TimeZone.new_identifier(zone);
  if (!clock) return null;
  const other = now.to_timezone(clock);
  const offset = (other.get_utc_offset() - now.get_utc_offset()) / 60000000;
  const diff = Math.abs(offset);
  const delta =
    (offset < 0 ? '−' : '+') +
    Math.floor(diff / 60) +
    'h' +
    (diff % 60 ? ' ' + (diff % 60) + 'm' : '');
  return {
    other,
    offset,
    delta: diff === 0 ? 'Same time' : delta,
    name: zone.split('/').at(-1).replaceAll('_', ' '),
  };
}

function battery(c, data) {
  const color = data.level <= 20 && !data.charging ? accent : 0x9de0c8;
  symbol(c, 25, 38, 'charge', color, 1);
  type(c, 67, 55, data.label === 'Full' ? 'Battery full' : data.label, 47, 800, ink, 338);
  let estimate = Math.round(data.level) + '%';
  if (data.seconds !== null) {
    const minutes = Math.max(1, Math.round(data.seconds / 60));
    const duration = (minutes >= 60 ? Math.floor(minutes / 60) + 'h ' : '') + (minutes % 60) + 'm';
    estimate = '≈ ' + duration + (data.charging ? ' to full' : ' left');
  }
  type(c, 820, 55, estimate, 44, 600, muted, 384, true);
  const stored = data.energy === null ? null : data.energy.toFixed(1) + ' Wh';
  const watts = data.watts === null ? (stored ?? '—') : data.watts.toFixed(1) + ' W';
  type(c, 6, 166, watts, 79, 800, ink, 365);
  if (stored)
    type(
      c,
      820,
      164,
      data.watts === null ? 'Stored energy' : stored + ' stored',
      49,
      600,
      muted,
      433,
      true,
    );
  const series = data.history;
  bar(c, 6, 238, 812, 3, track);
  if (series.length) {
    const max = Math.max(1, ...series);
    const x = (i) => 6 + (812 * (30 - series.length + i)) / 29;
    const y = (i) => 238 - (43 * series[i]) / max;
    paint(c, color);
    c.setLineWidth(5);
    c.setLineJoin(Cairo.LineJoin.ROUND);
    for (let i = 0; i < series.length; i++) c.lineTo(x(i), y(i));
    c.stroke();
    const i = series.length - 1;
    disc(c, x(i), y(i), 7, color);
  } else bar(c, 6, 238, 8.12 * data.level, 3, color);
}

function clock(c, model) {
  const place = worldTime(model.now, model.options.homeZone ?? 'Asia/Jerusalem');
  if (!place) return arc(c, model);
  const { other, delta, name } = place;
  symbol(c, 28, 37, 'weather', accent, 1);
  type(c, 70, 55, name, 48, 800, ink, 453);
  type(c, 817, 55, delta, 43, 600, muted, 280, true);
  type(c, 4, 194, formatTime(other, model.options.twelve), 112, 800, ink, 540);
  type(c, 818, 190, other.format('%a, %e %b').replace(/ +/g, ' '), 49, 600, muted, 259, true);
}

// Automatic mode never starts a feed. Choose from readings already in hand.
export function activeWidget({ options, state, feeds, now }) {
  if (options.widget !== 'auto') return options.widget;
  const travelling = options.travel !== 'manual' && feeds?.place?.source !== 'manual';
  if (travelling && worldTime(now, options.homeZone)?.offset) return 'world';
  if ((state.rain || state.snow || state.rainSoon) && state.outlook.length === 5) return 'forecast';
  return 'sun';
}

export function dashboard(c, model, part = 'extra') {
  if (part === 'meters') return system(c, model.meters);
  switch (activeWidget(model)) {
    case 'network':
      return network(c, model.extra?.network);
    case 'hardware':
      return hardware(
        c,
        model.extra?.hardware,
        model.options.imperial,
        model.options.meters && model.meters?.[2]?.name === 'Uptime',
      );
    case 'battery':
      if (model.extra?.battery) return battery(c, model.extra.battery);
      break;
    case 'world':
      return clock(c, model);
    case 'forecast':
      if (model.state.outlook.length === 5) return forecast(c, model.state.outlook);
      break;
    case 'conditions':
      if (model.state.local) return localWeather(c, model.state.local);
      break;
  }
  return arc(c, model);
}
