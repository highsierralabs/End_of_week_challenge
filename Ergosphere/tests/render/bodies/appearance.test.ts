// What a rasterized body looks like: a star's colour and brightness, the light it keeps when it
// shrinks below a pixel, and the look a planet gets from its id.
import { describe, expect, it } from 'vitest';
import { createRng } from '../../../src/contracts/math';
import { GM_EARTH_M3_S2, GM_JUPITER_M3_S2, GM_SUN_M3_S2, T_EFF_SUN_K } from '../../../src/contracts/units';
import {
  BANDED_MASS,
  POINT_BLEND_HI_PX,
  POINT_BLEND_LO_PX,
  POINT_SIGMA_PX,
  STAR_DISC_MEAN,
  STAR_LIMB_U,
  STAR_SUN_RADIANCE,
  bodyTint,
  hashId,
  linearToSrgb,
  parseColour,
  planetLook,
  srgbToLinear,
  starDiscShare,
  starDisplayScale,
  starLimb,
  starPointPeak,
  starRadiance,
} from '../../../src/render/bodies/appearance';
import { BODY_FRAG, PLANET_SURFACE_CHUNK, STAR_SURFACE_CHUNK } from '../../../src/render/bodies/bodies.glsl';

/** Luminance of linear sRGB (IEC 61966-2-1: the Y row of the sRGB to XYZ matrix). */
const luminance = (c: ArrayLike<number>): number => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;

