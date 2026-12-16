// The workspace slide, the overview and its thumbnails each build their own copy
// of the system wallpaper. Put a live clone of our artwork over every such copy,
// and keep drawing while one is visible, even if windows cover the desktop.
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import * as Background from 'resource:///org/gnome/shell/ui/background.js';
import { InjectionManager } from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

// GNOME rounds and trims its overview previews inside the wallpaper's own shader,
// so a clone on top needs the same shape. Coordinates are monitor pixels.
const Rounded = GObject.registerClass(
  class SummitRounded extends Shell.GLSLEffect {
    _init(shape) {
      super._init();
      this._shape = shape;
      this._uniforms = ['scale', 'offset', 'bounds', 'radius'].map((n) =>
        this.get_uniform_location(n),
      );
    }

    vfunc_build_pipeline() {
      this.add_glsl_snippet(
        Shell.SnippetHook.FRAGMENT,
        'uniform vec2 scale; uniform vec2 offset; uniform vec4 bounds; uniform float radius;',
        `vec2 p = cogl_tex_coord_in[0].xy * scale - offset;
         vec2 d = max(max(bounds.xy + radius - p, p - bounds.zw + radius), 0.0);
         float inside = step(bounds.x, p.x) * step(p.x, bounds.z)
           * step(bounds.y, p.y) * step(p.y, bounds.w);
         float corner = radius > 0.0 ? clamp(radius - length(d) + 0.5, 0.0, 1.0) : 1.0;
         cogl_color_out *= inside * corner;`,
        false,
      );
    }

    vfunc_paint_target(...args) {
      // The offscreen picture covers the actor's paint volume, which some layers
      // stretch past the actor, plus a little padding. Map it back to the actor.
      const actor = this.get_actor();
      const { size, bounds, radius } = this._shape();
      const volume = actor.get_paint_volume();
      const origin = volume.get_origin();
      const [width, height] = actor.get_allocation_box().get_size();
      const [, targetWidth, targetHeight] = this.get_target_size();
      const resource = actor.get_resource_scale();
      const across = targetWidth / resource,
        down = targetHeight / resource;
      const [scaleAt, offsetAt, boundsAt, radiusAt] = this._uniforms;
      this.set_uniform_float(scaleAt, 2, [(across / width) * size[0], (down / height) * size[1]]);
      this.set_uniform_float(offsetAt, 2, [
        (((across - volume.get_width()) / 2 - origin.x) / width) * size[0],
        (((down - volume.get_height()) / 2 - origin.y) / height) * size[1],
      ]);
      this.set_uniform_float(boundsAt, 4, bounds);
      this.set_uniform_float(radiusAt, 1, [radius]);
      super.vfunc_paint_target(...args);
    }
  },
);

export class Mirrors {
  constructor(extension) {
    this._extension = extension;
    this.clones = new Map();
    const mirrors = this;
    this._injections = new InjectionManager();
    this._injections.overrideMethod(
      Background.BackgroundManager.prototype,
      '_createBackgroundActor',
      (create) =>
        function () {
          const actor = create.call(this);
          mirrors._add(this, actor);
          return actor;
        },
    );
  }

  get active() {
    return this.clones.size > 0;
  }

  // Search hides the preview actors without destroying them.
  shows(index) {
    for (const [node, entry] of this.clones) {
      if (entry.index === index && node.mapped && entry.clone.source) return true;
    }
    return false;
  }

  _view(index) {
    return this._extension._views.find((view) => view.monitor.index === index);
  }

  _add(manager, background) {
    const container = manager._container;
    // GNOME uses BackgroundManager for the screen shield too. Accept only
    // workspace groups. The real desktop already holds the artwork itself.
    if (
      !(container instanceof Meta.BackgroundGroup) ||
      container === Main.layoutManager._backgroundGroup ||
      Main.sessionMode.isLocked
    )
      return;
    const view = this._view(manager._monitorIndex);
    if (!view) return;
    let node = [...this.clones.keys()].find((n) => n.get_parent() === container);
    const index = manager._monitorIndex;
    if (!node) {
      const clone = new Clutter.Clone({ source: view.root });
      const { x, y, width, height } = view.monitor;
      node = clone;
      // Only the overview asks its background to stretch into a given box.
      if (manager._controlPosition || manager._useContentSize) {
        if (manager._controlPosition) clone.set_position(x, y);
        clone.set_size(width, height);
      } else {
        clone.set({ x_expand: true, y_expand: true });
        node = this._round(manager, clone);
        // Ask for no space, or the copy's full size would stretch GNOME's preview.
        node.set({ min_width: 0, natural_width: 0, min_height: 0, natural_height: 0 });
      }
      this.clones.set(node, { clone, index });
      node.connect('notify::mapped', () => this._extension._scheduleVisibility());
      node.connect('destroy', () => {
        this.clones.delete(node);
        if (!this.shows(index)) this._extension._scheduleVisibility();
      });
      container.add_child(node);
    }
    // A changed system wallpaper adds a new actor; stay just above it.
    container.set_child_above_sibling(node, background);
  }

  _round(manager, clone) {
    // The wrapper keeps the offscreen texture exactly the size of the preview.
    const frame = new Clutter.Actor({
      clip_to_allocation: true,
      layout_manager: new Clutter.BinLayout(),
      x_expand: true,
      y_expand: true,
    });
    frame.add_child(clone);
    const index = manager._monitorIndex;
    frame.add_effect(
      new Rounded(() => {
        const monitor = Main.layoutManager.monitors[index];
        const work = Main.layoutManager.getWorkAreaForMonitor(index);
        const left = work.x - monitor.x,
          top = work.y - monitor.y;
        return {
          size: [monitor.width, monitor.height],
          bounds: [left, top, left + work.width, top + work.height],
          radius: manager.backgroundActor?.content.rounded_clip_radius ?? 0,
        };
      }),
    );
    return frame;
  }

  // GNOME may enter Activities before enabling extensions. A display can
  // also be added to Summit while its workspace previews already exist.
  refresh() {
    for (const [node, { clone, index }] of this.clones) {
      const view = this._view(index);
      if (!view) node.destroy();
      else if (clone.source !== view.root) clone.source = view.root;
    }
    if (!Main.overview.visible || Main.sessionMode.isLocked) return;
    const display = Main.overview._overview?.controls?._workspacesDisplay;
    for (const monitor of display?._workspacesViews ?? []) {
      // Secondary monitors wrap their workspace view in another actor.
      const view = monitor._workspacesView ?? monitor;
      for (const workspace of view.get_children()) {
        const manager = workspace._background?._bgManager;
        if (manager?.backgroundActor) this._add(manager, manager.backgroundActor);
      }
    }
  }

  destroy() {
    this._injections.clear();
    for (const clone of [...this.clones.keys()]) clone.destroy();
  }
}
