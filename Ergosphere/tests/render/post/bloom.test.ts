// The bloom's numbers (level sizes, filter taps), the post layers as the registry will find
// them, and every shader of the plan put through the kit's include expansion, so that a
// misspelt chunk name or a missing registration fails here and not on someone's GPU.
import { SKY_POINTS_CHUNK, SKY_STAR_CHUNK } from '../../../src/render/sky/sky.glsl';
import { describe, expect, it } from 'vitest';
import { GLSL_CHUNKS } from '../../../src/contracts/render';
import { ChunkRegistry, expandShader } from '../../../src/gfx/chunks';
import { FULLSCREEN_VERT, QUAD_CHUNK, SELFTEST_CHUNK } from '../../../src/gfx/index';
import { collect } from '../../../src/registry/collect';
import { ACCUMULATE_FRAG, COMPOSE_FRAG, DISTANCE_FRAG, FALLBACK_FRAG, HDR_SAFE_CHUNK, PIPELINE_SELF_TEST, SCENE_DEPTH_CHUNK, SKY_RESOLVE_CHUNK, SKY_RESOLVE_SELF_TEST, STAR_POINTS_SELF_TEST } from '../../../src/render/pipeline/pipeline.glsl';
import {
  AIRY_FIRST_ZERO,
  BLOOM_AIRY_RING_PX,
  BLOOM_DOWN_TAPS,
  BLOOM_INNER_PX,
  BLOOM_MAX_LEVELS,
  BLOOM_MIN_SIDE,
  BLOOM_SPREAD,
  BLOOM_UP_TAPS,
  BLOOM_WEIGHT,
  BLOOM_DISPLAY_CEILING,
  BLOOM_NO_CEILING,
  airyOutside,
  bloomCeiling,
  bloomLevelCount,
  bloomLimit,
  bloomSide,
} from '../../../src/render/post/bloom';
import * as postLayerModule from '../../../src/render/post/layer';
import { BLOOM_DOWN_FRAG, BLOOM_LIMIT_CHUNK, BLOOM_UP_FRAG, OUTPUT_FRAG, POST_SELF_TEST, TONEMAP_CHUNK } from '../../../src/render/post/post.glsl';
import { TEST_BARS_FRAG, TEST_CARD_FRAG, TEST_OVERLAY_FRAG } from '../../../src/render/post/testcard.glsl';

describe('bloom filters', () => {
  it('have weights that sum to exactly one, so no light is made or lost', () => {
    for (const taps of [BLOOM_DOWN_TAPS, BLOOM_UP_TAPS]) expect(taps.reduce((sum, t) => sum + t.weight, 0)).toBe(1);
  });

  it('downsample: thirteen taps with the published weights', () => {
    // Jimenez 2014 (as repeated in Christensen 2022): centre 0.125; the four inner taps at
    // (+-1, +-1) 0.125 each; the four edge taps at distance 2 0.0625 each; the four corners 0.03125 each.
    expect(BLOOM_DOWN_TAPS).toHaveLength(13);
    const weightAt = (x: number, y: number): number | undefined => BLOOM_DOWN_TAPS.find((t) => t.x === x && t.y === y)?.weight;
    expect(weightAt(0, 0)).toBe(0.125);
    for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) expect(weightAt(x!, y!)).toBe(0.125);
    for (const [x, y] of [[0, 2], [0, -2], [2, 0], [-2, 0]]) expect(weightAt(x!, y!)).toBe(0.0625);
    for (const [x, y] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) expect(weightAt(x!, y!)).toBe(0.03125);
  });

  it('downsample: every texel of the level above counts the same, so a moving point does not flicker', () => {
    // With bilinear filtering a tap at an odd offset from the destination's centre (which sits
    // on a corner of four source texels) covers a 2 by 2 block. Add up what each source texel
    // gets from all destination texels: it must be the same for every one of them.
    const size = 16;
    const total = new Float64Array(size * size);
    for (let dy = 0; dy < size / 2; dy++) {
      for (let dx = 0; dx < size / 2; dx++) {
        for (const t of BLOOM_DOWN_TAPS) {
          // The tap is at source coordinate (2 dx + 1 + t.x, 2 dy + 1 + t.y), a texel corner.
          for (const [ox, oy] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) {
            const sx = (2 * dx + 1 + t.x + ox! + size) % size;
            const sy = (2 * dy + 1 + t.y + oy! + size) % size;
            total[sy * size + sx]! += t.weight / 4;
          }
        }
      }
    }
    // Each source texel is a quarter of a destination texel.
    for (const v of total) expect(v).toBeCloseTo(0.25, 12);
  });

  it('upsample: a 3 by 3 tent', () => {
    expect(BLOOM_UP_TAPS).toHaveLength(9);
    for (const t of BLOOM_UP_TAPS) expect(t.weight).toBe((2 - Math.abs(t.x)) * (2 - Math.abs(t.y)) / 16);
  });

  it('is mixed in at a few percent', () => {
    expect(BLOOM_WEIGHT).toBeGreaterThan(0);
    expect(BLOOM_WEIGHT).toBeLessThanOrEqual(0.1);
    expect(BLOOM_SPREAD).toBeGreaterThan(0);
    expect(BLOOM_SPREAD).toBeLessThan(1);
  });
});

