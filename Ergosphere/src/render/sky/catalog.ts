// The star file's binary format (plan T05): how `public/data/stars.bin` is written by
// `scripts/build-stars.mjs` and read by the page. One implementation, used by both.
//
// The one thing to know before changing anything: this file must stay free of imports. The build
// script is plain Node and loads it directly (Node strips the types), which works only while
// nothing here needs a bundler to resolve. And the format is a contract with a file already
// published: change the layout and you must raise `STAR_FORMAT_VERSION` and rebuild the file.
//
// Layout, little-endian, no padding between columns:
//
//   0   8 bytes  magic "ERGOSTAR"
//   8   u16      format version
//   10  u16      header length in bytes (where the columns start)
//   12  u32      number of stars, N
//   16  f32      epoch of the positions, Julian year (2000.0)
//   20  i16      faintest magnitude kept, millimagnitudes
//   22  u16      length of the credit text in bytes
//   24  ...      credit text, ASCII: the source, its licence and what was changed
//   then five columns of N entries each:
//       right ascension   u24   turns of 2^-24 (0.077 arcseconds a step)
//       declination       u24   (dec + 90 degrees) / 180 degrees * (2^24 - 1) (0.039 arcseconds a step)
//       V magnitude       i16   millimagnitudes
//       B-V colour        i16   millimagnitudes, 32767 when the catalogue gives none
//       catalogue number  u24
//
// Columns, not records, because a column of like numbers compresses better on the way to the
// browser, and 24-bit angles because 16 bits (20 arcseconds) would misplace a star by a third
// of a texel of the largest sky cube.
//
// Version 2, the compact layout (QA rev, 2026-12-05), for the file of fainter stars that is
// fetched after the first picture (`public/data/stars-faint.bin`). The same header; then the
// stars sorted by right ascension, and each column split into byte planes (all the low bytes,
// then all the next ones), which gzip packs far better than whole numbers:
//       right ascension   u24   steps of 2^-22 of a turn (0.31 arcseconds), as the difference from the star before
//       declination       u24   (dec + 90 degrees) / 180 degrees * (2^21 - 1) (0.31 arcseconds a step)
//       V magnitude       i16   centimagnitudes (the catalogue gives two decimals)
//       B-V colour        i16   centimagnitudes, 32767 when the catalogue gives none
//       catalogue number  u24   the difference from the star before, wrapped to 24 bits and zigzag coded (0, -1, 1, -2 ... to 0, 1, 2, 3 ...)
// 13 bytes a star before compression as in version 1, about 6.5 after it instead of about 10.
// A third of an arcsecond is a five-hundredth of a texel of the largest sky cube.

export const STAR_MAGIC = 'ERGOSTAR';
/** The layout of the bright stars' file, sorted brightest first. */
export const STAR_FORMAT_VERSION = 1;
/** The compact layout, sorted by right ascension, of the file of fainter stars. */
export const STAR_FORMAT_COMPACT = 2;
/** Bytes before the credit text. */
export const STAR_FIXED_HEADER_BYTES = 24;
/** Bytes one star takes: 3 + 3 + 2 + 2 + 3. */
export const STAR_BYTES = 13;
/** The stored B-V of a star whose colour the catalogue does not give. */
export const BV_UNKNOWN_STORED = 0x7fff;
/** The B-V such a star is given when parsed: close to the Sun's, so it is drawn near white. */
export const BV_WHEN_UNKNOWN = 0.65;

const RA_STEPS = 0x1000000;
const DEC_STEPS = 0xffffff;
/** Version 2's coarser steps: 2^22 to a turn of right ascension, 2^21 - 1 across the declinations. */
const RA_STEPS_COMPACT = 0x400000;
const DEC_STEPS_COMPACT = 0x1fffff;
const DEG = Math.PI / 180;

/** One star as the build script hands it to the encoder. Angles in degrees, as catalogues give them. */
export interface StarRecord {
  /** Catalogue number, 0 to 16,777,215. */
  readonly id: number;
  readonly raDeg: number;
  readonly decDeg: number;
  /** Johnson V magnitude. */
  readonly vmag: number;
  /** Johnson B-V colour index, or null when the catalogue gives none. */
  readonly bv: number | null;
}

export interface StarFileSpec {
  /** Epoch of the positions, Julian year. */
  readonly epoch: number;
  /** Faintest magnitude kept. */
  readonly magLimit: number;
  /** Source, licence and changes, ASCII. It travels inside the file so the terms cannot be separated from the data. */
  readonly credit: string;
  readonly stars: readonly StarRecord[];
}

