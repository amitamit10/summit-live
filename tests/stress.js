// Loaded by tests/gnome.sh --stress only inside a disposable headless Shell.
import GLib from 'gi://GLib';
import { read } from './telemetry.js';

function delay(ms) {
  return new Promise((done) =>
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
      done();
      return GLib.SOURCE_REMOVE;
    }),
  );
}

function memory() {
  const raw = read('/proc/self/status');
  const mib = (key) => (Number(raw.match(new RegExp(key + ':\\s*(\\d+)'))[1]) / 1024).toFixed(1);
  return mib('VmRSS') + ' MiB resident, ' + mib('VmHWM') + ' MiB peak';
}

async function exercise(ext) {
  await delay(5000);
  const settings = ext._settings;
  for (let round = 0; round < 4; round++) {
    for (let pass = 0; pass < 4; pass++) {
      settings.set_boolean('mirror', pass % 2 === 0);
      settings.set_string('layout', ['clock', 'art', 'clock', 'full'][pass]);
      settings.set_string('motion', ['still', 'auto', 'eco', 'smooth'][pass]);
      settings.set_string('widget', ['world', 'hardware', 'network', 'auto'][pass]);
      await delay(400);
    }
    await delay(1000);
    if (
      ext._views.length !== 1 ||
      !ext._motion ||
      ext._clock ||
      ext._interval !== 50 ||
      !ext._visible.has('weatherFX')
    )
      throw Error('Expected one animated 4K display in rain');
    console.log('Summit stress layout batch', round + 1, memory());
  }
  const counts = { sheetPaints: 0 };
  const view = ext._views[0];
  const rain = view.parts.get('weatherFX').actor.get_children();
  if (rain.length !== 2) throw Error('Missing rain layers');
  for (const child of rain) child.connect('repaint', () => counts.sheetPaints++);
  for (const [name, part] of view.parts) {
    counts[name] = 0;
    const original = part.draw;
    part.draw = () => {
      counts[name]++;
      original();
    };
  }
  // Observe at least one minute boundary including the contents of the clock.
  for (let n = 1; n <= 7; n++) {
    await delay(10000);
    console.log('Summit stress at', n * 10, 'seconds', memory(), JSON.stringify(counts));
  }
  if (
    counts.birds < 600 ||
    counts.weatherFX < 600 ||
    counts.face < 1 ||
    counts.face > 3 ||
    counts.seconds < 55 ||
    counts.github !== 0 ||
    counts.land < 1 ||
    counts.land > 3 ||
    counts.contours > 1 ||
    counts.sheetPaints !== 0 ||
    rain[0] !== view.parts.get('weatherFX').actor.get_first_child()
  )
    throw Error('Unexpected activity during 4K stress test');
  console.log(
    'Summit check passed 4K Smooth rain, 16 configuration changes and stable precipitation textures',
  );
}

export function run(ext) {
  const file = GLib.get_home_dir() + '/suite';
  if (GLib.file_test(file, GLib.FileTest.EXISTS)) return;
  exercise(ext)
    .then(() => GLib.file_set_contents(file, 'passed'))
    .catch((e) => {
      console.error(e);
      GLib.file_set_contents(file, e.message);
    });
}
