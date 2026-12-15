//! Alternative per-frame rasterizer for the weather comparison. This module
//! runs only in the benchmark, with no imports, allocator or OS access.
#![no_std]

#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    core::arch::wasm32::unreachable()
}

const WIDTH: usize = 465;
const HEIGHT: usize = 420;
const PIXELS: usize = WIDTH * HEIGHT;
const COUNT: usize = 310;
static mut OUTPUT: [u32; PIXELS] = [0; PIXELS];
static mut SEEDS: [[f32; 3]; COUNT] = [[0.0; 3]; COUNT];

#[no_mangle]
pub extern "C" fn seeds() -> *const [f32; 3] {
    core::ptr::addr_of!(SEEDS).cast()
}

fn white(data: &mut [u32; PIXELS], x: i32, y: i32, alpha: f32) {
    if x >= 0 && x < WIDTH as i32 && y >= 0 && y < HEIGHT as i32 {
        let i = y as usize * WIDTH + x as usize;
        data[i] = data[i].max(0x01010101 * (alpha.clamp(0., 255.) as u32));
    }
}

fn frac(n: f32) -> f32 {
    n - (n as i32 as f32)
}

#[no_mangle]
pub extern "C" fn frame(
    phase: f32,
    drift: f32,
    far: f32,
    near: f32,
    snow: bool,
    storm: bool,
) -> *const u32 {
    // SAFETY: single-threaded Wasm with no imports cannot reenter this
    // function. The host initializes SEEDS before the first invocation and
    // consumes the returned pixels synchronously before the next frame.
    let field = unsafe { &mut *core::ptr::addr_of_mut!(OUTPUT) };
    let seeds = unsafe { &*core::ptr::addr_of!(SEEDS) };
    field.fill(0);
    let count = if storm { COUNT } else { 188 };
    for (i, &[v, u, r]) in seeds.iter().take(count).enumerate() {
        let front = i >= count * 55 / 100;
        let speed = if snow {
            if front {
                2.
            } else {
                1.
            }
        } else if front {
            6.
        } else {
            4.
        };
        let slope = drift * if front { 1. } else { 0.78 };
        let y = frac(v + phase * speed) * HEIGHT as f32;
        let sway = if front { near } else { far };
        let x = frac(u + 1. + (y * slope + sway) / WIDTH as f32) * WIDTH as f32;
        if snow {
            let radius = r * if front { 2.35 / 4. } else { 1.6 / 4. };
            for i in -2..=3 {
                let px = i + x as i32;
                for j in -2..=3 {
                    let py = j + y as i32;
                    let dx = x - px as f32;
                    let dy = y - py as f32;
                    let a =
                        (0.5 + (radius * radius - dx * dx - dy * dy) / (2. * radius)).clamp(0., 1.);
                    white(field, px, py, a * if front { 232. } else { 162. });
                }
            }
        } else {
            let alpha = if front { 160. } else { 79. };
            let length = if front { 12 } else { 9 };
            for i in 0..length {
                let center = x + slope * i as f32;
                let ix = center as i32;
                let a = (center - ix as f32) * alpha;
                white(field, ix, y as i32 + i, alpha - a);
                white(field, ix + 1, y as i32 + i, a);
            }
        }
    }
    field.as_ptr()
}
