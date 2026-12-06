// The device probe for the picture's buffers (plan T04 follow-up 5): which format and how many
// samples a context can really draw into, found by building a framebuffer and asking it.
import { describe, expect, it } from 'vitest';
import { canRender, chooseFilm, type ProbeGL } from '../../src/render/film';

type Format = 'RGBA8' | 'RGBA16F' | 'RGBA32F';

/** a context stand-in: `works(format, samples)` decides whether the framebuffer is complete */
function fakeGL(works: (format: Format, samples: number) => boolean, options: { errorOn?: (format: Format, samples: number) => boolean } = {}) {
  const calls = { bound: [] as unknown[], deleted: 0, storage: [] as [number, number][] };
  let format: Format = 'RGBA8';
  let samples = 0;
  let error = 0;
  const names: Record<number, Format> = { 1: 'RGBA8', 2: 'RGBA16F', 3: 'RGBA32F' };
  const gl: ProbeGL = {
    FRAMEBUFFER: 10, RENDERBUFFER: 11, TEXTURE_2D: 12, COLOR_ATTACHMENT0: 13, FRAMEBUFFER_COMPLETE: 36053, NO_ERROR: 0,
    RGBA8: 1, RGBA16F: 2, RGBA32F: 3, RGBA: 4, HALF_FLOAT: 5, FLOAT: 6, UNSIGNED_BYTE: 7,
    getError: () => {
      const e = error;
      error = 0;
      return e;
    },
    createFramebuffer: () => ({}),
    bindFramebuffer: (_t, f) => void calls.bound.push(f),
    deleteFramebuffer: () => void calls.deleted++,
    createRenderbuffer: () => ({}),
    bindRenderbuffer: () => {},
    deleteRenderbuffer: () => void calls.deleted++,
    renderbufferStorageMultisample: (_t, s, internal) => {
      samples = s;
      format = names[internal]!;
      calls.storage.push([internal, s]);
      if (options.errorOn?.(format, s)) error = 1282;
    },
    framebufferRenderbuffer: () => {},
    createTexture: () => ({}),
    bindTexture: () => {},
    deleteTexture: () => void calls.deleted++,
    texImage2D: (_t, _l, internal) => {
      samples = 0;
      format = names[internal]!;
    },
    framebufferTexture2D: () => {},
    checkFramebufferStatus: () => (works(format, samples) ? 36053 : 36054),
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
