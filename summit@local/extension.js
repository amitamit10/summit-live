import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import Meta from 'gi://Meta';
import St from 'gi://St';
import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { optionsFrom } from './config.js';
import { Feeds } from './feeds.js';
import { Display } from './layers.js';
import { Meters, cadence } from './power.js';
import { conditions, loadArt } from './sky.js';

const nowSeconds = () => Math.floor(Date.now() / 1000);
const phase = () => ((GLib.get_monotonic_time() % 24000000) / 12000000) * 2 * Math.PI;

export default class Summit extends Extension {
  enable() {
    this._views = [];
    this._connections = [];
    this._settings = this.getSettings();
    this._desktop = new Gio.Settings({ schema_id: 'org.gnome.desktop.interface' });
    this._meter = new Meters();
    this._power = Gio.PowerProfileMonitor.dup_default();
    this._art = loadArt(this.path);
    this._running = true;
    const listen = (object, signals, callback) => {
      for (const signal of signals)
        this._connections.push([object, object.connect(signal, callback)]);
    };
    const visibility = () => this._scheduleVisibility();
    const rebuild = () => this._configure();
    listen(this._settings, ['changed'], (_, key) => this._configure(key));
    listen(this._desktop, ['changed::clock-format'], () => this._configure('clock-format'));
    listen(Main.layoutManager, ['monitors-changed'], rebuild);
    listen(this._power, ['notify::power-saver-enabled'], visibility);
    listen(St.Settings.get(), ['notify::enable-animations'], visibility);
    listen(Main.sessionMode, ['updated'], visibility);
    listen(global.workspace_manager, ['active-workspace-changed'], visibility);
    listen(
      global.display,
      [
        'restacked',
        'in-fullscreen-changed',
        'workareas-changed',
        'showing-desktop-changed',
        'grab-op-end',
        'window-visibility-updated',
      ],
      visibility,
    );
    listen(
      global.window_manager,
      ['size-changed', 'map', 'minimize', 'unminimize', 'destroy'],
      visibility,
    );
    this._configure();
  }

  _cancel(key) {
    if (this[key]) GLib.Source.remove(this[key]);
    this[key] = 0;
  }

  _configure(key) {
    const options = optionsFrom(this._settings, this._desktop, this.path);
    if (this._model && ['motion', 'solar', 'clock-format', 'imperial'].includes(key)) {
      const m = this._model;
      Object.assign(m.options, options);
      if (key === 'motion') this._setInterval(0);
      else {
        m.state = conditions(GLib.DateTime.new_now_local(), options.city, m.feeds.weather, options);
        for (const view of this._views) view.repaint('face', 'weather');
      }
      this._sync();
      return;
    }
    // Switching displays or mirroring the artwork must not restart downloads.
    const keep =
      this._model &&
      !['offline', 'weather', 'github', 'city', 'github-user', 'layout'].includes(key);
    const active = keep ? this._model.feeds : null;
    this._reset(keep);
    const feeds =
      active ??
      new Feeds(this.path, options, (kind) => {
        if (kind === 'weather') this._dirty = true;
        else for (const view of this._views) view.repaint('github');
        this._scheduleVisibility();
      });
    const now = GLib.DateTime.new_now_local();
    const state = conditions(now, options.city, feeds.weather, options);
    this._model = { options, feeds, art: this._art, now, state, meters: [], phase: phase() };
    this._minute = Math.floor(now.to_unix() / 60);
    this._second = this._sampled = 0;
    this._dirty = false;
    const layout = Main.layoutManager;
    for (const monitor of layout.monitors) {
      if (monitor.index !== layout.primaryIndex && !options.allDisplays) continue;
      const view = new Display(monitor, this._model, () => this._scheduleVisibility());
      this._views.push(view);
      layout._backgroundGroup.add_child(view.root);
    }
    this._sync();
  }

