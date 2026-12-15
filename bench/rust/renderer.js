// Only the weather actor changes. Reuse a single Wasm instance, pixel buffer
// and Cogl texture. This file is never part of the installed extension.
import GLib from 'gi://GLib';
import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import { drops, rainWidth, rainHeight } from './motion.js';

export function weatherLayer(group, model) {
  let engine, texture, pixels;
  const w = rainWidth / 4;
  const h = rainHeight / 4;
  return () => {
    const { state: s, phase: t } = model;
    if (!s.rain && !s.snow) return;
    if (!engine) {
      const bytes = GLib.file_get_contents(model.art.path + '/field.wasm')[1];
      engine = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
      new Float32Array(engine.memory.buffer, engine.seeds(), drops.length * 3).set(
        drops.flatMap((p) => p.slice(0, 3)),
      );
      const context = Clutter.get_default_backend().get_cogl_context();
      texture = Cogl.Texture2D.new_with_size(context, w, h);
      group.set_content(Clutter.TextureContent.new_from_texture(texture, null));
    }
    const amplitude = s.snow ? [30, 48] : [6, 12];
    const offset = engine.frame(
      t / (2 * Math.PI),
      0.008 * Math.min(s.wind, 65) * s.drift,
      amplitude[0] * Math.sin(t * 2),
      amplitude[1] * Math.sin(t * 2 + 3.2),
      s.snow,
      s.storm,
    );
    pixels ??= new Uint8Array(engine.memory.buffer, offset, w * h * 4);
    if (!texture.set_data(Cogl.PixelFormat.RGBA_8888_PRE, w * 4, pixels, 0))
      throw Error('Weather upload failed');
    group.queue_redraw();
  };
}
