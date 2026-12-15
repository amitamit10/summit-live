import Adw from 'gi://Adw?version=1';
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import GdkPixbuf from 'gi://GdkPixbuf';
import { Feeds } from '../summit@local/feeds.js';
import { defaults } from '../summit@local/scene.js';
import { example } from '../summit@local/render.js';
import { preferences } from '../summit@local/preferences.js';

if (
  GLib.getenv('GSETTINGS_BACKEND') !== 'memory' ||
  GLib.get_user_cache_dir() !== GLib.getenv('SUMMIT_TEST_ROOT') + '/cache'
)
  throw Error('Run tests/ui.sh with an isolated settings backend and temporary cache.');
Adw.init();
const path = GLib.get_current_dir() + '/summit@local';
const settings = new Gio.Settings({ schema_id: 'org.gnome.shell.extensions.summit' });
const win = new Adw.PreferencesWindow({ title: 'Summit Live' });
const { scene, dashboard, data, rows, login, city, canvas, picker, exportImage, place, locate } =
  preferences(win, settings, path);
win.present();
function delay(ms) {
  return new Promise((done) =>
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
      done();
      return GLib.SOURCE_REMOVE;
    }),
  );
}
function check(ok, name) {
  if (!ok) throw Error('Failed ' + name);
}
await delay(500);
check(canvas.get_width() > 400 && canvas.get_height() > 240, 'preview allocation');
if (ARGV.includes('--inspect')) {
  for (const p of [scene, dashboard, data]) {
    win.visible_page = p;
    await delay(1000);
  }
}
check(rows.github.subtitle.includes('bundled'), 'bundled snapshot label');
const scenario = example(1);
const feeds = new Feeds(path, { ...defaults, city: scenario.city }, null);
const forecast = feeds.resources.find((r) => r.kind === 'weather');
const now = Math.floor(Date.now() / 1000);
GLib.file_set_contents(
  forecast.file,
  JSON.stringify({ fetched: now, data: { ...scenario.weather, time: now } }),
);
for (let i = 0; i < 25 && !rows.weather.subtitle.includes('Last updated'); i++) await delay(80);
check(rows.weather.subtitle.includes('Last updated'), 'cache timestamp without network requests');
if (ARGV.includes('--export')) {
  picker.selected = 2;
  const file = Gio.File.new_for_path(
    GLib.build_filenamev([GLib.get_user_cache_dir(), 'summit-test.png']),
  );
  await exportImage(file);
  const pixels = GdkPixbuf.Pixbuf.new_from_file(file.get_path());
  check(pixels.get_width() === 3840 && pixels.get_height() === 2160, '4K PNG export');
  file.delete(null);
  picker.selected = 0;
}
check(rows.depth.active && rows.widget.selected === 0, 'layered default');
rows.depth.active = false;
check(!settings.get_boolean('depth'), 'compact mode');
rows.depth.active = true;
for (const [i, widget] of [
  'auto',
  'sun',
  'forecast',
  'network',
  'hardware',
  'world',
  'battery',
  'conditions',
  'off',
].entries()) {
  rows.widget.selected = i;
  check(settings.get_string('widget') === widget, 'widget ' + widget);
  check(rows['home-zone'].visible === (widget === 'world'), 'world zone picker');
  picker.selected = (i % 7) + 1;
  await delay(100);
}
picker.selected = 0;
rows.widget.selected = 5;
rows['home-zone'].selected = 0;
check(settings.get_string('home-zone') !== 'Asia/Jerusalem', 'change home time');
rows.widget.selected = 0;
rows.layout.selected = 2;
check(settings.get_string('layout') === 'art', 'layout');
rows.layout.selected = 0;
rows.motion.selected = 2;
check(settings.get_string('motion') === 'smooth', 'motion');
rows.mirror.active = true;
check(settings.get_boolean('mirror'), 'mirror');
rows['clock-format'].selected = 1;
check(settings.get_string('clock-format') === '12h', 'clock');
rows.github.active = false;
check(!login.sensitive, 'account disabled');
rows.github.active = true;
login.text = '-invalid';
login.emit('apply');
check(settings.get_string('github-user') === 'amitamit10', 'invalid account');
login.text = 'octo-1';
login.emit('apply');
check(settings.get_string('github-user') === 'octo-1', 'valid account');

win.visible_page = data;
check(!place.visible && !locate.visible, 'manual location by default');
rows['location-mode'].selected = 1;
check(place.visible && !locate.visible, 'time zone mode');
rows['location-mode'].selected = 2;
check(locate.visible && locate.sensitive, 'network city controls');
locate.emit('clicked');
check(settings.get_uint('locate-revision') === 1, 'manual refresh requested');
city.search.text = 'Jerusalem';
rows.offline.active = true;
check(!locate.sensitive && place.subtitle.includes('Offline'), 'offline travel controls');
check(!city.find.sensitive && !city.search.sensitive, 'offline search disabled');
city.search.emit('entry-activated');
check(!city.results.length, 'no offline results');
city.manual.expanded = true;
city.name.text = 'Kyoto';
city.lat.value = 35.017;
city.lon.value = 135.76;
city.confirm.emit('clicked');
const [name, lat, lon] = settings.get_value('city').deepUnpack();
check(rows['location-mode'].selected === 0 && !place.visible, 'manual override');
check(name === 'Kyoto' && lat === 35.017 && lon === 135.76, 'manual city');
rows.weather.active = false;
check(!rows.imperial.sensitive, 'units disabled');
rows.weather.active = true;
rows.imperial.active = true;
check(settings.get_boolean('imperial'), 'units enabled');
rows.offline.active = false;
if (ARGV.includes('--network')) {
  city.search.text = 'Jerusalem';
  city.find.emit('clicked');
  for (let i = 0; i < 180 && !city.results.length; i++) await delay(100);
  check(city.results.length > 0, 'geocoding results');
  const selected = city.results[0].title;
  city.results[0].emit('activated');
  check(settings.get_value('city').deepUnpack()[0] === selected, 'selected result');
  city.search.text = 'Kyoto';
  city.find.emit('clicked');
  rows.offline.active = true;
  await delay(400);
  check(!city.results.length && !city.find.sensitive, 'cancel city request');
}
win.visible_page = scene;
await delay(500);
win.close();
Gio.File.new_for_path(forecast.file).delete(null);
print('Native preferences, layout controls, account validation, city and privacy checks passed.');
