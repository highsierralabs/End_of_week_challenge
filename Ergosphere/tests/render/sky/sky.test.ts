// The sky's pure parts: colour from B-V, the cube mapping and its inverse, the rotation to the
// simulation's frame, and the star patch that must conserve flux (plans/T05-sky.md, Checks).
import { describe, expect, it } from 'vitest';
import { createRng, mat3MulVec, mat3Transpose, type Vec3 } from '../../../src/contracts/math';
import { type StarCatalog } from '../../../src/render/sky/catalog';
import { bvToKelvin, magnitudeToFlux, starColour } from '../../../src/render/sky/colour';
import { CUBE_FACES, cubeToDir, dirToCube, dirToRaDec, raDecToDir, texelSolidAngle } from '../../../src/render/sky/cubemap';
import { EQUATORIAL_TO_ECLIPTIC, OBLIQUITY_J2000, OBLIQUITY_J2000_ARCSEC, SKY_TO_SIM } from '../../../src/render/sky/frame';
import { notes } from '../../../src/render/sky/notes';
import { SKY_FACE_FRAG, SKY_STAR_CHUNK, SKY_STAR_FRAG, SKY_STAR_VERT, SKY_VIEW_FRAG } from '../../../src/render/sky/sky.glsl';
import {
  SKY_FLUX_V0,
  SKY_REACH_SIGMAS,
  SKY_SIGMA_TEXELS,
  buildStarAttributes,
  depositedFlux,
  skySigma,
  starCutoff,
  starNorm,
  starRadiance,
} from '../../../src/render/sky/splat';

const DEG = Math.PI / 180;

function randomDir(rng: { next(): number }): Vec3 {
  const z = 2 * rng.next() - 1;
  const a = 2 * Math.PI * rng.next();
  const r = Math.sqrt(1 - z * z);
  return [r * Math.cos(a), r * Math.sin(a), z];
}

describe('star colour', () => {
  it('gives the temperatures of the published fit', () => {
    // Ballesteros 2012, EPL 97, 34008 (arXiv:1201.1809v2), equation 14:
    // T = 4600 (1 / (0.92 (B-V) + 1.7) + 1 / (0.92 (B-V) + 0.62)).
    // At B-V = 0.65: 4600 (1 / 2.298 + 1 / 1.218) = 5778.4 K; at 0: 4600 (1 / 1.7 + 1 / 0.62) = 10125.2 K.
    expect(bvToKelvin(0.65)).toBeCloseTo(5778.4, 1);
    expect(bvToKelvin(0)).toBeCloseTo(10125.2, 1);
    // The plan's wording: about 5,800 K at 0.65 and about 10,000 K at 0.
    expect(Math.abs(bvToKelvin(0.65) - 5800)).toBeLessThan(100);
    expect(Math.abs(bvToKelvin(0) - 10000)).toBeLessThan(200);
  });

  it('falls with B-V, and stays finite for any input', () => {
    let last = Infinity;
    for (let bv = -0.4; bv <= 4; bv += 0.05) {
      const t = bvToKelvin(bv);
      expect(t).toBeLessThan(last);
      last = t;
    }
    for (const bad of [Number.NaN, Infinity, -Infinity, -5, 50]) {
      const t = bvToKelvin(bad);
      expect(Number.isFinite(t)).toBe(true);
      expect(t).toBeGreaterThan(1000);
      expect(t).toBeLessThan(40000);
    }
  });

  it('makes hot stars blue-white and cool stars orange, inside the gamut', () => {
    const blue = starColour(-0.2);
    const sun = starColour(0.65);
    const red = starColour(1.6);
    expect(blue[2]).toBeGreaterThan(blue[0]);
    expect(red[0]).toBeGreaterThan(red[2] * 2);
    // Near the white point the three channels are within a third of each other.
    expect(Math.max(...sun) / Math.min(...sun)).toBeLessThan(1.6);
    for (const c of [blue, sun, red, starColour(Number.NaN)]) for (const x of c) expect(x).toBeGreaterThanOrEqual(0);
  });

  it('turns magnitudes into fluxes by the definition of the scale', () => {
    // Five magnitudes are a factor of exactly 100.
    expect(magnitudeToFlux(0)).toBe(1);
    expect(magnitudeToFlux(5)).toBeCloseTo(0.01, 15);
    expect(magnitudeToFlux(-2.5)).toBeCloseTo(10, 12);
    expect(Number.isFinite(magnitudeToFlux(Number.POSITIVE_INFINITY))).toBe(true);
  });
});

