// Move between cities in a private fixture. No location provider is contacted.
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import { Feeds, forgetTravel, travelFile } from '../summit@local/feeds.js';
import { defaults } from '../summit@local/scene.js';
import { Telemetry, read } from '../summit@local/telemetry.js';
import { example } from '../summit@local/render.js';

const root = GLib.getenv('SUMMIT_TEST_ROOT');
if (
  !root ||
  GLib.get_user_runtime_dir() !== root + '/run' ||
  GLib.get_user_cache_dir() !== root + '/cache'
)
  throw Error('Use tests/ui.sh in an isolated home.');
const path = root + '/travel';
GLib.mkdir_with_parents(path, 0o700);
const city = { name: 'Kyoto', lat: 35, lon: 135.77 };
const west = { name: 'Los Angeles', lat: 34.1, lon: -118.2, zone: 'America/Los_Angeles' };
const east = { name: 'Tokyo', lat: 35.7, lon: 139.7, zone: 'Asia/Tokyo' };
const options = { ...defaults, github: false, city, travel: 'network' };
const calls = [];
const onUpdate = (kind) => calls.push(kind);
const store = (fix) => GLib.file_set_contents(path + '/next', JSON.stringify(fix));
GLib.file_set_contents(
  path + '/weather.py',
  `import sys, json, time
from pathlib import Path
base=Path(__file__).parent
if sys.argv[1]=='--locate':
    fix=json.loads((base/'next').read_text())
    print(json.dumps(fix))
elif sys.argv[1]=='--weather':
    assert len(sys.argv)==2, "Private data in process list"
    city=json.load(sys.stdin)
    print(json.dumps(dict(time=int(time.time()),temperature_2m=18,weather_code=0,
        wind_direction_10m=250,wind_speed_10m=12,cloud_cover=1,city=city)))
else:
    raise ValueError("Bad arguments")
`,
);
function check(ok, message) {
  if (!ok) throw Error(message);
}
async function until(predicate, description) {
  for (let i = 0; i < 140; i++) {
    if (predicate()) return;
    await new Promise((done) =>
      GLib.timeout_add(GLib.PRIORITY_DEFAULT, 25, () => {
        done();
        return GLib.SOURCE_REMOVE;
      }),
    );
  }
  throw Error('Timeout waiting for ' + description);
}
const dormant = new Feeds(path, { ...options, offline: true }, onUpdate);
dormant.relocate(true);
dormant.update();
check(!dormant.request && dormant.city === city, 'No automatic network in offline mode');
dormant.stop();
const manual = new Feeds(path, { ...options, travel: 'manual' }, onUpdate);
check(
  !manual.locator && !manual.resources.some((r) => r.kind === 'location'),
  'No lookup by default',
);
manual.stop();
store(west);
const live = new Feeds(path, options, onUpdate);
live.networkChanged(false);
live.update();
check(!live.request && !live.locator.tried, 'No helper started without a network route');
live.networkChanged(true);
live.update();
check(!!live.request && live.active === live.locator, 'Connection starts a lookup');
live.networkChanged(false);
check(!live.request && !live.active, 'Disconnect drops the old lookup');
live.locator.tried -= 100;
live.networkChanged(true);
live.paused = true;
live.relocate();
live.update();
check(!live.request, 'No automatic network when covered');
live.paused = false;
live.update();
live.networkChanged(true);
const followUp = live.locator.due;
await until(
  () => calls.length === 2 && read(travelFile('weather')).length > 0,
  'fresh place and weather',
);
check(
  calls.join(',') === 'location,weather' && live.weather.city.name === west.name,
  'Resolve before weather',
);
check(
  live.locator.due === followUp && followUp <= live.locator.tried + 91,
  'An overlapping network change is still scheduled after success',
);
check(
  live.city.name === west.name && live.localTime(example(1).now).get_hour() === 2,
  'Clock moved west',
);
check(options.city === city && live.place.source === 'network', 'Saved place preserved');
for (const kind of ['location', 'weather']) {
  const file = travelFile(kind);
  const mode = Gio.File.new_for_path(file)
    .query_info('unix::mode', Gio.FileQueryInfoFlags.NONE, null)
    .get_attribute_uint32('unix::mode');
  check((mode & 0o077) === 0 && file.startsWith(root + '/run/'), 'Private session-only file');
}
const replay = new Feeds(path, { ...options, offline: true }, onUpdate);
replay.update();
check(!replay.request && replay.weather?.city.name === west.name, 'Offline session replay');
replay.stop();
const before = (live.locator.due = live.locator.fetched + live.locator.ttl);
live.relocate();
check(
  live.locator.due < before && live.locator.due >= live.locator.tried + 89,
  'Reconnect coalesced',
);
live.locator.tried -= 100;
store(east);
live.relocate();
live.update();
await until(
  () => calls.length === 4 && read(travelFile('weather')).includes(east.name),
  'move east',
);
check(
  live.localTime(example(1).now).get_hour() === 19 && live.city.name === east.name,
  'Clock moved east',
);
check(
  live.weather.city.name === east.name && !read(travelFile('location')).includes(west.name),
  'No old weather or location trail',
);
check(live.resources.filter((r) => r.kind === 'weather').length === 1, 'One weather resource');
store({ ...east, zone: 'No/Such_Zone', name: 'Bad fix' });
live.locator.tried -= 100;
live.relocate(true);
live.update();
await until(() => !live.request, 'invalid location');
check(
  live.locator.attempt === 1 && live.city.name === east.name && calls.length === 4,
  'Bad fix keeps recent known city',
);
live.locator.fetched -= 86401;
check(
  live.syncCity() && live.city === city && !live.weather,
  'Expired fix uses saved city without old weather',
);
live.stop();
const timezone = new Feeds(path, { ...options, travel: 'timezone', offline: true }, onUpdate);
timezone.syncCity('Europe/London');
check(timezone.city.name === 'London' && !timezone.locator, 'Automatic offline city');
timezone.syncCity('Asia/Tokyo');
check(
  timezone.city.name === 'Tokyo' && timezone.resources.length === 1,
  'Desktop time zone change',
);
timezone.syncCity('Etc/UTC');
check(timezone.city === city && !timezone.request, 'Unsupported zone falls back to saved city');
timezone.stop();
forgetTravel();
check(
  !read(travelFile('location')) && !read(travelFile('weather')),
  'Manual override clears automatic cache',
);
const telemetry = new Telemetry();
let samples = 0;
const report = () => samples++;
telemetry.sample('sun', 0, report);
check(!samples && !telemetry.traffic && !telemetry.pending, 'Hidden optional sensors stay idle');
telemetry.sample('network', 0, report);
telemetry.sample('network', 1, report);
check(samples === 1, 'Two-second traffic cadence');
telemetry.sample('hardware', 2, report);
await until(() => samples === 2, 'hardware values');
const hw = telemetry.data.hardware;
check(Number.isFinite(hw.load) && hw.free > 0 && hw.uptime > 0, 'Local hardware readings');
telemetry.sample('hardware', 31, report);
check(!telemetry.pending, 'Thirty-second hardware cadence');
telemetry.sample('hardware', 32, report);
telemetry.stop();
await new Promise((done) =>
  GLib.timeout_add(GLib.PRIORITY_DEFAULT, 150, () => {
    done();
    return GLib.SOURCE_REMOVE;
  }),
);
check(samples === 2 && !telemetry.pending, 'Cancelled hardware reads');
const energy = new Telemetry();
energy.sample('battery', 0, report);
await until(() => samples === 3, 'UPower or daylight fallback');
check(energy.data.battery === null || Number.isFinite(energy.data.battery.level), 'UPower result');
check(!energy.traffic && !energy.path, 'Battery dashboard avoids network and thermal sensors');
energy.sample('battery', 29, report);
check(!energy.pending, 'Thirty-second battery cadence');
energy.sample('battery', 30, report);
energy.stop();
await new Promise((done) =>
  GLib.timeout_add(GLib.PRIORITY_DEFAULT, 150, () => {
    done();
    return GLib.SOURCE_REMOVE;
  }),
);
check(samples === 3 && !energy.pending, 'Cancelled battery query');
print(
  'Simulated travel, time zones, private caches, offline recovery and on-demand hardware passed.',
);
