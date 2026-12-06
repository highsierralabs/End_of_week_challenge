// The device probe for the picture's buffers (plan T04 follow-up 5, review 5): which format and how
// many samples a context can really draw into, found by building the framebuffer the way three
// builds the scene's target (colour, a depth buffer, the samples) and asking it.
import { describe, expect, it } from 'vitest';
import { canRender, chooseFilm, type ProbeGL } from '../../src/render/film';

type Format = 'RGBA8' | 'RGBA16F' | 'RGBA32F';

/**
 * a context stand-in: `works(format, samples, depth)` decides whether the framebuffer is complete;
 * `depth` is the samples of the depth buffer attached to it, or -1 when it has none
 */
function fakeGL(
  works: (format: Format, samples: number, depth: number) => boolean,
  options: { errorOn?: (format: Format, samples: number) => boolean; errorOnDepth?: (samples: number) => boolean } = {},
) {
  const calls = { bound: [] as unknown[], deleted: 0, storage: [] as [number, number][], depth: [] as number[] };
  let format: Format = 'RGBA8';
  let samples = 0;
  let depthSamples = -1;
  let depthStored = -1;
  let error = 0;
  const names: Record<number, Format> = { 1: 'RGBA8', 2: 'RGBA16F', 3: 'RGBA32F' };
  const gl: ProbeGL = {
    FRAMEBUFFER: 10, RENDERBUFFER: 11, TEXTURE_2D: 12, COLOR_ATTACHMENT0: 13, DEPTH_ATTACHMENT: 14, DEPTH_COMPONENT24: 8, FRAMEBUFFER_COMPLETE: 36053, NO_ERROR: 0,
    RGBA8: 1, RGBA16F: 2, RGBA32F: 3, RGBA: 4, HALF_FLOAT: 5, FLOAT: 6, UNSIGNED_BYTE: 7,
    getError: () => {
      const e = error;
      error = 0;
      return e;
    },
    createFramebuffer: () => {
      depthSamples = -1;
      return {};
    },
    bindFramebuffer: (_t, f) => void calls.bound.push(f),
    deleteFramebuffer: () => void calls.deleted++,
    createRenderbuffer: () => ({}),
    bindRenderbuffer: () => {},
    deleteRenderbuffer: () => void calls.deleted++,
    renderbufferStorage: (_t, internal) => {
      if (internal === 8) {
        depthStored = 0;
        if (options.errorOnDepth?.(0)) error = 1282;
      }
    },
    renderbufferStorageMultisample: (_t, s, internal) => {
      if (internal === 8) {
        depthStored = s;
        calls.depth.push(s);
        if (options.errorOnDepth?.(s)) error = 1282;
        return;
      }
      samples = s;
      format = names[internal]!;
      calls.storage.push([internal, s]);
      if (options.errorOn?.(format, s)) error = 1282;
    },
    framebufferRenderbuffer: (_t, attachment) => {
      if (attachment === 14) depthSamples = depthStored;
    },
    createTexture: () => ({}),
    bindTexture: () => {},
    deleteTexture: () => void calls.deleted++,
    texImage2D: (_t, _l, internal) => {
      samples = 0;
      format = names[internal]!;
    },
    framebufferTexture2D: () => {},
    checkFramebufferStatus: () => (works(format, samples, depthSamples) ? 36053 : 36054),
  };
  return { gl, calls };
}

describe('film probe: canRender', () => {
  it('says yes for a complete framebuffer and no for an incomplete one', () => {
    expect(canRender(fakeGL(() => true).gl, 'RGBA16F', 0)).toBe(true);
    expect(canRender(fakeGL(() => false).gl, 'RGBA16F', 0)).toBe(false);
    expect(canRender(fakeGL((f, s) => f === 'RGBA16F' && s === 0).gl, 'RGBA16F', 4)).toBe(false);
  });

  it('says no when the storage call raises an error even if the status is complete', () => {
    const { gl } = fakeGL(() => true, { errorOn: (_f, s) => s === 4 });
    expect(canRender(gl, 'RGBA16F', 4)).toBe(false);
    expect(canRender(gl, 'RGBA16F', 2)).toBe(true);
  });

  it('puts the framebuffer binding back and deletes what it made', () => {
    const { gl, calls } = fakeGL(() => true);
    canRender(gl, 'RGBA8', 4);
    expect(calls.bound.at(-1)).toBeNull();
    expect(calls.deleted).toBeGreaterThanOrEqual(2);
  });

  it('does not throw if the context does', () => {
    const { gl } = fakeGL(() => true);
    gl.texImage2D = () => {
      throw new Error('lost');
    };
    expect(canRender(gl, 'RGBA16F', 0)).toBe(false);
  });
});

