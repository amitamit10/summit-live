import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import Meta from 'gi://Meta';
import St from 'gi://St';
import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { optionsFrom } from './config.js';
import { Telemetry } from './telemetry.js';
import { Feeds, forgetTravel } from './feeds.js';
import { Display } from './layers.js';
import { Mirrors } from './mirrors.js';
import { Meters, cadence, IdlePause, savesWhenIdle } from './power.js';
import { conditions, loadArt } from './sky.js';

const nowSeconds = () => Math.floor(Date.now() / 1000);
const phase = () => ((GLib.get_monotonic_time() % 24000000) / 12000000) * 2 * Math.PI;

export default class Summit extends Extension {
  enable() {
    this._views = [];
    this._connections = [];
    this._settings = this.getSettings();
    this._network = Gio.NetworkMonitor.get_default();
    this._suspendOffset = 0;
    this._desktop = new Gio.Settings({ schema_id: 'org.gnome.desktop.interface' });
    this._meter = new Meters();
    this._power = Gio.PowerProfileMonitor.dup_default();
    this._art = loadArt(this.path);
    this._running = true;
    this._pulse = () => {
      const source = this._motion;
      const time = Date.now();
      if (time >= this._clockDue || time < this._lastClock) this._tick();
      if (this._interval) {
        const slowFrame = Math.floor(
          (time - 8) / (this._model.options.mode === 'smooth' ? 200 : 500),
        );
        this._model.phase = phase();
        for (const view of this._views) view.animate(slowFrame !== this._slowFrame);
        this._slowFrame = slowFrame;
      }
      if (source !== this._motion) return GLib.SOURCE_REMOVE;
      if (this._interval < 500) return GLib.SOURCE_CONTINUE;
      this._motion = 0;
      this._schedulePulse();
      return GLib.SOURCE_REMOVE;
    };
    const listen = (object, signals, callback) => {
      for (const signal of signals)
        this._connections.push([object, object.connect(signal, callback)]);
    };
    const visibility = () => this._scheduleVisibility();
    this._idle = new IdlePause(global.backend.get_core_idle_monitor(), visibility);
    const rebuild = () => this._configure();
    listen(this._settings, ['changed'], (_, key) => this._configure(key));
    this._settings.get_uint('locate-revision');
    listen(this._network, ['network-changed'], (_, available) => {
      const feeds = this._model?.feeds;
      if (!feeds || feeds.options.offline) return;
      const resumed = available && !feeds.connected;
      feeds.networkChanged(available);
      if (available && !feeds.paused && (resumed || feeds.locator)) this._scheduleVisibility();
    });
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
    this._mirrors = new Mirrors(this);
    this._configure();
  }

  _cancel(key) {
    if (this[key]) GLib.Source.remove(this[key]);
    this[key] = 0;
  }

