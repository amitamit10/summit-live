// Test the union of the window rectangles, including side-by-side tiles.
// Clip to the desktop work area so panels and docks do not keep us awake.
export function intersect(a, b) {
  const x = Math.max(a.x, b.x),
    y = Math.max(a.y, b.y);
  const width = Math.min(a.x + a.width, b.x + b.width) - x;
  const height = Math.min(a.y + a.height, b.y + b.height) - y;
  return width > 0 && height > 0 ? { x, y, width, height } : null;
}

export function exposed(area, windows) {
  if (!area) return false;
  let open = [area];
  for (const window of windows) {
    const next = [];
    for (const r of open) {
      const hit = intersect(r, window);
      if (!hit) {
        next.push(r);
        continue;
      }
      const right = hit.x + hit.width,
        bottom = hit.y + hit.height;
      if (r.x < hit.x) next.push({ ...r, width: hit.x - r.x });
      if (r.x + r.width > right) next.push({ ...r, x: right, width: r.x + r.width - right });
      if (r.y < hit.y) next.push({ ...hit, y: r.y, height: hit.y - r.y });
      if (r.y + r.height > bottom)
        next.push({ ...hit, y: bottom, height: r.y + r.height - bottom });
    }
    if (!next.length) return false;
    // Bound the work for unusually complex stacks. A false positive is safe.
    if (next.length > 64) return true;
    open = next;
  }
  return true;
}