describe('cube mapping', () => {
  it('has six faces, each an orthonormal basis, one per axis direction', () => {
    const axes = new Set<string>();
    for (const f of CUBE_FACES) {
      for (const v of [f.forward, f.right, f.up]) expect(Math.hypot(v[0], v[1], v[2])).toBe(1);
      expect(f.forward[0] * f.right[0] + f.forward[1] * f.right[1] + f.forward[2] * f.right[2]).toBe(0);
      expect(f.forward[0] * f.up[0] + f.forward[1] * f.up[1] + f.forward[2] * f.up[2]).toBe(0);
      expect(f.right[0] * f.up[0] + f.right[1] * f.up[1] + f.right[2] * f.up[2]).toBe(0);
      axes.add(f.forward.join(','));
    }
    expect(axes.size).toBe(6);
  });

  it('follows the GL rule for each major axis', () => {
    // OpenGL ES 3.0 specification, "Cube Map Texture Selection": for major axis +rx the
    // coordinates are sc = -rz, tc = -ry, ma = rx, and s = (sc / |ma| + 1) / 2, t likewise;
    // for +ry: sc = +rx, tc = +rz; for -rz: sc = -rx, tc = -ry.
    expect(dirToCube([2, 0, 0])).toEqual({ face: 0, s: 0.5, t: 0.5 });
    expect(dirToCube([2, -1, 0.5])).toEqual({ face: 0, s: 0.375, t: 0.75 });
    expect(dirToCube([0.5, 2, 1])).toEqual({ face: 2, s: 0.625, t: 0.75 });
    expect(dirToCube([0.5, 1, -2])).toEqual({ face: 5, s: 0.375, t: 0.25 });
    expect(dirToCube([-2, 1, 0.5])).toEqual({ face: 1, s: 0.625, t: 0.25 });
    expect(dirToCube([0, 0, 0])).toEqual({ face: 0, s: 0.5, t: 0.5 });
  });

  it('agrees with its inverse for directions all over the sphere', () => {
    const rng = createRng(5);
    let worst = 0;
    for (let k = 0; k < 20000; k++) {
      const d = randomDir(rng);
      const p = dirToCube(d);
      expect(p.s).toBeGreaterThanOrEqual(0);
      expect(p.s).toBeLessThanOrEqual(1);
      expect(p.t).toBeGreaterThanOrEqual(0);
      expect(p.t).toBeLessThanOrEqual(1);
      const back = cubeToDir(p.face, p.s, p.t);
      worst = Math.max(worst, Math.hypot(back[0] - d[0], back[1] - d[1], back[2] - d[2]));
    }
    console.log(`direction -> cube -> direction: worst error ${worst.toExponential(2)}`);
    expect(worst).toBeLessThan(1e-14);
    // And the other way round: a place on a face comes back as the same place.
    for (let face = 0; face < 6; face++) {
      for (let k = 0; k < 200; k++) {
        const s = rng.next();
        const t = rng.next();
        const p = dirToCube(cubeToDir(face, s, t));
        expect(p.face).toBe(face);
        expect(p.s).toBeCloseTo(s, 13);
        expect(p.t).toBeCloseTo(t, 13);
      }
    }
    expect(() => cubeToDir(6, 0.5, 0.5)).toThrow(RangeError);
  });

  it('gives texels solid angles that add up to the sphere', () => {
    for (const size of [1, 4, 64]) {
      let sum = 0;
      for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) sum += texelSolidAngle(size, i, j);
      expect(sum * 6).toBeCloseTo(4 * Math.PI, 11);
    }
    // In the limit of small texels the solid angle is du dv / (1 + u^2 + v^2)^(3/2): a corner
    // texel (u = v = 1) has 3^(-3/2) = 0.19245 of a centre one's.
    const n = 2048;
    expect(texelSolidAngle(n, 0, 0) / texelSolidAngle(n, n / 2, n / 2)).toBeCloseTo(Math.pow(3, -1.5), 3);
  });

  it('turns right ascension and declination into directions and back', () => {
    expect(raDecToDir(0, 0)).toEqual([1, 0, 0]);
    const six = raDecToDir(Math.PI / 2, 0);
    expect(six[1]).toBeCloseTo(1, 15);
    expect(raDecToDir(1, Math.PI / 2)[2]).toBe(1);
    const rng = createRng(11);
    for (let k = 0; k < 2000; k++) {
      const ra = 2 * Math.PI * rng.next();
      const dec = Math.asin(2 * rng.next() - 1);
      const back = dirToRaDec(raDecToDir(ra, dec));
      expect(back.dec).toBeCloseTo(dec, 12);
      expect(Math.cos(dec) * Math.sin(back.ra - ra)).toBeCloseTo(0, 12);
    }
    expect(dirToRaDec([0, 0, 0])).toEqual({ ra: 0, dec: 0 });
  });
});

