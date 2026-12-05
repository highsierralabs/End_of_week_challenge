// A streaming PNG writer (plan T32): 8-bit RGB, rows pushed a band at a time, compressed by the
// browser's `CompressionStream`, so an 8K photo is never held whole and never needs an 8K canvas.
// Format from the PNG specification (W3C, second edition; ISO/IEC 15948:2003): the signature
// (section 5.2), chunks of length, type, data and CRC-32 (5.3), IHDR (11.2.2), IDAT holding one
// zlib stream (10.1), tEXt (11.3.4.3), IEND, and filter type 1, "Sub" (9.2).
//
// The one thing to know before changing anything: `CompressionStream('deflate')` writes the zlib
// format (RFC 1950: a header, the deflate data and an Adler-32), which is exactly what the IDAT
// chunks of a PNG hold between them; 'deflate-raw' would not be. Each piece the compressor hands
// back becomes one IDAT chunk; a decoder joins consecutive IDAT chunks before inflating.

const SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

let table: Uint32Array | null = null;

/** CRC-32 as PNG uses it (specification annex D: polynomial 0xEDB88320, reflected, inverted). */
export function crc32(bytes: Uint8Array): number {
  if (!table) {
    table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = table[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** One chunk: length, type, data, CRC of type and data. */
export function pngChunk(type: string, data: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i) & 0xff;
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

/** Latin-1 bytes of a string, other characters as '?' (tEXt is Latin-1). */
function latin1(text: string): Uint8Array {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    out[i] = c >= 32 && c <= 255 && !(c >= 127 && c < 160) ? c : 63;
  }
  return out;
}

/** The signature, IHDR for 8-bit RGB, and a tEXt chunk per entry (keywords of 1 to 79 characters). */
export function pngHead(width: number, height: number, text: Readonly<Record<string, string>> = {}): Uint8Array<ArrayBuffer>[] {
  const ihdr = new Uint8Array(13);
  const v = new DataView(ihdr.buffer);
  v.setUint32(0, width);
  v.setUint32(4, height);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type: truecolour
  ihdr[10] = 0; // deflate
  ihdr[11] = 0; // adaptive filtering
  ihdr[12] = 0; // no interlace
  const out = [new Uint8Array(SIGNATURE), pngChunk('IHDR', ihdr)];
  for (const [key, value] of Object.entries(text)) {
    const k = latin1(key.slice(0, 79));
    const val = latin1(value.slice(0, 2000));
    const data = new Uint8Array(k.length + 1 + val.length);
    data.set(k, 0);
    data.set(val, k.length + 1);
    out.push(pngChunk('tEXt', data));
  }
  return out;
}

/**
 * Filter RGB rows with the Sub filter: each byte minus the byte one pixel to its left. Writes
 * `rows` scanlines of `width` pixels from `rgb` into `out` (each 1 + 3 width bytes: the filter
 * type, then the bytes).
 */
export function filterRows(rgb: Uint8Array, width: number, rows: number, out: Uint8Array): void {
  const stride = width * 3;
  for (let r = 0; r < rows; r++) {
    const s = r * stride;
    const d = r * (stride + 1);
    out[d] = 1;
    for (let i = 0; i < 3 && i < stride; i++) out[d + 1 + i] = rgb[s + i]!;
    for (let i = 3; i < stride; i++) out[d + 1 + i] = (rgb[s + i]! - rgb[s + i - 3]!) & 0xff;
  }
}

export interface PngWriter {
  /** Add `rows` whole rows (RGB, top first). Resolves when the compressor has taken them. */
  push(rgb: Uint8Array, rows: number): Promise<void>;
  /** End the image; the PNG file. Rejects if fewer rows than the height were pushed. */
  finish(): Promise<Blob>;
  /** Give up, freeing the compressor. */
  abort(): void;
}

/** A writer for a `width` x `height` RGB image, with optional tEXt entries. */
export function createPngWriter(width: number, height: number, text: Readonly<Record<string, string>> = {}): PngWriter {
  const parts: Uint8Array<ArrayBuffer>[] = pngHead(width, height, text);
  const stream = new CompressionStream('deflate');
  const writer = stream.writable.getWriter();
  const reader = stream.readable.getReader();
  let pushed = 0;
  const reading = (async (): Promise<void> => {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      if (value && value.length > 0) parts.push(pngChunk('IDAT', value));
    }
  })();
  // A failure while reading surfaces in `finish`; this keeps it from being reported as unhandled meanwhile.
  reading.catch(() => undefined);
  return {
    async push(rgb, rows) {
      const n = Math.max(0, Math.min(rows, height - pushed));
      if (n === 0) return;
      const filtered = new Uint8Array(n * (width * 3 + 1));
      filterRows(rgb, width, n, filtered);
      pushed += n;
      await writer.write(filtered);
    },
    async finish() {
      if (pushed < height) throw new Error(`The image has ${pushed} of its ${height} rows.`);
      await writer.close();
      await reading;
      parts.push(pngChunk('IEND', new Uint8Array(0)));
      return new Blob(parts, { type: 'image/png' });
    },
    abort() {
      void writer.abort().catch(() => undefined);
      void reader.cancel().catch(() => undefined);
    },
  };
}
