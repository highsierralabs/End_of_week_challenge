// The full-size sky lookup (plan T06 rev 6): when it may interpolate the lens texels' sky
// directions, how exact the interpolation is for a lens that is smooth over a texel, the mip
// level it picks, where a pixel falls among the texels, and the Catmull-Rom weights of the
// sharper upsampler. The GPU twin is compared with these by selftest.ts.
import { describe, expect, it } from 'vitest';
import { skyLod } from '../../../src/render/lens/scene';
import { SKY_LOD_MAX, SKY_SPREAD_PIXELS, catmullRomWeights, skyMaxSpread, skyPointSigma, skyResolve, skyTexelPlace, type SkyTexel } from '../../../src/render/pipeline/resolve';
import { starRadiance } from '../../../src/render/sky/splat';
import { skyResolveCases } from '../../../src/render/pipeline/selftest';

type V3 = [number, number, number];
const unit = (v: V3): V3 => {
  const n = Math.hypot(...v);
  return [v[0] / n, v[1] / n, v[2] / n];
};

/** A camera looking down +z with no lens: the direction of lens position (x, y), in texels. */
function pinhole(x: number, y: number, pixel: number): V3 {
  return unit([x * pixel, y * pixel, 1]);
}

const texel = (v: V3, w = 1): SkyTexel => [v[0], v[1], v[2], w];