describe('a star\'s surface', () => {
  it('has the chosen radiance at the Sun\'s temperature and the blackbody\'s own steepness away from it', () => {
    const sun = [0, 0, 0];
    starRadiance(T_EFF_SUN_K, sun);
    expect(luminance(sun)).toBeCloseTo(STAR_SUN_RADIANCE, 2);
    const hot = [0, 0, 0];
    const cool = [0, 0, 0];
    starRadiance(30000, hot);
    starRadiance(3000, cool);
    // The numbers the notes quote: about 66 times at 30,000 K, about a sixtieth at 3,000 K.
    expect(luminance(hot) / luminance(sun)).toBeGreaterThan(60);
    expect(luminance(hot) / luminance(sun)).toBeLessThan(72);
    expect(luminance(sun) / luminance(cool)).toBeGreaterThan(50);
    expect(luminance(sun) / luminance(cool)).toBeLessThan(70);
    // Hotter is bluer, cooler is redder.
    expect(hot[2]! / hot[0]!).toBeGreaterThan(sun[2]! / sun[0]!);
    expect(cool[2]! / cool[0]!).toBeLessThan(sun[2]! / sun[0]!);
  });

  it('is finite and bounded for any temperature', () => {
    const out = [0, 0, 0];
    for (const k of [0, -5, NaN, Infinity, 1, 500, 1e6, 1e12]) {
      starRadiance(k, out);
      for (const c of out) {
        expect(Number.isFinite(c)).toBe(true);
        expect(c).toBeGreaterThanOrEqual(0);
        expect(c).toBeLessThanOrEqual(2.5 * 6e4);
      }
    }
  });

  it('darkens to its edge by the linear law, whose mean over the disc is 1 - u / 3', () => {
    expect(starLimb(1)).toBe(1);
    expect(starLimb(0)).toBeCloseTo(1 - STAR_LIMB_U, 15);
    expect(starLimb(-3)).toBeCloseTo(1 - STAR_LIMB_U, 15);
    // The grey atmosphere in the Eddington approximation, (2 + 3 mu) / 5, is the law at u = 0.6
    // (a textbook result quoted from memory; see appearance.ts).
    for (const mu of [0, 0.25, 0.5, 1]) expect(starLimb(mu)).toBeCloseTo((2 + 3 * mu) / 5, 14);
    // Mean over the disc: a ring at sine s of the angle from the centre has area 2 pi s ds and mu = sqrt(1 - s^2).
    let sum = 0;
    const n = 20000;
    for (let i = 0; i < n; i++) {
      const s = (i + 0.5) / n;
      sum += 2 * s * starLimb(Math.sqrt(1 - s * s)) * (1 / n);
    }
    expect(sum).toBeCloseTo(STAR_DISC_MEAN, 6);
  });

  it('carries the same light as a disc and as a point, at every size in between', () => {
    // On a pixel grid, as the GPU sums it: the Gaussian point at any offset from the grid.
    const rng = createRng(7);
    for (const theta of [0.02, 0.3, 0.9, 1.2, 1.5, 1.9]) {
      const ox = rng.next();
      const oy = rng.next();
      let point = 0;
      for (let y = -6; y <= 6; y++) {
        for (let x = -6; x <= 6; x++) {
          const r2 = (x + 0.5 - ox) ** 2 + (y + 0.5 - oy) ** 2;
          point += starPointPeak(theta) * Math.exp(-r2 / (2 * POINT_SIGMA_PX * POINT_SIGMA_PX));
        }
      }
      const disc = STAR_DISC_MEAN * Math.PI * theta * theta;
      expect(point / disc).toBeGreaterThan(0.998);
      expect(point / disc).toBeLessThan(1.002);
      // So any mix of the two has the disc's light.
      const share = starDiscShare(theta);
      expect((share * disc + (1 - share) * point) / disc).toBeCloseTo(1, 2);
    }
    expect(starDiscShare(POINT_BLEND_LO_PX)).toBe(0);
    expect(starDiscShare(POINT_BLEND_HI_PX)).toBe(1);
    expect(starDiscShare(0.5 * (POINT_BLEND_LO_PX + POINT_BLEND_HI_PX))).toBeCloseTo(0.5, 12);
  });

  it('has the same constants in the shader as in TypeScript', () => {
    // A number as the shader file writes it: always with a decimal point.
    const literal = (x: number): string => {
      const text = x.toExponential();
      return text.includes('.') ? text : text.replace('e', '.0e');
    };
    expect(STAR_SURFACE_CHUNK).toContain(`STAR_LIMB_U = ${literal(STAR_LIMB_U)};`);
    expect(STAR_SURFACE_CHUNK).toContain(`STAR_DISC_MEAN = ${literal(STAR_DISC_MEAN)};`);
    expect(STAR_SURFACE_CHUNK).toContain(`POINT_SIGMA_PX = ${literal(POINT_SIGMA_PX)};`);
    for (const name of ['starLimb', 'starDiscShare', 'starPointPeak']) expect(STAR_SURFACE_CHUNK).toContain(`float ${name}(`);
    for (const name of ['planetPattern', 'planetShade']) expect(PLANET_SURFACE_CHUNK).toContain(`vec3 ${name}(`);
    for (const chunk of ['scenedepth', 'hdrsafe', 'starsurface', 'planetsurface']) expect(BODY_FRAG).toContain(`#include <${chunk}>`);
    expect(BODY_FRAG).toContain('gl_FragDepth = sceneDepth(');
  });
});