describe('film probe: the depth buffer of the scene\'s target', () => {
  it('canRender attaches a depth buffer with the same samples as the colour when asked, and none by default', () => {
    const seen: number[] = [];
    const { gl } = fakeGL((_f, _s, depth) => {
      seen.push(depth);
      return true;
    });
    canRender(gl, 'RGBA16F', 4, true);
    canRender(gl, 'RGBA16F', 0, true);
    canRender(gl, 'RGBA16F', 0);
    expect(seen).toEqual([4, 0, -1]);
  });

  it('a device that refuses a depth buffer next to the colour is not trusted with that format', () => {
    const colourOnly = (_f: Format, _s: number, depth: number) => depth < 0;
    expect(canRender(fakeGL(colourOnly).gl, 'RGBA16F', 0)).toBe(true);
    expect(canRender(fakeGL(colourOnly).gl, 'RGBA16F', 0, true)).toBe(false);
    // a colour-only probe would have said half floats with 4 samples; the real target cannot be made
    expect(chooseFilm(fakeGL(colourOnly).gl, 4)).toBeNull();
  });

  it('a multisampled depth buffer that is refused (an error from its storage) costs the samples, not the format', () => {
    const { gl } = fakeGL(() => true, { errorOnDepth: (s) => s === 4 });
    expect(chooseFilm(gl, 4)).toMatchObject({ type: 'half', samples: 2, tried: ['RGBA16F x4'] });
    const none = fakeGL(() => true, { errorOnDepth: (s) => s > 0 });
    expect(chooseFilm(none.gl, 4)).toMatchObject({ type: 'half', samples: 0, tried: ['RGBA16F x4', 'RGBA16F x2'] });
  });

  it('a framebuffer with colour and depth that is complete only up to 2 samples gives 2 samples', () => {
    const film = chooseFilm(fakeGL((_f, s, depth) => depth === s && s <= 2).gl, 4);
    expect(film).toMatchObject({ type: 'half', samples: 2 });
  });

  it('the plain target the multisampled one is resolved into is probed with its depth buffer too', () => {
    let plainWithDepth = 0;
    const { gl } = fakeGL((_f, s, depth) => {
      if (s === 0 && depth === 0) plainWithDepth++;
      return true;
    });
    chooseFilm(gl, 4);
    expect(plainWithDepth).toBe(1);
  });

  it('probing again on a context that has come back picks what the new context can do', () => {
    const before = fakeGL(() => true).gl;
    expect(chooseFilm(before, 4)).toMatchObject({ type: 'half', samples: 4 });
    // the same page, a context that now has no half-float buffers
    const after = fakeGL((f) => f === 'RGBA8').gl;
    expect(chooseFilm(after, 4)).toMatchObject({ type: 'byte', samples: 4, tried: ['RGBA16F'] });
    // and one that now has nothing
    expect(chooseFilm(fakeGL(() => false).gl, 4)).toBeNull();
  });
});

describe('film probe: chooseFilm', () => {
  it('takes half floats with 4 samples when the device does both', () => {
    expect(chooseFilm(fakeGL(() => true).gl, 4)).toEqual({ type: 'half', samples: 4, tried: [] });
  });

  it('steps down to 2 samples, then to none, before giving up half floats', () => {
    expect(chooseFilm(fakeGL((f, s) => s <= 2).gl, 4)).toMatchObject({ type: 'half', samples: 2, tried: ['RGBA16F x4'] });
    expect(chooseFilm(fakeGL((f, s) => s === 0).gl, 4)).toMatchObject({ type: 'half', samples: 0, tried: ['RGBA16F x4', 'RGBA16F x2'] });
  });

  it('a device with multisampled 8-bit but no half-float multisampling still gets half floats', () => {
    const film = chooseFilm(fakeGL((f, s) => (f === 'RGBA8' ? true : s === 0)).gl, 4);
    expect(film).toMatchObject({ type: 'half', samples: 0 });
  });

  it('falls back to 8 bits a channel when no half-float framebuffer is complete', () => {
    expect(chooseFilm(fakeGL((f) => f === 'RGBA8').gl, 4)).toMatchObject({ type: 'byte', samples: 4 });
    expect(chooseFilm(fakeGL((f, s) => f === 'RGBA8' && s === 0).gl, 4)).toMatchObject({ type: 'byte', samples: 0 });
  });

  it('reports nothing when no framebuffer is complete: the scene then says so instead of drawing an empty window', () => {
    expect(chooseFilm(fakeGL(() => false).gl, 4)).toBeNull();
  });

  it('never asks for samples the build does not want (the low build)', () => {
    const { gl, calls } = fakeGL(() => true);
    expect(chooseFilm(gl, 0)).toMatchObject({ type: 'half', samples: 0 });
    expect(calls.storage).toEqual([]);
  });

  it('a multisampled target is only trusted when its resolve target (plain, same format) is complete too', () => {
    // multisampled half float is fine but a plain half-float texture is not: not half float at all
    const film = chooseFilm(fakeGL((f, s) => f === 'RGBA8' || (f === 'RGBA16F' && s > 0)).gl, 4);
    expect(film?.type).toBe('byte');
  });
});
