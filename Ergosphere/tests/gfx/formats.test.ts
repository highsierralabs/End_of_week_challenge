// Target formats and their fallbacks, and what a capability probe concludes. No GPU: the probe's
// raw facts are written out by hand for a full GPU and for the ways one can fall short.
import { describe, expect, it } from 'vitest';
import { cleanRendererString, summarizeCaps, type RawProbe } from '../../src/gfx/caps';
import { FORMATS, clampSize, requestedFormats, resolveFilter, resolveFormat } from '../../src/gfx/formats';
import { type TargetFormat } from '../../src/gfx/types';

const ALL = { colorFloat32: true, colorFloat16: true };
const HALF = { colorFloat32: false, colorFloat16: true };
const NONE = { colorFloat32: false, colorFloat16: false };

describe('resolveFormat', () => {
  it('gives what was asked for on a full GPU', () => {
    for (const format of Object.keys(FORMATS) as TargetFormat[]) expect(resolveFormat(format, ALL)).toBe(format);
  });

  it('falls back from 32-bit to 16-bit floats, keeping the channel count', () => {
    expect(resolveFormat('rgba32f', HALF)).toBe('rgba16f');
    expect(resolveFormat('r32f', HALF)).toBe('r16f');
    expect(resolveFormat('rgba16f', HALF)).toBe('rgba16f');
    expect(resolveFormat('rgba8', HALF)).toBe('rgba8');
  });

  it('falls back to 8 bits when no float target works', () => {
    expect(resolveFormat('rgba32f', NONE)).toBe('rgba8');
    expect(resolveFormat('rgba16f', NONE)).toBe('rgba8');
    expect(resolveFormat('r32f', NONE)).toBe('r8');
    expect(resolveFormat('r16f', NONE)).toBe('r8');
  });
});

describe('FORMATS', () => {
  it('uses the WebGL2 constants', () => {
    // RGBA8, RGBA16F, RGBA32F, R32F, R16F, R8 from the WebGL 2 specification's constant table.
    expect(FORMATS.rgba8.internal).toBe(0x8058);
    expect(FORMATS.rgba16f.internal).toBe(0x881a);
    expect(FORMATS.rgba32f.internal).toBe(0x8814);
    expect(FORMATS.r32f.internal).toBe(0x822e);
    expect(FORMATS.r16f.internal).toBe(0x822d);
    expect(FORMATS.r8.internal).toBe(0x8229);
  });

  it('reads and writes float formats as floats and 8-bit formats as bytes', () => {
    for (const info of Object.values(FORMATS)) expect(info.type).toBe(info.float ? 0x1406 : 0x1401);
  });

  it('says the largest value each format holds, so a sentinel can be chosen that survives a fallback', () => {
    // IEEE 754-2008 binary16 and binary32 largest finite values; a normalized 8-bit channel holds 0 to 1.
    expect(FORMATS.r16f.largest).toBe(65504);
    expect(FORMATS.rgba16f.largest).toBe(65504);
    expect(FORMATS.r32f.largest).toBe(Math.fround(3.4028234663852886e38));
    expect(FORMATS.rgba32f.largest).toBe(FORMATS.r32f.largest);
    expect(FORMATS.r8.largest).toBe(1);
    expect(FORMATS.rgba8.largest).toBe(1);
    // A distance sentinel of 1e30 fits only the 32-bit formats.
    for (const info of Object.values(FORMATS)) expect(1e30 <= info.largest).toBe(info.bits === 32);
  });
});

describe('resolveFilter', () => {
  it('samples 32-bit floats texel by texel where they cannot be smoothed', () => {
    expect(resolveFilter('rgba32f', 'linear', false)).toBe('nearest');
    expect(resolveFilter('r32f', 'linear', false)).toBe('nearest');
    expect(resolveFilter('rgba32f', 'linear', true)).toBe('linear');
  });

  it('always smooths 16-bit floats and 8-bit formats when asked', () => {
    expect(resolveFilter('rgba16f', 'linear', false)).toBe('linear');
    expect(resolveFilter('rgba8', 'linear', false)).toBe('linear');
    expect(resolveFilter('rgba16f', 'nearest', true)).toBe('nearest');
  });
});

