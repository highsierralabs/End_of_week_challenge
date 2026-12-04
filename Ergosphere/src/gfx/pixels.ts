// Turning what the GPU hands back in its own format into the kit's one readback shape: four
// channels per texel, floats for float targets and bytes for 8-bit ones. Pure, tested in Node
// (tests/gfx/pixels.test.ts).
//
// The one thing to know before changing anything: readback asks the GPU for its native format
// (half floats from a 16-bit float target, one channel from a one-channel target) because asking
// for anything else makes ANGLE's Vulkan back end convert on the spot and stall, which is what
// asynchronous readback exists to avoid (observed 2026-12-04; see plans/T01-gfx-kit.md). The
// conversion is done here, on the CPU, after the data has arrived.

/** The value of an IEEE 754 half float given as its 16 bits. */
export function halfToFloat(bits: number): number {
  const sign = bits & 0x8000 ? -1 : 1;
  const exponent = (bits >> 10) & 0x1f;
  const fraction = bits & 0x3ff;
  if (exponent === 0) return sign * fraction * 2 ** -24;
  if (exponent === 31) return fraction === 0 ? sign * Infinity : Number.NaN;
  return sign * (1 + fraction / 1024) * 2 ** (exponent - 15);
}

/** What the raw data of a read holds per texel. */
export type RawLayout = 'rgba-float' | 'rgba-half' | 'rgba-byte' | 'red-float' | 'red-half' | 'red-byte';

/** Numbers of raw data per texel. */
export function rawChannels(layout: RawLayout): 1 | 4 {
  return layout.startsWith('red') ? 1 : 4;
}

/**
 * Fill `out` (four numbers per texel) from raw readback data. A one-channel texel becomes
 * (red, 0, 0, 1), which is what GL itself returns when such a target is read as RGBA.
 */
export function unpackPixels(layout: RawLayout, raw: Float32Array | Uint16Array | Uint8Array, out: Float32Array | Uint8Array): void {
  const texels = out.length / 4;
  switch (layout) {
    case 'rgba-float':
    case 'rgba-byte':
      out.set(raw);
      return;
    case 'rgba-half':
      for (let i = 0; i < out.length; i++) out[i] = halfToFloat(raw[i]!);
      return;
    case 'red-float':
    case 'red-half':
    case 'red-byte': {
      const one = layout === 'red-byte' ? 255 : 1;
      for (let i = 0; i < texels; i++) {
        out[i * 4] = layout === 'red-half' ? halfToFloat(raw[i]!) : raw[i]!;
        out[i * 4 + 1] = 0;
        out[i * 4 + 2] = 0;
        out[i * 4 + 3] = one;
      }
    }
  }
}