describe('skyResolve', () => {
  const pixel = 2e-3;
  const maxSpread = SKY_SPREAD_PIXELS * pixel;

  it('recovers a pinhole camera between four texels to 1e-6 rad', () => {
    let worst = 0;
    for (const [fx, fy] of [[0, 0], [0.25, 0.75], [0.5, 0.5], [0.9, 0.1], [-0.4, 0.3], [1.4, 1.2]] as const) {
      const r = skyResolve(texel(pinhole(10, 20, pixel)), texel(pinhole(11, 20, pixel)), texel(pinhole(10, 21, pixel)), texel(pinhole(11, 21, pixel)), fx, fy, 0.5, 0.5, 2048, maxSpread);
      expect(r.ok).toBe(true);
      const want = pinhole(10 + fx, 20 + fy, pixel);
      worst = Math.max(worst, Math.hypot(r.dir[0] - want[0], r.dir[1] - want[1], r.dir[2] - want[2]));
    }
    expect(worst).toBeLessThan(1e-6);
  });

  it('picks the lens pass own mip level for an unlensed view at full size', () => {
    // At a lens scale of 0.5 a full-size pixel spans half a lens texel: the level is the one the
    // lens pass would pick for a lens target of twice the height (skyLod in src/render/lens/scene.ts).
    const tanHalf = 0.5;
    const lensHeight = 450;
    const p = (2 * tanHalf) / lensHeight;
    const r = skyResolve(texel(pinhole(0, 0, p)), texel(pinhole(1, 0, p)), texel(pinhole(0, 1, p)), texel(pinhole(1, 1, p)), 0.5, 0.5, 0.5, 0.5, 2048, SKY_SPREAD_PIXELS * p);
    expect(r.ok).toBe(true);
    expect(r.lod).toBeCloseTo(skyLod(tanHalf, 2 * lensHeight, 2048), 5);
  });

  it('picks a lower level where the lens magnifies, and never below 0 or above the cap', () => {
    const plain = skyResolve(texel(pinhole(0, 0, 1e-3)), texel(pinhole(1, 0, 1e-3)), texel(pinhole(0, 1, 1e-3)), texel(pinhole(1, 1, 1e-3)), 0.5, 0.5, 1, 1, 2048, 1);
    const magnified = skyResolve(texel(pinhole(0, 0, 2.5e-4)), texel(pinhole(1, 0, 2.5e-4)), texel(pinhole(0, 1, 2.5e-4)), texel(pinhole(1, 1, 2.5e-4)), 0.5, 0.5, 1, 1, 2048, 1);
    expect(magnified.lod).toBeLessThan(plain.lod);
    expect(magnified.lod).toBeGreaterThanOrEqual(0);
    const huge = skyResolve(texel(pinhole(0, 0, 0.3)), texel(pinhole(1, 0, 0.3)), texel(pinhole(0, 1, 0.3)), texel(pinhole(1, 1, 0.3)), 0.5, 0.5, 64, 64, 2048, 10);
    expect(huge.lod).toBe(SKY_LOD_MAX);
  });

  it('keeps the factor between its neighbours', () => {
    const r = skyResolve(texel(pinhole(0, 0, pixel), 1), texel(pinhole(1, 0, pixel), 1.5), texel(pinhole(0, 1, pixel), 1), texel(pinhole(1, 1, pixel), 1.5), 1.5, 0.5, 0.5, 0.5, 2048, maxSpread);
    expect(r.ok).toBe(true);
    expect(r.weight).toBeGreaterThanOrEqual(1);
    expect(r.weight).toBeLessThanOrEqual(1.5);
  });

  it('refuses a texel that is not sky alone, a NaN, a factor jump and a spread past the limit', () => {
    const a = texel(pinhole(0, 0, pixel));
    const b = texel(pinhole(1, 0, pixel));
    const c = texel(pinhole(0, 1, pixel));
    const d = texel(pinhole(1, 1, pixel));
    expect(skyResolve(a, b, c, d, 0.5, 0.5, 0.5, 0.5, 2048, maxSpread).ok).toBe(true);
    expect(skyResolve(a, [b[0], b[1], b[2], 0], c, d, 0.5, 0.5, 0.5, 0.5, 2048, maxSpread).ok).toBe(false);
    expect(skyResolve(a, [b[0], b[1], b[2], Number.NaN], c, d, 0.5, 0.5, 0.5, 0.5, 2048, maxSpread).ok).toBe(false);
    expect(skyResolve(a, [Number.NaN, b[1], b[2], 1], c, d, 0.5, 0.5, 0.5, 0.5, 2048, maxSpread).ok).toBe(false);
    expect(skyResolve(a, [b[0], b[1], b[2], 2.5], c, d, 0.5, 0.5, 0.5, 0.5, 2048, maxSpread).ok).toBe(false);
    // Neighbours on opposite sides of the hole: the directions are far apart.
    expect(skyResolve(a, texel(pinhole(SKY_SPREAD_PIXELS + 1, 0, pixel)), c, d, 0.5, 0.5, 0.5, 0.5, 2048, maxSpread).ok).toBe(false);
    expect(skyResolve(a, texel([-a[0], -a[1], -a[2]]), c, d, 0.5, 0.5, 0.5, 0.5, 2048, maxSpread).ok).toBe(false);
  });

  it('gives no NaN for any self-test case', () => {
    const inputs = skyResolveCases();
    let resolved = 0;
    for (let at = 0; at < inputs.length; at += 24) {
      const tx = (k: number): SkyTexel => [inputs[at + 4 * k]!, inputs[at + 4 * k + 1]!, inputs[at + 4 * k + 2]!, inputs[at + 4 * k + 3]!];
      const r = skyResolve(tx(0), tx(1), tx(2), tx(3), inputs[at + 16]!, inputs[at + 17]!, inputs[at + 18]!, inputs[at + 19]!, inputs[at + 20]!, inputs[at + 21]!);
      if (r.ok) resolved++;
      expect([...r.dir, r.weight, r.lod].every(Number.isFinite)).toBe(true);
    }
    // Both branches are exercised.
    expect(resolved).toBeGreaterThan(10);
    expect(resolved).toBeLessThan(inputs.length / 24 - 10);
  });
});

describe('skyMaxSpread', () => {
  it('is the threshold in lens pixels of the unlensed view', () => {
    expect(skyMaxSpread(Math.PI / 2, 500)).toBeCloseTo((SKY_SPREAD_PIXELS * 2) / 500, 12);
    expect(Number.isFinite(skyMaxSpread(Number.NaN, 0))).toBe(true);
  });
});

