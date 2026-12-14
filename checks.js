import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import { conditions, solar } from './summit@local/solar.js';
import { defaults, read, composition, strips } from './summit@local/scene.js';
import { example } from './summit@local/render.js';
import { validLogin, validCity, cityValue, optionsFrom } from './summit@local/config.js';
import { isCalendar, isWeather, Feeds } from './summit@local/feeds.js';
import { exposed, intersect } from './summit@local/visibility.js';
import { cadence, Meters } from './summit@local/power.js';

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

for (const [width, height] of [
  [1280, 720],
  [1920, 1080],
  [3840, 2160],
  [2560, 1080],
  [1024, 768],
  [1080, 1920],
  [800, 800],
  [2560, 1600],
]) {
  for (const layout of ['full', 'clock', 'art'])
    for (const mirror of [false, true]) {
      const config = { ...defaults, layout, mirror };
      const box = composition(width, height, config);
      const parts = strips(config);
      test((parts.length === 0) === (layout === 'art'), 'No HUD in landscape mode');
      for (const [part, x, y, w, h] of parts) {
        test(
          box.px + x * box.scale >= 0 &&
            box.px + (x + w) * box.scale <= width &&
            box.py + (y + h) * box.scale <= height,
          'Unclipped ' + part + ' ' + width + 'x' + height,
        );
      }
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
