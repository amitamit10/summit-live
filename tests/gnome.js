// Loaded only in a disposable extension under tests/gnome.sh.
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

function delay(ms) {
  return new Promise((done) =>
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
      done();
      return GLib.SOURCE_REMOVE;
    }),
  );
}
function check(ok, message) {
  if (!ok) throw Error(message);
  console.log('Summit check passed', message);
}
async function waitFor(predicate, name) {
  for (let i = 0; i < 60; i++) {
    if (predicate()) {
      check(true, name);
      return;
    }
    await delay(100);
  }
  throw Error('Timeout waiting for ' + name);
}

async function exercise(ext) {
  await delay(100);
  const prefs = ext._settings;
  await delay(3500);
  Main.overview.hide();
  await waitFor(() => ext._motion && ext._visible.has('birds'), 'visible motion');
  const view = ext._views[0];
  check(ext._views.length === 1, 'primary monitor only');
  check(!ext._model.feeds.request, 'offline startup');
  const counts = {};
  for (const [name, { actor }] of view.parts) {
    counts[name] = 0;
    actor.connect('repaint', () => counts[name]++);
  }
  await delay(2600);
  check(counts.birds > 5 && counts.seconds >= 2, 'independent bird and seconds animation');
  check(
    counts.land <= 1 && counts.github === 0 && counts.contours === 0,
    'reused landscape, contours and calendar',
  );
  prefs.set_string('motion', 'still');
  await waitFor(() => !ext._motion && ext._clock, 'still keeps clock running');
  const before = counts.birds;
  await delay(600);
  check(counts.birds === before, 'still freezes birds');
  prefs.set_string('motion', 'smooth');
  await waitFor(() => ext._interval === 50, 'smooth motion');
  ext._desktop.set_boolean('enable-animations', false);
  await waitFor(() => !ext._motion, 'reduced motion');
  ext._desktop.set_boolean('enable-animations', true);
  prefs.set_string('motion', 'eco');
  await waitFor(() => ext._interval === 200, 'eco motion');
  const cover = Gio.Subprocess.new(
    ['/usr/bin/python3', GLib.getenv('SUMMIT_TEST_COVER')],
    Gio.SubprocessFlags.NONE,
  );
  try {
    await waitFor(
      () => !ext._motion && !ext._clock && !ext._visible.size,
      'covered suspends both timers',
    );
    const sampled = ext._sampled;
    await delay(2300);
    check(sampled === ext._sampled, 'no meter sampling when covered');
  } finally {
    cover.force_exit();
  }
  await waitFor(
    () => ext._motion && ext._clock && ext._visible.has('meters'),
    'resume after uncovering',
  );
  prefs.set_boolean('all-displays', true);
  await waitFor(() => ext._views.length === 2, 'multi-monitor display');
  prefs.set_boolean('mirror', true);
  prefs.set_string('layout', 'clock');
  await waitFor(
    () => ext._visible.has('face') && !ext._visible.has('github') && !ext._visible.has('meters'),
    'clock layout',
  );
  prefs.set_boolean('seconds', false);
  await waitFor(() => !ext._visible.has('seconds'), 'seconds off');
  prefs.set_string('layout', 'art');
  await waitFor(() => !ext._visible.has('face') && ext._visible.has('land'), 'landscape only');
  prefs.set_boolean('weather', false);
  check(ext._model.feeds.resources.length === 0, 'no unused network feeds');
  prefs.set_string('layout', 'full');
  prefs.set_boolean('github', false);
  await waitFor(
    () => ext._visible.has('meters') && !ext._visible.has('github'),
    'private dashboard',
  );
  await delay(400);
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
