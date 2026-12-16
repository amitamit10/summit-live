import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import { conditions, solar, daylight } from './summit@local/solar.js';
import { defaults, read, composition, panels } from './summit@local/scene.js';
import { example } from './summit@local/render.js';
import { validLogin, validCity, validZone, cityValue, optionsFrom } from './summit@local/config.js';
import { isCalendar, isWeather, Feeds } from './summit@local/feeds.js';
import { exposed, intersect } from './summit@local/visibility.js';
import { flight, wings, rainSheets, sheetPosition } from './summit@local/motion.js';
import { rate, worldTime, activeWidget } from './summit@local/widgets.js';
import { Traffic, counters, batteryReading, powerSeries } from './summit@local/telemetry.js';
import { zoneTable, zoneCities, selection, isFix } from './summit@local/travel.js';
import { cadence, Meters, IdlePause, savesWhenIdle } from './summit@local/power.js';

let count = 0;
function test(ok, message) {
  if (!ok) throw Error(message);
  count++;
}
const { city, now, weather } = example(1);
const base = conditions(now, city, weather);
test(isWeather(weather) && base.temperature === '19°C', 'Celsius');
test(!isWeather({ ...weather, cloud_cover: 114 }), 'Reject broken reports');
test(!isWeather({ ...weather, wind_direction_10m: NaN }), 'Reject non-finite readings');
test(conditions(now, city, weather, { imperial: true }).temperature === '66°F', 'Fahrenheit');
test(conditions(now, city, weather, { imperial: true }).speed === '4 mph', 'Imperial wind');
const liveOptions = { widget: 'conditions' };
const detailed = (overrides, time = now) =>
  conditions(time, city, { ...weather, ...overrides }, liveOptions).local;
test(!base.local, 'Skip unused local conditions');
test(detailed().feel === '17°C' && detailed().humidity === '58%', 'Feels-like and humidity');
test(detailed().uv === 3.4 && detailed().gust === null, 'Daytime UV');
test(detailed({ uv_index: 0 }).uv === 0, 'Zero UV is a valid reading');
test(detailed({ uv_index: null }).gust === '16 km/h', 'Gusts when UV is missing');
test(
  !detailed({ apparent_temperature: null }) && !detailed({ relative_humidity_2m: 120 }),
  'Incomplete current weather',
);
test(!detailed({ uv_index: -1, wind_gusts_10m: 550 }), 'Ignore invalid UV and gusts');
test(!detailed({}, now.add_hours(2)), 'Hide stale conditions');
test(!detailed({ city: { ...city, lat: 0 } }), 'Hide previous city conditions');
const moonlit = example(3);
const afterDark = conditions(moonlit.now, city, moonlit.weather, {
  ...liveOptions,
  imperial: true,
}).local;
test(
  afterDark.gust === '10 mph' && afterDark.uv === null && afterDark.feel === '39°F',
  'Night gusts and imperial units',
);

for (const [code, flag] of [
  [45, 'fog'],
  [63, 'rain'],
  [75, 'snow'],
  [95, 'storm'],
  [85, 'snow'],
]) {
  const state = conditions(now, city, { ...weather, weather_code: code });
  test(state[flag], 'Weather ' + code);
  test(!(state.snow && state.rain), 'Distinct precipitation');
}
const outlook = {
  ...weather,
  forecast: [
    [now.to_unix() - 1, 98],
    [now.to_unix() + 30, 50],
    [now.to_unix() + 10000, 82],
    [now.to_unix() + 10801, 100],
  ],
};
test(
  conditions(now, city, outlook).rainSoon === 82,
  'Peak precipitation probability over next 3 hours',
);
test(!conditions(now.add_hours(2), city, weather).label, 'Stale forecast');
test(!conditions(now.add_hours(-1), city, weather).label, 'Future forecast');
test(!conditions(now, { ...city, lon: 35 }, weather).label, 'Wrong location');
test(!conditions(now, city, null).label, 'Offline solar lighting');

