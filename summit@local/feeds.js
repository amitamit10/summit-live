import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import { read } from './telemetry.js';
import { isFix, selection, sameCity } from './travel.js';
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
  // The week-aligned GitHub grid can span all 53 columns.
  if (entries.length < 365 || entries.length > 53 * 7) return false;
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

// Travel mode keeps a single current place and report in the private login
// session directory. A trip never leaves a folder of per-city weather caches.
export function travelFile(kind) {
  return GLib.build_filenamev([GLib.get_user_runtime_dir(), 'summit-travel-' + kind + '.json']);
}
export function forgetTravel() {
  for (const kind of ['location', 'weather']) GLib.unlink(travelFile(kind));
}

function save(file, data, fetched, cancellable) {
  const out = Gio.File.new_for_path(file);
  out.replace_contents_bytes_async(
    new GLib.Bytes(new TextEncoder().encode(JSON.stringify({ data, fetched }))),
    null,
    false,
    Gio.FileCreateFlags.PRIVATE | Gio.FileCreateFlags.REPLACE_DESTINATION,
    cancellable,
    (f, r) => {
      try {
        f.replace_contents_finish(r);
      } catch {
        /* Keep the in-memory value. */
      }
    },
  );
}

// Serialize requests. A location change replaces the weather resource, never
// the user's GitHub calendar. Helpers communicate city data over a private pipe.
export class Feeds {
  constructor(path, options, notify) {
    this.notify = notify;
    this.connected = true;
    this.path = path;
    this.options = options;
    this.resources = [];
    this.writes = new Gio.Cancellable();
    if (options.travel === 'network')
      this.locator = this._define('location', '--locate', 10800, isFix, true);
    this.syncCity();
    if (options.github && options.layout === 'full') {
      this._define('github', options.githubUser, 21600, isCalendar);
      if (!this.github && options.githubUser === 'amitamit10') {
        const bundled = cached(path + '/stats.json');
        if (isCalendar(bundled)) this.github = bundled;
      }
    }
  }

  _define(kind, arg, ttl, validator, temporary = false) {
    const key = GLib.compute_checksum_for_string(GLib.ChecksumType.SHA256, kind + ':' + arg, -1);
    const file = temporary
      ? travelFile(kind)
      : GLib.build_filenamev([
          GLib.get_user_cache_dir(),
          'summit-' + kind + '-' + key.slice(0, 20) + '.json',
        ]);
    const found = cached(file);
    const now = Date.now() / 1000;
    const resource = { kind, arg, ttl, validator, file, due: 0, attempt: 0, fetched: 0 };
    if (
      found &&
      validator(found.data) &&
      Number.isFinite(found.fetched) &&
      found.fetched > 0 &&
      found.fetched <= now + 60 &&
      (kind !== 'location' || now - found.fetched < 86400)
    ) {
      this[kind] = found.data;
      resource.fetched = found.fetched;
      resource.due = found.fetched + ttl;
    }
    this.resources.push(resource);
    return resource;
  }

  syncCity(systemZone = GLib.TimeZone.new_local().get_identifier()) {
    const old = this.place;
    if (this.location && Date.now() / 1000 - this.locator.fetched >= 86400) this.location = null;
    this.systemZone = systemZone;
    this.place = selection(this.options, this.location, systemZone);
    this.city = this.place.city;
    this.zone =
      this.place.source === 'network' ? GLib.TimeZone.new_identifier(this.place.zone) : null;
    if (!sameCity(old?.city, this.city)) {
      this.resources = this.resources.filter((r) => r.kind !== 'weather');
      this.weather = null;
      if (this.options.weather) {
        const city = this.city;
        this._define(
          'weather',
          JSON.stringify(city),
          1200,
          (data) => isWeather(data) && sameCity(data.city, city),
          this.place.source !== 'manual',
        );
      }
      return true;
    }
    return old.zone !== this.place.zone;
  }

  localTime(now = GLib.DateTime.new_now_local()) {
    return this.zone ? now.to_timezone(this.zone) : now;
  }

  networkChanged(available) {
    this.connected = available;
    if (!available) {
      // Don't accept an in-flight location or forecast from the old connection.
      if (this.request) {
        this.request.force_exit();
        this.request = null;
        this.active.due = this.active.tried + 10;
        this.active = null;
      }
      return;
    }
    this.relocate();
  }

  // Reconnect, wake and time zone notifications can arrive in bursts. Rate
  // limit lookups and postpone all work until the desktop is exposed again.
  relocate(manual = false) {
    if (!this.locator || this.options.offline) return;
    const now = Date.now() / 1000;
    const last = this.locator.tried ?? 0;
    const earliest = last + (manual ? 10 : 90);
    this.locator.due = Math.min(this.locator.due, Math.max(now, earliest));
  }

  update() {
    if (!this.notify || !this.connected || this.request || this.options.offline || this.paused)
      return;
    const now = Date.now() / 1000;
    const resource = this.resources.find(
      (item) => item.due <= now || item.due > now + item.ttl + 90,
    );
    if (!resource) return;
    const { kind, arg, ttl, file, validator } = resource;
    resource.tried = now;
    const retryAt = now + Math.min(300 * 2 ** resource.attempt, ttl);
    resource.due = retryAt;
    resource.attempt = Math.min(6, resource.attempt + 1);
    const script = kind === 'github' ? 'refresh.py' : 'weather.py';
    const weather = kind === 'weather';
    try {
      const req = Gio.Subprocess.new(
        ['/usr/bin/python3', '-I', this.path + '/' + script, weather ? '--weather' : arg],
        Gio.SubprocessFlags.STDOUT_PIPE |
          Gio.SubprocessFlags.STDERR_SILENCE |
          (weather ? Gio.SubprocessFlags.STDIN_PIPE : 0),
      );
      this.request = req;
      this.active = resource;
      req.communicate_utf8_async(weather ? arg : null, null, (proc, res) => {
        try {
          const [, text] = proc.communicate_utf8_finish(res);
          if (
            !this.notify ||
            this.request !== proc ||
            !proc.get_successful() ||
            !this.resources.includes(resource)
          )
            return;
          const data = JSON.parse(text);
          if (!validator(data)) return;
          const fetched = Date.now() / 1000;
          this[kind] = data;
          resource.attempt = 0;
          resource.fetched = fetched;
          // A second network change can arrive while a successful lookup is
          // in flight. Preserve its earlier, rate-limited follow-up check.
          if (resource.due === retryAt) resource.due = fetched + ttl;
          if (kind === 'location') this.syncCity();
          save(file, data, fetched, this.writes);
          this.notify(kind);
        } catch {
          // Failed checks leave the last valid value in place. Never log a payload.
        } finally {
          if (this.request === proc) {
            this.request = null;
            this.active = null;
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
    this.active = null;
    this.writes.cancel();
  }
}
