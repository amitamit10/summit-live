// Loaded only in a disposable extension under tests/gnome.sh.
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import Clutter from 'gi://Clutter';
import St from 'gi://St';
import * as Background from 'resource:///org/gnome/shell/ui/background.js';
import { travelFile } from './feeds.js';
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
  // GNOME may enter Activities before it enables user extensions. Check the
  // first overview, before the fixture dismisses it at 3.2 seconds.
  await delay(1500);
  if (Main.overview.visible) {
    const primary = Main.layoutManager.primaryIndex;
    check(
      ext._mirrors.shows(primary) && ext._visible.has('face') && !ext._model.feeds.paused,
      'first overview after login has a live clock and visible feeds',
    );
  }
  await delay(2000);
  Main.overview.hide();
  await waitFor(() => ext._motion && ext._visible.has('birds'), 'visible motion');
  Main.overview.show();
  await waitFor(() => ext._mirrors.active && ext._visible.has('face'), 'live copies in overview');
  const primaryCopies = ext._mirrors.clones.size;
  prefs.set_boolean('all-displays', true);
  await waitFor(
    () => ext._views.length === 2 && ext._views.every((v) => ext._mirrors.shows(v.monitor.index)),
    'existing overview receives the second monitor',
  );
  prefs.set_boolean('all-displays', false);
  await waitFor(
    () => ext._views.length === 1 && ext._mirrors.clones.size === primaryCopies,
    'unused overview copies removed',
  );
  // GNOME hides the workspace previews when search results take their place.
  const workspaces = Main.overview._overview.controls._workspacesDisplay;
  await waitFor(() => !ext._views[0].root.mapped, 'overview covers the desktop');
  workspaces.setPrimaryWorkspaceVisible(false);
  await waitFor(
    () => !ext._motion && !ext._clock && ext._model.feeds.paused,
    'hidden workspace previews stop both timers and pause downloads',
  );
  workspaces.setPrimaryWorkspaceVisible(true);
  await waitFor(
    () => ext._motion && ext._visible.has('face') && !ext._model.feeds.paused,
    'returning workspace previews resume motion and data',
  );
  Main.overview.hide();
  await waitFor(() => !ext._mirrors.active && ext._visible.has('birds'), 'copies removed');
  // Use GNOME 46's unlock-dialog container shape on the disposable display.
  // This test never locks or changes the user's session.
  const shield = new St.Widget({ style_class: 'screen-shield-background' });
  const manager = new Background.BackgroundManager({
    container: shield,
    monitorIndex: ext._views[0].monitor.index,
    controlPosition: false,
  });
  try {
    check(!ext._mirrors.active && shield.get_n_children() === 1, 'no dashboard on screen shield');
  } finally {
    manager.destroy();
    shield.destroy();
  }
  check(!ext._clock && ext._motion, 'one shared animation and dashboard timer');
  const view = ext._views[0];
  check(ext._views.length === 1, 'primary monitor only');
  check(!ext._model.feeds.request, 'offline startup');
  const counts = {};
  for (const [name, part] of view.parts) {
    counts[name] = 0;
    const original = part.draw;
    part.draw = () => {
      counts[name]++;
      original();
    };
  }
  const birds = view.parts.get('birds').actor;
  const first = birds.get_first_child();
  const x = first.translation_x;
  check(birds.get_n_children() === 6 && first.content !== null, 'six cached birds');
  check(ext._visible.has('extra') && ext._model.options.depth, 'layered clock and daylight widget');
  await delay(2600);
  check(counts.birds > 5 && counts.seconds >= 2, 'independent bird and seconds animation');
  check(
    counts.land <= 1 && counts.github === 0 && counts.contours === 0,
    'reused landscape, contours and calendar',
  );
  check(Math.abs(first.translation_x - x) > 0.5, 'moving bird contents');
  const forceSky = async (scene, flag) => {
    globalThis.summitFixture = scene;
    ext._dirty = true;
    ext._sync();
    await waitFor(() => ext._visible.has(flag), scene + ' changes visible layers');
  };
  await forceSky('rain', 'weatherFX');
  const rain = view.parts.get('weatherFX').actor;
  check(rain.get_n_children() === 2, 'retained rain layers');
  let paints = 0;
  for (const child of rain.get_children()) child.connect('repaint', () => paints++);
  await delay(450);
  const start = rain.get_first_child().translation_y;
  const initial = paints;
  await delay(650);
  check(
    start !== rain.get_first_child().translation_y && paints === initial,
    'rain moves without rasterizing',
  );
  await forceSky('snow', 'weatherFX');
  check(ext._model.state.snow && rain.get_n_children() === 2, 'snow replaces rain');
  await forceSky('storm', 'weatherFX');
  check(!ext._visible.has('birds'), 'storm hides flock');
  await forceSky('night', 'stars');
  check(ext._interval === 500 && !rain.get_n_children(), 'night releases precipitation');
  await forceSky('day', 'birds');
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
  prefs.set_boolean('pause-idle', false);
  prefs.set_string('motion', 'eco');
  await waitFor(() => ext._interval === 200, 'eco motion');
  // This seat belongs to the private headless test compositor.
  const pointer = Clutter.get_default_backend()
    .get_default_seat()
    .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
  const move = () => pointer.notify_relative_motion(GLib.get_monotonic_time(), 8, 4);
  move();
  await waitFor(() => ext._idle.monitor.get_idletime() < 800, 'test seat received motion');
  prefs.set_boolean('pause-idle', true);
  await waitFor(
    () => ext._idle.idle && !ext._motion && ext._clock,
    'idle suspends animation while the clock runs',
  );
  move();
  await waitFor(() => !ext._idle.idle && ext._motion && !ext._clock, 'input resumes Eco animation');
  prefs.set_boolean('pause-idle', false);
  await waitFor(() => !ext._idle.idleWatch && !ext._idle.wakeWatch, 'idle watches removed');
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
    () => ext._motion && !ext._clock && ext._visible.has('meters'),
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
  prefs.set_string('widget', 'network');
  await waitFor(
    () => ext._model.extra.network?.history.length,
    'network history receives live samples',
  );
  prefs.set_string('widget', 'hardware');
  await waitFor(() => ext._model.extra.hardware?.free > 0, 'hardware visible on demand');
  prefs.set_string('widget', 'conditions');
  await waitFor(
    () =>
      ext._model.state.local?.humidity === '54%' &&
      ext._model.state.local.uv === 3.2 &&
      !ext._telemetry.pending &&
      !ext._telemetry.traffic,
    'local weather widget without sensor polling',
  );
  prefs.set_string('widget', 'battery');
  await waitFor(
    () => 'battery' in ext._model.extra && !ext._telemetry.pending,
    'UPower reading or daylight fallback',
  );
  prefs.set_string('widget', 'world');
  prefs.set_string('home-zone', 'Europe/London');
  await waitFor(
    () =>
      ext._model.options.homeZone === 'Europe/London' &&
      !ext._telemetry.pending &&
      !ext._telemetry.traffic,
    'second time zone and idle sensors',
  );
  prefs.set_string('widget', 'off');
  await waitFor(() => !ext._visible.has('extra'), 'center widget off');
  prefs.set_boolean('depth', false);
  await waitFor(
    () => !ext._model.options.depth && ext._views.length === 2,
    'compact mode across displays',
  );
  prefs.set_string('location-mode', 'timezone');
  check(
    !ext._model.feeds.locator && !ext._model.feeds.request,
    'local time zone city without network',
  );
  prefs.set_string('location-mode', 'network');
  check(!ext._model.feeds.request, 'offline blocks IP lookup');
  prefs.set_boolean('weather', true);
  prefs.set_boolean('offline', false);
  await waitFor(
    () =>
      ext._model.feeds.weather?.city.name === 'Tokyo' &&
      ext._model.now.get_timezone().get_identifier() === 'Asia/Tokyo',
    'simulated city, weather and time zone switch',
  );
  check(prefs.get_value('city').deepUnpack()[0] === 'Kyoto', 'manual city stays intact');
  const feeds = ext._model.feeds;
  const destination = GLib.get_home_dir() + '/destination';
  const arrived = (name, zone) =>
    feeds.city.name === name &&
    feeds.weather?.city.name === name &&
    ext._model.now.get_timezone().get_identifier() === zone;
  GLib.file_set_contents(destination, 'Los Angeles');
  feeds.locator.tried -= 100;
  ext._network.emit('network-changed', false);
  feeds.relocate(true);
  ext._sync();
  check(!feeds.connected && !feeds.request, 'no requests while disconnected');
  ext._network.emit('network-changed', true);
  await waitFor(
    () => arrived('Los Angeles', 'America/Los_Angeles'),
    'simulated network change moves local time and weather west',
  );
  GLib.file_set_contents(destination, 'London');
  feeds.locator.tried -= 100;
  ext._suspendOffset -= 90;
  ext._sync();
  await waitFor(
    () => arrived('London', 'Europe/London'),
    'simulated wake refreshes the travel city',
  );
  GLib.file_set_contents(destination, 'Tokyo');
  feeds.locator.tried -= 12;
  prefs.set_uint('locate-revision', prefs.get_uint('locate-revision') + 1);
  await waitFor(
    () => arrived('Tokyo', 'Asia/Tokyo'),
    'manual refresh follows the new network city',
  );
  prefs.set_boolean('offline', true);
  prefs.set_string('location-mode', 'manual');
  await waitFor(
    () =>
      ext._model.feeds.city.name === 'Kyoto' &&
      !GLib.file_test(travelFile('location'), GLib.FileTest.EXISTS),
    'saved city restored, session fix removed',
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
