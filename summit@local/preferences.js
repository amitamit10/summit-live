import Adw from 'gi://Adw?version=1';
import Cairo from 'cairo';
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import Gdk from 'gi://Gdk?version=4.0';
import GdkPixbuf from 'gi://GdkPixbuf';
import Gtk from 'gi://Gtk?version=4.0';
import { validCity, validLogin, cityValue, optionsFrom, readCity } from './config.js';
import { loadArt } from './sky.js';
import { Feeds } from './feeds.js';
import { zoneTable } from './travel.js';
import { Telemetry } from './telemetry.js';
import { Meters } from './power.js';
import { draw, example, scenarios } from './render.js';

function page(window, title, icon) {
  const p = new Adw.PreferencesPage({ title, icon_name: icon });
  window.add(p);
  return p;
}
function group(page, title, description = '') {
  const g = new Adw.PreferencesGroup({ title, description });
  page.add(g);
  return g;
}
function button(icon, tooltip) {
  return new Gtk.Button({
    icon_name: icon,
    tooltip_text: tooltip,
    valign: Gtk.Align.CENTER,
    css_classes: ['flat'],
  });
}

// Encode away from the preferences thread. Finish the complete PNG in
// memory before atomically replacing the user-selected destination.
function savePng(pixels, file) {
  return new Promise((resolve, reject) => {
    const buffer = Gio.MemoryOutputStream.new_resizable();
    pixels.save_to_streamv_async(buffer, 'png', ['compression'], ['3'], null, (_, result) => {
      try {
        GdkPixbuf.Pixbuf.save_to_stream_finish(result);
        buffer.close(null);
        file.replace_contents_bytes_async(
          buffer.steal_as_bytes(),
          null,
          false,
          Gio.FileCreateFlags.REPLACE_DESTINATION,
          null,
          (output, saved) => {
            try {
              output.replace_contents_finish(saved);
              resolve();
            } catch (error) {
              reject(error);
            }
          },
        );
      } catch (error) {
        reject(error);
      }
    });
  });
}

function preview(window, page, snapshot, path) {
  const meters = new Meters();
  const telemetry = new Telemetry();
  const art = loadArt(path);
  const container = group(page, 'Preview');
  const controls = new Gtk.Box({ spacing: 6 });
  const picker = Gtk.DropDown.new_from_strings(['Current sky', ...scenarios.map((s) => s[0])]);
  picker.tooltip_text = 'Examples use sample weather and readings for Jerusalem';
  controls.append(picker);
  const save = button('document-save-as-symbolic', 'Save a 4K PNG of the landscape without text');
  controls.append(save);
  container.header_suffix = controls;
  const frame = new Gtk.Box({ css_classes: ['card'], overflow: Gtk.Overflow.HIDDEN });
  const canvas = new Gtk.DrawingArea({ hexpand: true, content_height: 288 });
  frame.append(canvas);
  container.add(frame);

  function picture(c, width, height, clean) {
    const { feeds, options } = snapshot;
    const opts = clean ? { ...options, layout: 'art' } : options;
    const sample = picker.selected ? example(picker.selected - 1) : null;
    let readings = sample?.meters;
    if (!readings && opts.meters && opts.layout === 'full') {
      meters.probe(Date.now() / 1000);
      readings = meters.sample();
    }
    draw(
      c,
      width,
      height,
      art,
      sample?.now ?? feeds.localTime(),
      sample?.city ?? feeds.city,
      opts.weather ? (sample?.weather ?? feeds.weather) : null,
      opts,
      readings,
      feeds.github,
      0.55,
      sample?.extra ?? telemetry.data,
      sample ? undefined : feeds.place,
    );
  }
  canvas.set_draw_func((widget, c, w, h) => picture(c, w, h, false));
  let sampleTimer = 0;
  // Sample only the visible live preview. Examples use fixed readings.
  function refreshPreview() {
    if (sampleTimer) GLib.Source.remove(sampleTimer);
    sampleTimer = 0;
    if (snapshot.closed) return;
    canvas.queue_draw();
    if (!canvas.get_mapped() || picker.selected || snapshot.options?.layout !== 'full') return;
    const { widget } = snapshot.options;
    if (!['network', 'hardware', 'battery'].includes(widget) && !snapshot.options.meters) return;
    const sample = () => {
      if (snapshot.closed || !canvas.get_mapped()) {
        sampleTimer = 0;
        return GLib.SOURCE_REMOVE;
      }
      telemetry.sample(widget, Math.floor(Date.now() / 1000), () => canvas.queue_draw());
      if (snapshot.options.meters) canvas.queue_draw();
      return GLib.SOURCE_CONTINUE;
    };
    sample();
    sampleTimer = GLib.timeout_add_seconds(
      GLib.PRIORITY_LOW,
      widget === 'network' || snapshot.options.meters ? 2 : 30,
      sample,
    );
  }
  canvas.connect('map', refreshPreview);
  canvas.connect('unmap', refreshPreview);
  picker.connect('notify::selected', () => {
    container.description = picker.selected
      ? 'Example readings for Jerusalem. Your desktop follows live conditions.'
      : '';
    refreshPreview();
  });

  function exportImage(file) {
    const surface = new Cairo.ImageSurface(Cairo.Format.RGB24, 3840, 2160);
    const c = new Cairo.Context(surface);
    try {
      picture(c, 3840, 2160, true);
      return savePng(Gdk.pixbuf_get_from_surface(surface, 0, 0, 3840, 2160), file);
    } finally {
      c.$dispose();
      surface.finish();
    }
  }
  save.connect('clicked', () => {
    const dialog = new Gtk.FileDialog({ initial_name: 'Summit.png', title: 'Save landscape' });
    save.sensitive = false;
    dialog.save(window, null, async (sender, res) => {
      try {
        const file = sender.save_finish(res);
        await exportImage(file);
        if (!snapshot.closed) window.add_toast(new Adw.Toast({ title: '4K landscape saved' }));
      } catch (e) {
        if (!snapshot.closed && !e.matches?.(Gtk.DialogError, Gtk.DialogError.DISMISSED))
          window.add_toast(new Adw.Toast({ title: 'Could not save the image' }));
      } finally {
        if (!snapshot.closed) save.sensitive = true;
      }
    });
  });
  function closePreview() {
    if (sampleTimer) GLib.Source.remove(sampleTimer);
    sampleTimer = 0;
    telemetry.stop();
    canvas.set_draw_func(null);
  }
  return { canvas, picker, exportImage, refreshPreview, closePreview };
}

