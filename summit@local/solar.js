import GLib from 'gi://GLib';

export const clamp = (x) => Math.max(0, Math.min(1, x));
const rad = Math.PI / 180;
const DAY = 86400;
const mod = (x, n) => ((x % n) + n) % n;

// NOAA's fractional-year approximation, using UTC throughout. Calendar labels
// are converted to the desktop time zone only after locating the event.
function sunTerms(utc) {
  const hour = utc.get_hour() + utc.get_minute() / 60 + utc.get_second() / 3600;
  const year = utc.get_year();
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const g = ((Math.PI * 2) / (leap ? 366 : 365)) * (utc.get_day_of_year() - 1 + (hour - 12) / 24);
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
  return { hour, eq, dec };
}

function solarEvents(now, city) {
  const lat = city.lat * rad;
  const times = [];
  const unix = now.to_unix();
  for (let d = -2; d <= 2; d++) {
    const base = (Math.floor(unix / DAY) + d) * DAY;
    for (const rising of [true, false]) {
      let minute = 720 - 4 * city.lon;
      let valid = false;
      for (let iteration = 0; iteration < 3; iteration++) {
        const utc = GLib.DateTime.new_from_unix_utc(Math.round(base + minute * 60));
        const { eq, dec } = sunTerms(utc);
        const cosine =
          (Math.cos(90.833 * rad) - Math.sin(lat) * Math.sin(dec)) /
          (Math.cos(lat) * Math.cos(dec));
        if (Math.abs(cosine) > 1) {
          valid = false;
          break;
        }
        minute = 720 - 4 * (city.lon + ((rising ? 1 : -1) * Math.acos(cosine)) / rad) - eq;
        valid = true;
      }
      const stamp = base + Math.round(minute) * 60;
      if (valid) times.push({ rising, stamp });
    }
  }
  times.sort((a, b) => a.stamp - b.stamp);
  const event = times.find((item) => item.stamp > unix) ?? null;
  const previous = times.reverse().find((item) => item.stamp <= unix) ?? null;
  return { event, previous };
}
export function solar(now, city) {
  const { hour, dec, eq } = sunTerms(now.to_utc());
  const lat = city.lat * rad,
    angle = (hour * 15 + city.lon + eq / 4 - 180) * rad;
  const elevation =
    Math.asin(
      Math.min(
        1,
        Math.max(
          -1,
          Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(angle),
        ),
      ),
    ) / rad;
  const height = clamp(elevation / Math.max(1, 90 - Math.abs(city.lat - dec / rad)));
  const night = clamp((1.5 - elevation) / 10);
  const dusk = 1 - clamp(Math.abs(elevation - 1) / 17);
  // Mean synodic month from the 6 January 2000 new moon.
  const phase = mod((now.to_unix() - 947182440) / (29.530588853 * DAY), 1);
  return {
    elevation,
    height,
    night,
    dusk,
    phase,
    south: city.lat < 0,
    east: Math.sin(angle),
    ...solarEvents(now, city),
  };
}

export function formatTime(now, twelve = false) {
  return now
    .format(twelve ? '%I:%M %p' : '%H:%M')
    .replace(twelve ? /^0/ : /^$/, '')
    .trim();
}

export function degrees(value, imperial) {
  return Math.round(imperial ? value * 1.8 + 32 : value) + '°';
}

// These optional fields arrive with the current weather. Old caches and
// partial reports still drive the scene if the extra values are missing.
function localConditions(w, elevation, imperial) {
  if (!w) return null;
  const within = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
  const {
    apparent_temperature: feel,
    relative_humidity_2m: humidity,
    uv_index: uv,
    wind_gusts_10m: gust,
  } = w;
  if (!within(feel, -150, 120) || !within(humidity, 0, 100)) return null;
  const displayUV = elevation > 0 && within(uv, 0, 50);
  if (!displayUV && !within(gust, 0, 500)) return null;
  return {
    feel: degrees(feel, imperial) + (imperial ? 'F' : 'C'),
    humidity: Math.round(humidity) + '%',
    uv: displayUV ? Math.round(uv * 10) / 10 : null,
    gust: displayUV
      ? null
      : Math.round(gust * (imperial ? 0.621371 : 1)) + (imperial ? ' mph' : ' km/h'),
  };
}

