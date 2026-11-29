// A store-only ZIP writer: bundles the exported files into one download without a compression
// dependency. The payloads (PNG, STL, SVG text) are either compressed already or small.

import { crc32 } from './crc32';

export interface ZipEntry {
  /** Path inside the archive, with `/` separators. Stored as UTF-8. */
  readonly name: string;
  /** File content: bytes, a list of byte parts (used as they are, never joined), or text. */
  readonly data: Uint8Array | readonly Uint8Array[] | string;
}

/**
 * The timestamp written when the caller gives none. Fixed, so the same files always produce the
 * same bytes; it is the earliest date the format can express.
 */
export const ZIP_EPOCH = /* @__PURE__ */ new Date(Date.UTC(1980, 0, 1, 0, 0, 0));

const MAX32 = 0xffffffff;

/**
 * Build the archive as a list of parts. The entries' own byte arrays are reused, not copied, so
 * a large picture costs no second buffer: hand the result to `new Blob(parts)`.
 * The date's UTC fields are stored (ZIP times carry no zone). Throws on an empty or duplicate
 * name, on more than 65535 entries, and when the archive would pass 4 GiB (there is no ZIP64).
 */
export function zipStoreParts(files: readonly ZipEntry[], date: Date = ZIP_EPOCH): Uint8Array[] {
  if (files.length > 0xffff) throw new RangeError('zipStore: more than 65535 entries');
  const year = date.getUTCFullYear();
  if (year < 1980 || year > 2107) throw new RangeError('zipStore: date outside 1980..2107');
  const dosTime = (date.getUTCHours() << 11) | (date.getUTCMinutes() << 5) | (date.getUTCSeconds() >> 1);
  const dosDate = ((year - 1980) << 9) | ((date.getUTCMonth() + 1) << 5) | date.getUTCDate();

  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  const seen = new Set<string>();
  let offset = 0;
  let centralSize = 0;

  for (const file of files) {
    if (file.name.length === 0) throw new RangeError('zipStore: empty entry name');
    if (seen.has(file.name)) throw new RangeError(`zipStore: duplicate entry name ${file.name}`);
    seen.add(file.name);
    const name = encoder.encode(file.name);
    if (name.length > 0xffff) throw new RangeError('zipStore: entry name too long');
    const chunks: readonly Uint8Array[] =
      typeof file.data === 'string' ? [encoder.encode(file.data)]
      : file.data instanceof Uint8Array ? [file.data]
      : file.data;
    let size = 0;
    let crc = 0;
    for (const chunk of chunks) {
      size += chunk.length;
      crc = crc32(chunk, crc);
    }
    if (size > MAX32 || offset > MAX32) throw new RangeError('zipStore: archive exceeds 4 GiB');

    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true); // version needed to extract
    lv.setUint16(6, 0x0800, true); // bit 11: the name is UTF-8
    lv.setUint16(8, 0, true); // method 0: stored
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, name.length, true);
    lv.setUint16(28, 0, true);
    local.set(name, 30);

    const entry = new Uint8Array(46 + name.length);
    const cv = new DataView(entry.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true); // version made by
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, name.length, true);
    cv.setUint16(30, 0, true); // extra length
    cv.setUint16(32, 0, true); // comment length
    cv.setUint16(34, 0, true); // disk number
    cv.setUint16(36, 0, true); // internal attributes
    cv.setUint32(38, 0, true); // external attributes
    cv.setUint32(42, offset, true);
    entry.set(name, 46);

    parts.push(local);
    for (const chunk of chunks) if (chunk.length > 0) parts.push(chunk);
    central.push(entry);
    offset += local.length + size;
    centralSize += entry.length;
  }
  if (offset > MAX32 || offset + centralSize > MAX32) throw new RangeError('zipStore: archive exceeds 4 GiB');

  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  for (const entry of central) parts.push(entry);
  parts.push(end);
  return parts;
}

/** The archive as one buffer. For very large payloads prefer `zipStoreParts`. */
export function zipStore(files: readonly ZipEntry[], date: Date = ZIP_EPOCH): Uint8Array<ArrayBuffer> {
  const parts = zipStoreParts(files, date);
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
