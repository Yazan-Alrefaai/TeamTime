// Reads the pixels of a PNG from the browser, to check colours as they really appear: over a gradient, half see-through
// or beside a picture.

import { inflateSync } from 'node:zlib';

/** `png` is 8 bits a colour and not interlaced, as browsers make them. `at(x, y)` gives [red, green, blue]. */
export function pixels(png) {
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  const size = png[25] === 6 ? 4 : 3;
  const parts = [];
  for (let i = 8; i < png.length;) {
    const length = png.readUInt32BE(i);
    if (png.toString('latin1', i + 4, i + 8) === 'IDAT') parts.push(png.subarray(i + 8, i + 8 + length));
    i += length + 12;
  }
  const raw = inflateSync(Buffer.concat(parts));
  const line = width * size;
  const out = Buffer.alloc(line * height);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (line + 1)];
    for (let x = 0; x < line; x += 1) {
      const left = x >= size ? out[y * line + x - size] : 0;
      const up = y ? out[(y - 1) * line + x] : 0;
      const corner = y && x >= size ? out[(y - 1) * line + x - size] : 0;
      let guess = 0;
      if (filter === 1) guess = left;
      else if (filter === 2) guess = up;
      else if (filter === 3) guess = (left + up) >> 1;
      else if (filter === 4) {
        const [a, b, c] = [Math.abs(up - corner), Math.abs(left - corner), Math.abs(left + up - 2 * corner)];
        if (a <= b && a <= c) guess = left;
        else guess = b <= c ? up : corner;
      }
      out[y * line + x] = raw[y * (line + 1) + 1 + x] + guess;
    }
  }
  return { width, height, at: (x, y) => [...out.subarray(y * line + x * size, y * line + x * size + 3)] };
}

const light = ([r, g, b]) => [r, g, b]
  .map((c) => c / 255)
  .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);

/** The contrast between two colours, from 1 to 21, as the accessibility guidelines (WCAG) define it. */
export function contrast(a, b) {
  const [dark, bright] = [light(a), light(b)].sort((x, y) => x - y);
  return (bright + 0.05) / (dark + 0.05);
}

/** A colour with some transparency over another one. */
export const over = (color, alpha, below) => color.map((c, i) => c * alpha + below[i] * (1 - alpha));