describe('the bloom as a camera\'s point-spread function (Rev 4)', () => {
  // Bessel's integral, J_n(x) = (1/pi) * integral from 0 to pi of cos(n t - x sin t) dt, by
  // Simpson's rule: the reference the far-field formula is checked against.
  const bessel = (n: number, x: number): number => {
    const steps = 2000;
    let sum = 0;
    for (let i = 0; i <= steps; i++) {
      const t = (Math.PI * i) / steps;
      const w = i === 0 || i === steps ? 1 : i % 2 === 1 ? 4 : 2;
      sum += w * Math.cos(n * t - x * Math.sin(t));
    }
    return sum / (3 * steps);
  };
  // Light of an Airy pattern outside radius v: J0(v)^2 + J1(v)^2 (Rayleigh; Born and Wolf section 8.5.2).
  const outside = (v: number): number => bessel(0, v) ** 2 + bessel(1, v) ** 2;

  it('takes the first dark ring at the first zero of J1, 3.8317', () => {
    expect(Math.abs(bessel(1, AIRY_FIRST_ZERO))).toBeLessThan(1e-4);
    // The Airy pattern's well-known 84 percent inside the first dark ring.
    expect(1 - outside(AIRY_FIRST_ZERO)).toBeCloseTo(0.838, 3);
  });

  it('uses the far-field share 2 / (pi v), which the exact formula approaches beyond a few rings', () => {
    let worst = 0;
    for (const radius of [2, 3, 4, 8, 16, 32]) {
      const v = (AIRY_FIRST_ZERO * radius) / BLOOM_AIRY_RING_PX;
      // The exact share wobbles round 2 / (pi v) by a term of order 1/v^2; average over one wobble.
      let mean = 0;
      for (let k = 0; k < 64; k++) mean += outside(v + (Math.PI * k) / 64) / 64;
      worst = Math.max(worst, Math.abs(airyOutside(radius, BLOOM_AIRY_RING_PX) / mean - 1));
    }
    // Measured: 5.0 percent of the share (0.1 percent of the light) at 2 px, falling as 1/v farther out.
    console.log(`Airy far field against Rayleigh's formula, 2 to 32 px: worst ${(100 * worst).toFixed(2)} percent`);
    expect(worst).toBeLessThan(0.06);
  });

  it('puts the camera\'s light beyond two pixels in the bloom, and halves it with each doubling of radius', () => {
    expect(BLOOM_WEIGHT).toBeCloseTo(2 / (Math.PI * ((AIRY_FIRST_ZERO * BLOOM_INNER_PX) / BLOOM_AIRY_RING_PX)), 12);
    expect(BLOOM_WEIGHT).toBeCloseTo(0.0208, 4);
    // The share beyond radius 2R over the share beyond R, for the 1/radius far field.
    expect(airyOutside(8, BLOOM_AIRY_RING_PX) / airyOutside(4, BLOOM_AIRY_RING_PX)).toBeCloseTo(BLOOM_SPREAD, 12);
  });
});

