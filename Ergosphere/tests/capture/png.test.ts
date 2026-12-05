// The PNG writer (plan T32): its files decode back to the pixels given, with valid CRCs, using
// Node's own zlib as the independent decoder.
import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { crc32, createPngWriter, filterRows } from '../../src/capture/png';

interface Chunk { type: string; data: Uint8Array; crcOk: boolean }

function chunks(file: Uint8Array): Chunk[] {
  const out: Chunk[] = [];
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  let p = 8;
  while (p < file.length) {
    const len = view.getUint32(p);
    const type = String.fromCharCode(...file.subarray(p + 4, p + 8));
    const data = file.subarray(p + 8, p + 8 + len);
    const crc = view.getUint32(p + 8 + len);
    out.push({ type, data, crcOk: crc === crc32(file.subarray(p + 4, p + 8 + len)) });
    p += 12 + len;
  }
  return out;
}

/** Undo the filters of a decoded 8-bit RGB image (PNG specification section 9.2, all five). */
function unfilter(raw: Uint8Array, width: number, height: number): Uint8Array {
  const stride = width * 3;
  const out = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)]!;
    for (let i = 0; i < stride; i++) {
      const x = raw[y * (stride + 1) + 1 + i]!;
      const a = i >= 3 ? out[y * stride + i - 3]! : 0;
      const b = y > 0 ? out[(y - 1) * stride + i]! : 0;
      const c = i >= 3 && y > 0 ? out[(y - 1) * stride + i - 3]! : 0;
      let pred = 0;
      if (f === 1) pred = a;
      else if (f === 2) pred = b;
      else if (f === 3) pred = (a + b) >> 1;
      else if (f === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        pred = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      out[y * stride + i] = (x + pred) & 0xff;
    }
  }
  return out;
}

describe('crc32', () => {
  it('matches the standard check value', () => {
    // The CRC-32 check value of the ASCII string "123456789" is 0xCBF43926 (the catalogue of
    // parametrised CRC algorithms, CRC-32/ISO-HDLC, the CRC that PNG specifies in its annex D).
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });
  it('gives the known CRC of an IEND chunk', () => {
    // Every PNG ends with the same 12 bytes: 0000 0000 4945 4E44 AE42 6082.
    expect(crc32(new TextEncoder().encode('IEND'))).toBe(0xae426082);
  });
});

describe('createPngWriter', () => {
  it('writes a file that decodes to the same pixels, pushed in uneven bands', async () => {
    const width = 37;
    const height = 23;
    const rgb = new Uint8Array(width * height * 3);
    for (let i = 0; i < rgb.length; i++) rgb[i] = (i * 7919 + (i >> 5) * 13) & 0xff;
    const writer = createPngWriter(width, height, { Title: 'TON 618', Comment: 'a test' });
    let y = 0;
    for (const rows of [5, 1, 10, 7]) {
      await writer.push(rgb.subarray(y * width * 3, (y + rows) * width * 3), rows);
      y += rows;
    }
    const file = new Uint8Array(await (await writer.finish()).arrayBuffer());
    expect([...file.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    const list = chunks(file);
    expect(list.every((c) => c.crcOk)).toBe(true);
    expect(list[0]!.type).toBe('IHDR');
    expect(list[list.length - 1]!.type).toBe('IEND');
    const ihdr = new DataView(list[0]!.data.buffer, list[0]!.data.byteOffset, 13);
    expect([ihdr.getUint32(0), ihdr.getUint32(4), list[0]!.data[8], list[0]!.data[9]]).toEqual([width, height, 8, 2]);
    const text = list.filter((c) => c.type === 'tEXt').map((c) => new TextDecoder('latin1').decode(c.data));
    expect(text).toEqual(['Title\u0000TON 618', 'Comment\u0000a test']);
    const idat = list.filter((c) => c.type === 'IDAT');
    const joined = new Uint8Array(idat.reduce((n, c) => n + c.data.length, 0));
    let p = 0;
    for (const c of idat) { joined.set(c.data, p); p += c.data.length; }
    const decoded = unfilter(new Uint8Array(inflateSync(joined)), width, height);
    expect(decoded).toEqual(rgb);
  });

  it('refuses to finish an image with rows missing', async () => {
    const writer = createPngWriter(4, 4);
    await writer.push(new Uint8Array(4 * 2 * 3), 2);
    await expect(writer.finish()).rejects.toThrow(/2 of its 4 rows/);
  });
});

describe('filterRows', () => {
  it('writes the Sub filter: each byte minus the one a pixel to its left', () => {
    const out = new Uint8Array(1 + 6);
    filterRows(new Uint8Array([10, 20, 30, 5, 25, 40]), 2, 1, out);
    expect([...out]).toEqual([1, 10, 20, 30, 251, 5, 10]);
  });
});