for (const month of [6, 12]) {
  const noon = GLib.DateTime.new_utc(2026, month, 15, 10, 0, 0);
  test(conditions(noon, city, null).height > 0.9, 'Day in Jerusalem');
  test(conditions(noon.add_hours(12), city, null).night === 1, 'Night in Jerusalem');
  for (const sign of [-1, 1]) {
    const polar = solar(noon, { lon: 0, lat: sign * 89 });
    test(polar.event === null, 'No false polar event');
    test(polar.elevation > 0 === (sign === (month === 6 ? 1 : -1)), 'Polar season');
  }
}
test(base.eventLabel === 'Sunset 16:37', 'Jerusalem winter sunset in local time');
test(
  conditions(now, city, weather, { twelve: true }).eventLabel.includes('4:37'),
  '12-hour solar labels',
);
const after = GLib.DateTime.new_from_unix_utc(base.event.stamp);
test(solar(after, city).event.rising, 'Advance to next event at the displayed minute');
test(
  solar(now, city).event.stamp === solar(now.to_utc(), city).event.stamp,
  'Timezone-neutral event',
);
test(solar(GLib.DateTime.new_utc(2000, 1, 6, 18, 14, 0), city).phase < 0.001, 'New moon reference');
for (const lon of [-179, 0, 179]) {
  const event = solar(now, { lat: 0, lon }).event;
  test(
    event.stamp > now.to_unix() && event.stamp - now.to_unix() < 13 * 3600,
    'Event near date line',
  );
}

const stats = JSON.parse(read('summit@local/stats.json'));
test(isCalendar(stats), 'Bundled calendar');
const weekAligned = { ...stats, calendar: {} };
for (let i = 0; i < 372; i++) {
  const day = new Date(Date.UTC(2025, 11, 14 + i)).toISOString().slice(0, 10);
  weekAligned.calendar[day] = String(i % 5);
  if (i >= 363)
    test(isCalendar(weekAligned) === (i >= 364 && i < 371), 'GitHub day count ' + (i + 1));
}
const altered = { ...stats, calendar: { ...stats.calendar } };
altered.calendar[Object.keys(stats.calendar)[23]] = '7';
test(!isCalendar(altered), 'Contribution level');
delete altered.calendar[Object.keys(stats.calendar)[23]];
test(!isCalendar(altered), 'Partial calendar');
test(
  validCity(city) && !validCity({ ...city, name: '  ' }) && !validCity({ ...city, lat: 91 }),
  'Location validation',
);
test(
  validLogin('amitamit10') &&
    validLogin('A-1') &&
    !validLogin('a/a') &&
    !validLogin('-foo') &&
    !validLogin('a--a') &&
    !validLogin(null),
  'Account validation',
);

const options = { ...defaults, city, offline: true };
const feeds = new Feeds('summit@local', options, () => {
  throw Error('Unexpected callback');
});
feeds.update();
test(!feeds.request, 'Offline blocks requests');
const other = new Feeds(
  'summit@local',
  { ...options, githubUser: 'tester', city: { ...city, lon: 35 } },
  () => {},
);
test(
  feeds.resources.length === 2 &&
    other.resources.every((r, i) => r.file !== feeds.resources[i].file),
  'Separate caches',
);
test(
  !new Feeds('summit@local', { ...options, weather: false, layout: 'art' }, () => {}).resources
    .length,
  'No hidden feeds',
);
feeds.stop();
other.stop();