describe('bloom levels', () => {
  it('halve from half the frame down to a few texels', () => {
    expect(bloomLevelCount(2560, 1440)).toBe(BLOOM_MAX_LEVELS);
    expect([bloomSide(2560, 0), bloomSide(1440, 0)]).toEqual([1280, 720]);
    expect([bloomSide(2560, 7), bloomSide(1440, 7)]).toEqual([10, 5]);
    // A phone held upright: 618 by 1373.
    const n = bloomLevelCount(618, 1373);
    expect(n).toBe(7);
    expect(Math.min(bloomSide(618, n - 1), bloomSide(1373, n - 1))).toBeGreaterThanOrEqual(BLOOM_MIN_SIDE);
    expect(Math.min(bloomSide(618, n), bloomSide(1373, n))).toBeLessThan(BLOOM_MIN_SIDE);
  });

  it('always has at least one level, of at least one texel', () => {
    for (const [w, h] of [[1, 1], [2, 2], [7, 3], [64, 36], [16384, 4]] as const) {
      const n = bloomLevelCount(w, h);
      expect(n).toBeGreaterThanOrEqual(1);
      expect(n).toBeLessThanOrEqual(BLOOM_MAX_LEVELS);
      for (let i = 0; i < n; i++) {
        expect(bloomSide(w, i)).toBeGreaterThanOrEqual(1);
        expect(bloomSide(h, i)).toBeGreaterThanOrEqual(1);
      }
    }
    expect(bloomLevelCount(64, 36)).toBe(3);
  });
});

