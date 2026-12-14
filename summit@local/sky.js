import Cairo from 'cairo';
const pi = Math.PI,
  rad = pi / 180;
const clamp = (x) => Math.max(0, Math.min(1, x));
function mix(a, b, f) {
  return [16, 8, 0].reduce(
    (v, k) => v * 256 + Math.round(((a >> k) & 255) * (1 - f) + ((b >> k) & 255) * f),
    0,
  );
}
function rgb(n) {
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
function paint(c, n, a = 1) {
  c.setSourceRGBA(...rgb(n), a);
}
function circle(c, x, y, r) {
  c.arc(x, y, r, 0, 2 * pi);
  c.fill();
}
function rand(i) {
  const a = Math.sin(i * 137.34) * 76543.3;
  return a - Math.floor(a);
}

// NOAA fractional-year approximation. Use UTC, so DST needs no manual adjustment.
export function conditions(now, city, w) {
  const utc = now.to_utc();
  const h = utc.get_hour() + utc.get_minute() / 60;
  const g = ((2 * pi) / 365) * (utc.get_day_of_year() - 1 + (h - 12) / 24);
  const eq =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(g) -
      0.032077 * Math.sin(g) -
      0.014615 * Math.cos(2 * g) -
      0.040849 * Math.sin(2 * g));
  const dec =
    0.006918 -
    0.399912 * Math.cos(g) +
    0.070257 * Math.sin(g) -
    0.006758 * Math.cos(2 * g) +
    0.000907 * Math.sin(2 * g) -
    0.002697 * Math.cos(3 * g) +
    0.00148 * Math.sin(3 * g);
  const ha = (h * 15 + city.lon + eq / 4 - 180) * rad;
  const lat = city.lat * rad;
  const elevation =
    Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(ha)) / rad;
  const peak = Math.max(1, 90 - Math.abs(city.lat - dec / rad));
  const height = clamp(elevation / peak);
  const night = clamp((2 - elevation) / 10);
  const dusk = 1 - clamp(Math.abs(elevation - 1) / 16);
  if (!w || Math.abs(now.to_unix() - w.time) > 5400 || w.city?.name !== city.name) w = null;
  const code = w?.weather_code ?? -1;
  const snow = (code >= 71 && code <= 77) || code === 85 || code === 86;
  const storm = code >= 95;
  const rain = code >= 51 && !snow;
  const fog = code === 45 || code === 48;
  const description = storm
    ? 'Thunderstorms'
    : snow
      ? 'Snow'
      : rain
        ? code < 60
          ? 'Drizzle'
          : 'Rain'
        : fog
          ? 'Fog'
          : (['Clear', 'Mostly clear', 'Partly cloudy', 'Overcast'][code] ?? 'Cloudy');
  const clouds = Math.max(fog || rain || snow ? 0.82 : 0, (w?.cloud_cover ?? 0) / 100);
  const wind = w?.wind_speed_10m ?? 0;
  const label = w
    ? city.name +
      '   ·   ' +
      Math.round(w.temperature_2m) +
      '°C   ·   ' +
      description +
      '   ·   ' +
      Math.round(wind) +
      ' km/h'
    : '';
  return {
    height,
    night,
    dusk,
    clouds,
    fog,
    rain,
    snow,
    storm,
    wind,
    label,
    elevation,
    drift: -Math.sin((w?.wind_direction_10m ?? 270) * rad),
    east: Math.sin(ha),
  };
}

