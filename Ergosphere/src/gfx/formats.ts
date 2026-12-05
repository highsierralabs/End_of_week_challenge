// The texture formats the kit offers and what each falls back to on a GPU that cannot render to
// it. Pure: the GL constants are written out as numbers so that Node tests can import this file.
//
// The one thing to know before changing anything: a fallback is never silent. `resolveFormat`
// is the only place that decides one, and its answer is shown on the target (`formats`) and in
// `caps` (`float32Target`, `float16Target`, `notes`), so the caller can tell the visitor.
//
// Second thing: a fallback changes what numbers a target can hold, not only how precisely. An
// 8-bit target is normalized: a shader's output is clamped to 0..1 and stored in 256 steps, so a
// sentinel such as 1e30 comes back as 1. A 16-bit float target holds nothing above 65504. A
// caller that stores distances or sentinels reads `FORMATS[target.formats[i]]` (`float`,
// `largest`) and picks an encoding the format it really got can hold.
import { type TargetFormat, type TextureFilter } from './types';

export interface FormatInfo {
  /** Sized internal format. */
  readonly internal: number;
  /** Pixel format for uploads. */
  readonly format: number;
  /** Type for uploads and readback. Float formats take FLOAT even when stored as half floats. */
  readonly type: number;
  readonly channels: 1 | 4;
  readonly float: boolean;
  /** Bits per channel. */
  readonly bits: 8 | 16 | 32;
  /**
   * The largest finite value a channel stores as written: 1 for a normalized 8-bit format (more
   * is clamped to 1), 65504 for a half float, the largest single float for a 32-bit one.
   */
  readonly largest: number;
}

const RGBA = 0x1908;
const RED = 0x1903;
const UNSIGNED_BYTE = 0x1401;
const FLOAT = 0x1406;
/** IEEE 754 binary16: (2 - 2^-10) * 2^15. */
const HALF_MAX = 65504;
/** IEEE 754 binary32: (2 - 2^-23) * 2^127. */
const SINGLE_MAX = 3.4028234663852886e38;

export const FORMATS: Readonly<Record<TargetFormat, FormatInfo>> = {
  rgba8: { internal: 0x8058, format: RGBA, type: UNSIGNED_BYTE, channels: 4, float: false, bits: 8, largest: 1 },
  rgba16f: { internal: 0x881a, format: RGBA, type: FLOAT, channels: 4, float: true, bits: 16, largest: HALF_MAX },
  rgba32f: { internal: 0x8814, format: RGBA, type: FLOAT, channels: 4, float: true, bits: 32, largest: SINGLE_MAX },
  r32f: { internal: 0x822e, format: RED, type: FLOAT, channels: 1, float: true, bits: 32, largest: SINGLE_MAX },
  r16f: { internal: 0x822d, format: RED, type: FLOAT, channels: 1, float: true, bits: 16, largest: HALF_MAX },
  r8: { internal: 0x8229, format: RED, type: UNSIGNED_BYTE, channels: 1, float: false, bits: 8, largest: 1 },
};

export interface FloatSupport {
  readonly colorFloat32: boolean;
  readonly colorFloat16: boolean;
}

/** The format a render target really gets when `requested` is asked for. */
export function resolveFormat(requested: TargetFormat, support: FloatSupport): TargetFormat {
  switch (requested) {
    case 'rgba32f':
      return support.colorFloat32 ? 'rgba32f' : support.colorFloat16 ? 'rgba16f' : 'rgba8';
    case 'rgba16f':
      return support.colorFloat16 ? 'rgba16f' : 'rgba8';
    case 'r32f':
      return support.colorFloat32 ? 'r32f' : support.colorFloat16 ? 'r16f' : 'r8';
    case 'r16f':
      return support.colorFloat16 ? 'r16f' : 'r8';
    default:
      return requested;
  }
}

/** Linear filtering of a 32-bit float texture needs an extension; every other format filters. */
export function resolveFilter(format: TargetFormat, filter: TextureFilter, floatLinear: boolean): TextureFilter {
  const info = FORMATS[format];
  return filter === 'linear' && info.float && info.bits === 32 && !floatLinear ? 'nearest' : filter;
}

/** The formats of a target's attachments from its spec: one format for all, or one each. */
export function requestedFormats(format: TargetFormat | readonly TargetFormat[] | undefined, count: number | undefined): TargetFormat[] {
  const list = format === undefined ? ['rgba8' as const] : typeof format === 'string' ? [format] : [...format];
  const n = count ?? list.length;
  if (!Number.isInteger(n) || n < 1 || n > 4) throw new RangeError(`a target has 1 to 4 colour attachments, not ${String(n)}.`);
  if (list.length !== 1 && list.length !== n) throw new RangeError(`${list.length} formats were given for ${n} attachments.`);
  const out: TargetFormat[] = [];
  for (let i = 0; i < n; i++) out.push(list.length === 1 ? list[0]! : list[i]!);
  return out;
}

/** A whole number of texels between 1 and the GPU's limit. */
export function clampSize(value: number, max: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.max(1, Math.min(max, Math.floor(value)));
}
