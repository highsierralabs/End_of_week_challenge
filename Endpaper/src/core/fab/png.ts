// A streaming PNG encoder for pictures too large for a canvas (16000 px a side and beyond): rows
// go in a few at a time, compressed chunks come out, and the whole raster is never held at once.

import { crc32 } from './crc32';

export const PngFilter = { none: 0, sub: 1, up: 2 } as const;
export type PngFilterName = keyof typeof PngFilter;

export interface PngOptions {
  readonly width: number;
  readonly height: number;
  /** 3 for 8-bit RGB, 4 for 8-bit RGBA (straight alpha). */
  readonly channels: 3 | 4;
  /** Print resolution, written as a `pHYs` chunk. Omit for none. */
  readonly dpi?: number;
  /** Write an `sRGB` chunk (perceptual intent). Default true. */
  readonly srgb?: boolean;
  /**
   * Row filter, the same for every row. Default 'sub'. Measured on a synthetic 1536 px marbled
   * picture: with paper grain and soft shading, none 5455 KiB, sub 3743, up 3790; with flat inks
   * only, none 228 KiB, sub 235, up 242. So 'sub' for a rendered picture, 'none' for flat colour.
   */
  readonly filter?: PngFilterName;
}

export interface PngEncoder {
  /**
   * Feed whole rows, top to bottom, in any batch size: `rows.length` must be a multiple of
   * `width * channels`. Resolves once the compressor has accepted them, so awaiting it gives
   * back-pressure. The buffer may be reused by the caller afterwards.
   */
  write(rows: Uint8Array): Promise<void>;
  /** Close the stream after the last row. Resolves to the file as a list of parts. */
  finish(): Promise<Uint8Array<ArrayBuffer>[]>;
  /** Rows accepted so far. */
  readonly rowsWritten: number;
}

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10] as const;
/** Filtered bytes handed to the compressor per call; bounds the encoder's own working memory. */
const SLICE_BYTES = 4 << 20;

function typeBytes(type: string): Uint8Array<ArrayBuffer> {
  const t = new Uint8Array(4);
  for (let i = 0; i < 4; i++) t[i] = type.charCodeAt(i);
  return t;
}

function be32(value: number): Uint8Array<ArrayBuffer> {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, value >>> 0, false);
  return b;
}

/** One complete chunk: length, type, data, CRC over type and data. */
function chunk(type: string, data: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length, false);
  out.set(typeBytes(type), 4);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)), false);
  return out;
}

/**
 * Start a PNG. Compression runs through `CompressionStream('deflate')`, which produces the zlib
 * format that `IDAT` wants and exists in current browsers, in workers and in Node.
 */
