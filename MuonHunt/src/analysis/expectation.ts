// What one placed telescope should count (plan T02, architecture 3.3): the sub-rays of every bin,
// their acceptance, and the expected muons per day for a given list of bodies.
import { DAY_S, DETECTORS, type Body, type Placement, type Vec3 } from '../contracts';
import { detectorFrame, detectorOrigin, directionFor, opacityAlong, type DetectorFrame } from '../geometry';
import { HORIZON_COS, type FluxTable } from '../physics';

/** Sub-samples per bin along each of u and v. */
export const SUBSAMPLES = 3;

export interface SubRay {
  origin: Vec3;
  /** unit direction; dir[1] is cos(zenith) */
  dir: Vec3;
  /** acceptance carried by this sample, m^2 sr */
  g: number;
}

export interface DetectorGeometry {
  placement: Placement;
  bins: number;
  uMax: number;
  /** width of a bin in u and in v */
  du: number;
  /** the middle of the telescope */
  origin: Vec3;
  frame: DetectorFrame;
  /** acceptance G of each bin, m^2 sr */
  acceptance: Float64Array;
  /** the part of G whose samples are above the horizon: what can count, m^2 sr */
  visibleAcceptance: Float64Array;
  /** cos(zenith) of each bin's centre direction */
  cosCentre: Float64Array;
  /** mean cos(zenith) of the samples above the horizon, weighted by their acceptance; 0 if none */
  cosVisible: Float64Array;
  /** raysPerBin consecutive samples per bin, in bin order */
  rays: SubRay[];
  raysPerBin: number;
}

export interface Expectation {
  /** expected muons per day in each bin, at the record's mean pressure */
  rate: Float64Array;
  /** d ln(rate) / d altitude, per m (for the weather correction) */
  sensitivity: Float64Array;
  /** mean opacity along each bin, g/cm^2; NaN where the whole bin is below the horizon */
  opacity: Float64Array;
  /** per sub-ray: muons per day, and d ln F / d altitude */
  rayRate: Float64Array;
  raySlope: Float64Array;
  /** per sub-ray: how many muons a day fewer for each g/cm^2 more rock (zero below the cutoff) */
  raySens: Float64Array;
}

/**
 * The sub-rays of a telescope. A bin of direction (u, v) is accepted over an area
 * (size - gap|u|) x (size - gap|v|); the angular samples of a bin are each given a different point
 * of that area, so that the size of the planes smears the picture as it should.
 */
export function detectorGeometry(placement: Placement): DetectorGeometry {
  const { sizeM, gapM, bins } = DETECTORS[placement.size];
  const uMax = sizeM / gapM;
  const du = (2 * uMax) / bins;
  const frame = detectorFrame(placement);
  const origin = detectorOrigin(placement);
  const n = SUBSAMPLES;
  const raysPerBin = n * n;
  const acceptance = new Float64Array(bins * bins);
  const visibleAcceptance = new Float64Array(bins * bins);
  const cosCentre = new Float64Array(bins * bins);
  const cosVisible = new Float64Array(bins * bins);
  const rays: SubRay[] = new Array<SubRay>(bins * bins * raysPerBin);
  let k = 0;
  for (let iy = 0; iy < bins; iy++) {
    for (let ix = 0; ix < bins; ix++) {
      const bin = iy * bins + ix;
      cosCentre[bin] = directionFor(frame, -uMax + (ix + 0.5) * du, -uMax + (iy + 0.5) * du)[1];
      for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
          const u = -uMax + (ix + (i + 0.5) / n) * du;
          const v = -uMax + (iy + (j + 0.5) / n) * du;
          const a = sizeM - gapM * Math.abs(u);
          const b = sizeM - gapM * Math.abs(v);
          const g = (a * b * (du / n) * (du / n)) / (1 + u * u + v * v) ** 2;
          // a point of the accepted area, a different one for each angular sample
          const p = (((i + j) % n) + 0.5) / n - 0.5;
          const q = (((i + 2 * j) % n) + 0.5) / n - 0.5;
          const at: Vec3 = [
            origin[0] + p * a * frame.r[0] + q * b * frame.w[0],
            origin[1] + p * a * frame.r[1] + q * b * frame.w[1],
            origin[2] + p * a * frame.r[2] + q * b * frame.w[2],
          ];
          const dir = directionFor(frame, u, v);
          rays[k++] = { origin: at, dir, g };
          acceptance[bin]! += g;
          if (dir[1] > HORIZON_COS) {
            visibleAcceptance[bin]! += g;
            cosVisible[bin]! += g * dir[1];
          }
        }
      }
      if (visibleAcceptance[bin]! > 0) cosVisible[bin] = cosVisible[bin]! / visibleAcceptance[bin]!;
    }
  }
  return { placement, bins, uMax, du, origin, frame, acceptance, visibleAcceptance, cosCentre, cosVisible, rays, raysPerBin };
}

/** Expected counts for a structure made of `bodies`. */
export function expectation(geom: DetectorGeometry, bodies: readonly Body[], table: FluxTable): Expectation {
  const count = geom.bins * geom.bins;
  const rate = new Float64Array(count);
  const sensitivity = new Float64Array(count);
  const opacity = new Float64Array(count);
  const rayRate = new Float64Array(geom.rays.length);
  const raySlope = new Float64Array(geom.rays.length);
  const raySens = new Float64Array(geom.rays.length);
  for (let bin = 0; bin < count; bin++) {
    let sum = 0;
    let slope = 0;
    let thickness = 0;
    let weight = 0;
    for (let s = 0; s < geom.raysPerBin; s++) {
      const k = bin * geom.raysPerBin + s;
      const ray = geom.rays[k]!;
      const cos = ray.dir[1];
      if (!(cos > HORIZON_COS)) continue;
      const x = opacityAlong(ray.origin, ray.dir, bodies);
      const r = ray.g * table.flux(cos, x) * DAY_S;
      const d = table.dLnFluxDh(cos, x);
      rayRate[k] = r;
      raySlope[k] = d;
      raySens[k] = -r * table.dLnFluxDOpacity(cos, x);
      sum += r;
      slope += r * d;
      thickness += ray.g * x;
      weight += ray.g;
    }
    rate[bin] = sum;
    sensitivity[bin] = sum > 0 ? slope / sum : 0;
    opacity[bin] = weight > 0 ? thickness / weight : NaN;
  }
  return { rate, sensitivity, opacity, rayRate, raySlope, raySens };
}
