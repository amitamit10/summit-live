import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import { read } from './scene.js';
import { validCity } from './config.js';

export function isCalendar(data) {
  if (
    !data ||
    !Number.isSafeInteger(data.repos) ||
    data.repos < 0 ||
    typeof data.total !== 'string' ||
    !/^\d[\d,]{0,17}$/.test(data.total) ||
    !data.calendar ||
    typeof data.calendar !== 'object'
  )
    return false;
  const entries = Object.entries(data.calendar);
  if (entries.length < 365 || entries.length > 367) return false;
  let first = Infinity,
    last = -Infinity;
  for (const [key, level] of entries) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || !['0', '1', '2', '3', '4'].includes(level))
      return false;
    const date = Date.parse(key + 'T00:00:00Z');
    if (!Number.isFinite(date) || new Date(date).toISOString().slice(0, 10) !== key) return false;
    first = Math.min(first, date);
    last = Math.max(last, date);
  }
  return last - first === (entries.length - 1) * 86400000;
}
export function isWeather(data) {
  return (
    !!data &&
    [
      'time',
      'temperature_2m',
      'wind_speed_10m',
      'wind_direction_10m',
      'cloud_cover',
      'weather_code',
    ].every((key) => Number.isFinite(data[key])) &&
    Number.isInteger(data.weather_code) &&
    data.cloud_cover >= 0 &&
    data.cloud_cover <= 100 &&
    validCity(data.city) &&
    data.weather_code >= 0 &&
    data.weather_code <= 99 &&
    data.wind_speed_10m >= 0 &&
    data.wind_direction_10m >= 0 &&
    data.wind_direction_10m <= 360 &&
    data.temperature_2m >= -100 &&
    data.temperature_2m <= 80
  );
}

function cached(file) {
  try {
    return JSON.parse(read(file));
  } catch {
    return null;
  }
}

// Give each resource a cache key and expiry. Refresh helpers never run in the
// animation loop. They are serialized so a cold start needs just one Python process.
export class Feeds {
  constructor(path, options, notify) {
    this.notify = notify;
    this.path = path;
    this.options = options;
    this.resources = [];
    const define = (kind, arg, ttl, validator) => {
      const key = GLib.compute_checksum_for_string(GLib.ChecksumType.SHA256, kind + ':' + arg, -1);
      const file = GLib.build_filenamev([
        GLib.get_user_cache_dir(),
        'summit-' + kind + '-' + key.slice(0, 20) + '.json',
      ]);
      const found = cached(file);
      let due = 0;
      const now = Date.now() / 1000;
      if (
        found &&
        validator(found.data) &&
        Number.isFinite(found.fetched) &&
        found.fetched <= now + 60
      ) {
        this[kind] = found.data;
        due = found.fetched + ttl;
      }
      this.resources.push({ kind, arg, ttl, validator, file, due, attempt: 0 });
    };
    if (options.weather) define('weather', JSON.stringify(options.city), 1200, isWeather);
    if (options.github && options.layout === 'full') {
      define('github', options.githubUser, 21600, isCalendar);
      if (!this.github && options.githubUser === 'amitamit10') {
        const bundled = cached(path + '/stats.json');
        if (isCalendar(bundled)) this.github = bundled;
      }
    }
  }

  update() {
    if (!this.notify || this.request || this.options.offline || this.paused) return;
    const now = Date.now() / 1000;
    const resource = this.resources.find(
      (item) => item.due <= now || item.due > now + item.ttl + 90,
    );
    if (!resource) return;
    const { kind, arg, ttl, file, validator } = resource;
    // Keep the last successful value on a timeout, offline network or bad payload.
    resource.due = now + Math.min(300 * 2 ** resource.attempt, ttl);
    resource.attempt = Math.min(6, resource.attempt + 1);
    const script = kind === 'github' ? 'refresh.py' : 'weather.py';
    try {
      const req = Gio.Subprocess.new(
        ['/usr/bin/python3', '-I', this.path + '/' + script, arg],
        Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE,
      );
      this.request = req;
      req.communicate_utf8_async(null, null, (proc, res) => {
        try {
          const [, text] = proc.communicate_utf8_finish(res);
          if (!this.notify || this.request !== proc || !proc.get_successful()) return;
          const data = JSON.parse(text);
          if (!validator(data)) return;
          const fetched = Date.now() / 1000;
          this[kind] = data;
          resource.attempt = 0;
          resource.due = fetched + ttl;
          this.notify(kind);
          const out = Gio.File.new_for_path(file);
          out.replace_contents_bytes_async(
            new GLib.Bytes(new TextEncoder().encode(JSON.stringify({ data, fetched }))),
            null,
            false,
            Gio.FileCreateFlags.PRIVATE | Gio.FileCreateFlags.REPLACE_DESTINATION,
            null,
            (f, r) => {
              try {
                f.replace_contents_finish(r);
              } catch {
                /* Keep the in-memory value. */
              }
            },
          );
        } catch (e) {
          console.warn('Summit could not update ' + kind, e.message);
        } finally {
          if (this.request === proc) {
            this.request = null;
            this.update();
          }
        }
      });
    } catch (e) {
      console.warn('Summit refresh helper unavailable', e.message);
    }
  }

  stop() {
    this.notify = null;
    this.request?.force_exit();
    this.request = null;
  }
}
