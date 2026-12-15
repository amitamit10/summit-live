import Cairo from 'cairo';
import Pango from 'gi://Pango';
import PangoCairo from 'gi://PangoCairo';
import { paint } from './sky.js';

// Resolve text through Pango for locale-specific dates, numerals and fallback fonts.
export function type(c, x, y, value, size, weight, color, maxWidth = Infinity, right = false) {
  const layout = PangoCairo.create_layout(c);
  layout.get_context().set_round_glyph_positions(false);
  const font = new Pango.FontDescription();
  font.set_family('Lato, Cantarell, Sans');
  font.set_weight(weight);
  font.set_absolute_size(size * Pango.SCALE);
  layout.set_font_description(font);
  layout.set_single_paragraph_mode(true);
  layout.set_text(String(value), -1);
  let width = layout.get_size()[0] / Pango.SCALE;
  if (width > maxWidth) {
    font.set_absolute_size(size * Math.max(0.78, (0.98 * maxWidth) / width) * Pango.SCALE);
    layout.set_font_description(font);
    layout.set_width(maxWidth * Pango.SCALE);
    layout.set_ellipsize(Pango.EllipsizeMode.END);
    width = layout.get_size()[0] / Pango.SCALE;
  }
  paint(c, color);
  c.moveTo(
    x - (right === 'center' ? width / 2 : right ? width : 0),
    y - layout.get_baseline() / Pango.SCALE,
  );
  PangoCairo.show_layout(c, layout);
  return width;
}

export function bar(c, x, y, w, h, col, opacity = 1) {
  if (w <= 0) return;
  paint(c, col, opacity);
  c.rectangle(x, y, w, h);
  c.fill();
}

export function symbol(c, x, y, name, color, size = 1) {
  c.save();
  c.newPath();
  c.translate(x, y);
  c.scale(size, size);
  paint(c, color);
  c.setLineWidth(4);
  c.setLineCap(Cairo.LineCap.ROUND);
  c.setLineJoin(Cairo.LineJoin.ROUND);
  const line = (...p) => {
    c.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
    c.stroke();
  };
  if (name === 'rise' || name === 'set') {
    c.arc(0, 4, 14, Math.PI, 2 * Math.PI);
    c.stroke();
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI) / 4;
      line(Math.cos(a) * 20, 4 - Math.sin(a) * 20, Math.cos(a) * 25, 4 - Math.sin(a) * 25);
    }
    line(-26, 11, 26, 11);
    line(-12, 19, 12, 19);
  } else if (name === 'weather') {
    c.arc(0, -5, 16, 0, 2 * Math.PI);
    c.stroke();
    c.arc(0, -5, 4, 0, 2 * Math.PI);
    c.fill();
    line(-12, 7, 0, 23, 12, 7);
  } else if (name === 'github') {
    for (const [a, b] of [
      [-12, -13],
      [-12, 15],
      [13, -11],
    ]) {
      c.arc(a, b, 5, 0, Math.PI * 2);
      c.stroke();
    }
    line(-12, -8, -12, 10);
    line(13, -6, 13, 0, 7, 6, 0, 6);
  } else if (name === 'feel') {
    c.arc(0, 10, 12, -Math.PI / 4, (5 * Math.PI) / 4);
    c.lineTo(-8.5, -15);
    c.arc(0, -15, 8.5, Math.PI, 2 * Math.PI);
    c.closePath();
    c.stroke();
    line(0, -6, 0, 11);
    c.arc(0, 10, 5, 0, 2 * Math.PI);
    c.fill();
  } else if (name === 'humidity') {
    c.moveTo(0, -24);
    c.curveTo(4, -15, 16, -5, 16, 6);
    c.arc(0, 6, 16, 0, Math.PI);
    c.curveTo(-16, -5, -4, -15, 0, -24);
    c.stroke();
    c.arc(0, 6, 8, Math.PI / 2, Math.PI);
    c.stroke();
  } else if (name === 'uv') {
    c.arc(0, 0, 12, 0, Math.PI * 2);
    c.stroke();
    for (let i = 0; i < 8; i++) {
      c.rotate(Math.PI / 4);
      line(0, -19, 0, -24);
    }
  } else if (name === 'gust') {
    for (const [length, y, up] of [
      [1, -9, true],
      [16, 0, true],
      [8, 9, false],
    ]) {
      c.moveTo(-23, y);
      c.lineTo(length, y);
      if (up) c.arcNegative(length, y - 7, 7, Math.PI / 2, -Math.PI);
      else c.arc(length, y + 7, 7, -Math.PI / 2, Math.PI);
      c.stroke();
    }
  } else if (name === 'charge') {
    c.moveTo(2, -21);
    c.lineTo(-13, 2);
    c.lineTo(-2, 2);
    c.lineTo(-6, 18);
    c.lineTo(12, -5);
    c.lineTo(1, -5);
    c.closePath();
    c.fill();
  }
  c.restore();
}
