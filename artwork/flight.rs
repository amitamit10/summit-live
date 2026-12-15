//! Compile the wing silhouettes once, at art-build time. The same atlas feeds
//! Clutter, the GTK preview and the film. No executable is installed in Shell.
use std::io::{self, Write};

type Point = (f64, f64);
const WIDTH: usize = 96;
const HEIGHT: usize = 64;
const COLUMNS: usize = 8;
const ROWS: usize = 4;
const SAMPLES: usize = 8;

fn cubic(path: &mut Vec<Point>, b: Point, c: Point, d: Point) {
    let a = *path.last().unwrap();
    for i in 1..=32 {
        let t = i as f64 / 32.;
        let u = 1. - t;
        let interpolate = |a: f64, b: f64, c: f64, d: f64| {
            u * u * u * a + 3. * u * u * t * b + 3. * u * t * t * c + t * t * t * d
        };
        path.push((
            interpolate(a.0, b.0, c.0, d.0),
            interpolate(a.1, b.1, c.1, d.1),
        ));
    }
}

// Each wing is an asymmetric tapered brushstroke. Lower the wrist a little
// later than the tip, leaving the head visible through the downstroke.
fn outline(beat: f64) -> Vec<Point> {
    let mut path = vec![(0., 6.)];
    for side in [-1., 1.] {
        let h = -10. - 19. * beat + 3. * side;
        let w = side * (44. - 2. * beat * beat);
        let wrist = -11. - 9. * beat;
        let mut wing = vec![(0., 0.)];
        cubic(
            &mut wing,
            (11. * side, wrist * 0.85),
            (22. * side, wrist - 5.),
            (w, h),
        );
        cubic(
            &mut wing,
            (24. * side, wrist + 1.),
            (15. * side, wrist * 0.73),
            (2. * side, 6.),
        );
        if side < 0. {
            wing.reverse();
        }
        path.extend(wing);
    }
    path.push((0., 6.));
    path
}

// Scan-convert at 8x subpixel resolution and accumulate coverage into a
// monochrome sprite. Both ends of a scanline follow the same half-open rule.
fn render(beat: f64) -> Vec<u8> {
    let path = outline(beat);
    let mut pixels = vec![0_u8; WIDTH * HEIGHT];
    let mut edges = Vec::with_capacity(12);
    for row in 0..HEIGHT * SAMPLES {
        let y = (row as f64 + 0.5) / SAMPLES as f64 - 40.;
        edges.clear();
        for pair in path.windows(2) {
            let ((x0, y0), (x1, y1)) = (pair[0], pair[1]);
            if (y0 > y) != (y1 > y) {
                let x = x0 + (y - y0) * (x1 - x0) / (y1 - y0) + 48.;
                edges.push((x * SAMPLES as f64 - 0.5).ceil() as usize);
            }
        }
        edges.sort_unstable();
        assert!(edges.len() % 2 == 0);
        for pair in edges.chunks_exact(2) {
            for x in pair[0]..pair[1] {
                pixels[(row / SAMPLES) * WIDTH + x / SAMPLES] += 1;
            }
        }
    }
    for value in &mut pixels {
        *value = (*value as usize * 255 / (SAMPLES * SAMPLES)) as u8;
    }
    pixels
}

fn main() -> io::Result<()> {
    let stride = COLUMNS * WIDTH;
    let mut atlas = vec![0u8; stride * HEIGHT * ROWS];
    let poses = COLUMNS * ROWS;
    for n in 0..poses {
        let frame = render(2. * n as f64 / (poses - 1) as f64 - 1.);
        for (y, scan) in frame.chunks_exact(WIDTH).enumerate() {
            let pos = (n / COLUMNS * HEIGHT + y) * stride + n % COLUMNS * WIDTH;
            atlas[pos..pos + WIDTH].copy_from_slice(scan);
        }
    }
    let mut output = io::stdout().lock();
    writeln!(output, "P5\n{} {}\n255", stride, ROWS * HEIGHT)?;
    output.write_all(&atlas)
}

#[test]
fn poses_have_clear_borders_and_solid_interiors() {
    for n in 0..COLUMNS * ROWS {
        let frame = render(2. * n as f64 / (COLUMNS * ROWS - 1) as f64 - 1.);
        assert!(frame.contains(&255));
        for (i, &a) in frame.iter().enumerate() {
            if i % WIDTH < 2 || i % WIDTH >= WIDTH - 2 || i / WIDTH < 2 || i / WIDTH >= HEIGHT - 2 {
                assert_eq!(a, 0);
            }
        }
    }
}
