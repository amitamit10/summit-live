import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const decoder = new TextDecoder();
export function read(path) {
  try {
    return decoder.decode(GLib.file_get_contents(path)[1]);
  } catch {
    return '';
  }
}

// Read counters for the selected network widget only. Avoid counting the same
// traffic on a physical NIC and a VPN, bridge or container adapter.
export function counters(text, physical) {
  const links = new Map();
  const devices = new Map();
  for (const row of text.split('\n')) {
    const split = row.lastIndexOf(':');
    if (split < 0) continue;
    const name = row.slice(0, split).trim();
    if (!name || name === 'lo' || name.includes('/')) continue;
    const fields = row
      .slice(split + 1)
      .trim()
      .split(/\s+/);
    const bytes = [Number(fields[0]), Number(fields[8])];
    if (bytes.some((n) => !Number.isSafeInteger(n) || n < 0)) continue;
    links.set(name, bytes);
    if (physical(name)) devices.set(name, bytes);
  }
  return devices.size ? devices : links;
}

export class Traffic {
  constructor() {
    this.history = [];
    this.interfaces = new Map();
  }

  sample(text = read('/proc/net/dev'), time = GLib.get_monotonic_time() / 1e6) {
    const links = counters(text, (name) => {
      if (!this.interfaces.has(name))
        this.interfaces.set(
          name,
          GLib.file_test('/sys/class/net/' + name + '/device', GLib.FileTest.EXISTS),
        );
      return this.interfaces.get(name);
    });
    for (const name of this.interfaces.keys()) if (!links.has(name)) this.interfaces.delete(name);
    const elapsed = time - this.time;
    let down = 0,
      up = 0,
      valid = false;
    if (elapsed > 0 && elapsed <= 8) {
      for (const [name, [rx, tx]] of links) {
        const prev = this.last.get(name);
        if (!prev || rx < prev[0] || tx < prev[1]) continue;
        down += (rx - prev[0]) / elapsed;
        up += (tx - prev[1]) / elapsed;
        valid = true;
      }
    }
    this.time = time;
    this.last = links;
    if (!valid) {
      this.history = [];
      return { history: [] };
    }
    this.history.push([down, up]);
    if (this.history.length > 30) this.history.shift();
    return { down, up, history: this.history };
  }
}

// Only sensor labels known to represent the processor qualify. If Linux
// exposes no suitable sensor, show the one-minute load average instead.
function sensor() {
  for (let i = 0; i < 32; i++) {
    const base = '/sys/class/thermal/thermal_zone' + i;
    if (!GLib.file_test(base, GLib.FileTest.IS_DIR)) continue;
    const name = read(base + '/type').trim();
    if (/^(x86_pkg_temp|cpu[-_]thermal|cpu[-_]temp|soc_thermal)$/i.test(name))
      return base + '/temp';
  }
  for (let i = 0; i < 24; i++) {
    const base = '/sys/class/hwmon/hwmon' + i;
    if (!GLib.file_test(base, GLib.FileTest.IS_DIR)) continue;
    if (/^(coretemp|k10temp|zenpower)$/.test(read(base + '/name').trim()))
      return base + '/temp1_input';
  }
  return null;
}

function disk(cancellable) {
  return new Promise((resolve) => {
    Gio.File.new_for_path('/').query_filesystem_info_async(
      'filesystem::free',
      GLib.PRIORITY_LOW,
      cancellable,
      (file, result) => {
        try {
          const info = file.query_filesystem_info_finish(result);
          resolve(
            info.has_attribute('filesystem::free')
              ? info.get_attribute_uint64('filesystem::free')
              : null,
          );
        } catch {
          resolve(null);
        }
      },
    );
  });
}
function temperature(path, cancellable) {
  if (!path) return null;
  return new Promise((resolve) => {
    Gio.File.new_for_path(path).load_contents_async(cancellable, (file, result) => {
      try {
        const [, data] = file.load_contents_finish(result);
        const n = Number.parseInt(decoder.decode(data), 10) / 1000;
        resolve(n >= -50 && n <= 150 ? n : null);
      } catch {
        resolve(null);
      }
    });
  });
}

export class Telemetry {
  constructor() {
    this.data = {};
    this.next = 0;
  }
  sample(widget, now, notify) {
    if (widget !== 'network' && widget !== 'hardware') return;
    const period = widget === 'network' ? 2 : 30;
    if (this.widget === widget && this.next > now && this.next <= now + period) return;
    this.widget = widget;
    this.next = now + period;
    if (widget === 'network') {
      this.traffic ??= new Traffic();
      this.data.network = this.traffic.sample();
      notify();
    } else {
      if (this.pending) return;
      this.path ??= sensor() ?? '';
      const task = (this.pending = new Gio.Cancellable());
      Promise.all([disk(task), temperature(this.path, task)]).then(([free, temp]) => {
        if (task.is_cancelled()) return;
        this.pending = null;
        this.data.hardware = {
          free,
          temperature: temp,
          load: Number.parseFloat(read('/proc/loadavg')),
          uptime: Number.parseFloat(read('/proc/uptime')),
        };
        notify();
      });
    }
  }
  stop() {
    this.pending?.cancel();
    this.pending = null;
    this.traffic = null;
    this.next = 0;
  }
}