describe('requestedFormats', () => {
  it('repeats one format or takes one per attachment', () => {
    expect(requestedFormats(undefined, undefined)).toEqual(['rgba8']);
    expect(requestedFormats('rgba16f', 3)).toEqual(['rgba16f', 'rgba16f', 'rgba16f']);
    expect(requestedFormats(['rgba16f', 'r32f'], undefined)).toEqual(['rgba16f', 'r32f']);
    expect(requestedFormats(['rgba16f', 'r32f'], 2)).toEqual(['rgba16f', 'r32f']);
  });

  it('refuses counts and lists that do not fit', () => {
    expect(() => requestedFormats('rgba8', 0)).toThrow(RangeError);
    expect(() => requestedFormats('rgba8', 5)).toThrow(RangeError);
    expect(() => requestedFormats(['rgba8', 'rgba8'], 3)).toThrow(RangeError);
    expect(() => requestedFormats([], undefined)).toThrow(RangeError);
  });
});

describe('clampSize', () => {
  it('keeps a size a whole number between 1 and the limit', () => {
    expect(clampSize(640.9, 4096)).toBe(640);
    expect(clampSize(0, 4096)).toBe(1);
    expect(clampSize(-5, 4096)).toBe(1);
    expect(clampSize(1e9, 4096)).toBe(4096);
    expect(clampSize(Number.NaN, 4096)).toBe(1);
  });
});

describe('summarizeCaps', () => {
  const full: RawProbe = {
    extColorBufferFloat: true,
    extColorBufferHalfFloat: true,
    extFloatLinear: true,
    extFloatBlend: true,
    extParallelCompile: true,
    extTimerQuery: true,
    rgba32fComplete: true,
    rgba16fComplete: true,
    maxTextureSize: 16384,
    maxDrawBuffers: 8,
    maxColorAttachments: 8,
    maxTextureUnits: 32,
    renderer: 'a GPU',
    vendor: 'a vendor',
  };

  it('reports a full GPU with nothing to explain', () => {
    const caps = summarizeCaps(full);
    expect(caps).toMatchObject({ colorFloat32: true, colorFloat16: true, floatLinear: true, floatBlend: true, parallelCompile: true, timerQuery: true });
    expect(caps.float32Target).toBe('rgba32f');
    expect(caps.float16Target).toBe('rgba16f');
    expect(caps.notes).toEqual([]);
    expect(caps.maxTextureSize).toBe(16384);
    expect(caps.renderer).toBe('a GPU');
  });

  it('says so when 32-bit float targets fall back to 16-bit ones', () => {
    const caps = summarizeCaps({ ...full, extColorBufferFloat: false, rgba32fComplete: false });
    expect(caps.colorFloat32).toBe(false);
    expect(caps.colorFloat16).toBe(true);
    expect(caps.float32Target).toBe('rgba16f');
    expect(caps.notes.join(' ')).toMatch(/16-bit float targets are used instead/);
  });

  it('does not believe an extension whose framebuffer is incomplete', () => {
    const caps = summarizeCaps({ ...full, rgba32fComplete: false });
    expect(caps.extColorBufferFloat).toBe(true);
    expect(caps.colorFloat32).toBe(false);
    expect(caps.float32Target).toBe('rgba16f');
  });

  it('says so when there are no float targets at all', () => {
    const caps = summarizeCaps({ ...full, extColorBufferFloat: false, extColorBufferHalfFloat: false });
    expect(caps.colorFloat16).toBe(false);
    expect(caps.float32Target).toBe('rgba8');
    expect(caps.float16Target).toBe('rgba8');
    expect(caps.notes.join(' ')).toMatch(/no high dynamic range/);
  });

  it('notes each missing convenience', () => {
    const caps = summarizeCaps({ ...full, extFloatLinear: false, extFloatBlend: false, extParallelCompile: false, extTimerQuery: false });
    expect(caps.notes).toHaveLength(4);
  });
});

describe('cleanRendererString', () => {
  it('keeps a GPU name and drops a placeholder', () => {
    expect(cleanRendererString('  Some GPU  ')).toBe('Some GPU');
    expect(cleanRendererString('WebKit WebGL')).toBeNull();
    expect(cleanRendererString('Mozilla')).toBeNull();
    expect(cleanRendererString('')).toBeNull();
    expect(cleanRendererString(null)).toBeNull();
  });
});
