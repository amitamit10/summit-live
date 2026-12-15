import GLib from 'gi://GLib';
import { read } from './telemetry.js';

export function validZone(zone) {
  return (
    typeof zone === 'string' &&
    zone.length <= 80 &&
    /^(UTC|[a-zA-Z_+-]+(?:\/[a-zA-Z0-9_+-]+){1,3})$/.test(zone) &&
    !!GLib.TimeZone.new_identifier(zone)
  );
}

export function validLogin(text) {
  return (
    typeof text === 'string' &&
    /^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/i.test(text) &&
    !text.includes('--')
  );
}
export function validCity(city) {
  return (
    !!city &&
    typeof city.name === 'string' &&
    city.name.trim().length > 0 &&
    city.name.length <= 80 &&
    !/[\x00-\x1f]/.test(city.name) &&
    Number.isFinite(city.lat) &&
    Math.abs(city.lat) <= 90 &&
    Number.isFinite(city.lon) &&
    Math.abs(city.lon) <= 180
  );
}

export function readCity(settings, base) {
  // Retain city.json customizations in development checkouts until a city is selected.
  if (!settings.get_user_value('city')) {
    try {
      const old = JSON.parse(read(base + '/city.json'));
      if (validCity(old)) return old;
    } catch {}
  }
  const [name, lat, lon] = settings.get_value('city').deepUnpack();
  return validCity({ name, lat, lon })
    ? { name, lat, lon }
    : { name: 'Jerusalem', lat: 31.78, lon: 35.22 };
}

export function cityValue(city) {
  return new GLib.Variant('(sdd)', [city.name, city.lat, city.lon]);
}

export function optionsFrom(settings, desktop, base) {
  const opts = {};
  for (const k of [
    'depth',
    'seconds',
    'mirror',
    'contours',
    'solar',
    'weather',
    'github',
    'meters',
    'imperial',
    'offline',
  ])
    opts[k] = settings.get_boolean(k);
  opts.pauseIdle = settings.get_boolean('pause-idle');
  opts.allDisplays = settings.get_boolean('all-displays');
  opts.travel = settings.get_string('location-mode');
  opts.widget = settings.get_string('widget');
  opts.homeZone = settings.get_string('home-zone');
  if (!validZone(opts.homeZone)) opts.homeZone = 'Asia/Jerusalem';
  opts.mode = settings.get_string('motion');
  opts.layout = settings.get_string('layout');
  opts.githubUser = settings.get_string('github-user').trim().toLowerCase();
  if (!validLogin(opts.githubUser)) opts.github = false;
  opts.city = readCity(settings, base);
  const clock = settings.get_string('clock-format');
  opts.twelve = (clock === 'system' ? desktop.get_string('clock-format') : clock) === '12h';
  return opts;
}