const wet = conditions(now, city, { ...weather, weather_code: 63 });
test(activeWidget({ state: base, options, now }) === 'sun', 'Automatic daylight');
test(activeWidget({ state: wet, options, now }) === 'forecast', 'Automatic rain forecast');
test(
  activeWidget({
    state: wet,
    options: { ...options, travel: 'network', homeZone: 'America/New_York' },
    now,
  }) === 'world',
  'Automatic home clock takes priority on a trip',
);
test(
  activeWidget({
    state: wet,
    now,
    feeds: { place: { source: 'manual' } },
    options: { ...options, travel: 'network', homeZone: 'America/New_York' },
  }) === 'forecast',
  'A pending location lookup keeps the saved city widget in the preview and desktop',
);
test(
  activeWidget({ state: wet, options: { ...options, widget: 'network' }, now }) === 'network',
  'Explicit widget wins',
);
const expectedHours = conditions(now, city, weather).outlook;
for (const [zone, label, label24] of [
  ['Asia/Kathmandu', '4:45 PM', '16:45'],
  ['Asia/Kolkata', '4:30 PM', '16:30'],
  ['America/St_Johns', '7:30 AM', '07:30'],
  ['Asia/Jerusalem', '1 PM', '13:00'],
]) {
  const local = now.to_timezone(GLib.TimeZone.new_identifier(zone));
  test(
    conditions(local, city, weather, { twelve: true }).outlook[0].label === label &&
      conditions(local, city, weather).outlook[0].label === label24,
    'Local forecast clock in ' + zone,
  );
}
test(
  expectedHours.length === 5 && expectedHours[0].label === '13:00',
  'Five future hours in the active zone',
);
test(
  conditions(now, city, weather, { twelve: true, imperial: true }).outlook[0].degrees === '68°',
  'Forecast units',
);
test(conditions(now, city, outlook).outlook.length === 0, 'Old cache can still predict rain');
test(
  conditions(now, city, {
    ...weather,
    forecast: [
      [now.to_unix() + 60, -1, 10],
      [now.to_unix() + 60, 85, -110],
    ],
  }).outlook.length === 0,
  'Reject bad hourly values',
);
const period = daylight(now, base);
test(
  period.progress > 0 &&
    period.progress < 1 &&
    period.start.to_unix() <= now.to_unix() &&
    period.minutes === 262 &&
    !period.night,
  'Progress within real daylight',
);
test(
  daylight(now.add_hours(12), solar(now.add_hours(12), city)).night,
  'Night interval across midnight',
);
for (const lon of [-179, 179]) {
  const date = GLib.DateTime.new_utc(2026, 3, 20, 23, 58, 0);
  const marker = daylight(date, solar(date, { lat: -12, lon }));
  test(
    marker.start.to_unix() <= date.to_unix() && marker.end.to_unix() > date.to_unix(),
    'Date line arc ' + lon,
  );
}
test(daylight(now, solar(now, { lat: 90, lon: 0 })) === null, 'No fake polar arc');
test(
  validZone('UTC') &&
    validZone('America/Argentina/Buenos_Aires') &&
    !validZone('No/Place') &&
    !validZone('../../etc/passwd') &&
    !validZone('Europe/London\x00'),
  'Safe IANA zones',
);
const tokyo = worldTime(now, 'Asia/Tokyo');
test(
  tokyo.other.get_hour() === 19 && tokyo.delta === '+7h' && tokyo.name === 'Tokyo',
  'World clock',
);
test(worldTime(now, 'Asia/Kathmandu').delta === '+3h 45m', 'Quarter-hour zone');
test(
  worldTime(
    GLib.DateTime.new_utc(2026, 6, 14, 0, 15, 0),
    'America/New_York',
  ).other.get_day_of_month() === 13,
  'Yesterday in New York',
);
test(
  worldTime(GLib.DateTime.new_utc(2026, 3, 8, 6, 59, 0), 'America/New_York').delta === '−5h' &&
    worldTime(GLib.DateTime.new_utc(2026, 3, 8, 7, 1, 0), 'America/New_York').delta === '−4h',
  'Daylight saving jump',
);
const sampleZones = zoneCities(
  'US\t+340308-1181434\tAmerica/Los_Angeles\nNZ\t-3652+17446\tPacific/Auckland\nGB\t+9999+00000\tInvalid',
);
test(
  sampleZones.size === 2 &&
    sampleZones.get('America/Los_Angeles').lon === -118.243 &&
    sampleZones.get('Pacific/Auckland').lat === -36.867,
  'ISO 6709 coordinates',
);
test(zoneTable().get('Europe/London')?.name === 'London', 'Local time zone database');
const zoneOptions = { ...options, travel: 'timezone' };
test(
  selection(zoneOptions, null, 'Asia/Tokyo').city.name === 'Tokyo' &&
    selection(zoneOptions, null, 'Etc/UTC').city === city,
  'Follow the time zone with saved city fallback',
);
const fix = { name: 'San Jose', lat: 37.3, lon: -121.9, zone: 'America/Los_Angeles' };
test(
  isFix(fix) && !isFix({ ...fix, zone: 'No/Place' }) && !isFix({ ...fix, lat: -100 }),
  'Travel validation',
);
test(
  selection({ ...options, travel: 'network' }, fix, 'Asia/Tokyo').zone === fix.zone &&
    selection(options, fix, 'Asia/Tokyo').city === city,
  'Network time and manual override',
);
const nic = (name, rx, tx) => name + ': ' + rx + ' 0 0 0 0 0 0 0 ' + tx + ' 0 0 0 0 0 0 0';
const links = [nic('lo', 700, 8), nic('wlan0', 900, 88), nic('tun0', 910, 91)].join('\n');
test(
  counters(links, (n) => n === 'wlan0').size === 1 && !counters(links, () => false).has('lo'),
  'No VPN double count on a physical link',
);
const traffic = new Traffic();
test(traffic.sample(nic('eth0', 100, 40), 10).down === undefined, 'No invented network speed');
const next = traffic.sample(nic('eth0', 500, 240), 12);
test(
  next.down === 200 && next.up === 100 && next.history.length === 1,
  'Rates use actual elapsed time',
);
test(!traffic.sample(nic('eth0', 0, 10), 14).history.length, 'Counter reset');
test(
  !traffic.sample(nic('eth0', 4200, 1000), 100).history.length,
  'Resume does not create a spike',
);
for (let t = 101; t < 140; t++) traffic.sample(nic('eth0', t * 1000, t * 80), t);
test(traffic.history.length === 30, 'Bounded history');
test(rate(2350000) === '2.4 MB/s' && rate(0) === '0 B/s' && rate(null) === '—', 'Network units');
const device = {
  IsPresent: true,
  Type: 2,
  State: 2,
  Percentage: 61,
  TimeToFull: 1500,
  TimeToEmpty: 7450,
  Energy: 24,
  EnergyRate: 11.6,
};
const draw = batteryReading(device);
test(
  draw.seconds === 7450 && draw.watts === 11.6 && draw.energy === 24,
  'Battery discharge estimate',
);
const filling = batteryReading({ ...device, State: 1 });
test(filling.charging && filling.seconds === 1500, 'Use charging estimate');
const full = batteryReading({ ...device, State: 4 });
test(
  full.watts === null && full.seconds === null && full.label === 'Full',
  'No stale power data at full charge',
);
const unknown = batteryReading({ ...device, TimeToEmpty: 0, EnergyRate: -1 });
let series = null;
for (let i = 0; i < 35; i++) series = powerSeries(series, { ...draw, watts: 7 + i / 10 }, i * 30);
test(series.history.length === 30 && series.history[0] === 7.5, 'Bounded power trend');
test(powerSeries(series, filling, 1050).history.length === 1, 'Reset graph when charging begins');
test(powerSeries(series, draw, 1100).history.length === 1, 'No invented samples when covered');
test(
  powerSeries(series, unknown, 1050).history.length === 0 &&
    powerSeries(series, null, 1050) === null,
  'Discard unavailable power data',
);
test(unknown.watts === null && unknown.seconds === null, 'No invented battery estimate');
test(
  !batteryReading(null) &&
    !batteryReading({ ...device, IsPresent: false }) &&
    !batteryReading({ ...device, Type: 3 }) &&
    !batteryReading({ ...device, Percentage: Infinity }),
  'Fallback without a valid laptop battery',
);

