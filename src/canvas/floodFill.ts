/** Parse "#rrggbb" into [r,g,b]. */
export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/**
 * Scanline flood fill on RGBA pixel data, in place.
 * `tolerance` (0–255) absorbs anti-aliased stroke edges so fills look clean.
 * Returns the number of pixels filled.
 */
export function floodFill(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  sx: number,
  sy: number,
  fill: [number, number, number],
  tolerance = 48,
): number {
  sx = Math.floor(sx);
  sy = Math.floor(sy);
  if (sx < 0 || sy < 0 || sx >= width || sy >= height) return 0;
  const start = (sy * width + sx) * 4;
  const tr = data[start], tg = data[start + 1], tb = data[start + 2];
  const [fr, fg, fb] = fill;
  if (Math.abs(tr - fr) <= 2 && Math.abs(tg - fg) <= 2 && Math.abs(tb - fb) <= 2) return 0;

  const visited = new Uint8Array(width * height);
  const matches = (idx: number) => {
    const o = idx * 4;
    return (
      Math.abs(data[o] - tr) <= tolerance &&
      Math.abs(data[o + 1] - tg) <= tolerance &&
      Math.abs(data[o + 2] - tb) <= tolerance
    );
  };
  const paint = (idx: number) => {
    const o = idx * 4;
    data[o] = fr;
    data[o + 1] = fg;
    data[o + 2] = fb;
    data[o + 3] = 255;
    visited[idx] = 1;
  };

  let count = 0;
  const stack: number[] = [sx, sy];
  while (stack.length) {
    const y = stack.pop()!;
    let x = stack.pop()!;
    let idx = y * width + x;
    while (x >= 0 && !visited[idx] && matches(idx)) {
      x--;
      idx--;
    }
    x++;
    idx++;
    let spanUp = false;
    let spanDown = false;
    while (x < width && !visited[idx] && matches(idx)) {
      paint(idx);
      count++;
      if (y > 0) {
        const up = idx - width;
        const ok = !visited[up] && matches(up);
        if (ok && !spanUp) {
          stack.push(x, y - 1);
          spanUp = true;
        } else if (!ok) spanUp = false;
      }
      if (y < height - 1) {
        const down = idx + width;
        const ok = !visited[down] && matches(down);
        if (ok && !spanDown) {
          stack.push(x, y + 1);
          spanDown = true;
        } else if (!ok) spanDown = false;
      }
      x++;
      idx++;
    }
  }
  // Grow the fill by 1px into anti-aliased edge pixels to avoid halos.
  dilateInto(data, width, height, visited, fill);
  return count;
}

function dilateInto(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  visited: Uint8Array,
  [fr, fg, fb]: [number, number, number],
) {
  const edge: number[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (visited[i]) continue;
      if (
        (x > 0 && visited[i - 1]) ||
        (x < width - 1 && visited[i + 1]) ||
        (y > 0 && visited[i - width]) ||
        (y < height - 1 && visited[i + width])
      )
        edge.push(i);
    }
  }
  for (const i of edge) {
    const o = i * 4;
    // blend 50% to soften rather than overwrite the stroke edge
    data[o] = (data[o] + fr) >> 1;
    data[o + 1] = (data[o + 1] + fg) >> 1;
    data[o + 2] = (data[o + 2] + fb) >> 1;
  }
}
