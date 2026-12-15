import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GdkPixbuf from 'gi://GdkPixbuf';
import Mtk from 'gi://Mtk';
import St from 'gi://St';
import { artTransform, composition, strip, panels, waves } from './scene.js';
import { landscape } from './sky.js';
import {
  flight,
  wings,
  glints,
  eachStar,
  rainWidth,
  rainHeight,
  rainSheets,
  sheetPosition,
  paintSheet,
} from './motion.js';
import { exposed, intersect } from './visibility.js';

// Upload the atlas once per extension lifetime, shared by all monitors.
function poses(art) {
  if (art.poses) return art.poses;
  const pixels = GdkPixbuf.Pixbuf.new_from_file(art.path + '/flight.png');
  const image = new Clutter.Image();
  image.set_bytes(
    pixels.read_pixel_bytes(),
    Cogl.PixelFormat.RGBA_8888,
    pixels.width,
    pixels.height,
    pixels.rowstride,
  );
  const texture = image.get_texture();
  const { width, height, count, columns } = wings;
  art.poses = Array.from({ length: count }, (_, i) => {
    const clip = Mtk.Rectangle.new(
      (i % columns) * width,
      Math.floor(i / columns) * height,
      width,
      height,
    );
    return Clutter.TextureContent.new_from_texture(texture, clip);
  });
  return art.poses;
}

function starLayer(group, model, device, aspect) {
  const stars = [];
  const draw = (i, x, y, r, alpha) => {
    let star = stars[i];
    if (!star) {
      if (!model.art.star) {
        const data = new Uint8Array(16 * 16 * 4);
        for (let j = 0; j < 256; j++) {
          const d = Math.hypot((j % 16) - 7.5, Math.floor(j / 16) - 7.5);
          data.set([250, 247, 223, Math.min(255, Math.max(0, Math.round(255 * (8 - d))))], j * 4);
        }
        const image = new Clutter.Image();
        image.set_data(data, Cogl.PixelFormat.RGBA_8888, 16, 16, 64);
        model.art.star = image;
      }
      star = new Clutter.Actor({
        reactive: false,
        x: x - r,
        y: y - r,
        width: r * 2,
        height: r * 2,
        content: model.art.star,
      });
      group.add_child(star);
      stars.push(star);
    }
    star.opacity = Math.round(255 * alpha);
  };
  return () => eachStar(model.state, model.phase, aspect, draw);
}

function birdLayer(group, model) {
  const birds = [];
  const place = (i, pose, x, y) => {
    let bird = birds[i];
    if (!bird) {
      bird = new Clutter.Actor({ reactive: false, width: wings.width, height: wings.height });
      group.add_child(bird);
      birds.push(bird);
    }
    if (bird._pose !== pose) {
      bird._pose = pose;
      bird.set_content(poses(model.art)[pose]);
    }
    bird.set_translation(x - 1980, y - 422, 0);
  };
  return () => flight(model.phase, place);
}

function weatherLayer(group, model, device) {
  let sheets = [];
  let last = null;
  return () => {
    const { state: s, phase } = model;
    if (
      !last ||
      last.rain !== s.rain ||
      last.snow !== s.snow ||
      last.storm !== s.storm ||
      last.wind !== s.wind ||
      last.drift !== s.drift
    ) {
      last = s;
      group.destroy_all_children();
      sheets = rainSheets(s).map((sheet) => {
        const actor = new St.DrawingArea({ reactive: false });
        const w = Math.ceil(sheet.width / (4 * device)),
          h = Math.ceil((2 * rainHeight) / (4 * device));
        actor.set_size(w, h);
        actor.set_scale(sheet.width / w, (2 * rainHeight) / h);
        actor.connect('repaint', (widget) => {
          const c = widget.get_context();
          try {
            c.scale(w / sheet.width, h / (2 * rainHeight));
            paintSheet(c, sheet);
          } finally {
            c.$dispose();
          }
        });
        group.add_child(actor);
        return { actor, sheet };
      });
    }
    for (const { actor, sheet } of sheets) {
      const [x, y] = sheetPosition(sheet, phase);
      actor.set_translation(x, y, 0);
    }
  };
}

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
        draw: () => actor.queue_repaint(),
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
        landscape(
          c,
          model.state,
          model.art,
          box.sy / box.sx,
          box.portrait,
          options.depth,
          box.footer,
        );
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
    const retained = (name, x, y, w, h, create) => {
      const left = (options.mirror ? 3840 - x : x) * box.sx;
      const top = box.artY + y * box.sy;
      const actor = new Clutter.Actor({ reactive: false, clip_to_allocation: true });
      actor.set_size(w, h);
      actor.set_position(left, top);
      actor.set_scale(options.mirror ? -box.sx : box.sx, box.sy);
      this.root.add_child(actor);
      const rect = {
        x: monitor.x + left - (options.mirror ? w * box.sx : 0),
        y: monitor.y + top,
        width: w * box.sx,
        height: h * box.sy,
      };
      this.parts.set(name, { actor, rect, draw: create(actor, model, device, box.sy / box.sx) });
    };
    retained('birds', 1980, 422, 940, 380, birdLayer);
    effect('glints', 2320, 1460, 840, 175, (c, s, t) => glints(c, s, t, box.sy / box.sx), 512);
    retained('weatherFX', 1980, 0, rainWidth, rainHeight, weatherLayer);
    retained('stars', 1980, 0, 1860, 818, starLayer);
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
    for (const panel of panels(box, options)) {
      const { part, x, y, w, h, scale } = panel;
      area(part, x, y, w * scale, h * scale, (c) => strip(c, panel, box, model));
    }
    this.syncEffects();
    this.root.connect('notify::mapped', changed);
  }

  syncEffects() {
    const s = this.model.state;
    this.parts.get('birds').actor.visible = s.night < 0.6 && !s.storm;
    const weather = this.parts.get('weatherFX');
    weather.actor.visible = s.rain || s.snow;
    if (!weather.actor.visible && weather.actor.get_n_children()) weather.draw();
    this.parts.get('glints').actor.visible = s.clouds < 0.8;
    this.parts.get('stars').actor.visible = s.night > 0.6 && s.clouds < 0.8;
  }

  exposure(work, windows) {
    const previously = this.visible;
    this.visible = new Set();
    if (!this.root.mapped || !exposed(work, windows)) return;
    for (const [name, { actor, rect, draw }] of this.parts) {
      if (actor.visible && exposed(intersect(rect, work), windows)) {
        this.visible.add(name);
        if (!previously.has(name)) draw();
      }
    }
  }

  repaint(...names) {
    for (const name of names) if (this.visible.has(name)) this.parts.get(name).draw();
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
