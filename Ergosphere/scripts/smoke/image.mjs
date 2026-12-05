// PURPOSE: Pictures for the smoke test and the capture scripts: fetch a frame the page drew
//          through window.ergosphere.capture, measure it, and write it as a PNG. The
//          measurements are deliberately written here and not imported from src/: the smoke
//          test should not share code with what it tests.
// USAGE:   import { captureFrame, measureDark, brightness, encodePng } from './smoke/image.mjs';
// OUTPUT:  none of its own.
// VERSION HISTORY:
//   1.0  2026-12-04  Initial release.
//
// The one thing to know before changing anything: a frame is RGBA, 8 bits, top row first,
// after tone mapping (CapturedFrame in src/contracts/hook.ts). "Left" and "right" below are
// the picture's, as a visitor sees it.
import { crc32, deflateSync } from 'node:zlib';

/**
 * Have the page draw one frame at exactly this size and bring it to Node.
 * Returns { width, height, badTexels, data } with `data` a Buffer of 4 * width * height bytes.
 */
export async function captureFrame(page, width, height) {
  const got = await page.evaluate(async ([w, h]) => {
    const f = await window.ergosphere.capture(w, h);
    // Base64 in pieces: one String.fromCharCode call cannot take millions of arguments.
    const bytes = new Uint8Array(f.data.buffer, f.data.byteOffset, f.data.byteLength);
    let text = '';
    for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return { width: f.width, height: f.height, badTexels: f.badTexels, b64: btoa(text) };
  }, [width, height]);
  return { width: got.width, height: got.height, badTexels: got.badTexels, data: Buffer.from(got.b64, 'base64') };
}

/** The brightest channel of pixel `i`. */
const peakOf = (data, i) => Math.max(data[4 * i], data[4 * i + 1], data[4 * i + 2]);

/**
 * The connected dark region that holds the seed (default: the middle of the picture): its
 * area in pixels, the diameter of the circle of that area, its box and its centre. A pixel is
 * dark when no channel is above `threshold`. `clipped` says the region reaches the edge, so its
 * size is only a lower bound. `found` is false when the seed and its surroundings are lit.
 */
export function measureDark(frame, options = {}) {
  const { width: w, height: h, data } = frame;
  const threshold = options.threshold ?? 8;
  const seedX = Math.floor(options.seedX ?? w / 2);
  const seedY = Math.floor(options.seedY ?? h / 2);
  const search = Math.floor(options.search ?? Math.min(w, h) / 16);
  const dark = (i) => peakOf(data, i) <= threshold;
  let seed = -1;
  // The seed itself, or else the nearest dark pixel in a small square about it.
  for (let r = 0; r <= search && seed < 0; r++) {
    for (let dy = -r; dy <= r && seed < 0; dy++) {
      for (let dx = -r; dx <= r && seed < 0; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = seedX + dx;
        const y = seedY + dy;
        if (x >= 0 && x < w && y >= 0 && y < h && dark(y * w + x)) seed = y * w + x;
      }
    }
  }
  if (seed < 0) return { found: false, area: 0, diameter: 0, width: 0, height: 0, centerX: 0, centerY: 0, clipped: false };
  const seen = new Uint8Array(w * h);
  const stack = new Int32Array(w * h);
  let top = 0;
  stack[top++] = seed;
  seen[seed] = 1;
  let area = 0;
  let sumX = 0;
  let sumY = 0;
  let minX = w;
  let maxX = -1;
  let minY = h;
  let maxY = -1;
  const push = (i) => { if (!seen[i] && dark(i)) { seen[i] = 1; stack[top++] = i; } };
  while (top > 0) {
    const i = stack[--top];
    const x = i % w;
    const y = (i - x) / w;
    area++;
    sumX += x + 0.5;
    sumY += y + 0.5;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (x > 0) push(i - 1);
    if (x < w - 1) push(i + 1);
    if (y > 0) push(i - w);
    if (y < h - 1) push(i + w);
  }
  return {
    found: true,
    area,
    diameter: 2 * Math.sqrt(area / Math.PI),
    width: maxX - minX + 1,
    height: maxY - minY + 1,
    centerX: sumX / area,
    centerY: sumY / area,
    clipped: minX === 0 || minY === 0 || maxX === w - 1 || maxY === h - 1,
  };
}

/**
 * How bright a rectangle of the picture is (default: all of it): the mean and the largest of
 * each pixel's brightest channel (0 to 255), and the shares of pixels that are black (at or
 * under `blackAt`) and saturated (every channel at 255).
 */
export function brightness(frame, box = {}, blackAt = 2) {
  const { width: w, height: h, data } = frame;
  const x0 = Math.max(0, Math.floor(box.x0 ?? 0));
  const y0 = Math.max(0, Math.floor(box.y0 ?? 0));
  const x1 = Math.min(w, Math.ceil(box.x1 ?? w));
  const y1 = Math.min(h, Math.ceil(box.y1 ?? h));
  let sum = 0;
  let max = 0;
  let black = 0;
  let saturated = 0;
  let count = 0;
  let peakX = x0;
  let peakY = y0;
  let peakSum = -1;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = y * w + x;
      const v = peakOf(data, i);
      const total = data[4 * i] + data[4 * i + 1] + data[4 * i + 2];
      sum += v;
      if (v > max) max = v;
      if (v <= blackAt) black++;
      if (total === 765) saturated++;
      if (total > peakSum) { peakSum = total; peakX = x; peakY = y; }
      count++;
    }
  }
  const n = Math.max(1, count);
  return { mean: sum / n, max, black: black / n, saturated: saturated / n, pixels: count, peakX, peakY };
}

/**
 * Centre of light of the pixels brighter than `floor` inside a box: where a star's image is,
 * to a fraction of a pixel. Null when nothing in the box is that bright.
 */
export function centreOfLight(frame, box, floor) {
  const { width: w, height: h, data } = frame;
  let sum = 0;
  let sx = 0;
  let sy = 0;
  for (let y = Math.max(0, box.y0); y < Math.min(h, box.y1); y++) {
    for (let x = Math.max(0, box.x0); x < Math.min(w, box.x1); x++) {
      const i = y * w + x;
      const v = data[4 * i] + data[4 * i + 1] + data[4 * i + 2];
      if (v <= floor) continue;
      sum += v;
      sx += v * (x + 0.5);
      sy += v * (y + 0.5);
    }
  }
  return sum > 0 ? { x: sx / sum, y: sy / sum } : null;
}

/** A PNG file (8-bit RGBA, no interlace) from a frame's bytes. */
export function encodePng(width, height, rgba) {
  const chunk = (type, body) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(body.length, 0);
    head.write(type, 4, 'latin1');
    const tail = Buffer.alloc(4);
    tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])) >>> 0, 0);
    return Buffer.concat([head, body, tail]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  // Each row is one filter byte (0: none) and then its pixels.
  const rows = Buffer.alloc((4 * width + 1) * height);
  for (let y = 0; y < height; y++) {
    Buffer.from(rgba.buffer, rgba.byteOffset + 4 * width * y, 4 * width).copy(rows, (4 * width + 1) * y + 1);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows, { level: 6 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
