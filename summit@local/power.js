import { read } from './telemetry.js';

export class Meters {
  constructor() {
    this.battery = {};
    this.lastProbe = 0;
  }
  probe(now) {
    if (now - this.lastProbe < 15 && now >= this.lastProbe) return;
    this.lastProbe = now;
    this.battery = {};
    for (let n = 0; n < 4; n++) {
      const path = '/sys/class/power_supply/BAT' + n;
      const value = read(path + '/capacity').trim();
      if (!value) continue;
      const status = read(path + '/status').trim();
      this.battery = {
        level: Number(value),
        charging: status === 'Charging',
        unplugged: status === 'Discharging',
      };
      break;
    }
  }
  sample() {
    const ticks = read('/proc/stat').split('\n', 1)[0].trim().split(/\s+/).slice(1, 9).map(Number);
    const total = ticks.reduce((a, b) => a + b, 0),
      idle = ticks[3] + ticks[4];
    const cpu = total > this.total ? 100 * (1 - (idle - this.idle) / (total - this.total)) : null;
    this.total = total;
    this.idle = idle;
    const mem = read('/proc/meminfo');
    const ram =
      100 *
      (1 -
        Number(mem.match(/MemAvailable:\s+(\d+)/)?.[1]) /
          Number(mem.match(/MemTotal:\s+(\d+)/)?.[1]));
    const { level, charging } = this.battery;
    let last;
    if (Number.isFinite(level)) {
      last = {
        name: charging ? 'Charging' : 'Battery',
        value: level,
        low: !charging && level <= 20,
      };
    } else {
      const minutes = Math.floor(Number(read('/proc/uptime').split(' ')[0]) / 60);
      last = {
        name: 'Uptime',
        text:
          minutes >= 1440
            ? Math.floor(minutes / 1440) + 'd ' + (Math.floor(minutes / 60) % 24) + 'h'
            : Math.floor(minutes / 60) + 'h ' + (minutes % 60) + 'm',
      };
    }
    return [{ name: 'CPU', value: cpu }, { name: 'Memory', value: ram }, last];
  }
}

// Slow effects use the same timer as fast ones. The counters continue to use
// monotonic time, so throttling never speeds up or slows down the flight path.
export function cadence(options, state, battery, saver, reduced) {
  if (reduced || options.mode === 'still') return 0;
  const eco = options.mode === 'eco';
  const auto = options.mode === 'auto';
  if ((eco || auto) && (saver || (battery.unplugged && battery.level <= 20))) return 0;
  const smooth = options.mode === 'smooth';
  const quiet = eco || (auto && battery.unplugged);
  if (!state.rain && !state.snow && state.night >= 0.6) {
    if (state.clouds >= 0.8 && !options.contours) return 0;
    return quiet ? 1000 : smooth ? 200 : 500;
  }
  return smooth ? 50 : quiet ? 200 : 100;
}

// Mutter tracks input globally, so no idle polling loop is needed. Wait for
// activity only while idle and disconnect both watches when the extension stops.
export function savesWhenIdle(options, battery) {
  return (
    options.pauseIdle && (options.mode === 'eco' || (options.mode === 'auto' && battery.unplugged))
  );
}

export class IdlePause {
  constructor(monitor, changed) {
    this.monitor = monitor;
    this.changed = changed;
    this.idle = false;
    this.idleWatch = this.wakeWatch = 0;
  }
  update(enabled) {
    if (!enabled) {
      if (this.idleWatch) this.stop();
      return;
    }
    if (this.idleWatch) return;
    const enter = () => {
      if (this.idle || !this.idleWatch) return;
      this.idle = true;
      this.wakeWatch = this.monitor.add_user_active_watch(() => {
        this.wakeWatch = 0;
        this.idle = false;
        this.changed();
      });
      this.changed();
    };
    this.idleWatch = this.monitor.add_idle_watch(120000, enter);
    if (this.monitor.get_idletime() >= 120000) enter();
  }
  stop() {
    if (this.idleWatch) this.monitor.remove_watch(this.idleWatch);
    if (this.wakeWatch) this.monitor.remove_watch(this.wakeWatch);
    this.idleWatch = this.wakeWatch = 0;
    this.idle = false;
  }
}
