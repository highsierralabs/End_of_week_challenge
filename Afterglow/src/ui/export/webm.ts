// Writes the length into a WebM file made by MediaRecorder. The recorder streams its output and
// cannot know the length when it writes the header, so the Segment Info carries no Duration
// element; players then show no length and cannot seek until they have read to the end. This
// adds the Duration (EBML id 0x4489, a float in TimecodeScale units) to the Segment Info.
//
// Before changing: only the first part of the file is touched (the caller passes the head and
// appends the rest unchanged), which is safe only because the Segment's size is unknown or is
// rewritten here, and because no SeekHead or Cues point at byte offsets after the Info. So the
// whole run of top-level elements from the Segment's start to its first Cluster is read before
// anything is written: a SeekHead or Cues anywhere in it, an element of unknown size, or a head
// that ends before the first Cluster leaves the file alone (null), as does anything unexpected.

const ID_EBML = 0x1a45dfa3;
const ID_SEGMENT = 0x18538067;
const ID_SEEKHEAD = 0x114d9b74;
const ID_INFO = 0x1549a966;
const ID_TIMECODE_SCALE = 0x2ad7b1;
const ID_DURATION = 0x4489;
const ID_CLUSTER = 0x1f43b675;
const ID_CUES = 0x1c53bb6b;

interface Vint {
  /** The value with the length marker removed (sizes), or kept (ids). */
  value: number;
  length: number;
  /** All value bits set: an element of unknown size. */
  unknown: boolean;
}

/** Read a variable-length integer at `pos`; null past the end or on a malformed first byte. */
export function readVint(bytes: Uint8Array, pos: number, keepMarker = false): Vint | null {
  if (pos >= bytes.length) return null;
  const first = bytes[pos]!;
  let length = 1;
  while (length <= 8 && (first & (0x80 >> (length - 1))) === 0) length++;
  if (length > 8 || pos + length > bytes.length) return null;
  let value = keepMarker ? first : first & (0xff >> length);
  let allOnes = value === 0xff >> length;
  for (let i = 1; i < length; i++) {
    const b = bytes[pos + i]!;
    value = value * 256 + b;
    if (b !== 0xff) allOnes = false;
  }
  return { value, length, unknown: !keepMarker && allOnes };
}

/** Encode a size as a vint of exactly `length` bytes, or null if it does not fit. */
export function encodeSize(value: number, length: number): Uint8Array | null {
  if (length < 1 || length > 8 || value < 0 || !Number.isSafeInteger(value)) return null;
  // All ones is reserved for "unknown", so the largest size is one less.
  if (value >= 2 ** (7 * length) - 1) return null;
  const out = new Uint8Array(length);
  let v = value;
  for (let i = length - 1; i >= 0; i--) {
    out[i] = v % 256;
    v = Math.floor(v / 256);
  }
  out[0]! |= 0x80 >> (length - 1);
  return out;
}

interface Element {
  id: number;
  start: number;
  dataStart: number;
  size: number;
  sizeLength: number;
  unknown: boolean;
}

function readElement(bytes: Uint8Array, pos: number): Element | null {
  const id = readVint(bytes, pos, true);
  if (!id) return null;
  const size = readVint(bytes, pos + id.length);
  if (!size) return null;
  return { id: id.value, start: pos, dataStart: pos + id.length + size.length, size: size.value, sizeLength: size.length, unknown: size.unknown };
}

function readUint(bytes: Uint8Array, start: number, size: number): number {
  let v = 0;
  for (let i = 0; i < size; i++) v = v * 256 + bytes[start + i]!;
  return v;
}

interface Located {
  segment: Element;
  info: Element;
  timecodeScale: number;
  duration: Element | null;
}

/**
 * Find the Segment Info. With `whole`, also read every top-level element after it up to the first
 * Cluster, and give null if any of them holds byte offsets (a SeekHead or Cues), has an unknown
 * size, or runs past the head: growing the Info would then move bytes something points at, or
 * bytes this function has not seen.
 */