export function daylight(now, s) {
  const { event, previous } = s;
  if (
    !event ||
    !previous ||
    event.rising === previous.rising ||
    event.stamp - previous.stamp > 26 * 3600
  )
    return null;
  const stamp = now.to_unix();
  return {
    night: event.rising,
    progress: clamp((stamp - previous.stamp) / (event.stamp - previous.stamp)),
    minutes: Math.max(0, Math.ceil((event.stamp - stamp) / 60)),
    start: GLib.DateTime.new_from_unix_utc(previous.stamp).to_timezone(now.get_timezone()),
    end: GLib.DateTime.new_from_unix_utc(event.stamp).to_timezone(now.get_timezone()),
  };
}

export function conditions(now, city, w, options = {}) {
  const sun = solar(now, city);
  if (
    !w ||
    !Number.isFinite(w.time) ||
    now.to_unix() - w.time > 5400 ||
    w.time - now.to_unix() > 900 ||
    w.city?.name !== city.name ||
    w.city.lat !== city.lat ||
    w.city.lon !== city.lon ||
    !Number.isFinite(w.temperature_2m) ||
    !Number.isInteger(w.weather_code)
  )
    w = null;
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
          : code >= 80
            ? 'Showers'
            : 'Rain'
        : fog
          ? 'Fog'
          : (['Clear', 'Mostly clear', 'Partly cloudy', 'Overcast'][code] ?? '');
  const clouds = Math.max(fog || rain || snow ? 0.82 : 0, clamp((w?.cloud_cover ?? 0) / 100));
  const wind = w?.wind_speed_10m ?? 0;
  const imperial = options.imperial;
  const temperature = w ? degrees(w.temperature_2m, imperial) + (imperial ? 'F' : 'C') : '';
  const speed = Math.round(wind * (imperial ? 0.621371 : 1)) + (imperial ? ' mph' : ' km/h');
  const eventTime = sun.event
    ? formatTime(
        GLib.DateTime.new_from_unix_utc(sun.event.stamp).to_timezone(now.get_timezone()),
        options.twelve,
      )
    : '';
  const eventLabel = sun.event
    ? (sun.event.rising ? 'Sunrise ' : 'Sunset ') + eventTime
    : sun.elevation > 0
      ? 'Polar day'
      : 'Polar night';
  let chance = 0;
  const outlook = [];
  if (Array.isArray(w?.forecast)) {
    for (const hour of w.forecast.slice(0, 24)) {
      if (!Array.isArray(hour)) continue;
      const [time, percent, temp] = hour;
      if (
        !Number.isSafeInteger(time) ||
        time <= now.to_unix() ||
        time > now.to_unix() + 12 * 3600 ||
        !Number.isFinite(percent) ||
        percent < 0 ||
        percent > 100
      )
        continue;
      if (
        outlook.length < 5 &&
        Number.isFinite(temp) &&
        temp >= -100 &&
        temp <= 80 &&
        (!outlook.length || time > outlook[outlook.length - 1].time)
      ) {
        const local = GLib.DateTime.new_from_unix_utc(time).to_timezone(now.get_timezone());
        outlook.push({
          time,
          // Forecast timestamps are UTC hours. The matching local time can
          // land on :15, :30 or :45 in zones with fractional offsets.
          label:
            options.twelve && local.get_minute() === 0
              ? local.format('%I %p').replace(/^0/, '')
              : formatTime(local, options.twelve),
          degrees: degrees(temp, imperial),
          chance: Math.round(percent),
        });
      }
      if (time <= now.to_unix() + 10800 && percent >= 40)
        chance = Math.max(chance, Math.round(percent));
    }
  }
  return {
    ...sun,
    local: options.widget === 'conditions' ? localConditions(w, sun.elevation, imperial) : null,
    eventLabel,
    clouds,
    fog,
    snow,
    storm,
    rain,
    wind,
    speed,
    temperature,
    description,
    city: city.name,
    drift: -Math.sin((w?.wind_direction_10m ?? 270) * rad),
    rainSoon: chance,
    outlook,
    label: w ? [city.name, temperature, description, speed].join('  ·  ') : '',
  };
}