  _scheduleVisibility() {
    if (!this._running || this._pending) return;
    this._pending = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 80, () => {
      this._pending = 0;
      this._sync();
      return GLib.SOURCE_REMOVE;
    });
  }

  _visibility() {
    const workspace = global.workspace_manager.get_active_workspace();
    const windows = global.display
      .get_tab_list(Meta.TabList.NORMAL_ALL, workspace)
      .filter(
        (w) =>
          !w.minimized &&
          w.showing_on_its_workspace() &&
          w.get_window_type() === Meta.WindowType.NORMAL,
      )
      .slice(0, 24)
      .map((w) => w.get_frame_rect());
    this._visible = new Set();
    for (const view of this._views) {
      const { monitor } = view;
      const work =
        Main.sessionMode.isLocked || monitor.inFullscreen
          ? null
          : workspace.get_work_area_for_monitor(monitor.index);
      view.exposure(work, windows);
      for (const part of view.visible) this._visible.add(part);
    }
  }

  _sync() {
    this._visibility();
    this._tick();
  }

  _tick() {
    this._cancel('_clock');
    this._model.feeds.paused = !this._visible.size;
    if (!this._visible.size) {
      this._setInterval(0);
      return;
    }
    const model = this._model;
    const { options, feeds } = model;
    const stamp = nowSeconds();
    const minute = Math.floor(stamp / 60);
    model.now = GLib.DateTime.new_now_local();
    if (this._dirty || this._minute !== minute) {
      const previous = model.state;
      this._dirty = false;
      this._minute = minute;
      model.state = conditions(model.now, options.city, feeds.weather, options);
      const recolor = previous.night >= 0.47 !== model.state.night >= 0.47;
      for (const view of this._views) view.syncEffects();
      this._visibility();
      for (const view of this._views) {
        view.repaint('land', 'face', 'weather', 'weatherFX', 'stars', 'glints');
        if (recolor) view.repaint('meters', 'seconds', 'github', 'contours');
      }
    }
    if (stamp !== this._second) {
      this._second = stamp;
      for (const view of this._views) view.repaint('seconds');
    }
    if (this._visible.has('meters') || options.mode === 'auto' || options.mode === 'eco')
      this._meter.probe(stamp);
    if (this._visible.has('meters') && (stamp - this._sampled >= 2 || stamp < this._sampled)) {
      this._sampled = stamp;
      const meters = this._meter.sample();
      const signature = meters
        .map((m) => m.name + ':' + (m.text ?? (m.value == null ? '' : Math.round(m.value))))
        .join('|');
      if (signature !== model.signature) {
        model.meters = meters;
        model.signature = signature;
        for (const view of this._views) view.repaint('meters');
      }
    }
    feeds.update();
    let interval = cadence(
      options,
      model.state,
      this._meter.battery,
      this._power.power_saver_enabled,
      !St.Settings.get().enable_animations,
    );
    if (!this._visible.has('birds') && !this._visible.has('weatherFX')) {
      if (
        !this._visible.has('stars') &&
        !this._visible.has('contours') &&
        !this._visible.has('glints')
      )
        interval = 0;
      else if (interval) interval = Math.max(interval, options.mode === 'smooth' ? 200 : 500);
    }
    this._setInterval(interval);

    // Align to wall time, including after suspend or a system clock change.
    const period = this._visible.has('seconds')
      ? 1
      : this._visible.has('meters')
        ? 2
        : ['auto', 'eco'].includes(options.mode)
          ? 15
          : 60;
    const delay = period * 1000 - (Date.now() % (period * 1000)) + 12;
    this._clock = GLib.timeout_add(GLib.PRIORITY_DEFAULT, delay, () => {
      this._clock = 0;
      this._tick();
      return GLib.SOURCE_REMOVE;
    });
  }

  _setInterval(interval) {
    if (this._interval === interval) return;
    this._interval = interval;
    this._cancel('_motion');
    if (!interval) return;
    let frame = 0;
    const stride = Math.max(
      1,
      Math.round((this._model.options.mode === 'smooth' ? 200 : 500) / interval),
    );
    this._motion = GLib.timeout_add(GLib.PRIORITY_LOW, interval, () => {
      const slow = frame++ % stride === 0;
      this._model.phase = phase();
      for (const view of this._views) view.animate(slow);
      return GLib.SOURCE_CONTINUE;
    });
  }

  _reset(keepFeeds = false) {
    this._setInterval(0);
    this._cancel('_clock');
    if (!keepFeeds) this._model?.feeds.stop();
    for (const view of this._views) view.destroy();
    this._views = [];
    this._cancel('_pending');
    this._model = null;
  }

  disable() {
    this._running = false;
    for (const [source, id] of this._connections) source.disconnect(id);
    this._connections = [];
    this._reset();
    this._meter = this._power = this._settings = this._desktop = this._art = this._visible = null;
  }
}
