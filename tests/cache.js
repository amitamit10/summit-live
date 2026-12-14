// Drive the asynchronous provider lifecycle without contacting any server.
import GLib from 'gi://GLib';
import { Feeds } from '../summit@local/feeds.js';
import { defaults, read } from '../summit@local/scene.js';
import { example } from '../summit@local/render.js';

const dir = GLib.getenv('SUMMIT_TEST_ROOT');
if (!dir || GLib.get_user_cache_dir() !== dir + '/cache')
  throw Error('Use tests/ui.sh in an isolated home.');
const path = dir + '/helpers';
GLib.mkdir_with_parents(path, 0o700);
const { city, weather } = example(1);
const options = { ...defaults, city, githubUser: 'fixture-user' };
const stats = JSON.parse(read('summit@local/stats.json'));
const expected = { ...weather, time: Math.floor(Date.now() / 1000) };
let hits = [];
const record = (kind) => hits.push(kind);
const newFeeds = () => new Feeds(path, options, record);
function assert(test, name) {
  if (!test) throw Error(name);
}
function delay(ms) {
  return new Promise((done) =>
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
      done();
      return GLib.SOURCE_REMOVE;
    }),
  );
}
async function until(condition, description) {
  for (let i = 0; i < 100; i++) {
    if (condition()) return;
    await delay(20);
  }
  throw Error('Timed out waiting for ' + description);
}

const initial = newFeeds();
const [forecast, calendar] = initial.resources;
assert(!initial.weather && !initial.github, 'no accidental fallback to another account');
GLib.file_set_contents(
  path + '/weather.py',
  'print(' + JSON.stringify(JSON.stringify(expected)) + ')',
);
GLib.file_set_contents(
  path + '/refresh.py',
  'print(' + JSON.stringify(JSON.stringify(stats)) + ')',
);
initial.update();
const active = initial.request;
initial.update();
assert(active && initial.request === active, 'single in-flight helper');
await until(() => hits.length === 2 && read(calendar.file).length > 0, 'successful writes');
assert(hits.join(',') === 'weather,github', 'serial requests');
for (const { file } of initial.resources) {
  const [ok, info] = GLib.file_get_contents(file);
  assert(ok && info.length, 'cache persisted');
}
const date = Date.now() / 1000;
assert(forecast.due > date + 1195 && forecast.due <= date + 1200, 'weather expiry');
assert(calendar.due > date + 21595 && calendar.due <= date + 21600, 'GitHub expiry');
initial.stop();
const restored = newFeeds();
restored.update();
assert(!restored.request && restored.github.total === stats.total, 'fresh values reused');
restored.stop();

// Fail one expired source. Its sibling must stay current and a malformed
// response must never overwrite the last successful cache.
const stale = JSON.stringify({ data: expected, fetched: date - 1500 });
GLib.file_set_contents(forecast.file, stale);
GLib.file_set_contents(path + '/weather.py', 'print("{}")');
const retry = newFeeds();
retry.update();
await until(() => !retry.request, 'invalid response');
assert(
  hits.length === 2 && retry.weather.time === expected.time && read(forecast.file) === stale,
  'bad response ignored',
);
assert(retry.resources[0].attempt === 1 && retry.resources[0].due >= date + 298, 'first backoff');
retry.update();
assert(!retry.request, 'rate limited after failure');
GLib.file_set_contents(path + '/weather.py', 'raise SystemExit(1)');
retry.resources[0].due = 0;
retry.update();
await until(() => !retry.request, 'helper failure');
assert(retry.resources[0].attempt === 2 && retry.resources[0].due >= date + 598, 'growing backoff');
assert(read(calendar.file).length > 0 && retry.resources[1].attempt === 0, 'independent calendar');
GLib.file_set_contents(path + '/weather.py', 'import time; time.sleep(10)');
retry.resources[0].due = 0;
retry.update();
assert(retry.request, 'in-flight request');
retry.stop();
await delay(100);
assert(!retry.request && hits.length === 2, 'cancel without notifications');
GLib.file_set_contents(forecast.file, '{');
assert(!newFeeds().weather, 'corrupt snapshot ignored');
for (const item of initial.resources) GLib.unlink(item.file);
print('Serialized requests, cache expiry, bad responses, backoff and cancellation passed.');