/** The parsed file. Angles in radians, Float64; arrays are in file order (brightest first as built). */
export interface StarCatalog {
  readonly count: number;
  readonly version: number;
  readonly epoch: number;
  readonly magLimit: number;
  readonly credit: string;
  /** Right ascension, radians, 0 to 2 pi. */
  readonly ra: Float64Array;
  /** Declination, radians. */
  readonly dec: Float64Array;
  /** Johnson V magnitude. */
  readonly vmag: Float64Array;
  /** Johnson B-V; `BV_WHEN_UNKNOWN` where the catalogue gives none (see `bvKnown`). */
  readonly bv: Float64Array;
  /** 1 where the catalogue gives a B-V, 0 where `bv` is the stand-in. */
  readonly bvKnown: Uint8Array;
  /** Catalogue number. */
  readonly id: Uint32Array;
}

function writeU24(view: DataView, offset: number, value: number): void {
  view.setUint8(offset, value & 0xff);
  view.setUint8(offset + 1, (value >>> 8) & 0xff);
  view.setUint8(offset + 2, (value >>> 16) & 0xff);
}

function readU24(view: DataView, offset: number): number {
  return view.getUint8(offset) | (view.getUint8(offset + 1) << 8) | (view.getUint8(offset + 2) << 16);
}

/** Right ascension in degrees to its stored step, wrapping at a full turn. */
export function quantizeRa(raDeg: number): number {
  const turns = raDeg / 360 - Math.floor(raDeg / 360);
  return Math.round(turns * RA_STEPS) % RA_STEPS;
}

/** Declination in degrees to its stored step. */
export function quantizeDec(decDeg: number): number {
  return Math.round(((Math.min(Math.max(decDeg, -90), 90) + 90) / 180) * DEC_STEPS);
}

/** A file of `n` stars with its header written: the bytes, a view of them, and where the columns start. */
function startFile(spec: StarFileSpec, version: number): { readonly bytes: Uint8Array; readonly view: DataView; readonly headerBytes: number } {
  // The credit is ASCII so that it reads the same in a hex dump as in the notes panel.
  for (let i = 0; i < spec.credit.length; i++) {
    const c = spec.credit.charCodeAt(i);
    if (c < 0x20 || c > 0x7e) throw new RangeError(`The credit text must be printable ASCII; character ${i} is not.`);
  }
  if (spec.credit.length > 0xffff - STAR_FIXED_HEADER_BYTES) throw new RangeError('The credit text is too long for the header.');
  const n = spec.stars.length;
  const headerBytes = STAR_FIXED_HEADER_BYTES + spec.credit.length;
  const bytes = new Uint8Array(headerBytes + n * STAR_BYTES);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < STAR_MAGIC.length; i++) bytes[i] = STAR_MAGIC.charCodeAt(i);
  view.setUint16(8, version, true);
  view.setUint16(10, headerBytes, true);
  view.setUint32(12, n, true);
  view.setFloat32(16, spec.epoch, true);
  view.setInt16(20, Math.round(spec.magLimit * 1000), true);
  view.setUint16(22, spec.credit.length, true);
  for (let i = 0; i < spec.credit.length; i++) bytes[STAR_FIXED_HEADER_BYTES + i] = spec.credit.charCodeAt(i);
  return { bytes, view, headerBytes };
}

/** Throw when a star has no position or magnitude, or a number that does not fit. */
function checkStar(s: StarRecord): void {
  if (!Number.isFinite(s.raDeg) || !Number.isFinite(s.decDeg) || !Number.isFinite(s.vmag)) throw new RangeError(`Star ${s.id} has no position or magnitude.`);
  if (!Number.isInteger(s.id) || s.id < 0 || s.id > 0xffffff) throw new RangeError(`Catalogue number ${s.id} does not fit in 24 bits.`);
}