export function createPngEncoder(opts: PngOptions): PngEncoder {
  const { width, height, channels } = opts;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new RangeError('png: width and height must be positive integers');
  }
  if (channels !== 3 && channels !== 4) throw new RangeError('png: channels must be 3 or 4');
  const filter = PngFilter[opts.filter ?? 'sub'];
  const rowBytes = width * channels;

  const parts: Uint8Array<ArrayBuffer>[] = [];
  const header = new Uint8Array(13);
  const hv = new DataView(header.buffer);
  hv.setUint32(0, width, false);
  hv.setUint32(4, height, false);
  header[8] = 8; // bit depth
  header[9] = channels === 3 ? 2 : 6; // colour type: truecolour, with or without alpha
  parts.push(Uint8Array.from(SIGNATURE), chunk('IHDR', header));
  if (opts.srgb !== false) parts.push(chunk('sRGB', Uint8Array.of(0)));
  if (opts.dpi !== undefined && opts.dpi > 0) {
    const phys = new Uint8Array(9);
    const pv = new DataView(phys.buffer);
    const perMetre = Math.round(opts.dpi / 0.0254);
    pv.setUint32(0, perMetre, false);
    pv.setUint32(4, perMetre, false);
    phys[8] = 1; // unit: metre
    parts.push(chunk('pHYs', phys));
  }

  const stream = new CompressionStream('deflate');
  const writer = stream.writable.getWriter();
  const reader = stream.readable.getReader();
  const idat = typeBytes('IDAT');
  // Each compressed block becomes its own IDAT, wrapped without copying it. The pump runs
  // from the start: without a reader the compressor's queue fills and writes never resolve.
  const pump = (async () => {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      if (value.length === 0) continue;
      const data = value as Uint8Array<ArrayBuffer>;
      parts.push(be32(data.length), idat, data, be32(crc32(data, crc32(idat))));
    }
  })();
  // A failure surfaces through finish(); this keeps it from being an unhandled rejection first.
  pump.catch(() => undefined);

  let rowsWritten = 0;
  let finished = false;
  // The Up filter needs the row above, which may have arrived in an earlier batch.
  let above: Uint8Array | null = filter === PngFilter.up ? new Uint8Array(rowBytes) : null;

  const filterRows = (rows: Uint8Array, from: number, count: number): Uint8Array<ArrayBuffer> => {
    const out = new Uint8Array(count * (rowBytes + 1));
    let o = 0;
    let i = from * rowBytes;
    for (let r = 0; r < count; r++) {
      out[o++] = filter;
      if (filter === PngFilter.none) {
        out.set(rows.subarray(i, i + rowBytes), o);
      } else if (filter === PngFilter.sub) {
        for (let k = 0; k < channels; k++) out[o + k] = rows[i + k]!;
        for (let k = channels; k < rowBytes; k++) out[o + k] = rows[i + k]! - rows[i + k - channels]!;
      } else {
        const up = above!;
        for (let k = 0; k < rowBytes; k++) out[o + k] = rows[i + k]! - up[k]!;
        up.set(rows.subarray(i, i + rowBytes));
      }
      o += rowBytes;
      i += rowBytes;
    }
    return out;
  };

  return {
    get rowsWritten() {
      return rowsWritten;
    },
    async write(rows: Uint8Array): Promise<void> {
      if (finished) throw new Error('png: write after finish');
      if (rows.length % rowBytes !== 0) throw new RangeError('png: rows must be whole rows');
      const count = rows.length / rowBytes;
      if (rowsWritten + count > height) throw new RangeError('png: more rows than the height');
      const perSlice = Math.max(1, Math.floor(SLICE_BYTES / (rowBytes + 1)));
      for (let from = 0; from < count; from += perSlice) {
        const n = Math.min(perSlice, count - from);
        const filtered = filterRows(rows, from, n);
        rowsWritten += n;
        await writer.ready;
        await writer.write(filtered);
      }
    },
    async finish(): Promise<Uint8Array<ArrayBuffer>[]> {
      if (finished) throw new Error('png: finish called twice');
      if (rowsWritten !== height) throw new RangeError(`png: ${rowsWritten} rows written, ${height} expected`);
      finished = true;
      above = null;
      await writer.close();
      await pump;
      parts.push(chunk('IEND', new Uint8Array(0)));
      return parts;
    },
  };
}

/** Encode a whole in-memory raster (`pixels.length === width * height * channels`). */
export async function encodePng(opts: PngOptions, pixels: Uint8Array): Promise<Uint8Array<ArrayBuffer>[]> {
  if (pixels.length !== opts.width * opts.height * opts.channels) {
    throw new RangeError('png: pixel buffer does not match width * height * channels');
  }
  const enc = createPngEncoder(opts);
  await enc.write(pixels);
  return enc.finish();
}

/** Join parts into one buffer (a copy). For very large files hand the parts to `partsToBlob` instead. */
export function concatParts(parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** Wrap parts in a Blob without joining them. */
export function partsToBlob(parts: readonly Uint8Array[], type = 'image/png'): Blob {
  // Blob wants buffers that are not shared; every part made here is a plain one.
  return new Blob(parts.slice() as Uint8Array<ArrayBuffer>[], { type });
}