  _configure(key) {
    if (key === 'locate-revision') {
      this._model?.feeds.relocate(true);
      this._scheduleVisibility();
      return;
    }
    const options = optionsFrom(this._settings, this._desktop, this.path);
    if (this._model && ['motion', 'solar', 'clock-format', 'imperial', 'home-zone'].includes(key)) {
      const m = this._model;
      Object.assign(m.options, options);
      if (key === 'motion') this._setInterval(0);
      else {
        m.state = conditions(m.feeds.localTime(), m.feeds.city, m.feeds.weather, options);
        for (const view of this._views) view.repaint('face', 'weather', 'extra');
      }
      this._sync();
      return;
    }
    // Switching displays or mirroring the artwork must not restart downloads.
    const keep =
      this._model &&
      !['offline', 'weather', 'github', 'city', 'github-user', 'layout', 'location-mode'].includes(
        key,
      );
    const active = keep ? this._model.feeds : null;
    this._reset(keep);
    if (key === 'location-mode' || (!key && options.travel === 'manual')) forgetTravel();
    const feeds =
      active ??
      new Feeds(this.path, options, (kind) => {
        if (kind !== 'github') this._dirty = true;
        else for (const view of this._views) view.repaint('github');
        this._scheduleVisibility();
      });
    feeds.options = options;
    if (!active) feeds.connected = this._network.network_available;
    const now = feeds.localTime();
    const state = conditions(now, feeds.city, feeds.weather, options);
    this._telemetry = new Telemetry();
    this._model = {
      options,
      feeds,
      art: this._art,
      now,
      state,
      meters: [],
      extra: this._telemetry.data,
      phase: phase(),
    };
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
    this._mirrors.refresh();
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
          // Desktop icons live in a full-screen window; it must not count as cover.
          !w.customJS_ding?._keepAtBottom &&
          w.showing_on_its_workspace() &&
          w.get_window_type() === Meta.WindowType.NORMAL,
      )
      .slice(0, 24)
      .map((w) => w.get_frame_rect());
    // The slide and overview show copies, whatever covers the real desktop.
    this._visible = new Set();
    for (const view of this._views) {
      const { monitor } = view;
      const mirrored = !Main.sessionMode.isLocked && this._mirrors.shows(monitor.index);
      const work = mirrored
        ? monitor
        : Main.sessionMode.isLocked || monitor.inFullscreen
          ? null
          : workspace.get_work_area_for_monitor(monitor.index);
      view.exposure(work, mirrored ? [] : windows, mirrored);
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
      this._idle.stop();
      this._setInterval(0);
      return;
    }
    const model = this._model;
    const { options, feeds } = model;
    const stamp = nowSeconds();
    const minute = Math.floor(stamp / 60);
    const local = GLib.DateTime.new_now_local();
    if (feeds.locator && !options.offline) {
      const offset = stamp - GLib.get_monotonic_time() / 1e6;
      if (this._suspendOffset && Math.abs(offset - this._suspendOffset) > 60) feeds.relocate();
      this._suspendOffset = offset;
    }
    if (this._minute !== minute || this._dirty) {
      const zone = local.get_timezone().get_identifier();
      if (zone !== feeds.systemZone) feeds.relocate();
      if (feeds.syncCity(zone)) this._dirty = true;
    }
    model.now = feeds.localTime(local);
    if (this._dirty || this._minute !== minute) {
      const previous = model.state;
      this._dirty = false;
      this._minute = minute;
      model.state = conditions(model.now, feeds.city, feeds.weather, options);
      const recolor = previous.night >= 0.47 !== model.state.night >= 0.47;
      for (const view of this._views) view.syncEffects();
      this._visibility();
      for (const view of this._views) {
        view.repaint('land', 'face', 'weather', 'weatherFX', 'stars', 'glints');
        if (!['network', 'hardware', 'battery'].includes(options.widget)) view.repaint('extra');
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
    if (this._visible.has('extra')) {
      this._telemetry.sample(options.widget, stamp, () => {
        for (const view of this._views) view.repaint('extra');
      });
    }
    feeds.update();
    this._idle.update(savesWhenIdle(options, this._meter.battery));
    let interval = this._idle.idle
      ? 0
      : cadence(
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
      : this._visible.has('meters') || (this._visible.has('extra') && options.widget === 'network')
        ? 2
        : ['auto', 'eco'].includes(options.mode)
          ? 15
          : this._visible.has('extra') && ['hardware', 'battery'].includes(options.widget)
            ? 30
            : 60;
    this._lastClock = Date.now();
    const delay = period * 1000 - (this._lastClock % (period * 1000));
    this._clockDue = this._lastClock + delay;
    // All motion intervals divide a second. The animation pulse also drives
    // the clock so a seconds tick and its frame share one compositor pass.
    if (this._interval) return;
    this._clock = GLib.timeout_add(GLib.PRIORITY_DEFAULT, delay + 10, () => {
      this._clock = 0;
      this._tick();
      return GLib.SOURCE_REMOVE;
    });
  }

  _schedulePulse() {
    if (this._motion || !this._interval) return;
    // Reuse the fast timer across frames. At one or two frames per second,
    // align each pulse to a wall-clock boundary to keep the seconds accurate.
    const delay =
      this._interval < 500 ? this._interval : this._interval - ((Date.now() - 10) % this._interval);
    this._motion = GLib.timeout_add(GLib.PRIORITY_LOW, delay, this._pulse);
  }

  _setInterval(interval) {
    if (this._interval === interval) return;
    this._interval = interval;
    this._slowFrame = -1;
    this._cancel('_motion');
    this._schedulePulse();
  }

  _reset(keepFeeds = false) {
    this._setInterval(0);
    this._cancel('_clock');
    this._telemetry?.stop();
    this._telemetry = null;
    if (!keepFeeds) this._model?.feeds.stop();
    for (const view of this._views) view.destroy();
    this._views = [];
    this._cancel('_pending');
    this._model = null;
  }

  disable() {
    this._running = false;
    this._mirrors.destroy();
    this._mirrors = null;
    this._idle.stop();
    this._idle = null;
    this._pulse = null;
    for (const [source, id] of this._connections) source.disconnect(id);
    this._connections = [];
    this._reset();
    this._network =
      this._meter =
      this._power =
      this._settings =
      this._desktop =
      this._art =
      this._visible =
        null;
  }
}