/** Write a star file (version 1). Throws on a value the format cannot hold; the order of `stars` is kept. */
export function encodeStars(spec: StarFileSpec): Uint8Array {
  const n = spec.stars.length;
  const { bytes, view, headerBytes } = startFile(spec, STAR_FORMAT_VERSION);

  const raAt = headerBytes;
  const decAt = raAt + 3 * n;
  const vAt = decAt + 3 * n;
  const bvAt = vAt + 2 * n;
  const idAt = bvAt + 2 * n;
  for (let i = 0; i < n; i++) {
    const s = spec.stars[i]!;
    checkStar(s);
    const v = Math.round(s.vmag * 1000);
    if (v < -32768 || v > 32767) throw new RangeError(`Magnitude ${s.vmag} of star ${s.id} does not fit.`);
    writeU24(view, raAt + 3 * i, quantizeRa(s.raDeg));
    writeU24(view, decAt + 3 * i, quantizeDec(s.decDeg));
    view.setInt16(vAt + 2 * i, v, true);
    let bv = BV_UNKNOWN_STORED;
    if (s.bv !== null && Number.isFinite(s.bv)) {
      bv = Math.round(s.bv * 1000);
      if (bv < -32768 || bv >= BV_UNKNOWN_STORED) throw new RangeError(`Colour ${s.bv} of star ${s.id} does not fit.`);
    }
    view.setInt16(bvAt + 2 * i, bv, true);
    writeU24(view, idAt + 3 * i, s.id);
  }
  return bytes;
}

/** Right ascension in degrees to its version 2 step, wrapping at a full turn. */
export function quantizeRaCompact(raDeg: number): number {
  const turns = raDeg / 360 - Math.floor(raDeg / 360);
  return Math.round(turns * RA_STEPS_COMPACT) % RA_STEPS_COMPACT;
}

/** Declination in degrees to its version 2 step. */
export function quantizeDecCompact(decDeg: number): number {
  return Math.round(((Math.min(Math.max(decDeg, -90), 90) + 90) / 180) * DEC_STEPS_COMPACT);
}

/** Write value `x` of entry `i` into a column of `n` entries and `planes` bytes, starting at `at`, one byte plane after another. */
function putPlanes(bytes: Uint8Array, at: number, n: number, planes: number, i: number, x: number): void {
  for (let b = 0; b < planes; b++) bytes[at + b * n + i] = (x >>> (8 * b)) & 0xff;
}

function getPlanes(bytes: Uint8Array, at: number, n: number, planes: number, i: number): number {
  let x = 0;
  for (let b = 0; b < planes; b++) x |= bytes[at + b * n + i]! << (8 * b);
  return x >>> 0;
}

const zigzag = (v: number): number => (v >= 0 ? 2 * v : -2 * v - 1);
const unzigzag = (z: number): number => (z % 2 === 0 ? z / 2 : -(z + 1) / 2);

/**
 * Write a star file in the compact layout (version 2). The stars are written sorted by right
 * ascension (then by number), whatever order they came in. Throws on a value it cannot hold.
 */
export function encodeStarsCompact(spec: StarFileSpec): Uint8Array {
  const n = spec.stars.length;
  const { bytes, headerBytes } = startFile(spec, STAR_FORMAT_COMPACT);
  for (const s of spec.stars) checkStar(s);
  const sorted = spec.stars.map((s) => ({ s, ra: quantizeRaCompact(s.raDeg) })).sort((a, b) => a.ra - b.ra || a.s.id - b.s.id);
  const raAt = headerBytes;
  const decAt = raAt + 3 * n;
  const vAt = decAt + 3 * n;
  const bvAt = vAt + 2 * n;
  const idAt = bvAt + 2 * n;
  let lastRa = 0;
  let lastId = 0;
  for (let i = 0; i < n; i++) {
    const { s, ra } = sorted[i]!;
    const v = Math.round(s.vmag * 100);
    if (v < -32768 || v > 32767) throw new RangeError(`Magnitude ${s.vmag} of star ${s.id} does not fit.`);
    let bv = BV_UNKNOWN_STORED;
    if (s.bv !== null && Number.isFinite(s.bv)) {
      bv = Math.round(s.bv * 100);
      if (bv < -32768 || bv >= BV_UNKNOWN_STORED) throw new RangeError(`Colour ${s.bv} of star ${s.id} does not fit.`);
    }
    // The difference wrapped into 24 bits, -2^23 to 2^23 - 1, then zigzag coded: it always fits.
    let delta = s.id - lastId;
    if (delta >= 0x800000) delta -= 0x1000000;
    else if (delta < -0x800000) delta += 0x1000000;
    const dId = zigzag(delta);
    putPlanes(bytes, raAt, n, 3, i, ra - lastRa);
    putPlanes(bytes, decAt, n, 3, i, quantizeDecCompact(s.decDeg));
    putPlanes(bytes, vAt, n, 2, i, v & 0xffff);
    putPlanes(bytes, bvAt, n, 2, i, bv & 0xffff);
    putPlanes(bytes, idAt, n, 3, i, dId);
    lastRa = ra;
    lastId = s.id;
  }
  return bytes;
}

