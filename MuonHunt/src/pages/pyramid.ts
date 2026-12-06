// The 2017 Khufu pyramid count, computed the way tests/physics/pyramid2017.test.ts does it (plan T08).
//
// K. Morishima et al., Nature 552 (2017) 386, arXiv:1711.01576: nuclear emulsion films with an
// effective area of 0.45 m^2 accumulated 4.4 million muon tracks in 98 days at position NE1 (a
// niche by the Queen's Chamber). The histograms use |tan theta| <= 1.0; the scan |tan theta| <= 1.3.
// "A subset of the full data set was used to avoid decreasing the resolution because of imaging
// parallax" (Methods), so 4.4 million is not everything the films recorded.
import { DAY_S, type Body, type Vec3 } from '../contracts';
import { detectorFrame, directionFor, opacityAlong } from '../geometry';
import { createFluxTable } from '../physics';

export const PYRAMID_2017 = {
  tracks: 4.4e6,
  days: 98,
  areaM2: 0.45,
  histogramTan: 1.0,
  scanTan: 1.3,
  /** the paper's "only about 1 % of muons reach the detectors" (introduction) */
  fractionReaching: 0.01,
} as const;

/** The plain limestone pyramid of the T01 test: 230 m wide, 139 m high, no rooms (2.2 g/cm^3 as in the paper's simulation). */
export const PLAIN_PYRAMID: Body[] = [
  { id: 'pyramid', material: 'limestone', shape: { kind: 'pyramid', base: [0, 0, 0], halfWidth: 115, height: 139 } },
];
/** Where the plain model puts the film: 21 m up, on the middle line (as the T01 test does). */
export const PLAIN_FILM_AT: Vec3 = [0, 21, 0];
export const PYRAMID_ALTITUDE_M = 60;

export interface PyramidCount {
  /** muons expected on the film in 98 days */
  muons: number;
  /** the same film with no rock overhead, same acceptance and days */
  open: number;
  /** muons / open */
  fraction: number;
}

/**
 * Muons expected on a flat horizontal film of 0.45 m^2 in 98 days. `tanMax` bounds |tan| of the
 * angle to the film's normal: in each of the film's two axes (a square, as the paper's histograms)
 * or, with `cone`, in the angle itself.
 */
export function expectedPyramidCount(bodies: readonly Body[], at: Vec3, tanMax: number, cone = false): PyramidCount {
  const frame = detectorFrame({ azimuthDeg: 90, tiltDeg: 0 });
  const table = createFluxTable(PYRAMID_ALTITUDE_M);
  const step = 0.02;
  const n = Math.round((2 * tanMax) / step);
  const du = (2 * tanMax) / n;
  let rate = 0;
  let open = 0;
  for (let iy = 0; iy < n; iy++) {
    for (let ix = 0; ix < n; ix++) {
      const u = -tanMax + (ix + 0.5) * du;
      const v = -tanMax + (iy + 0.5) * du;
      if (cone && u * u + v * v > tanMax * tanMax) continue;
      const dir = directionFor(frame, u, v);
      // a flat film: area x cos(angle to its normal) x solid angle
      const g = (PYRAMID_2017.areaM2 * du * du) / (1 + u * u + v * v) ** 2;
      rate += table.flux(dir[1], opacityAlong(at, dir, bodies)) * g;
      open += table.flux(dir[1], 0) * g;
    }
  }
  const seconds = PYRAMID_2017.days * DAY_S;
  return { muons: rate * seconds, open: open * seconds, fraction: rate / open };
}
