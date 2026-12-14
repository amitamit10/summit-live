import St from 'gi://St';
import { artTransform, composition, strip, strips, birds, waves } from './scene.js';
import { landscape } from './sky.js';
import { glints, precipitation, stars } from './motion.js';
import { exposed, intersect } from './visibility.js';

// Retain static textures, keep text at display resolution and pay for moving
// pixels only inside their own surfaces. One scene model drives every monitor.
export class Display {
  constructor(monitor, model, changed) {
    this.monitor = monitor;
    this.model = model;
    const { width, height } = monitor;
    const { options } = model;
    this.root = new St.Widget({ reactive: false, clip_to_allocation: true });
    this.root.set_position(monitor.x, monitor.y);
    this.root.set_size(width, height);
    this.parts = new Map();
    this.visible = new Set();
    const box = composition(width, height, options);
    const device = Math.max(1, global.display.get_monitor_scale(monitor.index));
    const area = (name, x, y, w, h, paintArea, zoom = 1) => {
      const actor = new St.DrawingArea({ reactive: false });
      actor.set_position(Math.round(x), Math.round(y));
      const aw = Math.ceil(w / zoom),
        ah = Math.ceil(h / zoom);
      actor.set_size(aw, ah);
      if (zoom !== 1) actor.set_scale(w / aw, h / ah);
      actor.connect('repaint', (widget) => {
        const c = widget.get_context();
        try {
          if (zoom !== 1) c.scale(aw / w, ah / h);
          paintArea(c);
        } finally {
          c.$dispose();
        }
      });
      this.root.add_child(actor);
      this.parts.set(name, {
        actor,
        rect: { x: monitor.x + x, y: monitor.y + y, width: w, height: h },
      });
      return actor;
    };
    area(
      'land',
      0,
      0,
      width,
      height,
      (c) => {
        artTransform(c, box, options);
        landscape(c, model.state, model.art, box.sy / box.sx, box.portrait);
      },
      Math.max(1, (device * Math.max(width, height)) / 1920),
    );

    const effect = (name, x, y, w, h, draw, limit) => {
      const left = (options.mirror ? 3840 - x - w : x) * box.sx;
      const top = box.artY + y * box.sy;
      const zoom = Math.max(1, (device * w * box.sx) / limit);
      return area(
        name,
        left,
        top,
        w * box.sx,
        h * box.sy,
        (c) => {
          c.translate(-left, -top);
          artTransform(c, box, options);
          draw(c, model.state, model.phase);
        },
        zoom,
      );
    };
    effect('birds', 1980, 422, 940, 380, (c, s, t) => birds(c, t), 720);
    effect('glints', 2320, 1460, 840, 175, (c, s, t) => glints(c, s, t, box.sy / box.sx), 512);
    effect(
      'weatherFX',
      1980,
      0,
      1860,
      1680,
      (c, s, t) => {
        c.translate(1980, 0);
        precipitation(c, s, t);
      },
      460,
    );
    effect(
      'stars',
      1980,
      0,
      1860,
      818,
      (c, s, t) => {
        c.translate(1980, 0);
        stars(c, s, t, box.sy / box.sx);
      },
      720,
    );
    if (options.contours) {
      const padX = Math.ceil(width / 170),
        padY = Math.ceil(height / 270);
      area(
        'contours',
        -padX,
        -padY,
        width + 2 * padX,
        height / 6 + 2 * padY,
        (c) => {
          c.translate(padX, padY);
          c.scale(width / 3840, Math.min(width / 2700, height / 2160));
          waves(c, model.state.night >= 0.47);
        },
        Math.max(1, (device * width) / 1920),
      );
    }
    for (const [part, x, y, w, h] of strips(options)) {
      area(
        part,
        box.px + x * box.scale,
        box.py + y * box.scale,
        w * box.scale,
        h * box.scale,
        (c) => {
          c.scale(box.scale, box.scale);
          strip(c, part, model.now, model.meters, model.feeds.github, model.state, options);
        },
      );
    }
    this.syncEffects();
    this.root.connect('notify::mapped', changed);
  }

  syncEffects() {
    const s = this.model.state;
    this.parts.get('birds').actor.visible = s.night < 0.6 && !s.storm;
    this.parts.get('weatherFX').actor.visible = s.rain || s.snow;
    this.parts.get('glints').actor.visible = s.clouds < 0.8;
    this.parts.get('stars').actor.visible = s.night > 0.6 && s.clouds < 0.8;
  }

  exposure(work, windows) {
    const previously = this.visible;
    this.visible = new Set();
    if (!this.root.mapped || !exposed(work, windows)) return;
    for (const [name, { actor, rect }] of this.parts) {
      if (actor.visible && exposed(intersect(rect, work), windows)) {
        this.visible.add(name);
        if (!previously.has(name)) actor.queue_repaint();
      }
    }
  }

  repaint(...names) {
    for (const name of names)
      if (this.visible.has(name)) this.parts.get(name).actor.queue_repaint();
  }

  animate(slow) {
    this.repaint('birds', 'weatherFX');
    if (!slow) return;
    this.repaint('stars', 'glints');
    if (this.visible.has('contours')) {
      const a = this.model.phase / 2,
        actor = this.parts.get('contours').actor;
      actor.translation_x = (this.monitor.width / 3840) * 18 * Math.sin(a);
      actor.translation_y = (this.monitor.height / 2160) * 6 * Math.cos(a);
    }
  }

  destroy() {
    this.root.destroy();
    this.parts.clear();
  }
}