/** Read a star file. Throws an `Error` that says what is wrong when the bytes are not one. */
export function parseStars(data: ArrayBuffer | Uint8Array): StarCatalog {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  if (bytes.byteLength < STAR_FIXED_HEADER_BYTES) throw new Error('The star file is too short to hold its header.');
  for (let i = 0; i < STAR_MAGIC.length; i++) {
    if (bytes[i] !== STAR_MAGIC.charCodeAt(i)) throw new Error('This is not a star file: the first eight bytes are wrong.');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const version = view.getUint16(8, true);
  if (version !== STAR_FORMAT_VERSION && version !== STAR_FORMAT_COMPACT) {
    throw new Error(`The star file is version ${version}; this build reads versions ${STAR_FORMAT_VERSION} and ${STAR_FORMAT_COMPACT}.`);
  }
  const headerBytes = view.getUint16(10, true);
  const count = view.getUint32(12, true);
  const epoch = view.getFloat32(16, true);
  const magLimit = view.getInt16(20, true) / 1000;
  const creditBytes = view.getUint16(22, true);
  if (headerBytes !== STAR_FIXED_HEADER_BYTES + creditBytes) throw new Error('The star file header gives lengths that do not add up.');
  if (bytes.byteLength !== headerBytes + count * STAR_BYTES) {
    throw new Error(`The star file should be ${headerBytes + count * STAR_BYTES} bytes for ${count} stars and is ${bytes.byteLength}.`);
  }
  if (!Number.isFinite(epoch)) throw new Error('The star file gives no epoch.');
  let credit = '';
  for (let i = 0; i < creditBytes; i++) credit += String.fromCharCode(bytes[STAR_FIXED_HEADER_BYTES + i]!);

  const ra = new Float64Array(count);
  const dec = new Float64Array(count);
  const vmag = new Float64Array(count);
  const bv = new Float64Array(count);
  const bvKnown = new Uint8Array(count);
  const id = new Uint32Array(count);
  const raAt = headerBytes;
  const decAt = raAt + 3 * count;
  const vAt = decAt + 3 * count;
  const bvAt = vAt + 2 * count;
  const idAt = bvAt + 2 * count;
  if (version === STAR_FORMAT_COMPACT) {
    const b = new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let raStep = 0;
    let lastId = 0;
    for (let i = 0; i < count; i++) {
      raStep += getPlanes(b, raAt, count, 3, i);
      ra[i] = ((raStep % RA_STEPS_COMPACT) / RA_STEPS_COMPACT) * 360 * DEG;
      dec[i] = ((getPlanes(b, decAt, count, 3, i) / DEC_STEPS_COMPACT) * 180 - 90) * DEG;
      // Sign-extend the 16-bit columns.
      vmag[i] = ((getPlanes(b, vAt, count, 2, i) << 16) >> 16) / 100;
      const c = (getPlanes(b, bvAt, count, 2, i) << 16) >> 16;
      bvKnown[i] = c === BV_UNKNOWN_STORED ? 0 : 1;
      bv[i] = c === BV_UNKNOWN_STORED ? BV_WHEN_UNKNOWN : c / 100;
      lastId = (((lastId + unzigzag(getPlanes(b, idAt, count, 3, i))) % 0x1000000) + 0x1000000) % 0x1000000;
      id[i] = lastId;
    }
    return { count, version, epoch, magLimit, credit, ra, dec, vmag, bv, bvKnown, id };
  }
  for (let i = 0; i < count; i++) {
    ra[i] = (readU24(view, raAt + 3 * i) / RA_STEPS) * 360 * DEG;
    dec[i] = ((readU24(view, decAt + 3 * i) / DEC_STEPS) * 180 - 90) * DEG;
    vmag[i] = view.getInt16(vAt + 2 * i, true) / 1000;
    const c = view.getInt16(bvAt + 2 * i, true);
    bvKnown[i] = c === BV_UNKNOWN_STORED ? 0 : 1;
    bv[i] = c === BV_UNKNOWN_STORED ? BV_WHEN_UNKNOWN : c / 1000;
    id[i] = readU24(view, idAt + 3 * i);
  }
  return { count, version, epoch, magLimit, credit, ra, dec, vmag, bv, bvKnown, id };
}

/** Index of the star with this catalogue number, or -1. */
export function findStar(catalog: StarCatalog, id: number): number {
  return catalog.id.indexOf(id);
}