for (const [width, height] of [
  [1280, 720],
  [1920, 1080],
  [3840, 2160],
  [2560, 1080],
  [1024, 768],
  [1080, 1920],
  [800, 800],
  [2560, 1600],
  [5120, 1440],
  [1280, 1024],
  [720, 1440],
]) {
  for (const layout of ['full', 'clock', 'art'])
    for (const depth of [true, false])
      for (const mirror of [false, true]) {
        const config = { ...defaults, layout, mirror, depth };
        const box = composition(width, height, config);
        const parts = panels(box, config);
        test((parts.length === 0) === (layout === 'art'), 'No HUD in landscape mode');
        test(
          parts.some((p) => p.part === 'extra') === (layout === 'full'),
          'Dashboard only widget',
        );
        const footer = [];
        for (const { part, x, y, w, h, scale } of parts) {
          const rect = { x, y, width: w * scale, height: h * scale };
          test(
            x >= 0 && x + rect.width <= width && y >= 0 && y + rect.height <= height,
            'Unclipped ' + part + ' ' + width + 'x' + height,
          );
          if (box.depth && ['extra', 'github', 'meters'].includes(part)) {
            test(
              footer.every((other) => !intersect(other, rect)),
              'Separate widgets on ' + width + 'x' + height,
            );
            footer.push(rect);
          }
        }
      }
}
const quiet = { ...options, widget: 'off', meters: false, github: false };
test(
  !composition(1920, 1080, quiet).footer &&
    panels(composition(1920, 1080, quiet), quiet).length === 3,
  'No empty footer',
);
const posesAt = (t) => {
  const poses = [];
  flight(t, (_, pose, x, y) => poses.push([pose, x, y]));
  return poses;
};
for (let frame = 0; frame < 240; frame++) {
  const poses = posesAt((frame * Math.PI) / 120);
  test(
    poses.length === 6 &&
      poses.every(
        ([pose, x, y]) =>
          pose >= 0 &&
          pose < wings.count &&
          x >= 1980 &&
          x + wings.width <= 2920 &&
          y >= 422 &&
          y + wings.height <= 802,
      ),
    'Flock stays within bounds',
  );
}
test(
  posesAt(0).every(
    ([i, x, y], j) =>
      i === posesAt(2 * Math.PI)[j][0] &&
      Math.abs(x - posesAt(2 * Math.PI)[j][1]) < 0.00001 &&
      Math.abs(y - posesAt(2 * Math.PI)[j][2]) < 0.00001,
  ),
  'Flight loop',
);
for (const snow of [true, false])
  for (const drift of [-1, 0, 1]) {
    const sheets = rainSheets({ snow, rain: !snow, wind: 100, drift });
    test(
      sheets.length === 2 && sheets[0].cycles !== sheets[1].cycles,
      'Independent precipitation planes',
    );
    for (const sheet of sheets) {
      for (let i = 0; i <= 240; i++) {
        const [x, y] = sheetPosition(sheet, (i * Math.PI) / 60);
        if (!(x <= 0 && x + sheet.width >= 1860 && y <= 0 && y + 3360 >= 1680))
          throw Error('Precipitation edge exposed');
      }
      test(true, 'Both weather layers cover an entire cycle');
    }
  }