function location(window, page, settings, path) {
  const g = group(
    page,
    'Saved city',
    'Selecting a city switches back to manual mode. You can always return to this city after a trip.',
  );
  const current = new Adw.ActionRow({ use_markup: false });
  current.add_prefix(new Gtk.Image({ icon_name: 'mark-location-symbolic' }));
  g.add(current);
  const search = new Adw.EntryRow({ title: 'Find a city' });
  const find = button('system-search-symbolic', 'Search Open-Meteo');
  search.add_suffix(find);
  g.add(search);
  const results = [];
  let request = null;
  const clear = () => {
    request?.force_exit();
    request = null;
    for (const row of results) g.remove(row);
    results.length = 0;
  };
  const save = (city) => {
    if (!validCity(city)) return;
    settings.set_value('city', cityValue(city));
    settings.set_string('location-mode', 'manual');
    search.text = '';
    clear();
    window.add_toast(new Adw.Toast({ title: 'Location updated' }));
  };
  const updateSearch = () => {
    const count = search.text.trim().length;
    search.sensitive = !settings.get_boolean('offline');
    find.sensitive = search.sensitive && !request && count >= 2 && count <= 80;
  };
  function run() {
    if (!find.sensitive) return;
    clear();
    const fail = () =>
      window.add_toast(
        new Adw.Toast({ title: 'City search unavailable. Enter coordinates below.' }),
      );
    try {
      request = Gio.Subprocess.new(
        ['/usr/bin/python3', '-I', path + '/weather.py', '--search', search.text.trim()],
        Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE,
      );
      updateSearch();
      request.communicate_utf8_async(null, null, (proc, res) => {
        try {
          const [, text] = proc.communicate_utf8_finish(res);
          if (request !== proc) return;
          if (!proc.get_successful()) throw Error('Search failed');
          const choices = JSON.parse(text).filter(validCity);
          if (choices.length === 0)
            window.add_toast(new Adw.Toast({ title: 'No matching cities' }));
          for (const city of choices) {
            const row = new Adw.ActionRow({
              title: city.name,
              subtitle: city.region,
              activatable: true,
              use_markup: false,
            });
            row.add_suffix(new Gtk.Image({ icon_name: 'go-next-symbolic' }));
            row.connect('activated', () => save(city));
            g.add(row);
            results.push(row);
          }
        } catch {
          if (request === proc) fail();
        } finally {
          if (request === proc) {
            request = null;
            updateSearch();
          }
        }
      });
    } catch {
      request = null;
      updateSearch();
      fail();
    }
  }
  find.connect('clicked', run);
  search.connect('entry-activated', run);
  search.connect('changed', () => {
    clear();
    updateSearch();
  });
  const manualGroup = group(page, '');
  const manual = new Adw.ExpanderRow({
    title: 'Enter coordinates',
    subtitle: 'Works offline without a city search',
  });
  manualGroup.add(manual);
  const name = new Adw.EntryRow({ title: 'City name' });
  manual.add_row(name);
  function coordinate(title, max) {
    const spin = Adw.SpinRow.new_with_range(-max, max, 0.001);
    spin.title = title;
    spin.digits = 3;
    spin.numeric = true;
    manual.add_row(spin);
    return spin;
  }
  const lat = coordinate('Latitude', 90),
    lon = coordinate('Longitude', 180);
  const confirm = new Gtk.Button({
    label: 'Use coordinates',
    halign: Gtk.Align.CENTER,
    margin_top: 10,
    margin_bottom: 10,
    css_classes: ['suggested-action', 'pill'],
  });
  manual.add_row(confirm);
  confirm.connect('clicked', () => {
    const city = { name: name.text.trim(), lat: lat.value, lon: lon.value };
    if (!validCity(city)) {
      window.add_toast(new Adw.Toast({ title: 'Enter a city name up to 80 characters' }));
      return;
    }
    save(city);
    manual.expanded = false;
  });
  function sync() {
    const city = readCity(settings, path);
    current.title = city.name;
    current.subtitle = city.lat.toFixed(3) + '°, ' + city.lon.toFixed(3) + '°';
    name.text = city.name;
    lat.value = city.lat;
    lon.value = city.lon;
  }
  sync();
  updateSearch();
  return { clear, sync, search, results, find, updateSearch, manual, confirm, name, lat, lon };
}