describe('skyTexelPlace', () => {
  it('puts a pixel between the texels whose rays bracket it, with the shift of the frame', () => {
    // Lens scale 0.5: full-size pixel 3 (centre 3.5) is lens position 1.75, past texel 1's centre by 0.25.
    const near = (got: { i0: number; f: number }, i0: number, f: number): void => {
      expect(got.i0).toBe(i0);
      expect(got.f).toBeCloseTo(f, 12);
    };
    near(skyTexelPlace(3, 100, 50, 0), 1, 0.25);
    // A shift of +0.25 moves every ray right by a quarter texel, so the pixel sits on texel 1's ray.
    near(skyTexelPlace(3, 100, 50, 0.25), 1, 0);
    // At the edges the place is clamped so both neighbours exist, and the fraction extrapolates.
    near(skyTexelPlace(0, 100, 50, 0), 0, -0.25);
    near(skyTexelPlace(99, 100, 50, 0), 48, 1.25);
  });
});

describe('catmullRomWeights', () => {
  it('sums to 1, interpolates the samples, and is symmetric', () => {
    for (let k = 0; k <= 10; k++) {
      const f = k / 10;
      const w = catmullRomWeights(f);
      expect(w[0] + w[1] + w[2] + w[3]).toBeCloseTo(1, 14);
      // Reproduces a straight line exactly (Keys 1981: third-order accurate).
      expect(-w[0] + w[2] + 2 * w[3]).toBeCloseTo(f, 14);
      const m = catmullRomWeights(1 - f);
      expect(w[0]).toBeCloseTo(m[3], 14);
      expect(w[1]).toBeCloseTo(m[2], 14);
      // The middle two are never negative, which the shader's merged taps rely on.
      expect(w[1]).toBeGreaterThanOrEqual(0);
      expect(w[2]).toBeGreaterThanOrEqual(0);
    }
    catmullRomWeights(0).forEach((w, i) => expect(w).toBeCloseTo([0, 1, 0, 0][i]!, 15));
  });
});

describe('a star drawn as a point through a lens', () => {
  // A small patch of screen looking through a lens that magnifies by mx along x and my along y
  // (the local Jacobian of any lens): pixel (i, j) sees the sky at (i / mx, j / my) pixels of the
  // unlensed view from the star. Summed over the image, radiance times the pixel's solid angle is
  // the flux the camera receives: the star's flux times the magnification mx * my, the law of
  // lensing for a source smaller than its caustics (Schneider, Ehlers and Falco 1992, section 5.1;
  // quoted from memory). With the width on the sky set by the footprint along the axis that is
  // magnified least, the radiance of a tangential arc is the unlensed star's (its surface
  // brightness is kept) and the arc is longer: brighter as a whole, not brighter per pixel.
  const pixel = 6e-4;
  function imageFlux(mx: number, my: number): { flux: number; peak: number; centre: number } {
    const footprint = Math.max(pixel / mx, pixel / my);
    const sigma = skyPointSigma(footprint);
    let flux = 0;
    let peak = 0;
    for (let j = -400; j <= 400; j++) {
      for (let i = -400; i <= 400; i++) {
        const a = ((i + 0.31) * pixel) / mx;
        const b = ((j - 0.17) * pixel) / my;
        const r = starRadiance(a * a + b * b, sigma);
        flux += r * pixel * pixel;
        peak = Math.max(peak, r);
      }
    }
    // The radiance at the star itself, which the sampled peak only approaches (the star sits off a pixel's centre).
    return { flux, peak, centre: starRadiance(0, sigma) };
  }

  it('gives the flux times the magnification, and keeps the radiance of a tangential arc', () => {
    const plain = imageFlux(1, 1);
    expect(plain.flux).toBeCloseTo(1, 3);
    const arc = imageFlux(6, 1);
    expect(arc.flux / plain.flux).toBeCloseTo(6, 2);
    expect(arc.centre / plain.centre).toBeCloseTo(1, 12);
    expect(arc.peak).toBeLessThanOrEqual(arc.centre);
    const both = imageFlux(2, 2);
    expect(both.flux / plain.flux).toBeCloseTo(4, 2);
  });
});
