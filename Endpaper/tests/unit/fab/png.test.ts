// The streaming PNG encoder: decoded here with node:zlib and a filter reversal written for the
// test, every chunk CRC checked, every pixel compared.

import { createInflate, inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { concatParts, createPngEncoder, encodePng, partsToBlob, type PngFilterName } from '../../../src/core/fab/png';
import { prng } from './helpers';

function crcBitwise(data: Uint8Array): number {
  let c = 0xffffffff;
  for (const byte of data) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
}

interface Chunk {
  type: string;
  data: Uint8Array;
}

/** Split a PNG into chunks, checking the signature and every CRC. */
function chunks(png: Uint8Array): Chunk[] {
  expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const out: Chunk[] = [];
  let at = 8;
  while (at < png.length) {
    const length = view.getUint32(at, false);
    const type = String.fromCharCode(...png.subarray(at + 4, at + 8));
    const data = png.subarray(at + 8, at + 8 + length);
    expect(view.getUint32(at + 8 + length, false)).toBe(crcBitwise(png.subarray(at + 4, at + 8 + length)));
    out.push({ type, data });
    at += 12 + length;
  }
  expect(at).toBe(png.length);
  return out;
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

/** Undo the row filters of an inflated image stream (all five PNG filter types). */
function unfilter(raw: Uint8Array, width: number, height: number, channels: number): { pixels: Uint8Array; filters: Set<number> } {
  const row = width * channels;
  expect(raw.length).toBe(height * (row + 1));
  const pixels = new Uint8Array(height * row);
  const filters = new Set<number>();
  for (let y = 0; y < height; y++) {
    const f = raw[y * (row + 1)]!;
    filters.add(f);
    const src = y * (row + 1) + 1;
    const dst = y * row;
    for (let k = 0; k < row; k++) {
      const left = k >= channels ? pixels[dst + k - channels]! : 0;
      const up = y > 0 ? pixels[dst - row + k]! : 0;
      const upLeft = y > 0 && k >= channels ? pixels[dst - row + k - channels]! : 0;
      const predicted = f === 0 ? 0 : f === 1 ? left : f === 2 ? up : f === 3 ? (left + up) >> 1 : paeth(left, up, upLeft);
      pixels[dst + k] = (raw[src + k]! + predicted) & 0xff;
    }
  }
  return { pixels, filters };
}

interface Decoded {
  width: number;
  height: number;
  channels: number;
  pixels: Uint8Array;
  types: string[];
  filters: Set<number>;
  all: Chunk[];
}

function decode(png: Uint8Array): Decoded {
  const all = chunks(png);
  const types = all.map((c) => c.type);
  expect(types[0]).toBe('IHDR');
  expect(types[types.length - 1]).toBe('IEND');
  const header = all[0]!.data;
  const hv = new DataView(header.buffer, header.byteOffset, header.byteLength);
  expect(header.length).toBe(13);
  const width = hv.getUint32(0, false);
  const height = hv.getUint32(4, false);
  expect(header[8]).toBe(8); // bit depth
  expect(header[10]).toBe(0); // compression method
  expect(header[11]).toBe(0); // filter method
  expect(header[12]).toBe(0); // no interlace
  const channels = header[9] === 2 ? 3 : header[9] === 6 ? 4 : 0;
  expect(channels).toBeGreaterThan(0);
  const idat = all.filter((c) => c.type === 'IDAT').map((c) => c.data);
  const raw = inflateSync(concatParts(idat));
  const { pixels, filters } = unfilter(raw, width, height, channels);
  return { width, height, channels, pixels, types, filters, all };
}

function randomPixels(count: number, seed: number): Uint8Array {
  const rnd = prng(seed);
  const out = new Uint8Array(count);
  // Runs and noise mixed, so that filters and compression both have something to do.
  let v = 0;
  for (let i = 0; i < count; i++) {
    if (rnd() < 0.2) v = Math.floor(rnd() * 256);
    out[i] = rnd() < 0.1 ? Math.floor(rnd() * 256) : v;
  }
  return out;
}

/** A picture that can be regenerated row by row, so a large one never has to be held twice. */
function fillRows(buffer: Uint8Array, width: number, channels: number, firstRow: number, rows: number): void {
  let i = 0;
  for (let y = firstRow; y < firstRow + rows; y++) {
    for (let x = 0; x < width; x++) {
      const band = ((x + 3 * y) >> 6) & 7;
      for (let c = 0; c < channels; c++) {
        buffer[i++] = c === 3 ? 255 - ((x ^ y) & 31) : (band * 31 + c * 67 + ((x * 7 + y * 13 + c) % 23)) & 0xff;
      }
    }
  }
}

describe('png encoder', () => {
  it.each([
    ['none', 3], ['sub', 3], ['up', 3], ['none', 4], ['sub', 4], ['up', 4],
  ] as Array<[PngFilterName, 3 | 4]>)('round trip, filter %s, %d channels', async (filter, channels) => {
    const width = 37;
    const height = 23;
    const pixels = randomPixels(width * height * channels, 5 + channels);
    const png = concatParts(await encodePng({ width, height, channels, filter }, pixels));
    const d = decode(png);
    expect(d.width).toBe(width);
    expect(d.height).toBe(height);
    expect(d.channels).toBe(channels);
    expect([...d.filters]).toEqual([{ none: 0, sub: 1, up: 2 }[filter]]);
    expect(Buffer.from(d.pixels).equals(Buffer.from(pixels))).toBe(true);
  });

  it('writes sRGB and pHYs before the image data, and only when asked', async () => {
    const pixels = randomPixels(8 * 8 * 3, 1);
    const full = decode(concatParts(await encodePng({ width: 8, height: 8, channels: 3, dpi: 300 }, pixels)));
    expect(full.types.slice(0, 3)).toEqual(['IHDR', 'sRGB', 'pHYs']);
    expect(full.types.slice(3, -1).every((t) => t === 'IDAT')).toBe(true);
    expect([...full.all[1]!.data]).toEqual([0]);
    const phys = full.all[2]!.data;
    const pv = new DataView(phys.buffer, phys.byteOffset, phys.byteLength);
    // 300 dots per inch is 11811 per metre.
    expect(pv.getUint32(0, false)).toBe(11811);
    expect(pv.getUint32(4, false)).toBe(11811);
    expect(phys[8]).toBe(1);
    // Default filter.
    expect([...full.filters]).toEqual([1]);

    const bare = decode(concatParts(await encodePng({ width: 8, height: 8, channels: 3, srgb: false }, pixels)));
    expect(bare.types.filter((t) => t !== 'IDAT')).toEqual(['IHDR', 'IEND']);
    expect(Buffer.from(bare.pixels).equals(Buffer.from(pixels))).toBe(true);
  });

  it('rows may arrive in any batch size, and the caller may reuse its buffer', async () => {
    const width = 61;
    const height = 200;
    const channels = 3;
    const pixels = randomPixels(width * height * channels, 9);
    for (const filter of ['sub', 'up'] as const) {
      const enc = createPngEncoder({ width, height, channels, filter });
      const scratch = new Uint8Array(width * channels * 31);
      let y = 0;
      let batch = 1;
      while (y < height) {
        const rows = Math.min(batch, height - y);
        const view = scratch.subarray(0, rows * width * channels);
        view.set(pixels.subarray(y * width * channels, (y + rows) * width * channels));
        await enc.write(view);
        scratch.fill(0xaa); // the encoder must have taken its own copy
        y += rows;
        expect(enc.rowsWritten).toBe(y);
        batch = (batch * 3) % 31 || 1;
      }
      const d = decode(concatParts(await enc.finish()));
      expect(Buffer.from(d.pixels).equals(Buffer.from(pixels))).toBe(true);
    }
  });

  it('a large picture fed in batches comes back pixel for pixel', async () => {
    const width = 3000;
    const height = 2600;
    const channels = 3;
    const enc = createPngEncoder({ width, height, channels, dpi: 600 });
    const batchRows = 173;
    const batch = new Uint8Array(batchRows * width * channels);
    for (let y = 0; y < height; y += batchRows) {
      const rows = Math.min(batchRows, height - y);
      fillRows(batch, width, channels, y, rows);
      await enc.write(batch.subarray(0, rows * width * channels));
    }
    const parts = await enc.finish();
    const png = concatParts(parts);
    const d = decode(png);
    expect(d.width).toBe(width);
    expect(d.height).toBe(height);
    const expected = new Uint8Array(width * height * channels);
    fillRows(expected, width, channels, 0, height);
    expect(Buffer.from(d.pixels).equals(Buffer.from(expected))).toBe(true);
    // Many IDAT chunks, none of them copied together, and real compression.
    expect(d.types.filter((t) => t === 'IDAT').length).toBeGreaterThan(1);
    expect(png.length).toBeLessThan(expected.length / 4);
    const blob = partsToBlob(parts);
    expect(blob.size).toBe(png.length);
    expect(blob.type).toBe('image/png');
  });

  it('handles 16000 pixels a side, wide and tall, with alpha', async () => {
    for (const [width, height] of [[16000, 48], [48, 16000]] as const) {
      const channels = 4;
      const enc = createPngEncoder({ width, height, channels, filter: 'up' });
      const rowsPer = Math.max(1, Math.floor(1_000_000 / (width * channels)));
      const batch = new Uint8Array(rowsPer * width * channels);
      for (let y = 0; y < height; y += rowsPer) {
        const rows = Math.min(rowsPer, height - y);
        fillRows(batch, width, channels, y, rows);
        await enc.write(batch.subarray(0, rows * width * channels));
      }
      const d = decode(concatParts(await enc.finish()));
      expect(d.width).toBe(width);
      expect(d.height).toBe(height);
      expect(d.channels).toBe(4);
      const expected = new Uint8Array(width * height * channels);
      fillRows(expected, width, channels, 0, height);
      expect(Buffer.from(d.pixels).equals(Buffer.from(expected))).toBe(true);
    }
  });

  it('refuses partial rows, too many rows, an early finish and a second finish', async () => {
    expect(() => createPngEncoder({ width: 0, height: 4, channels: 3 })).toThrow(RangeError);
    expect(() => createPngEncoder({ width: 4, height: 4, channels: 2 as 3 })).toThrow(RangeError);
    const enc = createPngEncoder({ width: 4, height: 2, channels: 3 });
    await expect(enc.write(new Uint8Array(5))).rejects.toThrow(RangeError);
    await enc.write(new Uint8Array(12));
    await expect(enc.finish()).rejects.toThrow(RangeError);
    await expect(enc.write(new Uint8Array(24))).rejects.toThrow(RangeError);
    await enc.write(new Uint8Array(12));
    const parts = await enc.finish();
    expect(decode(concatParts(parts)).pixels.every((v) => v === 0)).toBe(true);
    await expect(enc.finish()).rejects.toThrow(Error);
    await expect(enc.write(new Uint8Array(12))).rejects.toThrow(Error);
    await expect(encodePng({ width: 4, height: 2, channels: 3 }, new Uint8Array(23))).rejects.toThrow(RangeError);
  });

  // The full size the encoder is meant for takes about a minute and most of a gigabyte of
  // traffic through the compressor; run it on purpose with ENDPAPER_BIG_PNG=1.
  it.skipIf(process.env['ENDPAPER_BIG_PNG'] !== '1')('16000 x 16000, decoded as a stream', async () => {
    const width = 16000;
    const height = 16000;
    const channels = 3;
    const row = width * channels;
    const enc = createPngEncoder({ width, height, channels, dpi: 1200 });
    const rowsPer = 64;
    const batch = new Uint8Array(rowsPer * row);
    for (let y = 0; y < height; y += rowsPer) {
      fillRows(batch, width, channels, y, rowsPer);
      await enc.write(batch);
    }
    const parts = await enc.finish();
    let size = 0;
    for (const part of parts) size += part.length;
    // Check the framing part by part (without joining them), then inflate as a stream and
    // compare row by row.
    const inflate = createInflate();
    const expectedRow = new Uint8Array(row);
    const previous = new Uint8Array(row);
    const current = new Uint8Array(row + 1);
    let filled = 0;
    let y = 0;
    let mismatches = 0;
    const done = new Promise<void>((resolve, reject) => {
      inflate.on('data', (buf: Buffer) => {
        let at = 0;
        while (at < buf.length) {
          const take = Math.min(buf.length - at, row + 1 - filled);
          current.set(buf.subarray(at, at + take), filled);
          filled += take;
          at += take;
          if (filled < row + 1) continue;
          filled = 0;
          const f = current[0]!;
          for (let k = 0; k < row; k++) {
            const left = k >= channels ? previous[k - channels]! : 0;
            // `previous` is being overwritten in place: at index k it still holds the row above.
            const predicted = f === 0 ? 0 : f === 1 ? left : previous[k]!;
            previous[k] = (current[k + 1]! + predicted) & 0xff;
          }
          fillRows(expectedRow, width, channels, y, 1);
          if (!Buffer.from(previous.buffer).equals(Buffer.from(expectedRow.buffer))) mismatches++;
          y++;
        }
      });
      inflate.on('end', resolve);
      inflate.on('error', reject);
    });
    let idat = 0;
    for (let i = 0; i < parts.length; i++) {
      // Each IDAT is four parts: length, type, data, CRC.
      const part = parts[i]!;
      if (part.length === 4 && String.fromCharCode(...part) === 'IDAT') {
        const data = parts[i + 1]!;
        const length = new DataView(parts[i - 1]!.buffer).getUint32(0, false);
        expect(length).toBe(data.length);
        idat++;
        if (!inflate.write(data)) await new Promise<void>((resolve) => inflate.once('drain', resolve));
      }
    }
    inflate.end();
    await done;
    console.log(`16000 x 16000 RGB: ${(size / 1048576).toFixed(1)} MiB in ${idat} IDAT chunks`);
    expect(y).toBe(height);
    expect(mismatches).toBe(0);
  }, 900_000);
});