describe('the display view ceiling on glare (Rev 9, 2026-12-05)', () => {
  it('is 64 times white after exposure in the display view, and absent in true colour', () => {
    expect(BLOOM_DISPLAY_CEILING).toBe(64);
    expect(bloomCeiling(false, 1)).toBe(64);
    // Closed down three stops, a surface may be eight times brighter in the scene before it is limited.
    expect(bloomCeiling(false, 2 ** -3)).toBe(512);
    expect(bloomCeiling(false, 4)).toBe(16);
    for (const exposure of [1, 2 ** -8, 2 ** 8]) expect(bloomCeiling(true, exposure)).toBe(BLOOM_NO_CEILING);
    for (const bad of [0, -1, Number.NaN, Infinity]) expect(bloomCeiling(false, bad)).toBe(BLOOM_NO_CEILING);
    expect(bloomCeiling(false, 1e-9)).toBe(BLOOM_NO_CEILING);
  });

  it('keeps hue and brings the largest channel down to the ceiling, leaving dimmer colours alone', () => {
    // A 31,000 K star's surface, about (420, 500, 640) in linear sRGB.
    const star = bloomLimit([420, 500, 640], 64);
    expect(Math.max(...star)).toBeCloseTo(64, 10);
    expect(star[0] / star[2]).toBeCloseTo(420 / 640, 12);
    expect(star[1] / star[2]).toBeCloseTo(500 / 640, 12);
    expect(bloomLimit([0.5, 0.3, 0.1], 64)).toEqual([0.5, 0.3, 0.1]);
    expect(bloomLimit([64, 1, 0], 64)).toEqual([64, 1, 0]);
    expect(bloomLimit([2, 1, 0], 0)).toEqual([0, 0, 0]);
    expect(bloomLimit([2, 1, 0], -5)).toEqual([0, 0, 0]);
  });

  it('is applied to every texel the way up reads', () => {
    expect(BLOOM_UP_FRAG).toMatch(/#include <bloomlimit>/);
    expect(BLOOM_UP_FRAG).toMatch(/return bloomLimit\(hdrSafe\(texture\(u_source, v_uv \+ offset \* u_texel\)\.rgb\), u_ceiling\);/);
    // The way down, which the exposure meter reads, is not limited.
    expect(BLOOM_DOWN_FRAG).not.toMatch(/bloomLimit/);
  });
});

describe('the post layers as the registry finds them', () => {
  it('are three layers of the post stage, in the order bloom, exposure, output', () => {
    const found = collect<(typeof postLayerModule.layers)[number]>({ 'src/render/post/layer.ts': postLayerModule }, 'layers');
    expect(found.map((l) => l.id)).toEqual(['post.bloom', 'post.exposure', 'post.output']);
    expect(found.every((l) => l.stage === 'post')).toBe(true);
    expect(found.map((l) => l.order)).toEqual([...found.map((l) => l.order)].sort((a, b) => a - b));
    expect(new Set(found.map((l) => l.order)).size).toBe(3);
  });
});

describe('shader text', () => {
  const chunks = new ChunkRegistry();
  chunks.register('quad', QUAD_CHUNK);
  chunks.register('selftest', SELFTEST_CHUNK);
  chunks.register('scenedepth', SCENE_DEPTH_CHUNK);
  chunks.register('hdrsafe', HDR_SAFE_CHUNK);
  chunks.register('skyresolve', SKY_RESOLVE_CHUNK);
  chunks.register('skystar', SKY_STAR_CHUNK);
  chunks.register('skypoints', SKY_POINTS_CHUNK);
  chunks.register('tonemap', TONEMAP_CHUNK);
  chunks.register('bloomlimit', BLOOM_LIMIT_CHUNK);
  const shaders = { DISTANCE_FRAG, COMPOSE_FRAG, ACCUMULATE_FRAG, FALLBACK_FRAG, PIPELINE_SELF_TEST, SKY_RESOLVE_SELF_TEST, STAR_POINTS_SELF_TEST, BLOOM_DOWN_FRAG, BLOOM_UP_FRAG, OUTPUT_FRAG, POST_SELF_TEST, TEST_CARD_FRAG, TEST_BARS_FRAG, TEST_OVERLAY_FRAG, FULLSCREEN_VERT };

  it('expands with only the chunks this plan registers', () => {
    for (const [name, source] of Object.entries(shaders)) {
      const text = expandShader(source, chunks, { name }).text;
      expect(text.startsWith('#version 300 es'), name).toBe(true);
      const code = text.replace(/\/\/.*$/gm, '');
      expect(code, name).not.toMatch(/#include/);
      // Numbers written into the text by a template must have come out as numbers.
      expect(code, name).not.toMatch(/NaN|undefined|Infinity|\[object/);
    }
  });

  it('declares high precision everywhere and writes every float constant as a float', () => {
    for (const [name, source] of Object.entries(shaders)) {
      expect(source, name).toMatch(/precision highp float;/);
      expect(source, name).not.toMatch(/\b(mediump|lowp)\b/);
    }
    // A bare integer where a float is wanted does not compile in GLSL ES.
    expect(SCENE_DEPTH_CHUNK).toMatch(/const float SCENE_DEPTH_OCTAVES = 1\.0e\+2;/);
    expect(SCENE_DEPTH_CHUNK).toMatch(/const float LENS_SKY_DISTANCE = 1\.0e\+30;/);
    expect(TONEMAP_CHUNK).toMatch(/const float TONEMAP_START = 7\.6e-1;/);
    expect(BLOOM_DOWN_FRAG.match(/\* tap\(/g)).toHaveLength(13);
    expect(BLOOM_UP_FRAG.match(/\* tap\(/g)).toHaveLength(9);
  });

  it('names the tonemap chunk as the contracts do', () => {
    expect(GLSL_CHUNKS.tonemap).toBe('T06');
    expect(TONEMAP_CHUNK).toMatch(/vec3 tonemap\(vec3 color, int curve\)/);
    expect(TONEMAP_CHUNK).toMatch(/vec3 linearToSrgb\(vec3 c\)/);
  });
});