describe('colours', () => {
  it('hash an id the same way every time (FNV-1a)', () => {
    // The offset basis is the hash of the empty string by definition of FNV-1a.
    expect(hashId('')).toBe(0x811c9dc5);
    // One step by hand: (basis xor 0x61) times the 32-bit FNV prime 16777619, modulo 2^32.
    expect(hashId('a')).toBe(Number((BigInt(0x811c9dc5 ^ 0x61) & 0xffffffffn) * 16777619n & 0xffffffffn));
    expect(hashId('earth')).toBe(hashId('earth'));
    expect(hashId('earth')).not.toBe(hashId('mars'));
  });

  it('convert between sRGB and linear light', () => {
    // IEC 61966-2-1: the two branches meet at 0.04045, and mid grey 0.5 is 0.2140 linear.
    expect(srgbToLinear(0)).toBe(0);
    expect(srgbToLinear(1)).toBeCloseTo(1, 14);
    expect(srgbToLinear(0.5)).toBeCloseTo(0.21404, 5);
    expect(srgbToLinear(0.04045)).toBeCloseTo(0.04045 / 12.92, 12);
    for (const c of [0, 0.001, 0.02, 0.2, 0.7, 1]) expect(srgbToLinear(linearToSrgb(c))).toBeCloseTo(c, 12);
    const out = [9, 9, 9];
    expect(parseColour('#ff8000', out)).toBe(true);
    expect(out[0]).toBeCloseTo(1, 14);
    expect(out[1]).toBeCloseTo(srgbToLinear(128 / 255), 14);
    expect(out[2]).toBe(0);
    for (const bad of [null, undefined, '', 'red', '#fff', '#gggggg', '#1234567']) expect(parseColour(bad, out)).toBe(false);
  });

  it('give every planet a look of its own that does not change', () => {
    const a = planetLook('earth', GM_EARTH_M3_S2 / GM_SUN_M3_S2, null);
    const again = planetLook('earth', GM_EARTH_M3_S2 / GM_SUN_M3_S2, null);
    const b = planetLook('jupiter', GM_JUPITER_M3_S2 / GM_SUN_M3_S2, null);
    expect(a).toEqual(again);
    expect(a.seed).not.toBe(b.seed);
    // Ten Earth masses is the line: Jupiter is banded, the Earth is not.
    expect(BANDED_MASS).toBeCloseTo(3.003e-5, 7);
    expect(a.banded).toBe(false);
    expect(b.banded).toBe(true);
    for (const look of [a, b]) {
      expect(Math.hypot(look.axis[0], look.axis[1], look.axis[2])).toBeCloseTo(1, 14);
      expect(look.axis[2]).toBeGreaterThan(Math.cos(0.51));
      expect(look.seed).toBeGreaterThanOrEqual(0);
      expect(look.seed).toBeLessThanOrEqual(1);
      for (const c of look.base) expect(c >= 0 && c <= 1).toBe(true);
    }
    const own = planetLook('earth', 1e-6, '#336699');
    expect(own.base[0]).toBeCloseTo(srgbToLinear(0x33 / 255), 14);
    expect(own.base[2]).toBeCloseTo(srgbToLinear(0x99 / 255), 14);
  });

  it('tint a trail by what the body is', () => {
    const out = [0, 0, 0];
    bodyTint('s', 'star', null, 3000, out);
    expect(Math.max(...out)).toBeCloseTo(1, 14);
    expect(out[0]).toBeGreaterThan(out[2]!);
    bodyTint('s', 'star', null, 30000, out);
    expect(out[2]).toBeGreaterThan(out[0]!);
    bodyTint('p', 'probe', '#00ff00', null, out);
    expect(out).toEqual([0, 1, 0]);
    bodyTint('p', 'probe', null, null, out);
    for (const c of out) expect(c > 0 && c <= 1).toBe(true);
    bodyTint('x', 'planet', null, null, out);
    expect(Math.max(...out)).toBeCloseTo(1, 14);
  });
});

describe('the surface of a star in the display view (Rev 8)', () => {
  it('holds the centre of a hot star at the luminance of the Sun, hue kept, and leaves the Sun and cooler stars alone', () => {
    // The factor is min(1, STAR_SUN_RADIANCE / Y(starRadiance(T))) (plan T06 Rev 9's proposal).
    for (const kelvin of [2900, 3500, T_EFF_SUN_K]) expect(starDisplayScale(kelvin)).toBeCloseTo(1, 6);
    for (const kelvin of [15500, 31000, 40000]) {
      const c = [0, 0, 0];
      starRadiance(kelvin, c);
      const k = starDisplayScale(kelvin);
      expect(k).toBeLessThan(0.1);
      expect(luminance(c) * k).toBeCloseTo(STAR_SUN_RADIANCE, 6);
    }
    // Computed with the tone curve's twin (plan T06): 31,000 K at exposure 0 stores about
    // (231, 236, 255) once scaled, (255, 255, 255) before; 3,500 K stays orange.
    expect(starDisplayScale(31000)).toBeCloseTo(0.0144, 3);
    for (const bad of [0, -1, NaN, Infinity]) {
      const k = starDisplayScale(bad);
      expect(k > 0 && k <= 1).toBe(true);
    }
  });
});