export function landscape(c, s, art) {
  const { night: n, dusk: d, clouds: k } = s;
  const top = mix(mix(mix(0xf5ebd6, 0xf5b189, d), 0x9dafb3, k * 0.84), 0x102038, n);
  const horizon = mix(mix(mix(0xf5ead1, 0xff9357, d), 0xc8d2cc, k * 0.66), 0x556480, n);
  const gradient = new Cairo.LinearGradient(0, 0, 0, 1530);
  gradient.addColorStopRGB(0, ...rgb(top));
  gradient.addColorStopRGB(1, ...rgb(horizon));
  c.setSource(gradient);
  c.paint();
  if (n > 0)
    for (let i = 0; i < 300; i++) {
      if (rand(i + 36) < 0.45 && rand(i + 78) > 0.16) continue;
      paint(c, 0xfff3d3, n * (1 - k) * (0.3 + rand(i + 3) * 0.7));
      circle(c, rand(i + 36) * 3840, rand(i + 78) * 1260, rand(i + 10) * 3 + 0.8);
    }
  const x = 2770 + 345 * s.east,
    y = 1180 - 526 * Math.sqrt(s.height) + Math.max(0, -s.elevation) * 39;
  paint(c, mix(0xd6472e, 0xf65426, d), (1 - n) * (1 - 0.63 * k));
  circle(c, x, y, 490);
  if (n > 0) {
    const mx = 2820 - 240 * s.east,
      my = 500 + 360 * (1 - n);
    const halo = new Cairo.RadialGradient(mx, my, 130, mx, my, 515);
    halo.addColorStopRGBA(0, 1, 0.92, 0.7, 0.21 * n);
    halo.addColorStopRGBA(1, 1, 0.92, 0.7, 0);
    c.setSource(halo);
    c.paint();
    paint(c, 0xffedc7, n * (1 - 0.55 * k));
    circle(c, mx, my, 194);
    for (let i = 1; i < 24; i++) {
      paint(c, 0xab8e79, 0.09 * n);
      circle(c, mx + 104 * Math.sin(i * 8), my + 119 * Math.cos(3 * i), 10 + rand(i) * 27);
    }
  }
  // Long, broken bands of cloud across the print.
  for (let i = 0; i < 68 * k; i++) {
    const x = rand(i + 17) * 2300 + 1600,
      y = 260 + rand(i + 12) * 870;
    paint(c, mix(0xfaf1de, 0x4f6080, n), (0.16 + 0.35 * k) * clamp((x - 1250) / 700));
    c.moveTo(Math.max(1630, x - 720), y);
    c.lineTo(Math.max(1650, x + 400), y - 7);
    c.lineTo(Math.max(1630, x + 40), y - 12 - rand(i) * 31);
    c.closePath();
    c.fill();
  }
  c.save();
  c.translate(0, 720);
  c.scale(3840 / art.getWidth(), 1440 / art.getHeight());
  c.setSourceSurface(art, 0, 0);
  c.paint();
  paint(c, 0x0b1731, 0.54 * n + 0.09 * k);
  c.maskSurface(art, 0, 0);
  c.restore();
  // Keep the text readable during the short twilight transition.
  if (n > 0 && n < 1) {
    const shade = new Cairo.LinearGradient(0, 0, 2040, 0);
    const tint = n > 0.52 ? 0x0b1930 : 0xffebc8;
    shade.addColorStopRGBA(0, ...rgb(tint), 0.62 * Math.sin(n * pi));
    shade.addColorStopRGBA(0.72, ...rgb(tint), 0.56 * Math.sin(n * pi));
    shade.addColorStopRGBA(1, ...rgb(tint), 0);
    c.setSource(shade);
    c.paint();
  }
  if (s.fog) {
    const mist = new Cairo.LinearGradient(0, 710, 0, 1940);
    for (const [pos, a] of [
      [0, 0],
      [0.49, 0.58],
      [1, 0],
    ])
      mist.addColorStopRGBA(pos, ...rgb(horizon), a);
    c.setSource(mist);
    c.paint();
  }
}
export function precipitation(c, s, t) {
  if (s.night > 0.6 && s.clouds < 0.8) {
    for (let i = 1; i < 36; i++) {
      paint(c, 0xfaf7df, (0.42 + 0.39 * Math.sin(2 * t + i)) * (1 - s.clouds));
      circle(c, rand(i + 12) * 1840, rand(i + 6) * 790, 2 + rand(i + 5) * 2);
    }
  }
  if (!s.rain && !s.snow) return;
  paint(c, 0xf5fbff, s.snow ? 0.87 : 0.56);
  c.setLineWidth(3);
  for (let i = 0; i < (s.storm ? 370 : 210); i++) {
    const y = ((rand(i + 12) + (t / (2 * pi)) * (s.snow ? 1 : 6)) % 1) * 1680;
    const x =
      (rand(i + 48) * 1860 +
        y * 0.009 * Math.min(s.wind, 65) * s.drift +
        1860 +
        32 * Math.sin(i + 2 * t)) %
      1860;
    if (s.snow) circle(c, x, y, 3 + rand(i) * 6);
    else {
      c.moveTo(x, y);
      c.lineTo(x + s.drift * Math.min(26, s.wind * 0.55), y + 42);
      c.stroke();
    }
  }
}