const screen = { x: -1920, y: 30, width: 1920, height: 1050 };
const left = { ...screen, width: 960 };
const right = { ...left, x: -960 };
test(exposed(screen, []), 'Unobstructed');
test(!exposed(screen, [screen]), 'Maximized');
test(!exposed(screen, [left, right]), 'Two tiled windows');
test(exposed(screen, [left, { ...right, x: -959 }]), 'One pixel remains');
test(exposed(screen, [left, left]), 'Overlap');
test(!exposed(null, [left]), 'Locked or fullscreen');
test(!intersect(left, right), 'Adjacent screens');
test(
  !exposed(screen, [left, { ...right, height: 60 }, { ...right, y: 90 }]),
  'Three tiled windows',
);

const night = { ...base, night: 1, clouds: 0 };
test(cadence(defaults, base, {}, false, false) === 100, 'Default animation');
test(
  cadence(defaults, base, { unplugged: true, level: 75 }, false, false) === 200,
  'Battery animation',
);
test(cadence(defaults, base, { unplugged: true, level: 20 }, false, false) === 0, 'Low battery');
test(cadence(defaults, base, {}, true, false) === 0, 'Power saver');
test(cadence(defaults, night, {}, false, false) === 500, 'Twinkling');
test(
  cadence({ ...defaults, contours: false }, { ...night, clouds: 1 }, {}, false, false) === 0,
  'No visible movement',
);
test(cadence({ ...defaults, mode: 'still' }, base, {}, false, false) === 0, 'Still');
test(cadence({ ...defaults, mode: 'smooth' }, base, {}, false, false) === 50, 'Smooth');
test(cadence({ ...defaults, mode: 'smooth' }, base, {}, false, true) === 0, 'Reduced motion');
test(
  savesWhenIdle(defaults, { unplugged: true }) &&
    !savesWhenIdle(defaults, {}) &&
    !savesWhenIdle({ ...defaults, mode: 'smooth' }, { unplugged: true }) &&
    savesWhenIdle({ ...defaults, mode: 'eco' }, {}),
  'Idle power modes',
);
const monitors = {
  watches: new Map(),
  seconds: 0,
  add_idle_watch(ms, cb) {
    this.ms = ms;
    this.watches.set(1, cb);
    return 1;
  },
  add_user_active_watch(cb) {
    this.watches.set(2, cb);
    return 2;
  },
  get_idletime() {
    return this.seconds * 1000;
  },
  remove_watch(id) {
    this.watches.delete(id);
  },
};
let transitions = 0;
const idle = new IdlePause(monitors, () => transitions++);
idle.update(true);
idle.update(true);
test(monitors.watches.size === 1 && monitors.ms === 120000 && !idle.idle, 'One idle watch');
monitors.watches.get(1)();
test(idle.idle && monitors.watches.size === 2 && transitions === 1, 'Wait for activity');
const active = monitors.watches.get(2);
monitors.remove_watch(2);
active();
test(!idle.idle && monitors.watches.size === 1 && transitions === 2, 'Resume on activity');
idle.update(false);
monitors.seconds = 130;
idle.update(true);
test(idle.idle && transitions === 3, 'Already idle on battery');
idle.stop();
test(!idle.idle && !monitors.watches.size, 'Clean up idle and wake watches');
const meter = new Meters();
const values = meter.sample();
test(values[0].value === null && values[2].name === 'Uptime', 'No battery fallback');
meter.battery = { level: 12, charging: false };
test(meter.sample()[2].low, 'Low power reading');

if (GLib.getenv('GSETTINGS_BACKEND') === 'memory' && GLib.getenv('GSETTINGS_SCHEMA_DIR')) {
  const prefs = new Gio.Settings({ schema_id: 'org.gnome.shell.extensions.summit' });
  const desktop = new Gio.Settings({ schema_id: 'org.gnome.desktop.interface' });
  prefs.set_value('city', cityValue({ name: 'Kyoto', lat: 35, lon: 135 }));
  desktop.set_string('clock-format', '12h');
  const selected = optionsFrom(prefs, desktop, 'summit@local');
  test(
    selected.city.name === 'Kyoto' && selected.twelve && selected.mode === 'auto',
    'Preferences values',
  );
  prefs.set_string('github-user', '-invalid');
  test(!optionsFrom(prefs, desktop, 'summit@local').github, 'Invalid account disables feed');
}
print(count + ' checks passed for lighting, weather, layout, caching, coverage and power.');