export function preferences(window, settings, path) {
  window.set_default_size(650, 790);
  const scene = page(window, 'Scene', 'preferences-desktop-wallpaper-symbolic');
  const dashboard = page(window, 'Dashboard', 'view-grid-symbolic');
  const data = page(window, 'Data', 'network-server-symbolic');
  const rows = {};
  const toast = (title) => window.add_toast(new Adw.Toast({ title }));
  const toggle = (g, key, title, subtitle = '') => {
    const row = new Adw.SwitchRow({ title, subtitle });
    settings.bind(key, row, 'active', Gio.SettingsBindFlags.DEFAULT);
    g.add(row);
    rows[key] = row;
  };
  const choices = new Map();
  const choice = (g, key, title, labels, values) => {
    const row = new Adw.ComboRow({
      title,
      model: Gtk.StringList.new(labels),
      selected: values.indexOf(settings.get_string(key)),
    });
    choices.set(key, values);
    row.connect('notify::selected', () => {
      if (values[row.selected] && values[row.selected] !== settings.get_string(key))
        settings.set_string(key, values[row.selected]);
    });
    g.add(row);
    rows[key] = row;
  };
  const desktop = new Gio.Settings({ schema_id: 'org.gnome.desktop.interface' });
  const snapshot = {};
  const { canvas, picker, exportImage, refreshPreview, closePreview } = preview(
    window,
    scene,
    snapshot,
    path,
  );
  const screen = group(scene, 'Appearance');
  choice(
    screen,
    'layout',
    'Layout',
    ['Full dashboard', 'Clock and weather', 'Landscape only'],
    ['full', 'clock', 'art'],
  );
  choice(
    screen,
    'motion',
    'Motion',
    ['Adaptive', 'Eco', 'Smooth', 'Still'],
    ['auto', 'eco', 'smooth', 'still'],
  );
  toggle(
    screen,
    'pause-idle',
    'Pause when idle',
    'Stop animation after two minutes of inactivity in Eco or on battery in Adaptive. The clock stays live.',
  );
  toggle(
    screen,
    'depth',
    'Layered mountains',
    'Let the pines cross the clock and system meters. Tall screens use the compact layout.',
  );
  toggle(screen, 'contours', 'Contour lines');
  toggle(
    screen,
    'mirror',
    'Mirror the landscape',
    'Place the dashboard on the right on wide displays',
  );
  toggle(
    screen,
    'all-displays',
    'Show on every display',
    'Each display pauses independently when covered',
  );
  const time = group(dashboard, 'Time');
  choice(
    time,
    'clock-format',
    'Clock format',
    ['Follow system', '12-hour', '24-hour'],
    ['system', '12h', '24h'],
  );
  toggle(time, 'seconds', 'Show seconds');
  toggle(time, 'solar', 'Next sunrise or sunset');
  const widgets = group(dashboard, 'Center widget');
  choice(
    widgets,
    'widget',
    'Show',
    [
      'Automatic',
      'Daylight and moon',
      'Hourly forecast',
      'Network traffic',
      'Hardware',
      'World clock',
      'Battery power',
      'Local conditions',
      'Nothing',
    ],
    ['auto', 'sun', 'forecast', 'network', 'hardware', 'world', 'battery', 'conditions', 'off'],
  );
  const zones = [...new Set(['UTC', 'Asia/Jerusalem', ...zoneTable().keys()])].sort();
  choice(
    widgets,
    'home-zone',
    'Second time zone',
    zones.map((z) => z.replaceAll('_', ' ')),
    zones,
  );
  rows['home-zone'].enable_search = true;
  const stats = group(dashboard, 'Activity', 'Available with the full dashboard.');
  toggle(
    stats,
    'meters',
    'System readings',
    'CPU, memory and battery or uptime. These stay on your device.',
  );
  toggle(
    stats,
    'github',
    'GitHub contributions',
    'Uses the public contribution calendar and repository count',
  );
  const login = new Adw.EntryRow({
    title: 'GitHub username',
    show_apply_button: true,
    text: settings.get_string('github-user'),
  });
  login.connect('apply', () => {
    const value = login.text.trim();
    if (!validLogin(value)) {
      toast('Enter a valid GitHub username');
      login.text = settings.get_string('github-user');
      return;
    }
    settings.set_string('github-user', value);
    login.text = value;
  });
  stats.add(login);
  const source = group(data, 'Connections');
  toggle(
    source,
    'offline',
    'Offline mode',
    'Stop all requests and city searches. Keep saved data and local solar lighting.',
  );
  toggle(
    source,
    'weather',
    'Live weather',
    'Send city coordinates to Open-Meteo every 20 minutes while visible',
  );
  toggle(source, 'imperial', 'Use °F and mph');
  const travel = group(
    data,
    'Travel',
    'Network city uses your public IP with ipwho.is. A VPN can change the result. Time zone city works offline and uses a representative city, which may be far away.',
  );
  choice(
    travel,
    'location-mode',
    'Location source',
    ['Saved city', 'Time zone city', 'Network city (IP)'],
    ['manual', 'timezone', 'network'],
  );
  const place = new Adw.ActionRow({ use_markup: false });
  place.add_prefix(new Gtk.Image({ icon_name: 'find-location-symbolic' }));
  const locate = button(
    'view-refresh-symbolic',
    'Refresh network city when the wallpaper is visible',
  );
  place.add_suffix(locate);
  locate.connect('clicked', () => {
    if (!locate.sensitive || !locate.visible) return;
    settings.set_uint('locate-revision', (settings.get_uint('locate-revision') + 1) >>> 0);
    toast('City check requested. The wallpaper must be visible.');
  });
  travel.add(place);
  const city = location(window, data, settings, path);
  const about = group(
    data,
    'Privacy',
    'Search sends the entered city to Open-Meteo. Network city keeps one rounded location and weather report for this login. GitHub receives only the public username. System readings stay on this computer.',
  );
  const credit = new Gtk.LinkButton({
    uri: 'https://open-meteo.com/',
    label: 'Weather data by Open-Meteo · CC BY 4.0',
  });
  about.add(credit);
  about.add(
    new Gtk.LinkButton({ uri: 'https://ipwhois.io/', label: 'Network city by IPWHOIS.io' }),
  );
  // Observe only the chosen cache files while preferences are open. No
  // refresh timers or HTTP requests are needed to show when data arrived.
  const monitors = new Map();
  function refreshSnapshot() {
    if (snapshot.closed) return;
    const options = optionsFrom(settings, desktop, path);
    const feeds = new Feeds(path, options, null);
    snapshot.feeds?.stop();
    Object.assign(snapshot, { options, feeds });
    const files = new Set(feeds.resources.map((r) => r.file));
    for (const [file, monitor] of monitors) {
      if (files.has(file)) continue;
      monitor.cancel();
      monitors.delete(file);
    }
    for (const file of files) {
      if (monitors.has(file)) continue;
      try {
        const monitor = Gio.File.new_for_path(file).monitor_file(Gio.FileMonitorFlags.NONE, null);
        monitor.connect('changed', refreshSnapshot);
        monitors.set(file, monitor);
      } catch {
        /* A read-only cache can still be previewed. */
      }
    }
    const status = (kind) => {
      const source = feeds.resources.find((r) => r.kind === kind);
      if (!source) return '';
      if (!source.due)
        return feeds[kind] ? 'Showing the bundled calendar.' : 'No saved report yet.';
      const date = feeds.localTime(GLib.DateTime.new_from_unix_local(Math.floor(source.fetched)));
      const time = date.format(options.twelve ? '%e %b, %I:%M %p' : '%e %b, %H:%M').trim();
      if (kind === 'weather' && Date.now() / 1000 - feeds.weather.time > 5400)
        return 'Saved report expired.';
      return 'Last updated ' + time + '.';
    };
    const w = status('weather'),
      gh = status('github');
    rows.weather.subtitle = [
      w,
      options.offline
        ? 'Using saved weather only.'
        : 'Sends city coordinates to Open-Meteo every 20 minutes while visible.',
    ]
      .filter(Boolean)
      .join(' ');
    rows.github.subtitle = [
      gh,
      options.offline
        ? 'Using saved public activity only.'
        : 'Uses the public calendar and repository count.',
    ]
      .filter(Boolean)
      .join(' ');
    const mode = options.travel;
    locate.visible = mode === 'network';
    locate.sensitive = !options.offline;
    place.visible = mode !== 'manual';
    place.title = feeds.city.name + ' · ' + feeds.place.zone;
    place.subtitle =
      feeds.place.source === 'manual'
        ? mode === 'timezone'
          ? 'No matching city for this time zone. Using the saved city.'
          : options.offline
            ? 'Offline. Using the saved city.'
            : 'Using the saved city until an estimate is available.'
        : mode === 'network'
          ? [
              status('location'),
              options.offline ? 'Offline.' : 'Clock and weather follow the estimated city.',
            ].join(' ')
          : 'Clock and weather follow the desktop time zone.';
    rows['location-mode'].subtitle = {
      manual: 'Solar lighting follows your saved city. The clock uses desktop time.',
      timezone: 'Adjust lighting and weather when your desktop time zone changes.',
      network: options.offline
        ? 'City lookup paused in offline mode.'
        : 'Checks when the network changes, after sleep and every three hours while visible.',
    }[mode];
    refreshPreview();
  }
  function sync() {
    const layout = settings.get_string('layout');
    time.sensitive = layout !== 'art';
    stats.sensitive = widgets.sensitive = layout === 'full';
    const widget = settings.get_string('widget');
    rows['home-zone'].visible =
      widget === 'world' ||
      (widget === 'auto' && settings.get_string('location-mode') !== 'manual');
    rows.widget.subtitle = {
      auto: 'Show home time in another time zone, the forecast in wet weather, or daylight and moon details.',
      sun: 'Sunrise, sunset, daylight remaining and moon illumination at night',
      forecast:
        'Five upcoming temperatures and rain chances. Falls back to daylight without a recent report.',
      network: 'Live download and upload rates with a minute of local history',
      hardware: 'Processor temperature or load, free disk space and uptime',
      conditions:
        'Feels-like temperature, humidity and UV index. After sunset, wind gusts replace UV. Shows daylight without current weather.',
      battery:
        'Power over 15 minutes, stored energy and time estimates from UPower. Shows daylight without a battery.',
      world: 'A second clock with date and time difference, updated for daylight saving',
      off: 'Leave the center of the forest clear',
    }[widget];
    login.sensitive = settings.get_boolean('github');
    rows.imperial.sensitive = settings.get_boolean('weather') || widget === 'hardware';
    rows['pause-idle'].sensitive = ['auto', 'eco'].includes(settings.get_string('motion'));
    rows.motion.subtitle = {
      auto: 'Slows on battery and pauses in power saver or at 20% charge',
      eco: 'Up to 5 frames per second. Pauses in power saver or at 20% charge.',
      smooth: 'Up to 20 frames per second. Uses more power.',
      still: 'Stops animation. Lighting, the clock and readings still update.',
    }[settings.get_string('motion')];
    city.updateSearch();
    refreshSnapshot();
  }
  const id = settings.connect('changed', (_, key) => {
    if (choices.has(key)) rows[key].selected = choices.get(key).indexOf(settings.get_string(key));
    if (key === 'city') city.sync();
    if (key === 'offline') city.clear();
    sync();
  });
  sync();
  const clock = desktop.connect('changed::clock-format', refreshSnapshot);
  window.connect('close-request', () => {
    snapshot.closed = true;
    for (const monitor of monitors.values()) monitor.cancel();
    monitors.clear();
    desktop.disconnect(clock);
    settings.disconnect(id);
    city.clear();
    snapshot.feeds?.stop();
    closePreview();
    return false;
  });
  return {
    scene,
    dashboard,
    data,
    rows,
    login,
    city,
    canvas,
    picker,
    exportImage,
    place,
    locate,
  };
}