describe('frame', () => {
  it('uses the IAU obliquity', () => {
    // 84381.406 arcseconds: IAU 2006 precession, Capitaine, Wallace and Chapront 2003, A&A 412,
    // 567, as listed in the IAU Division A numerical standards (current best estimates).
    expect(OBLIQUITY_J2000_ARCSEC).toBe(84381.406);
    expect(OBLIQUITY_J2000 / DEG).toBeCloseTo(23.4392794, 6);
  });

  it('is a proper rotation about the equinox direction', () => {
    const m = EQUATORIAL_TO_ECLIPTIC;
    expect(SKY_TO_SIM).toBe(m);
    const t = mat3Transpose(m);
    for (const v of [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as Vec3[]) {
      const back = mat3MulVec(t, mat3MulVec(m, v));
      for (let i = 0; i < 3; i++) expect(back[i]).toBeCloseTo(v[i]!, 15);
    }
    const det =
      m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]);
    expect(det).toBeCloseTo(1, 15);
    expect(mat3MulVec(m, [1, 0, 0])).toEqual([1, 0, 0]);
  });

  it('puts the pole of the ecliptic on the z axis and the June solstice point in the xy-plane', () => {
    // By the definition of the obliquity the north pole of the ecliptic is at right ascension
    // 18 h, declination 90 degrees minus the obliquity; the Sun at the June solstice is at right
    // ascension 6 h, declination plus the obliquity, on the ecliptic at longitude 90 degrees.
    const pole = mat3MulVec(SKY_TO_SIM, raDecToDir(270 * DEG, Math.PI / 2 - OBLIQUITY_J2000));
    expect(pole[0]).toBeCloseTo(0, 15);
    expect(pole[1]).toBeCloseTo(0, 15);
    expect(pole[2]).toBeCloseTo(1, 15);
    const solstice = mat3MulVec(SKY_TO_SIM, raDecToDir(90 * DEG, OBLIQUITY_J2000));
    expect(solstice[0]).toBeCloseTo(0, 15);
    expect(solstice[1]).toBeCloseTo(1, 15);
    expect(solstice[2]).toBeCloseTo(0, 15);
    // The north celestial pole is tilted from +z towards +y.
    const north = mat3MulVec(SKY_TO_SIM, [0, 0, 1]);
    expect(north[1]).toBeCloseTo(Math.sin(OBLIQUITY_J2000), 15);
    expect(north[2]).toBeCloseTo(Math.cos(OBLIQUITY_J2000), 15);
  });
});

