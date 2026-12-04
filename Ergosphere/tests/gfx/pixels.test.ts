// Half floats and one-channel reads, converted on the CPU after an asynchronous readback.
import { describe, expect, it } from 'vitest';
import { halfToFloat, rawChannels, unpackPixels } from '../../src/gfx/pixels';

describe('halfToFloat', () => {
  // Bit patterns and values from the IEEE 754-2008 binary16 format (1 sign bit, 5 exponent
  // bits with bias 15, 10 fraction bits).
  it('decodes ordinary values', () => {
    expect(halfToFloat(0x3c00)).toBe(1);
    expect(halfToFloat(0xc000)).toBe(-2);
    expect(halfToFloat(0x3400)).toBe(0.25);
    expect(halfToFloat(0x3800)).toBe(0.5);
    // The half nearest to one third: 1365/4096.
    expect(halfToFloat(0x3555)).toBe(1365 / 4096);
    expect(halfToFloat(0x7bff)).toBe(65504);
  });

  it('decodes zeros, subnormals, infinities and NaN', () => {
    expect(halfToFloat(0x0000)).toBe(0);
    expect(Object.is(halfToFloat(0x8000), -0)).toBe(true);
    expect(halfToFloat(0x0001)).toBe(2 ** -24);
    expect(halfToFloat(0x03ff)).toBe(1023 * 2 ** -24);
    expect(halfToFloat(0x0400)).toBe(2 ** -14);
    expect(halfToFloat(0x7c00)).toBe(Infinity);
    expect(halfToFloat(0xfc00)).toBe(-Infinity);
    expect(Number.isNaN(halfToFloat(0x7e00))).toBe(true);
  });

  it('gives back values a half holds exactly, from bits built by hand', () => {
    for (const value of [0.125, 3, 1000, 1024, -0.75, 2 ** -10, 512.5]) {
      // Build the bits by hand: value = (1 + f/1024) * 2^(e-15).
      const e = Math.floor(Math.log2(Math.abs(value)));
      const f = Math.round((Math.abs(value) / 2 ** e - 1) * 1024);
      const bits = (value < 0 ? 0x8000 : 0) | ((e + 15) << 10) | f;
      expect(halfToFloat(bits)).toBe(value);
    }
  });
});

describe('unpackPixels', () => {
  it('copies four-channel data as it is', () => {
    const out = new Float32Array(8);
    unpackPixels('rgba-float', new Float32Array([1, 2, 3, 4, 5, 6, 7, 8]), out);
    expect(Array.from(out)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    const bytes = new Uint8Array(4);
    unpackPixels('rgba-byte', new Uint8Array([9, 8, 7, 6]), bytes);
    expect(Array.from(bytes)).toEqual([9, 8, 7, 6]);
  });

  it('decodes four half floats per texel', () => {
    const out = new Float32Array(4);
    unpackPixels('rgba-half', new Uint16Array([0x3400, 0x3800, 0x3a00, 0x3c00]), out);
    expect(Array.from(out)).toEqual([0.25, 0.5, 0.75, 1]);
  });

  it('gives a one-channel texel the shape GL gives it: (red, 0, 0, 1)', () => {
    const floats = new Float32Array(8).fill(9);
    unpackPixels('red-float', new Float32Array([2.5, -7]), floats);
    expect(Array.from(floats)).toEqual([2.5, 0, 0, 1, -7, 0, 0, 1]);
    const halves = new Float32Array(8).fill(9);
    unpackPixels('red-half', new Uint16Array([0x3c00, 0xc000]), halves);
    expect(Array.from(halves)).toEqual([1, 0, 0, 1, -2, 0, 0, 1]);
    const bytes = new Uint8Array(8).fill(9);
    unpackPixels('red-byte', new Uint8Array([10, 200]), bytes);
    expect(Array.from(bytes)).toEqual([10, 0, 0, 255, 200, 0, 0, 255]);
  });

  it('knows how many numbers each layout has per texel', () => {
    expect(rawChannels('rgba-half')).toBe(4);
    expect(rawChannels('red-float')).toBe(1);
    expect(rawChannels('red-byte')).toBe(1);
  });
});
