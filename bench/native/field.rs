//! Standalone native alternative to the retained weather actors. Runs in a
//! disposable Shell benchmark only. The extension does not load native code.
use std::f64::consts::TAU;
use std::ffi::c_void;
use std::sync::OnceLock;

type Context = *mut c_void;
#[link(name = "cairo")]
extern "C" {
    fn cairo_set_source_rgba(c: Context, r: f64, g: f64, b: f64, a: f64);
    fn cairo_set_line_width(c: Context, width: f64);
    fn cairo_new_sub_path(c: Context);
    fn cairo_arc(c: Context, x: f64, y: f64, r: f64, start: f64, end: f64);
    fn cairo_move_to(c: Context, x: f64, y: f64);
    fn cairo_line_to(c: Context, x: f64, y: f64);
    fn cairo_stroke(c: Context);
    fn cairo_fill(c: Context);
}

// Same positions, sizes, parallax, wind and phase as motion.js.
fn rand(i: usize) -> f64 {
    let v = (i as f64 * 137.34 + 3.75).sin() * 76543.3;
    v - v.floor()
}
const W: f64 = 1860.;
const H: f64 = 1680.;
static DROPS: OnceLock<[[f64; 3]; 310]> = OnceLock::new();

/// # Safety
/// The caller supplies a valid borrowed cairo_t for this synchronous draw.
/// Nothing in the module stores a pointer or owns the target surface.
#[no_mangle]
pub unsafe extern "C" fn summit_rain_draw(c: Context, t: f64, drift: f64, snow: i32, storm: i32) {
    if c.is_null() {
        return;
    }
    let snow = snow != 0;
    let count = if storm != 0 { 310 } else { 188 };
    let split = count * 55 / 100;
    let drops = DROPS.get_or_init(|| {
        std::array::from_fn(|i| [rand(i + 48) * W, rand(i + 12), rand(i) * 2. + 2.2])
    });
    for (depth, range) in [(false, 0..split), (true, split..count)] {
        let d = if depth { drift } else { drift * 0.78 };
        let length = if depth { 48. } else { 34. };
        let cycles = match (snow, depth) {
            (true, true) => 2.,
            (true, false) => 1.,
            (false, true) => 6.,
            _ => 4.,
        };
        let alpha = (if snow { 0.91 } else { 0.68 }) * (if depth { 1. } else { 0.7 });
        let sway = (if depth { 12. } else { 6. })
            * (if snow {
                if depth {
                    4.
                } else {
                    5.
                }
            } else {
                1.
            })
            * (2. * t + if depth { 3.2 } else { 0. }).sin();
        cairo_set_source_rgba(c, 252. / 255., 253. / 255., 1., alpha);
        cairo_set_line_width(c, if depth { 3.7 } else { 2.6 });
        let travel = t / TAU * cycles;
        for &[u, v, r] in &drops[range] {
            let y = (v + travel).fract() * H;
            let point = |y: f64| {
                let x = (u + y * d + sway).rem_euclid(W);
                let emit = |x: f64| {
                    if snow {
                        cairo_new_sub_path(c);
                        cairo_arc(c, x, y, r * (if depth { 2.35 } else { 1.6 }), 0., TAU);
                    } else {
                        cairo_move_to(c, x, y);
                        cairo_line_to(c, x + length * d, y + length);
                    }
                };
                emit(x);
                if x < length {
                    emit(x + W);
                }
                if x > W - length {
                    emit(x - W);
                }
            };
            point(y);
            if y > H - length {
                point(y - H);
            }
            if y < 12. && snow {
                point(y + H);
            }
        }
        if snow {
            cairo_fill(c);
        } else {
            cairo_stroke(c);
        }
    }
}