describe('star patch', () => {
  it('integrates to 1 over the sphere', () => {
    // Rings of constant angle theta from the star: solid angle 2 pi sin(theta) d(theta), chord
    // squared 2 - 2 cos(theta). Midpoint rule out to the cutoff.
    for (const size of [64, 2048]) {
      const sigma = skySigma(size);
      const thetaMax = 2 * Math.asin((SKY_REACH_SIGMAS * sigma) / 2);
      const n = 20000;
      let sum = 0;
      for (let k = 0; k < n; k++) {
        const theta = ((k + 0.5) / n) * thetaMax;
        sum += starRadiance(2 - 2 * Math.cos(theta), sigma) * 2 * Math.PI * Math.sin(theta) * (thetaMax / n);
      }
      expect(sum).toBeCloseTo(1, 6);
      expect(starRadiance(starCutoff(sigma) * 1.0001, sigma)).toBe(0);
      expect(starRadiance(0, sigma)).toBe(starNorm(sigma));
    }
    expect(skySigma(2048)).toBeCloseTo((SKY_SIGMA_TEXELS * 2) / 2048, 15);
    expect(Number.isFinite(starRadiance(0, 0))).toBe(true);
  });

  it('puts the same flux in the cube wherever in a texel, on a face, an edge or a corner the star is', () => {
    // The GPU takes the radiance at each texel's centre and the texel's solid angle: a midpoint
    // rule. Inside a face that rule is almost exact for a whole Gaussian. Where a face ends in
    // the middle of a patch each face holds a cut Gaussian and the rule is off by a little; on
    // an edge the two faces' errors cancel, at a corner of the cube they do not quite. The
    // patch is a fixed number of texels wide, so none of this changes with the cube's size.
    const rng = createRng(77);
    for (const size of [64, 512]) {
      const named: { what: string; dir: Vec3; tolerance: number }[] = [
        { what: 'centre of +x', dir: [1, 0, 0], tolerance: 5e-4 },
        { what: 'centre of a texel', dir: cubeToDir(4, 20.5 / size, 33.5 / size), tolerance: 5e-4 },
        { what: 'corner of four texels', dir: cubeToDir(4, 20 / size, 33 / size), tolerance: 5e-4 },
        { what: 'on an edge between faces', dir: cubeToDir(0, 1, 0.37), tolerance: 2e-3 },
        { what: 'a third of a texel inside an edge', dir: cubeToDir(2, 1 / (3 * size), 0.61), tolerance: 2e-3 },
        // The plan asks for the cube's total to equal the catalogue's to 1 percent. The worst
        // single star, one exactly on a corner of the cube, is within that by itself.
        { what: 'on a corner of the cube', dir: cubeToDir(0, 1, 1), tolerance: 1e-2 },
      ];
      for (const c of named) {
        const f = depositedFlux(c.dir, size);
        console.log(`size ${size}, ${c.what}: ${f.toFixed(6)}`);
        expect(Math.abs(f - 1), `${c.what} at ${size}`).toBeLessThan(c.tolerance);
      }
      let lo = Infinity;
      let hi = -Infinity;
      let sum = 0;
      const n = 400;
      for (let k = 0; k < n; k++) {
        const f = depositedFlux(randomDir(rng), size);
        lo = Math.min(lo, f);
        hi = Math.max(hi, f);
        sum += f;
        expect(Math.abs(f - 1)).toBeLessThan(1e-2);
      }
      console.log(`size ${size}, ${n} random stars: ${lo.toFixed(6)} to ${hi.toFixed(6)}, mean ${(sum / n).toFixed(6)}`);
      expect(Math.abs(sum / n - 1)).toBeLessThan(1e-3);
    }
  });

  it('builds unit directions and coloured fluxes for the GPU', () => {
    const catalog: StarCatalog = {
      count: 3,
      version: 1,
      epoch: 2000,
      magLimit: 6.5,
      credit: '',
      ra: Float64Array.from([0, Math.PI / 2, 4]),
      dec: Float64Array.from([0, 0, -1]),
      vmag: Float64Array.from([0, 5, 2.5]),
      bv: Float64Array.from([0.65, -0.2, 1.6]),
      bvKnown: Uint8Array.from([1, 1, 1]),
      id: Uint32Array.from([1, 2, 3]),
    };
    const a = buildStarAttributes(catalog);
    expect(a.count).toBe(3);
    for (let i = 0; i < 3; i++) {
      expect(Math.hypot(a.dir[3 * i]!, a.dir[3 * i + 1]!, a.dir[3 * i + 2]!)).toBeCloseTo(1, 6);
    }
    expect(a.dir[0]).toBe(1);
    expect(a.dir[4]).toBeCloseTo(1, 6);
    // A magnitude 5 star has a hundredth of the flux of a magnitude 0 one; the colours have
    // luminance 1, so compare through the sum of channels scaled by each colour's own sum.
    const c0 = starColour(0.65);
    const c1 = starColour(-0.2);
    expect(a.flux[0]! / c0[0]).toBeCloseTo(SKY_FLUX_V0, 10);
    expect(a.flux[3]! / c1[0]).toBeCloseTo(SKY_FLUX_V0 / 100, 10);
    expect(a.total[1]).toBeCloseTo(a.flux[1]! + a.flux[4]! + a.flux[7]!, 9);
    expect(buildStarAttributes(catalog, 2 * SKY_FLUX_V0).total[0]).toBeCloseTo(2 * a.total[0], 12);
  });
});

describe('shaders and notes', () => {
  it('writes shaders the kit can expand', () => {
    for (const source of [SKY_STAR_VERT, SKY_STAR_FRAG, SKY_VIEW_FRAG, SKY_FACE_FRAG]) {
      expect(source.startsWith('#version 300 es\n')).toBe(true);
      expect(source).toContain('precision highp float;');
    }
    expect(SKY_STAR_VERT).toContain('#include <quad>');
    expect(SKY_STAR_FRAG).toContain('#include <skystar>');
    expect(SKY_STAR_CHUNK).toContain('float starRadiance(');
  });

  it('tells the visitor whose data the stars are, with the licence', () => {
    const ids = new Set(notes.map((n) => n.id));
    expect(ids.size).toBe(notes.length);
    for (const n of notes) {
      expect(n.feature).toBe('sky');
      expect(n.approximations.length).toBeGreaterThan(0);
      expect(n.sources.length).toBeGreaterThan(0);
      for (const s of n.sources) expect(s.doi ?? s.arxiv ?? s.url).toBeTruthy();
    }
    const all = notes.map((n) => n.body).join('\n');
    expect(all).toContain('Credit: ESA');
    expect(all).toContain('CC BY-NC 3.0 IGO');
    expect(all).toContain('Hipparcos Catalogue (ESA 1997)');
  });
});