function locate(head: Uint8Array, whole: boolean): Located | null {
  const ebml = readElement(head, 0);
  if (!ebml || ebml.id !== ID_EBML || ebml.unknown) return null;
  const segment = readElement(head, ebml.dataStart + ebml.size);
  if (!segment || segment.id !== ID_SEGMENT) return null;
  let found: Located | null = null;
  let pos = segment.dataStart;
  while (pos < head.length) {
    const el = readElement(head, pos);
    if (!el || el.id === ID_SEEKHEAD || el.id === ID_CUES) return null;
    if (el.id === ID_CLUSTER) return found;
    if (el.unknown) return null;
    if (el.id === ID_INFO) {
      if (found || el.dataStart + el.size > head.length) return null;
      let timecodeScale = 1_000_000;
      let duration: Element | null = null;
      let p = el.dataStart;
      const end = el.dataStart + el.size;
      while (p < end) {
        const child = readElement(head, p);
        if (!child || child.unknown || child.dataStart + child.size > end) return null;
        if (child.id === ID_TIMECODE_SCALE && child.size >= 1 && child.size <= 8) timecodeScale = readUint(head, child.dataStart, child.size) || 1_000_000;
        if (child.id === ID_DURATION) duration = child;
        p = child.dataStart + child.size;
      }
      found = { segment, info: el, timecodeScale, duration };
      if (!whole) return found;
    }
    pos = el.dataStart + el.size;
  }
  // The head ended before the first Cluster: what follows was not seen.
  return whole ? null : found;
}

/** The Duration a WebM head declares, in milliseconds, or null when it has none or is not WebM. */
export function webmDurationMs(head: Uint8Array): number | null {
  const at = locate(head, false);
  if (!at || !at.duration) return null;
  const view = new DataView(head.buffer, head.byteOffset + at.duration.dataStart, at.duration.size);
  const units = at.duration.size === 8 ? view.getFloat64(0) : at.duration.size === 4 ? view.getFloat32(0) : NaN;
  return Number.isFinite(units) ? (units * at.timecodeScale) / 1_000_000 : null;
}

/**
 * The head of a WebM file (its first bytes, enough to hold the Segment Info: 4 KB is plenty for
 * MediaRecorder's files) with a Duration of `durationMs` written in. The caller replaces the head
 * with the result and appends the rest of the file unchanged. Null when the file is not a WebM
 * this function understands, or when a seek table or cue list before the first Cluster could be
 * invalidated, or when the head ends before the first Cluster; the caller then saves the file as
 * the recorder made it.
 */
export function patchWebmDuration(head: Uint8Array, durationMs: number): Uint8Array<ArrayBuffer> | null {
  if (!Number.isFinite(durationMs) || durationMs <= 0) return null;
  const at = locate(head, true);
  if (!at) return null;
  const units = (durationMs * 1_000_000) / at.timecodeScale;

  if (at.duration && (at.duration.size === 8 || at.duration.size === 4)) {
    const out = head.slice();
    const view = new DataView(out.buffer, out.byteOffset + at.duration.dataStart, at.duration.size);
    if (at.duration.size === 8) view.setFloat64(0, units);
    else view.setFloat32(0, units);
    return out;
  }
  if (at.duration) return null;

  // A new Duration element: id 0x4489, size 8, then a big-endian float64.
  const element = new Uint8Array(11);
  element[0] = 0x44;
  element[1] = 0x89;
  element[2] = 0x88;
  new DataView(element.buffer).setFloat64(3, units);

  const info = at.info;
  const infoEnd = info.dataStart + info.size;
  const newInfoSize = encodeSize(info.size + element.length, info.sizeLength) ?? encodeSize(info.size + element.length, 8);
  if (!newInfoSize) return null;
  const infoIdLength = info.dataStart - info.sizeLength - info.start;
  const grow = element.length + newInfoSize.length - info.sizeLength;

  let segmentSize: Uint8Array | null = null;
  if (!at.segment.unknown) {
    segmentSize = encodeSize(at.segment.size + grow, at.segment.sizeLength);
    if (!segmentSize) return null;
  }

  const out = new Uint8Array(head.length + grow);
  let w = 0;
  const put = (part: Uint8Array): void => {
    out.set(part, w);
    w += part.length;
  };
  const segSizeAt = at.segment.dataStart - at.segment.sizeLength;
  if (segmentSize) {
    put(head.subarray(0, segSizeAt));
    put(segmentSize);
    put(head.subarray(at.segment.dataStart, info.start + infoIdLength));
  } else {
    put(head.subarray(0, info.start + infoIdLength));
  }
  put(newInfoSize);
  put(head.subarray(info.dataStart, infoEnd));
  put(element);
  put(head.subarray(infoEnd));
  return out;
}

/** The whole file with its Duration written in, or the file unchanged when that cannot be done. */
export async function withWebmDuration(file: Blob, durationMs: number): Promise<Blob> {
  const headLength = Math.min(file.size, 64 * 1024);
  try {
    const head = new Uint8Array(await file.slice(0, headLength).arrayBuffer());
    const patched = patchWebmDuration(head, durationMs);
    if (!patched) return file;
    return new Blob([patched, file.slice(headLength)], { type: file.type });
  } catch {
    return file;
  }
}
