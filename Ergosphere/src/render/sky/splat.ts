// How one star becomes light in the cube (plan T05): a small Gaussian patch of radiance whose
// integral over solid angle is the star's flux. The Float64 reference of the fragment shader in
// `sky.glsl.ts`, the numbers both share, and the arrays the GPU is given.
//
// The one thing to know before changing anything: the cube stores radiance, not flux, because
// that is what a lens conserves (architecture.md section 5.2). A star's brightness is the SUM of
// its texels times their solid angles, and that sum must not depend on where in a texel the
// star falls, on which face it is, or on whether it straddles an edge. So the patch is defined
// in angle on the sphere, the same everywhere, and every face evaluates the same function of
// direction. Its width is tied to the largest texels (the centre of a face) so that it is never
// narrower than the grid can sample.
import { type Vec3 } from '../../contracts/math';
import { type StarCatalog } from './catalog';
import { magnitudeToFlux, starColour } from './colour';
import { CUBE_FACES, raDecToDir, texelSolidAngle } from './cubemap';

/** Standard deviation of a star's patch, in texels at the centre of a face (the largest texels). Full width at half maximum 1.8 texels. */
export const SKY_SIGMA_TEXELS = 0.75;
/** The patch is cut off this many standard deviations out; the part cut off is made up by `starNorm`. */
export const SKY_REACH_SIGMAS = 4;

/**
 * Flux, in scene radiance times steradians, given to a star of V magnitude 0. This is the one
 * number that sets the stars against everything else. With it a magnitude 0 star peaks at a
 * radiance of about 5 on a 2048 cube and a magnitude 6.5 star at about 0.013, so the faintest
 * naked-eye stars are just there at an exposure where 1 is white and the bright ones bloom.
 * A real exposure that shows a disk would show no stars at all; the notes say so.
 */
export const SKY_FLUX_V0 = 1.8e-5;

/** Standard deviation of a star's patch in radians, for a cube `size` texels wide. A texel at a face centre is 2 / size radians. */
export function skySigma(size: number): number {
  return (SKY_SIGMA_TEXELS * 2) / Math.max(size, 1);
}

/** The square of the chord length (the straight distance between two unit vectors) at which the patch ends. */
export function starCutoff(sigma: number): number {
  return SKY_REACH_SIGMAS * SKY_REACH_SIGMAS * sigma * sigma;
}

/**
 * Radiance at the centre of the patch of a star of flux 1. On the sphere the integral of
 * `exp(-c^2 / 2 sigma^2)` over solid angle, with `c` the chord length, out to chord `k sigma`
 * is exactly `2 pi sigma^2 (1 - exp(-k^2 / 2))`; this is one over that.
 */
export function starNorm(sigma: number): number {
  const s2 = Math.max(sigma * sigma, 1e-30);
  return 1 / (2 * Math.PI * s2 * (1 - Math.exp(-(SKY_REACH_SIGMAS * SKY_REACH_SIGMAS) / 2)));
}

/**
 * Radiance, per unit flux, that a star puts in a direction whose chord distance from the star,
 * squared, is `chord2`. The twin of the GLSL function of the same name.
 */
export function starRadiance(chord2: number, sigma: number): number {
  if (!(chord2 < starCutoff(sigma))) return 0;
  return starNorm(sigma) * Math.exp(-chord2 / (2 * Math.max(sigma * sigma, 1e-30)));
}

/** What the star program is given: per star a unit direction in the cube's frame and an RGB flux. */
export interface StarAttributes {
  readonly count: number;
  /** x, y, z per star. Float32 is the last step: a unit vector, good to a hundredth of an arcsecond. */
  readonly dir: Float32Array;
  /** Linear sRGB flux per star, in scene radiance times steradians. */
  readonly flux: Float32Array;
  /** Sum of the fluxes before rounding to Float32, per channel: what the cube should add up to. */
  readonly total: Vec3;
}

/** Directions and coloured fluxes of every star of a catalogue. `fluxV0` is the flux of a magnitude 0 star. */
export function buildStarAttributes(catalog: StarCatalog, fluxV0: number = SKY_FLUX_V0): StarAttributes {
  const n = catalog.count;
  const dir = new Float32Array(n * 3);
  const flux = new Float32Array(n * 3);
  let tr = 0;
  let tg = 0;
  let tb = 0;
  for (let i = 0; i < n; i++) {
    const d = raDecToDir(catalog.ra[i]!, catalog.dec[i]!);
    dir[3 * i] = d[0];
    dir[3 * i + 1] = d[1];
    dir[3 * i + 2] = d[2];
    const f = fluxV0 * magnitudeToFlux(catalog.vmag[i]!);
    const c = starColour(catalog.bv[i]!);
    flux[3 * i] = c[0] * f;
    flux[3 * i + 1] = c[1] * f;
    flux[3 * i + 2] = c[2] * f;
    tr += c[0] * f;
    tg += c[1] * f;
    tb += c[2] * f;
  }
  return { count: n, dir, flux, total: [tr, tg, tb] };
}

/**
 * The flux a cube of `size` texels a side holds for one star of flux 1 in direction `dir`: the
 * sum over every texel of every face of radiance times the texel's solid angle, computed as the
 * GPU does it (the radiance at the texel's centre). 1 when the cube conserves flux. For tests
 * and for the dev page; it visits only the texels the patch can reach.
 */
export function depositedFlux(dir: Vec3, size: number): number {
  const sigma = skySigma(size);
  const reach = SKY_REACH_SIGMAS * sigma;
  let sum = 0;
  for (let face = 0; face < 6; face++) {
    const f = CUBE_FACES[face]!;
    const z = dir[0] * f.forward[0] + dir[1] * f.forward[1] + dir[2] * f.forward[2];
    if (z < 0.3) continue;
    const x = dir[0] * f.right[0] + dir[1] * f.right[1] + dir[2] * f.right[2];
    const y = dir[0] * f.up[0] + dir[1] * f.up[1] + dir[2] * f.up[2];
    const u = x / z;
    const v = y / z;
    // On the face's plane an angle is stretched by at most 1 + u^2 + v^2 (along the radius).
    const half = reach * (1 + u * u + v * v) * 1.05 + 2 / size;
    const i0 = Math.max(0, Math.floor(((u - half + 1) / 2) * size));
    const i1 = Math.min(size - 1, Math.ceil(((u + half + 1) / 2) * size));
    const j0 = Math.max(0, Math.floor(((v - half + 1) / 2) * size));
    const j1 = Math.min(size - 1, Math.ceil(((v + half + 1) / 2) * size));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const pu = ((i + 0.5) / size) * 2 - 1;
        const pv = ((j + 0.5) / size) * 2 - 1;
        const n = Math.hypot(pu, pv, 1);
        const dx = pu / n - x;
        const dy = pv / n - y;
        const dz = 1 / n - z;
        sum += starRadiance(dx * dx + dy * dy + dz * dz, sigma) * texelSolidAngle(size, i, j);
      }
    }
  }
  return sum;
}
