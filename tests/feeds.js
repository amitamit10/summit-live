import GLib from 'gi://GLib';
import { Feeds, isWeather, isCalendar } from '../summit@local/feeds.js';
import { read, defaults } from '../summit@local/scene.js';
import { conditions } from '../summit@local/solar.js';

if (!ARGV.includes('--network'))
  throw Error('Pass --network to contact Open-Meteo and the public GitHub endpoints.');
const base = GLib.get_current_dir() + '/summit@local';
const options = { ...defaults, city: JSON.parse(read(base + '/city.json')) };
let count = 0;
const feeds = new Feeds(base, options, (kind) => {
  print('Refreshed', kind);
  count++;
});
if (feeds.resources.some((r) => r.due))
  throw Error('Use a fresh temporary XDG_CACHE_HOME for this test.');
function delay(ms) {
  return new Promise((done) =>
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
      done();
      return GLib.SOURCE_REMOVE;
    }),
  );
}
feeds.paused = true;
feeds.update();
if (feeds.request) throw Error('Hidden wallpaper started request');
feeds.paused = false;
feeds.update();
for (let i = 0; i < 450 && count < 2; i++) await delay(100);
feeds.stop();
if (count !== 2) throw Error('Expected a successful refresh of both sources');
await delay(250);
const replay = new Feeds(base, options, () => {
  throw Error('Fresh cache should never refetch');
});
replay.update();
if (
  replay.request ||
  !isWeather(replay.weather) ||
  !isCalendar(replay.github) ||
  replay.resources.some((r) => !r.due)
)
  throw Error('Expected cache hit');
const state = conditions(GLib.DateTime.new_now_local(), replay.city, replay.weather, options);
const current = conditions(GLib.DateTime.new_now_local(), replay.city, replay.weather, {
  ...options,
  widget: 'conditions',
});
if (!current.local?.humidity.endsWith('%') || !current.local.feel.endsWith('°C'))
  throw Error('Expected current humidity, apparent temperature and UV index or gusts');
if (state.outlook.length !== 5 || state.outlook.some((point) => !point.degrees.endsWith('°')))
  throw Error('Expected a live five-hour forecast with temperatures');
const other = new Feeds(
  base,
  {
    ...options,
    githubUser: 'tester',
    city: { name: 'New city', lat: 0, lon: 0 },
    offline: true,
  },
  () => {},
);
other.update();
if (other.request || other.github || other.weather)
  throw Error('Cache leaked between locations or users');
replay.stop();
other.stop();
print('Fresh caches, expiry and isolation passed.');
